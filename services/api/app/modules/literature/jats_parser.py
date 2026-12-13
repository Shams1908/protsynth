"""Deterministic JATS XML parser for Europe PMC open-access full text (LIT-2).

Preserves:
- License URL, license text, and copyright statement (never assuming OA == unrestricted).
- Parent-child section hierarchy including empty parent sections.
- Ordered paragraphs with deterministic paragraph_key, char_start/char_end, and xref_rids.
- Table captions, figure captions, and bibliographic reference map.
- Rejects XML DOCTYPE / ENTITY declarations to prevent XXE / billion-laughs attacks.
"""

from __future__ import annotations

import re
import xml.etree.ElementTree as ET
from dataclasses import dataclass, field
from typing import Any

PARSER_VERSION = "jats.v1"

_XLINK_HREF = "{http://www.w3.org/1999/xlink}href"
_DISALLOWED_XML_PATTERNS = (
    re.compile(rb"<!ENTITY\b", re.IGNORECASE),
    re.compile(rb"<!DOCTYPE\b", re.IGNORECASE),
)

_SECTION_TYPE_MAP: dict[str, str] = {
    "abstract": "abstract",
    "intro": "introduction",
    "introduction": "introduction",
    "background": "introduction",
    "methods": "methods",
    "materials": "methods",
    "materials|methods": "methods",
    "methods|materials": "methods",
    "experimental": "methods",
    "results": "results",
    "discussion": "discussion",
    "conclusions": "conclusion",
    "conclusion": "conclusion",
}


class JatsParseError(ValueError):
    """Raised when JATS XML is malformed, unsafe, or lacks an article root."""


@dataclass(frozen=True)
class ParsedParagraph:
    section_index: int
    section_paragraph_index: int
    document_paragraph_index: int
    paragraph_key: str
    text: str
    char_start: int
    char_end: int
    xref_rids: list[str] = field(default_factory=list)


@dataclass(frozen=True)
class ParsedSection:
    section_index: int
    parent_section_index: int | None
    section_path: str
    heading: str | None
    section_type: str


@dataclass(frozen=True)
class ParsedJatsDocument:
    parser_version: str
    license_url: str | None
    license_text: str | None
    copyright_statement: str | None
    sections: list[ParsedSection]
    paragraphs: list[ParsedParagraph]
    tables: list[dict[str, Any]]
    figures: list[dict[str, Any]]
    references: list[dict[str, Any]]


def _local_tag(tag: str) -> str:
    if "}" in tag:
        return tag.rsplit("}", 1)[1]
    return tag


def _normalize_ws(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def _element_text(elem: ET.Element | None) -> str:
    if elem is None:
        return ""
    return _normalize_ws("".join(elem.itertext()))


def _normalize_section_type(raw_type: str | None, heading: str | None) -> str:
    if raw_type:
        key = raw_type.strip().lower()
        if key in _SECTION_TYPE_MAP:
            return _SECTION_TYPE_MAP[key]
        for known, normalized in _SECTION_TYPE_MAP.items():
            if known in key:
                return normalized
    if heading:
        h = heading.strip().lower()
        for keyword, normalized in (
            ("abstract", "abstract"),
            ("introduction", "introduction"),
            ("method", "methods"),
            ("material", "methods"),
            ("result", "results"),
            ("discussion", "discussion"),
            ("conclusion", "conclusion"),
        ):
            if keyword in h:
                return normalized
    return "other"


def _extract_xref_rids(p_elem: ET.Element) -> list[str]:
    rids: list[str] = []
    seen: set[str] = set()
    for elem in p_elem.iter():
        if _local_tag(elem.tag) == "xref" and elem.attrib.get("ref-type") == "bibr":
            rid = (elem.attrib.get("rid") or "").strip()
            if rid and rid not in seen:
                seen.add(rid)
                rids.append(rid)
    return rids


def _extract_permissions(root: ET.Element) -> tuple[str | None, str | None, str | None]:
    license_url: str | None = None
    license_text: str | None = None
    copyright_statement: str | None = None

    for elem in root.iter():
        tag = _local_tag(elem.tag)
        if tag == "copyright-statement" and copyright_statement is None:
            text = _element_text(elem)
            if text:
                copyright_statement = text
        elif tag == "license" and license_text is None:
            href = elem.attrib.get(_XLINK_HREF) or elem.attrib.get("href")
            if href and href.strip():
                license_url = href.strip()
            else:
                for child in elem.iter():
                    if _local_tag(child.tag) == "ext-link":
                        ext_href = child.attrib.get(_XLINK_HREF) or child.attrib.get("href")
                        if ext_href and ext_href.strip():
                            license_url = ext_href.strip()
                            break
            text = _element_text(elem)
            if text:
                license_text = text

    return license_url, license_text, copyright_statement


def _extract_references(root: ET.Element) -> list[dict[str, Any]]:
    refs: list[dict[str, Any]] = []
    for elem in root.iter():
        if _local_tag(elem.tag) != "ref":
            continue
        rid = (elem.attrib.get("id") or "").strip()
        if not rid:
            continue
        title: str | None = None
        doi: str | None = None
        pmid: str | None = None
        year: str | None = None
        for child in elem.iter():
            ctag = _local_tag(child.tag)
            if ctag == "article-title" and title is None:
                title = _element_text(child) or None
            elif ctag == "year" and year is None:
                year = _element_text(child) or None
            elif ctag == "pub-id":
                id_type = (child.attrib.get("pub-id-type") or "").lower()
                val = _element_text(child) or None
                if id_type == "doi" and doi is None:
                    doi = val
                elif id_type == "pmid" and pmid is None:
                    pmid = val
        refs.append(
            {
                "rid": rid,
                "title": title,
                "doi": doi,
                "pmid": pmid,
                "year": year,
                "raw_citation": _element_text(elem) or None,
            }
        )
    return refs


def parse_jats_xml(raw_bytes: bytes) -> ParsedJatsDocument:
    """Parse raw JATS XML bytes into immutable normalized sections, paragraphs, and metadata."""
    if not raw_bytes or not raw_bytes.strip():
        raise JatsParseError("Empty XML payload.")

    for pattern in _DISALLOWED_XML_PATTERNS:
        if pattern.search(raw_bytes):
            raise JatsParseError("XML DOCTYPE/ENTITY declarations are disallowed for security.")

    try:
        root = ET.fromstring(raw_bytes)
    except ET.ParseError as exc:
        raise JatsParseError(f"Malformed JATS XML: {exc}") from exc

    if _local_tag(root.tag) != "article":
        raise JatsParseError(f"Expected <article> root element, got <{_local_tag(root.tag)}>.")

    license_url, license_text, copyright_statement = _extract_permissions(root)
    references = _extract_references(root)

    sections: list[ParsedSection] = []
    paragraphs: list[ParsedParagraph] = []
    tables: list[dict[str, Any]] = []
    figures: list[dict[str, Any]] = []
    char_cursor = 0

    def _add_paragraph(sec_idx: int, sec_path: str, sec_p_idx: int, p_elem: ET.Element) -> None:
        nonlocal char_cursor
        text = _element_text(p_elem)
        if not text:
            return
        doc_p_idx = len(paragraphs)
        if doc_p_idx > 0:
            char_cursor += 1  # single newline separator in canonical concatenated text
        start = char_cursor
        end = start + len(text)
        char_cursor = end
        paragraphs.append(
            ParsedParagraph(
                section_index=sec_idx,
                section_paragraph_index=sec_p_idx,
                document_paragraph_index=doc_p_idx,
                paragraph_key=f"s{sec_path}:p{sec_p_idx}",
                text=text,
                char_start=start,
                char_end=end,
                xref_rids=_extract_xref_rids(p_elem),
            )
        )

    def _record_float_captions(elem: ET.Element, sec_path: str) -> None:
        tag = _local_tag(elem.tag)
        if tag == "table-wrap":
            label = None
            caption = None
            for child in elem:
                ctag = _local_tag(child.tag)
                if ctag == "label":
                    label = _element_text(child) or None
                elif ctag == "caption":
                    caption = _element_text(child) or None
            tables.append(
                {
                    "table_id": (elem.attrib.get("id") or "").strip() or None,
                    "label": label,
                    "caption": caption,
                    "section_path": sec_path,
                }
            )
        elif tag == "fig":
            label = None
            caption = None
            for child in elem:
                ctag = _local_tag(child.tag)
                if ctag == "label":
                    label = _element_text(child) or None
                elif ctag == "caption":
                    caption = _element_text(child) or None
            figures.append(
                {
                    "fig_id": (elem.attrib.get("id") or "").strip() or None,
                    "label": label,
                    "caption": caption,
                    "section_path": sec_path,
                }
            )

    def _walk_sec(
        sec_elem: ET.Element,
        parent_idx: int | None,
        sec_path: str,
        parent_section_type: str | None = None,
    ) -> None:
        sec_idx = len(sections)
        heading: str | None = None
        for child in sec_elem:
            if _local_tag(child.tag) == "title":
                heading = _element_text(child) or None
                break
        own_type = _normalize_section_type(sec_elem.attrib.get("sec-type"), heading)
        if (
            own_type == "other"
            and parent_section_type is not None
            and parent_section_type != "other"
        ):
            sec_type = parent_section_type
        else:
            sec_type = own_type
        sections.append(
            ParsedSection(
                section_index=sec_idx,
                parent_section_index=parent_idx,
                section_path=sec_path,
                heading=heading,
                section_type=sec_type,
            )
        )

        sec_p_idx = 0
        child_sec_num = 0
        for child in sec_elem:
            ctag = _local_tag(child.tag)
            if ctag == "p":
                before = len(paragraphs)
                _add_paragraph(sec_idx, sec_path, sec_p_idx, child)
                if len(paragraphs) > before:
                    sec_p_idx += 1
            elif ctag == "sec":
                child_sec_num += 1
                _walk_sec(child, sec_idx, f"{sec_path}.{child_sec_num}", sec_type)
            elif ctag in ("table-wrap", "fig"):
                _record_float_captions(child, sec_path)

    # 1. Abstract section (if present in <front>)
    for elem in root.iter():
        if _local_tag(elem.tag) == "abstract":
            sec_idx = len(sections)
            sections.append(
                ParsedSection(
                    section_index=sec_idx,
                    parent_section_index=None,
                    section_path="abstract",
                    heading="Abstract",
                    section_type="abstract",
                )
            )
            p_idx = 0
            for child in elem.iter():
                if _local_tag(child.tag) == "p":
                    before = len(paragraphs)
                    _add_paragraph(sec_idx, "abstract", p_idx, child)
                    if len(paragraphs) > before:
                        p_idx += 1
            break

    # 2. Body sections & top-level paragraphs/floats
    body_elem = next((e for e in root if _local_tag(e.tag) == "body"), None)
    if body_elem is not None:
        top_sec_num = 0
        direct_body_sec_idx: int | None = None
        direct_p_idx = 0
        for child in body_elem:
            ctag = _local_tag(child.tag)
            if ctag == "sec":
                top_sec_num += 1
                _walk_sec(child, None, str(top_sec_num))
            elif ctag == "p":
                if direct_body_sec_idx is None:
                    direct_body_sec_idx = len(sections)
                    sections.append(
                        ParsedSection(
                            section_index=direct_body_sec_idx,
                            parent_section_index=None,
                            section_path="body",
                            heading=None,
                            section_type="other",
                        )
                    )
                before = len(paragraphs)
                _add_paragraph(direct_body_sec_idx, "body", direct_p_idx, child)
                if len(paragraphs) > before:
                    direct_p_idx += 1
            elif ctag in ("table-wrap", "fig"):
                _record_float_captions(child, "body")

    return ParsedJatsDocument(
        parser_version=PARSER_VERSION,
        license_url=license_url,
        license_text=license_text,
        copyright_statement=copyright_statement,
        sections=sections,
        paragraphs=paragraphs,
        tables=tables,
        figures=figures,
        references=references,
    )

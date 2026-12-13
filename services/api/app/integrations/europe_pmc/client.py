"""Isolated integration client for Europe PMC REST search and full-text XML."""

import hashlib
import re
from datetime import UTC, date, datetime
from typing import Any

from app.core.exceptions import ExternalIntegrationError
from app.integrations.base import ScientificIntegrationClient
from app.integrations.europe_pmc.schemas import (
    EuropePmcArticle,
    EuropePmcFullTextPayload,
    EuropePmcSearchResult,
)

_PMCID_PATTERN = re.compile(r"^PMC\d+$")


class OversizedFullTextError(ExternalIntegrationError):
    """Raised when Europe PMC full-text XML exceeds the configured byte limit."""

    def __init__(self, pmcid: str, byte_length: int, max_bytes: int) -> None:
        super().__init__(
            "europe_pmc_fulltext",
            f"Full-text XML for '{pmcid}' ({byte_length} bytes) exceeds limit ({max_bytes} bytes).",
        )
        self.code = "OVERSIZED_FULL_TEXT"
        self.details = {
            "source": "europe_pmc_fulltext",
            "pmcid": pmcid,
            "byte_length": byte_length,
            "max_bytes": max_bytes,
        }


def is_valid_pmcid(value: str | None) -> bool:
    """Validate that a PMCID matches ``PMC<digits>`` (prevents path/URL injection)."""
    if not value:
        return False
    return _PMCID_PATTERN.match(value.strip().upper()) is not None


def _parse_yn_flag(value: Any) -> bool | None:
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        upper = value.strip().upper()
        if upper == "Y":
            return True
        if upper == "N":
            return False
    return None


def _extract_keywords(raw: dict[str, Any]) -> list[str]:
    kw_list = raw.get("keywordList")
    if isinstance(kw_list, dict):
        items = kw_list.get("keyword")
        if isinstance(items, list):
            seen: set[str] = set()
            result: list[str] = []
            for item in items:
                if isinstance(item, str) and item.strip():
                    cleaned = item.strip()
                    if cleaned.lower() not in seen:
                        seen.add(cleaned.lower())
                        result.append(cleaned)
            return result
    return []


def _parse_publication_date(raw: dict[str, Any]) -> date | None:
    """Parse Europe PMC firstPublicationDate or pubYear without guessing missing parts."""
    first_pub = raw.get("firstPublicationDate")
    if isinstance(first_pub, str) and first_pub.strip():
        try:
            return date.fromisoformat(first_pub.strip()[:10])
        except ValueError:
            pass
    pub_year = raw.get("pubYear")
    if pub_year is not None:
        try:
            year_int = int(str(pub_year).strip())
            if 1800 <= year_int <= 2200:
                return date(year_int, 1, 1)
        except ValueError:
            pass
    return None


def _extract_authors(raw: dict[str, Any]) -> list[str]:
    """Extract author names from authorList.author or authorString."""
    author_list = raw.get("authorList")
    if isinstance(author_list, dict):
        authors = author_list.get("author")
        if isinstance(authors, list):
            names: list[str] = []
            for entry in authors:
                if not isinstance(entry, dict):
                    continue
                name = entry.get("fullName") or entry.get("collectiveName")
                if isinstance(name, str) and name.strip():
                    names.append(name.strip())
            if names:
                return names

    author_string = raw.get("authorString")
    if isinstance(author_string, str) and author_string.strip():
        return [part.strip().rstrip(".") for part in author_string.split(",") if part.strip()]
    return []


def _extract_journal(raw: dict[str, Any]) -> str | None:
    journal_info = raw.get("journalInfo")
    if isinstance(journal_info, dict):
        journal = journal_info.get("journal")
        if isinstance(journal, dict):
            title = journal.get("title") or journal.get("medlineAbbreviation")
            if isinstance(title, str) and title.strip():
                return title.strip()
    title = raw.get("journalTitle")
    if isinstance(title, str) and title.strip():
        return title.strip()
    return None


def _build_source_url(provider_source: str, provider_id: str) -> str:
    return f"https://europepmc.org/article/{provider_source}/{provider_id}"


def _normalize_article(raw: dict[str, Any]) -> EuropePmcArticle | None:
    """Normalize a single Europe PMC result item; skip items lacking source/id/title."""
    provider_source = str(raw.get("source") or "").strip()
    provider_id = str(raw.get("id") or "").strip()
    title = str(raw.get("title") or "").strip()
    if not provider_source or not provider_id or not title:
        return None

    doi_raw = raw.get("doi")
    doi = doi_raw.strip() if isinstance(doi_raw, str) and doi_raw.strip() else None

    abstract_raw = raw.get("abstractText")
    abstract = (
        abstract_raw.strip() if isinstance(abstract_raw, str) and abstract_raw.strip() else None
    )

    raw_pmcid = raw.get("pmcid")
    pmcid: str | None = None
    if isinstance(raw_pmcid, str) and is_valid_pmcid(raw_pmcid):
        pmcid = raw_pmcid.strip().upper()
    elif provider_source.upper() == "PMC" and is_valid_pmcid(provider_id):
        pmcid = provider_id.strip().upper()

    return EuropePmcArticle(
        external_id=f"europe_pmc:{provider_source}:{provider_id}",
        provider_source=provider_source,
        provider_id=provider_id,
        title=title,
        authors=_extract_authors(raw),
        journal=_extract_journal(raw),
        publication_date=_parse_publication_date(raw),
        doi=doi,
        abstract=abstract,
        source_url=_build_source_url(provider_source, provider_id),
        pmcid=pmcid,
        is_open_access=_parse_yn_flag(raw.get("isOpenAccess")),
        in_epmc=_parse_yn_flag(raw.get("inEPMC")),
        keywords=_extract_keywords(raw),
    )


class EuropePmcClient(ScientificIntegrationClient):
    """Deterministic client for Europe PMC REST API (no requests executed at startup)."""

    source_name = "europe_pmc"
    base_url = "https://www.ebi.ac.uk/europepmc/webservices/rest"

    async def search(
        self,
        *,
        query: str,
        page_size: int = 20,
        cursor_mark: str = "*",
    ) -> EuropePmcSearchResult:
        """Execute a cursor-paginated Europe PMC search with ``resultType=core``."""
        params: dict[str, Any] = {
            "query": query,
            "resultType": "core",
            "format": "json",
            "pageSize": page_size,
            "cursorMark": cursor_mark,
        }
        response = await self._get_response("search", params=params)
        self._raise_for_status(response)
        payload = self._decode_json(response)
        if not isinstance(payload, dict):
            raise ExternalIntegrationError(
                self.source_name, "Expected JSON object from Europe PMC search endpoint"
            )

        raw_hit_count = payload.get("hitCount", 0)
        try:
            hit_count = int(raw_hit_count)
        except (TypeError, ValueError):
            hit_count = 0

        next_cursor = payload.get("nextCursorMark")
        next_cursor_mark = (
            next_cursor if isinstance(next_cursor, str) and next_cursor.strip() else None
        )

        result_list = payload.get("resultList")
        raw_results = (
            result_list.get("result", [])
            if isinstance(result_list, dict) and isinstance(result_list.get("result"), list)
            else []
        )

        articles: list[EuropePmcArticle] = []
        for item in raw_results:
            if isinstance(item, dict):
                normalized = _normalize_article(item)
                if normalized is not None:
                    articles.append(normalized)

        return EuropePmcSearchResult(
            query_text=query,
            request_url=str(response.request.url),
            retrieved_at=datetime.now(UTC),
            hit_count=hit_count,
            next_cursor_mark=next_cursor_mark,
            articles=articles,
            raw_payload=payload,
        )

    async def fetch_full_text_xml(
        self, pmcid: str, *, max_bytes: int = 15_728_640
    ) -> EuropePmcFullTextPayload | None:
        """Fetch raw JATS XML for a validated PMCID; return None on HTTP 404.

        Enforces ``max_bytes`` without silent truncation and hashes original bytes.
        """
        normalized = (pmcid or "").strip().upper()
        if not is_valid_pmcid(normalized):
            raise ValueError("pmcid must match 'PMC<digits>'")

        response = await self._get_response(f"{normalized}/fullTextXML")
        if response.status_code == 404:
            return None
        self._raise_for_status(response)

        content_length_header = response.headers.get("Content-Length")
        if content_length_header is not None:
            try:
                declared = int(content_length_header)
                if declared > max_bytes:
                    raise OversizedFullTextError(normalized, declared, max_bytes)
            except ValueError:
                pass

        raw_bytes = response.content or b""
        if len(raw_bytes) > max_bytes:
            raise OversizedFullTextError(normalized, len(raw_bytes), max_bytes)

        content_hash = hashlib.sha256(raw_bytes).hexdigest()
        try:
            raw_xml = raw_bytes.decode("utf-8")
        except UnicodeDecodeError as exc:
            raise ExternalIntegrationError(
                "europe_pmc_fulltext", f"Full-text response for '{normalized}' is not valid UTF-8"
            ) from exc

        return EuropePmcFullTextPayload(
            pmcid=normalized,
            source_url=str(response.request.url),
            retrieved_at=datetime.now(UTC),
            content_hash=content_hash,
            byte_length=len(raw_bytes),
            raw_xml=raw_xml,
        )

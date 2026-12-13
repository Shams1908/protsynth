"""Explicit, configurable candidate paragraph selector for LIT-3B extraction."""

from dataclasses import dataclass

from app.models.publication_full_text import (
    PublicationFullTextVersion,
    PublicationParagraph,
    PublicationSection,
)

DEFAULT_SELECTED_SECTION_TYPES: tuple[str, ...] = ("methods", "results", "abstract")


@dataclass(frozen=True)
class CandidateParagraph:
    paragraph: PublicationParagraph
    section: PublicationSection


def select_candidate_paragraphs(
    version: PublicationFullTextVersion,
    *,
    selected_section_types: list[str] | tuple[str, ...] = DEFAULT_SELECTED_SECTION_TYPES,
) -> list[CandidateParagraph]:
    """Select ordered paragraphs whose section_type matches the configured allowlist."""
    allowed = {s.strip().lower() for s in selected_section_types if s and s.strip()}
    if not allowed:
        return []

    sections_by_id = {sec.id: sec for sec in version.sections}
    candidates: list[CandidateParagraph] = []
    for para in sorted(version.paragraphs, key=lambda p: p.document_paragraph_index):
        sec = sections_by_id.get(para.section_id)
        if sec is not None and sec.section_type.lower() in allowed:
            candidates.append(CandidateParagraph(paragraph=para, section=sec))
    return candidates

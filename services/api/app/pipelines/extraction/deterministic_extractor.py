"""Conservative, context-aware deterministic experimental evidence extractors (LIT-3B).

Every rule defines:
- Recognition pattern
- Required contextual evidence
- Claim category & typed payload
- Exact verbatim source span within paragraph.text
- Explicit abstention conditions (when ambiguous, abstain rather than guess)
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any

from app.domain.enums import CoordinateSystem
from app.models.protein import Protein
from app.pipelines.extraction.normalization import canonicalize_host_name, canonicalize_tag
from app.pipelines.extraction.selector import CandidateParagraph
from app.pipelines.extraction.span_verifier import verify_paragraph_span
from app.schemas.evidence import (
    ClaimCategory,
    ConstructClaimPayload,
    ExperimentalConditionClaimPayload,
    ExpressionHostClaimPayload,
    MutationClaimPayload,
)

EXTRACTOR_VERSION = "deterministic_rule.v1"

# Context gates (require biological/experimental context, not bare pattern matches)
_CONSTRUCT_CTX = re.compile(
    r"\b(construct|cloned|expressed|truncat\w*|domain|fragment|vector|plasmid|tagged|purif\w*)\b",
    re.IGNORECASE,
)
_MUTATION_CTX = re.compile(
    r"\b(mutant|mutation|mutagenesis|substitut\w*|variant|point mutation|replaced|site-directed)\b",
    re.IGNORECASE,
)
_HOST_CTX = re.compile(
    r"\b(express\w*|transform\w*|transfect\w*|cultur\w*|grown|produc\w*|host|strain|cells)\b",
    re.IGNORECASE,
)
_CONDITION_CTX = re.compile(
    r"\b(induc\w*|incubat\w*|express\w*|grown|cultur\w*|temperature|iptg|overnight)\b",
    re.IGNORECASE,
)

# Coordinate frame clues (never infer unknown coordinate frame!)
_COORD_UNIPROT = re.compile(
    r"\b(uniprot|canonical|full[- ]length|wild[- ]type sequence)\b", re.IGNORECASE
)
_COORD_CONSTRUCT = re.compile(r"\b(construct[- ]relative|construct numbering)\b", re.IGNORECASE)
_COORD_PDB = re.compile(r"\b(pdb numbering|crystal structure numbering)\b", re.IGNORECASE)

# Recognition patterns
_RESIDUE_RANGE_RE = re.compile(
    r"\b(?:residues?|amino acids?|aa)\s+(-?\d+)\s*(?:[-–—]|to)\s*(-?\d+)\b",
    re.IGNORECASE,
)
_TAG_RE = re.compile(
    r"\b(6xHis|His6|His-6|6-His|hexahistidine|His-tag|GST|MBP|FLAG|Strep-tag|SUMO)\b",
    re.IGNORECASE,
)
_MUTATION_RE = re.compile(
    r"(?<![A-Za-z0-9])([ACDEFGHIKLMNPQRSTVWY])(\d{1,5})([ACDEFGHIKLMNPQRSTVWY*])(?![A-Za-z0-9])"
)
_HOST_ECOLI_RE = re.compile(
    r"\b(Escherichia coli|E\.\s*coli)"
    r"(?:\s+(BL21\(DE3\)|Rosetta\(DE3\)|DH5[αa]|C41\(DE3\)|C43\(DE3\)))?",
    re.IGNORECASE,
)
_HOST_OTHER_RE = re.compile(
    r"\b(HEK293T|HEK293F|HEK293|Sf9|Pichia pastoris|P\.\s*pastoris|CHO)\b",
    re.IGNORECASE,
)
_TEMP_RE = re.compile(r"\b(\d{1,2}(?:\.\d+)?)\s*°\s*C\b")
_IPTG_RE = re.compile(r"\b(\d+(?:\.\d+)?)\s*(mM|µM|uM)\s+IPTG\b", re.IGNORECASE)
_DURATION_RE = re.compile(
    r"\b(?:for\s+)(\d+(?:\.\d+)?)\s*(h|hr|hrs|hours?|min|minutes?)\b",
    re.IGNORECASE,
)

# Ambiguity & background/negation exclusion gates (sentence-scoped)
_CONTRAST_CONSTRUCT_RE = re.compile(
    r"\b(wild[- ]type|mutant|whereas|while|compared to|respectively)\b", re.IGNORECASE
)
_BACKGROUND_OR_NEGATED_RE = re.compile(
    r"\b("
    r"unlike|previously reported|prior literature|reported previously|"
    r"studied wild[- ]type only|untagged|without\s+(?:a\s+|an\s+)?(?:\w+\s+)?tag|"
    r"not expressed(?:\s+with)?|lacked\s+(?:a\s+|an\s+)?(?:\w+\s+)?tag"
    r")\b",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class ExtractedClaimCandidate:
    claim_category: ClaimCategory
    evidence_type: str
    extracted_claim: str
    assertion_mode: str
    structured_payload: dict[str, Any]
    paragraph_id: str
    quote_text: str
    quote_char_start: int
    quote_char_end: int
    confidence: float


def _detect_explicit_coordinate_system(text: str, protein: Protein) -> CoordinateSystem | None:
    """Return CoordinateSystem ONLY when explicitly indicated in text; otherwise None."""
    if protein.accession and re.search(
        rf"(?<![A-Za-z0-9]){re.escape(protein.accession)}(?![A-Za-z0-9])",
        text,
        re.IGNORECASE,
    ):
        return CoordinateSystem.UNIPROT_CANONICAL
    if _COORD_UNIPROT.search(text):
        return CoordinateSystem.UNIPROT_CANONICAL
    if _COORD_CONSTRUCT.search(text):
        return CoordinateSystem.CONSTRUCT_RELATIVE
    if _COORD_PDB.search(text):
        return CoordinateSystem.PDB_AUTHOR
    return None


def _sentence_span(text: str, match_start: int, match_end: int) -> tuple[int, int]:
    """Expand a match to its enclosing sentence within paragraph.text for exact context."""
    left = text.rfind(". ", 0, match_start)
    start = left + 2 if left != -1 else 0
    right = text.find(". ", match_end)
    end = right + 1 if right != -1 else len(text)
    # Trim leading/trailing whitespace while keeping exact offsets
    while start < end and text[start].isspace():
        start += 1
    while end > start and text[end - 1].isspace():
        end -= 1
    return start, end


def extract_claims_from_paragraph(
    candidate: CandidateParagraph,
    protein: Protein,
) -> list[ExtractedClaimCandidate]:
    """Run all conservative deterministic rules on one candidate paragraph."""
    text = candidate.paragraph.text
    para_id = candidate.paragraph.id
    results: list[ExtractedClaimCandidate] = []

    coord_sys = _detect_explicit_coordinate_system(text, protein)

    # 1. Construct rules (sentence-scoped residue boundaries + tags; abstain on ambiguity/negation)
    if _CONSTRUCT_CTX.search(text):
        range_matches = list(_RESIDUE_RANGE_RE.finditer(text))
        if range_matches:
            # Group residue ranges by their enclosing sentence to detect multi-range ambiguity.
            sentence_ranges: dict[tuple[int, int], list[re.Match[str]]] = {}
            for m in range_matches:
                span = _sentence_span(text, m.start(), m.end())
                sentence_ranges.setdefault(span, []).append(m)

            for (s_start, s_end), matches_in_sent in sentence_ranges.items():
                quote = text[s_start:s_end]
                if _BACKGROUND_OR_NEGATED_RE.search(quote):
                    continue
                sent_tags = sorted(
                    {canonicalize_tag(tm.group(1)) for tm in _TAG_RE.finditer(quote)}
                )
                # Abstain from assigning tags when multiple ranges & multiple distinct tags
                # share one sentence (never guess which tag belongs to which construct).
                if len(matches_in_sent) > 1 and len(sent_tags) > 1:
                    assigned_tags: list[str] = []
                else:
                    assigned_tags = sent_tags

                for m in matches_in_sent:
                    start_res = int(m.group(1))
                    end_res = int(m.group(2))
                    if start_res <= 0 or end_res <= 0 or end_res < start_res or coord_sys is None:
                        continue
                    warnings: list[str] = []
                    if protein.sequence_length is not None and end_res > protein.sequence_length:
                        warnings.append(
                            f"Reported end_residue ({end_res}) exceeds canonical protein "
                            f"sequence_length ({protein.sequence_length}); preserved verbatim."
                        )
                    verify_paragraph_span(
                        paragraph_text=text,
                        quote_text=quote,
                        quote_char_start=s_start,
                        quote_char_end=s_end,
                    )
                    payload = ConstructClaimPayload(
                        construct_name=f"{protein.accession}_{start_res}_{end_res}",
                        start_residue=start_res,
                        end_residue=end_res,
                        coordinate_system=coord_sys,
                        tags=assigned_tags,
                        deletions=[],
                        original_text=m.group(0),
                        validation_warnings=warnings,
                    ).model_dump(mode="json")
                    results.append(
                        ExtractedClaimCandidate(
                            claim_category="construct",
                            evidence_type="experimental_construct",
                            extracted_claim=(
                                f"Reported construct residues {start_res}-{end_res} "
                                f"({coord_sys.value})"
                                + (
                                    f" with tags {', '.join(assigned_tags)}"
                                    if assigned_tags
                                    else ""
                                )
                            ),
                            assertion_mode="explicit",
                            structured_payload=payload,
                            paragraph_id=para_id,
                            quote_text=quote,
                            quote_char_start=s_start,
                            quote_char_end=s_end,
                            confidence=0.80,
                        )
                    )
        else:
            # Tag-only construct mentions: evaluate per sentence and skip negated/background text.
            seen_tag_spans: set[tuple[int, int]] = set()
            for tm in _TAG_RE.finditer(text):
                s_start, s_end = _sentence_span(text, tm.start(), tm.end())
                if (s_start, s_end) in seen_tag_spans:
                    continue
                seen_tag_spans.add((s_start, s_end))
                quote = text[s_start:s_end]
                if not _CONSTRUCT_CTX.search(quote) or _BACKGROUND_OR_NEGATED_RE.search(quote):
                    continue
                sent_tags = sorted(
                    {canonicalize_tag(m2.group(1)) for m2 in _TAG_RE.finditer(quote)}
                )
                if not sent_tags:
                    continue
                verify_paragraph_span(
                    paragraph_text=text,
                    quote_text=quote,
                    quote_char_start=s_start,
                    quote_char_end=s_end,
                )
                payload = ConstructClaimPayload(
                    construct_name=None,
                    start_residue=None,
                    end_residue=None,
                    coordinate_system=None,
                    tags=sent_tags,
                    deletions=[],
                    original_text=tm.group(0),
                    validation_warnings=[],
                ).model_dump(mode="json")
                results.append(
                    ExtractedClaimCandidate(
                        claim_category="construct",
                        evidence_type="experimental_construct",
                        extracted_claim=(
                            f"Reported construct affinity tag(s): {', '.join(sent_tags)}"
                        ),
                        assertion_mode="explicit",
                        structured_payload=payload,
                        paragraph_id=para_id,
                        quote_text=quote,
                        quote_char_start=s_start,
                        quote_char_end=s_end,
                        confidence=0.75,
                    )
                )

    # 2. Mutation rules (require explicit mutation context, coordinate frame, and non-negated sent)
    if _MUTATION_CTX.search(text) and coord_sys is not None:
        for m in _MUTATION_RE.finditer(text):
            wt, pos_str, mut = m.group(1), m.group(2), m.group(3)
            pos = int(pos_str)
            if pos <= 0 or wt == mut:
                continue
            s_start, s_end = _sentence_span(text, m.start(), m.end())
            quote = text[s_start:s_end]
            if not _MUTATION_CTX.search(quote) or _BACKGROUND_OR_NEGATED_RE.search(quote):
                continue
            warnings = []
            if protein.sequence_length is not None and pos > protein.sequence_length:
                warnings.append(
                    f"Reported mutation position ({pos}) exceeds canonical protein "
                    f"sequence_length ({protein.sequence_length}); preserved verbatim."
                )
            verify_paragraph_span(
                paragraph_text=text,
                quote_text=quote,
                quote_char_start=s_start,
                quote_char_end=s_end,
            )
            payload = MutationClaimPayload(
                wild_type=wt,
                position=pos,
                mutant=mut,
                coordinate_system=coord_sys,
                original_text=m.group(0),
                validation_warnings=warnings,
            ).model_dump(mode="json")
            results.append(
                ExtractedClaimCandidate(
                    claim_category="mutation",
                    evidence_type="experimental_mutation",
                    extracted_claim=f"Mentioned substitution {wt}{pos}{mut} ({coord_sys.value})",
                    assertion_mode="explicit",
                    structured_payload=payload,
                    paragraph_id=para_id,
                    quote_text=quote,
                    quote_char_start=s_start,
                    quote_char_end=s_end,
                    confidence=0.75,
                )
            )

    # 3. Expression host rules
    if _HOST_CTX.search(text):
        for m in _HOST_ECOLI_RE.finditer(text):
            raw_host = m.group(1)
            strain = m.group(2)
            s_start, s_end = _sentence_span(text, m.start(), m.end())
            quote = text[s_start:s_end]
            verify_paragraph_span(
                paragraph_text=text,
                quote_text=quote,
                quote_char_start=s_start,
                quote_char_end=s_end,
            )
            host_name = canonicalize_host_name(raw_host)
            payload = ExpressionHostClaimPayload(
                host_name=host_name,
                host_strain=strain,
                expression_system="bacterial",
                original_text=m.group(0),
            ).model_dump(mode="json")
            results.append(
                ExtractedClaimCandidate(
                    claim_category="expression_host",
                    evidence_type="expression_host",
                    extracted_claim=f"Expression host: {host_name}"
                    + (f" {strain}" if strain else ""),
                    assertion_mode="explicit",
                    structured_payload=payload,
                    paragraph_id=para_id,
                    quote_text=quote,
                    quote_char_start=s_start,
                    quote_char_end=s_end,
                    confidence=0.85,
                )
            )
        for m in _HOST_OTHER_RE.finditer(text):
            raw_host = m.group(1)
            s_start, s_end = _sentence_span(text, m.start(), m.end())
            quote = text[s_start:s_end]
            verify_paragraph_span(
                paragraph_text=text,
                quote_text=quote,
                quote_char_start=s_start,
                quote_char_end=s_end,
            )
            host_name = canonicalize_host_name(raw_host)
            system = (
                "insect"
                if "sf9" in host_name.lower()
                else "yeast"
                if "pichia" in host_name.lower()
                else "mammalian"
            )
            payload = ExpressionHostClaimPayload(
                host_name=host_name,
                host_strain=None,
                expression_system=system,
                original_text=m.group(0),
            ).model_dump(mode="json")
            results.append(
                ExtractedClaimCandidate(
                    claim_category="expression_host",
                    evidence_type="expression_host",
                    extracted_claim=f"Expression host: {host_name} ({system})",
                    assertion_mode="explicit",
                    structured_payload=payload,
                    paragraph_id=para_id,
                    quote_text=quote,
                    quote_char_start=s_start,
                    quote_char_end=s_end,
                    confidence=0.85,
                )
            )

    # 4. Experimental condition rules (abstain on ambiguous multi-construct / multi-temp contrast)
    if _CONDITION_CTX.search(text):
        temp_matches = list(_TEMP_RE.finditer(text))
        is_ambiguous_temp = (
            len(temp_matches) > 1 and _CONTRAST_CONSTRUCT_RE.search(text) is not None
        )
        if not is_ambiguous_temp:
            for m in temp_matches:
                val = float(m.group(1))
                s_start, s_end = _sentence_span(text, m.start(), m.end())
                quote = text[s_start:s_end]
                verify_paragraph_span(
                    paragraph_text=text,
                    quote_text=quote,
                    quote_char_start=s_start,
                    quote_char_end=s_end,
                )
                payload = ExperimentalConditionClaimPayload(
                    condition_type="temperature",
                    value=val,
                    unit="C",
                    associated_construct_or_variant=None,
                    original_text=m.group(0),
                    validation_warnings=[],
                ).model_dump(mode="json")
                results.append(
                    ExtractedClaimCandidate(
                        claim_category="experimental_condition",
                        evidence_type="experimental_condition",
                        extracted_claim=f"Experimental temperature: {val:g} °C",
                        assertion_mode="explicit",
                        structured_payload=payload,
                        paragraph_id=para_id,
                        quote_text=quote,
                        quote_char_start=s_start,
                        quote_char_end=s_end,
                        confidence=0.80,
                    )
                )

        for m in _IPTG_RE.finditer(text):
            val = float(m.group(1))
            unit = m.group(2)
            s_start, s_end = _sentence_span(text, m.start(), m.end())
            quote = text[s_start:s_end]
            verify_paragraph_span(
                paragraph_text=text,
                quote_text=quote,
                quote_char_start=s_start,
                quote_char_end=s_end,
            )
            payload = ExperimentalConditionClaimPayload(
                condition_type="iptg_induction",
                value=val,
                unit=unit,
                associated_construct_or_variant=None,
                original_text=m.group(0),
                validation_warnings=[],
            ).model_dump(mode="json")
            results.append(
                ExtractedClaimCandidate(
                    claim_category="experimental_condition",
                    evidence_type="experimental_condition",
                    extracted_claim=f"IPTG induction: {val:g} {unit}",
                    assertion_mode="explicit",
                    structured_payload=payload,
                    paragraph_id=para_id,
                    quote_text=quote,
                    quote_char_start=s_start,
                    quote_char_end=s_end,
                    confidence=0.85,
                )
            )

        for m in _DURATION_RE.finditer(text):
            val = float(m.group(1))
            raw_unit = m.group(2).lower()
            unit = "h" if raw_unit.startswith("h") else "min"
            s_start, s_end = _sentence_span(text, m.start(), m.end())
            quote = text[s_start:s_end]
            verify_paragraph_span(
                paragraph_text=text,
                quote_text=quote,
                quote_char_start=s_start,
                quote_char_end=s_end,
            )
            payload = ExperimentalConditionClaimPayload(
                condition_type="induction_duration",
                value=val,
                unit=unit,
                associated_construct_or_variant=None,
                original_text=m.group(0),
                validation_warnings=[],
            ).model_dump(mode="json")
            results.append(
                ExtractedClaimCandidate(
                    claim_category="experimental_condition",
                    evidence_type="experimental_condition",
                    extracted_claim=f"Induction duration: {val:g} {unit}",
                    assertion_mode="explicit",
                    structured_payload=payload,
                    paragraph_id=para_id,
                    quote_text=quote,
                    quote_char_start=s_start,
                    quote_char_end=s_end,
                    confidence=0.75,
                )
            )

    return results

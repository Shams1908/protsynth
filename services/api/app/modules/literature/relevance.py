"""Deterministic heuristic relevance assessment for Protein–Publication pairs (LIT-2).

IMPORTANT SCIENTIFIC INTEGRITY NOTICE:
Weights and tier thresholds in this module are **deterministic heuristics** for
triage only — they are NOT scientifically validated proof of relevance and never
replace human verification or experimental evidence extraction.
"""

from __future__ import annotations

import hashlib
import json
import re
from dataclasses import dataclass
from typing import Any

from app.models.protein import Protein
from app.models.publication import Publication

RELEVANCE_RULE_VERSION = "lit2.heuristic.v1"
SCORING_METHOD = "deterministic_heuristic"

# Short English words / common acronyms that frequently collide with gene symbols.
AMBIGUOUS_GENE_SYMBOLS: frozenset[str] = frozenset(
    {
        "ACT",
        "ALL",
        "ARE",
        "ARM",
        "BAD",
        "CAN",
        "CAT",
        "END",
        "FOR",
        "HAS",
        "KIT",
        "MAP",
        "MAX",
        "MAY",
        "MET",
        "NOT",
        "RUN",
        "SET",
        "TOP",
        "WAS",
    }
)

# Common model-organism aliases: canonical lowercase scientific name -> common/abbreviated tokens.
ORGANISM_COMMON_NAMES: dict[str, tuple[str, ...]] = {
    "homo sapiens": ("human", "humans", "h. sapiens"),
    "escherichia coli": ("e. coli",),
    "mus musculus": ("mouse", "mice", "murine", "m. musculus"),
    "rattus norvegicus": ("rat", "rats", "r. norvegicus"),
    "saccharomyces cerevisiae": ("budding yeast", "baker's yeast", "s. cerevisiae"),
    "drosophila melanogaster": ("fruit fly", "d. melanogaster"),
    "caenorhabditis elegans": ("c. elegans",),
    "danio rerio": ("zebrafish", "d. rerio"),
    "arabidopsis thaliana": ("arabidopsis", "a. thaliana"),
}


def compute_protein_metadata_hash(protein: Protein) -> str:
    """Compute SHA-256 of canonical protein fields used in relevance scoring."""
    payload = {
        "accession": (protein.accession or "").strip(),
        "name": (protein.name or "").strip(),
        "organism": (protein.organism or "").strip() or None,
        "gene_names": sorted(
            {(g or "").strip() for g in (protein.gene_names or []) if (g or "").strip()}
        ),
    }
    encoded = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def compute_publication_metadata_hash(publication: Publication) -> str:
    """Compute SHA-256 of canonical publication fields used in relevance scoring."""
    payload = {
        "title": (publication.title or "").strip(),
        "abstract": (publication.abstract or "").strip() or None,
        "keywords": sorted(
            {(k or "").strip() for k in (publication.keywords or []) if (k or "").strip()}
        ),
    }
    encoded = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


@dataclass(frozen=True)
class RelevanceAssessmentResult:
    tier: str
    score: float
    signals: list[dict[str, Any]]
    rule_version: str
    protein_metadata_hash: str
    publication_metadata_hash: str


def _word_boundary_match(token: str, text: str, *, case_sensitive: bool = False) -> bool:
    if not token or not text:
        return False
    flags = 0 if case_sensitive else re.IGNORECASE
    pattern = rf"(?<![A-Za-z0-9]){re.escape(token)}(?![A-Za-z0-9])"
    return re.search(pattern, text, flags=flags) is not None


def _is_ambiguous_symbol(symbol: str) -> bool:
    upper = symbol.strip().upper()
    return len(upper) <= 4 or upper in AMBIGUOUS_GENE_SYMBOLS


def assess_protein_publication_relevance(
    protein: Protein, publication: Publication
) -> RelevanceAssessmentResult:
    """Deterministically score a candidate publication against a specific protein."""
    title = (publication.title or "").strip()
    abstract = (publication.abstract or "").strip()
    keywords_text = " | ".join((k or "").strip() for k in (publication.keywords or []) if k)
    fields: list[tuple[str, str]] = [
        ("title", title),
        ("abstract", abstract),
        ("keywords", keywords_text),
    ]

    signals: list[dict[str, Any]] = []
    # Deduplicate repeated occurrences per (signal_type, field) so repetition cannot inflate score.
    emitted_keys: set[tuple[str, str]] = set()

    def _emit(
        signal_type: str,
        field: str,
        matched_token: str,
        weight: float,
        polarity: str,
        note: str,
    ) -> None:
        key = (signal_type, field)
        if key in emitted_keys:
            return
        emitted_keys.add(key)
        signals.append(
            {
                "signal_type": signal_type,
                "field": field,
                "matched_token": matched_token,
                "weight": weight,
                "polarity": polarity,
                "note": note,
            }
        )

    if not abstract:
        _emit(
            "no_abstract_available",
            "abstract",
            "",
            0.0,
            "diagnostic",
            "Publication has no abstract; assessment relied on title/keywords only.",
        )

    # 1. Exact UniProt accession match
    accession = (protein.accession or "").strip()
    has_accession = False
    if accession:
        for field_name, text in fields:
            if _word_boundary_match(accession, text, case_sensitive=False):
                has_accession = True
                weight = 0.50 if field_name == "title" else 0.45
                _emit(
                    "accession_exact",
                    field_name,
                    accession,
                    weight,
                    "positive",
                    f"Exact accession match in {field_name}.",
                )

    # 2. Protein name exact phrase match (min 5 chars to avoid noise)
    protein_name = (protein.name or "").strip()
    has_protein_name = False
    if len(protein_name) >= 5:
        for field_name, text in fields:
            if _word_boundary_match(protein_name, text, case_sensitive=False):
                has_protein_name = True
                weight = 0.35 if field_name == "title" else 0.25
                _emit(
                    "protein_name_exact",
                    field_name,
                    protein_name,
                    weight,
                    "positive",
                    f"Protein name phrase match in {field_name}.",
                )

    # 3. Organism signals: species > genus-only > common name; detect organism conflict
    target_org = (protein.organism or "").strip()
    target_org_lower = target_org.lower()
    has_exact_species = False
    has_any_target_org = False

    if target_org:
        genus = target_org.split()[0] if target_org.split() else ""
        common_aliases = ORGANISM_COMMON_NAMES.get(target_org_lower, ())

        for field_name, text in fields:
            if _word_boundary_match(target_org, text, case_sensitive=False):
                has_exact_species = True
                has_any_target_org = True
                _emit(
                    "organism_exact_species",
                    field_name,
                    target_org,
                    0.15,
                    "positive",
                    f"Exact species match in {field_name}.",
                )
            elif len(genus) >= 4 and _word_boundary_match(genus, text, case_sensitive=False):
                has_any_target_org = True
                _emit(
                    "organism_genus_only",
                    field_name,
                    genus,
                    0.08,
                    "positive",
                    f"Genus-level organism match in {field_name}.",
                )
            else:
                for alias in common_aliases:
                    if _word_boundary_match(alias, text, case_sensitive=False):
                        has_any_target_org = True
                        _emit(
                            "organism_common_name",
                            field_name,
                            alias,
                            0.06,
                            "positive",
                            f"Common-name organism match in {field_name}.",
                        )
                        break

        # Organism conflict check: another model organism explicitly named while target absent
        if not has_any_target_org:
            combined = f"{title} {abstract}"
            for other_sci, other_aliases in ORGANISM_COMMON_NAMES.items():
                if other_sci == target_org_lower:
                    continue
                if _word_boundary_match(other_sci, combined, case_sensitive=False):
                    _emit(
                        "organism_conflict",
                        "title" if _word_boundary_match(other_sci, title) else "abstract",
                        other_sci,
                        -0.15,
                        "negative",
                        f"Different species '{other_sci}' mentioned while target organism absent.",
                    )
                    break
                for alias in other_aliases:
                    if len(alias) >= 4 and _word_boundary_match(
                        alias, combined, case_sensitive=False
                    ):
                        _emit(
                            "organism_conflict",
                            "title" if _word_boundary_match(alias, title) else "abstract",
                            alias,
                            -0.15,
                            "negative",
                            f"Different organism alias '{alias}' mentioned while target absent.",
                        )
                        break
                else:
                    continue
                break

    # 4. Gene symbol matches (cautious handling of ambiguous short symbols)
    has_corroboration = has_accession or has_protein_name or has_exact_species
    for raw_gene in protein.gene_names or []:
        gene = (raw_gene or "").strip()
        if len(gene) < 2:
            continue
        ambiguous = _is_ambiguous_symbol(gene)
        for field_name, text in fields:
            # For short/stopword symbols require exact case match; still classify cautiously
            matched = _word_boundary_match(gene, text, case_sensitive=ambiguous)
            if not matched:
                continue
            if ambiguous and not has_corroboration:
                _emit(
                    "gene_symbol_ambiguous",
                    field_name,
                    gene,
                    0.05,
                    "ambiguous",
                    (
                        f"Short/ambiguous gene symbol '{gene}' matched in {field_name} "
                        "without corroborating accession, protein name, or exact species."
                    ),
                )
            else:
                weight = 0.30 if field_name == "title" else 0.20
                _emit(
                    "gene_symbol_unambiguous",
                    field_name,
                    gene,
                    weight,
                    "positive",
                    f"Gene symbol '{gene}' matched in {field_name}.",
                )

    raw_score = sum(float(s["weight"]) for s in signals)
    score = round(max(0.0, min(1.0, raw_score)), 3)

    if has_accession or score >= 0.60:
        tier = "high"
    elif score >= 0.30:
        tier = "medium"
    else:
        tier = "low"

    return RelevanceAssessmentResult(
        tier=tier,
        score=score,
        signals=signals,
        rule_version=RELEVANCE_RULE_VERSION,
        protein_metadata_hash=compute_protein_metadata_hash(protein),
        publication_metadata_hash=compute_publication_metadata_hash(publication),
    )

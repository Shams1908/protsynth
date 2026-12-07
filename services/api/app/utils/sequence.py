"""Deterministic BioPython sequence utilities.

Sequence parsing, validation, and residue-level operations must remain
deterministic and independently testable — never delegated to an LLM.
"""

from dataclasses import dataclass

from Bio.Seq import Seq
from Bio.SeqUtils import molecular_weight

STANDARD_AMINO_ACIDS = set("ACDEFGHIKLMNPQRSTVWYBXZJUO")


@dataclass(frozen=True)
class SequenceSummary:
    cleaned_sequence: str
    length: int
    molecular_weight_da: float | None


def normalize_protein_sequence(raw_sequence: str) -> str:
    """Strip whitespace/FASTA headers and uppercase a protein sequence."""
    lines = [
        line.strip()
        for line in raw_sequence.strip().splitlines()
        if line.strip() and not line.strip().startswith(">")
    ]
    cleaned = "".join(lines).replace(" ", "").upper()
    invalid = sorted(set(cleaned) - STANDARD_AMINO_ACIDS)
    if invalid:
        raise ValueError(f"Invalid amino acid symbol(s): {', '.join(invalid)}")
    return cleaned


def summarize_protein_sequence(raw_sequence: str) -> SequenceSummary:
    """Compute deterministic sequence length and molecular weight using BioPython."""
    cleaned = normalize_protein_sequence(raw_sequence)
    if not cleaned:
        return SequenceSummary(cleaned_sequence="", length=0, molecular_weight_da=None)

    seq = Seq(cleaned)
    mw: float | None = None
    # BioPython molecular_weight raises on ambiguous residues (B, X, Z, J, U, O)
    if set(cleaned).issubset(set("ACDEFGHIKLMNPQRSTVWY")):
        mw = round(float(molecular_weight(seq, seq_type="protein")), 2)

    return SequenceSummary(
        cleaned_sequence=cleaned,
        length=len(seq),
        molecular_weight_da=mw,
    )

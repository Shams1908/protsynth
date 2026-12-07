# Scientific Validation Principles

- **BioPython Determinism:** Sequence normalization, length, molecular weight, and alignment operations are implemented deterministically in Python/BioPython and unit-tested independently.
- **Residue Mapping:** Sequence-to-structure residue numbering (e.g., via PDBe-SIFTS or deterministic alignment) is never delegated to an LLM.
- **Structure Prioritization:** When both experimental (RCSB PDB) and predicted (AlphaFold DB) structures exist for a target, experimental structures are prioritized and both are labeled explicitly.
- **Human-in-the-Loop:** Reviewers can verify, reject, or dispute extracted claims via `ReviewRecord` audit entries.

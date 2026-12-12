"""Deterministic offline fixtures for Vertical Slice 1 (UniProt -> Sequence -> DB)."""

from typing import Any

from app.integrations.uniprot.schemas import UniProtEntryPayload

VALID_ACCESSION = "SYNTH_P00001"
MISSING_ACCESSION = "MISSING_ACC_99999"
VALID_SEQUENCE = "MKTAYIAKQRQISFVKSHFSRQ"
INVALID_SEQUENCE = "MKTAY123!@#"

MOCK_UNIPROT_RAW_RESPONSE: dict[str, object] = {
    "primaryAccession": VALID_ACCESSION,
    "proteinDescription": {
        "recommendedName": {"fullName": {"value": "Synthetic Fixture Kinase"}}
    },
    "organism": {"scientificName": "Escherichia coli"},
    "genes": [{"geneName": {"value": "synK"}}],
    "sequence": {"value": VALID_SEQUENCE, "length": len(VALID_SEQUENCE)},
}


class MockUniProtClient:
    """Offline mock implementing UniProtIntegrationProtocol for deterministic tests."""

    def __init__(self) -> None:
        self._entries: dict[str, UniProtEntryPayload] = {
            VALID_ACCESSION: UniProtEntryPayload(
                primary_accession=VALID_ACCESSION,
                protein_name="Synthetic Fixture Kinase",
                organism_name="Escherichia coli",
                sequence=VALID_SEQUENCE,
                gene_names=["synK"],
                raw_annotations={"fixture": True},
                source="uniprot_mock",
            )
        }

    async def fetch_by_accession(self, accession: str) -> UniProtEntryPayload | None:
        return self._entries.get(accession)

    async def search_entries(
        self, query: str, organism: str | None = None, limit: int = 20
    ) -> list[UniProtEntryPayload]:
        q = query.lower()
        results = [
            entry
            for entry in self._entries.values()
            if q in entry.primary_accession.lower() or q in entry.protein_name.lower()
        ]
        if organism:
            org = organism.lower()
            results = [e for e in results if e.organism_name and org in e.organism_name.lower()]
        return results[:limit]


SECOND_ACCESSION = "SYNTH_P00002"
SECOND_SEQUENCE = "MSTNPKPQRK"


def make_raw_uniprot_entry(
    accession: str = VALID_ACCESSION,
    *,
    protein_name: str | None = "Synthetic Fixture Kinase",
    organism: str | None = "Escherichia coli",
    sequence: str | None = VALID_SEQUENCE,
    genes: list[str] | tuple[str, ...] | None = ("synK",),
    uni_prot_kb_id: str | None = "SYNTH_ECOLI",
) -> dict[str, Any]:
    """Build a raw UniProtKB-shaped JSON entry for mocked HTTP responses.

    Any field can be set to ``None`` to simulate a partial/malformed payload.
    """
    entry: dict[str, Any] = {"primaryAccession": accession}
    if uni_prot_kb_id is not None:
        entry["uniProtkbId"] = uni_prot_kb_id
    if protein_name is not None:
        entry["proteinDescription"] = {
            "recommendedName": {"fullName": {"value": protein_name}}
        }
    if organism is not None:
        entry["organism"] = {"scientificName": organism}
    if genes is not None:
        entry["genes"] = [{"geneName": {"value": gene}} for gene in genes]
    if sequence is not None:
        entry["sequence"] = {"value": sequence, "length": len(sequence)}
    return entry

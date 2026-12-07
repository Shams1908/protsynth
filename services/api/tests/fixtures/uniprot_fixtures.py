"""Deterministic offline fixtures for Vertical Slice 1 (UniProt -> Sequence -> DB)."""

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

"""Concrete UniProt integration client (P3 Phase 1).

Implements :class:`app.integrations.uniprot.schemas.UniProtIntegrationProtocol`
against the UniProt REST API (``https://rest.uniprot.org``).

Design notes
------------
- All external HTTP access is isolated inside this integration layer; the
  sequence utilities never perform network calls.
- HTTP behaviour is fully mockable via the shared
  :class:`~app.integrations.base.ScientificIntegrationClient` ``transport``
  parameter (unit tests never touch the live UniProt API).
- Retrieval provenance (source name, accession, source URL, tz-aware retrieval
  timestamp) is preserved on the payload's ``raw_annotations`` because the
  reused ``UniProtEntryPayload`` contract has no dedicated provenance field.
- A missing accession (HTTP 404) returns ``None``; genuine failures, malformed
  payloads and rate limiting raise ``ExternalIntegrationError``.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from pydantic import ValidationError

from app.core.exceptions import ExternalIntegrationError
from app.integrations.base import ScientificIntegrationClient
from app.integrations.uniprot.schemas import UniProtEntryPayload

__all__ = ["UniProtClient"]

#: Fields requested for search results (JSON entries already carry the sequence).
_SEARCH_FIELDS = "accession,id,protein_name,gene_names,organism_name,sequence"


class UniProtClient(ScientificIntegrationClient):
    """Deterministic client for UniProt (no requests executed at startup)."""

    source_name = "uniprot"
    base_url = "https://rest.uniprot.org"

    async def fetch_by_accession(self, accession: str) -> UniProtEntryPayload | None:
        """Fetch a single UniProt entry by accession; return ``None`` if absent."""
        accession = (accession or "").strip()
        if not accession:
            raise ValueError("accession must be a non-empty string")

        response = await self._get_response(f"uniprotkb/{accession}.json")
        if response.status_code == 404:
            return None
        self._raise_for_status(response)
        payload = self._decode_json(response)
        retrieved_at = datetime.now(UTC)
        return self._parse_entry(
            payload,
            fallback_accession=accession,
            source_url=str(response.request.url),
            retrieved_at=retrieved_at,
        )

    async def search_entries(
        self, query: str, organism: str | None = None, limit: int = 20
    ) -> list[UniProtEntryPayload]:
        """Search UniProtKB by free-text query and optional organism filter."""
        query = (query or "").strip()
        if not query:
            raise ValueError("query must be a non-empty string")

        lucene_query = f"({query})"
        if organism:
            lucene_query += f' AND (organism_name:"{organism.strip()}")'

        params: dict[str, Any] = {
            "query": lucene_query,
            "size": int(limit),
            "format": "json",
            "fields": _SEARCH_FIELDS,
        }
        response = await self._get_response("uniprotkb/search", params=params)
        self._raise_for_status(response)
        payload = self._decode_json(response)

        results = payload.get("results") if isinstance(payload, dict) else None
        if not isinstance(results, list):
            raise ExternalIntegrationError(
                self.source_name, "Malformed UniProt search response: missing 'results' list"
            )

        retrieved_at = datetime.now(UTC)
        source_url = str(response.request.url)
        return [
            self._parse_entry(
                entry,
                fallback_accession="",
                source_url=source_url,
                retrieved_at=retrieved_at,
            )
            for entry in results
        ]

    # ------------------------------------------------------------------
    # Response parsing
    # ------------------------------------------------------------------
    def _parse_entry(
        self,
        payload: Any,
        *,
        fallback_accession: str,
        source_url: str,
        retrieved_at: datetime,
    ) -> UniProtEntryPayload:
        """Convert a raw UniProtKB JSON entry into the typed payload contract."""
        if not isinstance(payload, dict):
            raise ExternalIntegrationError(
                self.source_name, "Malformed UniProt entry: expected a JSON object"
            )

        primary_accession = str(payload.get("primaryAccession") or fallback_accession or "")
        if not primary_accession:
            raise ExternalIntegrationError(
                self.source_name, "Malformed UniProt entry: missing primaryAccession"
            )

        protein_name = self._extract_protein_name(payload) or ""
        organism_name = self._extract_organism_name(payload)
        sequence = self._extract_sequence(payload)
        gene_names = self._extract_gene_names(payload)

        raw_annotations: dict[str, Any] = {
            "provenance": {
                "source_name": self.source_name,
                "source_identifier": primary_accession,
                "source_url": source_url,
                "retrieved_at": retrieved_at.isoformat(),
            },
            "uniProtkb_id": payload.get("uniProtkbId"),
            "entry_type": payload.get("entryType"),
            "sequence_length_reported": self._extract_sequence_length(payload),
        }

        try:
            return UniProtEntryPayload(
                primary_accession=primary_accession,
                protein_name=protein_name,
                organism_name=organism_name,
                sequence=sequence,
                gene_names=gene_names,
                raw_annotations=raw_annotations,
                source="uniprot",
            )
        except ValidationError as exc:
            raise ExternalIntegrationError(
                self.source_name,
                f"Malformed UniProt entry for '{primary_accession}': {exc.error_count()} "
                "validation error(s)",
            ) from exc

    @staticmethod
    def _extract_protein_name(payload: dict[str, Any]) -> str | None:
        description = payload.get("proteinDescription")
        if not isinstance(description, dict):
            return None

        recommended = description.get("recommendedName")
        if isinstance(recommended, dict):
            value = UniProtClient._full_name_value(recommended.get("fullName"))
            if value:
                return value

        for key in ("submissionNames", "alternativeNames"):
            candidates = description.get(key)
            if isinstance(candidates, list):
                for candidate in candidates:
                    if isinstance(candidate, dict):
                        value = UniProtClient._full_name_value(candidate.get("fullName"))
                        if value:
                            return value
        return None

    @staticmethod
    def _full_name_value(full_name: Any) -> str | None:
        if isinstance(full_name, dict):
            value = full_name.get("value")
            if isinstance(value, str) and value.strip():
                return value.strip()
        return None

    @staticmethod
    def _extract_organism_name(payload: dict[str, Any]) -> str | None:
        organism = payload.get("organism")
        if isinstance(organism, dict):
            name = organism.get("scientificName")
            if isinstance(name, str) and name.strip():
                return name.strip()
        return None

    @staticmethod
    def _extract_sequence(payload: dict[str, Any]) -> str | None:
        sequence_block = payload.get("sequence")
        if isinstance(sequence_block, dict):
            value = sequence_block.get("value")
            if isinstance(value, str):
                return value
        return None

    @staticmethod
    def _extract_sequence_length(payload: dict[str, Any]) -> int | None:
        sequence_block = payload.get("sequence")
        if isinstance(sequence_block, dict):
            reported = sequence_block.get("length")
            if isinstance(reported, int):
                return reported
        return None

    @staticmethod
    def _extract_gene_names(payload: dict[str, Any]) -> list[str]:
        names: list[str] = []
        genes = payload.get("genes")
        if not isinstance(genes, list):
            return names
        for gene in genes:
            if not isinstance(gene, dict):
                continue
            gene_name = gene.get("geneName")
            if isinstance(gene_name, dict):
                value = gene_name.get("value")
                if isinstance(value, str) and value.strip():
                    names.append(value.strip())
        return names

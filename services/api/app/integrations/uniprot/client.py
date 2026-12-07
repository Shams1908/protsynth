"""Isolated integration client for uniprot."""

from app.integrations.base import ScientificIntegrationClient


class UniProtClient(ScientificIntegrationClient):
    """Deterministic client for uniprot (no requests executed at startup)."""

    source_name = "uniprot"
    base_url = "https://rest.uniprot.org"

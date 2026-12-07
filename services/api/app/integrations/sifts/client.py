"""Isolated integration client for sifts."""

from app.integrations.base import ScientificIntegrationClient


class PdbeSiftsClient(ScientificIntegrationClient):
    """Deterministic client for sifts (no requests executed at startup)."""

    source_name = "sifts"
    base_url = "https://www.ebi.ac.uk/pdbe/api"

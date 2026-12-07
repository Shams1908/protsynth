"""Isolated integration client for alphafold."""

from app.integrations.base import ScientificIntegrationClient


class AlphaFoldDbClient(ScientificIntegrationClient):
    """Deterministic client for alphafold (no requests executed at startup)."""

    source_name = "alphafold"
    base_url = "https://alphafold.ebi.ac.uk/api"

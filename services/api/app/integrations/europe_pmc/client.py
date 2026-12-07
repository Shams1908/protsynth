"""Isolated integration client for europe_pmc."""

from app.integrations.base import ScientificIntegrationClient


class EuropePmcClient(ScientificIntegrationClient):
    """Deterministic client for europe_pmc (no requests executed at startup)."""

    source_name = "europe_pmc"
    base_url = "https://www.ebi.ac.uk/europepmc/webservices/rest"

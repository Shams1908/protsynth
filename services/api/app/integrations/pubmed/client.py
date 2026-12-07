"""Isolated integration client for pubmed."""

from app.integrations.base import ScientificIntegrationClient


class PubMedClient(ScientificIntegrationClient):
    """Deterministic client for pubmed (no requests executed at startup)."""

    source_name = "pubmed"
    base_url = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils"

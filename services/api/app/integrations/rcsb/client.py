"""Isolated integration client for rcsb."""

from app.integrations.base import ScientificIntegrationClient


class RcsbPdbClient(ScientificIntegrationClient):
    """Deterministic client for rcsb (no requests executed at startup)."""

    source_name = "rcsb"
    base_url = "https://data.rcsb.org"

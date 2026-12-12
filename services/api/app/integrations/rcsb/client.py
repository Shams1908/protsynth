"""Isolated integration client for RCSB PDB (P3).

RCSB metadata lives at ``data.rcsb.org``, while coordinate files are served from
``files.rcsb.org/download``. This client therefore builds an absolute coordinate
URL from a *validated* PDB identifier obtained from a persisted structure
record. It never accepts an arbitrary URL from a caller.

Behaviour
---------
- A missing entry (HTTP 404) returns ``None`` (absent, not an error).
- Rate limiting / other HTTP failures raise ``ExternalIntegrationError``.
- Timeouts raise ``UpstreamTimeoutError`` (a subclass of the above).
- A response without atom records raises ``InvalidStructureDataError``.
- HTTP behaviour is fully mockable via the inherited ``transport`` parameter.
"""

from __future__ import annotations

import re
from datetime import UTC, datetime

from app.core.exceptions import InvalidStructureDataError
from app.integrations.base import ScientificIntegrationClient
from app.integrations.rcsb.schemas import RcsbCoordinatesPayload

__all__ = ["COORDINATES_BASE_URL", "RcsbPdbClient", "is_valid_pdb_id"]

#: RCSB PDB identifiers are exactly four alphanumeric characters. Restricting
#: the shape prevents path traversal and arbitrary external URL construction.
_PDB_ID_PATTERN = re.compile(r"^[A-Za-z0-9]{4}$")

COORDINATES_BASE_URL = "https://files.rcsb.org/download"


def is_valid_pdb_id(value: str) -> bool:
    """Return whether ``value`` normalizes to a valid 4-character PDB identifier.

    This is the single source of truth for the identifier rule, reused by
    callers (e.g. the structure service) that must reject malformed persisted
    identifiers before invoking the integration.
    """
    return _PDB_ID_PATTERN.match((value or "").strip().upper()) is not None


class RcsbPdbClient(ScientificIntegrationClient):
    """Deterministic client for RCSB PDB (no requests executed at startup)."""

    source_name = "rcsb"
    base_url = "https://data.rcsb.org"

    async def fetch_coordinates(self, pdb_id: str) -> RcsbCoordinatesPayload | None:
        """Retrieve PDB coordinates for one validated PDB identifier."""
        normalized = (pdb_id or "").strip().upper()
        if not is_valid_pdb_id(normalized):
            raise ValueError("pdb_id must be a 4-character alphanumeric PDB identifier")

        url = f"{COORDINATES_BASE_URL}/{normalized}.pdb"
        response = await self._get_response_absolute(url)

        if response.status_code == 404:
            return None
        self._raise_for_status(response)

        coordinates = response.text or ""
        if "ATOM  " not in coordinates and "HETATM" not in coordinates:
            raise InvalidStructureDataError(
                self.source_name,
                f"coordinates for '{normalized}' contain no atom records",
            )

        return RcsbCoordinatesPayload(
            pdb_id=normalized,
            coordinates=coordinates,
            source_name=self.source_name,
            source_identifier=normalized,
            source_url=str(response.request.url),
            retrieved_at=datetime.now(UTC),
        )
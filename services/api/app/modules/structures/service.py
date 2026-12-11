"""Structure orchestration services (P2).

Coordinate retrieval is delegated to the existing P3 RCSB integration. This
service only resolves the persisted structure, enforces the resource and
provenance boundaries, and maps the integration payload into the API schema. It
never fetches an arbitrary client-supplied URL and never fabricates coordinates.
"""

from __future__ import annotations

from app.core.exceptions import (
    ExternalStructureUnavailableError,
    NotFoundError,
    StructureCoordinatesUnavailableError,
)
from app.integrations.rcsb.client import is_valid_pdb_id
from app.integrations.rcsb.schemas import RcsbCoordinatesProtocol
from app.repositories.structure_repository import StructureRepository
from app.schemas.structure import StructureCoordinatesRead

__all__ = ["StructureCoordinateService"]


class StructureCoordinateService:
    """Resolve a persisted structure and retrieve its coordinates via RCSB."""

    def __init__(
        self,
        repository: StructureRepository,
        client: RcsbCoordinatesProtocol,
    ) -> None:
        self._repository = repository
        self._client = client

    async def get_coordinates(self, structure_id: str) -> StructureCoordinatesRead:
        """Return coordinates for a persisted structure.

        Raises:
            NotFoundError: the structure UUID is not persisted.
            StructureCoordinatesUnavailableError: the record has no valid PDB id.
            ExternalStructureUnavailableError: RCSB has no entry for the PDB id.
        """
        structure = self._repository.get_by_id(structure_id)
        if structure is None:
            raise NotFoundError("Structure", structure_id)

        pdb_id = (structure.pdb_id or "").strip()
        if not pdb_id or not is_valid_pdb_id(pdb_id):
            raise StructureCoordinatesUnavailableError(structure_id)

        payload = await self._client.fetch_coordinates(pdb_id)
        if payload is None:
            raise ExternalStructureUnavailableError(pdb_id)

        return StructureCoordinatesRead(
            structure_id=structure.id,
            protein_id=structure.protein_id,
            pdb_id=payload.pdb_id,
            format=payload.format,
            coordinates=payload.coordinates,
            source=payload.source_name,
            source_url=payload.source_url,
            retrieved_at=payload.retrieved_at,
            provenance=structure.provenance,
        )
"""Centralized domain exceptions and FastAPI exception handlers."""

from typing import Any

from fastapi import FastAPI, Request, status
from fastapi.responses import JSONResponse


class ProtSynthError(Exception):
    """Base application exception with structured error envelope."""

    def __init__(
        self,
        code: str,
        message: str,
        status_code: int = status.HTTP_500_INTERNAL_SERVER_ERROR,
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code
        self.details = details or {}


class NotFoundError(ProtSynthError):
    """Raised when a requested domain entity does not exist."""

    def __init__(self, entity: str, entity_id: str) -> None:
        super().__init__(
            code="NOT_FOUND",
            message=f"{entity} '{entity_id}' was not found.",
            status_code=status.HTTP_404_NOT_FOUND,
            details={"entity": entity, "id": entity_id},
        )


class EndpointNotImplementedError(ProtSynthError):
    """Raised explicitly for skeleton endpoints not yet backed by live pipelines."""

    def __init__(self, feature: str, details: dict[str, Any] | None = None) -> None:
        super().__init__(
            code="NOT_IMPLEMENTED",
            message=f"{feature} is not yet implemented in this initialization milestone.",
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            details=details or {},
        )


class ExternalIntegrationError(ProtSynthError):
    """Raised when an external scientific data source fails or times out."""

    def __init__(self, source: str, message: str) -> None:
        super().__init__(
            code="EXTERNAL_INTEGRATION_ERROR",
            message=f"Integration '{source}' failed: {message}",
            status_code=status.HTTP_502_BAD_GATEWAY,
            details={"source": source},
        )


class UpstreamTimeoutError(ExternalIntegrationError):
    """Raised when an external scientific data source times out.

    Subclasses :class:`ExternalIntegrationError` so existing callers that catch
    the general integration error keep working, while allowing the API layer to
    report a distinct ``504`` timeout outcome.
    """

    def __init__(self, source: str, message: str) -> None:
        super().__init__(source, message)
        self.code = "UPSTREAM_TIMEOUT"
        self.status_code = status.HTTP_504_GATEWAY_TIMEOUT


class StructureCoordinatesUnavailableError(ProtSynthError):
    """Raised when a persisted structure has no external PDB identifier."""

    def __init__(self, structure_id: str) -> None:
        super().__init__(
            code="STRUCTURE_COORDINATES_UNAVAILABLE",
            message=(
                f"Structure '{structure_id}' has no external PDB identifier, so "
                "coordinates cannot be retrieved."
            ),
            status_code=422,
            details={"structure_id": structure_id},
        )


class ExternalStructureUnavailableError(ProtSynthError):
    """Raised when the external source has no entry for a persisted structure."""

    def __init__(self, pdb_id: str) -> None:
        super().__init__(
            code="EXTERNAL_STRUCTURE_UNAVAILABLE",
            message=f"External structure '{pdb_id}' is not available from the source.",
            status_code=status.HTTP_404_NOT_FOUND,
            details={"pdb_id": pdb_id},
        )


class InvalidStructureDataError(ProtSynthError):
    """Raised when retrieved structure data is malformed or unsupported."""

    def __init__(self, source: str, message: str) -> None:
        super().__init__(
            code="INVALID_STRUCTURE_DATA",
            message=f"Invalid structure data from '{source}': {message}",
            status_code=status.HTTP_502_BAD_GATEWAY,
            details={"source": source},
        )


class UnsupportedEntityTypeError(ProtSynthError):
    """Raised when evidence is requested for an entity type that is not supported."""

    def __init__(self, entity_type: str, supported: list[str]) -> None:
        super().__init__(
            code="UNSUPPORTED_ENTITY_TYPE",
            message=f"Entity type '{entity_type}' is not supported for evidence lookup.",
            status_code=422,
            details={"entity_type": entity_type, "supported": supported},
        )


class SequenceValidationError(ProtSynthError):
    """Raised when an input sequence is invalid or unsupported for comparison."""

    def __init__(self, message: str, details: dict[str, Any] | None = None) -> None:
        super().__init__(
            code="INVALID_SEQUENCE",
            message=message,
            status_code=422,
            details=details or {},
        )


class InvalidReviewTransitionError(ProtSynthError):
    """Raised when a review decision is not a permitted lifecycle transition."""

    def __init__(self, current: str, requested: str, allowed: list[str]) -> None:
        super().__init__(
            code="INVALID_REVIEW_TRANSITION",
            message=(
                f"Cannot move a finding from '{current}' to '{requested}'. "
                "The original decision history is preserved."
            ),
            status_code=status.HTTP_409_CONFLICT,
            details={"current_status": current, "requested_status": requested, "allowed": allowed},
        )


class ReviewConflictError(ProtSynthError):
    """Raised when a concurrent decision already advanced the finding's version."""

    def __init__(self, finding_id: str, expected: int, actual: int) -> None:
        super().__init__(
            code="REVIEW_CONFLICT",
            message=(
                "This finding was modified by another review decision. "
                "Reload the review item and retry."
            ),
            status_code=status.HTTP_409_CONFLICT,
            details={
                "finding_id": finding_id,
                "expected_version": expected,
                "actual_version": actual,
            },
        )


class AIProviderUnavailableError(ProtSynthError):
    """Raised when the configured AI provider is not available/configured."""

    def __init__(self, message: str) -> None:
        super().__init__(
            code="AI_PROVIDER_UNAVAILABLE",
            message=message,
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            details={},
        )


class AIProviderFailedError(ProtSynthError):
    """Raised when the AI provider fails or times out during synthesis."""

    def __init__(self, message: str, *, timeout: bool = False) -> None:
        super().__init__(
            code="AI_PROVIDER_TIMEOUT" if timeout else "AI_PROVIDER_ERROR",
            message=message,
            status_code=(
                status.HTTP_504_GATEWAY_TIMEOUT if timeout else status.HTTP_502_BAD_GATEWAY
            ),
            details={},
        )


class SynthesisValidationError(ProtSynthError):
    """Raised when AI output cites evidence that was not supplied or is invalid."""

    def __init__(self, message: str, details: dict[str, Any] | None = None) -> None:
        super().__init__(
            code="INVALID_SYNTHESIS_OUTPUT",
            message=message,
            status_code=422,
            details=details or {},
        )


class SynthesisExecutionError(ProtSynthError):
    """Raised when synthesis fails unexpectedly during persistence.

    The client-facing message is deliberately generic so internal exception
    text, provider detail, and secrets are never exposed.
    """

    def __init__(self, message: str = "The synthesis could not be completed.") -> None:
        super().__init__(
            code="SYNTHESIS_ERROR",
            message=message,
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            details={},
        )


class BatchValidationError(ProtSynthError):
    """Raised when a batch submission is empty, malformed, or over the size limit."""

    def __init__(self, message: str, details: dict[str, Any] | None = None) -> None:
        super().__init__(
            code="INVALID_BATCH",
            message=message,
            status_code=422,
            details=details or {},
        )


class InvalidBatchTransitionError(ProtSynthError):
    """Raised when a retry/cancel action is not valid for the job's current state."""

    def __init__(self, current: str, action: str, allowed: list[str]) -> None:
        super().__init__(
            code="INVALID_BATCH_TRANSITION",
            message=f"Cannot {action} a batch job in state '{current}'.",
            status_code=status.HTTP_409_CONFLICT,
            details={"current_status": current, "action": action, "allowed": allowed},
        )


def register_exception_handlers(app: FastAPI) -> None:
    """Attach centralized exception handlers to the FastAPI app."""

    @app.exception_handler(ProtSynthError)
    async def handle_protsynth_error(request: Request, exc: ProtSynthError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "error": {
                    "code": exc.code,
                    "message": exc.message,
                    "details": exc.details,
                    "request_id": request.headers.get("x-request-id"),
                }
            },
        )

    @app.exception_handler(Exception)
    async def handle_unexpected_error(request: Request, exc: Exception) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={
                "error": {
                    "code": "INTERNAL_SERVER_ERROR",
                    "message": "An unexpected server error occurred.",
                    "details": {},
                    "request_id": request.headers.get("x-request-id"),
                }
            },
        )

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

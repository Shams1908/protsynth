"""Base HTTP client for external scientific data integrations.

All external integrations must support explicit timeouts, structured error
handling, and graceful failure without executing requests during app startup.

The client accepts an optional ``transport`` so HTTP behaviour can be fully
mocked in unit tests (``httpx.MockTransport``) without touching a live source.
"""

from typing import Any

import httpx

from app.core.exceptions import ExternalIntegrationError, UpstreamTimeoutError

__all__ = ["ScientificIntegrationClient"]


class ScientificIntegrationClient:
    """Base asynchronous HTTP client for deterministic scientific data sources."""

    source_name: str = "unknown"
    base_url: str = ""

    def __init__(
        self,
        timeout_seconds: float = 15.0,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self.timeout_seconds = timeout_seconds
        self._transport = transport

    def _build_url(self, path: str) -> str:
        return f"{self.base_url.rstrip('/')}/{path.lstrip('/')}"

    async def _get_response(
        self, path: str, params: dict[str, Any] | None = None
    ) -> httpx.Response:
        """Perform a GET request against this client's base URL."""
        return await self._get_response_absolute(self._build_url(path), params=params)

    async def _get_response_absolute(
        self, url: str, params: dict[str, Any] | None = None
    ) -> httpx.Response:
        """Perform a GET request against an already-built absolute URL.

        Used by integrations whose resources live on a different host than the
        metadata base URL (e.g. RCSB PDB coordinate files). Callers must build
        the URL from a validated, source-owned identifier; never from client
        input.

        HTTP *status* errors are **not** raised here: callers inspect
        ``response.status_code`` so that a missing record (404) can be handled
        distinctly from a genuine failure. Transport failures and timeouts are
        translated to domain errors.
        """
        try:
            async with httpx.AsyncClient(
                timeout=self.timeout_seconds, transport=self._transport
            ) as client:
                return await client.get(url, params=params)
        except httpx.TimeoutException as exc:
            raise UpstreamTimeoutError(
                self.source_name, f"Request timed out after {self.timeout_seconds}s"
            ) from exc
        except httpx.HTTPError as exc:
            raise ExternalIntegrationError(self.source_name, str(exc)) from exc

    def _raise_for_status(self, response: httpx.Response) -> None:
        """Raise a structured error for HTTP failure statuses."""
        status_code = response.status_code
        if status_code == 429:
            retry_after = response.headers.get("Retry-After")
            # ``response.request.url`` is already absolute; never re-prefix it.
            detail = f"Rate limited (HTTP 429): {response.request.url}"
            if retry_after:
                detail += f"; retry after {retry_after}s"
            raise ExternalIntegrationError(self.source_name, detail)
        if status_code >= 400:
            raise ExternalIntegrationError(
                self.source_name,
                f"HTTP {status_code} from {self.source_name} ({response.request.url})",
            )

    def _decode_json(self, response: httpx.Response) -> Any:
        """Decode a JSON body, raising a structured error on malformed content."""
        try:
            return response.json()
        except ValueError as exc:
            raise ExternalIntegrationError(
                self.source_name, "Malformed JSON response from external source"
            ) from exc

    async def _get_json(self, path: str, params: dict[str, Any] | None = None) -> Any:
        response = await self._get_response(path, params)
        self._raise_for_status(response)
        return self._decode_json(response)

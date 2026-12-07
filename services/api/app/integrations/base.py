"""Base HTTP client for external scientific data integrations.

All external integrations must support explicit timeouts, structured error
handling, and graceful failure without executing requests during app startup.
"""

from typing import Any

import httpx

from app.core.exceptions import ExternalIntegrationError


class ScientificIntegrationClient:
    """Base asynchronous HTTP client for deterministic scientific data sources."""

    source_name: str = "unknown"
    base_url: str = ""

    def __init__(self, timeout_seconds: float = 15.0) -> None:
        self.timeout_seconds = timeout_seconds

    async def _get_json(self, path: str, params: dict[str, Any] | None = None) -> Any:
        url = f"{self.base_url.rstrip('/')}/{path.lstrip('/')}"
        try:
            async with httpx.AsyncClient(timeout=self.timeout_seconds) as client:
                response = await client.get(url, params=params)
                response.raise_for_status()
                return response.json()
        except httpx.TimeoutException as exc:
            raise ExternalIntegrationError(
                self.source_name, f"Request timed out after {self.timeout_seconds}s"
            ) from exc
        except httpx.HTTPError as exc:
            raise ExternalIntegrationError(self.source_name, str(exc)) from exc

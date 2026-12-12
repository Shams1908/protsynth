"""Agnes 3.0 Flash provider skeleton.

Environment-driven configuration only. Does not hardcode undocumented endpoints
or API keys; raises a clear configuration error if invoked without credentials.
"""

from app.ai.providers.base import (
    AIProvider,
    AIProviderConfigurationError,
    AIProviderError,
    StructuredResearchRequest,
    StructuredResearchResponse,
)


class AgnesProvider(AIProvider):
    """Adapter for Agnes 3.0 Flash."""

    def __init__(
        self,
        model: str = "agnes-3.0-flash",
        api_base_url: str = "",
        api_key: str = "",
        timeout_seconds: float = 30.0,
    ) -> None:
        self.model = model
        self.api_base_url = api_base_url.strip()
        self.api_key = api_key.strip()
        self.timeout_seconds = timeout_seconds

    async def synthesize(
        self, request: StructuredResearchRequest
    ) -> StructuredResearchResponse:
        if not self.api_base_url or not self.api_key:
            raise AIProviderConfigurationError(
                "AgnesProvider requires AGNES_API_BASE_URL and AGNES_API_KEY "
                "to be configured via environment variables. Set AI_PROVIDER=mock "
                "for local development and testing."
            )
        raise AIProviderError(
            "Agnes 3.0 Flash transport is not yet wired to an official endpoint. "
            "Implement the HTTP/SDK call once official Agnes endpoint specs are provided."
        )

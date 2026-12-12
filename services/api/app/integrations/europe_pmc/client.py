"""Isolated integration client for Europe PMC REST search."""

from datetime import UTC, date, datetime
from typing import Any

from app.core.exceptions import ExternalIntegrationError
from app.integrations.base import ScientificIntegrationClient
from app.integrations.europe_pmc.schemas import EuropePmcArticle, EuropePmcSearchResult


def _parse_publication_date(raw: dict[str, Any]) -> date | None:
    """Parse Europe PMC firstPublicationDate or pubYear without guessing missing parts."""
    first_pub = raw.get("firstPublicationDate")
    if isinstance(first_pub, str) and first_pub.strip():
        try:
            return date.fromisoformat(first_pub.strip()[:10])
        except ValueError:
            pass
    pub_year = raw.get("pubYear")
    if pub_year is not None:
        try:
            year_int = int(str(pub_year).strip())
            if 1800 <= year_int <= 2200:
                return date(year_int, 1, 1)
        except ValueError:
            pass
    return None


def _extract_authors(raw: dict[str, Any]) -> list[str]:
    """Extract author names from authorList.author or authorString."""
    author_list = raw.get("authorList")
    if isinstance(author_list, dict):
        authors = author_list.get("author")
        if isinstance(authors, list):
            names: list[str] = []
            for entry in authors:
                if not isinstance(entry, dict):
                    continue
                name = entry.get("fullName") or entry.get("collectiveName")
                if isinstance(name, str) and name.strip():
                    names.append(name.strip())
            if names:
                return names

    author_string = raw.get("authorString")
    if isinstance(author_string, str) and author_string.strip():
        return [part.strip().rstrip(".") for part in author_string.split(",") if part.strip()]
    return []


def _extract_journal(raw: dict[str, Any]) -> str | None:
    journal_info = raw.get("journalInfo")
    if isinstance(journal_info, dict):
        journal = journal_info.get("journal")
        if isinstance(journal, dict):
            title = journal.get("title") or journal.get("medlineAbbreviation")
            if isinstance(title, str) and title.strip():
                return title.strip()
    title = raw.get("journalTitle")
    if isinstance(title, str) and title.strip():
        return title.strip()
    return None


def _build_source_url(provider_source: str, provider_id: str) -> str:
    return f"https://europepmc.org/article/{provider_source}/{provider_id}"


def _normalize_article(raw: dict[str, Any]) -> EuropePmcArticle | None:
    """Normalize a single Europe PMC result item; skip items lacking source/id/title."""
    provider_source = str(raw.get("source") or "").strip()
    provider_id = str(raw.get("id") or "").strip()
    title = str(raw.get("title") or "").strip()
    if not provider_source or not provider_id or not title:
        return None

    doi_raw = raw.get("doi")
    doi = doi_raw.strip() if isinstance(doi_raw, str) and doi_raw.strip() else None

    abstract_raw = raw.get("abstractText")
    abstract = (
        abstract_raw.strip() if isinstance(abstract_raw, str) and abstract_raw.strip() else None
    )

    return EuropePmcArticle(
        external_id=f"europe_pmc:{provider_source}:{provider_id}",
        provider_source=provider_source,
        provider_id=provider_id,
        title=title,
        authors=_extract_authors(raw),
        journal=_extract_journal(raw),
        publication_date=_parse_publication_date(raw),
        doi=doi,
        abstract=abstract,
        source_url=_build_source_url(provider_source, provider_id),
    )


class EuropePmcClient(ScientificIntegrationClient):
    """Deterministic client for Europe PMC REST API (no requests executed at startup)."""

    source_name = "europe_pmc"
    base_url = "https://www.ebi.ac.uk/europepmc/webservices/rest"

    async def search(
        self,
        *,
        query: str,
        page_size: int = 20,
        cursor_mark: str = "*",
    ) -> EuropePmcSearchResult:
        """Execute a cursor-paginated Europe PMC search with ``resultType=core``."""
        params: dict[str, Any] = {
            "query": query,
            "resultType": "core",
            "format": "json",
            "pageSize": page_size,
            "cursorMark": cursor_mark,
        }
        response = await self._get_response("search", params=params)
        self._raise_for_status(response)
        payload = self._decode_json(response)
        if not isinstance(payload, dict):
            raise ExternalIntegrationError(
                self.source_name, "Expected JSON object from Europe PMC search endpoint"
            )

        raw_hit_count = payload.get("hitCount", 0)
        try:
            hit_count = int(raw_hit_count)
        except (TypeError, ValueError):
            hit_count = 0

        next_cursor = payload.get("nextCursorMark")
        next_cursor_mark = (
            next_cursor if isinstance(next_cursor, str) and next_cursor.strip() else None
        )

        result_list = payload.get("resultList")
        raw_results = (
            result_list.get("result", [])
            if isinstance(result_list, dict) and isinstance(result_list.get("result"), list)
            else []
        )

        articles: list[EuropePmcArticle] = []
        for item in raw_results:
            if isinstance(item, dict):
                normalized = _normalize_article(item)
                if normalized is not None:
                    articles.append(normalized)

        return EuropePmcSearchResult(
            query_text=query,
            request_url=str(response.request.url),
            retrieved_at=datetime.now(UTC),
            hit_count=hit_count,
            next_cursor_mark=next_cursor_mark,
            articles=articles,
            raw_payload=payload,
        )

"""Offline API tests for LIT-2 immutable full-text versions and retrieval attempts."""

from collections.abc import Generator
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_db_session, get_europe_pmc_client, get_literature_service
from app.integrations.europe_pmc.client import EuropePmcClient
from app.main import create_app
from app.models.evidence import Evidence
from app.models.publication import Publication
from app.models.publication_full_text import (
    FullTextRetrievalAttempt,
    PublicationFullTextVersion,
    PublicationParagraph,
    PublicationSection,
)
from app.models.source_snapshot import SourceSnapshot
from app.modules.literature.service import LiteratureService

JATS_V1 = b"""<?xml version="1.0" encoding="UTF-8"?>
<article xmlns:xlink="http://www.w3.org/1999/xlink">
  <front><article-meta><permissions>
    <license xlink:href="https://creativecommons.org/licenses/by/4.0/">
      <license-p>CC BY 4.0</license-p>
    </license>
  </permissions></article-meta></front>
  <body>
    <sec sec-type="methods"><title>Methods</title><p>Version one protocol.</p></sec>
    <sec sec-type="results"><title>Results</title><p>Version one yield.</p></sec>
  </body>
</article>
"""

JATS_V2 = b"""<?xml version="1.0" encoding="UTF-8"?>
<article xmlns:xlink="http://www.w3.org/1999/xlink">
  <front><article-meta><permissions>
    <license xlink:href="https://creativecommons.org/licenses/by/4.0/">
      <license-p>CC BY 4.0</license-p>
    </license>
  </permissions></article-meta></front>
  <body>
    <sec sec-type="methods"><title>Methods</title><p>Version two corrected protocol.</p></sec>
  </body>
</article>
"""


def _make_pub(
    db: Session,
    *,
    external_id: str,
    pmcid: str | None = "PMC777777",
    is_open_access: bool | None = True,
) -> Publication:
    pub = Publication(
        external_id=external_id,
        title="Full-text test paper",
        authors=["Author A"],
        pmcid=pmcid,
        is_open_access=is_open_access,
        in_epmc=True,
        keywords=[],
    )
    db.add(pub)
    db.commit()
    db.refresh(pub)
    return pub


def _build_client(
    db_session: Session,
    handler: Any,
    *,
    max_bytes: int = 15_728_640,
    raise_server_exceptions: bool = True,
) -> Generator[TestClient, None, None]:
    app = create_app()

    def override_db() -> Generator[Session, None, None]:
        yield db_session

    def override_epmc() -> EuropePmcClient:
        return EuropePmcClient(transport=httpx.MockTransport(handler))

    def override_service() -> LiteratureService:
        return LiteratureService(
            session=db_session,
            client=override_epmc(),
            fulltext_max_bytes=max_bytes,
        )

    app.dependency_overrides[get_db_session] = override_db
    app.dependency_overrides[get_europe_pmc_client] = override_epmc
    app.dependency_overrides[get_literature_service] = override_service
    with TestClient(app, raise_server_exceptions=raise_server_exceptions) as client:
        yield client


def test_immutable_versions_unchanged_and_transient_failure_preservation(
    db_session: Session,
) -> None:
    pub = _make_pub(db_session, external_id="europe_pmc:MED:7001")
    responses: list[httpx.Response] = [
        httpx.Response(200, content=JATS_V1),  # 1st fetch -> v1
        httpx.Response(200, content=JATS_V1),  # force=True identical -> unchanged
        httpx.Response(503),  # force=True transient failure -> preserves v1!
        httpx.Response(200, content=JATS_V2),  # force=True updated XML -> v2
    ]
    call_count = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal call_count
        resp = responses[call_count]
        call_count += 1
        return resp

    for client in _build_client(db_session, handler):
        # 1. Initial fetch creates v1 + snapshot + attempt(succeeded)
        r1 = client.post(f"/api/v1/publications/{pub.id}/full-text")
        assert r1.status_code == 200
        b1 = r1.json()
        assert b1["used_cached_version"] is False
        assert b1["attempt"]["outcome"] == "succeeded"
        assert b1["version"]["version_number"] == 1
        assert len(b1["version"]["sections"]) == 2
        assert len(b1["version"]["paragraphs"]) == 2
        assert call_count == 1
        # Zero Evidence rows created in LIT-2
        assert db_session.scalar(select(func.count()).select_from(Evidence)) == 0

        # 2. Idempotent call (force=False) returns cached v1 with 0 new HTTP calls
        r_cached = client.post(f"/api/v1/publications/{pub.id}/full-text")
        assert r_cached.status_code == 200
        assert r_cached.json()["used_cached_version"] is True
        assert call_count == 1

        # 3. force=True with identical XML -> outcome='unchanged', no duplicate version
        r_unchanged = client.post(
            f"/api/v1/publications/{pub.id}/full-text", json={"force": True}
        )
        assert r_unchanged.status_code == 200
        assert r_unchanged.json()["attempt"]["outcome"] == "unchanged"
        assert r_unchanged.json()["version"]["version_number"] == 1
        assert db_session.scalar(select(func.count()).select_from(PublicationFullTextVersion)) == 1

        # 4. force=True with transient 503 -> returns 502, records retryable attempt, v1 intact!
        r_err = client.post(f"/api/v1/publications/{pub.id}/full-text", json={"force": True})
        assert r_err.status_code == 502
        g_still_v1 = client.get(f"/api/v1/publications/{pub.id}/full-text")
        assert g_still_v1.status_code == 200
        assert g_still_v1.json()["version_number"] == 1

        # 5. force=True with changed XML -> creates immutable v2; v1 still readable via ?version=1
        r2 = client.post(f"/api/v1/publications/{pub.id}/full-text", json={"force": True})
        assert r2.status_code == 200
        assert r2.json()["attempt"]["outcome"] == "succeeded"
        assert r2.json()["version"]["version_number"] == 2

        g_v1 = client.get(f"/api/v1/publications/{pub.id}/full-text?version=1&section_type=methods")
        assert g_v1.status_code == 200
        assert g_v1.json()["version_number"] == 1
        assert len(g_v1.json()["sections"]) == 1
        assert g_v1.json()["paragraphs"][0]["text"] == "Version one protocol."

        g_latest = client.get(f"/api/v1/publications/{pub.id}/full-text")
        assert g_latest.status_code == 200
        assert g_latest.json()["version_number"] == 2
        assert g_latest.json()["paragraphs"][0]["text"] == "Version two corrected protocol."

        # History lists both immutable versions and all 4 attempts
        hist = client.get(f"/api/v1/publications/{pub.id}/full-text/versions")
        assert hist.status_code == 200
        assert [v["version_number"] for v in hist.json()["versions"]] == [2, 1]
        assert len(hist.json()["attempts"]) == 4


def test_permanent_unavailability_short_circuits_and_oversized_rejected(
    db_session: Session,
) -> None:
    pub_no_pmcid = _make_pub(
        db_session, external_id="europe_pmc:MED:7002", pmcid=None, is_open_access=True
    )
    pub_restricted = _make_pub(
        db_session, external_id="europe_pmc:MED:7003", pmcid="PMC888888", is_open_access=False
    )
    pub_404 = _make_pub(
        db_session, external_id="europe_pmc:MED:7004", pmcid="PMC404404", is_open_access=True
    )
    pub_oversized = _make_pub(
        db_session, external_id="europe_pmc:MED:7005", pmcid="PMC999999", is_open_access=True
    )
    called_urls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        called_urls.append(str(request.url))
        if "PMC404404" in str(request.url):
            return httpx.Response(404)
        return httpx.Response(200, content=b"<article>" + b"A" * 500 + b"</article>")

    for client in _build_client(db_session, handler, max_bytes=100):
        # No PMCID -> 0 HTTP calls
        r_no = client.post(f"/api/v1/publications/{pub_no_pmcid.id}/full-text")
        assert r_no.status_code == 200
        assert r_no.json()["attempt"]["outcome"] == "unavailable_no_pmcid"
        assert r_no.json()["attempt"]["is_permanent"] is True
        assert r_no.json()["version"] is None
        assert len(called_urls) == 0

        # Restricted not OA -> 0 HTTP calls
        r_res = client.post(f"/api/v1/publications/{pub_restricted.id}/full-text")
        assert r_res.status_code == 200
        assert r_res.json()["attempt"]["outcome"] == "restricted_not_oa"
        assert r_res.json()["attempt"]["is_permanent"] is True
        assert len(called_urls) == 0

        # Upstream 404 -> permanent unavailable_upstream
        r_404 = client.post(f"/api/v1/publications/{pub_404.id}/full-text")
        assert r_404.status_code == 200
        assert r_404.json()["attempt"]["outcome"] == "unavailable_upstream"
        assert r_404.json()["attempt"]["is_permanent"] is True

        # Oversized XML -> rejected without truncation, records oversized_payload, no snapshot blob
        r_big = client.post(f"/api/v1/publications/{pub_oversized.id}/full-text")
        assert r_big.status_code == 502
        assert r_big.json()["error"]["code"] == "OVERSIZED_FULL_TEXT"
        attempts = db_session.scalars(
            select(FullTextRetrievalAttempt).where(
                FullTextRetrievalAttempt.publication_id == pub_oversized.id
            )
        ).all()
        assert len(attempts) == 1
        assert attempts[0].outcome == "oversized_payload"
        assert attempts[0].is_permanent is True
        assert db_session.scalar(select(func.count()).select_from(SourceSnapshot)) == 0


def test_full_text_atomic_rollback_on_db_error(
    db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    pub = _make_pub(db_session, external_id="europe_pmc:MED:7006", pmcid="PMC111222")

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=JATS_V1)

    from app.repositories.publication_repository import PublicationRepository

    def boom(*args: Any, **kwargs: Any) -> Any:
        raise RuntimeError("simulated version persistence error")

    monkeypatch.setattr(PublicationRepository, "create_full_text_version", boom)

    for client in _build_client(db_session, handler, raise_server_exceptions=False):
        r = client.post(f"/api/v1/publications/{pub.id}/full-text")
        assert r.status_code == 500
        assert db_session.scalar(select(func.count()).select_from(SourceSnapshot)) == 0
        assert db_session.scalar(select(func.count()).select_from(PublicationFullTextVersion)) == 0
        assert db_session.scalar(select(func.count()).select_from(PublicationSection)) == 0
        assert db_session.scalar(select(func.count()).select_from(PublicationParagraph)) == 0
        assert db_session.scalar(select(func.count()).select_from(FullTextRetrievalAttempt)) == 0


def test_full_text_nested_section_type_filter_and_malformed_xml_preserves_prior_version(
    db_session: Session,
) -> None:
    pub = _make_pub(db_session, external_id="europe_pmc:MED:7007", pmcid="PMC333444")
    nested_jats = b"""<?xml version="1.0" encoding="UTF-8"?>
<article>
  <body>
    <sec sec-type="methods">
      <title>Materials and Methods</title>
      <sec>
        <title>Protein Expression</title>
        <p>Nested methods paragraph inside empty parent.</p>
      </sec>
      <sec sec-type="results">
        <title>Inline Control Check</title>
        <p>Explicit results child should not appear in methods filter.</p>
      </sec>
    </sec>
  </body>
</article>
"""
    responses = [
        httpx.Response(200, content=nested_jats),
        httpx.Response(200, content=b"<article><body><p>unclosed broken xml"),
    ]
    idx = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal idx
        resp = responses[idx]
        idx += 1
        return resp

    for client in _build_client(db_session, handler):
        r1 = client.post(f"/api/v1/publications/{pub.id}/full-text")
        assert r1.status_code == 200
        assert r1.json()["version"]["version_number"] == 1

        # Filter by section_type=methods returns empty parent + inherited child + nested paragraph
        filtered = client.get(f"/api/v1/publications/{pub.id}/full-text?section_type=methods")
        assert filtered.status_code == 200
        f_body = filtered.json()
        assert [s["section_path"] for s in f_body["sections"]] == ["1", "1.1"]
        assert [p["text"] for p in f_body["paragraphs"]] == [
            "Nested methods paragraph inside empty parent."
        ]

        # Refresh with malformed XML -> 502, parse_failed attempt persisted, v1 intact
        r_bad = client.post(f"/api/v1/publications/{pub.id}/full-text", json={"force": True})
        assert r_bad.status_code == 502
        assert r_bad.json()["error"]["code"] == "EXTERNAL_INTEGRATION_ERROR"

        # No partial v2 created; v1 remains readable and unchanged
        assert db_session.scalar(select(func.count()).select_from(PublicationFullTextVersion)) == 1
        still_v1 = client.get(f"/api/v1/publications/{pub.id}/full-text")
        assert still_v1.status_code == 200
        assert still_v1.json()["version_number"] == 1

        # Attempt history records the parse_failed refresh with its own SourceSnapshot
        hist = client.get(f"/api/v1/publications/{pub.id}/full-text/versions")
        assert hist.status_code == 200
        attempts = hist.json()["attempts"]
        assert len(attempts) == 2
        assert attempts[0]["outcome"] == "parse_failed"
        assert attempts[0]["is_permanent"] is True
        assert attempts[0]["full_text_version_id"] is None
        assert attempts[0]["source_snapshot_id"] is not None
        assert attempts[1]["outcome"] == "succeeded"


def test_rediscovery_backfills_null_metadata_without_overwriting_existing_values(
    db_session: Session,
) -> None:
    from app.models.protein import Protein

    protein = Protein(
        accession="P55555",
        name="Backfill Target",
        organism="Homo sapiens",
        sequence="MEEPQ",
        sequence_length=5,
        gene_names=["BFT1"],
        annotations={},
        source="uniprot",
    )
    db_session.add(protein)
    db_session.commit()
    db_session.refresh(protein)

    # First discovery: pmcid & keywords populated; is_open_access & in_epmc missing (null)
    responses = [
        httpx.Response(
            200,
            json={
                "hitCount": 1,
                "resultList": {
                    "result": [
                        {
                            "id": "9001",
                            "source": "MED",
                            "title": "Backfill test paper",
                            "pmcid": "PMC100001",
                            "keywordList": {"keyword": ["original_kw"]},
                        }
                    ]
                },
            },
        ),
        # Second discovery: tries to overwrite pmcid & keywords, while providing isOpenAccess/inEPMC
        httpx.Response(
            200,
            json={
                "hitCount": 1,
                "resultList": {
                    "result": [
                        {
                            "id": "9001",
                            "source": "MED",
                            "title": "Backfill test paper",
                            "pmcid": "PMC999999",
                            "isOpenAccess": "Y",
                            "inEPMC": "Y",
                            "keywordList": {"keyword": ["replacement_kw"]},
                        }
                    ]
                },
            },
        ),
    ]
    idx = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal idx
        resp = responses[idx]
        idx += 1
        return resp

    for client in _build_client(db_session, handler):
        r1 = client.post(
            "/api/v1/literature/search",
            json={"protein_id": protein.id, "additional_terms": ["first_term"]},
        )
        assert r1.status_code == 200
        first_snapshot_id = r1.json()["source_snapshot_id"]
        first_query = r1.json()["query_text"]
        pub_id = r1.json()["items"][0]["id"]

        p_before = client.get(f"/api/v1/publications/{pub_id}").json()
        assert p_before["pmcid"] == "PMC100001"
        assert p_before["keywords"] == ["original_kw"]
        assert p_before["is_open_access"] is None
        assert p_before["in_epmc"] is None

        # Second search rediscovers same external_id with different metadata
        r2 = client.post(
            "/api/v1/literature/search",
            json={"protein_id": protein.id, "additional_terms": ["second_term"]},
        )
        assert r2.status_code == 200
        assert r2.json()["created_publications"] == 0
        assert r2.json()["linked_publications"] == 0

        p_after = client.get(f"/api/v1/publications/{pub_id}").json()
        # Non-empty existing values MUST remain unchanged
        assert p_after["pmcid"] == "PMC100001"
        assert p_after["keywords"] == ["original_kw"]
        # Null existing values MUST be backfilled
        assert p_after["is_open_access"] is True
        assert p_after["in_epmc"] is True

        # First-discovery provenance on ProteinPublication MUST remain unchanged
        linked = client.get(f"/api/v1/proteins/{protein.id}/publications").json()
        assert linked["total"] == 1
        assert linked["items"][0]["query_text"] == first_query
        assert linked["items"][0]["source_snapshot_id"] == first_snapshot_id

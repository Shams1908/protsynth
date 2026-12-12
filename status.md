# ProtSynth — Project Status, Corrective-Pass Verification & AI Agent Handoff

> **Last updated:** 2026-12-12
> **Repository branch:** `feat/backend-foundation`
> **HEAD:** `32c3999` — “integration bug fixes” (2026-12-12 14:02:25 +0530)
> **Working tree at audit time:** clean
> **Audit mode:** strictly read-only static inspection. No application code, tests, migrations, OpenAPI file, or database was modified. No migrations were executed. Read-only `git log`/`git status` inspection was used.
> **PostgreSQL:** **UNVERIFIED — no PostgreSQL instance was available.** Do not infer PostgreSQL correctness from SQLite tests or from the model metadata.

---

## 0. How to read this document

This document is the primary handoff for a future AI coding agent that has never seen the project history. It separates:

| Label | Meaning |
| :--- | :--- |
| **VERIFIED (CODE)** | Confirmed by reading the current source tree. |
| **VERIFIED (TEST)** | A test exists that asserts the behaviour. The test was **not executed** in this audit unless explicitly stated. |
| **EVIDENCE (CACHE)** | A repository artifact (e.g., `.pytest_cache`) supports the claim, but it is not a fresh run. |
| **UNVERIFIED** | Could not be confirmed in this environment. |
| **UNKNOWN** | Insufficient information. |
| **DEFERRED** | Deliberately postponed. |
| **BLOCKED** | Cannot be verified here (specifically PostgreSQL). |

**Ownership labels.** In this document:
- **P1 = Frontend ownership** (React/Next.js, API client, frontend types, UX).
- **P2 = Backend ownership** (ORM models, migrations, Pydantic contracts, repositories, endpoint orchestration).
- **P3 = Scientific ownership** (external scientific integrations, scientific pipelines, deterministic sequence/coordinate analysis).

This mapping follows the handoff’s “Developer 1 / Developer 2 / Developer 3” roles and the explicit ownership statement in the corrective-pass brief. **Do not confuse these ownership labels with the implementation-phase labels** (`P2 Phase 2A/2B`, `P3 Phase 1`) used in the git history and docs. Phase labels are used only in §5.

A small ambiguity is called out for honesty: `docs/CONTRIBUTING.md` uses “Developer A/B/C” with a different split (Developer C owns AI/evidence/review). The ownership mapping above is the one this document treats as authoritative for future work; if the team’s operating model differs, reconcile it before changing cross-team code.

---

## 1. Corrective-pass verification (the eight findings)

A corrective implementation pass is present in HEAD (`32c3999`). Tests label some fixes explicitly (**FIX 1/2/3/5/6/7**). The migration `20261212_0004_wave4_constraints_indexes.py` addresses the remaining migration-safety and index findings, which this document refers to as **F4** and **F8** (mapping inferred from the migration’s docstring and the absence of any other corrective migration). The verdicts below are independent, based on the current code and tests — not on the prior audit.

| ID | Finding | Corrective change in current tree | Evidence (code / test) | Independent verdict | Residual caveat |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **F1** | Batch startup recovery did not recover jobs interrupted by a process restart, or could falsely report completion | `recover_interrupted_batches()` selects `queued`/`running` jobs, marks interrupted `pending`/`running` items `failed` + `retryable=True` + `error_code=INTERRUPTED`, recomputes counters from persisted state, and sets the job `failed` (or `cancelled` if cancellation was requested). Wired into FastAPI lifespan. | `services/api/app/modules/batch/executor.py`; `services/api/app/main.py` (`_lifespan`); `tests/test_batch_api.py` FIX 1 tests (lines ~315–476: queued, running, preserves completed/failed/skipped, retry, idempotency, terminal jobs, never falsely completed). | **PASS (code + tests exist)** | Startup wiring uses the module-level real `SessionLocal`, not the request/test session (see §7 D-1). Recovery catches all exceptions and logs a warning (D-13). No periodic recovery for a runner thread that dies while the process stays up. |
| **F2** | Concurrent batch retries/schedulers could double-run or duplicate work | Atomic conditional `UPDATE`s: `try_claim_job` (queued→running), `try_requeue_for_retry` (terminal→queued), `claim_item` (pending→running, `attempts+1`). Only the winner gets `rowcount == 1`. Retry aborts (rolls back) if it cannot requeue eligible items. | `services/api/app/repositories/batch_repository.py` (`try_claim_job`, `try_requeue_for_retry`, `requeue_failed_items`, `claim_item`); `modules/batch/runner.py` (`try_claim_job` gate); `modules/batch/service.py::retry`; `tests/test_batch_api.py` FIX 2 tests (lines ~480–611). | **PASS (code + tests exist)** | Cancel/finalize use `SELECT … FOR UPDATE`, which is a no-op on SQLite (D-6). The single-scheduler guarantees rely on conditional `UPDATE` rowcounts, which are dialect-agnostic. PostgreSQL not executed. |
| **F3** | Unexpected synthesis/persistence failures could leave a `ProcessingRun` permanently `running` | `SynthesisService.synthesize` wraps provider call, citation validation, finding persistence, and completion in explicit failure handlers. `_fail()` persists `status=failed`, `error_code`, `error_message`, `finished_at`; rolls back an inactive session first; never rewrites a committed successful run; swallows failure-state persistence errors so the original error is preserved. | `services/api/app/modules/synthesis/service.py` (`synthesize`, `_fail`); `tests/test_synthesis_api.py` FIX 3 tests (lines ~406–538: unexpected provider exception, persistence failure, completion failure, failure-state persistence failure, timeout mapping). | **PASS (code + tests exist)** | A hard process crash during provider execution still leaves the run `running` forever; there is no startup/periodic recovery for synthesis runs (D-2). `_fail` swallows persistence failures by design. |
| **F4** | Migration could fail dangerously or destroy/merge scientific records if duplicate dossiers already existed | `20261212_0004` performs a duplicate pre-check before adding any object. If duplicate `(protein_id, research_question)` groups exist, it raises `RuntimeError` and aborts without deleting or merging rows. The migration is additive and reversible. | `services/api/alembic/versions/20261212_0004_wave4_constraints_indexes.py` (lines 34–73). | **PASS by inspection (no automated migration test)** | No test executes Alembic. The pre-check is exact-string only. Offline `alembic upgrade head --sql` is likely unsupported because the revision executes a data `SELECT` (D-12). PostgreSQL UNVERIFIED. |
| **F5** | AI provider configuration detail (which may include secrets) could leak through the unavailable error | `AIProviderConfigurationError` is mapped to a fixed client message, `"The AI provider is not configured."`; provider exception text is not returned; only the exception class name is logged. | `services/api/app/modules/synthesis/service.py` (lines ~156–165); `tests/test_synthesis_api.py` FIX 5 test (lines ~541–563 asserts a fake key and `api_key` never appear). | **PASS (code + test exist)** | Other unexpected exceptions are mapped to generic messages; the global 500 handler is also generic. Good. |
| **F6** | Concurrent synthesis could create duplicate dossiers for the same protein + research question | Partial unique index `uq_dossiers_protein_question` on `(protein_id, research_question)` (model + migration), plus `_get_or_create_dossier()` using a savepoint (`begin_nested`) and re-reading the winner on `IntegrityError`. | `services/api/app/models/dossier.py` (lines 26–38); `20261212_0004`; `modules/synthesis/service.py::_get_or_create_dossier`; `tests/test_synthesis_api.py` FIX 6 tests (lines ~566–657: reuse single dossier, duplicate pair rejected, same question across proteins allowed, race reuses winner). | **PASS (code + tests exist)** | Uniqueness is exact-string: `"Q"` and `"Q "` are different dossiers (D-5). `protein_id` is `NOT NULL`, so the “partial” predicate is always true. Savepoint behaviour on SQLite was not executed here; PostgreSQL UNVERIFIED. |
| **F7** | Batch finalization could choose a terminal status from stale in-memory state (e.g., miss a late cancellation) | `_finalize()` re-reads the job with `get_by_id_for_update()` + `populate_existing=True`, re-checks `cancel_requested`, cancels remaining items, recomputes counters, and never completes a job with unresolved work. | `services/api/app/modules/batch/runner.py` (`_finalize`); `repositories/batch_repository.py` (`get_by_id_for_update`, `get_by_id_fresh`); `tests/test_batch_api.py` FIX 7 tests (lines ~614–696: late cancellation, fully completed job, unfinished work not completed). | **PASS (code + tests exist)** | On SQLite `FOR UPDATE` is ignored; finalization relies on refreshed reads and SQLite writer serialization, which is weaker than PostgreSQL row locking (D-6). |
| **F8** | Newest-first batch/comparison listings lacked dedicated `created_at` indexes | Added `ix_batch_jobs_created_at` and `ix_sequence_comparisons_created_at`, matching `index=True` on the ORM `created_at` columns. | `20261212_0004` (lines 60–65); `services/api/app/models/batch.py` (`created_at`, line 61–63); `services/api/app/models/comparison.py` (line 48–51); `tests/test_model_indexes.py`. | **PASS (code + metadata test)** | `test_model_indexes.py` inspects a `Base.metadata.create_all` SQLite schema, **not** the Alembic-migrated schema. No test asserts the migration creates the indexes. PostgreSQL UNVERIFIED. |

### 1.1 Corrections that looked complete but have an operational caveat

- **Migration test gap:** `tests/test_model_indexes.py` proves the ORM metadata contains the three indexes, but the only path that executes Alembic is CI’s `alembic upgrade head` (against the default SQLite URL). There is no regression test that runs `20261207_0001 → 20261212_0004` (or downgrade) in the suite. Treat “migration 0004 works” as **UNVERIFIED in this audit**.
- **SQLite vs PostgreSQL:** the conditional `UPDATE` concurrency controls (F2) are portable and sound. The row-lock paths (F7, review decisions, batch cancel) are PostgreSQL-grade guarantees; SQLite ignores `FOR UPDATE`. Do not claim SQLite provides the same concurrency guarantee.
- **Dossier uniqueness scope:** it is a uniqueness *exact-match* guarantee, not semantic deduplication of research questions.

---

## 2. Project identity and architecture

### 2.1 What ProtSynth is intended to accomplish

ProtSynth is an **evidence-driven protein construct and structural intelligence platform**. It lets a researcher investigate an arbitrary protein target by connecting:

- canonical protein sequences and identifiers (UniProt),
- experimentally reported constructs (truncations/mutations/tags/hosts/outcomes),
- experimental and predicted 3D structures (RCSB PDB, AlphaFold DB),
- residue-level mappings between coordinate frames,
- claim-level scientific literature with verbatim excerpts and provenance,
- deterministic sequence comparisons,
- evidence-grounded AI synthesis that must cite supplied evidence,
- human review decisions recorded in an append-only audit trail.

The problem being addressed is **scientific traceability**: most “protein AI” tools blur retrieved facts, model interpretations, and human conclusions into one answer. ProtSynth keeps those three categories separate and makes every claim traceable to a source and a deterministic computation.

### 2.2 Intended researcher workflow

```text
Search / ingest a protein by accession
        ↓
Inspect the persisted protein record (sequence, checksums, provenance)
        ↓
Discover structures and (future) constructs / residue mappings
        ↓
Retrieve and extract claim-level evidence with source excerpts
        ↓
Ask an evidence-grounded research question
        ↓
AI produces structured findings + validated citations
        ↓
Researcher approves / rejects / requests revision (append-only audit)
        ↓
Optionally batch-ingest a panel and compare sequences deterministically
```

**Important current-state caveat:** the middle of this workflow is not fully populated. UniProt protein ingestion works; **RCSB structure metadata ingestion, literature retrieval, construct extraction, residue mapping, and evidence extraction are not implemented** (§7). Therefore a freshly ingested protein typically has no persisted structures or evidence, and synthesis returns an honest empty result. Do not describe the full workflow as operational end-to-end.

### 2.3 Scientific integrity principles (as implemented / intended)

| Principle | Current enforcement | Status |
| :--- | :--- | :--- |
| **Evidence provenance** | `Evidence` carries `publication_id`, `source_excerpt`, `confidence`, `verification_status`, `provenance`; `SourceSnapshot` is append-only with `content_hash`. UniProt retrieval provenance is preserved in `raw_annotations["provenance"]`. | Implemented for UniProt; literature provenance not yet produced. |
| **Deterministic scientific validation** | Sequence normalization, FASTA parsing, SHA-256 checksums, and Needleman–Wunsch alignment are deterministic Python/BioPython. The API persists the P3 result verbatim and never re-computes it. | Implemented and unit-tested (static inspection). |
| **AI-generated interpretations vs verified evidence** | `Finding` is separate from `Evidence`; AI findings are persisted as `review_status=pending`; `support_status` is explicit. AI output is citation-validated against supplied evidence. | Implemented; default provider is a deterministic mock. |
| **Human-in-the-loop review** | `ReviewRecord` is append-only; decisions and annotations are separate record types; `Finding.version` provides optimistic locking; original statements are never overwritten (`revised_statement`). | Implemented; no authentication (reviewer is free text; anonymous fallback). |
| **Reproducibility** | `SequenceComparison` stores input checksums, alignment config, algorithm/version, result payload, and provenance. `ProcessingRun` stores model/prompt/algorithm versions and token usage. | Implemented for comparison/synthesis; batch stores per-item attempts and outcomes. |
| **Explicit residue coordinate frames** | `CoordinateSystem`: `uniprot_canonical`, `construct_relative`, `pdb_author`, `pdb_label`. Pydantic validators reject positions without a frame. | Implemented in DTOs/comparison; actual residue mapping engine not implemented. |
| **Null over guess** | Missing values stay `null`; no fabricated structures/coordinates/evidence; demo data is explicitly labelled in the frontend. | Mostly enforced; the home `/` route is explicitly demo-mode. |

### 2.4 Technology stack

| Layer | Stack |
| :--- | :--- |
| **Frontend** | Next.js 16 App Router, React 19, TypeScript strict, Tailwind CSS, Mol* 4, Vitest, Testing Library, ESLint/Prettier |
| **Backend** | Python 3.11+, FastAPI, Uvicorn, Pydantic v2, SQLAlchemy 2.x, Alembic, BioPython, HTTPX, Pytest, Ruff |
| **Database** | PostgreSQL 16 (Docker/production), SQLite (tests and default local URL), Alembic migrations |
| **AI** | `AIProvider` abstraction: `MockAIProvider` (default) and `AgnesProvider` (configuration skeleton; live transport **not implemented**) |
| **External integrations** | UniProt (implemented), RCSB PDB (coordinates implemented), AlphaFold DB / PDBe-SIFTS / Europe PMC / PubMed (stubs only) |
| **Infrastructure** | Docker Compose, Dockerfiles, GitHub Actions CI |

### 2.5 Frontend architecture

- `apps/web/src/app/` — App Router routes.
- `apps/web/src/components/` — shared UI (`ui/`, `layout/`, `dashboard/`, `protein/`, `synthesis/`, `chat/`).
- `apps/web/src/features/structure-viewer/` — the isolated Mol* boundary and demo fallback renderer.
- `apps/web/src/services/api-client.ts` — typed REST client; the only place the UI calls the backend.
- `apps/web/src/types/api.ts` — hand-maintained TypeScript mirror of the OpenAPI contract.
- `apps/web/src/data/mock-proteins.ts` — clearly labelled demo catalog/metrics used by the home `/` workstation and demo-only components.
- `apps/web/src/__tests__/` — 18 Vitest modules; they mock `apiClient` and do not hit a real backend.

### 2.6 Backend architecture

- `services/api/app/api/v1/endpoints/` — thin FastAPI routers.
- `services/api/app/modules/` — orchestration services per domain (`proteins`, `dossiers` read via repository, `structures`, `evidence` read via repository, `dashboard`, `analytics`, `comparisons`, `review`, `synthesis`, `batch`).
- `services/api/app/repositories/` — SQLAlchemy data access.
- `services/api/app/models/` — ORM models.
- `services/api/app/schemas/` — Pydantic request/response DTOs and scientific contracts.
- `services/api/app/integrations/` — isolated external clients (UniProt, RCSB real; others stubs).
- `services/api/app/pipelines/` — ingestion/normalization (implemented); extraction/mapping/verification packages are stubs.
- `services/api/app/ai/providers/` — provider abstraction and mock/Agnes adapters.
- `services/api/app/utils/` — deterministic sequence and comparison utilities.
- `services/api/app/core/` — config, structured errors, logging, security placeholder.
- `services/api/alembic/` — migrations `20261207_0001` → `20261212_0004`.

### 2.7 Database architecture

Tables: `proteins`, `publications`, `constructs`, `structures`, `evidence`, `residue_mappings`, `review_records` (initial `0001`); `dossiers`, `dossier_evidence`, `processing_runs`, `findings`, `source_snapshots` (`0002`); `sequence_comparisons`, `batch_jobs`, `batch_job_items` (`0003`); indexes/unique constraint (`0004`).

Key relationships:
- `proteins 1—N constructs`, `proteins 1—N structures`, `proteins 1—N residue_mappings`.
- `dossiers 1—N dossier_evidence`, `evidence` referenced by `dossier_evidence`.
- `dossiers 1—N findings`, `processing_runs 1—N findings` (nullable run).
- `batch_jobs 1—N batch_job_items` (cascade delete).
- `sequence_comparisons` references proteins with `ON DELETE SET NULL`.

Status vocabularies live in `app/domain/enums.py` and are intentionally separate (`RunStatus`, `MappingStatus`, `SupportStatus`, `ReviewStatus`, `CoordinateSystem`, `DossierStatus`, `ReviewRecordType`, `BatchJobStatus`, `BatchItemStatus`). The pre-existing `verification_status` vocabulary lives in `app/schemas/common.py`.

### 2.8 External integrations

| Source | Client | Implemented capability | Status |
| :--- | :--- | :--- | :--- |
| UniProt | `app/integrations/uniprot/client.py` | `fetch_by_accession`, `search_entries`, JSON parsing, 404→`None`, 429/HTTP/timeout errors, provenance in `raw_annotations` | **Implemented** (offline-mock tested) |
| RCSB PDB | `app/integrations/rcsb/client.py` | `fetch_coordinates(pdb_id)` from validated 4-char PDB id; text/atom validation | **Implemented (coordinates only)** |
| AlphaFold DB | `app/integrations/alphafold/client.py` | Base URL only | **Stub** |
| PDBe-SIFTS | `app/integrations/sifts/client.py` | Base URL only | **Stub** |
| Europe PMC | `app/integrations/europe_pmc/client.py` | Base URL only | **Stub** |
| PubMed | `app/integrations/pubmed/client.py` | Base URL only | **Stub** |

No live external call is made in tests; UniProt/RCSB tests use `httpx.MockTransport` or in-process doubles.

### 2.9 P1/P2/P3 ownership boundaries and cross-team contracts

| Layer | Owner | Owns | Must not do |
| :--- | :--- | :--- | :--- |
| React UI, API client, frontend types, UX | **P1 Frontend** | `apps/web/src/**`, `api-client.ts`, `types/api.ts` | Re-implement alignment/sequence algorithms; invent scientific data; bypass the backend for external sources |
| DB models, migrations, schemas/contracts, repositories, endpoint orchestration | **P2 Backend** | `services/api/app/models`, `schemas`, `repositories`, `modules`, `api`, `alembic` | Re-implement P3 scientific algorithms; fabricate scientific values |
| Scientific integrations, pipelines, deterministic analysis | **P3 Science** | `services/api/app/integrations`, `pipelines`, `utils/sequence*`, provider adapters | Own DB migrations/endpoint contracts unilaterally |

**Cross-team contract dependencies:**
- `packages/contracts/openapi/openapi.json` is generated by P2 from Pydantic schemas; P1 consumes it. It is the single contract source of truth.
- `apps/web/src/types/api.ts` must mirror the committed OpenAPI file. Changes to shared entity representations must be coordinated.
- `app/api/deps.py` wires P2 services to P3 clients/pipelines. Changes affect both.
- `app/core/config.py` / `.env.example` / `docker-compose.yml` / `Makefile` are shared operational contracts.
- `NormalizedProteinRecord.sequence_checksum`, `UniProtEntryPayload`, and the residue/construct DTOs are shared P2/P3 interfaces. Do not re-declare them.

---

## 3. Implementation inventory

### 3.1 Frontend feature inventory

Feature-page tests mock `apiClient` and verify rendering/behaviour, not live integration; `api-client.test.ts` exercises the client itself, and the home/workstation tests use demo data. “Real” below means the page calls `apiClient` and therefore the backend; it does not mean the backend data is populated.

| Feature | Route | User-facing functionality | API endpoints consumed | Data source | Loading / empty / error / retry | Tests | Remaining limitations |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Home workstation** | `/` | Split demo workstation: search demo catalog, demo metric tiles, demo trend chart, demo AI insights, 3D viewer | none | **DEMO** (`data/mock-proteins.ts`, synthetic/fallback PDB) | static demo | `Workstation.test.tsx`, `AppShell.test.tsx` | Not backed by real data; hard-coded “14,820 analysed”; demo links use ids like `4hhb` and navigate to `/protein/4hhb`, which the real API treats as a missing UUID. |
| **Dashboard** | `/dashboard` | Real persisted counts, recent proteins, recent dossiers, shortcuts, empty-state onboarding | `GET /api/v1/dashboard/summary` | Real backend | loading, error + retry, empty | `dashboard.test.tsx` | Recent dossiers are by `updated_at`, which is not touched by new findings/evidence. |
| **Protein registry** | `/proteins` | Paginated persisted protein list, links to detail | `GET /api/v1/proteins?limit&offset` | Real backend | loading, error + retry, empty | `protein-registry.test.tsx` | Page size 20; no search/filter/sort. |
| **Explore / live search** | `/explore` | Debounced search of persisted proteins + external UniProt candidates, explicit ingest action, ingestion outcome | `POST /api/v1/proteins/search`, `POST /api/v1/proteins/ingest` | Real backend | debounce, loading, “no matches”, error + retry, ingest validation/success | `protein-search.test.tsx`, `protein-ingestion.test.tsx` | External candidates only when local total is zero; external candidate list is not paginated; external search honours `limit` but not `offset`. |
| **Protein details** | `/protein/[id]`; legacy `/proteins/[proteinId]` redirects | Tabs: Overview, Sequence, Provenance, Annotations; links to dossiers/evidence/structures | `GET /api/v1/proteins/{id}` | Real backend | loading, not-found, error + retry | `protein-detail.test.tsx` | Read-only record; structures/constructs/evidence are separate pages; no inline 3D. |
| **Dossiers** | `/dossiers`, `/dossiers/[dossierId]` | Paginated dossier list, optional `?protein_id=` filter, detail with evidence references | `GET /api/v1/dossiers`, `GET /api/v1/dossiers/{id}` | Real backend | loading, error + retry, empty | `dossiers.test.tsx` | No dossier creation or evidence-set management in UI; detail says “does not include AI synthesis, findings, or scientific conclusions”; stale copy claims creation/synthesis are not enabled (synthesis exists). |
| **Evidence explorer** | `/evidence`, `/evidence/[evidenceId]` | Protein-scoped evidence list, evidence detail + provenance | `GET /api/v1/evidence?entity_type=protein&entity_id=...`, `GET /api/v1/evidence/{id}` | Real backend | loading, error + retry, empty, “no evidence” | `evidence.test.tsx` | Only `protein` entity is supported; no evidence creation/extraction; selector loads first 100 proteins. |
| **Structures / 3D** | `/structures` | Persisted structure list, experimental/predicted labels, backend-mediated coordinate retrieval into the isolated Mol* boundary | `GET /api/v1/structures`, `GET /api/v1/structures/{id}/coordinates` | Real backend | loading, error + retry, empty, unavailable coordinates | `structures.test.tsx`, `structure-viewer.test.tsx` | No structure ingestion; only structures already persisted (currently only tests/fixtures create them); selector loads first 100 proteins; `ProteinViewer` defaults to synthetic demo coordinates only when no backend loader is passed (the routed page passes one). |
| **Comparisons** | `/comparisons` | Select two persisted proteins, run deterministic comparison, render identity/coverage, gapped alignment, typed differences, blocks, frames, history | `POST /api/v1/comparisons/sequence`, `GET /api/v1/comparisons`, `GET /api/v1/comparisons/{id}` | Real backend | loading, error + retry, empty, run errors | `comparisons.test.tsx` | UI accepts persisted proteins only (no raw-sequence form); selector loads first 100 proteins; history page size 10. |
| **Human review** | `/review` | Queue by status/protein, detail with resolved citations, approve/reject/revise, append annotation, version conflict handling, history | `GET /api/v1/reviews`, `GET /api/v1/reviews/{id}`, `POST /api/v1/reviews/{id}/decision`, `POST /api/v1/reviews/{id}/annotations` | Real backend | loading, error + retry, empty queue, submit error, success | `review.test.tsx` | No auth; reviewer free text; default filter is `pending` (no “all statuses” option); only findings are reviewable. |
| **AI synthesis / Copilot** | `/chat`, `/copilot` | Protein context, research question, synthesis, structured findings, validated citation links, uncertainty/limitations/missing evidence/follow-ups, prior syntheses, review deep-links | `POST /api/v1/synthesis`, `GET /api/v1/synthesis`, `GET /api/v1/synthesis/{id}` | Real backend; default `MockAIProvider` | loading, error + retry, provider-unavailable panel, empty result, mock-output warning | `copilot.test.tsx` | `AgnesProvider` live transport is a stub; `/api/v1/copilot/query` exists but the UI uses `/synthesis`; `copilotQuery()` client method is unused; real ingested proteins usually have no evidence, so findings are empty. |
| **Batch processing** | `/batch` | Multi-accession submission, client-side duplicate preview, validation, history, persisted progress, item outcomes, retry failed, cancel, 3 s polling while selected job is non-terminal | `POST /api/v1/batches`, `GET /api/v1/batches`, `GET /api/v1/batches/{id}`, `POST .../retry`, `POST .../cancel` | Real backend | loading, error + retry, empty history, submit errors, action errors | `batch.test.tsx` | In-process executor (no durable worker); polling only the selected job; job history page size 20; runner-thread crash can leave a job `running` until restart. |
| **Analytics** | `/analytics` | Database-derived distributions (proteins by organism/source, dossiers by status, evidence by verification, structures by type/source); explicit “time-series not available” panel | `GET /api/v1/analytics/overview` | Real backend | loading, error + retry, empty dataset message | `analytics.test.tsx` | Time-series intentionally not implemented. |
| **Settings / health** | `/settings` | Live liveness (`/health`) and readiness (`/ready`) with 503/degraded handling; env/API base display; fixed workspace defaults | `GET /health`, `GET /ready` | Real backend | loading, error, degraded warning | `settings.test.tsx` | Read-only; no configuration controls; does not expose secrets. |
| **About** | `/about` | Static architecture/stack description, API endpoint display | none | Static | n/a | none | Claims about AlphaFold/PDBe-SIFTS are aspirational; those integrations are stubs. |
| **Login** | `/login` (route group `(auth)`) | Authentication/RBAC placeholder | none | Static empty state | empty state | none | No authentication backend exists. |
| **Navigation / shell** | global layout | Fixed navbar, primary nav, floating chat shortcut, locked viewport on `/`, `/chat`, `/protein/*` | n/a | Static | n/a | `AppShell.test.tsx` | `components/layout/Sidebar.tsx` and `TopNav.tsx` are unused; `ChatInterface` is mock-only and only used by a test; `ChatbotShortcut` says “MOCK MODE” but `/chat` uses the real synthesis API (mock provider by default). |

### 3.2 Backend endpoint inventory (by functional area)

| Area | Method & path | Behaviour | Key implementation | Tests |
| :--- | :--- | :--- | :--- | :--- |
| Health | `GET /health` | Liveness only; no DB/external calls | `api/v1/endpoints/health.py` | `test_health.py` |
| Health | `GET /ready` | DB `SELECT 1`; 200 ready or 503 degraded; reports AI provider mode | same | `test_health.py` |
| Proteins | `GET /api/v1/proteins` | Paginated persisted proteins, deterministic `created_at, id` order | `endpoints/proteins.py`, `ProteinRepository.list_paginated` | `test_protein_api.py` |
| Proteins | `POST /api/v1/proteins/search` | Read-only local search; external UniProt candidates only when local total = 0; never persists | `ProteinSearchService` | `test_protein_api.py` |
| Proteins | `POST /api/v1/proteins/ingest` | Retrieve → normalize → upsert protein → append snapshot; atomic; `created`/`updated`/`unchanged` | `ProteinIngestionService`, `ProteinIngestionPipeline` | `test_protein_api.py`, `test_protein_ingestion_service.py` |
| Proteins | `GET /api/v1/proteins/{protein_id}` | Internal UUID lookup; 404 | `ProteinRepository` | `test_protein_api.py` |
| Dossiers | `GET /api/v1/dossiers` | Paginated dossiers; optional `protein_id`; no evidence loading | `endpoints/dossiers.py`, `DossierRepository` | `test_dossier_api.py` |
| Dossiers | `GET /api/v1/dossiers/{dossier_id}` | Dossier + evidence references; 404 | same | `test_dossier_api.py` |
| Constructs | `GET /api/v1/constructs/{construct_id}` | Read a persisted construct; 404 | `endpoints/constructs.py`, `BaseRepository` | `test_endpoints.py` |
| Structures | `GET /api/v1/structures` | Paginated persisted structures; optional `protein_id` | `endpoints/structures.py`, `StructureRepository` | `test_structure_api.py` |
| Structures | `GET /api/v1/structures/{structure_id}` | Read a persisted structure; 404 | same | `test_structure_api.py` |
| Structures | `GET /api/v1/structures/{structure_id}/coordinates` | Resolve persisted PDB id; fetch coordinates via RCSB; 404/422/502/504 mapping | `StructureCoordinateService`, `RcsbPdbClient` | `test_structure_api.py`, `test_rcsb_client.py` |
| Evidence | `GET /api/v1/evidence` | Entity-scoped evidence; only `protein` supported; other types 422 | `endpoints/evidence.py`, `EvidenceRepository` | `test_evidence_api.py` |
| Evidence | `GET /api/v1/evidence/{evidence_id}` | Read evidence; 404 | same | `test_evidence_api.py`, `test_endpoints.py` |
| Dashboard | `GET /api/v1/dashboard/summary` | Real counts + recent proteins (30 days, `created_at`) + recent dossiers (30 days, `updated_at`) | `DashboardService` | `test_dashboard_api.py` |
| Analytics | `GET /api/v1/analytics/overview` | `GROUP BY` distributions; deterministic Python ordering; null organism preserved; no time-series | `AnalyticsService` | `test_analytics_api.py` |
| Comparisons | `POST /api/v1/comparisons/sequence` | Resolve persisted proteins or raw sequences; normalize; delegate to P3 `SequenceComparer`; persist result/checksums/config/provenance | `SequenceComparisonService`, `SequenceComparer` | `test_sequence_comparison_api.py`, `test_sequence_comparison.py` |
| Comparisons | `GET /api/v1/comparisons` | Newest-first paginated history; optional `protein_id` scope | `SequenceComparisonRepository` | `test_sequence_comparison_api.py` |
| Comparisons | `GET /api/v1/comparisons/{comparison_id}` | Read persisted comparison; 404 | same | `test_sequence_comparison_api.py` |
| Reviews | `GET /api/v1/reviews` | Paginated findings; filters `review_status` (default pending), `dossier_id`, `protein_id` | `ReviewService`, `FindingRepository` | `test_review_api.py` |
| Reviews | `GET /api/v1/reviews/{finding_id}` | Finding + resolved/missing citations + run provenance + history | `ReviewService` | `test_review_api.py` |
| Reviews | `POST /api/v1/reviews/{finding_id}/decision` | Append decision, bump version, enforce allowed transitions and `expected_version`; 409 on conflict | `ReviewService.decide` | `test_review_api.py` |
| Reviews | `POST /api/v1/reviews/{finding_id}/annotations` | Append annotation; does not change decision | `ReviewService.annotate` | `test_review_api.py` |
| Synthesis | `POST /api/v1/synthesis` | Resolve evidence, bounded context, provider call, citation validation, persist `ProcessingRun` + pending `Finding`s | `SynthesisService` | `test_synthesis_api.py`, `test_mock_provider_findings.py` |
| Synthesis | `GET /api/v1/synthesis` | Paginated runs of type `ai_synthesis`; optional protein/dossier scope; `superseded_by` flag (page-local, see D-4) | `ProcessingRunRepository` | `test_synthesis_api.py` |
| Synthesis | `GET /api/v1/synthesis/{synthesis_id}` | One persisted synthesis; `superseded_by` via newer same-dossier run | same | `test_synthesis_api.py` |
| Copilot | `POST /api/v1/copilot/query` | Conversational alias over the same `SynthesisService` | `endpoints/copilot.py` | `test_synthesis_api.py` (service), openapi contract |
| Batches | `POST /api/v1/batches` | Validate ≤ 50, dedupe, idempotency key, persist job/items, schedule executor | `BatchService`, `BatchRepository` | `test_batch_api.py` |
| Batches | `GET /api/v1/batches` | Newest-first paginated jobs; optional status filter | `BatchRepository.list_paginated` | `test_batch_api.py` |
| Batches | `GET /api/v1/batches/{batch_id}` | Job + item outcomes; 404 | `BatchService.get` | `test_batch_api.py` |
| Batches | `POST /api/v1/batches/{batch_id}/retry` | Atomically requeue failed+retryable items; never re-run successes; 409 if not eligible | `BatchService.retry` | `test_batch_api.py` |
| Batches | `POST /api/v1/batches/{batch_id}/cancel` | Cooperative cancellation; queued jobs cancel immediately; running jobs stay running until observed | `BatchService.cancel` | `test_batch_api.py` |

**Not implemented endpoints (confirmed absent):** `POST /api/v1/dossiers`, dossier evidence-set management, `GET /api/v1/processing-runs*`, `GET /api/v1/source-snapshots/latest`, residue-mapping endpoints, literature/construct endpoints, structure ingestion endpoints, authentication endpoints.

### 3.3 Backend services, repositories, models, schemas

| Layer | Implemented |
| :--- | :--- |
| **Services/orchestration** | `ProteinIngestionService`, `ProteinSearchService`, `StructureCoordinateService`, `DashboardService`, `AnalyticsService`, `SequenceComparisonService`, `ReviewService`, `SynthesisService`, `BatchService`, `BatchRunner`, `BatchExecutor` (`InlineBatchExecutor`, `ThreadBatchExecutor`), `recover_interrupted_batches`. `EvidenceService`, `ConstructsService`, `LiteratureService`, `MappingsService` are **placeholders only**. |
| **Repositories** | `BaseRepository`, `ProteinRepository` (upsert + non-destructive update + search), `DossierRepository`, `EvidenceRepository`, `StructureRepository`, `SourceSnapshotRepository`, `ProcessingRunRepository`, `FindingRepository`, `ReviewRecordRepository` (append-only, no update/delete), `SequenceComparisonRepository`, `BatchRepository` (conditional transitions, item claiming, counter recomputation). |
| **Models** | `Protein`, `Publication`, `Construct`, `Structure`, `Evidence`, `ResidueMapping`, `ReviewRecord`, `Dossier`, `DossierEvidence`, `ProcessingRun`, `Finding`, `SourceSnapshot`, `SequenceComparison`, `BatchJob`, `BatchJobItem`. |
| **Schemas** | `common` (error/pagination/health/status enums), `protein`, `dossier`, `construct`, `structure`, `evidence`, `publication`, `residue_mapping`, `processing_run`, `review_record`, `dashboard`, `analytics`, `comparison`, `review`, `synthesis`, `batch`, `finding`, `source_snapshot`, `scientific_contracts`. |
| **Migrations** | `20261207_0001_initial_schema`, `20261211_0002_evidence_engine_foundation`, `20261212_0003_final_core_features`, `20261212_0004_wave4_constraints_indexes`. |
| **Error handling** | `app/core/exceptions.py`: structured `{error:{code,message,details,request_id}}` envelope; domain errors for not-found, external integration/timeout, invalid structure data, unsupported entity, invalid sequence, review conflicts/transitions, AI unavailable/failed, synthesis validation/execution, batch validation/transition. Global 500 handler returns a generic message. |
| **Provenance/persistence** | UniProt provenance extracted from `annotations.provenance` and stored on `SourceSnapshot`; snapshots append only when stable scientific content changes (volatile provenance excluded from hash); protein upsert never erases non-empty fields with missing incoming data; comparison/synthesis/batch provenance persisted as described. |

### 3.4 Scientific pipelines and AI providers

| Component | Status |
| :--- | :--- |
| UniProt retrieval (`UniProtClient`) | **Implemented** (fetch/search, JSON parsing, error mapping, provenance). |
| Protein normalization (`ProteinNormalizer`) | **Implemented** (sequence validation, length, SHA-256 checksum, annotations preserved). |
| FASTA parsing / sequence checksum (`app/utils/sequence.py`) | **Implemented** (accepted alphabet `ACDEFGHIKLMNPQRSTVWY` + `BZXJUO`; invalid symbols raise; SHA-256 hex). |
| Sequence comparison (`SequenceComparer`) | **Implemented** (global Needleman–Wunsch; match +2.0, mismatch −1.0, gap open −10.0, extend −0.5; typed differences; 1-based blocks; explicit frames; empty-sequence edge cases). |
| Protein ingestion pipeline | **Implemented** (retrieve → normalize; no HTTP/DB inside the pipeline). |
| RCSB coordinate retrieval | **Implemented** (validated PDB id, 404→None, timeout→504, invalid data→502, no arbitrary URLs). |
| RCSB structure metadata search / structure prioritisation | **Not implemented**. |
| AlphaFold DB retrieval | **Not implemented** (stub base URL only). |
| PDBe-SIFTS residue mapping | **Not implemented** (stub base URL only). |
| Literature retrieval (Europe PMC/PubMed) | **Not implemented** (stubs; `LiteratureService` placeholder; Protocols exist). |
| Construct extraction | **Not implemented** (`ConstructExtractionProtocol` + `ExtractedConstruct` DTO + model exist; `ConstructsService` placeholder; no pipeline). |
| Residue mapping engine | **Not implemented** (`ResidueMappingProtocol` + DTOs + model exist; `MappingsService` placeholder; no engine). |
| Evidence extraction/production | **Not implemented** (no pipeline creates `Evidence` from literature; only tests/fixtures/manual inserts). |
| AI provider abstraction | **Implemented** (`AIProvider`, `StructuredResearchRequest/Response`, `EvidenceCitation`, usage metadata). |
| `MockAIProvider` | **Implemented** (deterministic; one finding per supplied evidence item; quotes supplied excerpts verbatim; no evidence → no findings). **Not scientific.** |
| `AgnesProvider` | **Configuration skeleton only.** Raises `AIProviderConfigurationError` if no URL/key; raises `AIProviderError` “transport not yet wired” if configured. |
| AI agents (`ResearchAgent`, `LiteratureExtractionAgent`) | **Thin wrappers only**; not used by the synthesis service. |
| Guardrails/prompts/tools packages | **Empty placeholders.** |

### 3.5 Database migrations (current chain)

| Revision | Purpose | Verification |
| :--- | :--- | :--- |
| `20261207_0001` | Initial schema (proteins, publications, constructs, structures, evidence, residue mappings, review records) | Migration file present; not executed in this audit. |
| `20261211_0002` | Evidence engine foundation (dossiers, dossier_evidence, processing_runs, findings, source_snapshots; additive columns) | Migration file present; not executed. |
| `20261212_0003` | Sequence comparisons, batch jobs/items, review version/record columns | Migration file present; not executed. |
| `20261212_0004` | Partial unique dossier index + batch/comparison `created_at` indexes; duplicate pre-check | Migration file present; not executed. **PostgreSQL UNVERIFIED.** |

**Critical caveat:** tests build the schema with `Base.metadata.create_all`, not Alembic. The migration chain and the ORM metadata are therefore verified by two different mechanisms. Only CI’s `alembic upgrade head` (default SQLite URL) exercises the migration chain, and no CI result is stored in the repo. The local `services/api/protsynth_local.db` file exists but contains **no tables** (checked read-only), so it is not evidence of a successful migration.

---

## 4. Frontend / backend integration matrix

**Status vocabulary:** `COMPLETE` (connected and verified by code/tests), `BACKEND READY` (backend exists, frontend missing/not connected), `FRONTEND READY` (frontend exists, backend missing), `PARTIAL` (meaningful work remains), `NOT IMPLEMENTED`, `DEFERRED`.

| Feature | Backend status | Frontend status | Integration status | API / route | Remaining work |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **BL-01 Protein registry** | Implemented: `GET /proteins` | `/proteins` list + pagination | **COMPLETE** | `GET /api/v1/proteins` | Optional search/sort; larger page sizes if needed. |
| **BL-02 Live search + external candidates** | Implemented: `POST /proteins/search` (read-only) | `/explore` debounced search, external candidates, ingest | **COMPLETE** | `POST /api/v1/proteins/search` | External candidates are not paginated; only consulted when local store is empty (documented). |
| **BL-03 Protein details** | Implemented: `GET /proteins/{id}` | `/protein/[id]` record view | **COMPLETE** | `GET /api/v1/proteins/{id}` | No inline constructs/structures/evidence (separate resources). |
| **BL-04 Accession ingestion** | Implemented: `POST /proteins/ingest` | `/explore` explicit ingest | **COMPLETE** | `POST /api/v1/proteins/ingest` | UniProt only. |
| **BL-05 Dashboard summary** | Implemented: `GET /dashboard/summary` | `/dashboard` real aggregates | **COMPLETE** | `GET /api/v1/dashboard/summary` | The home `/` route is still a demo workstation and is not this dashboard. |
| **BL-06 Analytics** | Implemented: `GET /analytics/overview` | `/analytics` distributions | **COMPLETE** | `GET /api/v1/analytics/overview` | Time-series intentionally **DEFERRED**. |
| **BL-07 Dossiers** | Read APIs implemented; dossier creation/evidence-set management not implemented | `/dossiers`, `/dossiers/[dossierId]` read-only | **PARTIAL** | `GET /api/v1/dossiers`, `GET /api/v1/dossiers/{id}` | Add `POST /dossiers` + `POST /dossiers/{id}/evidence`; UI create/manage; clarify stale copy. Dossiers are currently created implicitly by synthesis (protein-scoped). |
| **BL-08 Evidence** | Read APIs implemented; no evidence creation/extraction | `/evidence`, `/evidence/[id]` read-only; protein entity only | **PARTIAL** | `GET /api/v1/evidence`, `GET /api/v1/evidence/{id}` | Literature retrieval + extraction pipeline; evidence creation/verification flows; support other entity types only if relationships are defined. |
| **BL-09 AI synthesis / Copilot** | Synthesis fully orchestrated with citation validation, persistence, pending findings; mock provider works; Agnes transport stub | `/chat`, `/copilot` workbench | **PARTIAL** | `POST /api/v1/synthesis`, `GET /api/v1/synthesis`, `GET /api/v1/synthesis/{id}`, `POST /api/v1/copilot/query` | Live Agnes transport; ensure real evidence exists; UI uses `/synthesis` not `/copilot/query`. |
| **BL-10 Structures / coordinates** | Read + coordinate retrieval implemented; no structure metadata ingestion | `/structures` list + real coordinate viewer | **PARTIAL** | `GET /api/v1/structures`, `GET /api/v1/structures/{id}`, `GET /api/v1/structures/{id}/coordinates` | RCSB/AlphaFold structure discovery + persistence + experimental-vs-predicted prioritisation. Currently only fixtures create structures. |
| **BL-11 Human review** | Full append-only review + optimistic locking | `/review` queue/detail/decide/annotate/history | **COMPLETE** | `GET /api/v1/reviews`, `GET /api/v1/reviews/{finding_id}`, `POST .../decision`, `POST .../annotations` | Authentication/reviewer identity (P3); stronger SQLite concurrency is not provided. |
| **BL-12 Sequence comparison** | Full deterministic comparison + persistence | `/comparisons` run/history/render | **COMPLETE** | `POST /api/v1/comparisons/sequence`, `GET /api/v1/comparisons`, `GET /api/v1/comparisons/{id}` | UI does not accept raw sequences; selector cap 100. |
| **BL-13 Batch processing** | Full observable job/item lifecycle; in-process executor | `/batch` submit/history/progress/retry/cancel/poll | **COMPLETE** (with durability limitation) | `/api/v1/batches` + retry/cancel | Durable worker/queue; periodic recovery for thread crashes; unbounded threads. |
| **BL-14 Settings / health** | `/health`, `/ready` | `/settings` live probes | **COMPLETE** | `GET /health`, `GET /ready` | Read-only by design. |
| **Constructs** | `GET /constructs/{id}` only | None | **BACKEND READY** (read) / **NOT IMPLEMENTED** (create/extract) | `GET /api/v1/constructs/{construct_id}` | Construct extraction, creation, UI; frontend `Construct` type drift (missing additive fields). |
| **Copilot alias** | `POST /copilot/query` exists | `copilotQuery()` exists but unused; `/chat`/`/copilot` use `createSynthesis` | **BACKEND READY** | `POST /api/v1/copilot/query` | Decide whether the UI should use the alias; otherwise remove/keep documented. |
| **Processing runs API** | Not implemented (model/repo exist) | None | **NOT IMPLEMENTED** | planned `GET /api/v1/processing-runs` | Add read API + UI run provenance explorer. |
| **Source snapshots API** | Not implemented (model/repo exist) | None | **NOT IMPLEMENTED** | planned `GET /api/v1/source-snapshots/latest` | Add read API + provenance UI. |
| **Residue mapping** | DTOs/model/protocol only | None | **NOT IMPLEMENTED** | none | Implement engine (SIFTS/alignment), API, UI, coordinate-frame display. |
| **Literature retrieval** | Protocol + stub clients only | None | **NOT IMPLEMENTED** | none | Implement Europe PMC/PubMed retrieval, excerpts, publication persistence. |
| **Construct extraction** | DTO/model/protocol/placeholder service | None | **NOT IMPLEMENTED** | none | Implement extraction pipeline + review/verification. |
| **Authentication / reviewer identity** | Placeholder only (`core/security.py`, `/login` shell) | `/login` placeholder | **NOT IMPLEMENTED** | none | Auth/RBAC backend + UI; reviewer identity from authenticated actor. |
| **Demo home workstation** | No backend | `/` demo | **FRONTEND READY (demo)** | none | Replace with real dashboard or gate/label it and fix demo links that 404. |
| **Time-series analytics** | Intentionally absent | Explicit “not available” panel | **DEFERRED** | none | Only if portable cross-DB date bucketing is designed. |
| **PostgreSQL verification** | Migrations/models exist | n/a | **BLOCKED / UNVERIFIED** | n/a | Run the full migration chain and suite on PostgreSQL 16. |

**Additional backend-ready / frontend-unintegrated capabilities discovered:**
- `GET /api/v1/constructs/{construct_id}` (client method exists; no UI).
- `POST /api/v1/copilot/query` (client method exists; unused).
- `GET /api/v1/structures/{structure_id}` (client method exists; UI uses list).
- `GET /api/v1/synthesis?dossier_id=...` (client supports dossier scope; the workbench only scopes by protein).

---

## 5. P2 / P3 implementation phase tracker

The git history (oldest → newest) is: `first commit and project structure` → `feat(backend): evidence engine foundation` → `complete P3 phase 1 sequence intelligence` → `phase 2A` → `Frontend Base done` → `P2 phase 2B complete` → `1st integration` → `integration-1` → `integration--2` → `integration-3` → `integration bug fixes`.

> **Reconstruction note:** phase boundaries below are reconstructed from commit messages, `docs/`, and logical dependencies, not from a per-commit diff audit. Some commits bundle multiple concerns (for example, the final commit contains both the Wave 4 features and the corrective fixes). Treat the ordering as a dependency narrative, not as a claim that each row maps to exactly one commit.

### 5.1 P2 progression

| Order | Phase / objective | Main functionality | Important files / modules | Owner | Dependencies | Verification | Status | Remaining work |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **Foundation: DB models, schemas, repositories** | Core entities + evidence-engine tables; additive migrations; repository abstractions; status vocabularies | `app/models/*`, `app/schemas/*`, `app/repositories/*`, `alembic/versions/20261207_0001`, `20261211_0002`, `app/domain/enums.py` | P2 | None | Tests exist for entity create/read and invariants | **COMPLETE** | Migration execution on PostgreSQL UNVERIFIED. |
| 2 | **Protein ingestion orchestration & persistence** | Retrieve → normalize → upsert → append snapshot; atomic unit of work; provenance extraction; content hash | `modules/proteins/service.py`, `pipelines/ingestion`, `repositories/protein_repository.py`, `source_snapshot_repository.py` | P2 (uses P3 pipeline) | Phase 1 models; P3 UniProt/normalizer | `test_protein_ingestion_service.py`, `test_protein_api.py`, `test_source_snapshots.py` | **COMPLETE** | No live UniProt smoke test in CI. |
| 3 | **API endpoints & error handling** | Versioned `/api/v1`; health/ready; structured errors; pagination | `api/v1/*`, `core/exceptions.py`, `api/deps.py`, `main.py` | P2 | Phases 1–2 | `test_endpoints.py`, `test_health.py` | **COMPLETE** | No auth; error handler does not log correlation ids. |
| 4 | **Dossiers, evidence, structures (read)** | Read-only dossier/evidence/structure APIs; RCSB coordinate retrieval; provenance | `modules/dossiers` (via repo), `modules/structures/service.py`, `endpoints/*`, `integrations/rcsb` | P2 + P3 | Phase 1; P3 RCSB client | `test_dossier_api.py`, `test_evidence_api.py`, `test_structure_api.py`, `test_rcsb_client.py` | **PARTIAL** | No explicit/API write or ingestion paths for evidence/structures; dossiers are only created implicitly by synthesis. |
| 5 | **Dashboard, analytics, health** | Real counts/recent activity; DB-derived distributions; liveness/readiness | `modules/dashboard`, `modules/analytics`, `endpoints/dashboard.py`, `endpoints/analytics.py`, `endpoints/health.py` | P2 | Phase 1 | `test_dashboard_api.py`, `test_analytics_api.py`, `test_health.py` | **COMPLETE** | Time-series DEFERRED. |
| 6 | **Sequence comparison (BL-12)** | Deterministic comparison, persistence, history, input checksums, coordinate frames | `modules/comparisons/service.py`, `repositories/comparison_repository.py`, `models/comparison.py`, `endpoints/comparisons.py` | P2 (delegates to P3) | Phase 1; P3 `SequenceComparer` | `test_sequence_comparison_api.py` | **COMPLETE** | UI raw-sequence input missing. |
| 7 | **Human review (BL-11)** | Append-only decisions/annotations; lifecycle; optimistic locking; resolved citations | `modules/review/service.py`, `repositories/finding_repository.py`, `review_record_repository.py`, `endpoints/reviews.py` | P2 | Phases 1, 4 | `test_review_api.py` | **COMPLETE** | No auth; SQLite lock semantics weaker. |
| 8 | **AI synthesis (BL-09)** | Evidence retrieval, bounded context, citation validation, run persistence, pending findings, copilot alias | `modules/synthesis/service.py`, `ai/providers/*`, `endpoints/synthesis.py`, `endpoints/copilot.py` | P2 orchestration + P3 providers | Phases 1, 4, 7 | `test_synthesis_api.py`, `test_mock_provider_findings.py`, `test_ai_provider.py` | **PARTIAL** | Live Agnes transport; real evidence source. |
| 9 | **Batch processing (BL-13)** | Observable jobs/items, validation/dedupe/idempotency, in-process executor, retry, cancel, recovery | `modules/batch/*`, `repositories/batch_repository.py`, `endpoints/batches.py` | P2 | Phases 2, 3 | `test_batch_api.py` | **COMPLETE** (with durability limitation) | Durable worker; periodic recovery; unbounded threads. |
| 10 | **Frontend integration (BL-01…BL-14)** | All routed pages listed in §3.1 | `apps/web/src/app/*`, `components/*`, `services/api-client.ts`, `types/api.ts` | P1 | Backend phases above | 18 Vitest modules (mock API) | **MOSTLY COMPLETE / PARTIAL** | Demo home `/` remains; constructs UI; dossier/evidence creation; live Agnes; selector/ pagination limits. |
| 11 | **Wave 4 corrective pass** | Eight audit findings (recovery, concurrency, synthesis finalization, migration safety, leak, dossier uniqueness, finalization refresh, indexes) | `modules/batch/*`, `modules/synthesis/service.py`, `models/dossier.py`, `alembic/versions/20261212_0004`, tests | P2 + P3 | Phases 1–10 | FIX tests 1/2/3/5/6/7 + `test_model_indexes.py` | **COMPLETE (static verification)** | Migration not executed here; PostgreSQL UNVERIFIED. |

### 5.2 P3 progression

| Order | Phase / objective | Main functionality | Important files / modules | Owner | Dependencies | Verification | Status | Remaining work |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **UniProt integration** | `fetch_by_accession`, `search_entries`, parsing, error/rate-limit/timeout mapping, provenance | `app/integrations/uniprot/*`, `app/integrations/base.py` | P3 | P2 contracts | `test_uniprot_client.py` | **COMPLETE** | No live network smoke test. |
| 2 | **Protein normalization & sequence utilities** | Alphabet policy, normalization, length, molecular weight, checksum, non-destructive annotations | `app/utils/sequence.py`, `pipelines/normalization/protein_normalizer.py` | P3 | None | `test_sequence_utils.py`, `test_protein_normalizer.py` | **COMPLETE** | Checksum persistence is verified in P2 ingestion tests. |
| 3 | **FASTA parsing & checksums** | Single/multi-record FASTA, raw preservation, validation, SHA-256 | `app/utils/sequence.py` | P3 | None | `test_fasta_parsing.py` | **COMPLETE** | No file-upload endpoint (algorithm only). |
| 4 | **Sequence comparison engine** | Needleman–Wunsch, typed differences, blocks, frames, empty-input handling | `app/utils/sequence_comparison.py`, `schemas/scientific_contracts.py` | P3 | None | `test_sequence_comparison.py`, `test_sequence_comparison_api.py` | **COMPLETE** | No substitution matrix (intentional/documented). |
| 5 | **RCSB structure integration** | Coordinate retrieval for a validated persisted PDB id; 404/timeout/invalid-data mapping | `app/integrations/rcsb/*`, `modules/structures/service.py` | P3 + P2 | P2 persistence | `test_rcsb_client.py`, `test_structure_api.py` | **PARTIAL** | Structure metadata search, experimental-vs-predicted prioritisation, and structure ingestion are missing. |
| 6 | **Coordinate validation & scientific data contracts** | `SourceReference`, retrieved DTOs, `ExtractedConstruct`, `ResidueMappingRequest/Result`, `SequenceDifference` frame validation | `app/schemas/scientific_contracts.py`, `app/domain/enums.py` | P2 + P3 | None | `test_scientific_contracts.py`, `test_evidence_invariants.py` | **COMPLETE (contracts)** | Contracts are interfaces/DTOs; the retrieval/mapping implementations they describe are mostly absent. |
| 7 | **Literature retrieval** | Europe PMC/PubMed retrieval, excerpts, publication status | stubs + protocols + `modules/literature` placeholder | P3 | P2 persistence | None | **NOT STARTED** | Implement clients, persistence, excerpts, provenance, API. |
| 8 | **Construct extraction** | Extract constructs/conditions/outcomes from literature with excerpts | protocol + DTO + model + `modules/constructs` placeholder | P3 | Literature retrieval | None | **NOT STARTED** | Implement extraction pipeline, validation, persistence, API/UI, review. |
| 9 | **Residue mapping** | Map residues across explicit coordinate frames (SIFTS/alignment) | protocol + DTOs + model + `modules/mappings` placeholder | P3 | Structures + sequence alignment | None | **NOT STARTED** | Implement engine, API, UI; never guess positions. |
| 10 | **Evidence provenance for literature-derived claims** | Claim-level `Evidence` with `publication_id`, excerpt, confidence, verification | `Evidence` model exists; no producer | P3 + P2 | Literature retrieval + extraction | Only read APIs/tests | **NOT STARTED** | Implement evidence creation and verification workflow. |
| 11 | **AlphaFold DB / PDBe-SIFTS / PubMed / Europe PMC clients** | Real retrieval clients | stub clients (base URL only) | P3 | Contracts | None | **NOT STARTED** | Implement and test with `httpx.MockTransport`; add structure prioritisation. |

**Do not claim** that literature retrieval, construct extraction, residue mapping, or AlphaFold/PDBe-SIFTS/PubMed/Europe PMC are implemented. They are not. Only UniProt retrieval and RCSB coordinate retrieval are real; AlphaFold/SIFTS/Europe PMC/PubMed are base-URL stubs.

---

## 6. Verification status

### 6.1 What was actually executed during this audit

Only read-only inspection was performed: file reads, directory listings, read-only `git log`/`git status`, and a read-only SQLite inspection of the empty `protsynth_local.db`. **No test suite, build, linter, migration, or external integration was executed.** Therefore all “passing” claims below are evidence-backed but not re-run in this pass.

### 6.2 Backend tests

| Item | Evidence | Status |
| :--- | :--- | :--- |
| Test modules | 29 files under `services/api/tests/` (plus `conftest.py`) | VERIFIED (CODE) |
| Collected test IDs | `.pytest_cache/v/cache/nodeids` contains **294** test node IDs | EVIDENCE (CACHE), timestamp 2026-12-12 13:56 |
| Last recorded failures | `.pytest_cache/v/cache/lastfailed` contains `{}` | EVIDENCE (CACHE): no failures in the last recorded pytest run |
| Fresh execution | Not performed | UNVERIFIED |
| Test database | SQLite in-memory (`create_all`), not Alembic | VERIFIED (CODE) |

Do not quote a “294 passing” count: the cache proves 294 tests were collected and that the last recorded run had no failures, not that every test passed in a fresh environment.

### 6.3 Frontend tests

| Item | Evidence | Status |
| :--- | :--- | :--- |
| Test modules | 18 files under `apps/web/src/__tests__/` | VERIFIED (CODE) |
| Behaviour | Feature-page tests mock `apiClient`; `api-client.test.ts` exercises the client; home/workstation tests use demo data; no live backend | VERIFIED (CODE) |
| Evidence of run | No persistent Vitest result artifact found | UNVERIFIED |

### 6.4 Type checking, linting, build

| Check | Command (from `apps/web/package.json`) | Evidence | Status |
| :--- | :--- | :--- | :--- |
| TypeScript | `npm run typecheck` (`tsc --noEmit`) | `apps/web/tsconfig.tsbuildinfo` exists (timestamp 2026-12-12 12:40) | Likely ran; result **UNVERIFIED** |
| ESLint | `npm run lint` (`eslint .`) | Config present (`eslint.config.mjs`, `.eslintrc.json`); no result artifact | **UNVERIFIED** |
| Production build | `npm run build` (`next build`) | `apps/web/.next` exists (timestamp 2026-12-12 13:48) | Likely ran; result **UNVERIFIED** |
| Backend lint | `ruff check .` | CI step exists; no result artifact | **UNVERIFIED** |

### 6.5 OpenAPI contract

| Item | Evidence | Status |
| :--- | :--- | :--- |
| Contract file | `packages/contracts/openapi/openapi.json`, OpenAPI 3.1.0, ~5,248 lines | VERIFIED (CODE) |
| Route coverage | Contains all 28 `/api/v1` paths (proteins/search/ingest, dossiers, constructs, structures/coordinates, evidence, dashboard, analytics, comparisons, reviews, synthesis, copilot, batches) | VERIFIED (CODE) |
| Consistency test | `tests/test_openapi_contract.py::test_openapi_contract_matches_running_app` compares the file to `create_app().openapi()` | VERIFIED (TEST exists) |
| Fresh execution | Not performed | UNVERIFIED |
| Type generation | `apps/web/src/types/api.ts` is **hand-maintained**, not generated | VERIFIED (CODE) |

### 6.6 Migration testing

| Item | Evidence | Status |
| :--- | :--- | :--- |
| Migration files | 4 revisions, chain `0001 → 0002 → 0003 → 0004` | VERIFIED (CODE) |
| Automated migration execution | CI `.github/workflows/ci.yml` runs `alembic upgrade head` in `services/api` | VERIFIED (CONFIG) |
| CI result | No stored CI log/artifact | UNVERIFIED |
| Test-suite migration coverage | None; tests use `Base.metadata.create_all` | VERIFIED (CODE) |
| Downgrade test | `make db-reset` exists; no automated downgrade test | **UNVERIFIED** |
| Local migrated DB | `services/api/protsynth_local.db` exists but has **no tables** | VERIFIED (read-only inspection) |
| **PostgreSQL migration** | No PostgreSQL instance available | **UNVERIFIED / BLOCKED** |

### 6.7 External integration smoke tests

| Integration | Smoke test | Status |
| :--- | :--- | :--- |
| UniProt | Tests use `httpx.MockTransport`/doubles; no live call | **UNVERIFIED live**; offline behaviour VERIFIED (TEST) |
| RCSB | Tests use `httpx.MockTransport`; no live call | **UNVERIFIED live**; offline behaviour VERIFIED (TEST) |
| AlphaFold / SIFTS / Europe PMC / PubMed | Stubs only | **NOT IMPLEMENTED** |
| Agnes | Stub; no live transport | **NOT IMPLEMENTED** |

### 6.8 PostgreSQL

**UNVERIFIED.** PostgreSQL is unavailable in this environment. Do not infer any of the following from SQLite:
- partial unique index creation and behaviour,
- `SELECT … FOR UPDATE` semantics,
- transactional DDL / migration rollback,
- `begin_nested()` savepoint behaviour,
- `rowcount` semantics (though standard),
- timezone-aware `DateTime` round-tripping,
- `ILIKE` and `GROUP BY` ordering,
- JSON column behaviour.

SQLite tests cannot certify PostgreSQL. A dedicated PostgreSQL 16 verification run is a release gate (see §8 P0).

---

## 7. Known limitations, defects, risks and technical debt

### 7.1 Genuine defects / risks (not merely “not implemented yet”)

| ID | Defect / risk | Why it matters | Evidence | Severity |
| :--- | :--- | :--- | :--- | :--- |
| **D-1** | **Startup recovery is not test-isolated.** `_lifespan` calls `recover_interrupted_batches()` with no session; it opens the module-level real `SessionLocal`, not the request/test session. Every `TestClient` context (most tests) triggers it against the configured database. | Running tests can mutate a developer’s or CI’s configured database; tests are not hermetic. In the current repo the default DB has no tables, so recovery is caught and skipped, but that is accidental. | `app/main.py::_lifespan`; `modules/batch/executor.py::recover_interrupted_batches` (`SessionLocal()`); `tests/conftest.py` overrides only `get_db_session`. | **P0/P1** |
| **D-2** | **Synthesis runs can remain `running` after a process crash.** Failure handlers cover exceptions, but there is no startup/periodic recovery for `ProcessingRun(status=running)`. | A crashed synthesis leaves an indefinitely “running” audit record; retry/cleanup is manual. | `modules/synthesis/service.py` (no recovery); `main.py` only recovers batches. | **P0/P1** |
| **D-3** | **Batch runner thread crash can leave a job `running` until restart.** `ThreadBatchExecutor._run_in_thread` catches exceptions and logs; there is no periodic recovery while the process stays up. | A failed thread leaves non-terminal job state; users see “running” forever until a restart. | `modules/batch/executor.py` (`_run_in_thread`); `recover_interrupted_batches` only runs at startup. | **P1** |
| **D-4** | **`superseded_by` in `GET /api/v1/synthesis` is page-local.** `newest_by_dossier` is built only from the current page; an older run on page 2 whose newer counterpart is on page 1 gets `superseded_by=None`. | Misleading staleness flag under pagination. `GET /synthesis/{id}` uses a correct per-run query. | `endpoints/synthesis.py` (lines ~63–76) vs `ProcessingRunRepository.find_newer_same_dossier`. | **P2 (defect)** |
| **D-5** | **Dossier uniqueness is exact-string only.** `"Q"`, `"Q "`, and `"q"` create distinct dossiers. | Duplicate research scopes; the partial unique index does not semantically deduplicate. | `models/dossier.py`; `schemas/synthesis.py` (`research_question` not stripped). | **P2** |
| **D-6** | **SQLite does not provide the same concurrency guarantees as PostgreSQL.** `FOR UPDATE` is ignored; pysqlite’s transactional quirks weaken read-modify-write safety. | Review decisions, batch cancel/finalize, and dossier race handling are only fully safe on PostgreSQL; SQLite is a test convenience. | `repositories/batch_repository.py` docstrings; `modules/review/service.py::decide` (`with_for_update=True`). | **P2 (documented)** |
| **D-7** | **`FindingRepository.revise_statement` bypasses the review audit trail.** It sets `review_status=revised` without appending a `ReviewRecord`. | If used outside tests, it breaks append-only history. Currently unused by the review service. | `repositories/finding_repository.py` (lines ~105–113). | **P2 (latent)** |
| **D-8** | **Demo home links are broken against the real API.** `/` uses demo ids (`4hhb`, `1tup`, …) and links to `/protein/<demo-id>`, but `GET /proteins/{id}` expects an internal UUID. | Clicking “Recently Explored” leads to a not-found page. | `components/dashboard/DashboardLayout.tsx`; `data/mock-proteins.ts`. | **P2/P3 UX** |
| **D-9** | **Stale UI copy.** `/dossiers` says “Dossiers are read-only in this milestone; creation and synthesis are not enabled”, but synthesis exists and implicitly creates dossiers. | Confuses users; documentation/UI mismatch. | `app/dossiers/page.tsx` lines ~83–84, ~132–133. | **P3** |
| **D-10** | **Frontend `Construct` type drift.** Backend `ConstructRead` includes `coordinate_system`, `reference_sequence_checksum`, `mapping_status`, `provenance`; frontend `Construct` omits them. | Latent type unsafety when a construct UI is added. | `schemas/construct.py` vs `apps/web/src/types/api.ts`. | **P2** |
| **D-11** | **Dead/demo-only frontend code.** `components/layout/Sidebar.tsx`, `TopNav.tsx`, `components/chat/ChatInterface.tsx` are unused by routed pages (ChatInterface only in a test); `ChatbotShortcut` says “MOCK MODE” while `/chat` uses the real synthesis API. | Confusing maintenance surface; stale demo labels. | Grep of imports. | **P3** |
| **D-12** | **Migration 0004 is not covered by an automated migration test; offline SQL mode likely fails.** | A future schema change could break the migration chain unnoticed; `alembic upgrade head --sql` cannot replay the data pre-check. | No test invokes Alembic; revision executes a `SELECT`. | **P1** |
| **D-13** | **`recover_interrupted_batches` swallows all exceptions.** | A real recovery bug could be hidden as “database not ready”. | `modules/batch/executor.py` broad `except Exception`. | **P2** |
| **D-14** | **`_get_or_create_dossier` persists a dossier even when the later synthesis fails.** | Empty dossiers accumulate after provider/validation failures. | `modules/synthesis/service.py` commits dossier+run before provider call. | **P3** |
| **D-15** | **Selector cap of 100 proteins in several pages.** | Proteins beyond the first 100 cannot be selected in evidence/structures/comparisons/review/synthesis selectors. | `listProteins(100, 0)` in multiple pages. | **P3** |
| **D-16** | **No “all statuses” review filter.** Default is `pending`; the endpoint’s optional type is defaulted to pending. | Reviewers cannot browse all findings in one view from the UI. | `endpoints/reviews.py`; `app/review/page.tsx`. | **P3** |
| **D-17** | **`GET /api/v1/synthesis` without a scope returns all synthesis runs.** | Potential performance/privacy issue on shared deployments. | `endpoints/synthesis.py` (`list_by_type` with no filters). | **P3** |
| **D-18** | **Dossier `updated_at` is not touched by findings/evidence.** | “Recently updated dossiers” may not reflect new synthesis/review activity. | `Dossier.updated_at` `onupdate` only on dossier row changes. | **P3** |
| **D-19** | **`ThreadBatchExecutor` starts unbounded daemon threads.** | Resource exhaustion under many batch submissions. | `modules/batch/executor.py`. | **P3** |
| **D-20** | **Next.js / eslint-config version mismatch.** `next ^16.5.1` with `eslint-config-next ^15.1.6`. | Potential lint rule incompatibility. | `apps/web/package.json`. | **P3** |
| **D-21** | **Frontend/backend have no end-to-end/integration test.** Frontend tests mock the client; backend tests use doubles and SQLite. | A contract drift (e.g., D-10) or wiring bug could pass both suites. | Test layout. | **P1** |
| **D-22** | **Unused AI agents / empty guardrail/prompt/tool packages.** | Maintenance surface; could imply capabilities that do not exist. | `app/ai/agents/*`, empty packages. | **P3** |

### 7.2 Intentional scope limitations (documented, not bugs)

| Limitation | Status | Notes |
| :--- | :--- | :--- |
| Time-series analytics | **DEFERRED** | Documented in `docs/API_SPECIFICATION.md`, `schemas/analytics.py`, and the `/analytics` page. No trend data is fabricated. |
| Authentication / RBAC | **DEFERRED** | `core/security.py` placeholder; reviewer is free text; `"anonymous researcher"` fallback. |
| In-process batch executor | **DEFERRED** | `ThreadBatchExecutor`; no Celery/Redis/worker. Recovery marks interrupted jobs failed, never falsely completed. |
| Mock AI provider default | **INTENTIONAL** | `AI_PROVIDER=mock` default; output is clearly labelled as mock; no scientific conclusion. |
| External search only when local is empty | **INTENTIONAL** | Documented in `ProteinSearchService`; local-first behaviour. |
| Evidence list supports `protein` only | **INTENTIONAL** | Other entity types raise `422 UNSUPPORTED_ENTITY_TYPE`; no relationship is invented. |
| Structures read-only (no ingestion) | **SCOPE** | Only coordinate retrieval for persisted structures. |
| Constructs read-only (no extraction) | **SCOPE** | Model + DTO + placeholder service only. |
| Residue mapping absent | **SCOPE** | Protocol + DTOs + model only. |
| Literature retrieval absent | **SCOPE** | Protocol + stub clients + placeholder service only. |
| No PDF/full-text retrieval | **SCOPE** | Not modelled. |
| Raw sequence comparison UI absent | **SCOPE** | API supports raw sequences; UI supports persisted proteins only. |
| Demo home workstation | **INTENTIONAL (labelled)** | But it causes D-8/D-11 and a dual-dashboard UX. |
| OpenAPI→TS manual generation | **TECH DEBT** | No code generation step; contract test exists only on the backend side. |

### 7.3 Documented assumptions that should be re-checked

- **SQLite is for tests only.** PostgreSQL is the production target; SQLite-specific behaviour must not be treated as certification.
- **`NormalizedProteinRecord.sequence_checksum` is now persisted** by `ProteinRepository.upsert`. Two docs are stale here: `docs/SCIENTIFIC_PHASE_1_HANDOFF.md` §10 (“not yet persisted”) and `docs/SCIENTIFIC_DATA_CONTRACTS.md` §Reference sequence checksums (“remain null until P2 wires…”). Verified against current code: ingestion sets `proteins.sequence_checksum` and tests assert it.
- **Finding support status vs review status.** Generated findings always start `review_status=pending`; `support_status` may be provider-declared (`supported`/`contradicted`/`insufficient`) or default `unassessed`. The phrase “always pending/unassessed” in some docs is imprecise for support status.
- **Annotation history.** `docs/DATABASE_SCHEMA.md` / `models/review_record.py` comments suggest `previous_status` is `null` for annotations; the implementation stores the current status for annotations (`add_annotation`). The frontend treats annotations separately, so this is a documentation mismatch, not a functional bug.
- **AI agents are not used.** `ResearchAgent` and `LiteratureExtractionAgent` are thin wrappers, not part of the synthesis service.

### 7.4 Documentation discrepancies found during the audit

| Document | Claim | Actual code | Impact |
| :--- | :--- | :--- | :--- |
| `docs/SCIENTIFIC_PHASE_1_HANDOFF.md` §10 | `NormalizedProteinRecord.sequence_checksum` “not yet persisted; P2 must wire” | Persisted by `ProteinRepository.upsert`; tests assert it | Stale; future agent may duplicate work |
| `docs/SCIENTIFIC_DATA_CONTRACTS.md` §Reference sequence checksums | Persistence columns “remain null until P2 wires the normalizer” | Persisted in ingestion | Stale |
| `docs/DATABASE_SCHEMA.md` | Generated findings “always start pending / unassessed” | `review_status` pending; `support_status` may be provider-declared | Imprecise |
| `docs/DATABASE_SCHEMA.md` / `models/review_record.py` | `previous_status` null for annotations | Annotation stores current status | Documentation mismatch |
| `docs/ARCHITECTURE.md` | Diagram shows AlphaFold DB, PDBe-SIFTS, Europe PMC/PubMed as integrations | Stubs only | Aspirational; do not assume implemented |
| `apps/web/src/app/dossiers/page.tsx` | “creation and synthesis are not enabled” | Synthesis exists and creates dossiers | Stale UX copy |
| `apps/web/src/components/dashboard/DashboardLayout.tsx` | Demo “Scientific Workstation” with hard-coded metrics | `/dashboard` has real data; `/` is demo | Dual-dashboard confusion |
| `apps/web/src/components/layout/ChatbotShortcut.tsx` | “MOCK MODE” | `/chat` uses real synthesis API (mock provider by default) | Misleading label |

---

## 8. Prioritized remaining-work roadmap

> **Dependency note:** the tiers below are priority classes, but the items are listed in dependency order. Scientific data production (P2 tier) is a prerequisite for evidence-backed synthesis and review (P1 tier), so do not build those downstream UIs before the scientific pipeline exists. “Owner” uses the ownership mapping from §0.
>
> **Item template for every row:** the **Item** column states the change and its description; **Why it matters** states the rationale; **Depends on** lists prerequisites; **Owner** is the responsible team/layer; **Relevant modules** names the files/areas; **Acceptance criteria** defines “done”.

### P0 — Blocking correctness / reliability / release gates

| ID | Item | Why it matters | Depends on | Owner | Relevant modules | Acceptance criteria |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **P0-1** | Make startup batch recovery test-isolated (inject session/engine; disable or use the test engine in tests) | Tests currently invoke recovery against the configured real DB (D-1), risking data mutation and hiding bugs | — | P2 + P1 (test harness) | `app/main.py`, `modules/batch/executor.py`, `tests/conftest.py` | Recovery accepts an injected session/engine; test client never touches the configured DB; a regression test asserts no external session use. |
| **P0-2** | Verify the full migration chain on PostgreSQL 16 (and add an automated migration test) | SQLite cannot certify partial indexes, `FOR UPDATE`, savepoints, tz-aware timestamps, or transactional DDL (F4/F8, D-12) | — | P2 | `.github/workflows/ci.yml`, `alembic/versions/*` | CI runs `alembic upgrade head` and `downgrade -1` against PostgreSQL 16; indexes/constraint asserted; duplicate pre-check tested; no destructive behaviour. |
| **P0-3** | Add synthesis-run crash recovery/watchdog | A crashed provider call leaves `ProcessingRun` `running` forever (D-2) | P0-2 for DB parity | P2 | `modules/synthesis/service.py`, `main.py`, `processing_run_repository.py` | On startup (or periodic sweep), stale `running` synthesis runs are marked failed with an honest error; no committed success is rewritten; test. |
| **P0-4** | Add batch runner watchdog / finalize-on-thread-failure | A dead runner thread leaves a job `running` until restart (D-3) | — | P2 | `modules/batch/executor.py`, `runner.py` | Thread failure finalizes the job `failed` (never completed); periodic or startup recovery; test. |

### P1 — Core product completeness (end-to-end researcher workflow)

| ID | Item | Why it matters | Depends on | Owner | Relevant modules | Acceptance criteria |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **P1-1** | **Literature retrieval + evidence production** (Europe PMC/PubMed → publications → claim-level evidence with verbatim excerpts) | Without evidence, synthesis/review are structurally empty for real proteins; this is the biggest workflow gap | P0-2, P3 contracts | P3 + P2 | `integrations/europe_pmc`, `integrations/pubmed`, new pipeline, `modules/evidence`, `evidence_repository` | Retrieved publications persisted with provenance; evidence rows carry `publication_id`, `source_excerpt`, `confidence`, `verification_status`; offline tests; no fabricated claims. |
| **P1-2** | **Structure metadata ingestion + prioritisation** (RCSB/AlphaFold → persisted structures, experimental over predicted) | `/structures` is populated only by fixtures today; the viewer has nothing real to show for ingested proteins | P1-1? (no), P3 RCSB | P3 + P2 | `integrations/rcsb`, `integrations/alphafold`, new pipeline, `structures` repo | Structures persisted with `structure_type`, method, resolution, source, chain, coverage, provenance; prioritisation rule; offline tests. |
| **P1-3** | **Dossier creation + evidence-set management** (`POST /dossiers`, `POST /dossiers/{id}/evidence`) + UI | Dossiers are currently implicit and unmanageable (BL-07 PARTIAL) | P1-1 (evidence exists) | P2 + P1 | `modules/dossiers`, `endpoints/dossiers.py`, `dossier_repository`, `/dossiers` UI | Create/list/detail; add/remove evidence links (append-only link semantics); 409/422 on duplicates; UI create/manage; tests. |
| **P1-4** | **Construct extraction + construct API/UI** | Core scientific capability promised by the platform; currently model + DTO only | P1-1 | P3 + P2 + P1 | `pipelines/extraction`, `modules/constructs`, `construct` API, `/protein/[id]` tab | Extracted construct requires a coordinate frame when positions exist; persisted with excerpt/provenance; read/create UI; tests. |
| **P1-5** | **Residue mapping engine + API/UI** | Required to connect sequence positions to PDB/construct frames; currently only a protocol | P1-2, P1-4 | P3 + P2 + P1 | `pipelines/mapping`, `modules/mappings`, new endpoint, UI | Deterministic mapping via SIFTS/alignment; explicit source/target frames; `mapping_status`; empty when unmappable; never guess; tests. |
| **P1-6** | **Live Agnes provider transport** | The default is mock; the intended production AI path is unimplemented | Provider contract (done) | P3 | `ai/providers/agnes_provider.py` | Real HTTP/SDK call gated by env; timeout/error mapping; no secret leakage; citation validation still enforced; tests with `httpx.MockTransport`. |
| **P1-7** | **Processing-run + source-snapshot read APIs and UI** | Provenance exists in DB but is not inspectable; supports audit/reproducibility | — | P2 + P1 | new endpoints, `processing_run_repository`, `source_snapshot_repository`, UI | Read-only list/detail; scoping; provenance shown; tests. |
| **P1-8** | **Resolve demo/real UX split** (replace or gate `/`, retire mock chat/sidebar/topnav, fix `/protein/<demo-id>` links) | Users can land on a demo dashboard and then hit 404s; dual dashboards confuse the product (D-8, D-11) | — | P1 | `app/page.tsx`, `components/dashboard/*`, `components/chat/*`, `components/layout/*`, `data/mock-proteins.ts` | `/` either redirects to `/dashboard` or is explicitly demo-gated with working links; dead components removed or clearly isolated; tests. |
| **P1-9** | **OpenAPI→TypeScript generation + CI contract check** | `types/api.ts` is hand-maintained and has already drifted (D-10); manual sync is error-prone | — | P2 + P1 | `packages/contracts`, `apps/web/src/types/api.ts`, CI | Generate types from `openapi.json`; CI fails on drift; `Construct` fields included; frontend compiles. |

### P2 — Scientific intelligence improvements

| ID | Item | Why it matters | Depends on | Owner | Relevant modules | Acceptance criteria |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **P2-1** | Literature retrieval (Europe PMC/PubMed) | Foundational for evidence, constructs, and provenance | P1-1 (shared pipeline) | P3 | `integrations/europe_pmc`, `integrations/pubmed` | Query/fetch with error mapping; excerpts with locators; publication status preserved; offline tests. |
| **P2-2** | Construct extraction from literature | Enables reported truncations/mutations/hosts/outcomes | P2-1 | P3 | `pipelines/extraction`, `modules/constructs` | Extract `ExtractedConstruct` with excerpt + frame; persistence; human review path; no fabrication. |
| **P2-3** | Residue mapping (SIFTS/deterministic alignment) | Connects sequence, construct, and PDB frames safely | P1-2, P2-2 | P3 | `integrations/sifts`, `pipelines/mapping`, `modules/mappings` | Explicit frames; `mapping_status`; confidence separate; unmappable → empty; tests. |
| **P2-4** | AlphaFold predicted structures + prioritisation | Completes experimental-vs-predicted story | P1-2 | P3 | `integrations/alphafold`, structure pipeline | Predicted structures labelled; experimental prioritized; provenance; tests. |
| **P2-5** | Stronger evidence extraction/verification | Current `Evidence` has no producer; confidence vs verification must stay separate | P2-1 | P3 + P2 | new extraction pipeline, evidence API | Verbatim excerpts; `verification_status` starts `unverified`; reviewer can verify/reject/dispute; append-only review; tests. |
| **P2-6** | Scientific validation hardening | Ensure frames/checksums/ambiguity rules are enforced everywhere | — | P3 | `schemas/scientific_contracts.py`, DTO validators | Contract tests for every position-bearing DTO; no position without a frame; checksum reference checks. |

### P3 — Production readiness

| ID | Item | Why it matters | Depends on | Owner | Relevant modules | Acceptance criteria |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **P3-1** | Authentication / RBAC + real reviewer identity | Append-only review is only meaningful with attributed actors; `/login` is a placeholder | — | P2 + P1 | `core/security.py`, auth endpoints/middleware, review schemas | Authenticated reviewer identity recorded; anonymous fallback removed or explicitly dev-only; tests. |
| **P3-2** | Durable worker/queue for batch and long-running runs | In-process daemon threads are not durable; restarts lose work | P0-3/P0-4 | P2 | batch executor, worker infrastructure | External queue/worker (e.g., Celery/Redis or DB-backed); retries/idempotency; graceful shutdown; integration test. |
| **P3-3** | PostgreSQL CI + monitoring/alerting | Release gate; SQLite is not production-equivalent | P0-2 | P2 | CI, infra | PostgreSQL service in CI; migration + suite; health/readiness metrics; alerting. |
| **P3-4** | Security hardening | No rate limiting/auth; CORS is configurable; secrets only via env | P3-1 | P2 + P1 | API middleware, config | Rate limiting, request size limits, authz checks, secret handling review, dependency scanning. |
| **P3-5** | Deployment/observability | Structured logs exist; no metrics/tracing/backups | P3-3 | P2 | infra, logging | Metrics/tracing, backups, runbooks, container hardening. |

### P4 — Enhancements

| ID | Item | Why it matters | Depends on | Owner | Relevant modules | Acceptance criteria |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **P4-1** | Richer analytics (portable time-series, trends) | Only if a cross-DB strategy exists | — | P2 + P1 | analytics service/UI | Documented dialect strategy; no fabricated trends; tests on both DBs. |
| **P4-2** | UX polish: global protein selector/search, larger pages, saved searches, bulk actions | Current selectors cap at 100 and some flows are manual | P1-9 | P1 | frontend | Consistent selector/search; pagination; tests. |
| **P4-3** | Notifications / job progress streaming | Polling every 3 s is gentle but limited | P3-2 | P2 + P1 | batch/SSE/WebSocket | Server-sent progress; no false completion. |
| **P4-4** | Export/report generation | Research handoff | P1-1..P1-5 | P1 + P2 | frontend/API | Provenance-preserving export; tests. |

---

## 9. Instructions for Future AI Agents

1. **Read this file first**, then the relevant architecture/contract docs:
   - `docs/ARCHITECTURE.md`
   - `docs/API_SPECIFICATION.md`
   - `docs/DATABASE_SCHEMA.md`
   - `docs/SCIENTIFIC_DATA_CONTRACTS.md`
   - `docs/FINAL_CORE_FEATURES.md`
   - `docs/DATA_PROVENANCE.md`
   - `docs/DEVELOPMENT_WORKFLOW.md`
   - `packages/contracts/CONVENTIONS.md`
   - `apps/web/AGENTS.md` (Next.js 16-specific rules)
2. **Inspect current code before assuming a feature is missing.** This document is a map, not a substitute for reading the implementation. In particular, verify whether a capability is implemented, stubbed, or only a Protocol/DTO.
3. **Respect ownership boundaries.**
   - **P2** owns models, migrations, Pydantic schemas/contracts, repositories, endpoint orchestration.
   - **P3** owns scientific integrations, scientific pipelines, deterministic scientific analysis, AI provider adapters.
   - **Frontend** owns React/Next.js UI, `api-client.ts`, frontend types, UX.
   - Shared files (`api/deps.py`, `core/config.py`, `.env.example`, `docker-compose.yml`, `Makefile`, `openapi.json`, `types/api.ts`) require explicit cross-team coordination.
4. **Coordinate contract changes explicitly.** If you change a Pydantic schema used by a route, regenerate `packages/contracts/openapi/openapi.json` (`make export-openapi`) and update `apps/web/src/types/api.ts`. Add/adjust the contract test.
5. **Preserve evidence provenance and scientific integrity.**
   - Never fabricate scientific data, structures, coordinates, citations, or evidence.
   - Never present demo/mock data as real; keep “mock/demo” labels.
   - Never let AI findings become approved automatically; they must start `pending`.
   - Keep review history append-only; never overwrite `Finding.statement` (use `revised_statement`).
   - Keep `confidence` separate from `verification_status` / `support_status` / `review_status`.
   - A residue position must always carry an explicit coordinate frame; never guess or convert frames.
6. **Do not duplicate scientific algorithms.** The API orchestration and frontend must not re-implement alignment, normalization, checksums, or coordinate math. Delegate to the P3 modules (`app/utils/sequence.py`, `app/utils/sequence_comparison.py`, etc.).
7. **Do not duplicate entity representations.** Backend schemas/OpenAPI are the source of truth; the frontend mirrors them.
8. **Follow testing/documentation conventions.**
   - Backend: Pytest, offline/mocked external calls, SQLite in-memory via `tests/conftest.py`.
   - Frontend: Vitest + Testing Library, mock `apiClient`.
   - Add tests for every behavioural change, including error paths.
   - Update docs when contracts/status change.
9. **PostgreSQL:** do not infer correctness from SQLite. Run PostgreSQL 16 verification for migrations, partial indexes, `FOR UPDATE`, savepoints, timezone handling, and JSON behaviour before claiming production readiness.
10. **Do not run migrations against an existing project database** without a backup/confirmation. Do not install dependencies in an audit-only task.
11. **Do not perform Git stage, commit, push, merge, or rebase operations.** (This constraint applied to the audit that produced this document and should be preserved unless the user explicitly asks otherwise.)
12. **Prefer additive, reversible changes.** Existing columns are not removed/renamed; new columns are nullable or have server defaults; migrations are additive and reversible.

### 9.1 Pre-flight checklist (before changing code)

- [ ] I read `status.md`, the relevant `docs/`, and `apps/web/AGENTS.md` if touching the frontend.
- [ ] I confirmed the current implementation status by reading code/tests, not just docs.
- [ ] I identified the owning team/layer and any cross-team contract dependency.
- [ ] I checked whether the change needs an Alembic migration (additive/reversible) or an OpenAPI regeneration.
- [ ] I checked whether the change affects evidence provenance, coordinate frames, AI approval state, or append-only review history.
- [ ] I have a plan to test error paths, empty states, and (where relevant) concurrency.

### 9.2 Definition-of-done checklist (before claiming a feature complete)

- [ ] Backend endpoint/service/repository implemented with structured errors and pagination where applicable.
- [ ] Frontend page/component consumes the real endpoint (not demo data) with loading, empty, error, and retry states.
- [ ] `packages/contracts/openapi/openapi.json` regenerated and `apps/web/src/types/api.ts` updated.
- [ ] Backend tests added (offline/mocked) and passing locally.
- [ ] Frontend tests added (mock `apiClient`) and passing locally.
- [ ] `make lint` (Ruff + ESLint + TypeScript) passes.
- [ ] Migration upgrade/downgrade verified on SQLite **and** PostgreSQL (or explicitly marked UNVERIFIED).
- [ ] Documentation updated (`docs/`, `status.md`) and demo/live data clearly labelled.
- [ ] No fabricated scientific data; AI findings start `pending`; review history remains append-only.

---

## Appendix A — Repository map (high-signal paths)

```text
protsynth/
├── apps/web/
│   ├── src/app/                     # routes: /, dashboard, proteins, explore, protein/[id],
│   │                                # dossiers, evidence, structures, comparisons, review,
│   │                                # batch, analytics, settings, chat, copilot, about, login
│   ├── src/components/              # ui, layout, dashboard, protein, synthesis, chat
│   ├── src/features/structure-viewer# isolated Mol* boundary + synthetic demo fallback
│   ├── src/services/api-client.ts   # typed REST client
│   ├── src/types/api.ts             # hand-maintained contract mirror
│   ├── src/data/mock-proteins.ts    # labelled demo data
│   └── src/__tests__/               # 18 Vitest modules (mock API)
├── services/api/
│   ├── app/api/v1/endpoints/        # thin routers
│   ├── app/modules/                 # orchestration (batch, comparisons, dashboard, evidence,
│   │                                # proteins, review, structures, synthesis, analytics;
│   │                                # constructs/literature/mappings are placeholders)
│   ├── app/repositories/            # SQLAlchemy data access
│   ├── app/models/                  # ORM models
│   ├── app/schemas/                 # Pydantic contracts
│   ├── app/integrations/            # uniprot + rcsb real; alphafold/europe_pmc/pubmed/sifts stubs
│   ├── app/pipelines/               # ingestion/normalization real; extraction/mapping/verification empty
│   ├── app/ai/providers/            # mock + Agnes skeleton
│   ├── app/utils/                   # sequence + sequence_comparison + export_openapi
│   ├── app/core/                    # config, exceptions, logging, security placeholder
│   ├── alembic/versions/            # 0001 → 0004
│   └── tests/                       # 29 test modules + fixtures
├── packages/contracts/openapi/      # OpenAPI 3.1 contract
├── docs/                            # architecture, API, DB, provenance, scientific contracts
├── infrastructure/                  # Dockerfiles, Postgres init, scripts placeholder
└── data/                            # fixtures / sample sequences
```

## Appendix B — Standard commands

| Task | Command |
| :--- | :--- |
| Install backend | `cd services/api && python -m venv .venv && pip install -e ".[dev]"` |
| Install frontend | `cd apps/web && npm install` |
| Run backend | `make dev-api` (port 8001) |
| Run frontend | `make dev-web` (port 3000) |
| Full stack | `make dev` |
| Backend tests | `make test-api` / `cd services/api && python -m pytest` |
| Frontend tests | `make test-web` / `cd apps/web && npm run test` |
| Lint + typecheck | `make lint` |
| Migrations | `make migrate` |
| Reset migrations | `make db-reset` |
| Export OpenAPI | `make export-openapi` |

## Appendix C — Corrective-pass evidence index

| Fix | Primary code | Primary tests |
| :--- | :--- | :--- |
| F1 batch recovery | `modules/batch/executor.py::recover_interrupted_batches`; `main.py::_lifespan` | `tests/test_batch_api.py` FIX 1 |
| F2 conditional concurrency | `repositories/batch_repository.py` (`try_claim_job`, `try_requeue_for_retry`, `claim_item`); `runner.py` | `tests/test_batch_api.py` FIX 2 |
| F3 synthesis finalization | `modules/synthesis/service.py` (`synthesize`, `_fail`) | `tests/test_synthesis_api.py` FIX 3 |
| F4 migration safety | `alembic/versions/20261212_0004_wave4_constraints_indexes.py` duplicate pre-check | none (no migration test) |
| F5 provider leak | `modules/synthesis/service.py` config-error mapping | `tests/test_synthesis_api.py` FIX 5 |
| F6 partial dossier uniqueness | `models/dossier.py`; `synthesis/service.py::_get_or_create_dossier`; migration 0004 | `tests/test_synthesis_api.py` FIX 6; `test_model_indexes.py` |
| F7 finalization refresh | `modules/batch/runner.py::_finalize`; `batch_repository.get_by_id_for_update` | `tests/test_batch_api.py` FIX 7 |
| F8 new indexes | migration 0004; `models/batch.py`/`comparison.py` `created_at index=True` | `tests/test_model_indexes.py` |

## Appendix D — Unverified / unknown register

| Item | Status | Reason |
| :--- | :--- | :--- |
| PostgreSQL migration chain `0001→0004` | **UNVERIFIED** | No PostgreSQL instance. |
| PostgreSQL partial unique index behaviour | **UNVERIFIED** | No PostgreSQL instance. |
| PostgreSQL `FOR UPDATE` / savepoint / tz semantics | **UNVERIFIED** | No PostgreSQL instance. |
| Fresh backend test pass | **UNVERIFIED** | Not executed; cache suggests a prior clean run. |
| Fresh frontend test/lint/typecheck/build pass | **UNVERIFIED** | Not executed; artifacts exist. |
| Live UniProt/RCSB behaviour | **UNVERIFIED** | Only offline mocks/tests. |
| Live Agnes behaviour | **NOT IMPLEMENTED** | Transport stub. |
| Migration downgrade on SQLite/PostgreSQL | **UNVERIFIED** | Not executed. |
| CI run result | **UNKNOWN** | No CI log/artifact in repo. |
| Literature/construct/residue/AlphaFold/SIFTS/PubMed/Europe PMC | **NOT IMPLEMENTED** | Stubs/placeholders only. |
| Authentication / RBAC | **NOT IMPLEMENTED** | Placeholder. |
| Durable worker/queue | **NOT IMPLEMENTED** | In-process executor. |
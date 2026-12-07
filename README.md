# ProtSynth

**Evidence-Driven Protein Construct and Structural Intelligence Platform**

ProtSynth enables researchers to investigate arbitrary protein targets by connecting protein sequences, experimentally reported constructs, mutations/truncations, expression hosts, experimental and predicted 3D structures, residue-level mappings, and claim-level scientific literature with strict provenance.

## Architecture Overview

ProtSynth is organized as a modular monorepo with a strict separation between:
- **Deterministic Scientific Retrieval & Sequence Processing** (UniProt, RCSB PDB, AlphaFold DB, PDBe-SIFTS, Europe PMC, PubMed, BioPython).
- **Evidence-Grounded AI Synthesis** (Agnes 3.0 Flash via a pluggable provider abstraction with a deterministic mock provider for local development and tests).
- **Interactive Research Frontend** (Next.js App Router, TypeScript strict mode, Tailwind CSS, and an isolated Mol* 3D viewport boundary).

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full system diagram and boundaries.

## Technology Stack

- **Frontend:** Next.js (App Router), React, TypeScript (strict), Tailwind CSS, Mol*, Vitest
- **Backend:** Python 3.11+, FastAPI, Uvicorn, Pydantic v2, BioPython, Pytest, Ruff
- **Database:** PostgreSQL 16 (with SQLite support for lightweight local tests), SQLAlchemy 2.x, Alembic
- **AI:** Agnes 3.0 Flash provider abstraction (`mock` default for local dev/tests)
- **Infrastructure:** Docker, Docker Compose, GitHub Actions CI

## Repository Structure

```text
protsynth/
├── apps/web/               # Next.js frontend application shell
├── services/api/           # FastAPI backend, ORM models, Alembic migrations, AI & integrations
├── packages/contracts/     # Shared OpenAPI specification & API conventions
├── infrastructure/         # Dockerfiles, Postgres init scripts, operational scripts
├── data/                   # Fixtures and sample sequences
├── docs/                   # Architecture, API, schema, provenance, and workflow docs
├── .github/workflows/      # CI pipeline
├── docker-compose.yml      # Local full-stack orchestration
└── Makefile                # Standardized developer commands
```

## Installation & Environment Configuration

1. Copy the root environment template:
   ```bash
   cp .env.example .env
   ```
2. **Backend setup:**
   ```bash
   cd services/api
   python -m venv .venv
   # Activate .venv, then:
   pip install -e ".[dev]"
   ```
3. **Frontend setup:**
   ```bash
   cd apps/web
   npm install
   ```

Never commit `.env` files or real credentials.

## Running Locally

- **Full stack via Docker Compose:** `make dev`
- **Backend API only:** `make dev-api` (serves at `http://localhost:8000`, Swagger UI at `/docs`)
- **Frontend Web only:** `make dev-web` (serves at `http://localhost:3000`)
- **Database migrations:** `make migrate`
- **Export OpenAPI contract:** `make export-openapi`

## Running Tests & Quality Checks

- **All tests:** `make test`
- **Backend tests:** `make test-api`
- **Frontend tests:** `make test-web`
- **Lint & Typecheck:** `make lint`
- **Format:** `make format`

## Developer Contribution Workflow

See [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md) and [docs/DEVELOPMENT_WORKFLOW.md](docs/DEVELOPMENT_WORKFLOW.md) for parallel 3-developer workflow guidelines.

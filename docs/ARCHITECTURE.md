# ProtSynth Architecture

## System Overview

ProtSynth separates deterministic scientific retrieval and sequence processing from LLM-based evidence synthesis.

```mermaid
flowchart TD
    User["Researcher / Structural Biologist"] --> Web["Next.js Web App (apps/web)"]
    Web --> Molstar["Mol* 3D Viewer Boundary (features/structure-viewer)"]
    Web -->|"Typed REST / OpenAPI Contract"| API["FastAPI Backend (services/api)"]

    subgraph Backend ["FastAPI Modular Monolith"]
        Router["Versioned API Router (/api/v1)"]
        Modules["Domain Modules (proteins, constructs, structures, evidence, review)"]
        Bio["BioPython Deterministic Sequence Utils"]
        Integrations["Isolated Scientific Integrations"]
        AI["AI Provider Abstraction (Agnes 3.0 Flash / Mock)"]
        Review["Human Review (append-only audit)"]
        Batch["Batch Orchestration (in-process executor)"]
        Repos["SQLAlchemy 2.x Repositories"]
    end

    API --> Router --> Modules
    Modules --> Bio
    Modules --> Repos --> DB[("PostgreSQL / SQLite (Tests)")]
    Modules --> Integrations
    Modules --> AI

    Integrations --> UniProt["UniProt"]
    Integrations --> RCSB["RCSB PDB"]
    Integrations --> AFDB["AlphaFold DB"]
    Integrations --> SIFTS["PDBe-SIFTS"]
    Integrations --> EPMC["Europe PMC / PubMed"]
```

## Non-Negotiable Architectural Boundaries

1. **Deterministic Retrieval vs. AI Reasoning:** External database lookups and BioPython sequence alignments are deterministic and never delegated to an LLM.
2. **Experimental vs. Predicted Structures:** Experimental structures (RCSB PDB) are prioritized over predicted structures (AlphaFold DB) and are always explicitly labeled via `structure_type`.
3. **Provenance & Verification:** Every scientific claim stores `publication_id`, `source_excerpt`, `provenance`, numeric `confidence`, and separate `verification_status`.
4. **Isolated Mol* Boundary:** All Mol* imports and WebGL canvas logic live strictly inside `apps/web/src/features/structure-viewer/`.
5. **Single Contract Source of Truth:** Backend Pydantic schemas generate `packages/contracts/openapi/openapi.json`, which frontend types mirror.

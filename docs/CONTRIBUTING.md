# Contributing to ProtSynth

## Parallel 3-Developer Ownership Model
- **Developer A (Backend & Scientific Integrations):** `services/api/app/integrations/`, `pipelines/`, `modules/`, `models/`
- **Developer B (Frontend & Mol* Laboratory):** `apps/web/src/app/`, `components/`, `features/`
- **Developer C (AI Copilot, Evidence & Review):** `services/api/app/ai/`, `modules/evidence/`, `modules/review/`, and shared contracts in `packages/contracts/`

## Pull Request Checklist
1. Regenerate OpenAPI contract (`make export-openapi`) if backend schemas changed.
2. Run `make lint` and `make test`.
3. Never commit `.env` files, API keys, or fabricated scientific data.

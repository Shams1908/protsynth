# ProtSynth API Contract Conventions

## 1. Versioning
- All domain endpoints are versioned under `/api/v1`.
- Operational probes (`/health`, `/ready`) live at the root path and are unversioned.
- Breaking changes require a new major version prefix (`/api/v2`).

## 2. Identifiers
- Internal primary keys are UUIDv4 strings (`id: string`, format `uuid`).
- External scientific identifiers are stored in dedicated fields (e.g., `accession` for UniProt, `pdb_id` for RCSB PDB, `doi` / `external_id` for publications) and are never overloaded onto internal primary keys.

## 3. Standard Error Response Format
All 4xx/5xx responses follow a deterministic envelope:

```json
{
  "error": {
    "code": "NOT_IMPLEMENTED",
    "message": "Human-readable description of the error.",
    "details": {},
    "request_id": "optional-correlation-id"
  }
}
```

## 4. Pagination Conventions
Collection endpoints accept `limit` (default `20`, max `100`) and `offset` (default `0`) and return:

```json
{
  "items": [],
  "total": 0,
  "limit": 20,
  "offset": 0
}
```

## 5. Scientific Provenance & Uncertainty
- Missing biological values are represented explicitly as `null` or `"unknown"` / `"unavailable"`, never fabricated.
- `confidence` (numeric `0.0`–`1.0` or `null`) and `verification_status` (`unverified`, `verified`, `rejected`, `disputed`) are always separate fields.
- `structure_type` explicitly distinguishes `experimental` vs `predicted`.

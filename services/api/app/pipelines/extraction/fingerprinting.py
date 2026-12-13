"""Deterministic SHA-256 claim fingerprinting for LIT-3B deduplication."""

import hashlib
import json
from typing import Any

from app.pipelines.extraction.normalization import canonicalize_claim_payload


def compute_claim_fingerprint(
    *,
    entity_type: str,
    entity_id: str,
    claim_category: str,
    assertion_mode: str,
    structured_payload: dict[str, Any],
) -> str:
    """Compute a stable SHA-256 hex digest over canonicalized claim semantics."""
    canonical = {
        "entity_type": entity_type.strip().lower(),
        "entity_id": entity_id.strip(),
        "claim_category": claim_category.strip().lower(),
        "assertion_mode": assertion_mode.strip().lower(),
        "payload": canonicalize_claim_payload(claim_category, structured_payload),
    }
    encoded = json.dumps(canonical, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()

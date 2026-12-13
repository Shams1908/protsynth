"""Category-specific canonicalization for deterministic claim deduplication (LIT-3B).

Preserves scientifically meaningful distinctions (temperatures, coordinate systems,
mutations, strains) while collapsing purely syntactic aliases (e.g. 'E. coli' ->
'Escherichia coli', '6xHis' -> 'His6'). Original text is always preserved separately.
"""

from typing import Any

_HOST_ALIASES: dict[str, str] = {
    "e. coli": "Escherichia coli",
    "e.coli": "Escherichia coli",
    "escherichia coli": "Escherichia coli",
    "hek293": "HEK293",
    "hek-293": "HEK293",
    "hek 293": "HEK293",
    "hek293t": "HEK293T",
    "hek293f": "HEK293F",
    "sf9": "Spodoptera frugiperda Sf9",
    "pichia pastoris": "Komagataella phaffii (Pichia pastoris)",
    "p. pastoris": "Komagataella phaffii (Pichia pastoris)",
    "cho": "CHO",
}

_TAG_ALIASES: dict[str, str] = {
    "6xhis": "His6",
    "his6": "His6",
    "his-6": "His6",
    "6-his": "His6",
    "hexahistidine": "His6",
    "his-tag": "His-tag",
    "gst": "GST",
    "mbp": "MBP",
    "flag": "FLAG",
    "strep-tag": "Strep-tag",
    "sumo": "SUMO",
}


def canonicalize_host_name(raw: str) -> str:
    key = " ".join(raw.strip().lower().split())
    return _HOST_ALIASES.get(key, raw.strip())


_UNIT_ALIASES: dict[str, str] = {
    "um": "uM",
    "µm": "uM",
    "μm": "uM",
    "mm": "mM",
    "c": "C",
    "°c": "C",
    "h": "h",
    "hr": "h",
    "hrs": "h",
    "hour": "h",
    "hours": "h",
    "min": "min",
    "minute": "min",
    "minutes": "min",
}


def canonicalize_unit(raw: str) -> str:
    key = raw.strip().lower()
    return _UNIT_ALIASES.get(key, raw.strip())
def canonicalize_tag(raw: str) -> str:
    key = " ".join(raw.strip().lower().split())
    return _TAG_ALIASES.get(key, raw.strip())


def canonicalize_claim_payload(category: str, payload: dict[str, Any]) -> dict[str, Any]:
    """Return a deterministic canonical view of payload for fingerprinting.

    Excludes ``original_text`` and ``validation_warnings`` so identical scientific claims
    with different verbatim phrasings share one fingerprint while retaining each source quote.
    """
    if category == "construct":
        return {
            "construct_name": (
                payload["construct_name"].strip().lower() if payload.get("construct_name") else None
            ),
            "start_residue": payload.get("start_residue"),
            "end_residue": payload.get("end_residue"),
            "coordinate_system": payload.get("coordinate_system"),
            "tags": sorted({canonicalize_tag(t) for t in payload.get("tags", []) if t}),
            "deletions": sorted({d.strip().lower() for d in payload.get("deletions", []) if d}),
        }

    if category == "mutation":
        return {
            "wild_type": str(payload["wild_type"]).strip().upper(),
            "position": int(payload["position"]),
            "mutant": str(payload["mutant"]).strip().upper(),
            "coordinate_system": payload["coordinate_system"],
        }

    if category == "expression_host":
        return {
            "host_name": canonicalize_host_name(str(payload["host_name"])),
            "host_strain": (
                " ".join(str(payload["host_strain"]).strip().split())
                if payload.get("host_strain")
                else None
            ),
            "expression_system": (
                str(payload["expression_system"]).strip().lower()
                if payload.get("expression_system")
                else None
            ),
        }

    if category == "experimental_condition":
        val = payload["value"]
        canonical_val: float | str = (
            float(val) if isinstance(val, (int, float)) else str(val).strip().lower()
        )
        return {
            "condition_type": str(payload["condition_type"]).strip().lower(),
            "value": canonical_val,
            "unit": canonicalize_unit(str(payload["unit"])),
            "associated_construct_or_variant": (
                str(payload["associated_construct_or_variant"]).strip().lower()
                if payload.get("associated_construct_or_variant")
                else None
            ),
        }

    return {k: v for k, v in payload.items() if k not in ("original_text", "validation_warnings")}

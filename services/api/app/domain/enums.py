"""Status vocabularies for the ProtSynth evidence engine.

Each vocabulary is intentionally kept separate. They must never be merged into a
single numeric confidence score, because they answer different questions:

- RunStatus:        what happened to a processing run?
- MappingStatus:    how complete is a residue/coordinate mapping?
- SupportStatus:    does the evidence support a finding?
- ReviewStatus:     what did a human decide about a finding?
- CoordinateSystem: which numbering frame does a residue position belong to?
- DossierStatus:    provisional lifecycle state for a research dossier.

The pre-existing ``verification_status`` vocabulary (unverified, verified,
rejected, disputed) lives in ``app.schemas.common.VerificationStatus`` and is left
unchanged.
"""

from enum import StrEnum


class RunStatus(StrEnum):
    """Lifecycle state of a processing run."""

    QUEUED = "queued"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"


class MappingStatus(StrEnum):
    """Completeness of a residue/coordinate mapping."""

    VERIFIED = "verified"
    PARTIAL = "partial"
    UNRESOLVED = "unresolved"


class SupportStatus(StrEnum):
    """Whether the evidence supports a finding.

    ``unassessed`` is the mandatory starting state for generated findings.
    """

    UNASSESSED = "unassessed"
    SUPPORTED = "supported"
    CONTRADICTED = "contradicted"
    INSUFFICIENT = "insufficient"


class ReviewStatus(StrEnum):
    """Human review decision about a finding.

    ``pending`` is the mandatory starting state for generated findings.
    """

    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"
    REVISED = "revised"


class CoordinateSystem(StrEnum):
    """Explicit numbering frame for a residue position.

    A residue position is never accepted by a schema without its coordinate
    system. ``uniprot_canonical`` is sequence-based; ``construct_relative`` is
    1-based within a construct; ``pdb_author`` and ``pdb_label`` are the two
    distinct numbering schemes reported by the PDB.
    """

    UNIPROT_CANONICAL = "uniprot_canonical"
    CONSTRUCT_RELATIVE = "construct_relative"
    PDB_AUTHOR = "pdb_author"
    PDB_LABEL = "pdb_label"


class DossierStatus(StrEnum):
    """Provisional lifecycle state of a research dossier.

    This vocabulary is intentionally minimal. It is not a scientific value and
    does not encode scientific certainty; expand only with team review.
    """

    OPEN = "open"
    CLOSED = "closed"


class ReviewRecordType(StrEnum):
    """Kind of append-only entry in a finding's review audit trail.

    A ``decision`` changes the finding's review status; an ``annotation`` adds a
    qualifier without changing the decision state. Both are retained forever.
    """

    DECISION = "decision"
    ANNOTATION = "annotation"


class BatchJobStatus(StrEnum):
    """Overall lifecycle state of a batch job.

    ``completed_with_errors`` records partial success (some items failed) rather
    than pretending the whole job succeeded.
    """

    QUEUED = "queued"
    RUNNING = "running"
    COMPLETED = "completed"
    COMPLETED_WITH_ERRORS = "completed_with_errors"
    FAILED = "failed"
    CANCELLED = "cancelled"


class BatchItemStatus(StrEnum):
    """Per-item lifecycle state within a batch job."""

    PENDING = "pending"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"
    SKIPPED = "skipped"
    CANCELLED = "cancelled"

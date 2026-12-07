"""Security and authentication placeholders.

Authentication/RBAC will be implemented in a subsequent milestone.
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class ActorContext:
    """Represents the caller identity for audit trails and human review records."""

    actor_id: str
    role: str = "researcher"


def get_anonymous_actor() -> ActorContext:
    """Return a default unauthenticated actor context during initial development."""
    return ActorContext(actor_id="anonymous", role="researcher")

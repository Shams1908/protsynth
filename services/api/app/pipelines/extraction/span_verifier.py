"""Strict verbatim quote-span verification against immutable paragraph text (LIT-3B)."""


class SpanVerificationError(ValueError):
    """Raised when an extracted source span does not match its paragraph verbatim."""


def verify_paragraph_span(
    *,
    paragraph_text: str,
    quote_text: str,
    quote_char_start: int,
    quote_char_end: int,
) -> None:
    """Verify offsets are valid and ``paragraph_text[start:end] == quote_text``."""
    if not quote_text or not quote_text.strip():
        raise SpanVerificationError("quote_text must be non-empty.")
    if quote_char_start < 0:
        raise SpanVerificationError("quote_char_start must be >= 0.")
    if quote_char_end <= quote_char_start:
        raise SpanVerificationError("quote_char_end must be > quote_char_start.")
    if quote_char_end > len(paragraph_text):
        raise SpanVerificationError(
            f"quote_char_end ({quote_char_end}) exceeds paragraph length ({len(paragraph_text)})."
        )
    actual = paragraph_text[quote_char_start:quote_char_end]
    if actual != quote_text:
        raise SpanVerificationError(
            f"Exact quote mismatch: expected '{quote_text}', found '{actual}'."
        )

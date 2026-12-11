"""Re-export handle validation and reserved words from `backend.modules.shared.handle`."""

from backend.modules.shared.handle import ACCOUNT_RESERVED_WORDS, validate_handle

__all__ = ["ACCOUNT_RESERVED_WORDS", "validate_handle"]

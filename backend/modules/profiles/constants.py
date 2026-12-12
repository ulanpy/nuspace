"""Profiles module constants."""

from enum import Enum as PyEnum


class ProfileSort(PyEnum):
    """The orders the People directory may use.

    `name` (A-Z) is the default; `newest` is most recent members first, by
    `users.created_at`.
    """

    name = "name"
    newest = "newest"

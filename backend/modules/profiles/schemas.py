from datetime import datetime
from typing import Literal
from urllib.parse import urlparse

from pydantic import BaseModel, Field, field_validator, model_validator

from backend.modules.pages.models.page import PageVisibility
from backend.modules.profiles.handle import validate_handle

MAX_BIO_LENGTH = 500
MAX_LINKS = 10
PROFILE_PUBLICATION_VERSION = "profile-v1"


class ProfileLink(BaseModel):
    """A validated external link on a structured Profile."""

    label: str = Field(..., min_length=1, max_length=60)
    url: str = Field(..., min_length=1, max_length=500)

    @field_validator("label", mode="before")
    @classmethod
    def _clean_label(cls, value: object) -> str:
        if not isinstance(value, str):
            raise ValueError("Label must be a string")
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Label cannot be empty")
        return cleaned

    @field_validator("url", mode="before")
    @classmethod
    def _clean_url(cls, value: object) -> str:
        if not isinstance(value, str):
            raise ValueError("URL must be a string")
        cleaned = value.strip()
        parsed = urlparse(cleaned)
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            raise ValueError("URL must start with http:// or https:// and include a host")
        return cleaned


class ProfilePageItem(BaseModel):
    """Summary of an owned Page rendered on a Profile."""

    id: int
    slug: str
    name: str
    description: str | None = None
    visibility: PageVisibility
    banner: str | None = None
    updated_at: datetime
    vote_score: int = 0
    my_vote: Literal[-1, 0, 1] = 0
    is_saved: bool = False


class ProfileSettingsResponse(BaseModel):
    """The viewer's own structured Profile: address, visibility, bio, links, and media."""

    handle: str
    visibility: PageVisibility
    publication_version: str
    publication_decision_pending: bool
    bio: str | None = None
    links: list[ProfileLink] = Field(default_factory=list)
    picture: str | None = Field(description="The custom picture's URL; null until one is uploaded")
    banner: str | None = Field(description="The banner's URL; null until one is uploaded")


class ProfileSettingsUpdate(BaseModel):
    """Partial update for the viewer's own Profile. `handle` and `links` cannot be null."""

    handle: str | None = Field(
        default=None,
        description="The address at my.nuspace.kz/u/<handle>",
        examples=["aigerim-b"],
    )
    visibility: PageVisibility | None = Field(default=None, description="Who may read the profile")
    publication_version: str | None = Field(
        default=None, description="Version of the profile publication notice the owner confirmed"
    )
    bio: str | None = Field(default=None, max_length=MAX_BIO_LENGTH)
    links: list[ProfileLink] | None = Field(default=None, max_length=MAX_LINKS)

    @field_validator("handle")
    @classmethod
    def _valid_handle(cls, value: str | None) -> str | None:
        return None if value is None else validate_handle(value)

    @field_validator("bio", mode="before")
    @classmethod
    def _clean_bio(cls, value: object) -> str | None:
        if value is None:
            return None
        if not isinstance(value, str):
            raise ValueError("Bio must be a string")
        cleaned = value.strip()
        return cleaned or None

    @model_validator(mode="after")
    def _reject_null_required_fields(self) -> "ProfileSettingsUpdate":
        if "handle" in self.model_fields_set and self.handle is None:
            raise ValueError("Handle cannot be null")
        if "visibility" in self.model_fields_set and self.visibility is None:
            raise ValueError("Visibility cannot be null")
        if self.publication_version is not None and (
            self.visibility is None or self.publication_version != PROFILE_PUBLICATION_VERSION
        ):
            raise ValueError("Confirm the current profile publication notice")
        if self.visibility in (PageVisibility.internal, PageVisibility.public) and (
            self.publication_version is None or self.handle is None
        ):
            raise ValueError("Confirm the current publication notice and your profile handle")
        if "links" in self.model_fields_set and self.links is None:
            raise ValueError("Links cannot be null")
        return self


class ProfileMediaConfirm(BaseModel):
    filename: str = Field(
        ...,
        description="The object name the upload-url step issued, once its PUT has finished",
    )


class ProfileResponse(BaseModel):
    """A structured Profile as a reader sees it."""

    handle: str
    name: str
    surname: str
    bio: str | None = None
    links: list[ProfileLink] = Field(default_factory=list)
    picture: str | None = Field(description="The custom picture if set, else the sign-in avatar")
    banner: str | None = Field(description="The banner's URL; null when none is set")
    pages: list[ProfilePageItem] = Field(default_factory=list)
    can_edit: bool
    is_private: bool = False


class ProfileListItem(BaseModel):
    """One card of the People directory."""

    handle: str
    name: str
    surname: str
    bio: str | None = None
    picture: str | None = None


class ProfileList(BaseModel):
    """The People directory: one page of the profiles the viewer may open."""

    items: list[ProfileListItem] = Field(default_factory=list)
    total_pages: int = Field(default=1, ge=1)
    total: int
    page: int
    size: int
    has_next: bool

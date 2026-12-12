"""Structured Profiles: `/me/profile*`, `/profiles`, and `/profiles/{handle}`."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.exc import IntegrityError

from backend.modules.auth.dependencies import get_creds_or_401, get_creds_or_guest
from backend.modules.profiles import schemas
from backend.modules.profiles.constants import ProfileSort
from backend.modules.profiles.dependencies import get_profile_service
from backend.modules.profiles.media import ProfileMediaSlot
from backend.modules.profiles.service import ProfileService, raise_handle_taken

router = APIRouter(tags=["Profile Routes"])

SignedIn = Annotated[tuple[dict, dict], Depends(get_creds_or_401)]
Service = Annotated[ProfileService, Depends(get_profile_service)]


@router.get("/me/profile", response_model=schemas.ProfileSettingsResponse)
async def get_my_profile(user: SignedIn, service: Service) -> schemas.ProfileSettingsResponse:
    """The viewer's handle, profile visibility, bio, links, and media."""
    return await service.get_settings(user[0]["sub"])


@router.patch("/me/profile", response_model=schemas.ProfileSettingsResponse)
async def update_my_profile(
    body: schemas.ProfileSettingsUpdate, user: SignedIn, service: Service
) -> schemas.ProfileSettingsResponse:
    """Update handle, visibility, bio, or links. 422 if invalid/reserved, 409 if handle taken."""
    try:
        return await service.update_settings(user[0]["sub"], body)
    except IntegrityError:
        raise_handle_taken()


@router.get("/profiles", response_model=schemas.ProfileList)
async def list_profiles(
    response: Response,
    viewer: Annotated[tuple[dict, dict], Depends(get_creds_or_guest)],
    service: Service,
    keyword: str | None = Query(default=None, description="Name, handle, or bio"),
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=100),
    sort: ProfileSort | None = None,
) -> schemas.ProfileList:
    """The People directory at `my.nuspace.kz/people`. Name A-Z unless `sort=newest`."""
    response.headers["Cache-Control"] = "private, no-store"
    return await service.list_directory(
        viewer, keyword=keyword, page=page, size=size, sort=sort
    )


@router.put("/me/profile/{slot}", response_model=schemas.ProfileSettingsResponse)
async def confirm_my_profile_media(
    slot: ProfileMediaSlot, body: schemas.ProfileMediaConfirm, user: SignedIn, service: Service
) -> schemas.ProfileSettingsResponse:
    """Step three of the presigned flow for the picture or banner."""
    return await service.confirm_media(user[0]["sub"], slot, body.filename)


@router.delete("/me/profile/{slot}", response_model=schemas.ProfileSettingsResponse)
async def delete_my_profile_media(
    slot: ProfileMediaSlot, user: SignedIn, service: Service
) -> schemas.ProfileSettingsResponse:
    """Remove the viewer's custom picture or banner."""
    return await service.delete_media(user[0]["sub"], slot)


@router.get("/profiles/{handle}", response_model=schemas.ProfileResponse)
async def read_profile(
    handle: str,
    response: Response,
    viewer: Annotated[tuple[dict, dict], Depends(get_creds_or_guest)],
    service: Service,
) -> schemas.ProfileResponse:
    """A structured Profile at `my.nuspace.kz/u/<handle>`."""
    response.headers["Cache-Control"] = "private, no-store"
    return await service.read(handle, viewer)

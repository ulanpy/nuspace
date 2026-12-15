from typing import Annotated, Literal

from aiogram import Bot
from aiogram.utils.deep_linking import create_start_link
from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, Response, status
from fastapi.responses import RedirectResponse
from jose import JWTError
from redis.asyncio import Redis

from backend.common.request_url import request_app_base_url
from backend.core.configs.config import config
from backend.modules.auth import dependencies as deps
from backend.modules.auth.cookies import (
    set_app_token_cookie,
    set_kc_auth_cookies,
    unset_app_token_cookie,
    unset_kc_auth_cookies,
)
from backend.modules.auth.dependencies import (
    get_creds_or_401,
    mark_access_actor,
    set_request_access_actor,
)
from backend.modules.auth.models import UserRole
from backend.modules.auth.schemas import (
    CurrentUserResponse,
    EventNotificationsRequest,
    EventNotificationsResponse,
    Sub,
    UserScopeResponse,
    UserScopeUpdateRequest,
)
from backend.modules.auth.service import AuthService
from backend.modules.bot.utils.telegram_link_tokens import issue_telegram_link_token
from backend.modules.media.dependencies import get_media_service
from backend.modules.media.service import MediaService

router = APIRouter(tags=["Auth Routes"])
# Auth-flow routes must not call get_creds_* (refresh-token rotation / pre-login).
_mark_auth_flow = mark_access_actor("auth_flow", is_guest=True)


@router.get("/login")
async def login(
    request: Request,
    _: Annotated[None, Depends(_mark_auth_flow)],
    auth_service: AuthService = Depends(deps.get_auth_service),
    redis: Redis = Depends(deps.get_redis),
    state: str | None = None,
    return_to: str | None = None,
    mock_user: str | None = "2",
    reauth: bool | None = None,
    provider: Literal["google-dev"] | None = None,
):
    app_base_url = request_app_base_url(request, config)
    state = await auth_service.ensure_login_state(redis, state, return_to, app_base_url)

    if config.MOCK_KEYCLOAK:
        return RedirectResponse(
            url=auth_service.build_mock_callback_url(app_base_url, state, mock_user),
            status_code=303,
        )

    if reauth:
        refresh_token = request.cookies.get(config.COOKIE_REFRESH_NAME)
        response = RedirectResponse(url="/", status_code=303)
        await auth_service.prepare_reauth(request, response, refresh_token)

    return await auth_service.get_authorize_redirect(request, state, app_base_url, reauth, provider)


@router.get("/auth/callback")
async def auth_callback(
    request: Request,
    _: Annotated[None, Depends(_mark_auth_flow)],
    auth_service: AuthService = Depends(deps.get_auth_service),
    redis: Redis = Depends(deps.get_redis),
    state: str | None = None,
):
    if not state:
        raise HTTPException(status_code=400, detail="Missing state")
    code = request.query_params.get("code") or ""
    return await auth_service.complete_oauth_callback(request, redis, state, code)


@router.post("/connect-tg")
async def bind_tg(
    request: Request,
    sub_param: Sub,
    _: Annotated[None, Depends(_mark_auth_flow)],
    user: Annotated[tuple[dict, dict], Depends(get_creds_or_401)],
    redis: Redis = Depends(deps.get_redis),
):
    """Issue a Telegram deeplink for the authenticated user's own account."""
    session_sub = user[0].get("sub")
    if sub_param.sub != session_sub:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cannot bind Telegram for another user",
        )

    bot: Bot = request.app.state.bot
    token = await issue_telegram_link_token(redis, sub=session_sub)
    link = await create_start_link(bot, token, encode=True)
    return {
        "link": link,
        "sub": session_sub,
    }


@router.post("/refresh-token", response_description="Refresh token")
async def refresh_token(
    request: Request,
    response: Response,
    _: Annotated[None, Depends(_mark_auth_flow)],
    auth_service: AuthService = Depends(deps.get_auth_service),
    kc_refresh_token: Annotated[str | None, Cookie(alias=config.COOKIE_REFRESH_NAME)] = None,
):
    if not kc_refresh_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="No Keycloak refresh token provided",
        )

    try:
        new_kc_creds, new_app_claims, new_app_token_str = await auth_service.refresh_tokens(
            kc_refresh_token
        )
        set_kc_auth_cookies(response, new_kc_creds)
        set_app_token_cookie(
            response,
            new_app_token_str,
            auth_service.app_token_manager.token_expiry.total_seconds(),
        )
        set_request_access_actor(
            request,
            user_sub=new_app_claims.get("sub"),
            is_guest=False,
            actor="user",
        )
        return {**new_kc_creds, "app_token_claims": new_app_claims}
    except JWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Failed to validate new Keycloak token: {exc}",
        ) from exc
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Failed to refresh tokens: {exc}",
        ) from exc


@router.get("/me", response_model=CurrentUserResponse)
async def get_current_user(
    principals: Annotated[tuple[dict, dict], Depends(get_creds_or_401)],
    auth_service: AuthService = Depends(deps.get_auth_service),
    media_service: MediaService = Depends(get_media_service),
    extended: bool = False,
):
    kc_principal, app_principal = principals
    return await auth_service.get_current_user(
        kc_principal, app_principal, storage=media_service.storage
    )


@router.get("/logout")
async def logout(
    response: Response,
    _: Annotated[None, Depends(_mark_auth_flow)],
    auth_service: AuthService = Depends(deps.get_auth_service),
    refresh_token: Annotated[str | None, Cookie(alias=config.COOKIE_REFRESH_NAME)] = None,
):
    if not refresh_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="No refresh token found in cookies",
        )

    try:
        await auth_service.logout(refresh_token)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Error revoking token: {exc}",
        ) from exc

    unset_kc_auth_cookies(response)
    unset_app_token_cookie(response)
    return status.HTTP_200_OK


@router.get("/users/me/event-notifications", response_model=EventNotificationsResponse)
async def get_event_notifications(
    user: Annotated[tuple[dict, dict], Depends(get_creds_or_401)],
    auth_service: AuthService = Depends(deps.get_auth_service),
) -> EventNotificationsResponse:
    """Whether the signed-in user hears on Telegram about cancelled or moved events."""
    enabled, connected = await auth_service.get_event_notifications(user[0]["sub"])
    return EventNotificationsResponse(enabled=enabled, telegram_connected=connected)


@router.put("/users/me/event-notifications", response_model=EventNotificationsResponse)
async def set_event_notifications(
    body: EventNotificationsRequest,
    user: Annotated[tuple[dict, dict], Depends(get_creds_or_401)],
    auth_service: AuthService = Depends(deps.get_auth_service),
) -> EventNotificationsResponse:
    enabled, connected = await auth_service.set_event_notifications(user[0]["sub"], body.enabled)
    return EventNotificationsResponse(enabled=enabled, telegram_connected=connected)


@router.patch("/users/{sub}/scope", response_model=UserScopeResponse)
async def update_user_scope(
    sub: str,
    body: UserScopeUpdateRequest,
    user: Annotated[tuple[dict, dict], Depends(get_creds_or_401)],
    auth_service: AuthService = Depends(deps.get_auth_service),
) -> UserScopeResponse:
    """Ban or allow a user. Admin only."""
    if user[1].get("role") != UserRole.admin.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only admins can change user scope",
        )
    updated = await auth_service.update_user_scope(
        target_sub=sub, new_scope=body.scope, admin_sub=user[0]["sub"]
    )
    return UserScopeResponse(sub=updated.sub, scope=updated.scope)

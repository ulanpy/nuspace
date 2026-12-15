import logging
import secrets
from urllib.parse import urljoin, urlparse

from authlib.integrations.base_client.errors import MismatchingStateError, OAuthError
from fastapi import HTTPException, Request, Response, status
from fastapi.responses import RedirectResponse
from jose import JWTError
from redis.asyncio import Redis

from backend.common.request_url import request_app_base_url
from backend.core.configs.config import config
from backend.core.database.uow import UnitOfWork
from backend.modules.auth.app_token import AppTokenManager
from backend.modules.auth.cookies import (
    set_app_token_cookie,
    set_kc_auth_cookies,
    unset_app_token_cookie,
    unset_kc_auth_cookies,
)
from backend.modules.auth.interfaces import ProfileSearchIndexer
from backend.modules.auth.keycloak_manager import KeyCloakManager
from backend.modules.auth.mock import build_mock_creds, get_mock_user_by_sub
from backend.modules.auth.models import User, UserRole, UserScope
from backend.modules.auth.oauth import exchange_code_for_credentials
from backend.modules.auth.repository import UserRepository
from backend.modules.auth.schemas import CurrentUserResponse, UserSchema
from backend.modules.media.interfaces import ObjectStorage

logger = logging.getLogger(__name__)

OAUTH_ORIGIN_KEY_PREFIX = "oauth_origin:"


class AuthService:
    def __init__(
        self,
        uow: UnitOfWork,
        kc_manager: KeyCloakManager,
        app_token_manager: AppTokenManager,
        profile_indexer: ProfileSearchIndexer | None = None,
    ):
        self.uow = uow
        self.kc_manager = kc_manager
        self.app_token_manager = app_token_manager
        self.profile_indexer = profile_indexer

    async def ensure_login_state(
        self,
        redis: Redis,
        state: str | None,
        return_to: str | None,
        app_base_url: str,
    ) -> str:
        if not state:
            state = secrets.token_urlsafe(32)
        await redis.setex(f"csrf:{state}", 600, return_to or "/")
        await redis.setex(f"{OAUTH_ORIGIN_KEY_PREFIX}{state}", 600, app_base_url)
        return state

    def build_mock_callback_url(
        self,
        app_base_url: str,
        state: str,
        mock_user: str | None,
    ) -> str:
        cb = self.kc_manager.redirect_uri(app_base_url)
        sep = "&" if "?" in cb else "?"
        callback_url = f"{cb}{sep}state={state}"
        if mock_user:
            callback_url += f"&mock_user={mock_user}"
        return callback_url

    async def prepare_reauth(
        self,
        request: Request,
        response: Response,
        refresh_token: str | None,
    ) -> None:
        if refresh_token:
            try:
                await self.kc_manager.revoke_offline_refresh_token(refresh_token)
            except Exception:
                pass
        unset_kc_auth_cookies(response)
        unset_app_token_cookie(response)

    def get_authorize_redirect(
        self,
        request: Request,
        state: str,
        app_base_url: str,
        reauth: bool | None,
        provider_hint: str | None = None,
    ):
        options: dict = {}
        if provider_hint:
            options["kc_idp_hint"] = provider_hint
        if reauth:
            options.setdefault("kc_idp_hint", "google")
            options["prompt"] = "login"
            options["max_age"] = 0
        provider = getattr(self.kc_manager.oauth, self.kc_manager.__class__.__name__.lower())
        return provider.authorize_redirect(
            request,
            self.kc_manager.redirect_uri(app_base_url),
            state=state,
            **options,
        )

    @staticmethod
    def resolve_redirect_url(
        csrf_return_to: bytes | str | None,
        app_base_url: str,
    ) -> str:
        redirect_url = app_base_url
        if not csrf_return_to:
            return redirect_url

        try:
            csrf_return_to_str = (
                csrf_return_to.decode("utf-8")
                if isinstance(csrf_return_to, (bytes, bytearray))
                else str(csrf_return_to)
            ).strip()
        except UnicodeDecodeError:
            return redirect_url

        parsed_return_to = urlparse(csrf_return_to_str)
        if (
            csrf_return_to_str
            and not parsed_return_to.scheme
            and not parsed_return_to.netloc
            and parsed_return_to.path.startswith("/")
            and not parsed_return_to.path.startswith("//")
        ):
            redirect_url = urljoin(f"{app_base_url.rstrip('/')}/", csrf_return_to_str)
        return redirect_url

    async def pop_oauth_origin(self, redis: Redis, state: str) -> str | None:
        origin_key = f"{OAUTH_ORIGIN_KEY_PREFIX}{state}"
        origin_raw = await redis.get(origin_key)
        await redis.delete(origin_key)
        if origin_raw is None:
            return None
        if isinstance(origin_raw, (bytes, bytearray)):
            return origin_raw.decode("utf-8").strip()
        return str(origin_raw).strip()

    def seed_debug_oauth_state(self, request: Request, state: str) -> None:
        if config.IS_DEBUG and not config.MOCK_KEYCLOAK:
            session_state_key = f"{self.kc_manager.__class__.__name__.lower()}_oauth_state"
            if request.session.get(session_state_key) != state:
                request.session[session_state_key] = state

    @staticmethod
    def user_schema_from_creds(creds: dict) -> UserSchema:
        userinfo = creds.get("userinfo")
        if not userinfo:
            raise HTTPException(status_code=401, detail="Unable to obtain userinfo from provider")
        return AuthService.user_schema_from_kc_principal(userinfo)

    @staticmethod
    def user_schema_from_kc_principal(kc_principal: dict) -> UserSchema:
        email = kc_principal.get("email")
        sub = kc_principal.get("sub")
        if not email or not sub:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Keycloak token is missing required user claims (email, sub)",
            )

        given_name = kc_principal.get("given_name")
        family_name = kc_principal.get("family_name")
        if not given_name or not family_name:
            full_name = (kc_principal.get("name") or "").strip()
            parts = full_name.split() if full_name else []
            given_name = given_name or (parts[0] if parts else "User")
            family_name = family_name or (parts[-1] if len(parts) > 1 else "")

        return UserSchema(
            email=email,
            role=UserRole.default,
            scope=UserScope.allowed,
            name=given_name,
            surname=family_name,
            picture=kc_principal.get("picture") or "",
            sub=sub,
        )

    async def resolve_user_profile(self, access_token: str, kc_principal: dict) -> dict:
        """Merge JWT claims with Keycloak userinfo when profile fields are missing."""
        if kc_principal.get("email") and kc_principal.get("sub"):
            return kc_principal
        userinfo = await self.kc_manager.fetch_userinfo(access_token)
        return {**kc_principal, **userinfo}

    async def ensure_user_from_kc_principal(self, kc_principal: dict):
        created = False
        async with self.uow:
            user_repo = self.uow.get_repo(UserRepository)  # Ensure repository is initialized
            user = await user_repo.get_by_sub(kc_principal["sub"])
            if user is None:
                user, created = await user_repo.upsert_with_created(
                    self.user_schema_from_kc_principal(kc_principal)
                )
        if created and self.profile_indexer is not None:
            await self.profile_indexer.index_user(user)
        return user

    async def ensure_user_from_access_token(self, access_token: str, kc_principal: dict):
        profile = (
            kc_principal
            if config.MOCK_KEYCLOAK
            else await self.resolve_user_profile(access_token, kc_principal)
        )
        return await self.ensure_user_from_kc_principal(profile)

    async def ensure_telegram_linked(self, sub: str) -> bool:
        async with self.uow:
            user_repo = self.uow.get_repo(UserRepository)  # Ensure repository is initialized
            user = await user_repo.get_by_sub(sub)
        if not user or not user.telegram_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Telegram not linked",
            )
        return True

    async def get_event_notifications(self, sub: str) -> tuple[bool, bool]:
        """(switch, Telegram connected) for the signed-in user."""
        async with self.uow:
            user = await self.uow.get_repo(UserRepository).get_by_sub(sub)
        if user is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
        return user.event_notifications, user.telegram_id is not None

    async def set_event_notifications(self, sub: str, enabled: bool) -> tuple[bool, bool]:
        async with self.uow:
            user = await self.uow.get_repo(UserRepository).set_event_notifications(sub, enabled)
        if user is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
        return user.event_notifications, user.telegram_id is not None

    async def get_user_role_or_403(self, sub: str) -> UserRole:
        async with self.uow:
            user_repo = self.uow.get_repo(UserRepository)  # Ensure repository is initialized
            user = await user_repo.get_by_sub(sub)
        if not user:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="User not found",
            )
        return user.role

    async def update_user_scope(
        self, target_sub: str, new_scope: UserScope, admin_sub: str
    ) -> User:
        if target_sub == admin_sub:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Admins cannot change their own scope",
            )
        async with self.uow:
            user_repo = self.uow.get_repo(UserRepository)
            user = await user_repo.update_scope(target_sub, new_scope)
        if user is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User not found",
            )
        return user

    async def complete_oauth_callback(
        self,
        request: Request,
        redis: Redis,
        state: str,
        code: str,
    ) -> RedirectResponse:
        csrf_key = f"csrf:{state}"
        csrf_return_to = await redis.get(csrf_key)
        if csrf_return_to is None:
            raise HTTPException(status_code=400, detail="Invalid or expired state")

        app_base_url = await self.pop_oauth_origin(redis, state) or request_app_base_url(
            request, config
        )
        redirect_url = self.resolve_redirect_url(csrf_return_to, app_base_url)

        code_key: str | None = None
        if code:
            code_key = f"kc_code:{code}"
            if await redis.exists(code_key):
                await redis.delete(csrf_key)
                return RedirectResponse(url=app_base_url, status_code=303)

        self.seed_debug_oauth_state(request, state)

        try:
            creds = await exchange_code_for_credentials(request, self.kc_manager)
        except MismatchingStateError as exc:
            logger.warning("OAuth callback state mismatch: %s", exc)
            await redis.delete(csrf_key)
            raise HTTPException(
                status_code=400, detail="Login session expired. Please try again."
            ) from exc
        except OAuthError as exc:
            logger.warning(
                "OAuth callback provider error: error=%s description=%s",
                getattr(exc, "error", None),
                getattr(exc, "description", None),
            )
            await redis.delete(csrf_key)
            raise HTTPException(
                status_code=400, detail=f"Authorization failed: {exc.error}"
            ) from exc
        except Exception as exc:
            # Was silently mapped to 502 — log root cause for Loki/Tempo debugging.
            logger.exception(
                "OAuth callback credential exchange failed: %s: %s",
                type(exc).__name__,
                exc,
            )
            await redis.delete(csrf_key)
            raise HTTPException(
                status_code=502, detail="Unexpected error while contacting identity provider."
            ) from exc

        if not config.MOCK_KEYCLOAK:
            try:
                await self.kc_manager.validate_keycloak_token(creds["access_token"])
            except JWTError as exc:
                raise HTTPException(
                    status_code=401,
                    detail=f"Invalid Keycloak token after code exchange: {exc}",
                ) from exc

        user_schema = self.user_schema_from_creds(creds)
        async with self.uow:
            user_repo = self.uow.get_repo(UserRepository)  # Ensure repository is initialized
            user, created = await user_repo.upsert_with_created(user_schema)
        if created and self.profile_indexer is not None:
            await self.profile_indexer.index_user(user)
        app_token_str, _claims = await self.app_token_manager.create_app_token(user.sub, self.uow)

        redirect_response = RedirectResponse(url=redirect_url, status_code=303)
        set_kc_auth_cookies(redirect_response, creds)
        set_app_token_cookie(
            redirect_response,
            app_token_str,
            self.app_token_manager.token_expiry.total_seconds(),
        )

        if code_key:
            await redis.setex(code_key, 300, "used")
        await redis.delete(csrf_key)
        return redirect_response

    async def refresh_tokens(self, kc_refresh_token: str) -> tuple[dict, dict, str]:
        if config.MOCK_KEYCLOAK:
            if not kc_refresh_token.startswith("mock_refresh_"):
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Invalid mock refresh token",
                )
            sub = kc_refresh_token.removeprefix("mock_refresh_")
            new_kc_creds = build_mock_creds(get_mock_user_by_sub(sub))
        else:
            new_kc_creds = await self.kc_manager.refresh_access_token(kc_refresh_token)

        access_token = new_kc_creds["access_token"]
        if config.MOCK_KEYCLOAK:
            kc_principal = new_kc_creds["userinfo"]
        else:
            kc_principal = await self.kc_manager.validate_keycloak_token(access_token)

        await self.ensure_user_from_access_token(access_token, kc_principal)
        new_app_token_str, new_app_claims = await self.app_token_manager.create_app_token(
            kc_principal["sub"], self.uow
        )
        return new_kc_creds, new_app_claims, new_app_token_str

    async def get_current_user(
        self,
        kc_principal: dict,
        app_principal: dict,
        storage: ObjectStorage | None = None,
    ) -> CurrentUserResponse:
        sub: str = kc_principal.get("sub")
        if not app_principal.get("sub") or app_principal.get("sub") != sub:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="App token subject mismatch.",
            )

        # открываем короткую транзакцию, чтобы получить пользователя из базы данных
        async with self.uow:
            user_repo = self.uow.get_repo(UserRepository)  # Ensure repository is initialized
            user: User | None = await user_repo.get_by_sub(sub)
            if not user:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="User not found",
                )

        user_data_for_response = {
            **kc_principal,
            "handle": user.handle,
            "role": app_principal.get("role"),
            "department_id": user.department_id,
        }
        # A custom picture overrides the sign-in avatar (#435).
        if user.profile_picture and storage is not None:
            (user_data_for_response["picture"],) = await storage.generate_download_urls(
                [user.profile_picture]
            )
        return CurrentUserResponse(user=user_data_for_response, tg_id=user.telegram_id)

    async def logout(self, refresh_token: str) -> None:
        if not config.MOCK_KEYCLOAK:
            await self.kc_manager.revoke_offline_refresh_token(refresh_token)

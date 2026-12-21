from backend.core.configs.config import Config


def test_staging_auth_cookies_are_namespaced() -> None:
    staging = Config(NUSPACE="https://stage.nuspace.kz")

    assert staging.COOKIE_ACCESS_NAME == "access_token_staging"
    assert staging.COOKIE_REFRESH_NAME == "refresh_token_staging"
    assert staging.COOKIE_APP_NAME == "app_token_staging"
    assert staging.COOKIE_DOMAIN == ".nuspace.kz"


def test_production_auth_cookie_names_are_unchanged() -> None:
    production = Config(NUSPACE="https://nuspace.kz")

    assert production.COOKIE_ACCESS_NAME == "access_token"
    assert production.COOKIE_REFRESH_NAME == "refresh_token"
    assert production.COOKIE_APP_NAME == "app_token"


def test_dev_auth_cookies_are_host_only_and_unsuffixed() -> None:
    dev = Config(NUSPACE="https://nuspace.kz", IS_DEBUG=True)

    assert dev.COOKIE_ACCESS_NAME == "access_token"
    assert dev.COOKIE_REFRESH_NAME == "refresh_token"
    assert dev.COOKIE_APP_NAME == "app_token"
    assert dev.COOKIE_DOMAIN is None

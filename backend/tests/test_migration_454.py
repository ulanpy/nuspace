"""Verify Alembic migration `f3a1b2c4d5e6` backfill, visibility flip, and schema changes."""

from pathlib import Path

from alembic import command
from alembic.config import Config as AlembicConfig
from sqlalchemy import create_engine, inspect, text

from backend.core.configs.config import config

BACKEND_DIR = Path(__file__).resolve().parents[1]


def test_migration_454_backfills_handles_flips_private_and_drops_profile_content(db) -> None:
    sync_url = config.DATABASE_URL.replace("+asyncpg", "")
    alembic_cfg = AlembicConfig(str(BACKEND_DIR / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
    alembic_cfg.set_main_option("sqlalchemy.url", sync_url)

    engine = create_engine(sync_url)
    try:
        command.downgrade(alembic_cfg, "8a4bf07c61de")
        with engine.begin() as conn:
            conn.exec_driver_sql(
                """
                INSERT INTO users (
                    sub, email, role, scope, name, surname, handle,
                    profile_visibility, profile_content,
                    created_at, updated_at, event_notifications
                ) VALUES
                    ('u1', 'ab@nu.edu.kz', 'default', 'allowed', 'A', 'B',
                     NULL, 'private', '{"a":1}'::jsonb, now(), now(), true),
                    ('u2', 'admin@nu.edu.kz', 'default', 'allowed', 'Ad', 'Min',
                     NULL, 'public', NULL, now(), now(), true),
                    ('u3', 'alice@nu.edu.kz', 'default', 'allowed', 'Al', 'One',
                     NULL, 'private', NULL, now(), now(), true),
                    ('u4', 'alice@alumni.nu.edu.kz', 'default', 'allowed', 'Al', 'Two',
                     NULL, 'internal', NULL, now(), now(), true),
                    ('u5', 'kept@nu.edu.kz', 'default', 'allowed', 'Kept', 'User',
                     'kept-handle', 'private', NULL, now(), now(), true)
                """
            )

        command.upgrade(alembic_cfg, "f3a1b2c4d5e6")

        with engine.begin() as conn:
            rows = {
                r.sub: (r.handle, r.profile_visibility)
                for r in conn.execute(
                    text("SELECT sub, handle, profile_visibility FROM users ORDER BY sub")
                )
            }
            assert rows["u1"] == ("ab-nu", "internal")
            assert rows["u2"] == ("admin-nu", "public")
            assert rows["u3"] == ("alice", "internal")
            assert rows["u4"] == ("alice-2", "internal")
            assert rows["u5"] == ("kept-handle", "internal")

            inspector = inspect(conn)
            user_cols = {col["name"] for col in inspector.get_columns("users")}
            assert "profile_content" not in user_cols
            assert {"bio", "links", "handle", "profile_visibility"} <= user_cols
            assert "page_templates" in inspector.get_table_names()
        command.upgrade(alembic_cfg, "head")
        with engine.connect() as conn:
            after = {
                row.sub: (row.handle, row.profile_visibility, row.profile_publication_version)
                for row in conn.execute(
                    text(
                        "SELECT sub, handle, profile_visibility, profile_publication_version "
                        "FROM users"
                    )
                )
            }
            assert after == {sub: (handle, "private", None) for sub, (handle, _) in rows.items()}
    finally:
        with engine.begin() as conn:
            conn.execute(text("TRUNCATE users RESTART IDENTITY CASCADE"))
        command.upgrade(alembic_cfg, "head")
        engine.dispose()

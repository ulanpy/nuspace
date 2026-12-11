"""The People directory's documented orders: Name A-Z by default, newest members on request."""

from backend.modules.profiles.constants import ProfileSort
from backend.modules.profiles.repository import ProfileRepository
from sqlalchemy import select
from sqlalchemy.dialects import postgresql

from backend.modules.auth.models import User


def _order_by(sort: ProfileSort | None) -> str:
    stmt = select(User).order_by(*ProfileRepository._directory_order(sort))
    sql = str(stmt.compile(dialect=postgresql.dialect()))
    return " ".join(sql.split("ORDER BY", 1)[1].split())


def test_directory_defaults_to_name_a_to_z() -> None:
    assert _order_by(None) == _order_by(ProfileSort.name)
    assert _order_by(None).startswith("users.name ASC, users.surname ASC")


def test_newest_orders_by_created_at_with_a_stable_tiebreaker() -> None:
    assert _order_by(ProfileSort.newest) == "users.created_at DESC, users.sub ASC"

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    Integer,
    Text,
    text,
    true,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from backend.common.datetime_utils import utc_now
from backend.core.database.models.base import Base


class PageTemplate(Base):
    """Curated starter Page template previewed at `my.nuspace.kz/t/<slug>` (#454).

    Stored separately from `pages` so Templates never appear in Search, `/pages`,
    or owner Page quotas, and preserve starter content when applied.
    """

    __tablename__ = "page_templates"
    __table_args__ = (CheckConstraint("validate_slug(slug)", name="chk_page_templates_slug"),)

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, nullable=False)
    slug: Mapped[str] = mapped_column(Text, nullable=False, unique=True)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    page_content: Mapped[dict] = mapped_column(
        JSONB, nullable=False, default=dict, server_default=text("'{}'::jsonb")
    )
    thumbnail: Mapped[str | None] = mapped_column(Text, nullable=True)
    sort_order: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=true()
    )
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at = Column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False
    )

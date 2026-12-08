"""Allow a shared grade report to belong to multiple courses."""

import sqlalchemy as sa
from alembic import op

revision = "8a4bf07c61de"
down_revision = "71e5d1c2a440"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "grade_report_courses",
        sa.Column(
            "course_info_id",
            sa.Integer(),
            sa.ForeignKey("course_info.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "grade_report_id",
            sa.Integer(),
            sa.ForeignKey("grade_reports.id", ondelete="CASCADE"),
            primary_key=True,
        ),
    )
    op.create_index(
        "ix_grade_report_courses_grade_report_id", "grade_report_courses", ["grade_report_id"]
    )
    op.execute(
        "INSERT INTO grade_report_courses (course_info_id, grade_report_id) "
        "SELECT course_info_id, id FROM grade_reports WHERE course_info_id IS NOT NULL"
    )
    op.drop_index("ix_grade_reports_course_info_id", table_name="grade_reports")
    op.drop_constraint("fk_grade_reports_course_info_id", "grade_reports", type_="foreignkey")
    op.drop_column("grade_reports", "course_info_id")


def downgrade():
    op.add_column(
        "grade_reports",
        sa.Column(
            "course_info_id",
            sa.Integer(),
            sa.ForeignKey("course_info.id", name="fk_grade_reports_course_info_id"),
        ),
    )
    op.create_index("ix_grade_reports_course_info_id", "grade_reports", ["course_info_id"])
    # The old schema can represent only reports that belong to a single course.
    op.execute(
        "UPDATE grade_reports AS report SET course_info_id = links.course_info_id "
        "FROM (SELECT grade_report_id, min(course_info_id) AS course_info_id "
        "FROM grade_report_courses GROUP BY grade_report_id HAVING count(*) = 1) AS links "
        "WHERE report.id = links.grade_report_id"
    )
    op.drop_table("grade_report_courses")

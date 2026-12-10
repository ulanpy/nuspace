from backend.bootstrap.meilisearch import MeilisearchIndexConfig
from backend.modules.courses.models import Course, CourseInfo, CourseInfoChunk, GradeReport

GRADE_REPORTS_INDEX = MeilisearchIndexConfig(
    model=GradeReport,
    searchable_columns=[
        GradeReport.course_code,
        GradeReport.course_title,
        GradeReport.faculty,
        GradeReport.term,
    ],
    filterable_attributes=[GradeReport.term],
    primary_key=GradeReport.id,
)

COURSES_INDEX = MeilisearchIndexConfig(
    model=Course,
    searchable_columns=[Course.course_code, Course.term],
    filterable_attributes=[Course.term],
    primary_key=Course.id,
)

COURSE_INFO_INDEX = MeilisearchIndexConfig(
    model=CourseInfo,
    searchable_columns=[
        CourseInfo.code,
        CourseInfo.aliases,
        CourseInfo.title,
        CourseInfo.description,
    ],
    primary_key=CourseInfo.id,
)

COURSE_INFO_CHUNKS_INDEX = MeilisearchIndexConfig(
    model=CourseInfoChunk,
    searchable_columns=[
        CourseInfoChunk.course_code,
        CourseInfoChunk.course_title,
        CourseInfoChunk.section_title,
        CourseInfoChunk.body,
    ],
    filterable_attributes=[CourseInfoChunk.course_info_id],
    distinct_attribute="course_info_id",
)

MEILISEARCH_INDEXES = [
    GRADE_REPORTS_INDEX,
    COURSES_INDEX,
    COURSE_INFO_INDEX,
    COURSE_INFO_CHUNKS_INDEX,
]

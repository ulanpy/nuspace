import type { PlannerCourse } from "@/lib/courses/planner"

const courseFields = [
  ["pre_req", "Prerequisites"],
  ["co_req", "Corequisites"],
  ["anti_req", "Antirequisites"],
  ["priority_1", "Priority 1"],
  ["priority_2", "Priority 2"],
  ["priority_3", "Priority 3"],
  ["priority_4", "Priority 4"],
] as const
const sectionFields = [
  ["days", "days"],
  ["times", "time"],
  ["room", "room"],
  ["faculty", "instructor"],
  ["capacity", "capacity"],
  ["enrollment_snapshot", "enrollment"],
] as const

export function compareCourses(
  before: PlannerCourse[],
  after: PlannerCourse[]
): string[] {
  const changes: string[] = []
  for (const current of after) {
    const previous = before.find((course) => course.id === current.id)
    if (!previous) continue
    for (const [key, label] of courseFields) {
      if (previous[key] !== current[key])
        changes.push(
          `${current.course_code}: ${label} changed from ${previous[key] || "—"} to ${current[key] || "—"}.`
        )
    }
    for (const section of previous.sections) {
      const next = current.sections.find(
        (item) => item.section_code === section.section_code
      )
      if (!next) {
        changes.push(
          `${current.course_code} ${section.section_code}: section removed${section.is_selected ? " from your schedule" : ""}.`
        )
        continue
      }
      for (const [key, label] of sectionFields) {
        if (section[key] !== next[key])
          changes.push(
            `${current.course_code} ${section.section_code}: ${label} changed from ${section[key] ?? "—"} to ${next[key] ?? "—"}.`
          )
      }
    }
    // A newly added course initially has no loaded sections. Its first load
    // establishes a baseline rather than adding every section to the catalog.
    for (const section of previous.sections.length ? current.sections : []) {
      if (
        !previous.sections.some(
          (item) => item.section_code === section.section_code
        )
      )
        changes.push(
          `${current.course_code}: section ${section.section_code} added.`
        )
    }
  }
  return changes
}

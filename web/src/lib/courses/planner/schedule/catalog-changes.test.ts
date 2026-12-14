import assert from "node:assert/strict"
import { test } from "node:test"

import type { PlannerCourse } from "@/lib/courses/planner"
import { compareCourses } from "./catalog-changes"

test("reports removed selections, new sections, changed meetings and priorities", () => {
  const before = [
    {
      id: 1,
      course_code: "CS 101",
      priority_1: "First year",
      sections: [
        {
          section_code: "1",
          days: "M",
          times: "9",
          faculty: "A",
          is_selected: true,
        },
        { section_code: "2", days: "T", times: "10", is_selected: true },
      ],
    },
  ] as unknown as PlannerCourse[]
  const after = [
    {
      ...before[0],
      priority_1: "All students",
      sections: [
        { ...before[0].sections[0], times: "11", faculty: "B" },
        { section_code: "3", days: "F", times: "12", is_selected: false },
      ],
    },
  ] as PlannerCourse[]
  const changes = compareCourses(before, after)
  assert.ok(changes.some((item) => item.includes("Priority 1")))
  assert.ok(changes.some((item) => item.includes("time changed from 9 to 11")))
  assert.ok(
    changes.some((item) => item.includes("instructor changed from A to B"))
  )
  assert.ok(
    changes.some((item) => item.includes("section removed from your schedule"))
  )
  assert.ok(changes.some((item) => item.includes("section 3 added")))
  assert.deepEqual(compareCourses(after, after), [])
})

test("does not report the initial loading of sections as schedule changes", () => {
  const before = [
    { id: 1, course_code: "MATH 161", sections: [] },
  ] as unknown as PlannerCourse[]
  const after = [
    {
      ...before[0],
      sections: [{ section_code: "1L" }, { section_code: "2L" }],
    },
  ] as unknown as PlannerCourse[]
  assert.deepEqual(compareCourses(before, after), [])
})

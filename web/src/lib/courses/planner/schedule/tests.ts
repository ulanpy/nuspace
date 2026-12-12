import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  formatScheduleShortlist,
  gridHours,
  groupSectionsByType,
  parseCollapseEmptyEdges,
  requirementRows,
  selectionSnapshot,
  visibleDays,
} from "./functions"
import type { PlannerSection } from "@/lib/courses/planner"

describe("requirementRows", () => {
  it("keeps only the fields the registrar filled in, in display order", () => {
    assert.deepEqual(
      requirementRows({
        pre_req: "MATH 161",
        co_req: "   ",
        anti_req: null,
        priority_2: "Seniors",
        priority_1: "CS majors",
      }),
      [
        ["Prerequisites", "MATH 161"],
        ["Priority 1", "CS majors"],
        ["Priority 2", "Seniors"],
      ]
    )
  })

  it("is empty when nothing applies", () => {
    assert.deepEqual(requirementRows({}), [])
  })
})

describe("planner selection snapshot", () => {
  it("captures selected section ids for every course, including empty ones", () => {
    const planner = {
      courses: [
        {
          id: 10,
          sections: [
            { id: 101, is_selected: true },
            { id: 102, is_selected: false },
            { id: 103, is_selected: true },
          ],
        },
        { id: 20, sections: [] },
      ],
    }

    assert.deepEqual(selectionSnapshot(planner), [
      { courseId: 10, sectionIds: [101, 103] },
      { courseId: 20, sectionIds: [] },
    ])
  })
})

describe("planner cropped schedule", () => {
  const course = {
    id: 1,
    catalog_id: "1",
    course_code: "CSCI 151",
    title: "Programming",
    level: null,
    school: null,
    term_value: null,
    term_label: null,
    capacity_total: null,
    sections: [],
  }
  const events = [
    {
      course,
      section: {
        id: 11,
        section_code: "L1",
        days: "WR",
        times: "10:00 AM - 11:20 AM",
        room: null,
        faculty: null,
        capacity: null,
        enrollment_snapshot: null,
        selected_count: 0,
        is_selected: true,
      },
    },
  ]

  it("trims empty time and weekday edges when requested", () => {
    assert.deepEqual(gridHours(events, true), {
      startHour: 10,
      endHourExclusive: 12,
    })
    assert.deepEqual(
      visibleDays(events, true).map((day) => day.key),
      ["W", "R"]
    )
  })

  it("keeps the campus-day frame when cropping is disabled", () => {
    assert.deepEqual(gridHours(events), {
      startHour: 8,
      endHourExclusive: 23,
    })
    assert.deepEqual(
      visibleDays(events).map((day) => day.key),
      ["M", "T", "W", "R", "F"]
    )
  })

  it("parses only the persisted enabled value", () => {
    assert.equal(parseCollapseEmptyEdges("1"), true)
    assert.equal(parseCollapseEmptyEdges("0"), false)
    assert.equal(parseCollapseEmptyEdges(null), false)
  })
})

describe("planner shortlist", () => {
  it("formats selected sections and skips courses without a selection", () => {
    assert.equal(
      formatScheduleShortlist({
        courses: [
          {
            course_code: "CSCI 151",
            sections: [
              { section_code: "L1", is_selected: true },
              { section_code: "LB2", is_selected: true },
            ],
          },
          {
            course_code: "MATH-161",
            sections: [{ section_code: "L3", is_selected: false }],
          },
        ],
      }),
      "CSCI_151 L1 | LB2"
    )
  })
})

function makeSection(
  overrides: Partial<PlannerSection> &
    Pick<PlannerSection, "id" | "section_code">
): PlannerSection {
  return {
    days: "MWF",
    times: "9:00 AM - 9:50 AM",
    room: null,
    faculty: null,
    capacity: 30,
    enrollment_snapshot: 10,
    selected_count: 0,
    is_selected: false,
    ...overrides,
  }
}

describe("groupSectionsByType", () => {
  it("sorts sections in natural code order regardless of input order or selection state", () => {
    const baseline = [
      makeSection({ id: 30, section_code: "10L", is_selected: false }),
      makeSection({ id: 10, section_code: "2L", is_selected: true }),
      makeSection({ id: 20, section_code: "1L", is_selected: false }),
      makeSection({ id: 40, section_code: "9L", is_selected: false }),
    ]
    const shiftedAfterToggle = [
      makeSection({ id: 20, section_code: "1L", is_selected: false }),
      makeSection({ id: 40, section_code: "9L", is_selected: false }),
      makeSection({ id: 30, section_code: "10L", is_selected: true }),
      makeSection({ id: 10, section_code: "2L", is_selected: false }),
    ]

    const first = groupSectionsByType(baseline)
    const second = groupSectionsByType(shiftedAfterToggle)

    assert.deepEqual(
      first[0].sections.map((section) => section.section_code),
      ["1L", "2L", "9L", "10L"]
    )
    assert.deepEqual(
      second[0].sections.map((section) => section.section_code),
      ["1L", "2L", "9L", "10L"]
    )
  })

  it("keeps section groups in canonical order with lectures first and breaks ties by code then id", () => {
    const sections = [
      makeSection({ id: 12, section_code: "10LB" }),
      makeSection({ id: 11, section_code: "2LB" }),
      makeSection({ id: 10, section_code: "1LB" }),
      makeSection({ id: 21, section_code: "2R" }),
      makeSection({ id: 20, section_code: "1R" }),
      makeSection({ id: 5, section_code: "1L" }),
      makeSection({ id: 2, section_code: "1L" }),
      makeSection({ id: 3, section_code: "10L" }),
      makeSection({ id: 4, section_code: "2L" }),
    ]

    const groups = groupSectionsByType(sections)

    assert.deepEqual(
      groups.map((group) => group.typeKey),
      ["L", "LB", "R"]
    )
    assert.deepEqual(
      groups[0].sections.map((section) => [section.section_code, section.id]),
      [
        ["1L", 2],
        ["1L", 5],
        ["2L", 4],
        ["10L", 3],
      ]
    )
    assert.deepEqual(
      groups[1].sections.map((section) => section.section_code),
      ["1LB", "2LB", "10LB"]
    )
    assert.deepEqual(
      groups[2].sections.map((section) => section.section_code),
      ["1R", "2R"]
    )
  })
})

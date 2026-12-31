import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  formatTerm,
  groupRegisteredCoursesByTerm,
  resolveRegisteredTerm,
  selectedCourseId,
  templateItemsFromCourse,
} from "./functions"
import { formatScheduleTime, scheduleDays } from "./functions"
import {
  assessmentWeights,
  courseOutlineTopics,
  coursePrerequisites,
  extraSyllabusSections,
  shortCourseDescription,
} from "./syllabus"
import type { ScheduleItem, StudentSchedule } from "./types"

describe("course syllabus", () => {
  it("hides the syllabus instructor field without hiding other text", () => {
    const sections = [
      {
        title: "General Course Information",
        entries: [
          "Course instructor(s): Jessica Neafie",
          "School: SSH",
          "Consult the course instructor before class.",
        ],
      },
    ]
    assert.deepEqual(extraSyllabusSections(sections)[0].entries, [
      "School: SSH",
      "Consult the course instructor before class.",
    ])
    assert.equal(sections[0].entries[0], "Course instructor(s): Jessica Neafie")
  })

  it("groups extra syllabus text and leaves grading scales and mappings in the original", () => {
    const groups = extraSyllabusSections([
      { title: "Course Expectations", entries: ["Attend labs."] },
      {
        title: "Academic Integrity Statement",
        entries: ["Cite your sources."],
      },
      {
        title: "Key Books and Learning Materials",
        entries: ["Course textbook"],
      },
      { title: "Course Learning Outcomes (CLOs)", entries: ["Write a proof."] },
      { title: "Grading", entries: ["A = 95–100"] },
      {
        title: "Mapping of Major Core and Elective Courses",
        entries: ["Formal mapping"],
      },
    ])
    assert.deepEqual(
      groups.map(({ title }) => title),
      ["Materials", "Course policies", "Learning outcomes"]
    )
    assert.deepEqual(groups[1].entries, ["Attend labs.", "Cite your sources."])
  })

  it("extracts course topics even when a session has no outcome references", () => {
    assert.deepEqual(
      courseOutlineTopics([
        "Session Number Theme (Key Topic) Course Learning Outcomes (Reference #) 1 Logic and proof 1, 2 2 Fall break 3 Graph Theory 3",
      ]),
      ["Logic and proof", "Fall break", "Graph Theory"]
    )
  })

  it("keeps prerequisite conditions from either syllabus section", () => {
    assert.deepEqual(
      coursePrerequisites([
        {
          title: "General Course Information",
          entries: [
            "Course Type: Elective",
            "Pre-requisites: MATH 101 or MATH 102",
          ],
        },
        {
          title: "Course Requisites",
          entries: [
            "Conditions of Enrollment: Pre-requisites (if applicable): CSCI 151 (C- and above) Co-requisites (if applicable): CSCI 152 Anti-requisites (if applicable): CSCI 153",
          ],
        },
      ]),
      ["MATH 101 or MATH 102", "CSCI 151 (C- and above)"]
    )
  })

  it("skips an introductory question and keeps a short description", () => {
    assert.equal(
      shortCourseDescription(
        "What makes us human? The course introduces anthropology. It compares four fields. It also covers fieldwork.",
        2
      ),
      "The course introduces anthropology. It compares four fields."
    )
  })

  it("keeps percentages inside labels and uses the published assessment weights", () => {
    assert.deepEqual(
      assessmentWeights([
        "Assessment Methods Weighting Quizzes (7.5% each) 30% Homework/Assignments (5% each) 30% Final Exam 40% Total weighting 100%",
      ]),
      [
        { label: "Quizzes (7.5% each)", weight: "30%" },
        { label: "Homework/Assignments (5% each)", weight: "30%" },
        { label: "Final Exam", weight: "40%" },
      ]
    )
  })

  it("keeps Pass/Fail rows without counting them toward the percentage total", () => {
    assert.deepEqual(
      assessmentWeights([
        "Assessment Methods Weighting Assignments & Exercises 50% Final Exam (no Essay/Paper) 15% Midterm/Quiz/Engagement/F2F 15% Presentation 20% Supplemental Problem Sets Pass/Fail Total weighting 100%",
      ]),
      [
        { label: "Assignments & Exercises", weight: "50%" },
        { label: "Final Exam (no Essay/Paper)", weight: "15%" },
        { label: "Midterm/Quiz/Engagement/F2F", weight: "15%" },
        { label: "Presentation", weight: "20%" },
        { label: "Supplemental Problem Sets", weight: "Pass/Fail" },
      ]
    )
  })

  it("leaves ambiguous assessment text unstructured", () => {
    assert.equal(
      assessmentWeights([
        "Assessment Methods Weighting Exam 40% Project 40% Total weighting 100%",
      ]),
      null
    )
  })
})

describe("course selection", () => {
  const courses = [{ id: 11 }, { id: 22 }]

  it("keeps a valid requested course", () => {
    assert.equal(selectedCourseId(courses, 22), 22)
  })

  it("falls back to the first course for stale and missing ids", () => {
    assert.equal(selectedCourseId(courses, 99), 11)
    assert.equal(selectedCourseId(courses, undefined), 11)
  })

  it("returns null for an empty workspace", () => {
    assert.equal(selectedCourseId([], 11), null)
  })
})

function item(
  courseCode: string,
  startHour: number,
  startMinute = 0
): ScheduleItem {
  return {
    course_code: courseCode,
    label: "Lecture",
    title: courseCode,
    info: "",
    teacher: "Professor",
    cab: "C3",
    time: {
      start: { hh: startHour, mm: startMinute },
      end: { hh: startHour + 1, mm: startMinute },
    },
  }
}

describe("registered schedule", () => {
  it("deduplicates and orders each day without dropping empty days", () => {
    const late = item("CS 202", 14)
    const early = item("MATH 101", 9, 30)
    const schedule = {
      term_label: "Fall 2026",
      term_value: "825",
      last_synced_at: null,
      schedule: {
        data: [[late, early, late], [], [], [], [], []],
        preferences: { classes: [], colors: {} },
      },
    } satisfies StudentSchedule

    const days = scheduleDays(schedule)
    assert.equal(days.length, 6)
    assert.deepEqual(
      days[0]?.items.map((entry) => entry.course_code),
      ["MATH 101", "CS 202"]
    )
    assert.deepEqual(days[1], { label: "Tuesday", items: [] })
  })

  it("formats times with leading zeroes", () => {
    assert.equal(formatScheduleTime(item("CS 101", 9, 5)), "09:05–10:05")
  })
})

describe("shared course templates", () => {
  it("contains assignment structure but never personal scores", () => {
    const course = {
      items: [
        {
          item_name: "Midterm",
          total_weight_pct: 30,
          obtained_score: 18,
          max_score: 20,
        },
      ],
    }
    const result = templateItemsFromCourse(course)

    assert.deepEqual(result, [{ item_name: "Midterm", total_weight_pct: 30 }])
    assert.equal("obtained_score" in (result[0] ?? {}), false)
    assert.equal("max_score" in (result[0] ?? {}), false)
  })
})

describe("formatTerm", () => {
  it("renders every known shape as 'Season Year'", () => {
    for (const raw of ["FA2026", "FALL 2026", "2026 Fall", "fall 2026"]) {
      assert.equal(formatTerm(raw), "Fall 2026")
    }
    assert.equal(formatTerm("SP2024"), "Spring 2024")
  })

  it("leaves unrecognised values as they came", () => {
    assert.equal(formatTerm("Other"), "Other")
    assert.equal(formatTerm(null), "")
  })
})

describe("registered course terms", () => {
  function registered(termId: string | null, term: string | null) {
    return { course: { catalog_term_id: termId, term } }
  }

  it("groups by term id and puts the newest term first", () => {
    const fall = registered("825", "Fall 2026")
    const spring = registered("826", "Spring 2027")
    const groups = groupRegisteredCoursesByTerm([
      fall,
      spring,
      registered("825", "Fall 2026"),
    ])

    assert.deepEqual(
      groups.map((group) => [group.value, group.label, group.courses.length]),
      [
        ["826", "Spring 2027", 1],
        ["825", "Fall 2026", 2],
      ]
    )
  })

  it("matches a legacy row without a term id to the same label", () => {
    const groups = groupRegisteredCoursesByTerm([
      registered(null, "Fall 2026"),
      registered("825", "Fall 2026"),
      registered("826", "Spring 2027"),
    ])

    assert.deepEqual(
      groups.map((group) => [group.value, group.courses.length]),
      [
        ["826", 1],
        ["825", 2],
      ]
    )
  })

  it("keeps unassigned legacy courses available in a final group", () => {
    const groups = groupRegisteredCoursesByTerm([
      registered(null, null),
      registered("825", "Fall 2026"),
    ])

    assert.deepEqual(
      groups.map((group) => group.label),
      ["Fall 2026", "Other courses"]
    )
  })

  it("prefers an explicit term, then the last synced term, then the newest", () => {
    const groups = groupRegisteredCoursesByTerm([
      registered("825", "Fall 2026"),
      registered("826", "Spring 2027"),
    ])

    assert.equal(resolveRegisteredTerm(groups, "825", "826")?.value, "825")
    assert.equal(resolveRegisteredTerm(groups, undefined, "825")?.value, "825")
    assert.equal(resolveRegisteredTerm(groups, undefined, "999")?.value, "826")
    assert.equal(resolveRegisteredTerm(groups, undefined, null)?.value, "826")
    assert.equal(resolveRegisteredTerm([], undefined, null), null)
  })
})

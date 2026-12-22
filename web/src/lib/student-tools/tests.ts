import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { STUDENT_TOOLS } from "./constants.ts"
import { findStudentTools } from "./functions.ts"

const names = (q: string) => findStudentTools(q).map((tool) => tool.name)

describe("student tool search", () => {
  it("combines keywords and names across a multiword query", () => {
    const planners = ["Course Planner", "sabaq", "crashed.nu"]
    for (const query of [
      "Schedule planner",
      "course planner",
      "schedule builder",
      "class schedule",
      "course builder",
    ]) {
      assert.deepEqual(names(query), planners, query)
    }
    assert.deepEqual(names("registration practice"), ["Dormy"])
    assert.deepEqual(names("MOE Syllabi Database"), ["MOE Syllabi"])
    assert.deepEqual(names("seat availability"), ["SeatWatch"])
  })

  it("matches the features that distinguish the tools", () => {
    assert.deepEqual(names("prerequisites"), ["Course Planner", "sabaq"])
    assert.deepEqual(names("corequisites credits"), ["Course Planner", "sabaq"])
    assert.deepEqual(names("schedule generator"), ["sabaq"])
    assert.deepEqual(names("compare sections"), ["sabaq"])
    assert.deepEqual(names("course catalog"), ["sabaq"])
    assert.deepEqual(names("compare instructors"), ["sabaq"])
    assert.deepEqual(names("schedule gaps"), ["sabaq"])
    assert.deepEqual(names("conflict-free schedule"), ["sabaq"])
    assert.deepEqual(names("registrar sync"), ["crashed.nu"])
    assert.deepEqual(names("registrar simulator"), ["Dormy"])
    assert.deepEqual(names("SG MOE syllabus"), ["MOE Syllabi"])
    assert.deepEqual(names("registration history"), ["SeatWatch"])
  })

  it("matches both priority tools but only SeatWatch for Telegram alerts", () => {
    assert.deepEqual(names("registration priorities"), ["sabaq", "SeatWatch"])
    for (const query of [
      "registration round",
      "seat alerts",
      "Telegram bot",
      "section notifications",
    ]) {
      assert.deepEqual(names(query), ["SeatWatch"], query)
    }
  })

  it("matches the available schedule export formats", () => {
    for (const query of [
      "iCal export",
      ".ics",
      "calendar export",
      "iCalendar",
    ]) {
      assert.deepEqual(names(query), ["sabaq", "crashed.nu"], query)
    }
    assert.deepEqual(names("Google Calendar export"), ["sabaq"])
    assert.deepEqual(names("PNG schedule"), ["sabaq"])
    assert.deepEqual(names("image export"), ["sabaq"])
    assert.deepEqual(names("PDF schedule"), ["crashed.nu"])
    assert.deepEqual(names("TXT export"), ["crashed.nu"])
    assert.deepEqual(names("print schedule"), ["crashed.nu"])
  })

  it("finds every tool by name and lists all for student tools", () => {
    for (const tool of STUDENT_TOOLS) {
      assert.ok(names(tool.name).includes(tool.name))
    }
    assert.deepEqual(findStudentTools("Student tools"), STUDENT_TOOLS)
  })

  it("requires every term and ignores empty or accidental partial matches", () => {
    for (const query of ["", "?!", "plan", "schedule exam", "CS 101"]) {
      assert.deepEqual(names(query), [])
    }
  })
})

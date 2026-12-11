import assert from "node:assert/strict"
import test, { describe, it } from "node:test"
import type { Event } from "./types"
import {
  eventActions,
  eventDateParts,
  eventGoogleCalendarUrl,
  eventPolicyLabel,
  formatEventDate,
  formatEventDateRange,
  formatEventDateValue,
  formatEventDay,
  formatEventTime,
  getEventTiming,
} from "./functions"

describe("event Google Calendar link", () => {
  it("uses UTC instants and preserves the event details", () => {
    const url = new URL(
      eventGoogleCalendarUrl({
        name: "Open day & Q&A",
        start_datetime: "2026-08-10T15:30:00+05:00",
        end_datetime: "2026-08-10T17:00:00+05:00",
        place: "Block C, room 101",
        description: "Bring your student ID",
      })
    )

    assert.equal(url.origin, "https://calendar.google.com")
    assert.equal(url.searchParams.get("text"), "Open day & Q&A")
    assert.equal(
      url.searchParams.get("dates"),
      "20260810T103000Z/20260810T120000Z"
    )
    assert.equal(url.searchParams.get("location"), "Block C, room 101")
    assert.equal(url.searchParams.get("details"), "Bring your student ID")
  })
})

const NOW = Date.parse("2026-07-27T12:00:00.000Z")

test("presents an upcoming event with a compact countdown", () => {
  assert.deepEqual(
    getEventTiming("2026-07-29T15:00:00.000Z", "2026-07-29T17:00:00.000Z", NOW),
    { kind: "upcoming", label: "Starts in", detail: "2d 3h" }
  )
})

test("presents an event as ongoing until its end", () => {
  assert.deepEqual(
    getEventTiming("2026-07-27T11:30:00.000Z", "2026-07-27T13:15:00.000Z", NOW),
    { kind: "ongoing", label: "Happening now", detail: "1h 15m left" }
  )
})

test("presents a finished event relative to its end", () => {
  assert.deepEqual(
    getEventTiming("2026-07-27T08:00:00.000Z", "2026-07-27T10:00:00.000Z", NOW),
    { kind: "finished", label: "Finished", detail: "Ended 2h ago" }
  )
})

test("uses readable registration policy labels", () => {
  assert.equal(eventPolicyLabel("open"), "Open entry")
  assert.equal(eventPolicyLabel("registration"), "Registration required")
})

test("formats a campus date range in 24-hour campus time", () => {
  assert.equal(
    formatEventDateRange(
      "2026-12-11T18:00:00+05:00",
      "2026-12-11T20:00:00+05:00",
      NOW
    ),
    "Fri 11 Dec, 18:00–20:00"
  )
  assert.equal(
    formatEventDateRange(
      "2027-12-11T18:00:00+05:00",
      "2027-12-11T20:00:00+05:00",
      NOW
    ),
    "Sat 11 Dec 2027, 18:00–20:00"
  )
  assert.equal(
    formatEventDateRange(
      "2026-12-12T18:00:00+05:00",
      "2026-12-14T20:00:00+05:00",
      NOW
    ),
    "12 Dec, 18:00 – 14 Dec"
  )
  assert.equal(
    formatEventDateRange(
      "2026-09-30T10:00:00+05:00",
      "2026-10-02T22:00:00+05:00",
      NOW
    ),
    "30 Sep, 10:00 – 2 Oct"
  )
  assert.equal(
    formatEventDateRange(
      "2027-09-30T10:00:00+05:00",
      "2027-10-02T22:00:00+05:00",
      NOW
    ),
    "30 Sep, 10:00 – 2 Oct 2027"
  )
  assert.equal(
    formatEventDateRange(
      "2026-12-30T10:00:00+05:00",
      "2027-01-02T22:00:00+05:00",
      NOW
    ),
    "30 Dec 2026, 10:00 – 2 Jan 2027"
  )
})

test("reads the campus day, not the UTC day", () => {
  // 23:30 UTC is already the next morning in Almaty.
  assert.equal(formatEventDate("2026-12-11T23:30:00Z"), "12 Dec 2026")
  assert.equal(formatEventDay("2026-12-11T23:30:00Z"), "Sat 12 Dec")
  assert.equal(formatEventTime("2026-12-11T23:30:00Z"), "04:30")
  assert.deepEqual(eventDateParts("2026-12-11T23:30:00Z"), {
    day: "12",
    month: "Dec",
  })
  assert.equal(formatEventDateValue("2026-12-12"), "12 Dec 2026")
})

describe("what an event's dialog offers", () => {
  const upcoming = getEventTiming(
    "2026-07-29T15:00:00.000Z",
    "2026-07-29T17:00:00.000Z",
    NOW
  )
  const finished = getEventTiming(
    "2026-07-27T08:00:00.000Z",
    "2026-07-27T10:00:00.000Z",
    NOW
  )
  type Shown = Pick<Event, "policy" | "status" | "type" | "registration_link">
  const event = (overrides: Partial<Shown>): Shown => ({
    policy: "open",
    status: "approved",
    type: "social",
    registration_link: null,
    ...overrides,
  })

  it("offers attending and the calendar on an approved open event", () => {
    assert.deepEqual(eventActions(event({}), upcoming), {
      attend: true,
      registerAt: null,
      calendar: true,
    })
  })

  it("offers the organiser's registration link instead of attending", () => {
    assert.deepEqual(
      eventActions(
        event({
          policy: "registration",
          registration_link: "https://x.test/r",
        }),
        upcoming
      ),
      { attend: false, registerAt: "https://x.test/r", calendar: true }
    )
  })

  it("offers nothing once the event is over", () => {
    assert.deepEqual(eventActions(event({}), finished), {
      attend: false,
      registerAt: null,
      calendar: false,
    })
  })

  it("does not take attendance on an event that is not approved", () => {
    for (const status of ["pending", "rejected", "cancelled"] as const) {
      assert.equal(eventActions(event({ status }), upcoming).attend, false)
    }
  })

  it("treats a recruitment as a deadline, not something to attend or diarise", () => {
    assert.deepEqual(eventActions(event({ type: "recruitment" }), upcoming), {
      attend: false,
      registerAt: null,
      calendar: false,
    })
  })
})

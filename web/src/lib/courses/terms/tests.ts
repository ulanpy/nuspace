import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { sortTermsNewestFirst } from "./functions"

describe("term order", () => {
  it("puts the newest term first, by year then season", () => {
    assert.deepEqual(
      sortTermsNewestFirst(["FA2023", "SP2024", "FA2025", "SU2024", "SP2025"]),
      ["FA2025", "SP2025", "SU2024", "SP2024", "FA2023"]
    )
  })

  it("puts unrecognised codes last and does not mutate the input", () => {
    const input = ["Other", "SP2024", "FA2023"]
    assert.deepEqual(sortTermsNewestFirst(input), ["SP2024", "FA2023", "Other"])
    assert.deepEqual(input, ["Other", "SP2024", "FA2023"])
  })
})

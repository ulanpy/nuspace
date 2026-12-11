import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { MAX_BIO, MAX_LINKS } from "./constants"
import {
  handleSchema,
  isHttpUrl,
  profileAddress,
  profileBioSchema,
  profileLinksSchema,
} from "./functions"

describe("handleSchema", () => {
  const accepts = (value: string) => handleSchema().safeParse(value).success

  it("accepts a slug-shaped handle", () => {
    assert.equal(accepts("aigerim-b"), true)
    assert.equal(accepts("ab1"), true)
  })

  it("refuses what the slug rules refuse", () => {
    for (const handle of [
      "Aigerim",
      "aigerim_b",
      "-aigerim",
      "ai",
      "a".repeat(51),
    ]) {
      assert.equal(accepts(handle), false, handle)
    }
  })

  it("refuses a reserved slug", () => {
    assert.equal(accepts("settings"), false)
  })

  it("refuses the my host's own words", () => {
    for (const handle of [
      "account",
      "pages",
      "profile",
      "people",
      "discover",
      "create",
      "p",
      "t",
      "u",
    ]) {
      assert.equal(accepts(handle), false, handle)
    }
  })
})

describe("profileBioSchema", () => {
  it("accepts up to 500 trimmed chars and rejects over 500", () => {
    assert.equal(profileBioSchema().safeParse("  Builder  ").success, true)
    assert.equal(
      profileBioSchema().safeParse("x".repeat(MAX_BIO)).success,
      true
    )
    assert.equal(
      profileBioSchema().safeParse("x".repeat(MAX_BIO + 1)).success,
      false
    )
  })
})

describe("profileLinksSchema", () => {
  it("accepts up to 10 http/https links and rejects invalid schemes or counts", () => {
    assert.equal(isHttpUrl("https://github.com/aigerb"), true)
    assert.equal(isHttpUrl("http://aigerb.dev"), true)
    assert.equal(isHttpUrl("javascript:alert(1)"), false)
    assert.equal(isHttpUrl("ftp://aigerb.dev"), false)

    const valid = Array.from({ length: MAX_LINKS }, (_, i) => ({
      label: `Link ${i + 1}`,
      url: `https://example.com/${i}`,
    }))
    assert.equal(profileLinksSchema().safeParse(valid).success, true)
    assert.equal(
      profileLinksSchema().safeParse([
        ...valid,
        { label: "Extra", url: "https://example.com/11" },
      ]).success,
      false
    )
    assert.equal(
      profileLinksSchema().safeParse([
        { label: "Bad", url: "javascript:alert(1)" },
      ]).success,
      false
    )
    assert.equal(
      profileLinksSchema().safeParse([
        { label: "   ", url: "https://example.com" },
      ]).success,
      false
    )
  })
})

describe("profileAddress", () => {
  it("names the my host of the environment the viewer is in", () => {
    assert.equal(
      profileAddress("aigerim-b", "my.nuspace.kz"),
      "my.nuspace.kz/u/aigerim-b"
    )
    assert.equal(
      profileAddress("aigerim-b", "my_staging.nuspace.kz"),
      "my_staging.nuspace.kz/u/aigerim-b"
    )
    assert.equal(
      profileAddress("aigerim-b", "my.localhost"),
      "my.localhost/u/aigerim-b"
    )
  })

  it("names production from an unknown host", () => {
    assert.equal(
      profileAddress("aigerim-b", "example.com"),
      "my.nuspace.kz/u/aigerim-b"
    )
  })
})

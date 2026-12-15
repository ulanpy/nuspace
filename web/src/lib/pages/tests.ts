import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { isPageAdminSort, isPageSort } from "./constants"
import {
  adminPageActions,
  applyOptimisticVote,
  hasNonEmptyContent,
  isPageRevisionConflict,
  mergeUniqueNonEmptyPages,
  pageAddress,
  pageListSortParams,
  pageOwnership,
  pageStats,
  savedPageSortParam,
  patchInfinitePageList,
  patchProfilePageList,
  sortingToSearch,
  suggestAvailableSlugs,
} from "./functions"
import { ApiError } from "@/api/client"
import { apiErrorMessage } from "@/api/errors"
import type { Page } from "./types"

/** Nobody's permissions. The ownership answer must not depend on these. */
const NO_PERMISSIONS: Page["permissions"] = {
  can_edit: false,
  can_delete: false,
  can_view_attendees: false,
  can_share_access: false,
  can_change_owner: false,
  can_manage_admins: false,
  can_view_admin_link: false,
  editable_fields: [],
}

/**
 * A complete, cast-free `PageResponse`.
 *
 * Typed against the generated schema on purpose: `schema.d.ts` is regenerated
 * from the backend, and a fixture built with `as unknown as Page` would keep
 * passing after a field the function reads was renamed or dropped. The two
 * fields this test is actually about — `owner` and `owner_user` — are separate
 * in the type and the API is free to disagree about them, which is the whole
 * reason `pageOwnership` exists.
 */
const pageWith = (owner: string | null, ownerUserSub?: string): Page => ({
  id: 1,
  name: "Robotics Club",
  visibility: "internal",
  slug: "robotics-club",
  page_content: {},
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  owner,
  owner_user:
    ownerUserSub === undefined
      ? null
      : { sub: ownerUserSub, name: "Ada", surname: "L", picture: "" },
  media: [],
  permissions: NO_PERMISSIONS,
  vote_score: 0,
  revision: 1,
  my_vote: 0,
  is_saved: false,
})

describe("pageOwnership", () => {
  const ME = "me"

  it("reads the owner FK", () => {
    assert.equal(pageOwnership(pageWith(ME), ME), "owner")
  })

  it("calls a page you do not own admin, because its list was already filtered", () => {
    // `/pages/mine` only ever returns pages you own or administer, so "not the
    // owner" is "admin" there. This is not a general "does this viewer
    // administer it" check and must not be used as one.
    assert.equal(pageOwnership(pageWith("someone-else"), ME), "admin")
  })

  it("treats an ownerless page as not yours", () => {
    // `owner` is `ON DELETE SET NULL`, so a page can have no owner at all.
    // `page.owner === me` is false and this must not throw.
    assert.equal(pageOwnership(pageWith(null), ME), "admin")
  })

  it("ignores owner_user when the FK disagrees", () => {
    // The regression this helper exists for. Reading `owner_user.sub` here
    // would say "owner" on all three of these, and the FK is the truth —
    // `backend/modules/pages/policy.py:26-28` compares `page.owner` and says
    // why, since the relationship is None on an ownerless page.
    assert.equal(pageOwnership(pageWith(null, ME), ME), "admin")
    assert.equal(pageOwnership(pageWith("someone-else", ME), ME), "admin")
    assert.equal(pageOwnership(pageWith(ME, "someone-else"), ME), "owner")
  })
})

describe("adminPageActions", () => {
  const OTHER = { isSelf: false, isOwner: false }
  const SELF = { isSelf: true, isOwner: false }
  const OWNER = { isSelf: false, isOwner: true }

  it("lets an owner or site admin manage other admins", () => {
    assert.deepEqual(adminPageActions(OTHER, true), {
      canManage: true,
      canLeave: false,
    })
  })

  it("hides the owner row's controls even from an owner", () => {
    assert.deepEqual(adminPageActions(OWNER, true), {
      canManage: false,
      canLeave: false,
    })
  })

  it("offers leave on your own row instead of remove", () => {
    assert.deepEqual(adminPageActions(SELF, false), {
      canManage: false,
      canLeave: true,
    })
    // can_manage_admins is true for a site admin who is also an admin row;
    // you still may not remove yourself.
    assert.deepEqual(adminPageActions(SELF, true), {
      canManage: false,
      canLeave: true,
    })
  })

  it("shows a page admin nothing on anyone else's row", () => {
    assert.deepEqual(adminPageActions(OTHER, false), {
      canManage: false,
      canLeave: false,
    })
  })
})

describe("sortingToSearch", () => {
  it("turns a column click into the route's sort and order", () => {
    assert.deepEqual(
      sortingToSearch([{ id: "name", desc: true }], isPageSort),
      {
        sort: "name",
        order: "desc",
      }
    )
    assert.deepEqual(
      sortingToSearch([{ id: "visibility", desc: false }], isPageSort),
      {
        sort: "visibility",
        order: "asc",
      }
    )
  })

  it("clears the sort when the table asks for none", () => {
    // react-table's third click on an already-sorted column clears it. Writing
    // `sort: undefined, order: undefined` is what removes both from the URL —
    // returning the previous sort here would leave the chevron cycling forever.
    assert.deepEqual(sortingToSearch([], isPageSort), {
      sort: undefined,
      order: undefined,
    })
  })

  it("drops a column the API cannot sort by", () => {
    // A renamed column, or a URL someone edited. `validateSearch` would reject
    // it on the next read, but the table would flicker first.
    assert.deepEqual(
      sortingToSearch([{ id: "slug", desc: false }], isPageSort),
      {
        sort: undefined,
        order: undefined,
      }
    )
  })

  it("keeps only the first column, because the backend sorts by one", () => {
    assert.deepEqual(
      sortingToSearch(
        [
          { id: "name", desc: false },
          { id: "visibility", desc: true },
        ],
        isPageSort
      ),
      { sort: "name", order: "asc" }
    )
  })

  it("reads the admins table through the admins whitelist, not the pages one", () => {
    // "visibility" is a valid page sort and an invalid admin sort, so passing
    // the wrong guard is a type error at the call site but a wrong URL at
    // runtime if the two lists ever get mixed up.
    assert.deepEqual(
      sortingToSearch([{ id: "name", desc: true }], isPageAdminSort),
      {
        sort: "name",
        order: "desc",
      }
    )
    assert.deepEqual(
      sortingToSearch([{ id: "visibility", desc: true }], isPageAdminSort),
      { sort: undefined, order: undefined }
    )
  })
})

describe("pageStats", () => {
  it("splits the viewer's Pages into owned and administered", () => {
    assert.deepEqual(pageStats({ owned: 3, total: 8 }), {
      owned: 3,
      administered: 5,
      remaining: 97,
    })
  })

  it("never reports a negative number of pages left", () => {
    assert.equal(pageStats({ owned: 120, total: 120 }).remaining, 0)
  })

  it("is all zeros before any Page exists", () => {
    assert.deepEqual(pageStats({ owned: 0, total: 0 }), {
      owned: 0,
      administered: 0,
      remaining: 100,
    })
  })
})

describe("pageAddress", () => {
  it("names the Page at my.<host>/p/<slug> in the visitor's environment", () => {
    assert.equal(
      pageAddress("chess-club", "nuspace.kz"),
      "my.nuspace.kz/p/chess-club"
    )
    assert.equal(
      pageAddress("chess-club", "my_staging.nuspace.kz"),
      "my_staging.nuspace.kz/p/chess-club"
    )
    assert.equal(
      pageAddress("chess-club", "my.localhost"),
      "my.localhost/p/chess-club"
    )
  })

  it("falls back to production on a host outside the table", () => {
    assert.equal(
      pageAddress("chess-club", "127.0.0.1"),
      "my.nuspace.kz/p/chess-club"
    )
  })
})

describe("suggestAvailableSlugs", () => {
  it("suggests <handle>-<slug> and <slug>-2 on collision", () => {
    assert.deepEqual(suggestAvailableSlugs("cv", "aigerb"), [
      "aigerb-cv",
      "cv-2",
    ])
  })

  it("skips already-taken or reserved candidates", () => {
    assert.deepEqual(
      suggestAvailableSlugs("cv", "aigerb", new Set(["aigerb-cv"])),
      ["cv-2"]
    )
  })

  it("avoids doubling handle prefix", () => {
    assert.deepEqual(suggestAvailableSlugs("aigerb-cv", "aigerb"), [
      "aigerb-cv-2",
    ])
  })
})

describe("mergeUniqueNonEmptyPages", () => {
  it("deduplicates by id and omits empty-design Pages", () => {
    const empty = pageWith("me")
    const filledMine = {
      ...pageWith("me"),
      id: 2,
      slug: "filled-mine",
      page_content: { content: [{ type: "Heading", props: { text: "Hi" } }] },
    }
    const filledDup = { ...filledMine }
    const filledOther = {
      ...pageWith("other"),
      id: 3,
      slug: "filled-other",
      page_content: { content: [{ type: "Text", props: { text: "Body" } }] },
    }
    assert.equal(hasNonEmptyContent(empty.page_content), false)
    assert.equal(hasNonEmptyContent(filledMine.page_content), true)
    assert.deepEqual(
      mergeUniqueNonEmptyPages([empty, filledMine], [filledDup, filledOther]).map(
        (p) => p.slug
      ),
      ["filled-mine", "filled-other"]
    )
  })
})

describe("page engagement optimistic helpers", () => {
  it("computes optimistic vote score deltas across switches and clears", () => {
    const base = pageWith("me")
    const upvoted = applyOptimisticVote(base, 1)
    assert.equal(upvoted.my_vote, 1)
    assert.equal(upvoted.vote_score, 1)

    const switched = applyOptimisticVote(upvoted, -1)
    assert.equal(switched.my_vote, -1)
    assert.equal(switched.vote_score, -1)

    const cleared = applyOptimisticVote(switched, 0)
    assert.equal(cleared.my_vote, 0)
    assert.equal(cleared.vote_score, 0)
  })

  it("patches matching slug in place across infinite lists, profiles, and details", () => {
    const first = pageWith("me")
    const second = { ...pageWith("other"), id: 2, slug: "chess-club" }
    const infinite = {
      pageParams: [1],
      pages: [
        {
          items: [first, second],
          total: 2,
          page: 1,
          size: 20,
          total_pages: 1,
          has_next: false,
        },
      ],
    }

    const patchedInfinite = patchInfinitePageList(
      infinite,
      "chess-club",
      (item) => ({ ...item, is_saved: true, vote_score: 5, my_vote: 1 })
    )

    assert.deepEqual(
      patchedInfinite.pages[0].items?.map((p) => p.slug),
      ["robotics-club", "chess-club"]
    )
    assert.equal(patchedInfinite.pages[0].items?.[0].is_saved, false)
    assert.equal(patchedInfinite.pages[0].items?.[1].is_saved, true)
    assert.equal(patchedInfinite.pages[0].items?.[1].vote_score, 5)

    const profile = {
      handle: "ada",
      name: "Ada",
      surname: "L",
      bio: null,
      links: [],
      picture: null,
      banner: null,
      can_edit: false,
      is_private: false,
      pages: [
        {
          id: 2,
          slug: "chess-club",
          name: "Chess Club",
          visibility: "public" as const,
          updated_at: "2026-01-01T00:00:00Z",
          vote_score: 0,
          my_vote: 0 as const,
          is_saved: false,
        },
      ],
    }
    const patchedProfile = patchProfilePageList(
      profile,
      "chess-club",
      (item) => ({ ...item, is_saved: true })
    )
    assert.equal(patchedProfile.pages?.[0].is_saved, true)
  })
})

describe("pageListSortParams", () => {
  it("maps each sort word to the API's sort and order", () => {
    assert.deepEqual(pageListSortParams("votes"), {
      sort: "vote_score",
      order: "desc",
    })
    assert.deepEqual(pageListSortParams("updated"), {
      sort: "updated_at",
      order: "desc",
    })
    assert.deepEqual(pageListSortParams("newest"), {
      sort: "created_at",
      order: "desc",
    })
    assert.deepEqual(pageListSortParams("name"), { sort: "name", order: "asc" })
  })

  it("sends nothing for the default (undefined), so the server decides", () => {
    assert.deepEqual(pageListSortParams(undefined), {})
  })
})

describe("savedPageSortParam", () => {
  it("maps the Saved tab's two orders", () => {
    assert.equal(savedPageSortParam("saved"), "saved_at")
    assert.equal(savedPageSortParam("name"), "name")
    assert.equal(savedPageSortParam(undefined), undefined)
  })
})

describe("isPageRevisionConflict", () => {
  const conflict = new ApiError(409, {
    detail: {
      code: "page_revision_conflict",
      message: "This Page was changed elsewhere. Reload to see the latest version.",
      current_revision: 4,
    },
  })

  it("recognises the revision 409", () => {
    assert.equal(isPageRevisionConflict(conflict), true)
  })

  it("shows the server's message to the user", () => {
    assert.equal(
      apiErrorMessage(conflict, "fallback"),
      "This Page was changed elsewhere. Reload to see the latest version."
    )
  })

  it("is not fooled by the taken-slug 409 or other failures", () => {
    assert.equal(
      isPageRevisionConflict(new ApiError(409, { detail: "That handle is already taken." })),
      false
    )
    assert.equal(
      isPageRevisionConflict(new ApiError(403, { detail: { code: "page_revision_conflict" } })),
      false
    )
    assert.equal(isPageRevisionConflict(new Error("boom")), false)
  })
})

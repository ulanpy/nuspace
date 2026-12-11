# ADR 0012: Unified `my` Host, Global `/p/<slug>`, and Structured Profiles

## Status

Accepted

## Context

Nuspace 2.0 previously split user identity (`my.nuspace.kz`) from user- and org-authored Pages (`pages.nuspace.kz/<slug>`), and modeled each user's profile as a second Puck-authored page (`users.profile_content`) that defaulted to `private` with a nullable `handle`. In practice, every Page is authored by a person, maintaining a separate host for Pages fragmented discovery and page creation, and requiring users to build a Puck layout and manually pick a handle before appearing in the directory left most accounts invisible.

## Decision

1. **Consolidate `pages.nuspace.kz` into `my.nuspace.kz` (four hosts total).** Nuspace serves four hosts: `nuspace.kz`, `courses.nuspace.kz`, `events.nuspace.kz`, and `my.nuspace.kz`. Discover lives at `my.nuspace.kz/` with a People / Pages switcher (defaulting to People). Search URLs, OG previews, and admin-invite links point to `my.nuspace.kz/p/<slug>`.
2. **Keep Page slugs in one global namespace at `my.nuspace.kz/p/<slug>`.** Pages remain decoupled from their owner's handle so ownership transfers (`PATCH /pages/{slug}/owner`) and handle renames never break published links, and clubs/organizations keep clean vanity URLs. Slug collisions on generic names (e.g. `cv`) are handled by suggesting `<handle>-<slug>` or a numeric suffix on creation.
3. **Replace Puck-authored profile pages with structured Profiles defaulting to `internal` and mandatory handles.** `users.profile_content` is dropped in favor of structured `bio` and `links` alongside `profile_picture` and `profile_banner`, rendered inside the `my` Site Shell at `my.nuspace.kz/u/<handle>` together with the person's owned Pages (filtered by `visible_to`). Every account receives an auto-generated unique handle from its `@nu.edu.kz` email prefix (with `-nu` / numeric collision fallbacks and a DB `CHECK` constraint), and defaults to `internal` ("Members only"). Profile visibility and Page visibility remain strictly independent and enforced by `visible_to` (ADR 0011).

## Considered Options

- **Owner-scoped Page URLs (`my.nuspace.kz/u/<handle>/p/<slug>` or `/u/<handle>/<slug>`).** Rejected: avoids generic slug collisions, but couples club/org URLs to a single student's personal handle and breaks published links whenever a handle changes (no redirects are kept) or ownership transfers.
- **Slug + ID Page URLs (`my.nuspace.kz/p/<slug>-<id>`).** Rejected: avoids collisions while staying owner-independent, but sacrifices memorable vanity URLs for clubs and personal pages.
- **Keep `users.handle` nullable and `profile_visibility` defaulting to `private`.** Rejected: a person with no handle has no Profile URL and cannot be linked or listed under the `internal` ("Members only") default. Hiding a Profile is now expressed solely through `profile_visibility = private`.
- **Keep Puck-authored profile pages at `/u/<handle>`.** Rejected: most students only need a consistent identity card (picture, banner, bio, links, and owned Pages); anyone wanting a custom Puck layout can create a Page at `/p/<slug>` (including `/p/<handle>`).

## Consequences

- `pages.nuspace.kz` is removed from `ROUTE_TABLE`, the launcher, 404 pages, nginx, OG routing, and `service_origin`.
- A one-time migration backfills non-null handles for all existing users, flips existing `private` profiles to `internal` (preserving already-`public` profiles), drops `users.profile_content`, and rebuilds the Meilisearch `users` index.
- People cannot "unset" their handle anymore; taking a Profile offline means switching Visibility to `private`.
- Rendered Pages (`/p/<slug>`) and curated Template previews (`/t/<slug>`) render chromeless (`bare: true`, with only a small floating editor pill on `/p/<slug>` when `can_edit` is true), while Profiles (`/u/<handle>`) move into the `my` Site Shell with the rail.

## Related

- ADR 0011 (One Visibility Predicate)
- `GLOSSARY.md` (`Page`, `Profile`, `Template`, `Route table`)

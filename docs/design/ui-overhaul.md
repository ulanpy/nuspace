# UI overhaul tracker

Reusable across sessions. Start a new session with:
"Continue the UI overhaul from `docs/design/ui-overhaul.md`."

Status keys: `[ ]` todo · `[~]` in progress · `[x]` done · `[-]` dropped

## Context

- Branch: `f/nuspace2.0`. Web app in `web/` (React 19, Tailwind v4, TanStack Router/Query, `@base-ui/react`).
- Local hosts (nginx :80): `localhost` (Search), `courses.localhost`, `events.localhost`, `my.localhost`.
- Verify: `cd web && pnpm test && pnpm test:workbench && pnpm build && pnpm vp lint <files>`; backend tests in `backend/`.
- Off-limits: `web/src/components/shared/page-editor/` (another agent's work), `web/ui-workbench/`. No repo-wide destructive git.
- Critique snapshots (baseline 2026-12-12, source-only): `.impeccable/critique/*__web-src-components-routes-{search,courses,events,my}.md`.
  Baseline scores: Search 25/40 · Courses 26/40 · Events 22/40 · My 25/40.
- Workflow: cheap subagents (sonnet/haiku) in git worktrees on `t/ui-<slug>` branches off `f/nuspace2.0`, commit only; orchestrator merges and runs the full test pass.

## Decisions (2026-12-12)

| Topic | Decision |
|---|---|
| Order of work | Base styles (tokens) first, then shared components, then per-surface. |
| Sorting | Every record type has one documented default order. Lists that can exceed ~12 items get a visible sort control stored in the URL. |
| Search results | Keep the Google-style result rows. Fix only copy, focus, ordering. |
| Events board | Theme-invariant: daylight cork in both themes; only the frame adapts to dark. Distinct style stays. |
| Design system home | Tokens in `web/src/index.css` (values) + `DESIGN.md` (rules) + shared components (enforcement). No token pipeline. |

### Default sort orders (proposed, change here if needed)

| List | Default | Other options |
|---|---|---|
| Pages directory `/pages` | Most voted | Recently updated · Newest · Name A–Z |
| My Pages (Owned / Shared) | Recently updated | Newest · Name A–Z |
| Saved Pages | Recently saved | Name A–Z |
| Pages on someone's Profile | Recently updated (same as owner) | none |
| Any keyword search | Best match (relevance) | none |
| People | Name A–Z | Newest members |
| My Courses | Course code A–Z | none |
| Course catalog | Course code | Title A–Z |
| Grade reports | Term, newest first | none |
| Term pickers / filters | Newest term first | — |
| Plans, templates (user-owned) | Newest first | none |
| Events board | Soonest first, in-progress included | Past (newest first) |
| Search results | Ranked by relevance (stated) | none |

## Phases

### 1. Base styles (`/impeccable shape` → new-work) — redesign
- [x] Discovery interview (keep nothing; phone + laptop evenly; not trendy dark-neon; bar = Apple apps, GitHub, Linear, Google)
- [x] Visual direction: **One colour per site** (round 2, calmer Campus signage). Sketch `.impeccable/mocks/decision/calm-accent.html`; contract in `.impeccable/surfaces/web-src-index-css.md`. User steer: remove redundant text/lines, use fitting icons.
- [x] Palette, both themes: neutral grey/white/graphite + `--site` (Search blue, Courses green, Events orange, My violet) via `data-site` on <html> (`main.tsx`). Primary, ring, caret, selection follow the site. New `selected` / `selected-foreground` tokens for chosen states.
- [x] Type scale as named utilities: `text-hero` (Search wordmark only) / `display` / `headline` / `title` / `body` / `meta` / `caption`, adopted across all screens. `ui/` primitives still use Tailwind sizes (exempt; convert `field`/`label`/`button` so `FormField` can use `FieldLabel`).
- [x] Radius: `rounded-tile` 4 · `rounded-control` 6 · `rounded-panel` 8; primitives' md/lg/xl map onto them.
- [x] Shadow/elevation levels (flat by default: `--shadow-flat`, `--shadow-raised`, `--shadow-overlay` in `web/src/index.css`)
- [x] Spacing + page widths (`prose` `max-w-3xl` / `wide` `max-w-7xl` / `full` uncapped on `Page`)
- [~] Font: Golos Text self-hosted (`web/src/assets/fonts/golos-text/`, Cyrillic + Kazakh); Lora display serif self-hosted (`web/src/assets/fonts/lora/`, Cyrillic + Kazakh, `--font-serif`). `@fontsource-variable/onest` dep now unused; remove once `package.json` is free of the page-editor agent's edits.
- [x] Lint (`no-restricted-classes` in `web/vite.config.ts`): no Tailwind/arbitrary text sizes, no raw palette colours. Exempt: `ui/**`, page-editor; temporarily `my/create` + `create-page-dialog` (other agent's). Events board exemption removed in phase 6.
- [x] Rewrite `DESIGN.md` (overwritten with the One colour per site system + `.impeccable/design.json` sidecar)

### 2. Shared components (`/impeccable extract`)
- [x] App shell (`t/ui-shell`): rail active = `selected` tint, hover = accent, footer links one line, header `bg-card` + one hairline, launcher shows each site's `SiteMark` in its colour
- [x] Page header (`t/ui-page-header`): `SiteMark` tile + `text-display` title, description, actions; optional `back` link; `eyebrow` removed (about, legal). Screens with their own h1 (profile, events board, search front door, courses sr-only) still to move → phase 4
- [x] Record card (`t/ui-record-card`): Pages row per sketch: neutral initials thumbnail, chevron votes `tabular-nums`, owner hidden when same as title, borderless save, "Members only" badge with lock, whole-row link, same-tab
- [x] One empty state: `EmptyState` (+ `icon`), `ui/empty.tsx` deleted
- [x] One error panel: `QueryError` shares the `EmptyState` frame, specific message + retry
- [x] `SortSelect` in `shared/list-filters.tsx` (URL-driven) — built in phase 3 sorting work
- [x] Form pattern (`t/ui-forms`): `shared/form/` `FormField` (label above, helper/error below, `aria-invalid`), `OptionalMark` (mark the minority, no asterisks), `FormActions` (right-aligned, primary last, stacks on mobile, destructive in `start` slot + `ConfirmDialog`). Settings: one staged "Save changes" per section, disabled until dirty, toast. Dialogs: primary names the result. Left: `my/create` + `create-page-dialog` (other agent); profile settings section "Profile" under page "Profile settings" is redundant (phase 5).
- [x] Badge (`t/ui-badges-links`): rectangular `rounded-tile` labels; variants default/secondary/outline/success/warning/destructive; caller overrides removed
- [~] Link rule via `ExternalLink` (`shared/external-link.tsx`): applied to courses, markdown, about, legal, event dialog. Profile link chips done (`t/ui-type-rest`). Left: `routes/my/create` (other agent's file), `telegram-link` check

### 3. Sorting (backend + frontend)
- [x] Pages + People (`t/ui-sort-pages`): defaults above, `/pages` accepts sort, SortSelect on directory/My Pages/Saved/People, Profile tab/q/filters in URL
- [x] Courses (`t/ui-sort-courses`): My Courses ORDER BY, catalog sort control, grade reports by term, term comparator, plans/templates newest first, assignments order
- [x] Events + Search (`t/ui-sort-events`): verify in-progress events stay, Past option, state the order; Search "Ranked by relevance"

- [x] Leftover: Events "Past" empty state still says "Try a wider range." (`pinboard.tsx`) — fixed in `t/ui-copy-events` ("No past events yet.")
- Accepted deviation: `/pages` shows a disabled "Best match" while a keyword is set; other lists keep their sort (ILIKE search).
- Assignments stay ordered by id (no due date on `CourseItem`).

### 4. Page structure (`/impeccable layout`)
- [x] Courses moved to the side rail (user reversed the earlier tab-strip decision): `My courses`, `Course catalog`, `Schedule builder`, `Degree audit`; every list screen gets a visible `PageHeader` with the green site tile; single course + audit guide use `PageHeader` `back` (`mark={false}`); Schedule builder stays full width (`max-w-none`). (`8d8fe545`)
- [x] Settings + Page settings: breadcrumb and extra back button removed, `PageHeader` `back` only, `width="prose"`; "Profile" section → "Handle and visibility"; Profile h1 scale; About and legal lose the boxed Mission/intro/help sections (`t/ui-structure-my`)
- [x] Host 404 (`web/nginx/404.*.html` via `lib/hosts/generate.ts`) matches the in-app not-found, both themes, links in each site's colour (`t/ui-host-404`)
- [ ] Page view/edit/template h1 lives in the page editor (not ours); `ui/breadcrumb` is still imported by `routes/my/create/index.tsx` (other agent's)

### 5. Copy (`/impeccable clarify`)
- [x] Sentence case everywhere; GLOSSARY terms ("Page", "Members only") (`t/ui-copy-courses`, `t/ui-copy-rest`, `t/ui-copy-events`; left: `my/create` + `create-page-dialog`, other agent's)
- [x] "About N Sources" → "About N results" (already in `lib/search/functions.ts`); "AI Overview" → "AI overview"
- [x] One term formatter ("Fall 2026" via `formatTerm`); one date formatter for events (`lib/events/functions.ts`)
- [x] Replace personal Telegram support links with a shared help route (`shared/support.ts`, `61932282`)

### 6. Events (`typeset` + `polish`, events only)
- [x] Define + load display serif (`Lora Variable` self-hosted in `web/src/assets/fonts/lora/`, Latin + Cyrillic + Kazakh, wired to `--font-serif`)
- [x] Paper-styled create/edit form + delete confirm; carousel in paper style (`.board-sheet` daylight scope)
- [x] Board tokens (`--board-*` in `web/src/index.css`) instead of raw stone/amber/hex; Events lint exemption removed from `web/vite.config.ts`
- [x] Status on posters (`Live` / `Open now` / `Ended` / `Closed` / `Closes soon`); split the dialog "stamp" into crisp badges; replaced poster `text-hero` initials watermark with SVG
- [x] Theme-invariant board (`dark:brightness-[0.65]` removed); high-contrast dark walnut top/action bars (`bg-board-bar`) on cork
- [x] Organiser → Profile link (`/my/u/$handle` when handle exists); card date ranges via `formatEventDateRange`; Almaty timezone label on board and dialog

### 7. States (`/impeccable harden`)
- [x] Loading/empty/error/denied consistent (`QueryError` on Profile settings + Course detail); vote/save/going optimistic rollback + toast; event 404 (`EventUnavailableDialog`, no retry) vs network error (`EventErrorDialog` with retry) (`38a75460`)

### 8. Accessibility (`/impeccable audit`, browser)
- [x] Touch targets ≥ 40px on mobile (header icon triggers, Page save button, Events board chips); heading order fixed (`poster`, `people`, `grade-report-card`, `external-page-card`); Courses 12px grade-bar labels fit; both pre-existing lint errors fixed (`ui/pagination.tsx`, `event-form.tsx`); planner token leftovers + unified campus date helpers cleaned up (`38a75460`)

### 9. Final `/impeccable polish` + re-run critiques
- [x] Finish review against `.impeccable/surfaces/web-src-index-css.md` and `.impeccable/mocks/decision/calm-accent.html`
- [x] Rewrote `DESIGN.md` (user chose Overwrite) and `.impeccable/design.json` sidecar, including form pattern, Courses rail, and Events board tokens/Lora serif

## Log

- 2026-12-12 — Four critiques run (source-only). Decisions recorded. Tracker created. Sorting agents started; shape interview started.
- 2026-12-12 — Sorting merged (3 branches) + type fixes (`1c0873ad`) + backend formatting (`d421e436`). Pulled `upstream/f/nuspace2.0` (AI Overview streaming; there is no `dev2.0` branch). Web 261/261, tsc OK, backend 746 passed. Sort control checked in browser on my.localhost/pages.
- 2026-12-12 — Phase 1 direction round served (concept-seed `a3c7bc7c41a0cf4d65f7288e4768a189`). Restart the page with `impeccable serve-question --start --payload .impeccable/mocks/decision/payload.json`.
- 2026-12-12 — Direction picked (One colour per site). Base tokens shipped: `7ad97579` (palette, Golos Text, type scale, site colour), radius map commit after it. Web 261 + workbench 55 pass, build OK, checked on all four hosts.
- 2026-12-12 — Phase 2 batch 1 merged (shell, page header, states, record card, badges+links) + `SiteMark`/`ExternalLink` (`0b8d02a0`), lint/format `aa7ea613`. Web 261 + workbench 55 pass, build OK, browser-checked my/pages, about. Left in phase 2: form pattern; adopt type scale + ban `text-[Npx]`; `event-dialog.tsx` raw `stone-*` buttons (phase 6).
- 2026-12-12 — Phase 2 batch 2 merged: type scale sweep (`t/ui-type-courses-a`, `-courses-b`, `-rest`), form pattern (`t/ui-forms`), lint rule `a1ac2234`, search input 16px on mobile + exemptions `b1788358`, format `a4a0d33b`. Web 261 + workbench 55 pass, build OK, lint clean except two older errors (`ui/pagination.tsx` anchor content; `event-form.tsx` `form.watch` vs React Compiler). Browser-checked search, courses, my/settings, events. Check later: 12px grade-bar labels and avatar initials in Courses; event-dialog action bar contrast on cork; poster initials watermark uses `text-hero`.
- 2026-12-12 — Phase 4 merged (`t/ui-structure-courses`, `t/ui-structure-my`, `t/ui-host-404`, gap fix `c793376b`, format `a964244b`). Web 261 + workbench 55 pass, build OK, lint clean on changed files. Browser-checked course detail, profile settings, about, privacy, host 404.
- 2026-12-12 — Phase 5 merged (`t/ui-copy-courses` `72a0e1ad` + fmt `b47614c6`, `t/ui-copy-rest` `6acc9e50` + fixes `0b42bd08` + fmt `2b82f9a6`, `t/ui-copy-events` `5e7c198f` + fixes `f264dfdc` + fmt `6916d38b`). Web 264 + workbench 55 pass, build OK, lint clean on changed files (only pre-existing `event-form.tsx` `form.watch`). Browser-checked all four hosts (search home/results, about, privacy, courses/stats, events upcoming/past, my/pages, my/people).
- 2026-12-12 — Courses side rail (`8d8fe545`, user reversed tab-strip decision; US spelling kept) + Phase 6 Events (`d770a717`: self-hosted Lora serif, `--board-*` tokens + `.board-sheet`, lint exemption removed, theme-invariant cork, poster status badges + date ranges + SVG watermark, paper-styled carousel/form/delete confirm, walnut bars, split dialog badges, organiser link, Almaty zone label). Web 264 + workbench 55 pass, build OK, 0 lint warnings/errors on all 20 changed files. Browser-checked courses.localhost (my, catalog, detail, planner, audit guide) and events.localhost.
- 2026-12-12 — Full-width Schedule builder (`collapseRail: true` in `ShellOptions`) + flat Degree audit (`4f022839`). Phases 7 & 8 + cleanup (`38a75460`): event 404 vs network error (`EventErrorDialog`, no 404 retry), `toggleGoing` optimistic rollback + toast, `QueryError` on Profile settings + Course detail, fixed both pre-existing lint errors (`ui/pagination.tsx`, `event-form.tsx`), fixed skipped headings (`poster`, `people`, `grade-report-card`, `external-page-card`), Courses 12px grade-bar labels, mobile 40px touch targets, `Page` `width="full"`, elevation tokens, unified campus date helpers (`lib/utils/functions.ts`), planner token leftovers. Web 264 + workbench 55 pass, build OK, 0 lint warnings/errors across all 23 linted files. Browser-checked events/99999, my/pages, courses/stats grades.
- 2026-12-12 — Phase 9 finished: finish review passed across all four hosts; rewrote `DESIGN.md` (user chose Overwrite) and `.impeccable/design.json` sidecar. Remaining deferred items wait on the other agent's uncommitted files (`my/create`, `create-page-dialog`, `ui/breadcrumb`, `@fontsource-variable/onest` in `web/package.json`).
- 2026-12-12 — Round 2 polish & fixes: configured design-system-aware `cn` (`web/src/lib/utils/cn.ts` + Vite `cn` alias) so named type-scale tokens no longer strip button foreground colours; fixed Schedule builder section-picker ordering (natural frontend sort + deterministic backend `ORDER BY`); redesigned Root Search front door (hero/header `SearchField`, paired wordmark, `"Try"` chips, 8-destination grid, bfcache-safe `"I'm feeling lucky"`); My Nuspace transparent sidebar with `Courses`/`Events` outlinks and disabled `Cupid`, Reddit-style mobile-responsive `ExternalPageCard` (date-only, fixed top-pinned desktop slots, zero mobile overflow via `CardGrid` `grid-cols-1` + `min-w-0`), non-pill owned-Page floating toolbar with Nuspace logo + `PaletteIcon`, creation-time 16:9 thumbnail upload in `CreatePageDialog`, Launcher-matched Profile dropdown, mobile `Courses` header brand label, and curated Page templates reverted to `Inter` (`Lora` kept for Blog) with generic placeholders (`4f8e1a2b9c3d`).

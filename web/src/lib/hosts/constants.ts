import type { Environment, RouteTableRow, Service } from "./types"

export const ENVIRONMENTS = [
  "production",
  "staging",
  "development",
] as const satisfies readonly Environment[]

/** What both 404s say above the list of hosts. */
export const NOT_FOUND_LEAD =
  "Nuspace is four sites now, each at its own address:"

/**
 * The four hosts, in launcher order.
 *
 * Staging mirrors production host for host. The `_staging` labels keep every
 * staging name one label under `.nuspace.kz`, which is what the free wildcard
 * certificates cover (#396). Development uses `*.localhost`, which browsers
 * resolve to loopback without a hosts-file entry.
 */
export const SERVICES: readonly Service[] = [
  {
    key: "root",
    name: "Search",
    prompt: "Searching for something?",
    keywords: [],
    hosts: {
      production: "nuspace.kz",
      staging: "stage.nuspace.kz",
      development: "localhost",
    },
  },
  {
    key: "courses",
    name: "Courses",
    prompt: "Looking for your courses?",
    keywords: ["course", "schedule", "planner", "degree audit", "audit"],
    hosts: {
      production: "courses.nuspace.kz",
      staging: "courses_staging.nuspace.kz",
      development: "courses.localhost",
    },
  },
  {
    key: "events",
    name: "Events",
    prompt: "Looking for events?",
    keywords: ["event", "calendar"],
    hosts: {
      production: "events.nuspace.kz",
      staging: "events_staging.nuspace.kz",
      development: "events.localhost",
    },
  },
  {
    key: "my",
    name: "My Nuspace",
    prompt: "Looking for people or Pages?",
    keywords: [
      "my",
      "profile",
      "account",
      "settings",
      "people",
      "directory",
      "page",
      "pages",
      "club",
      "clubs",
      "community",
      "communities",
      "organizations",
    ],
    hosts: {
      production: "my.nuspace.kz",
      staging: "my_staging.nuspace.kz",
      development: "my.localhost",
    },
  },
]

/**
 * The host→route table: which host serves which route. It is the only place
 * route ownership is written down. `pnpm hosts:generate` turns it into the
 * nginx include (`web/nginx/hosts.conf`) and the per-environment 404 pages,
 * the build turns it into one `index.html` per host, and the router's rewrite
 * reads it to map a host's paths onto the one route tree.
 */
export const ROUTE_TABLE: readonly RouteTableRow[] = [
  {
    service: "root",
    mount: "",
    routes: ["/", "/about", "/tools", "/privacy", "/terms"],
  },
  {
    service: "events",
    mount: "/events",
    routes: ["/", "/$eventId"],
    params: { eventId: "[0-9]+" },
  },
  {
    service: "courses",
    mount: "/courses",
    routes: [
      "/",
      "/stats",
      "/planner",
      "/audit",
      "/audit/guide",
      "/admin/degree-audit",
    ],
  },
  {
    // Unified My Nuspace host: `/` redirects signed-in Members to `/u/<handle>`
    // and Guests to `/people`. Pages live globally at `/p/<slug>`.
    service: "my",
    mount: "/my",
    routes: [
      "/",
      "/people",
      "/pages",
      "/create",
      "/settings",
      "/u/$handle",
      "/p/$slug",
      "/p/$slug/edit",
      "/p/$slug/settings",
      "/t/$slug",
    ],
    params: {
      handle: "[a-z0-9-]+",
      slug: "[a-z0-9]+(-[a-z0-9]+)*",
    },
  },
]

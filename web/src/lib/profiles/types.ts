import type { components } from "@/api/schema"

/** The viewer's own structured Profile: handle, visibility, bio, links, and media. */
export type ProfileSettings = components["schemas"]["ProfileSettingsResponse"]
export type ProfileSettingsUpdate =
  components["schemas"]["ProfileSettingsUpdate"]

export type ProfileLinkItem = components["schemas"]["ProfileLink"]

/** A structured Profile as a reader gets it. */
export type Profile = components["schemas"]["ProfileResponse"]
export type ProfilePageItem = components["schemas"]["ProfilePageItem"]

/** One card of the People directory. */
export type ProfileListItem = components["schemas"]["ProfileListItem"]

/** Which of the two profile uploads. */
export type ProfileMediaSlot = "picture" | "banner"

/** The People directory's orders: name A-Z (default) or newest members. */
export type ProfileSort = components["schemas"]["ProfileSort"]

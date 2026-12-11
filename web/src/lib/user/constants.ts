import { z } from "zod"

/**
 * Mirrors backend UserRole (modules/auth/models.py). The enum is not exposed
 * in dev's OpenAPI — `/me` is opaque — so it is owned here, not by the schema.
 */
export const USER_ROLES = [
  "default",
  "admin",
  "boss",
  "capo",
  "soldier",
] as const

export const userRoleSchema = z.enum(USER_ROLES)

export const currentUserSchema = z.object({
  sub: z.string(),
  email: z.email(),
  handle: z.string().min(1),
  given_name: z.string(),
  family_name: z.string(),
  name: z.string(),
  /**
   * Whatever the identity provider supplied. Absent under MOCK_KEYCLOAK and set
   * to "" by the OAuth mapper when the claim is missing, so both a bad URL and
   * no URL collapse to undefined and the UI falls back to initials.
   */
  picture: z.url().optional().catch(undefined),
  role: userRoleSchema.catch("default"),
  /** Academic department id from the backend User model. */
  department_id: z.number().nullable().default(null),
})

export const sessionSchema = z.object({
  user: currentUserSchema,
  /** Null until the user links their Telegram account via /connect-tg. */
  tg_id: z.number().nullable().default(null),
})

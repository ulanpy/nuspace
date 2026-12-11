// Mirrors `term_order_key` in backend/modules/courses/statistics/course_reports.py.
const SEASONS = ["SP", "SU", "FA"]

function parseTerm(term: string) {
  const match = /^(SP|SU|FA)(\d{4})$/.exec(term.trim().toUpperCase())
  return match
    ? { year: Number(match[2]), season: SEASONS.indexOf(match[1]) }
    : null
}

/** Comparator for term codes like `FA2025`: newest first, unknown codes last. */
export function compareTermsNewestFirst(a: string, b: string) {
  const left = parseTerm(a)
  const right = parseTerm(b)
  if (left && right) {
    return right.year - left.year || right.season - left.season
  }
  if (left) return -1
  if (right) return 1
  return a.localeCompare(b)
}

export function sortTermsNewestFirst(terms: readonly string[]) {
  return [...terms].sort(compareTermsNewestFirst)
}

import { STUDENT_TOOLS } from "./constants"

function words(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
}

export function findStudentTools(query: string) {
  const terms = words(query)
  if (!terms.length) return []
  if (terms.join(" ") === "student tools") return STUDENT_TOOLS

  return STUDENT_TOOLS.filter(({ name, keywords }) => {
    const tokens = words([name, ...keywords].join(" "))
    return terms.every((term) => tokens.includes(term))
  })
}

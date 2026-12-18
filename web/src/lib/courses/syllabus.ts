import type { components } from "@/api/schema"

type SyllabusSection = components["schemas"]["SyllabusSection"]

const requirementField =
  /\b((?:pre|co|anti)[- ]?requisites?|non-course requirements?)(?:\s*\(if applicable\))?\s*:/gi
const sentences = new Intl.Segmenter("en", { granularity: "sentence" })

export function coursePrerequisites(sections: readonly SyllabusSection[]) {
  const entries = sections
    .filter(
      ({ title }) =>
        title === "General Course Information" || title === "Course Requisites"
    )
    .flatMap(({ entries }) => entries)
  const prerequisites = entries.flatMap((entry) => {
    const fields = [...entry.matchAll(requirementField)]
    return fields.flatMap((field, index) => {
      if (!field[1].toLowerCase().startsWith("pre")) return []
      const value = entry
        .slice(field.index + field[0].length, fields[index + 1]?.index)
        .trim()
      return value ? [value] : []
    })
  })
  return [...new Set(prerequisites)]
}

export function shortCourseDescription(
  description: string | null | undefined,
  sentenceLimit = 1
) {
  const text = description?.trim() ?? ""
  const selected: string[] = []
  for (const { segment } of sentences.segment(text)) {
    const sentence = segment.trim()
    if (!sentence || (!selected.length && sentence.endsWith("?"))) continue
    selected.push(sentence)
    if (selected.length === sentenceLimit) break
  }
  const summary = selected.join(" ") || text
  if (summary.length <= 360) return summary
  return `${summary.slice(0, 359).replace(/\s+\S*$/, "")}…`
}

const extraSyllabusTitles = new Map([
  ["Key Books and Learning Materials", "Materials"],
  ["E-Learning", "Materials"],
  ["Academic Integrity Statement", "Course policies"],
  ["Course Expectations", "Course policies"],
  ["Course Learning Outcomes (CLOs)", "Learning outcomes"],
  ["Course Requisites", "Enrollment requirements"],
  ["ECTS and Student Workload", "Student workload"],
])

export function extraSyllabusSections(sections: readonly SyllabusSection[]) {
  const groups = new Map<
    string,
    { title: string; sourceTitles: string[]; entries: string[] }
  >()
  for (const title of ["Materials", "Course policies", "Learning outcomes"])
    groups.set(title, { title, sourceTitles: [], entries: [] })

  for (const { title, entries } of sections) {
    if (
      ["Course Outline", "Assessment Methods Weighting", "Grading"].includes(
        title
      ) ||
      title.startsWith("Mapping ")
    )
      continue
    const content = entries
      .map((entry) => entry.trim())
      .filter((entry) => entry && !/^course instructor(?:\(s\)|s)?\s*:/i.test(entry))
    if (
      !content.length ||
      (title === "E-Learning" && content.join(" ") === "No")
    )
      continue

    const label = extraSyllabusTitles.get(title) ?? title
    const group = groups.get(label) ?? {
      title: label,
      sourceTitles: [],
      entries: [],
    }
    group.sourceTitles.push(title)
    group.entries.push(...content)
    groups.set(label, group)
  }

  return [...groups.values()].filter(({ entries }) => entries.length > 0)
}

const outlineHeader =
  /^Session Number Theme \(Key Topic\) Course Learning Outcomes \(Reference #\)\s*/i

export function courseOutlineTopics(entries: readonly string[]) {
  const source = entries.join(" ").trim()
  const body = source.replace(outlineHeader, "").trim()
  if (!body) return []
  if (body === source)
    return entries.map((entry) => entry.trim()).filter(Boolean)

  // Each flattened row starts with its session number and ends with CLO references.
  const starts: RegExpExecArray[] = []
  for (const match of body.matchAll(/(?:^|\s)(\d{1,2})(?=\s+\p{L})/gu)) {
    if (Number(match[1]) === starts.length + 1) starts.push(match)
  }
  if (starts.length < 2 || starts[0].index !== 0) return [body]

  return starts.map((start, index) => {
    const row = body.slice(
      start.index + start[0].length,
      starts[index + 1]?.index
    )
    return row.replace(/\s+\d{1,2}(?:\s*,\s*\d{1,2})*\s*$/, "").trim()
  })
}

/** The imported report flattens the assessment table into text. Only reconstruct
 * rows when the percentages can be reconciled with the original total. */
export function assessmentWeights(entries: readonly string[]) {
  const source = entries
    .join(" ")
    .trim()
    .replace(/^Assessment Methods Weighting\s*/i, "")
  const declaredTotal = /\s*Total weighting\s+(\d+(?:[.,]\d+)?)\s*%\s*$/i.exec(
    source
  )
  if (!declaredTotal) return null

  const body = source.slice(0, declaredTotal.index)
  const rows: { label: string; weight: string }[] = []
  let position = 0
  let total = 0
  for (const match of body.matchAll(
    /\([^()]*\)|(?<=\s)(?:(\d+(?:[.,]\d+)?)\s*%|(Pass\s*\/\s*Fail))(?=\s|$)/gi
  )) {
    const [, percentage, passFail] = match
    if (!percentage && !passFail) continue
    const label = body.slice(position, match.index).trim()
    if (!/\p{L}/u.test(label)) return null
    rows.push({ label, weight: percentage ? `${percentage}%` : "Pass/Fail" })
    if (percentage) total += Number(percentage.replace(",", "."))
    position = match.index + match[0].length
  }

  const expected = Number(declaredTotal[1].replace(",", "."))
  return rows.length &&
    !body.slice(position).trim() &&
    Math.abs(total - expected) < 0.001
    ? rows
    : null
}

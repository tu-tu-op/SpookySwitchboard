/** Canonical skill keys. Members and requests store only these. */
export const SKILL_KEYS = [
  'api-debugging',
  'copy-editing',
  'data-analysis',
  'design-review',
  'pitch-review',
  'pitch-writing',
] as const

export type SkillKey = (typeof SKILL_KEYS)[number]

/** Trim, lowercase, and join words with one hyphen: " Pitch_Review " -> "pitch-review". */
export function normalizeSkillTag(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function isSkillKey(value: string): value is SkillKey {
  return (SKILL_KEYS as readonly string[]).includes(value)
}

/** Parse free text into a canonical key. No prefix or fuzzy match: unknown tags give null. */
export function toSkillKey(raw: string): SkillKey | null {
  const tag = normalizeSkillTag(raw)
  return isSkillKey(tag) ? tag : null
}

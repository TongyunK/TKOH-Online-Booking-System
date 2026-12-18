/** Allowed CORP User ID character rules (mirrors backend). */
export const CORP_USER_ID_RULES = [
  'uppercase_alnum',
  'alnum',
  'uppercase',
  'digits',
  'alnum_hyphen_underscore'
]

export const DEFAULT_CORP_USER_ID_RULE = 'uppercase_alnum'
export const DEFAULT_CORP_USER_ID_MIN_LENGTH = 1
export const DEFAULT_CORP_USER_ID_MAX_LENGTH = 64
export const CORP_USER_ID_ABS_MAX_LENGTH = 64

const RULE_META = {
  uppercase_alnum: {
    pattern: /^[A-Z0-9]+$/,
    strip: /[^A-Za-z0-9]/g,
    uppercase: true,
    message: 'CORP User ID must contain capital letters and numbers only',
    label: 'Uppercase letters + numbers'
  },
  alnum: {
    pattern: /^[A-Za-z0-9]+$/,
    strip: /[^A-Za-z0-9]/g,
    uppercase: false,
    message: 'CORP User ID must contain letters and numbers only',
    label: 'Letters + numbers (any case)'
  },
  uppercase: {
    pattern: /^[A-Z]+$/,
    strip: /[^A-Za-z]/g,
    uppercase: true,
    message: 'CORP User ID must contain capital letters only',
    label: 'Uppercase letters only'
  },
  digits: {
    pattern: /^[0-9]+$/,
    strip: /[^0-9]/g,
    uppercase: false,
    message: 'CORP User ID must contain numbers only',
    label: 'Numbers only'
  },
  alnum_hyphen_underscore: {
    pattern: /^[A-Za-z0-9_-]+$/,
    strip: /[^A-Za-z0-9_-]/g,
    uppercase: false,
    message: 'CORP User ID must contain letters, numbers, hyphen or underscore only',
    label: 'Letters, numbers, hyphen, underscore'
  }
}

export const CORP_USER_ID_RULE_OPTIONS = CORP_USER_ID_RULES.map((value) => ({
  value,
  label: RULE_META[value].label
}))

export function parseCorpUserIdRule (raw) {
  const value = String(raw ?? '').trim()
  if (CORP_USER_ID_RULES.includes(value)) return value
  return DEFAULT_CORP_USER_ID_RULE
}

function clampInt (raw, fallback, min, max) {
  const n = Number.parseInt(String(raw ?? '').trim(), 10)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}

export function parseCorpUserIdLengthPolicy (minRaw, maxRaw) {
  let minLength = clampInt(
    minRaw,
    DEFAULT_CORP_USER_ID_MIN_LENGTH,
    1,
    CORP_USER_ID_ABS_MAX_LENGTH
  )
  let maxLength = clampInt(
    maxRaw,
    DEFAULT_CORP_USER_ID_MAX_LENGTH,
    1,
    CORP_USER_ID_ABS_MAX_LENGTH
  )
  if (minLength > maxLength) {
    ;[minLength, maxLength] = [maxLength, minLength]
  }
  return { minLength, maxLength }
}

export function parseCorpUserIdPolicy (input = {}) {
  const lengths = parseCorpUserIdLengthPolicy(input.minLength, input.maxLength)
  return {
    rule: parseCorpUserIdRule(input.rule),
    ...lengths
  }
}

export function corpUserIdRuleMessage (rule, lengths = {}) {
  const base = RULE_META[parseCorpUserIdRule(rule)].message
  const { minLength, maxLength } = parseCorpUserIdLengthPolicy(
    lengths.minLength,
    lengths.maxLength
  )
  if (minLength === maxLength) {
    return `${base} (exactly ${minLength} characters)`
  }
  return `${base} (${minLength}–${maxLength} characters)`
}

export function sanitizeCorpUserId (
  raw,
  rule = DEFAULT_CORP_USER_ID_RULE,
  lengths = {}
) {
  const meta = RULE_META[parseCorpUserIdRule(rule)]
  const { maxLength } = parseCorpUserIdLengthPolicy(
    lengths.minLength,
    lengths.maxLength
  )
  let value = String(raw ?? '').trim().replace(meta.strip, '')
  if (meta.uppercase) value = value.toUpperCase()
  return value.slice(0, maxLength)
}

/**
 * Login input: keep typing flexible for existing accounts after rule changes,
 * but still strip junk and apply uppercase when the active rule requires it.
 */
export function sanitizeCorpUserIdForLogin (
  raw,
  rule = DEFAULT_CORP_USER_ID_RULE,
  lengths = {}
) {
  const parsed = parseCorpUserIdRule(rule)
  const { maxLength } = parseCorpUserIdLengthPolicy(
    lengths.minLength,
    lengths.maxLength
  )
  let value = String(raw ?? '').replace(/[^A-Za-z0-9_-]/g, '')
  if (parsed === 'uppercase_alnum' || parsed === 'uppercase') {
    value = value.toUpperCase()
  }
  return value.slice(0, maxLength)
}

export function isValidCorpUserId (
  value,
  rule = DEFAULT_CORP_USER_ID_RULE,
  lengths = {}
) {
  const text = String(value ?? '')
  if (!text) return false
  const { minLength, maxLength } = parseCorpUserIdLengthPolicy(
    lengths.minLength,
    lengths.maxLength
  )
  if (text.length < minLength || text.length > maxLength) return false
  return RULE_META[parseCorpUserIdRule(rule)].pattern.test(text)
}

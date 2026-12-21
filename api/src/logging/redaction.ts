const REDACTED = '[REDACTED]'

const SENSITIVE_KEY =
  /^(authorization|cookie|set-cookie|access[_-]?token|refresh[_-]?token|id[_-]?token|api[_-]?key|client[_-]?secret|password|passwd|secret|token|db[_-]?url|database[_-]?url)$/i

const CANARY_VALUES = ['ENCORE_SECRET_CANARY_VALUE_DO_NOT_LOG']

const STRING_PATTERNS: RegExp[] = [
  // Bearer / Basic credentials in free text
  /\b(?:Bearer|Basic)\s+[A-Za-z0-9\-._~+/=]+/gi,
  // JWT-shaped tokens
  /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g,
  // postgres / postgresql connection strings with credentials
  /\bpostgres(?:ql)?:\/\/[^\s'"]+/gi,
  // Cookie header assignments
  /\bCookie:\s*[^\r\n]+/gi,
  // Authorization header assignments
  /\bAuthorization:\s*[^\r\n]+/gi,
  // Common live API key prefixes
  /\b(?:sk|pk|rk)_live_[A-Za-z0-9]+/gi,
  // token=... assignments carrying JWTs or long secrets
  /\b(?:access_token|refresh_token|id_token|token)=[A-Za-z0-9\-._~+/=]+/gi,
]

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function redactString(value: string): string {
  if (CANARY_VALUES.some((canary) => value.includes(canary))) {
    return REDACTED
  }

  let result = value
  for (const pattern of STRING_PATTERNS) {
    pattern.lastIndex = 0
    result = result.replace(pattern, REDACTED)
  }
  return result
}

export function redact(value: unknown): unknown {
  if (typeof value === 'string') {
    return redactString(value)
  }

  if (Array.isArray(value)) {
    return value.map((item) => redact(item))
  }

  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {}
    for (const [key, nested] of Object.entries(value)) {
      if (SENSITIVE_KEY.test(key)) {
        out[key] = REDACTED
      } else {
        out[key] = redact(nested)
      }
    }
    return out
  }

  return value
}

export const REDACTION_PLACEHOLDER = REDACTED

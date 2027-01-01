export interface ReplayPrivacyEvent {
  kind: string
  live?: boolean
  title: string
  summary: string
  body: string
  publicBody?: string
  answerRole?: 'final' | 'intermediate'
  attachments?: number
}

export interface ReplayExportEvent extends ReplayPrivacyEvent {
  meta?: readonly { label: string; value: string }[]
}

export type ReplayTurn = number | null

export interface ReplayTurnGroup<T extends ReplayExportEvent = ReplayExportEvent> {
  turn: ReplayTurn
  events: T[]
}

export interface ReplaySelectionOptions {
  turns: readonly ReplayTurn[]
  includeTrace?: boolean
  includeAttachments?: boolean
}

const TRACE_KINDS = new Set(['tool', 'command', 'error'])
const EXPORTABLE_KINDS = new Set(['user', 'assistant', 'tool', 'command', 'error'])

const HOME_PATH_PATTERNS = [
  /\/mnt\/[A-Za-z]\/Users\/[^/\s"'<>]+/g,
  /\/home\/[^/\s"'<>]+/g,
  /\/Users\/[^/\s"'<>]+/g,
  /\b[A-Za-z]:\\+Users\\+[^\\\s"'<>|?*]+/gi,
]
const PRIVATE_KEY_BLOCK = /-----BEGIN [A-Z0-9 ]{0,80}PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]{0,80}PRIVATE KEY-----|$)/g
const URL_CREDENTIALS = /\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@:]+:[^\s/@]+@/gi
const BEARER_TOKEN = /\bBearer\s+[A-Za-z0-9._~+/-]{8,}=*/gi
const BASIC_CREDENTIALS = /\bBasic\s+[A-Za-z0-9+/]{8,}={0,2}(?![A-Za-z0-9+/=])/gi
const SENSITIVE_ASSIGNMENT = /(^|[^A-Za-z0-9_.-])((?:--?)?(?:[A-Za-z0-9.-]{1,40}[_-]){0,3}(?:api[_-]?key|secret[_-]?key|private[_-]?key|signing[_-]?key|encryption[_-]?key|access[_-]?key|auth[_-]?key|client[_-]?secret|access[_-]?token|auth[_-]?token|refresh[_-]?token|id[_-]?token|session[_-]?token|csrf[_-]?token|token|secret|password|passphrase|passwd|pwd|credential(?:s)?))(["']?\s*[:=]\s*)((?:"[^"\r\n]{0,512}"|'[^'\r\n]{0,512}'|[^\s"'`,;&}<>]{1,}))/gi
const JWT = /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g
const PROVIDER_TOKEN = /\b(?:github_pat_[A-Za-z0-9_]{12,}|gh[pousr]_[A-Za-z0-9]{12,}|gl(?:pat|rt|dt|cbt|oas|ptt)-[A-Za-z0-9_-]{12,}|npm_[A-Za-z0-9]{12,}|pypi-[A-Za-z0-9_-]{12,}|hf_[A-Za-z0-9]{12,}|gsk_[A-Za-z0-9]{12,}|xai-[A-Za-z0-9_-]{12,}|do[opr]_v1_[a-f0-9]{24,}|AKIA[0-9A-Z]{16}|ASIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{20,}|ya29\.[A-Za-z0-9_-]{20,}|(?:sk|rk)[_-][A-Za-z0-9_-]{12,}|xox[baprs]-[A-Za-z0-9-]{10,})\b/g

/**
 * Redact likely local-user paths and credential shapes before sharing a replay.
 * This is a defensive safety net; the export preview remains the final review step.
 */
export function redactText(input: string): { value: string; count: number } {
  let value = input
  let count = 0
  const replace = (pattern: RegExp, replacement: string) => {
    value = value.replace(pattern, () => { count += 1; return replacement })
  }

  replace(PRIVATE_KEY_BLOCK, '[REDACTED_PRIVATE_KEY]')
  value = value.replace(URL_CREDENTIALS, (_match, scheme: string) => {
    count += 1
    return `${scheme}[REDACTED]@`
  })
  replace(BEARER_TOKEN, 'Bearer [REDACTED]')
  replace(BASIC_CREDENTIALS, 'Basic [REDACTED]')
  value = value.replace(SENSITIVE_ASSIGNMENT, (
    _match,
    leading: string,
    key: string,
    separator: string,
    rawValue: string,
  ) => {
    const quote = rawValue.length >= 2
      && (rawValue.startsWith('"') || rawValue.startsWith("'"))
      && rawValue.endsWith(rawValue[0])
      ? rawValue[0] : ''
    const inner = quote ? rawValue.slice(1, -1) : rawValue
    if (/^\[REDACTED(?:_[A-Z_]+)?\]$/.test(inner)) return _match
    count += 1
    return `${leading}${key}${separator}${quote}[REDACTED]${quote}`
  })
  replace(JWT, '[REDACTED_JWT]')
  replace(PROVIDER_TOKEN, '[REDACTED_SECRET]')
  for (const pattern of HOME_PATH_PATTERNS) replace(pattern, '~')
  return { value, count }
}

/** Read the numeric Harness turn carried by a replay event, when present. */
export function getReplayTurn(event: ReplayExportEvent): ReplayTurn {
  const value = event.meta?.find(item => item.label === 'Turn')?.value.trim()
  if (!value || !/^\d+$/.test(value)) return null
  const turn = Number(value)
  return Number.isSafeInteger(turn) ? turn : null
}

/** Stable UI key for a numeric turn or the ungrouped fallback. */
export function replayTurnKey(turn: ReplayTurn): string {
  return turn === null ? 'ungrouped' : `turn-${turn}`
}

/**
 * Fill missing numeric turn metadata for public replay events using nearby explicit
 * turns. DSH records turns on assistant nodes, while user, steering, and tool-result
 * nodes omit them: user-side events prefer the following turn, and trace-side events
 * prefer the preceding turn.
 */
export function inferReplayTurns<T extends ReplayExportEvent>(events: readonly T[]): T[] {
  const explicit = events.map(event => (
    !event.live && EXPORTABLE_KINDS.has(event.kind) ? getReplayTurn(event) : null
  ))

  return events.map((event, index) => {
    if (event.live || !EXPORTABLE_KINDS.has(event.kind) || explicit[index] !== null) return event

    let previous: number | null = null
    for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
      if (explicit[cursor] !== null) {
        previous = explicit[cursor]
        break
      }
    }

    let next: number | null = null
    for (let cursor = index + 1; cursor < explicit.length; cursor += 1) {
      if (explicit[cursor] !== null) {
        next = explicit[cursor]
        break
      }
    }

    const turn = event.kind === 'user' ? (next ?? previous) : (previous ?? next)
    if (turn === null) return event

    const metadata = event.meta?.filter(item => item.label !== 'Turn') ?? []
    return {
      ...event,
      meta: [{ label: 'Turn', value: String(turn) }, ...metadata],
    }
  })
}

/** List public-eligible turns without exposing system or live events in the choice list. */
export function listReplayTurns<T extends ReplayExportEvent>(events: readonly T[]): ReplayTurnGroup<T>[] {
  const groups = new Map<ReplayTurn, T[]>()
  for (const event of events) {
    if (event.kind === 'system' || event.live) continue
    const turn = getReplayTurn(event)
    const group = groups.get(turn)
    if (group) group.push(event)
    else groups.set(turn, [event])
  }
  return [...groups.entries()]
    .map(([turn, groupedEvents]) => ({ turn, events: groupedEvents }))
    .sort((left, right) => {
      if (left.turn === null) return right.turn === null ? 0 : 1
      if (right.turn === null) return -1
      return left.turn - right.turn
    })
}

/** Privacy-first default: latest numeric turn, or the ungrouped turn when no number exists. */
export function defaultReplayTurns(events: readonly ReplayExportEvent[]): ReplayTurn[] {
  const turns = listReplayTurns(events)
  if (turns.length === 0) return []
  const numeric = turns.filter(group => group.turn !== null)
  if (numeric.length > 0) return [numeric.at(-1)?.turn ?? null]
  return [null]
}

function stripAttachmentPlaceholders(input: string): string {
  return input
    .replace(/\[Image attachment\]/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function sanitizeEvent<T extends ReplayPrivacyEvent>(
  event: T,
  transform: (value: string) => string,
): { event: T; redactions: number } {
  const title = redactText(transform(event.title))
  const summary = redactText(transform(event.summary))
  const publicBody = redactText(transform(event.publicBody ?? event.body))
  const sanitized = {
    ...event,
    title: title.value,
    summary: summary.value,
    body: publicBody.value,
  } as T
  if (event.publicBody !== undefined) {
    sanitized.publicBody = publicBody.value
  }
  return {
    event: sanitized,
    redactions: title.count + summary.count + publicBody.count,
  }
}

/** Select share-safe events and apply redaction without mutating the session data. */
export function sanitizeReplayEvents<T extends ReplayPrivacyEvent>(events: readonly T[]): { events: T[]; redactions: number } {
  let redactions = 0
  const result = events.filter(event => event.kind !== 'system' && !event.live).map((event) => {
    const sanitized = sanitizeEvent(event, value => value)
    redactions += sanitized.redactions
    return sanitized.event
  })
  return { events: result, redactions }
}

/**
 * Select explicit turns, defaulting each to its user messages and final public answer.
 * Tool/command/error events and attachment placeholders require explicit opt-in.
 */
export function selectReplayEvents<T extends ReplayExportEvent>(
  events: readonly T[],
  options: ReplaySelectionOptions,
): { events: T[]; redactions: number } {
  const selectedTurns = new Set(options.turns)
  const transform = options.includeAttachments ? (value: string) => value : stripAttachmentPlaceholders
  const candidates = events.filter(event => event.kind !== 'system'
    && !event.live
    && selectedTurns.has(getReplayTurn(event)))
  const finalAssistant = new Map<ReplayTurn, T>()

  for (const event of candidates) {
    const publicText = transform(event.publicBody ?? event.body).trim()
    if (event.kind === 'assistant' && event.answerRole !== 'intermediate' && publicText) {
      finalAssistant.set(getReplayTurn(event), event)
    }
  }

  let redactions = 0
  const selected = candidates.filter((event) => {
    if (event.kind === 'user') return transform(event.publicBody ?? event.body).trim().length > 0
    if (event.kind === 'assistant') return finalAssistant.get(getReplayTurn(event)) === event
    return options.includeTrace === true && TRACE_KINDS.has(event.kind)
  }).map((event) => {
    const sanitized = sanitizeEvent(event, transform)
    redactions += sanitized.redactions
    return sanitized.event
  })

  return { events: selected, redactions }
}

/**
 * Suggest a title only from the user messages in the selected public turns.
 * This prevents an unselected earlier turn from leaking through the default title.
 */
export function suggestReplayTitle<T extends ReplayExportEvent>(
  events: readonly T[],
  options: ReplaySelectionOptions,
  fallback: string,
): string {
  const firstUser = selectReplayEvents(events, options).events.find(event => event.kind === 'user')
  return firstUser?.summary.trim() || fallback
}

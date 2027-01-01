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

/** Redact common local-user paths and credential shapes before sharing a replay. */
export function redactText(input: string): { value: string; count: number } {
  let value = input
  let count = 0
  const replace = (pattern: RegExp, replacement: string) => {
    value = value.replace(pattern, () => { count += 1; return replacement })
  }

  replace(/\/Users\/[^/\s]+/g, '~')
  replace(/\b[A-Za-z]:\\Users\\[^\\\s]+/gi, '~')
  replace(/\b(?:sk|ghp|github_pat|xox[baprs])[-_][A-Za-z0-9_-]{12,}\b/g, '[REDACTED_SECRET]')
  replace(/\bBearer\s+[A-Za-z0-9._~+\/-]{12,}=*/gi, 'Bearer [REDACTED]')
  value = value.replace(/\b(api[_-]?key|token|secret|password)\s*[:=]\s*["']?[^\s,"']{8,}/gi, (_match, key: string) => {
    count += 1
    return `${key}=[REDACTED]`
  })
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

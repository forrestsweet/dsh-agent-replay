import { redactText } from './privacy.ts'
import type { ReplayTranscriptEvent } from './share.ts'

export const MAX_REPLAY_IMPORT_BYTES = 8 * 1024 * 1024
export const MAX_REPLAY_IMPORT_EVENTS = 5_000
export const MAX_REPLAY_IMPORT_TURNS = 500

const MAX_FIELD_CHARS = 1_000_000
const SNAPSHOT_KINDS = new Set(['user', 'assistant', 'tool', 'command', 'error'])
const SNAPSHOT_META_LABELS = new Set(['Turn', 'Step'])

export type ReplayImportFormat = 'agent-replay.v1' | 'dsh-turn-export.json'

export interface ImportedReplayEvent extends ReplayTranscriptEvent {
  time: number | null
  attachments?: number
}

export interface ImportedReplay {
  format: ReplayImportFormat
  title: string
  events: ImportedReplayEvent[]
  warnings: string[]
}

type UnknownRecord = Record<string, unknown>

function isRecord(value: unknown): value is UnknownRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function stringField(record: UnknownRecord, key: string, path: string): string | undefined {
  const value = record[key]
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string') throw new Error(`${path}.${key} must be a string`)
  if (value.length > MAX_FIELD_CHARS) throw new Error(`${path}.${key} is too large to import safely`)
  return value
}

function numberField(record: UnknownRecord, key: string, path: string): number | undefined {
  const value = record[key]
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${path}.${key} must be a finite number`)
  }
  return value
}

function timeField(record: UnknownRecord, path: string): number | null {
  return numberField(record, 'time', path) ?? null
}

function oneLine(value: string, fallback: string): string {
  const text = value.replace(/\s+/g, ' ').trim()
  if (!text) return fallback
  return text.length > 100 ? `${text.slice(0, 100)}...` : text
}

function prettyUnknown(value: unknown): string {
  if (typeof value === 'string') return value
  if (value === undefined || value === null) return ''
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

function snapshotMeta(record: UnknownRecord, path: string): { label: string; value: string }[] {
  const raw = record.meta
  if (raw === undefined) return []
  if (!Array.isArray(raw)) throw new Error(`${path}.meta must be an array`)

  const meta: { label: string; value: string }[] = []
  for (let index = 0; index < raw.length; index += 1) {
    const item = raw[index]
    const itemPath = `${path}.meta[${index}]`
    if (!isRecord(item)) throw new Error(`${itemPath} must be an object`)
    const label = stringField(item, 'label', itemPath)
    const value = stringField(item, 'value', itemPath)
    if (label === undefined || value === undefined) throw new Error(`${itemPath} needs label and value`)
    if (!SNAPSHOT_META_LABELS.has(label)) continue
    if (label === 'Turn' && !/^\d+$/.test(value.trim())) continue
    if (label === 'Step' && !/^\d+$/.test(value.trim())) continue
    meta.push({ label, value: value.trim() })
  }
  return meta
}

function parseSnapshotEvent(value: unknown, index: number): ImportedReplayEvent | null {
  const path = `events[${index}]`
  if (!isRecord(value)) throw new Error(`${path} must be an object`)

  const kind = stringField(value, 'kind', path)
  if (kind === undefined || !SNAPSHOT_KINDS.has(kind)) return null
  if (value.live === true) return null

  const title = stringField(value, 'title', path)
  const summary = stringField(value, 'summary', path)
  const body = stringField(value, 'body', path)
  if (title === undefined || summary === undefined || body === undefined) {
    throw new Error(`${path} needs kind, title, summary, and body strings`)
  }

  const event: ImportedReplayEvent = {
    kind,
    title,
    summary,
    body,
    meta: snapshotMeta(value, path),
    time: timeField(value, path),
  }
  const publicBody = stringField(value, 'publicBody', path)
  if (publicBody !== undefined) event.publicBody = publicBody
  const answerRole = stringField(value, 'answerRole', path)
  if (answerRole === 'final' || answerRole === 'intermediate') event.answerRole = answerRole
  const durationMs = numberField(value, 'durationMs', path)
  if (durationMs !== undefined) {
    if (durationMs < 0) throw new Error(`${path}.durationMs must not be negative`)
    event.durationMs = durationMs
  }
  const attachments = numberField(value, 'attachments', path)
  if (attachments !== undefined) {
    if (!Number.isSafeInteger(attachments) || attachments < 0 || attachments > 1_000) {
      throw new Error(`${path}.attachments must be an integer from 0 to 1000`)
    }
    event.attachments = attachments
  }
  return event
}

function parseAgentSnapshot(record: UnknownRecord): ImportedReplay {
  const rawEvents = record.events
  if (!Array.isArray(rawEvents)) throw new Error('Agent Replay snapshot needs an events array')
  if (rawEvents.length > MAX_REPLAY_IMPORT_EVENTS) {
    throw new Error(`Import is limited to ${MAX_REPLAY_IMPORT_EVENTS} events`)
  }

  const events: ImportedReplayEvent[] = []
  let skipped = 0
  for (let index = 0; index < rawEvents.length; index += 1) {
    const event = parseSnapshotEvent(rawEvents[index], index)
    if (event === null) skipped += 1
    else events.push(event)
  }
  if (events.length === 0) throw new Error('No share-safe replay events were found in this snapshot')

  const title = stringField(record, 'title', 'snapshot') ?? ''
  const warnings = skipped === 0 ? [] : [`${skipped} non-public snapshot event(s) were ignored.`]
  return { format: 'agent-replay.v1', title, events, warnings }
}

function dshMeta(turn: number, step: number | undefined): { label: string; value: string }[] {
  return step === undefined
    ? [{ label: 'Turn', value: String(turn) }]
    : [{ label: 'Turn', value: String(turn) }, { label: 'Step', value: String(step) }]
}

function errorDetails(record: UnknownRecord, path: string): string {
  const raw = record.error
  if (raw === undefined || raw === null) return ''
  if (!isRecord(raw)) return prettyUnknown(raw)
  const code = stringField(raw, 'code', `${path}.error`)
  const message = stringField(raw, 'message', `${path}.error`)
  return [code, message].filter(Boolean).join(': ')
}

function parseDshEvent(
  value: unknown,
  turn: number,
  index: number,
): ImportedReplayEvent | null {
  const path = `turn ${turn}.events[${index}]`
  if (!isRecord(value)) throw new Error(`${path} must be an object`)

  const type = stringField(value, 'type', path)
  if (type === undefined) throw new Error(`${path}.type must be a string`)
  const time = timeField(value, path)
  const stepValue = numberField(value, 'step', path)
  const step = stepValue !== undefined && Number.isSafeInteger(stepValue) && stepValue >= 0
    ? stepValue : undefined
  const meta = dshMeta(turn, step)

  if (type === 'user/message') {
    const text = stringField(value, 'text', path) ?? ''
    if (!text.trim()) return null
    return {
      kind: 'user', title: 'User message', summary: oneLine(text, 'Message'),
      body: text, meta, time,
    }
  }

  if (type === 'assistant/message') {
    const text = stringField(value, 'text', path) ?? ''
    if (!text.trim()) return null
    return {
      kind: 'assistant', title: 'Assistant response', summary: oneLine(text, 'Response'),
      body: text, publicBody: text, meta, time,
      answerRole: value.callsTools === true ? 'intermediate' : 'final',
    }
  }

  if (type === 'tool/call') {
    const name = stringField(value, 'name', path) ?? 'Tool call'
    const args = prettyUnknown(value.arguments)
    return {
      kind: 'tool', title: name, summary: oneLine(args, 'Tool call'),
      body: args ? `Arguments\n${args}` : 'Arguments', meta, time,
    }
  }

  if (type === 'tool/result') {
    const result = stringField(value, 'text', path) ?? ''
    const error = errorDetails(value, path)
    const isError = value.isError === true || Boolean(error)
    const body = [result && `Result\n${result}`, error && `Error\n${error}`].filter(Boolean).join('\n\n')
    return {
      kind: isError ? 'error' : 'tool', title: 'Tool result',
      summary: oneLine(result || error, isError ? 'Tool failed' : 'Tool completed'),
      body, meta, time,
    }
  }

  if (type === 'llm/retry' || type === 'llm/retry-started') {
    const retry = numberField(value, 'retry', path)
    const delay = numberField(value, 'delayMs', path)
    const error = errorDetails(value, path)
    const label = retry === undefined ? 'LLM retry' : `LLM retry #${retry}`
    const facts = [
      delay === undefined ? '' : `Delay: ${delay} ms`,
      error ? `Error: ${error}` : '',
    ].filter(Boolean)
    return {
      kind: 'error', title: label, summary: oneLine(error || facts.join(' · '), label),
      body: facts.join('\n'), meta, time,
    }
  }

  if (type === 'turn/end') {
    const reason = stringField(value, 'reason', path)
    const error = errorDetails(value, path)
    if (!error) return null
    return {
      kind: 'error', title: reason ? `Turn ${reason}` : 'Turn error',
      summary: oneLine(error, 'Turn failed'), body: error, meta, time,
    }
  }

  return null
}

function parseDshTurnExport(record: UnknownRecord): ImportedReplay {
  const rawTurns = record.turns
  if (!Array.isArray(rawTurns)) throw new Error('DSH Turn Export JSON needs a turns array')
  if (rawTurns.length > MAX_REPLAY_IMPORT_TURNS) {
    throw new Error(`Import is limited to ${MAX_REPLAY_IMPORT_TURNS} turns`)
  }

  const events: ImportedReplayEvent[] = []
  let skipped = 0
  let accepted = 0
  for (let turnIndex = 0; turnIndex < rawTurns.length; turnIndex += 1) {
    const rawTurn = rawTurns[turnIndex]
    const turnPath = `turns[${turnIndex}]`
    if (!isRecord(rawTurn)) throw new Error(`${turnPath} must be an object`)
    const turn = numberField(rawTurn, 'turn', turnPath)
    if (turn === undefined || !Number.isSafeInteger(turn) || turn < 0) {
      throw new Error(`${turnPath}.turn must be a non-negative integer`)
    }
    const rawEvents = rawTurn.events
    if (!Array.isArray(rawEvents)) throw new Error(`${turnPath}.events must be an array`)

    for (let eventIndex = 0; eventIndex < rawEvents.length; eventIndex += 1) {
      accepted += 1
      if (accepted > MAX_REPLAY_IMPORT_EVENTS) {
        throw new Error(`Import is limited to ${MAX_REPLAY_IMPORT_EVENTS} events`)
      }
      const event = parseDshEvent(rawEvents[eventIndex], turn, eventIndex)
      if (event === null) skipped += 1
      else events.push(event)
    }
  }
  if (events.length === 0) throw new Error('No supported public or trace events were found in this export')

  const metadata = record.metadata
  const metadataTitle = isRecord(metadata) ? stringField(metadata, 'title', 'metadata') : undefined
  const warnings = skipped === 0 ? [] : [`${skipped} unsupported or empty event(s) were ignored.`]
  return { format: 'dsh-turn-export.json', title: metadataTitle ?? '', events, warnings }
}

export function parseReplayImport(value: unknown): ImportedReplay {
  if (!isRecord(value)) throw new Error('Expected a JSON object from a supported export')
  if (value.format === 'agent-replay/v1') return parseAgentSnapshot(value)
  if (Array.isArray(value.turns)) return parseDshTurnExport(value)
  throw new Error('Unsupported JSON. Use an Agent Replay snapshot or a dsh-turn-export JSON file.')
}

export function parseReplayImportText(input: string): ImportedReplay {
  if (new TextEncoder().encode(input).byteLength > MAX_REPLAY_IMPORT_BYTES) {
    throw new Error(`Import is limited to ${MAX_REPLAY_IMPORT_BYTES / 1024 / 1024} MiB`)
  }
  let value: unknown
  try {
    value = JSON.parse(input)
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'invalid JSON'
    throw new Error(`Could not parse JSON: ${detail}`)
  }
  return parseReplayImport(value)
}

function safeSnapshotMeta(event: ReplayTranscriptEvent): { label: string; value: string }[] {
  return (event.meta ?? [])
    .filter(item => SNAPSHOT_META_LABELS.has(item.label)
      && /^\d+$/.test(item.value.trim()))
    .map(item => ({ label: item.label, value: item.value.trim() }))
    .slice(0, 8)
}

function safeSnapshotEvent(event: ReplayTranscriptEvent): ImportedReplayEvent | null {
  if (event.live === true || !SNAPSHOT_KINDS.has(event.kind)) return null
  const title = redactText(event.title)
  const summary = redactText(event.summary)
  const publicBody = redactText(event.publicBody ?? event.body)
  const time = event.time === undefined || event.time === null || !Number.isFinite(event.time)
    ? null : event.time
  const result: ImportedReplayEvent = {
    kind: event.kind,
    title: title.value,
    summary: summary.value,
    body: publicBody.value,
    meta: safeSnapshotMeta(event),
    time,
  }
  if (event.answerRole === 'final' || event.answerRole === 'intermediate') {
    result.answerRole = event.answerRole
  }
  if (event.durationMs !== undefined && Number.isFinite(event.durationMs) && event.durationMs >= 0) {
    result.durationMs = event.durationMs
  }
  if (event.attachments !== undefined
    && Number.isSafeInteger(event.attachments)
    && event.attachments >= 0) {
    result.attachments = event.attachments
  }
  return result
}

/** Produce a portable, redacted snapshot that the public Studio can reopen. */
export function serializeReplaySnapshot(
  title: string,
  events: readonly ReplayTranscriptEvent[],
): string {
  const safeEvents = events
    .map(safeSnapshotEvent)
    .filter((event): event is ImportedReplayEvent => event !== null)
  const payload = {
    format: 'agent-replay/v1',
    generatedBy: 'Agent Replay; built with Codex (OpenAI) assistance',
    title: redactText(title).value,
    events: safeEvents,
  }
  return `${JSON.stringify(payload, null, 2)}\n`
}

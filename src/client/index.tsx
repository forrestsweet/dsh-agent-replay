import type { Context } from '@deepseek-ai/cordis'
import type {
  AssistantBlock, ConvViewProps, ConversationNode, RunningToolCall, ToolArgs,
} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { InjectFace } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { TrajectorySnapshot } from '@deepseek-ai/dsh-client-ui-trajectory/client'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import {
  Button, Input, StateDot,
  IconClockOutlineRegular, IconCodeOutlineRegular, IconCopyOutlineRegular,
  IconCordisPluginOutlineRegular, IconDownloadOutlineRegular, IconPauseOutlineRegular,
  IconPlayOutlineRegular, IconRefreshOutlineRegular, IconSearchOutlineRegular,
  IconSettingsOutlineRegular, IconShareOutlineRegular, IconShieldOutlineRegular,
  IconSparkleRegular, IconUserOutlineRegular, IconWarningOutlineRegular,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import { useEffect, useMemo, useState } from 'react'
import type { ReactElement } from 'react'
import {
  defaultReplayTurns, getReplayTurn, inferReplayTurns, listReplayTurns, replayTurnKey, suggestReplayTitle,
} from '../privacy.ts'
import type { ReplayTurn } from '../privacy.ts'
import { serializeReplaySnapshot } from '../import.ts'
import { prepareReplayExport, shareHtml } from '../share.ts'
import { STYLES } from './styles.ts'

type ReplayKind = 'user' | 'assistant' | 'tool' | 'command' | 'system' | 'error'
type Filter = 'all' | ReplayKind

interface ReplayEvent {
  id: string
  seq: number
  time: number | null
  kind: ReplayKind
  sourceKind: string
  title: string
  summary: string
  body: string
  publicBody?: string
  answerRole?: 'final' | 'intermediate'
  meta: readonly { label: string; value: string }[]
  durationMs?: number
  live?: boolean
  attachments?: number
}

interface ReplayInjected {
  loadOlder: () => Promise<void>
}

type ReplayViewProps = ConvViewProps & InjectFace<ReplayInjected>

const COPY = {
  en: {
    tab: 'Replay', title: 'Session replay', subtitle: 'A local timeline built from this session’s real events',
    local: 'Local session data', search: 'Search events', all: 'All', user: 'User', assistant: 'Assistant',
    tool: 'Tools', command: 'Commands', system: 'System', error: 'Errors', events: 'events', tools: 'tools',
    errors: 'errors', elapsed: 'elapsed', running: 'Running', recorded: 'Recorded', play: 'Play replay', pause: 'Pause replay',
    restart: 'Replay from start', copy: 'Copy', copied: 'Copied', details: 'Event details', emptyTitle: 'Nothing to replay yet',
    emptyBody: 'Send a message in Chat. Real session events will appear here automatically.', noMatch: 'No matching events',
    noMatchBody: 'Try another search or filter.', earlier: 'Load earlier history', loading: 'Loading…', loadedWindow: 'Loaded window',
    sequence: 'Sequence', event: 'Event', timestamp: 'Timestamp', duration: 'Duration', turn: 'Turn', step: 'Step',
    live: 'LIVE', speed: 'Speed', startReplay: 'Replay from start', resume: 'Resume',
    raw: 'Recorded content', select: 'Select an event to inspect it.', publish: 'Create share page',
    publishTitle: 'Share page', publishHint: 'Choose the turns to share, inspect the exact content in the preview, then export as standalone HTML or Markdown.',
    pageTitle: 'Title',
    privacy: 'Privacy', privacyReady: 'System context, live events, and hidden reasoning excluded · paths and common secrets redacted',
    included: 'Public replay', includedHint: 'User messages and the final public assistant answer from each selected turn',
    includedHintTrace: 'User messages, the final public assistant answer, and the opted-in tool trace',
    turns: 'Turns', latestTurn: 'Latest turn', allTurns: 'All turns', clearTurns: 'Clear',
    ungroupedTurn: 'No turn metadata', selectedTurns: 'selected',
    includeTrace: 'Tool trace', traceHint: 'Optional: include tool calls, commands, and errors',
    attachments: 'Attachment placeholders', attachmentsHint: 'Optional: keep “[Image attachment]” markers. File contents are never loaded or embedded.',
    noAttachments: 'No attachment markers in the selected turns',
    noSelection: 'Select at least one turn to export.',
    preview: 'Final transcript preview', previewHint: 'The selected, redacted title and transcript exactly match both exports. Review paths and links before exporting.',
    exportHtml: 'Export HTML', exportMarkdown: 'Export Markdown', back: 'Event details', redacted: 'redactions',
    exportSnapshot: 'Export snapshot JSON',
  },
  zh: {
    tab: '回放', title: '会话回放', subtitle: '完全基于当前会话真实事件生成的本地时间线',
    local: '本地会话数据', search: '搜索事件', all: '全部', user: '用户', assistant: '助手',
    tool: '工具', command: '命令', system: '系统', error: '错误', events: '个事件', tools: '次工具',
    errors: '个错误', elapsed: '总耗时', running: '运行中', recorded: '已记录', play: '播放回放', pause: '暂停回放',
    restart: '从头回放', copy: '复制', copied: '已复制', details: '事件详情', emptyTitle: '还没有可回放的内容',
    emptyBody: '先在「对话」中发送一条消息，真实会话事件会自动出现在这里。', noMatch: '没有匹配的事件',
    noMatchBody: '请尝试其他关键词或筛选条件。', earlier: '加载更早记录', loading: '加载中…', loadedWindow: '当前加载范围',
    sequence: '序号', event: '事件', timestamp: '时间', duration: '耗时', turn: '轮次', step: '步骤',
    live: '实时', speed: '速度', startReplay: '从头回放', resume: '继续',
    raw: '记录内容', select: '选择一个事件查看详情。', publish: '生成分享页',
    publishTitle: '分享页', publishHint: '选择要分享的轮次，检查最终离开本机的内容，再导出独立 HTML 或 Markdown。',
    pageTitle: '页面标题',
    privacy: '隐私处理', privacyReady: '始终排除系统上下文、实时事件和隐藏推理，并脱敏本地路径和常见密钥',
    included: '公开内容', includedHint: '每个所选轮次的用户消息与最后一条公开助手回答',
    includedHintTrace: '用户消息、最后一条公开助手回答，以及手动选中的工具轨迹',
    turns: '轮次', latestTurn: '最新一轮', allTurns: '全部轮次', clearTurns: '清空',
    ungroupedTurn: '无轮次元数据', selectedTurns: '已选',
    includeTrace: '工具轨迹', traceHint: '可选：包含工具调用、命令和错误',
    attachments: '附件占位', attachmentsHint: '可选：保留“[Image attachment]”占位标记；插件不会读取或嵌入附件文件内容。',
    noAttachments: '所选轮次没有附件占位',
    noSelection: '请至少选择一个轮次后再导出。',
    preview: '最终转录预览', previewHint: '下方所选内容脱敏后的标题与转录将原样写入两种导出文件。导出前请检查路径和链接。',
    exportHtml: '导出 HTML', exportMarkdown: '导出 Markdown', back: '事件详情', redacted: '处脱敏',
    exportSnapshot: '导出快照 JSON',
  },
} as const

function language(): keyof typeof COPY {
  const lang = document.documentElement.lang || navigator.language
  return lang.toLowerCase().startsWith('zh') ? 'zh' : 'en'
}

const PlayIcon = IconPlayOutlineRegular
const PauseIcon = IconPauseOutlineRegular
const RestartIcon = IconRefreshOutlineRegular
const SearchIcon = IconSearchOutlineRegular
const CopyIcon = IconCopyOutlineRegular
const ShareIcon = IconShareOutlineRegular
const DownloadIcon = IconDownloadOutlineRegular
const ShieldIcon = IconShieldOutlineRegular
const ClockIcon = IconClockOutlineRegular

function EventIcon({ kind }: { kind: ReplayKind }): ReactElement {
  const props = { className: 'ar-icon-svg' }
  if (kind === 'user') return <IconUserOutlineRegular {...props} />
  if (kind === 'assistant') return <IconSparkleRegular {...props} />
  if (kind === 'tool') return <IconCordisPluginOutlineRegular {...props} />
  if (kind === 'command') return <IconCodeOutlineRegular {...props} />
  if (kind === 'error') return <IconWarningOutlineRegular {...props} />
  return <IconSettingsOutlineRegular {...props} />
}

function toPretty(value: string): string {
  try { return JSON.stringify(JSON.parse(value), null, 2) } catch { return value }
}

function stringifyUnknown(value: unknown): string {
  if (typeof value === 'string') return value
  if (value === undefined || value === null) return ''
  try { return JSON.stringify(value, null, 2) } catch { return String(value) }
}

function toolArgsText(args: ToolArgs): string {
  const record: Record<string, unknown> = {}
  for (const key of args.keys()) {
    const text = args.text(key)
    if (text !== undefined) {
      record[key] = text
      continue
    }
    const value = args.value(key)
    if (value !== undefined) record[key] = value
  }
  return Object.keys(record).length === 0 ? '' : JSON.stringify(record, null, 2)
}

function contentText(content: readonly unknown[]): string {
  return content.map((block) => {
    if (typeof block !== 'object' || block === null) return stringifyUnknown(block)
    const item = block as Record<string, unknown>
    if (typeof item.text === 'string') return item.text
    if (item.type === 'image') return '[Image attachment]'
    if (item.type === 'tool-result' && 'content' in item) {
      if (typeof item.content === 'string') return item.content
      if (Array.isArray(item.content)) return contentText(item.content)
      return stringifyUnknown(item.content)
    }
    return stringifyUnknown(block)
  }).filter(Boolean).join('\n\n')
}

function countAttachments(content: readonly unknown[]): number {
  return content.reduce<number>((count, block) => {
    if (typeof block !== 'object' || block === null) return count
    const item = block as Record<string, unknown>
    if (item.type === 'image') return count + 1
    if (item.type === 'tool-result' && Array.isArray(item.content)) return count + countAttachments(item.content)
    return count
  }, 0)
}

function assistantText(blocks: readonly AssistantBlock[]): string {
  return blocks.map((block) => {
    if (block.kind === 'text') return block.text
    if (block.kind === 'reasoning') return block.text
    if (block.kind === 'tool-call') return `${block.name}\n${toPretty(block.argsRaw)}`
    if (block.kind === 'image') return '[Image attachment]'
    return stringifyUnknown(block.block)
  }).filter(Boolean).join('\n\n')
}

function oneLine(value: string, fallback: string): string {
  const text = value.replace(/\s+/g, ' ').trim()
  if (!text) return fallback
  return text.length > 100 ? `${text.slice(0, 100)}…` : text
}

function baseMeta(node: ConversationNode): { label: string; value: string }[] {
  const record = node as unknown as Record<string, unknown>
  const meta: { label: string; value: string }[] = []
  if (typeof record.turn === 'number') meta.push({ label: 'Turn', value: String(record.turn) })
  if (typeof record.step === 'number') meta.push({ label: 'Step', value: String(record.step) })
  return meta
}

function nodeEvent(node: ConversationNode): ReplayEvent {
  const base = { id: `node-${node.seq}`, seq: node.seq, time: node.time, sourceKind: node.kind }
  const meta = baseMeta(node)
  switch (node.kind) {
    case 'user': {
      const body = contentText(node.content)
      const attachments = countAttachments(node.content)
      return { ...base, kind: 'user', title: 'User message', summary: oneLine(body, 'Message'), body, meta, attachments }
    }
    case 'steering': {
      const body = contentText(node.content)
      const attachments = countAttachments(node.content)
      return { ...base, kind: 'user', title: 'Steering message', summary: oneLine(body, 'Steering'), body, meta, attachments }
    }
    case 'assistant': {
      const body = assistantText(node.blocks)
      const attachments = node.blocks.filter((block: AssistantBlock) => block.kind === 'image').length
      const publicBody = node.blocks
        .filter((block: AssistantBlock) => block.kind === 'text')
        .map((block: AssistantBlock) => block.kind === 'text' ? block.text : '')
        .filter(Boolean)
        .join('\n\n')
      const model = node.providerMetadata?.model ?? node.requestConfig?.model
      const timing = node.timing
      const durationMs = timing?.stepStartTime === null || timing?.stepStartTime === undefined
        ? undefined : Math.max(0, timing.completedTime - timing.stepStartTime)
      return {
        ...base, kind: 'assistant', title: model ? `Assistant · ${model}` : 'Assistant response',
        summary: oneLine(publicBody || body, node.interrupted ? 'Interrupted response' : 'Response'),
        body, publicBody, meta, durationMs, attachments,
        answerRole: node.interrupted || node.blocks.some((block: AssistantBlock) => block.kind === 'tool-call')
          ? 'intermediate' : 'final',
      }
    }
    case 'tool-result': {
      const name = node.name || node.callId
      const result = contentText(node.content)
      const attachments = countAttachments(node.content)
      const args = node.call === null ? toolArgsText(node.args) : toPretty(node.call.argsRaw)
      const body = [args && `Arguments\n${args}`, result && `Result\n${result}`].filter(Boolean).join('\n\n')
      return {
        ...base, kind: node.isError ? 'error' : 'tool', title: name,
        summary: node.isError ? oneLine(result, 'Tool failed') : oneLine(result, 'Tool completed'), body, meta,
        durationMs: node.callTime === null ? undefined : Math.max(0, node.time - node.callTime), attachments,
      }
    }
    case 'command': {
      const command = `/${node.name ?? 'command'}${node.args ?? ''}`
      const outcome = node.outcome?.text ?? (node.outcome === null ? 'Running' : node.outcome.kind)
      return { ...base, kind: node.outcome?.kind === 'error' ? 'error' : 'command', title: command, summary: oneLine(outcome, command), body: outcome, meta }
    }
    case 'turn-error':
      return { ...base, kind: 'error', title: node.code ?? 'Turn error', summary: node.message, body: node.message, meta }
    case 'model-retry':
      return { ...base, kind: 'system', title: 'Model retry', summary: node.retryState, body: stringifyUnknown(node), meta }
    case 'turn-max-tokens':
      return { ...base, kind: 'system', title: 'Token limit reached', summary: 'The turn ended at its output token limit.', body: '', meta }
    case 'compaction': {
      const compactedItems = node.shadowedItemCount === null ? null : `${node.shadowedItemCount} items replaced`
      const compactedTokens = node.shadowedTokenCount === null ? null : `${node.shadowedTokenCount} estimated tokens replaced`
      const body = [compactedItems, compactedTokens].filter(Boolean).join('\n')
      return {
        ...base, kind: 'system', title: 'Context compacted',
        summary: node.shadowedItemCount === null ? 'Conversation context compacted' : `${node.shadowedItemCount} items compacted`,
        body, meta,
      }
    }
    case 'context': {
      const body = contentText(node.content)
      return { ...base, kind: 'system', title: node.producer.label ?? 'Context', summary: oneLine(body, 'Context injected'), body, meta }
    }
    default:
      return { ...base, kind: 'system', title: node.type, summary: oneLine(stringifyUnknown(node), node.type), body: stringifyUnknown(node), meta }
  }
}

function runningToolEvent(call: RunningToolCall, index: number): ReplayEvent {
  const body = call.phase === 'start' ? toPretty(call.argsRaw) : toolArgsText(call.args)
  return {
    id: `running-${call.callId}`, seq: Number.MAX_SAFE_INTEGER - 1000 + index, time: call.time,
    kind: 'tool', sourceKind: 'tool-call', title: call.name, summary: oneLine(body, 'Tool is running'), body,
    meta: [{ label: 'Turn', value: String(call.turn) }, { label: 'Step', value: String(call.step) }], live: true,
  }
}

function partialEvent(snapshot: TrajectorySnapshot): ReplayEvent | null {
  if (snapshot.partial === null) return null
  const body = assistantText(snapshot.partial.blocks)
  return {
    id: `partial-${snapshot.partial.turn}-${snapshot.partial.step}`, seq: Number.MAX_SAFE_INTEGER,
    time: null, kind: 'assistant', sourceKind: 'assistant-partial', title: 'Assistant streaming',
    summary: oneLine(body, 'Generating response…'), body,
    meta: [{ label: 'Turn', value: String(snapshot.partial.turn) }, { label: 'Step', value: String(snapshot.partial.step) }], live: true,
  }
}

function buildEvents(snapshot: TrajectorySnapshot): ReplayEvent[] {
  const settled = inferReplayTurns(
    snapshot.eventNodes.slice().sort((a, b) => a.seq - b.seq).map(nodeEvent),
  )
  const running = snapshot.runningCalls.map(runningToolEvent)
  const partial = partialEvent(snapshot)
  return [...settled, ...running, ...(partial === null ? [] : [partial])]
    .sort((a, b) => a.seq - b.seq)
}

function formatClock(time: number | null, live: string): string {
  if (time === null) return live
  return new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(time)
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`
  const minutes = Math.floor(ms / 60_000)
  const seconds = Math.floor((ms % 60_000) / 1000)
  return `${minutes}m ${seconds.toString().padStart(2, '0')}s`
}

function offsetLabel(time: number | null, start: number | null, live: string): string {
  if (time === null || start === null) return live
  const seconds = Math.max(0, Math.round((time - start) / 1000))
  const minutes = Math.floor(seconds / 60)
  return `+${minutes.toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`
}

function ReplayView({ useSession, useTrajectory, loadOlder }: ReplayViewProps): ReactElement {
  const snapshot = useTrajectory(value => value)
  const session = useSession(value => value)
  const t = COPY[language()]
  const events = useMemo(() => buildEvents(snapshot), [snapshot])
  const turns = useMemo(() => listReplayTurns(events), [events])
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const [replaying, setReplaying] = useState(false)
  const [rate, setRate] = useState(1)
  const [copied, setCopied] = useState(false)
  const [publishOpen, setPublishOpen] = useState(false)
  const titleStorageKey = `agent-replay:title:${session.sessionId}`
  const [shareTitleState, setShareTitleState] = useState<{ sessionId: SessionId; value: string }>(() => ({
    sessionId: session.sessionId, value: localStorage.getItem(titleStorageKey) ?? '',
  }))
  const shareTitle = shareTitleState.sessionId === session.sessionId
    ? shareTitleState.value
    : (localStorage.getItem(titleStorageKey) ?? '')
  const [selectedTurns, setSelectedTurns] = useState<ReplayTurn[]>(() => defaultReplayTurns(events))
  const [includeTrace, setIncludeTrace] = useState(false)
  const [includeAttachments, setIncludeAttachments] = useState(false)

  useEffect(() => {
    // Remove fields persisted by the discarded early preview.
    localStorage.removeItem('agent-replay:repo')
    localStorage.removeItem('agent-replay:title')
  }, [])

  useEffect(() => {
    setPublishOpen(false)
  }, [session.sessionId])

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return events.filter(event => (filter === 'all' || event.kind === filter)
      && (!needle || `${event.title}\n${event.summary}\n${event.body}`.toLowerCase().includes(needle)))
  }, [events, filter, query])
  const activeIndex = Math.max(0, filtered.findIndex(event => event.id === selectedId))
  const active = filtered[activeIndex] ?? null
  const timed = events.filter(event => event.time !== null)
  const startTime = timed[0]?.time ?? null
  const endTime = timed.at(-1)?.time ?? startTime
  const elapsed = startTime === null || endTime === null ? 0 : Math.max(0, endTime - startTime)
  const toolCount = events.filter(event => event.sourceKind === 'tool-result').length
  const errorCount = events.filter(event => event.kind === 'error').length
  const defaultTitle = useMemo(() => suggestReplayTitle(events, {
    turns: selectedTurns, includeTrace, includeAttachments,
  }, t.title), [events, selectedTurns, includeTrace, includeAttachments, t.title])
  const resolvedTitle = shareTitle.trim() || defaultTitle
  const prepared = useMemo(() => prepareReplayExport(resolvedTitle, events, {
    turns: selectedTurns, includeTrace, includeAttachments,
  }), [resolvedTitle, events, selectedTurns, includeTrace, includeAttachments])
  const attachmentCount = useMemo(() => {
    const selected = new Set(selectedTurns)
    return events.filter(event => event.kind !== 'system' && !event.live && selected.has(getReplayTurn(event))
      && (event.kind === 'user' || (includeTrace && (event.kind === 'tool' || event.kind === 'command' || event.kind === 'error'))))
      .reduce((total, event) => total + (event.attachments ?? 0), 0)
  }, [events, selectedTurns, includeTrace])

  useEffect(() => {
    if (filtered.length === 0) {
      setPlaying(false)
      return
    }
    if (selectedId === null || !filtered.some(event => event.id === selectedId)) {
      setSelectedId(filtered.at(-1)?.id ?? null)
    }
  }, [filtered, selectedId])

  useEffect(() => {
    const available = new Set(turns.map(group => replayTurnKey(group.turn)))
    setSelectedTurns((current) => {
      const valid = current.filter(turn => available.has(replayTurnKey(turn)))
      if (valid.length === current.length) return current
      return valid.length > 0 ? valid : defaultReplayTurns(events)
    })
  }, [events, turns])

  useEffect(() => {
    if (attachmentCount === 0) setIncludeAttachments(false)
  }, [attachmentCount])

  useEffect(() => {
    if (!playing || filtered.length === 0) return
    const index = filtered.findIndex(event => event.id === selectedId)
    const current = filtered[index]
    const next = filtered[index + 1]
    if (current === undefined || next === undefined) {
      setPlaying(false)
      setReplaying(false)
      return
    }
    const recordedGap = current.time === null || next.time === null
      ? 800
      : Math.max(0, next.time - current.time)
    // Preserve the recorded rhythm while keeping long idle periods practical.
    const delay = Math.min(4_000, Math.max(350, recordedGap / rate))
    const timer = window.setTimeout(() => {
      const index = filtered.findIndex(event => event.id === selectedId)
      if (index < 0 || index >= filtered.length - 1) {
        setPlaying(false)
        setReplaying(false)
        return
      }
      setSelectedId(filtered[index + 1]?.id ?? null)
    }, delay)
    return () => window.clearTimeout(timer)
  }, [filtered, playing, rate, selectedId])

  const filters: readonly Filter[] = ['all', 'user', 'assistant', 'tool', 'command', 'system', 'error']
  const filterLabels = { all: t.all, user: t.user, assistant: t.assistant, tool: t.tool, command: t.command, system: t.system, error: t.error }
  const progress = filtered.length <= 1 ? 100 : (activeIndex / (filtered.length - 1)) * 100

  function replayFromStart(): void {
    setSelectedId(filtered[0]?.id ?? null)
    setReplaying(true)
    setPlaying(filtered.length > 1)
  }

  async function copyBody(): Promise<void> {
    if (!active) return
    try {
      await navigator.clipboard.writeText(active.body || active.summary)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1400)
    } catch {}
  }

  function togglePublishView(): void {
    if (!publishOpen) {
      setSelectedTurns(defaultReplayTurns(events))
      setIncludeTrace(false)
      setIncludeAttachments(false)
    }
    setPublishOpen(!publishOpen)
    setPlaying(false)
  }

  function toggleTurn(turn: ReplayTurn): void {
    setSelectedTurns(current => current.includes(turn)
      ? current.filter(item => item !== turn)
      : [...current, turn])
  }

  function exportReplay(format: 'html' | 'markdown' | 'snapshot'): void {
    if (prepared.events.length === 0) return
    localStorage.setItem(titleStorageKey, shareTitle)
    localStorage.removeItem('agent-replay:repo')
    const content = format === 'html'
      ? shareHtml(prepared.title, prepared.events)
      : format === 'markdown'
        ? prepared.markdown
        : serializeReplaySnapshot(prepared.title, prepared.events)
    const mime = format === 'html'
      ? 'text/html'
      : format === 'markdown' ? 'text/markdown' : 'application/json'
    const extension = format === 'html' ? 'html' : format === 'markdown' ? 'md' : 'agent-replay.json'
    const blob = new Blob([content], { type: `${mime};charset=utf-8` })
    const href = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = href
    anchor.download = `${prepared.title.replace(/[^a-z0-9\u4e00-\u9fff]+/gi, '-').replace(/^-|-$/g, '') || 'agent-replay'}.${extension}`
    anchor.click()
    window.setTimeout(() => URL.revokeObjectURL(href), 1_000)
  }

  if (events.length === 0) {
    return <div className="ar-root ar-empty-root">
      <div className="ar-empty-mark"><PlayIcon /></div>
      <h2>{t.emptyTitle}</h2>
      <p>{t.emptyBody}</p>
    </div>
  }

  return <div className="ar-root">
    <header className="ar-toolbar">
      <div className="ar-toolbar-actions">
        <button className="ar-toolbar-button" onClick={playing ? () => setPlaying(false) : replayFromStart}>{playing ? <PauseIcon /> : <PlayIcon />}{playing ? t.pause : t.startReplay}</button>
        <button className={`ar-toolbar-button ${publishOpen ? 'active' : ''}`} onClick={togglePublishView}><ShareIcon />{publishOpen ? t.back : t.publish}</button>
      </div>
      <div className="ar-search"><SearchIcon /><input value={query} onChange={event => setQuery(event.target.value)} placeholder={t.search} /></div>
      <div className="ar-status"><StateDot state={session.running ? 'ongoing' : 'done'} size={10} /><span>{session.running ? t.running : t.recorded}</span><b>{t.local}</b></div>
    </header>

    <section className="ar-summary">
      <div className="ar-metric"><strong>{events.length}</strong><span>{t.events}</span></div>
      <div className="ar-metric"><strong>{toolCount}</strong><span>{t.tools}</span></div>
      <div className={`ar-metric ${errorCount > 0 ? 'danger' : ''}`}><strong>{errorCount}</strong><span>{t.errors}</span></div>
      <div className="ar-metric"><strong>{formatDuration(elapsed)}</strong><span>{t.elapsed}</span></div>
      <div className="ar-event-map" aria-hidden="true">{events.slice(-80).map(event => <i key={event.id} className={event.kind} />)}</div>
    </section>

    <div className="ar-workspace">
      <aside className="ar-sidebar">
        <div className="ar-filters">{filters.map(item => <button key={item} className={filter === item ? 'active' : ''} onClick={() => setFilter(item)}>{filterLabels[item]}</button>)}</div>
        <div className="ar-list">
          {session.hasMore && <button className="ar-older" disabled={session.loadingOlder} onClick={() => void loadOlder()}>{session.loadingOlder ? t.loading : t.earlier}</button>}
          {filtered.length === 0 ? <div className="ar-no-match"><SearchIcon /><strong>{t.noMatch}</strong><span>{t.noMatchBody}</span></div> : filtered.map((event, index) => <button
            key={event.id}
            className={`ar-event ${active?.id === event.id ? 'active' : ''} ${replaying && index > activeIndex ? 'future' : ''} ${replaying && index < activeIndex ? 'played' : ''}`}
            onClick={() => { setSelectedId(event.id); setPlaying(false); setReplaying(false); setPublishOpen(false) }}
          >
            <span className={`ar-event-icon ${event.kind}`}><EventIcon kind={event.kind} /></span>
            <span className="ar-event-copy"><strong>{event.title}</strong><span>{event.summary}</span></span>
            <span className="ar-event-time">{offsetLabel(event.time, startTime, t.live)}</span>
          </button>)}
        </div>
        <div className="ar-player">
          <button className="ar-play" onClick={() => {
            if (playing) { setPlaying(false); return }
            if (!replaying || activeIndex >= filtered.length - 1) { replayFromStart(); return }
            setPlaying(true)
          }} aria-label={playing ? t.pause : replaying ? t.resume : t.play}>{playing ? <PauseIcon /> : <PlayIcon />}<span>{playing ? t.pause : replaying ? t.resume : t.play}</span></button>
          <div className="ar-progress"><div><i style={{ width: `${progress}%` }} /></div><span>{filtered.length === 0 ? '0 / 0' : `${activeIndex + 1} / ${filtered.length}`}</span></div>
          <select value={rate} onChange={event => setRate(Number(event.target.value))} aria-label={t.speed}><option value="1">1×</option><option value="2">2×</option><option value="4">4×</option></select>
          <button className="ar-restart" onClick={replayFromStart} aria-label={t.restart}><RestartIcon /></button>
        </div>
      </aside>

      <main className="ar-detail">
        {publishOpen ? <div className="ar-publish">
          <div className="ar-publish-head"><div><span>{t.publishTitle}</span><h2>{t.publish}</h2><p>{t.publishHint}</p></div><ShareIcon /></div>
          <div className="ar-settings">
            <label><span>{t.pageTitle}</span><Input className="ar-settings-input" value={shareTitle} onChange={event => setShareTitleState({
              sessionId: session.sessionId, value: event.target.value,
            })} placeholder={defaultTitle} /></label>
            <div className="ar-setting-row ar-turns-row">
              <span><ShareIcon />{t.turns}</span>
              <div className="ar-turn-picker">
                <div className="ar-turn-actions">
                  <button onClick={() => setSelectedTurns(defaultReplayTurns(events))}>{t.latestTurn}</button>
                  <button onClick={() => setSelectedTurns(turns.map(group => group.turn))}>{t.allTurns}</button>
                  <button onClick={() => setSelectedTurns([])}>{t.clearTurns}</button>
                  <small>{selectedTurns.length} / {turns.length} {t.selectedTurns}</small>
                </div>
                <div className="ar-turn-list">{turns.map(group => <label key={replayTurnKey(group.turn)} className="ar-check">
                  <input type="checkbox" checked={selectedTurns.includes(group.turn)} onChange={() => toggleTurn(group.turn)} />
                  <span><strong>{group.turn === null ? t.ungroupedTurn : `${t.turn} ${group.turn}`}</strong><small>{group.events.length} {t.events}</small></span>
                </label>)}</div>
              </div>
            </div>
            <div className="ar-setting-row">
              <span>{t.includeTrace}</span>
              <div><label className="ar-check">
                <input type="checkbox" checked={includeTrace} onChange={event => setIncludeTrace(event.target.checked)} />
                <span><strong>{t.traceHint}</strong></span>
              </label></div>
            </div>
            <div className="ar-setting-row">
              <span>{t.attachments}</span>
              <div><label className="ar-check">
                <input type="checkbox" checked={includeAttachments} disabled={attachmentCount === 0} onChange={event => setIncludeAttachments(event.target.checked)} />
                <span><strong>{attachmentCount === 0 ? t.noAttachments : t.attachmentsHint}</strong></span>
              </label></div>
            </div>
            <div className="ar-setting-row"><span><ShieldIcon />{t.privacy}</span><div><strong>{t.privacyReady}</strong><small>{prepared.redactions} {t.redacted}</small></div></div>
            <div className="ar-setting-row"><span><ShareIcon />{t.included}</span><div><strong>{prepared.events.length} {t.events}</strong><small>{includeTrace ? t.includedHintTrace : t.includedHint}</small></div></div>
          </div>
          <div className="ar-share-preview">
            <span>{t.preview}</span>
            <p>{t.previewHint}</p>
            <h3>{prepared.title}</h3>
            <p>{prepared.events.length} {t.events} · {selectedTurns.length} / {turns.length} {t.selectedTurns}</p>
            {prepared.events.length === 0
              ? <div className="ar-preview-empty">{t.noSelection}</div>
              : <pre className="ar-transcript-preview">{prepared.markdown}</pre>}
          </div>
          <div className="ar-export-actions">
            <Button size="sm" variant="primary" icon={<DownloadIcon size={13} />} disabled={prepared.events.length === 0} onClick={() => exportReplay('html')}>{t.exportHtml}</Button>
            <Button size="sm" variant="outline" icon={<IconCodeOutlineRegular size={13} />} disabled={prepared.events.length === 0} onClick={() => exportReplay('markdown')}>{t.exportMarkdown}</Button>
            <Button size="sm" variant="outline" icon={<DownloadIcon size={13} />} disabled={prepared.events.length === 0} onClick={() => exportReplay('snapshot')}>{t.exportSnapshot}</Button>
          </div>
        </div> : active === null ? <div className="ar-select-hint">{t.select}</div> : <>
          <div className="ar-detail-head">
            <span className={`ar-detail-icon ${active.kind}`}><EventIcon kind={active.kind} /></span>
            <div><span>{t.details} · {active.sourceKind}</span><h2>{active.title}</h2><p>{active.summary}</p></div>
            {active.live && <b className="ar-live-badge"><i />{t.live}</b>}
          </div>
          <div className="ar-facts">
            <div><span>{t.sequence}</span><strong>#{active.seq > 1_000_000_000 ? '—' : active.seq}</strong></div>
            <div><span>{t.timestamp}</span><strong>{formatClock(active.time, t.live)}</strong></div>
            <div><span>{t.duration}</span><strong>{active.durationMs === undefined ? '—' : formatDuration(active.durationMs)}</strong></div>
            {active.meta.map(item => <div key={item.label}><span>{item.label === 'Turn' ? t.turn : item.label === 'Step' ? t.step : item.label}</span><strong>{item.value}</strong></div>)}
          </div>
          <section className="ar-content-card">
            <div className="ar-content-head"><span>{t.raw}</span><button onClick={() => void copyBody()} disabled={!active.body}><CopyIcon />{copied ? t.copied : t.copy}</button></div>
            <pre>{active.body || active.summary}</pre>
          </section>
          <div className="ar-truth-note"><ClockIcon /><span>{t.loadedWindow}: {startTime === null ? '—' : formatClock(startTime, t.live)} — {endTime === null ? '—' : formatClock(endTime, t.live)}</span></div>
        </>}
      </main>
    </div>
  </div>
}

/** Services required by the browser plugin. */
export const inject = ['slots', 'sessions']

/** Add a native, session-scoped Replay tab to the conversation view ring. */
export function apply(ctx: Context): void {
  ctx.effect(() => {
    const style = document.createElement('style')
    style.dataset.agentReplay = 'true'
    style.textContent = STYLES
    document.head.appendChild(style)
    return () => style.remove()
  }, 'agent-replay: styles')

  ctx.slots.inject('conversation.view', () => ctx.slots.register({
    name: 'conversation.view', id: 'agent-replay', order: 20, label: () => COPY[language()].tab,
    inject: (sessionId: SessionId): ReplayInjected => ({
      loadOlder: async () => { await ctx.sessions.binding(sessionId)?.session.loadOlder() },
    }),
  }, ReplayView))
}

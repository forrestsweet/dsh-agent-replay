import {
  MAX_REPLAY_IMPORT_BYTES, parseReplayImportText, serializeReplaySnapshot,
} from '../import.ts'
import type { ImportedReplay, ImportedReplayEvent } from '../import.ts'
import {
  defaultReplayTurns, getReplayTurn, listReplayTurns, replayTurnKey,
  suggestReplayTitle,
} from '../privacy.ts'
import type { ReplayTurn, ReplayTurnGroup } from '../privacy.ts'
import { prepareReplayExport, shareHtml } from '../share.ts'

type PreviewMode = 'html' | 'markdown'
type MessageTone = 'success' | 'warn' | 'error'

const SAMPLE_SNAPSHOT = {
  format: 'agent-replay/v1',
  generatedBy: 'Synthetic Studio sample; no real session data',
  title: 'SYNTHETIC SAMPLE - release checklist',
  events: [
    {
      kind: 'system',
      title: 'Private context',
      summary: 'This synthetic system event must be omitted.',
      body: 'SYNTHETIC_PRIVATE_CONTEXT',
      meta: [],
      time: 1798766400000,
    },
    {
      kind: 'user',
      title: 'User message',
      summary: 'Inspect a synthetic release folder and its checklist.',
      body: 'Inspect /Users/demo-operator/demo-repo/release with token=demo-fixture-not-a-secret.',
      meta: [{ label: 'Turn', value: '1' }],
      time: 1798766401000,
    },
    {
      kind: 'assistant',
      title: 'Assistant response',
      summary: 'I will inspect the synthetic checklist.',
      body: 'I will inspect the synthetic checklist with the available tool.',
      meta: [{ label: 'Turn', value: '1' }, { label: 'Step', value: '1' }],
      answerRole: 'intermediate',
      time: 1798766402000,
    },
    {
      kind: 'tool',
      title: 'read_file',
      summary: 'Read the synthetic release checklist.',
      body: 'Arguments\n{"path":"/Users/demo-operator/demo-repo/checklist.md"}\n\nResult\n3 checks passed; 1 note is missing.',
      meta: [{ label: 'Turn', value: '1' }, { label: 'Step', value: '1' }],
      time: 1798766403000,
    },
    {
      kind: 'assistant',
      title: 'Assistant response',
      summary: 'The synthetic checklist has one missing release note.',
      body: 'The synthetic checklist has one missing release note. Add it before publishing.',
      meta: [{ label: 'Turn', value: '1' }, { label: 'Step', value: '2' }],
      answerRole: 'final',
      time: 1798766404000,
    },
    {
      kind: 'user',
      title: 'User message',
      summary: 'Draft a short handoff for the synthetic release.',
      body: 'Draft a short handoff for the synthetic release.\n\n[Image attachment]',
      meta: [{ label: 'Turn', value: '2' }],
      attachments: 1,
      time: 1798766405000,
    },
    {
      kind: 'tool',
      title: 'search_files',
      summary: 'Find the synthetic release note.',
      body: 'Arguments\n{"query":"release-note"}\n\nResult\nNo matching synthetic file.',
      meta: [{ label: 'Turn', value: '2' }, { label: 'Step', value: '1' }],
      time: 1798766406000,
    },
    {
      kind: 'assistant',
      title: 'Assistant response',
      summary: 'Include the release owner, checks, and one unresolved note.',
      body: 'Include the release owner, the three completed checks, and the one unresolved release note. Keep it in /Users/demo-operator/demo-repo/handoff.md.',
      meta: [{ label: 'Turn', value: '2' }, { label: 'Step', value: '2' }],
      answerRole: 'final',
      time: 1798766407000,
    },
  ],
} as const

const SAMPLE_TEXT = JSON.stringify(SAMPLE_SNAPSHOT)

let imported: ImportedReplay | null = null
let events: ImportedReplayEvent[] = []
let turns: ReplayTurnGroup<ImportedReplayEvent>[] = []
let selectedTurns: ReplayTurn[] = []
let shareTitle = ''
let includeTrace = false
let includeAttachments = false
let previewMode: PreviewMode = 'html'
let lastHtmlKey = ''
let copyTimer: number | undefined

function element<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id)
  if (node === null) throw new Error(`Studio is missing required element #${id}`)
  return node as T
}

const dropZone = element<HTMLDivElement>('dropZone')
const fileInput = element<HTMLInputElement>('fileInput')
const pasteInput = element<HTMLTextAreaElement>('pasteInput')
const pasteButton = element<HTMLButtonElement>('pasteButton')
const sampleButton = element<HTMLButtonElement>('sampleButton')
const sourceMeta = element<HTMLSpanElement>('sourceMeta')
const message = element<HTMLDivElement>('message')
const titleInput = element<HTMLInputElement>('titleInput')
const latestButton = element<HTMLButtonElement>('latestButton')
const allButton = element<HTMLButtonElement>('allButton')
const clearButton = element<HTMLButtonElement>('clearButton')
const selectionCount = element<HTMLSpanElement>('selectionCount')
const turnList = element<HTMLDivElement>('turnList')
const traceToggle = element<HTMLInputElement>('traceToggle')
const attachmentToggle = element<HTMLInputElement>('attachmentToggle')
const attachmentHint = element<HTMLElement>('attachmentHint')
const includedCount = element<HTMLElement>('includedCount')
const redactionCount = element<HTMLElement>('redactionCount')
const downloadHtml = element<HTMLButtonElement>('downloadHtml')
const downloadMarkdown = element<HTMLButtonElement>('downloadMarkdown')
const copyMarkdown = element<HTMLButtonElement>('copyMarkdown')
const copyLabel = element<HTMLSpanElement>('copyLabel')
const downloadSnapshot = element<HTMLButtonElement>('downloadSnapshot')
const previewTitle = element<HTMLElement>('previewTitle')
const previewHint = element<HTMLParagraphElement>('previewHint')
const previewEvents = element<HTMLElement>('previewEvents')
const previewTurns = element<HTMLSpanElement>('previewTurns')
const htmlTab = element<HTMLButtonElement>('htmlTab')
const markdownTab = element<HTMLButtonElement>('markdownTab')
const emptyPreview = element<HTMLDivElement>('emptyPreview')
const htmlPreview = element<HTMLIFrameElement>('htmlPreview')
const markdownPreview = element<HTMLPreElement>('markdownPreview')

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function plural(count: number, singular: string): string {
  return `${count} ${singular}${count === 1 ? '' : 's'}`
}

function setMessage(text: string, tone: MessageTone): void {
  message.textContent = text
  message.dataset.tone = tone
  message.hidden = false
}

function attachmentMarkerCount(): number {
  const selected = new Set(selectedTurns)
  return events
    .filter(event => event.kind !== 'system'
      && !event.live
      && selected.has(getReplayTurn(event))
      && (event.kind === 'user'
        || (includeTrace && (event.kind === 'tool' || event.kind === 'command' || event.kind === 'error'))))
    .reduce((total, event) => total + (event.attachments ?? 0), 0)
}

function applyImport(result: ImportedReplay, source: string): void {
  imported = result
  events = result.events
  turns = listReplayTurns(events)
  selectedTurns = defaultReplayTurns(events)
  shareTitle = ''
  includeTrace = false
  includeAttachments = false
  lastHtmlKey = ''
  sourceMeta.textContent = `${source} - ${result.format} - ${plural(events.length, 'event')}`
  if (result.warnings.length > 0) {
    setMessage(`${result.warnings.join(' ')} Review the loaded events before exporting.`, 'warn')
  } else {
    setMessage(`Loaded ${plural(events.length, 'event')} from ${source}. Everything remains in this tab.`, 'success')
  }
  render()
}

function loadText(text: string, source: string): void {
  try {
    applyImport(parseReplayImportText(text), source)
  } catch (error) {
    setMessage(errorText(error), 'error')
  }
}

async function readFile(file: File): Promise<void> {
  if (file.size > MAX_REPLAY_IMPORT_BYTES) {
    setMessage(`Import is limited to ${MAX_REPLAY_IMPORT_BYTES / 1024 / 1024} MiB. This file is too large.`, 'error')
    return
  }
  try {
    const text = await file.text()
    loadText(text, file.name || 'Local file')
  } catch (error) {
    setMessage(`Could not read that file: ${errorText(error)}`, 'error')
  } finally {
    fileInput.value = ''
  }
}

function toggleTurn(turn: ReplayTurn): void {
  selectedTurns = selectedTurns.includes(turn)
    ? selectedTurns.filter(item => item !== turn)
    : [...selectedTurns, turn]
  render()
}

function setPreviewMode(mode: PreviewMode): void {
  previewMode = mode
  render()
}

function renderTurnList(): void {
  turnList.replaceChildren()
  for (const group of turns) {
    const label = document.createElement('label')
    label.className = 'turn-option'
    const checkbox = document.createElement('input')
    checkbox.type = 'checkbox'
    checkbox.checked = selectedTurns.includes(group.turn)
    checkbox.addEventListener('change', () => toggleTurn(group.turn))
    const copy = document.createElement('span')
    const name = document.createElement('strong')
    name.textContent = group.turn === null ? 'No turn metadata' : `Turn ${group.turn}`
    const count = document.createElement('small')
    count.textContent = plural(group.events.length, 'event')
    copy.append(name, count)
    label.append(checkbox, copy)
    turnList.append(label)
  }
}

function encodedFileBase(title: string): string {
  return title.replace(/[^a-z0-9\u4e00-\u9fff]+/gi, '-').replace(/^-|-$/g, '') || 'agent-replay'
}

function download(name: string, mime: string, content: string): void {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` })
  const href = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = href
  anchor.download = name
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(href), 1_000)
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {}

  const fallback = document.createElement('textarea')
  fallback.value = text
  fallback.setAttribute('aria-hidden', 'true')
  fallback.style.position = 'fixed'
  fallback.style.left = '-9999px'
  fallback.style.top = '0'
  document.body.append(fallback)
  fallback.select()
  let copied = false
  try {
    copied = document.execCommand('copy')
  } catch {}
  fallback.remove()
  return copied
}

function render(): void {
  const loaded = imported !== null
  const attachmentCount = attachmentMarkerCount()
  if (attachmentCount === 0) includeAttachments = false

  const options = { turns: selectedTurns, includeTrace, includeAttachments }
  const fallbackTitle = loaded ? suggestReplayTitle(events, options, 'Agent Replay') : 'Agent Replay'
  const resolvedTitle = shareTitle.trim() || fallbackTitle
  const prepared = loaded
    ? prepareReplayExport(resolvedTitle, events, options)
    : { title: '', events: [], redactions: 0, markdown: '' }
  const hasOutput = prepared.events.length > 0

  if (titleInput.value !== shareTitle) titleInput.value = shareTitle
  titleInput.disabled = !loaded
  titleInput.placeholder = fallbackTitle
  latestButton.disabled = turns.length === 0
  allButton.disabled = turns.length === 0
  clearButton.disabled = turns.length === 0
  selectionCount.textContent = `${selectedTurns.length} selected`
  traceToggle.disabled = events.length === 0
  traceToggle.checked = includeTrace
  attachmentToggle.disabled = attachmentCount === 0
  attachmentToggle.checked = includeAttachments
  attachmentHint.textContent = attachmentCount === 0
    ? 'No attachment markers are loaded for the selected turns. Attachment bytes are never read or embedded.'
    : `Keep ${plural(attachmentCount, 'marker')}. Attachment bytes are never read or embedded.`
  includedCount.textContent = plural(prepared.events.length, 'event')
  redactionCount.textContent = `${prepared.redactions} applied`
  renderTurnList()

  downloadHtml.disabled = !hasOutput
  downloadMarkdown.disabled = !hasOutput
  copyMarkdown.disabled = !hasOutput
  downloadSnapshot.disabled = !hasOutput

  htmlTab.setAttribute('aria-selected', String(previewMode === 'html'))
  markdownTab.setAttribute('aria-selected', String(previewMode === 'markdown'))
  previewTitle.textContent = loaded ? (prepared.title || 'Untitled replay') : 'Final export preview'
  previewHint.textContent = loaded
    ? (hasOutput
      ? 'This is the exact sanitized title and transcript written to the HTML and Markdown exports.'
      : 'Select at least one turn to create an export.')
    : 'Load a transcript to inspect what will leave this browser.'
  previewEvents.textContent = plural(prepared.events.length, 'event')
  previewTurns.textContent = `${selectedTurns.length} / ${turns.length} turns selected`
  emptyPreview.hidden = hasOutput
  htmlPreview.hidden = !hasOutput || previewMode !== 'html'
  markdownPreview.hidden = !hasOutput || previewMode !== 'markdown'

  if (!hasOutput) {
    lastHtmlKey = ''
    htmlPreview.removeAttribute('srcdoc')
    markdownPreview.textContent = ''
    return
  }

  if (previewMode === 'html') {
    const htmlKey = `${prepared.title}\n${prepared.markdown}`
    if (htmlKey !== lastHtmlKey) {
      htmlPreview.srcdoc = shareHtml(prepared.title, prepared.events)
      lastHtmlKey = htmlKey
    }
  } else {
    markdownPreview.textContent = prepared.markdown
  }

  downloadHtml.onclick = () => {
    if (!hasOutput) return
    download(`${encodedFileBase(prepared.title)}.html`, 'text/html', shareHtml(prepared.title, prepared.events))
  }
  downloadMarkdown.onclick = () => {
    if (!hasOutput) return
    download(`${encodedFileBase(prepared.title)}.md`, 'text/markdown', prepared.markdown)
  }
  copyMarkdown.onclick = async () => {
    if (!hasOutput) return
    const copied = await copyText(prepared.markdown)
    copyLabel.textContent = copied ? 'Copied Markdown' : 'Copy failed'
    if (copyTimer !== undefined) window.clearTimeout(copyTimer)
    copyTimer = window.setTimeout(() => {
      copyLabel.textContent = 'Copy Markdown'
      copyTimer = undefined
    }, 1_800)
  }
  downloadSnapshot.onclick = () => {
    if (!hasOutput) return
    download(
      `${encodedFileBase(prepared.title)}.agent-replay.json`,
      'application/json',
      serializeReplaySnapshot(prepared.title, prepared.events),
    )
  }
}

dropZone.addEventListener('click', () => fileInput.click())
dropZone.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' && event.key !== ' ') return
  event.preventDefault()
  fileInput.click()
})
dropZone.addEventListener('dragenter', (event) => {
  event.preventDefault()
  dropZone.classList.add('dragging')
})
dropZone.addEventListener('dragover', (event) => {
  event.preventDefault()
  dropZone.classList.add('dragging')
})
dropZone.addEventListener('dragleave', (event) => {
  if (event.relatedTarget instanceof Node && dropZone.contains(event.relatedTarget)) return
  dropZone.classList.remove('dragging')
})
dropZone.addEventListener('drop', (event) => {
  event.preventDefault()
  dropZone.classList.remove('dragging')
  const file = event.dataTransfer?.files[0]
  if (file) void readFile(file)
})
fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0]
  if (file) void readFile(file)
})
pasteButton.addEventListener('click', () => {
  if (!pasteInput.value.trim()) {
    setMessage('Paste a JSON export into the text box first.', 'error')
    return
  }
  loadText(pasteInput.value, 'Pasted JSON')
})
sampleButton.addEventListener('click', () => {
  loadText(SAMPLE_TEXT, 'Synthetic sample')
  pasteInput.value = ''
})
titleInput.addEventListener('input', () => {
  shareTitle = titleInput.value
  render()
})
latestButton.addEventListener('click', () => {
  selectedTurns = defaultReplayTurns(events)
  render()
})
allButton.addEventListener('click', () => {
  selectedTurns = turns.map(group => group.turn)
  render()
})
clearButton.addEventListener('click', () => {
  selectedTurns = []
  render()
})
traceToggle.addEventListener('change', () => {
  includeTrace = traceToggle.checked
  render()
})
attachmentToggle.addEventListener('change', () => {
  includeAttachments = attachmentToggle.checked
  render()
})
htmlTab.addEventListener('click', () => setPreviewMode('html'))
markdownTab.addEventListener('click', () => setPreviewMode('markdown'))

render()

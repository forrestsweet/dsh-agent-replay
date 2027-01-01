import { redactText, selectReplayEvents } from './privacy.ts'
import type { ReplayExportEvent, ReplaySelectionOptions } from './privacy.ts'

/** Standalone HTML renderer shared by the plugin export and the public demo. */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' })[char] ?? char)
}

export interface ReplayShareEvent {
  kind: string
  title: string
  summary: string
  body: string
  time: number | null
  durationMs?: number
}

export interface ReplayTranscriptEvent extends ReplayExportEvent {
  time?: number | null
  durationMs?: number
}

export interface PreparedReplayExport<T extends ReplayTranscriptEvent> {
  title: string
  events: T[]
  redactions: number
  markdown: string
}

const SHARE_CSP = [
  "default-src 'none'",
  "base-uri 'none'",
  "connect-src 'none'",
  "font-src 'none'",
  "form-action 'none'",
  "frame-src 'none'",
  "img-src data:",
  "media-src 'none'",
  "object-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "worker-src 'none'",
].join('; ')

function fencedText(input: string): string {
  const text = input.replace(/\r\n?/g, '\n')
  let longestRun = 0
  for (const match of text.matchAll(/`+/g)) {
    longestRun = Math.max(longestRun, match[0].length)
  }
  const fence = '`'.repeat(Math.max(3, longestRun + 1))
  return `${fence}text\n${text}\n${fence}`
}

function transcriptEventHeading(kind: string): string {
  if (kind === 'user') return 'User'
  if (kind === 'assistant') return 'Assistant'
  if (kind === 'tool') return 'Tool'
  if (kind === 'command') return 'Command'
  if (kind === 'error') return 'Error'
  return 'Event'
}

function transcriptTime(time: number | null | undefined): string | null {
  if (time === null || time === undefined || !Number.isFinite(time)) return null
  try {
    return new Date(time).toISOString()
  } catch {
    return null
  }
}

/**
 * Render a self-contained Markdown transcript. All session-derived text stays inside
 * dynamically sized code fences so HTML, images, and links are never interpreted.
 */
export function transcriptMarkdown(title: string, events: readonly ReplayTranscriptEvent[]): string {
  const sections = [
    '# Agent Replay transcript',
    '',
    '## Shared title',
    '',
    fencedText(title),
    '',
    `- Included events: ${events.length}`,
    '- Privacy: system context, live events, hidden reasoning, and unselected turns are omitted.',
    '',
  ]

  for (const event of events) {
    const lines = [`Title: ${event.title}`, `Summary: ${event.summary}`]
    const time = transcriptTime(event.time)
    if (time) lines.push(`Time: ${time}`)
    if (event.body) lines.push('', 'Content:', event.body)
    sections.push(
      `## ${transcriptEventHeading(event.kind)}`,
      '',
      fencedText(lines.join('\n')),
      '',
    )
  }

  sections.push(
    '---',
    '',
    '> Exported with Agent Replay, built with Codex (OpenAI) assistance. Message contents are fenced as literal plain text.',
    '',
  )
  return sections.join('\n')
}

/** Produce the exact title, event list, and Markdown shown in the final export preview. */
export function prepareReplayExport<T extends ReplayTranscriptEvent>(
  title: string,
  events: readonly T[],
  options: ReplaySelectionOptions,
): PreparedReplayExport<T> {
  const safeTitle = redactText(title)
  const selected = selectReplayEvents(events, options)
  return {
    title: safeTitle.value,
    events: selected.events,
    redactions: safeTitle.count + selected.redactions,
    markdown: transcriptMarkdown(safeTitle.value, selected.events),
  }
}

function shareHtmlBase(title: string, events: readonly ReplayShareEvent[]): string {
  const safeTitle = escapeHtml(title)
  const data = JSON.stringify(events.map(event => ({
    kind: event.kind, title: event.title, summary: event.summary, body: event.body,
    time: event.time, durationMs: event.durationMs,
  }))).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${SHARE_CSP}"><meta name="referrer" content="no-referrer"><meta name="generator" content="Agent Replay; built with Codex (OpenAI) assistance"><link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%234176e6'/%3E%3Cpath d='M9 9h14v3H12v3h9v3h-9v5H9z' fill='white'/%3E%3C/svg%3E"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safeTitle}</title><style>
:root{color-scheme:light;--dsw-alias-bg-layer-1:#fff;--dsw-alias-bg-layer-2:#fff;--dsw-alias-bg-module-platform:#f5f6f7;--dsw-specific-sidebar-fill:#f9fafb;--dsw-alias-border-l1:rgba(0,0,0,.04);--dsw-alias-border-l2:rgba(0,0,0,.1);--dsw-alias-label-primary:#0f1115;--dsw-alias-label-secondary:#61666b;--dsw-alias-label-tertiary:#81858c;--dsw-alias-label-caption:#adb2b8;--dsw-alias-interactive-bg-hover:rgba(38,49,72,.06);--dsw-alias-interactive-bg-active:rgba(38,49,72,.1);--dsw-alias-brand:#4176e6;--dsw-alias-warn:#dd8629;--dsw-alias-error:#ec1313;--dsw-code:#fafafa}
@media(prefers-color-scheme:dark){:root{color-scheme:dark;--dsw-alias-bg-layer-1:#232324;--dsw-alias-bg-layer-2:#2c2c2e;--dsw-alias-bg-module-platform:#353638;--dsw-specific-sidebar-fill:#1b1b1c;--dsw-alias-border-l1:rgba(255,255,255,.06);--dsw-alias-border-l2:rgba(255,255,255,.12);--dsw-alias-label-primary:#f9fafb;--dsw-alias-label-secondary:#cfd3d6;--dsw-alias-label-tertiary:#adb2b8;--dsw-alias-label-caption:#81858c;--dsw-alias-interactive-bg-hover:rgba(255,255,255,.08);--dsw-alias-interactive-bg-active:rgba(255,255,255,.14);--dsw-alias-brand:#5686fe;--dsw-alias-warn:#dd8629;--dsw-alias-error:#f25a5a;--dsw-code:#1b1b1c}}
*{box-sizing:border-box}html,body{height:100%}body{margin:0;overflow:hidden;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1);font:12px/18px Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}.root{display:flex;flex-direction:column;height:100%}.toolbar{display:flex;align-items:center;height:32px;flex:none;padding:0 6px;gap:6px;border-bottom:1px solid var(--dsw-alias-border-l2)}.toolbar strong{padding:0 5px;font-weight:500}.toolbar button{display:inline-flex;align-items:center;height:20px;padding:0 7px;border:0;border-radius:3px;color:var(--dsw-alias-label-tertiary);background:transparent;cursor:pointer;font:inherit}.toolbar button:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover)}.toolbar .count{margin-left:auto;color:var(--dsw-alias-label-tertiary)}.overview{display:grid;grid-template-columns:46px 1fr;height:72px;flex:none;border-bottom:1px solid var(--dsw-alias-border-l2);background:var(--dsw-specific-sidebar-fill)}.lanes{display:grid;grid-template-rows:repeat(3,1fr);align-items:center;padding-left:8px;color:var(--dsw-alias-label-caption);font-size:10px}.timeline{display:grid;grid-template-rows:repeat(3,1fr);padding:5px 8px 5px 0;gap:2px}.lane{display:flex;align-items:center;gap:2px;min-width:0}.block{height:8px;min-width:3px;flex:1;border-radius:1px;background:var(--dsw-alias-label-caption);opacity:.8}.block[data-kind=user]{background:var(--dsw-alias-brand)}.block[data-kind=assistant]{height:10px;background:var(--dsw-alias-brand)}.block[data-kind=tool]{background:var(--dsw-alias-warn)}.block[data-kind=error]{background:var(--dsw-alias-error)}.split{display:flex;flex:1;min-height:0}.tablePane{width:54%;min-width:320px;overflow:auto;border-right:1px solid var(--dsw-alias-border-l2)}table{width:100%;border-spacing:0;table-layout:fixed}th{position:sticky;top:0;z-index:1;height:30px;padding:0 8px;border-bottom:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-tertiary);background:var(--dsw-specific-sidebar-fill);font-weight:500;text-align:left}th:first-child{width:104px;text-align:right}td{height:30px;padding:0 8px;border-bottom:1px solid var(--dsw-alias-border-l1);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}tr{cursor:default}tbody tr:hover{background:var(--dsw-alias-interactive-bg-hover)}tbody tr.active{background:var(--dsw-alias-interactive-bg-active)}tbody tr.active td:first-child{box-shadow:inset 3px 0 var(--dsw-alias-brand)}.kind{display:inline-flex;align-items:center;height:19px;padding:0 5px;border-radius:4px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-module-platform);font-size:10px;font-weight:650;letter-spacing:.035em}.kind[data-kind=user],.kind[data-kind=assistant]{color:var(--dsw-alias-brand)}.kind[data-kind=tool]{color:var(--dsw-alias-warn)}.kind[data-kind=error]{color:var(--dsw-alias-error)}.seq{color:var(--dsw-alias-label-caption);font-variant-numeric:tabular-nums}.details{display:flex;flex:1;flex-direction:column;min-width:0;overflow:auto}.detailsHeader{padding:14px 16px;border-bottom:1px solid var(--dsw-alias-border-l2);background:var(--dsw-specific-sidebar-fill)}.detailsHeader span{color:var(--dsw-alias-label-tertiary)}.detailsHeader h2{margin:3px 0 0;font-size:14px;line-height:20px}.detailsHeader p{margin:4px 0 0;color:var(--dsw-alias-label-secondary)}.facts{display:grid;grid-template-columns:repeat(3,1fr);border-bottom:1px solid var(--dsw-alias-border-l2)}.fact{padding:9px 12px;border-right:1px solid var(--dsw-alias-border-l2)}.fact span,.fact strong{display:block}.fact span{color:var(--dsw-alias-label-tertiary)}.fact strong{margin-top:2px;font-weight:500}.payloadHead{height:30px;padding:6px 12px;border-bottom:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-tertiary);background:var(--dsw-specific-sidebar-fill)}pre{flex:1;min-height:180px;margin:0;padding:12px;overflow:auto;color:var(--dsw-alias-label-primary);background:var(--dsw-code);white-space:pre-wrap;word-break:break-word;font:12px/19px ui-monospace,SFMono-Regular,Menlo,monospace}@media(max-width:700px){.overview{display:none}.split{overflow:auto;flex-direction:column}.tablePane{width:100%;height:48%;min-width:0;border-right:0;border-bottom:1px solid var(--dsw-alias-border-l2)}.details{min-height:52%}}
</style></head><body><main class="root"><div class="toolbar"><strong>${safeTitle}</strong><button id="play">▶ Replay</button><span class="count" id="count"></span></div><div class="overview"><div class="lanes"><span>Input</span><span>Model</span><span>Tools</span></div><div class="timeline"><div class="lane" id="inputLane"></div><div class="lane" id="modelLane"></div><div class="lane" id="toolLane"></div></div></div><div class="split"><div class="tablePane"><table><thead><tr><th>Event</th><th>Content</th><th>Time</th></tr></thead><tbody id="rows"></tbody></table></div><section class="details"><header class="detailsHeader"><span id="kind"></span><h2 id="title"></h2><p id="summary"></p></header><div class="facts"><div class="fact"><span>Sequence</span><strong id="sequence"></strong></div><div class="fact"><span>Time</span><strong id="time"></strong></div><div class="fact"><span>Duration</span><strong id="duration"></strong></div></div><div class="payloadHead">Recorded content</div><pre id="body"></pre></section></div></main><script>const events=${data};const rows=document.querySelector('#rows');const inputLane=document.querySelector('#inputLane');const modelLane=document.querySelector('#modelLane');const toolLane=document.querySelector('#toolLane');let active=0,timer=null;document.querySelector('#count').textContent=events.length+' events';const fmt=t=>t?new Date(t).toLocaleTimeString(): '—';const dur=n=>n==null?'—':n<1000?Math.round(n)+' ms':(n/1000).toFixed(1)+' s';function select(i){active=i;document.querySelectorAll('tbody tr').forEach((el,n)=>el.classList.toggle('active',n===i));const e=events[i];document.querySelector('#kind').textContent=e.kind.toUpperCase();document.querySelector('#title').textContent=e.title;document.querySelector('#summary').textContent=e.summary;document.querySelector('#sequence').textContent='#'+(i+1);document.querySelector('#time').textContent=fmt(e.time);document.querySelector('#duration').textContent=dur(e.durationMs);document.querySelector('#body').textContent=e.body||e.summary;document.querySelectorAll('.block').forEach((el,n)=>el.style.opacity=n<=i?'.9':'.22')}events.forEach((e,i)=>{const tr=document.createElement('tr');const a=document.createElement('td');const tag=document.createElement('span');tag.className='kind';tag.dataset.kind=e.kind;tag.textContent=e.kind.toUpperCase();a.appendChild(tag);const b=document.createElement('td');b.textContent=e.title+' · '+e.summary;const c=document.createElement('td');c.className='seq';c.textContent=fmt(e.time);tr.append(a,b,c);tr.onclick=()=>{clearInterval(timer);timer=null;select(i)};rows.appendChild(tr);const block=document.createElement('i');block.className='block';block.dataset.kind=e.kind;(e.kind==='user'?inputLane:e.kind==='assistant'?modelLane:toolLane).appendChild(block)});document.querySelector('#play').onclick=()=>{clearInterval(timer);select(0);timer=setInterval(()=>{if(active>=events.length-1){clearInterval(timer);timer=null;return}select(active+1)},900)};if(events.length)select(0)</script></body></html>`
}

/**
 * Render a standalone replay with a visible AI-assistance disclosure in its
 * toolbar in addition to the machine-readable generator metadata.
 */
export function shareHtml(title: string, events: readonly ReplayShareEvent[]): string {
  const html = shareHtmlBase(title, events)
  const responsiveToolbar = '.toolbar strong{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
    + '.toolbar button,.toolbar .count{white-space:nowrap}'
  const disclosure = '<span role="note" aria-label="Built with Codex (OpenAI) assistance" '
    + 'style="flex:none;padding:1px 5px;border:1px solid var(--dsw-alias-border-l2);'
    + 'border-radius:3px;color:var(--dsw-alias-label-secondary);font-size:10px;white-space:nowrap">AI-assisted</span>'
  return html
    .replace('</style>', `${responsiveToolbar}</style>`)
    .replace('<button id="play">', `${disclosure}<button id="play">`)
}

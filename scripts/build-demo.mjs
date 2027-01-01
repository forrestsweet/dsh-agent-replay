import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { sanitizeReplayEvents, shareHtmlWithNotice, studioHtml } from '../lib/index.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const output = resolve(root, 'site/index.html')
const studioOutput = resolve(root, 'site/studio.html')
const start = Date.parse('2026-12-30T12:00:00.000Z')

const demoTitle = 'SYNTHETIC DEMO \u00b7 Agent Replay'
const demoNotice = 'Synthetic data only \u00b7 fictional events \u00b7 built with Codex (OpenAI) assistance \u00b7 no API request'

const events = [
  {
    id: 'demo-1',
    seq: 1,
    time: start,
    kind: 'user',
    sourceKind: 'user',
    title: 'User message',
    summary: 'Audit a failing release check in the fictional demo repository.',
    body: 'Audit a failing release check in /Users/demo-operator/demo-repo/release.log and explain it. Use token=demo-placeholder-token-not-a-secret for this synthetic exercise.',
    meta: [{ label: 'Turn', value: '1' }],
  },
  {
    id: 'demo-2',
    seq: 2,
    time: start + 1_500,
    kind: 'assistant',
    sourceKind: 'assistant',
    title: 'Assistant \u00b7 demo-model',
    summary: 'Trace the fictional warning and prepare a safe replay.',
    body: 'INTERNAL_REASONING_MUST_NOT_BE_EXPORTED',
    publicBody: 'I will trace the fictional warning, inspect the synthetic release log, and prepare a replay that can be shared safely.',
    meta: [{ label: 'Turn', value: '1' }, { label: 'Step', value: '1' }],
    durationMs: 1_500,
  },
  {
    id: 'demo-3',
    seq: 3,
    time: start + 3_100,
    kind: 'tool',
    sourceKind: 'tool-result',
    title: 'read_file',
    summary: 'Read the synthetic release log.',
    body: 'Arguments\n{"path":"/Users/demo-operator/demo-repo/release.log"}\n\nResult\n3 checks passed; 1 warning in the synthetic log.',
    meta: [{ label: 'Turn', value: '1' }, { label: 'Step', value: '1' }],
    durationMs: 430,
  },
  {
    id: 'demo-4',
    seq: 4,
    time: start + 5_000,
    kind: 'command',
    sourceKind: 'command',
    title: '/check --profile web',
    summary: 'Three checks passed; one synthetic warning.',
    body: '3 checks passed\n1 warning: demo-fixture is missing the release-notes label.',
    meta: [{ label: 'Turn', value: '1' }, { label: 'Step', value: '2' }],
  },
  {
    id: 'demo-5',
    seq: 5,
    time: start + 7_600,
    kind: 'error',
    sourceKind: 'turn-error',
    title: 'DEMO_FIXTURE_WARNING',
    summary: 'The demo fixture is missing a release-notes label.',
    body: 'The synthetic fixture is missing a "release-notes" label. No real service or account is involved.',
    meta: [{ label: 'Turn', value: '1' }, { label: 'Step', value: '2' }],
  },
  {
    id: 'demo-system',
    seq: 6,
    time: start + 8_100,
    kind: 'system',
    sourceKind: 'context',
    title: 'System context',
    summary: 'Private context',
    body: 'SYSTEM_CONTEXT_MUST_NOT_BE_EXPORTED',
    meta: [],
  },
  {
    id: 'demo-live',
    seq: 7,
    time: start + 9_000,
    kind: 'tool',
    sourceKind: 'tool-call',
    title: 'write_file',
    summary: 'Still running',
    body: 'LIVE_EVENT_MUST_NOT_BE_EXPORTED',
    meta: [],
    live: true,
  },
  {
    id: 'demo-8',
    seq: 8,
    time: start + 10_500,
    kind: 'user',
    sourceKind: 'steering',
    title: 'Steering message',
    summary: 'Export the replay without private context or live events.',
    body: 'Export the replay without private context or live events, and show the redaction result in the public demo.',
    meta: [{ label: 'Turn', value: '1' }],
  },
  {
    id: 'demo-9',
    seq: 9,
    time: start + 12_300,
    kind: 'assistant',
    sourceKind: 'assistant',
    title: 'Assistant \u00b7 demo-model',
    summary: 'The standalone replay is ready.',
    body: 'MORE_INTERNAL_REASONING_MUST_NOT_BE_EXPORTED',
    publicBody: 'The standalone replay is ready. System context and live events are omitted; the synthetic local path and token-shaped test value are redacted. Review any real export before sharing it.',
    meta: [{ label: 'Turn', value: '1' }, { label: 'Step', value: '3' }],
    durationMs: 1_800,
  },
]

const published = sanitizeReplayEvents(events)
const forbidden = [
  '/Users/demo-operator',
  'demo-placeholder-token-not-a-secret',
  'INTERNAL_REASONING_MUST_NOT_BE_EXPORTED',
  'MORE_INTERNAL_REASONING_MUST_NOT_BE_EXPORTED',
  'SYSTEM_CONTEXT_MUST_NOT_BE_EXPORTED',
  'LIVE_EVENT_MUST_NOT_BE_EXPORTED',
]
const html = shareHtmlWithNotice(demoTitle, published.events, demoNotice, {
  href: './studio.html',
  label: 'Open Agent Replay Studio',
})
const studioBundle = await readFile(resolve(root, 'lib/studio.js'), 'utf8')
const studio = studioHtml(studioBundle)

for (const marker of forbidden) {
  if (html.includes(marker)) throw new Error(`Synthetic demo leaked private fixture marker: ${marker}`)
}
if (!html.includes('SYNTHETIC DEMO')) throw new Error('Synthetic demo disclosure is missing')
if (!html.includes('~/demo-repo/release.log')) throw new Error('Expected redacted user path is missing')
if (!html.includes('token=[REDACTED]')) throw new Error('Expected redacted token is missing')
if (!html.includes('href="./studio.html"')) throw new Error('Studio link is missing from the demo notice')
if (!studio.includes("connect-src 'none'")) throw new Error('Studio must block network connections')
if (!studio.includes('Agent Replay Studio')) throw new Error('Studio title is missing')

await mkdir(dirname(output), { recursive: true })
await writeFile(output, html)
await writeFile(studioOutput, studio)
console.log(`Built synthetic Agent Replay demo: ${published.events.length} published events, ${published.redactions} redactions`)
console.log(`Built local-only Agent Replay Studio: ${studio.length.toLocaleString()} bytes`)

import assert from 'node:assert/strict'
import test from 'node:test'

import {
  MAX_REPLAY_IMPORT_BYTES, MAX_REPLAY_IMPORT_EVENTS, MAX_REPLAY_IMPORT_TURNS,
  defaultReplayTurns, parseReplayImport, parseReplayImportText, prepareReplayExport,
  selectReplayEvents, serializeReplaySnapshot,
} from '../lib/index.js'

const meta = turn => [{ label: 'Turn', value: String(turn) }, { label: 'Step', value: '1' }]

test('Agent Replay snapshots round-trip only public, redacted allow-list fields', () => {
  const input = [
    {
      kind: 'system', title: 'Private', summary: 'SYSTEM', body: 'SYSTEM',
      meta: meta(9), time: 1,
    },
    {
      kind: 'assistant', title: '/Users/alice/Assistant', summary: 'token=abcdefghijklmnop',
      body: 'HIDDEN_REASONING', publicBody: 'Final answer in /Users/alice/report',
      meta: [{ label: 'Turn', value: '1' }, { label: 'Step', value: '2' }, { label: 'Private', value: 'DROP_ME' }],
      time: 2, durationMs: 75, attachments: 1, answerRole: 'final', unexpected: 'DROP_FIELD',
    },
    {
      kind: 'assistant', title: 'Intermediate', summary: 'working', body: 'working', publicBody: '',
      meta: [{ label: 'Turn', value: '1' }, { label: 'Step', value: '1' }],
      time: 3, answerRole: 'intermediate',
    },
    {
      kind: 'user', title: 'User', summary: 'latest', body: 'Review /Users/bob/source with token=abcdefghijklmnop',
      meta: [{ label: 'Turn', value: '2' }], time: 4,
    },
    {
      kind: 'tool', title: 'read_file', summary: 'read', body: 'TOOL_PRIVATE',
      meta: [{ label: 'Turn', value: '2' }, { label: 'Step', value: '1' }], time: 5,
    },
    {
      kind: 'assistant', title: 'Assistant', summary: 'final', body: 'HIDDEN', publicBody: 'Final answer for turn two',
      meta: [{ label: 'Turn', value: '2' }, { label: 'Step', value: '2' }], time: 6, answerRole: 'final',
    },
    {
      kind: 'tool', live: true, title: 'live', summary: 'live', body: 'LIVE_PRIVATE', meta: meta(2), time: 7,
    },
  ]

  const text = serializeReplaySnapshot('Share /Users/alice/title token=abcdefghijklmnop', input)
  assert.doesNotMatch(text, /\/Users\/(?:alice|bob)|abcdefghijklmnop|HIDDEN_REASONING|LIVE_PRIVATE|SYSTEM|DROP_FIELD|DROP_ME/)
  const payload = JSON.parse(text)
  assert.equal(payload.format, 'agent-replay/v1')
  assert.match(payload.generatedBy, /Codex \(OpenAI\) assistance/)
  assert.deepEqual(payload.events.map(event => event.kind), ['assistant', 'assistant', 'user', 'tool', 'assistant'])
  assert.deepEqual(Object.keys(payload.events[0]).sort(), [
    'answerRole', 'attachments', 'body', 'durationMs', 'kind', 'meta', 'summary', 'time', 'title',
  ])
  assert.equal(payload.events[0].meta.some(item => item.label === 'Private'), false)

  const reopened = parseReplayImportText(text)
  assert.equal(reopened.format, 'agent-replay.v1')
  assert.equal(reopened.title, 'Share ~/title token=[REDACTED]')
  assert.equal(reopened.events[0].answerRole, 'final')
  assert.equal(reopened.events[1].answerRole, 'intermediate')
  assert.equal(reopened.events[0].durationMs, 75)
  assert.equal(reopened.events[0].attachments, 1)

  const latest = prepareReplayExport(reopened.title, reopened.events, {
    turns: defaultReplayTurns(reopened.events),
  })
  assert.deepEqual(latest.events.map(event => event.kind), ['user', 'assistant'])
  assert.doesNotMatch(latest.markdown, /\/Users\/(?:alice|bob)|abcdefghijklmnop|TOOL_PRIVATE|HIDDEN/)
  assert.match(latest.markdown, /~\/source/)
  assert.match(latest.markdown, /token=\[REDACTED\]/)
})

test('serialized snapshots ignore non-public events and malformed turn metadata', () => {
  const events = [
    { kind: 'system', title: 'S', summary: 'S', body: 'S' },
    { kind: 'assistant', title: 'A', summary: 'A', body: 'A', meta: [{ label: 'Turn', value: 'not-a-number' }, { label: 'Step', value: '2' }], time: Number.NaN },
    { kind: 'assistant', title: 'B', summary: 'B', body: 'B', meta: [{ label: 'Turn', value: '1' }], time: 20, attachments: -1, durationMs: -2 },
  ]
  const payload = JSON.parse(serializeReplaySnapshot('Snapshot', events))
  assert.equal(payload.events.length, 2)
  assert.deepEqual(payload.events[0].meta, [{ label: 'Step', value: '2' }])
  assert.equal(payload.events[0].time, null)
  assert.equal('attachments' in payload.events[1], false)
  assert.equal('durationMs' in payload.events[1], false)
})

test('maps dsh-turn-export events, opt-ins, and intermediate answers', () => {
  const source = {
    id: 'synthetic-export',
    metadata: { title: 'Release /Users/alice/review' },
    turns: [
      {
        turn: 1,
        status: 'error',
        events: [
          { type: 'user/message', seq: 1, time: 10, text: 'Inspect /Users/alice/report token=abcdefghijklmnop' },
          { type: 'assistant/message', seq: 2, time: 11, step: 1, text: 'I will call a tool first.', callsTools: true },
          { type: 'assistant/thinking', seq: 3, time: 12, step: 1, text: 'PRIVATE_THINKING' },
          { type: 'tool/call', seq: 4, time: 13, step: 1, name: 'read_file', callId: 'call-1', arguments: { path: '/Users/alice/report' } },
          { type: 'tool/result', seq: 5, time: 14, step: 1, callId: 'call-1', text: 'Trace result for /Users/alice/report', isError: false },
          { type: 'assistant/message', seq: 6, time: 15, step: 2, text: 'Final answer with token=abcdefghijklmnop', callsTools: false },
          { type: 'llm/retry', seq: 7, time: 16, step: 2, retry: 1, delayMs: 1200, error: { code: 'TIMEOUT', message: 'Synthetic retry' } },
          { type: 'turn/end', seq: 8, time: 17, step: 2, reason: 'error', error: { code: 'E_SYNTHETIC', message: 'Synthetic turn failure' } },
          { type: 'unknown/private', seq: 9, time: 18, step: 2, text: 'UNSUPPORTED_PRIVATE' },
        ],
      },
      {
        turn: 2,
        status: 'completed',
        events: [
          { type: 'user/message', seq: 10, time: 20, text: 'Latest question' },
          { type: 'assistant/message', seq: 11, time: 21, step: 1, text: 'Latest final answer', callsTools: false },
        ],
      },
    ],
  }

  const imported = parseReplayImport(source)
  assert.equal(imported.format, 'dsh-turn-export.json')
  assert.equal(imported.title, 'Release /Users/alice/review')
  assert.equal(imported.warnings.length, 1)
  assert.deepEqual(imported.events.map(event => event.kind), [
    'user', 'assistant', 'tool', 'tool', 'assistant', 'error', 'error', 'user', 'assistant',
  ])
  assert.equal(imported.events[1].answerRole, 'intermediate')
  assert.equal(imported.events[4].answerRole, 'final')
  assert.match(imported.events[2].body, /\/Users\/alice\/report/)
  assert.doesNotMatch(JSON.stringify(imported.events), /PRIVATE_THINKING|UNSUPPORTED_PRIVATE/)

  const latest = selectReplayEvents(imported.events, { turns: defaultReplayTurns(imported.events) })
  assert.deepEqual(latest.events.map(event => event.kind), ['user', 'assistant'])
  assert.match(latest.events[0].body, /Latest question/)
  assert.match(latest.events[1].body, /Latest final answer/)

  const traced = prepareReplayExport(imported.title, imported.events, { turns: [1], includeTrace: true })
  assert.deepEqual(traced.events.map(event => event.kind), [
    'user', 'tool', 'tool', 'assistant', 'error', 'error',
  ])
  assert.doesNotMatch(traced.markdown, /\/Users\/alice|abcdefghijklmnop|PRIVATE_THINKING/)
  assert.match(traced.markdown, /token=\[REDACTED\]/)
  assert.match(traced.markdown, /Synthetic turn failure/)
})

test('rejects unsupported input, malformed records, and declared hard limits', () => {
  assert.throws(() => parseReplayImport([]), /JSON object/)
  assert.throws(() => parseReplayImport({ hello: 'world' }), /Unsupported JSON/)
  assert.throws(() => parseReplayImport({ format: 'agent-replay/v1', events: 'no' }), /events array/)
  assert.throws(() => parseReplayImport({ format: 'agent-replay/v1', events: [{ kind: 'user' }] }), /needs kind, title/)
  assert.throws(() => parseReplayImport({ turns: [{ turn: -1, events: [] }] }), /non-negative integer/)
  assert.throws(() => parseReplayImport({ turns: [{ turn: 1, events: [{ nope: true }] }] }), /type must be a string/)
  assert.throws(() => parseReplayImportText('{'), /Could not parse JSON/)

  const oneEvent = [{ kind: 'user', title: 'u', summary: 'u', body: 'u' }]
  assert.throws(
    () => parseReplayImport({ format: 'agent-replay/v1', events: Array.from({ length: MAX_REPLAY_IMPORT_EVENTS + 1 }, () => oneEvent[0]) }),
    /limited to 5000 events/,
  )
  assert.throws(
    () => parseReplayImport({ turns: Array.from({ length: MAX_REPLAY_IMPORT_TURNS + 1 }, (_, index) => ({ turn: index, events: [] })) }),
    /limited to 500 turns/,
  )
  assert.throws(() => parseReplayImportText('x'.repeat(MAX_REPLAY_IMPORT_BYTES + 1)), /limited to 8 MiB/)
})

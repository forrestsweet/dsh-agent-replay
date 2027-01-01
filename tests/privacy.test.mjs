import assert from 'node:assert/strict'
import test from 'node:test'

import {
  defaultReplayTurns, getReplayTurn, inferReplayTurns, listReplayTurns, redactText, replayTurnKey,
  sanitizeReplayEvents, selectReplayEvents, suggestReplayTitle,
} from '../lib/index.js'

test('redacts macOS, Linux, WSL, and Windows user paths, including JSON-escaped slashes', () => {
  const result = redactText([
    '/Users/alice/project',
    '/home/bob/project',
    '/mnt/c/Users/carol/project',
    'C:\\Users\\dave\\project',
    'C:\\\\Users\\\\erin\\\\project',
  ].join(' '))
  assert.equal(result.value, '~/project ~/project ~/project ~\\project ~\\\\project')
  assert.equal(result.count, 5)
})

test('redacts common credentials', () => {
  const result = redactText('token=abcdefghijklmnop Bearer abcdefghijklmnop ghp_abcdefghijklmnop')
  assert.equal(result.value, 'token=[REDACTED] Bearer [REDACTED] [REDACTED_SECRET]')
  assert.equal(result.count, 3)
})

test('redacts prefixed assignments, quoted values, URL credentials, and provider tokens', () => {
  const input = [
    'GITHUB_TOKEN=ghp_abcdefghijklmnop',
    'OPENAI_API_KEY="sk-proj-FAKE1234567890"',
    'DB_PASSWORD=hunter2',
    '{"password":"correct horse battery staple"}',
    'https://user:pass@example.com/a?access_token=abc12345&repo=foo',
    'postgres://admin:s3cret@db.example.com/app',
    'Authorization: Basic dXNlcjpwYXNz',
    'AKIAABCDEFGHIJKLMNOP AIzaSyABCDEFGHIJKLMNOPQRSTUVWXYZ123',
    'xai-abcdefghijklmnop npm_abcdefghijklmnop glpat-1234567890abcdef',
    'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijklmnop',
    '-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQ\n-----END PRIVATE KEY-----',
  ].join('\n')

  const result = redactText(input)
  assert.doesNotMatch(result.value, /hunter2|correct horse|s3cret|ghp_|sk-proj-|AIza|AKIA|eyJ|MIIEvQ|xai-|npm_|glpat-|dXNlcjpwYXNz/)
  assert.match(result.value, /GITHUB_TOKEN=\[REDACTED\]/)
  assert.match(result.value, /OPENAI_API_KEY="\[REDACTED\]"/)
  assert.match(result.value, /\{"password":"\[REDACTED\]"\}/)
  assert.match(result.value, /example\.com\/a\?access_token=\[REDACTED\]&repo=foo/)
  assert.match(result.value, /db\.example\.com\/app/)
  assert.match(result.value, /Authorization: Basic \[REDACTED\]/)
  assert.match(result.value, /\[REDACTED_PRIVATE_KEY\]/)
  assert.match(result.value, /postgres:\/\/\[REDACTED\]@db\.example\.com\/app/)
  assert.equal(result.count, 15)

  const secondPass = redactText(result.value)
  assert.equal(secondPass.value, result.value)
  assert.equal(secondPass.count, 0)
})

test('excludes system and live events and publishes assistant final text', () => {
  const input = [
    { kind: 'system', title: 'Context', summary: 'private', body: 'private' },
    { kind: 'tool', live: true, title: 'bash', summary: 'running', body: 'running' },
    { kind: 'assistant', title: 'Assistant', summary: 'done', body: 'reasoning', publicBody: 'final answer' },
  ]
  const result = sanitizeReplayEvents(input)
  assert.equal(result.events.length, 1)
  assert.equal(result.events[0].body, 'final answer')
  assert.equal(result.events[0].publicBody, 'final answer')
})

const meta = turn => [{ label: 'Turn', value: String(turn) }, { label: 'Step', value: '1' }]

test('groups public-eligible turns in order and defaults to the latest numeric turn', () => {
  const input = [
    { kind: 'system', title: 'Context', summary: 'hidden', body: 'hidden', meta: meta(99) },
    { kind: 'user', title: 'User', summary: 'two', body: 'two', meta: meta(2) },
    { kind: 'assistant', title: 'Assistant', summary: 'two done', body: 'reasoning', publicBody: 'two done', meta: meta(2) },
    { kind: 'tool', title: 'read', summary: 'one', body: 'one', meta: meta(1) },
    { kind: 'user', title: 'User', summary: 'unscoped', body: 'unscoped' },
    { kind: 'tool', live: true, title: 'live', summary: 'live', body: 'live', meta: meta(100) },
  ]
  assert.deepEqual(listReplayTurns(input).map(group => group.turn), [1, 2, null])
  assert.deepEqual(defaultReplayTurns(input), [2])
  assert.equal(replayTurnKey(null), 'ungrouped')
  assert.equal(replayTurnKey(7), 'turn-7')
})

test('infers missing DSH turns so the latest selection includes its prompt and answer', () => {
  const input = [
    { kind: 'user', title: 'User', summary: 'TURN_ONE_PROMPT', body: 'TURN_ONE_PROMPT' },
    { kind: 'assistant', title: 'Assistant', summary: 'calling tool', body: 'calling tool', publicBody: '', meta: meta(1) },
    { kind: 'tool', title: 'bash', summary: 'result', body: 'TURN_ONE_TOOL_RESULT' },
    { kind: 'assistant', title: 'Assistant', summary: 'TURN_ONE_ANSWER', body: 'HIDDEN_REASONING', publicBody: 'TURN_ONE_ANSWER', meta: meta(1) },
    { kind: 'user', title: 'User', summary: 'TURN_TWO_PROMPT', body: 'TURN_TWO_PROMPT' },
    { kind: 'assistant', title: 'Assistant', summary: 'TURN_TWO_ANSWER', body: 'TURN_TWO_HIDDEN', publicBody: 'TURN_TWO_ANSWER', meta: meta(2) },
    { kind: 'system', title: 'Context', summary: 'SYSTEM', body: 'SYSTEM' },
    { kind: 'tool', live: true, title: 'stream', summary: 'LIVE', body: 'LIVE' },
  ]

  const inferred = inferReplayTurns(input)
  assert.deepEqual(inferred.map(event => getReplayTurn(event)), [1, 1, 1, 1, 2, 2, null, null])
  assert.deepEqual(listReplayTurns(inferred).map(group => [group.turn, group.events.length]), [[1, 4], [2, 2]])
  assert.deepEqual(defaultReplayTurns(inferred), [2])

  const latest = selectReplayEvents(inferred, { turns: defaultReplayTurns(inferred) })
  assert.deepEqual(latest.events.map(event => event.kind), ['user', 'assistant'])
  assert.match(latest.events[0].body, /TURN_TWO_PROMPT/)
  assert.match(latest.events[1].body, /TURN_TWO_ANSWER/)
  assert.doesNotMatch(JSON.stringify(latest.events), /TURN_ONE|HIDDEN|SYSTEM|LIVE|TOOL_RESULT/)

  const traced = selectReplayEvents(inferred, { turns: [1], includeTrace: true })
  assert.deepEqual(traced.events.map(event => event.kind), ['user', 'tool', 'assistant'])
  assert.match(traced.events[1].body, /TURN_ONE_TOOL_RESULT/)
})

test('selects only user messages and the final public assistant answer by default', () => {
  const input = [
    { kind: 'user', title: 'User', summary: 'old task', body: 'old task', meta: meta(1) },
    { kind: 'assistant', title: 'Assistant', summary: 'old answer', body: 'old reasoning', publicBody: 'old answer', meta: meta(1) },
    { kind: 'user', title: '/Users/alice/title', summary: 'token=abcdefghijklmnop', body: 'Inspect /Users/alice/report and https://example.com/?token=abcdefghijklmnop', meta: meta(2) },
    { kind: 'assistant', title: 'Assistant', summary: 'working', body: 'working reasoning', publicBody: 'working note', meta: meta(2) },
    { kind: 'tool', title: 'read_file', summary: 'read secret', body: 'Arguments\n{"path":"/Users/alice/report"}\n\nResult\nsecret', meta: meta(2) },
    { kind: 'assistant', title: 'Assistant', summary: 'done', body: 'HIDDEN_REASONING', publicBody: 'Final answer in /Users/alice/report', meta: meta(2) },
    { kind: 'system', title: 'Context', summary: 'SYSTEM', body: 'SYSTEM', meta: meta(2) },
    { kind: 'assistant', live: true, title: 'Streaming', summary: 'LIVE', body: 'LIVE', meta: meta(2) },
  ]

  const result = selectReplayEvents(input, { turns: [2] })
  assert.deepEqual(result.events.map(event => event.kind), ['user', 'assistant'])
  assert.equal(result.events[0].title, '~/title')
  assert.equal(result.events[0].summary, 'token=[REDACTED]')
  assert.match(result.events[0].body, /~\/report/)
  assert.match(result.events[0].body, /token=\[REDACTED\]/)
  assert.equal(result.events[1].body, 'Final answer in ~/report')
  assert.equal(result.events[1].publicBody, 'Final answer in ~/report')
  assert.doesNotMatch(JSON.stringify(result.events), /HIDDEN_REASONING|SYSTEM|LIVE|working note|read secret/)
  assert.ok(result.redactions >= 4)

  const traced = selectReplayEvents(input, { turns: [2], includeTrace: true })
  assert.deepEqual(traced.events.map(event => event.kind), ['user', 'tool', 'assistant'])
  assert.match(traced.events[1].body, /~\/report/)
})

test('never promotes an explicitly intermediate assistant response over the final answer', () => {
  const input = [
    { kind: 'user', title: 'User', summary: 'deploy', body: 'deploy', meta: meta(3) },
    {
      kind: 'assistant', title: 'Assistant', summary: 'calling tool', body: '',
      publicBody: 'I will inspect first.', meta: meta(3), answerRole: 'intermediate',
    },
    { kind: 'tool', title: 'read_file', summary: 'trace', body: 'TRACE', meta: meta(3) },
    {
      kind: 'assistant', title: 'Assistant', summary: 'not final', body: '',
      publicBody: 'Second note.', meta: meta(3), answerRole: 'intermediate',
    },
  ]

  const result = selectReplayEvents(input, { turns: [3] })
  assert.deepEqual(result.events.map(event => event.kind), ['user'])
  const traced = selectReplayEvents(input, { turns: [3], includeTrace: true })
  assert.deepEqual(traced.events.map(event => event.kind), ['user', 'tool'])
  assert.doesNotMatch(JSON.stringify(traced.events), /I will inspect first|Second note/)
})

test('supports multiple selected turns while preserving input order', () => {
  const input = [
    { kind: 'user', title: 'User', summary: 'one', body: 'one', meta: meta(1) },
    { kind: 'user', title: 'User', summary: 'two', body: 'two', meta: meta(2) },
    { kind: 'assistant', title: 'Assistant', summary: 'three', body: 'reasoning', publicBody: 'three', meta: meta(3) },
  ]
  const result = selectReplayEvents(input, { turns: [3, 1] })
  assert.deepEqual(result.events.map(event => event.meta[0].value), ['1', '3'])
})

test('suggests a title only from the selected turns and redacts it', () => {
  const input = [
    { kind: 'user', title: 'User', summary: 'EARLY_UNSELECTED_SECRET', body: 'EARLY_UNSELECTED_SECRET', meta: meta(1) },
    { kind: 'user', title: 'User', summary: 'Latest prompt in /Users/alice/report', body: 'Latest prompt in /Users/alice/report', meta: meta(2) },
    { kind: 'assistant', title: 'Assistant', summary: 'done', body: 'HIDDEN_REASONING', publicBody: 'Final answer', meta: meta(2) },
  ]

  const latestTitle = suggestReplayTitle(input, { turns: [2] }, 'Fallback')
  assert.equal(latestTitle, 'Latest prompt in ~/report')
  assert.doesNotMatch(latestTitle, /EARLY_UNSELECTED_SECRET|\/Users\/alice|HIDDEN_REASONING/)

  const allTitle = suggestReplayTitle(input, { turns: [1, 2] }, 'Fallback')
  assert.equal(allTitle, 'EARLY_UNSELECTED_SECRET')
  assert.equal(suggestReplayTitle(input, { turns: [] }, 'Fallback'), 'Fallback')
})

test('requires explicit opt-in for attachment placeholders and never invents file content', () => {
  const input = [
    {
      kind: 'user', title: 'User', summary: 'Inspect [Image attachment]',
      body: 'Inspect this\n\n[Image attachment]', attachments: 1, meta: meta(4),
    },
    {
      kind: 'user', title: 'User', summary: '[Image attachment]',
      body: '[Image attachment]', attachments: 1, meta: meta(4),
    },
  ]
  const withoutAttachments = selectReplayEvents(input, { turns: [4] })
  assert.equal(withoutAttachments.events.length, 1)
  assert.doesNotMatch(JSON.stringify(withoutAttachments.events), /Image attachment/)
  assert.match(withoutAttachments.events[0].body, /Inspect this/)

  const withAttachments = selectReplayEvents(input, { turns: [4], includeAttachments: true })
  assert.equal(withAttachments.events.length, 2)
  assert.equal((JSON.stringify(withAttachments.events).match(/\[Image attachment\]/g) ?? []).length, 4)
  assert.doesNotMatch(JSON.stringify(withAttachments.events), /base64|data:image/)
})

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

test('public demo is labeled synthetic and contains only sanitized events', async () => {
  const html = await readFile(new URL('../site/index.html', import.meta.url), 'utf8')
  assert.match(html, /<title>SYNTHETIC DEMO \u00b7 Agent Replay<\/title>/)
  assert.match(html, /Synthetic data only \u00b7 fictional events \u00b7 built with Codex \(OpenAI\) assistance/)
  assert.match(html, /~\u002fdemo-repo\u002frelease\.log/)
  assert.match(html, /token=\[REDACTED\]/)
  assert.match(html, /href="\.\/studio\.html"/)
  assert.match(html, /Open Agent Replay Studio/)
  assert.doesNotMatch(html, /\/Users\/demo-operator/)
  assert.doesNotMatch(html, /demo-placeholder-token-not-a-secret/)
  assert.doesNotMatch(html, /INTERNAL_REASONING_MUST_NOT_BE_EXPORTED/)
  assert.doesNotMatch(html, /SYSTEM_CONTEXT_MUST_NOT_BE_EXPORTED/)
  assert.doesNotMatch(html, /LIVE_EVENT_MUST_NOT_BE_EXPORTED/)
  assert.equal((html.match(/const events=/g) ?? []).length, 1)
})

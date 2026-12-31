import assert from 'node:assert/strict'
import test from 'node:test'

import { escapeHtml, shareHtml, shareHtmlWithNotice } from '../lib/index.js'

const events = [{
  kind: 'assistant',
  title: 'Result',
  summary: 'A summary',
  body: 'Body with </script><script>alert(1)</script>',
  time: 1_800_000_000_000,
  durationMs: 1200,
}]

test('escapes HTML labels and keeps event payloads inside the data script', () => {
  assert.equal(escapeHtml(`<a href="x">'&`), '&lt;a href=&quot;x&quot;&gt;&#039;&amp;')
  const html = shareHtml(`Demo <& "quoted"`, events)
  assert.match(html, /<title>Demo &lt;&amp; &quot;quoted&quot;<\/title>/)
  assert.match(html, /<link rel="icon" href="data:image\/svg\+xml,/)
  assert.doesNotMatch(html, /<\/script><script>alert/)
  assert.match(html, /<\\\/script>/)
})

test('adds a visible escaped synthetic-data notice when requested', () => {
  const html = shareHtmlWithNotice('SYNTHETIC DEMO', events, 'Fictional data <only>')
  assert.match(html, /role="note"/)
  assert.match(html, /Fictional data &lt;only&gt;/)
  assert.ok(html.indexOf('role="note"') < html.indexOf('class="overview"'))
})

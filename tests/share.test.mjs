import assert from 'node:assert/strict'
import test from 'node:test'

import {
  escapeHtml, prepareReplayExport, shareHtml, shareHtmlWithNotice, transcriptMarkdown,
} from '../lib/index.js'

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
  assert.match(html, /http-equiv="Content-Security-Policy"/)
  assert.match(html, /default-src 'none'/)
  assert.match(html, /connect-src 'none'/)
  assert.match(html, /img-src data:/)
  assert.match(html, /form-action 'none'/)
  assert.match(html, /name="referrer" content="no-referrer"/)
  assert.match(html, /name="generator" content="Agent Replay; built with Codex \(OpenAI\) assistance"/)
  assert.match(html, /role="note" aria-label="Built with Codex \(OpenAI\) assistance"/)
  assert.match(html, />AI-assisted<\/span>/)
  assert.match(html, /\.toolbar strong\{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap\}/)
  assert.doesNotMatch(html, /<script[^>]+src=/i)
  assert.doesNotMatch(html, /<link[^>]+rel="stylesheet"/i)
  assert.doesNotMatch(html, /<form\b/i)
  assert.doesNotMatch(html, /<\/script><script>alert/)
  assert.match(html, /\\u003c\/script>/)
})

test('adds a visible escaped synthetic-data notice when requested', () => {
  const html = shareHtmlWithNotice('SYNTHETIC DEMO', events, 'Fictional data <only>', {
    href: './studio.html?x=<bad>',
    label: 'Open <Studio>',
  })
  assert.match(html, /role="note"/)
  assert.match(html, /Fictional data &lt;only&gt;/)
  assert.match(html, /href="\.\/studio\.html\?x=&lt;bad&gt;"/)
  assert.match(html, /Open &lt;Studio&gt;/)
  assert.ok(html.indexOf('role="note"') < html.indexOf('class="overview"'))
})

function assertUntrustedTextIsFenced(markdown, needles) {
  let fence = null
  const outside = []
  for (const line of markdown.split('\n')) {
    if (fence === null) {
      const opening = line.match(/^(`{3,})text$/)
      if (opening) fence = opening[1]
      else outside.push(line)
      continue
    }
    if (line === fence) fence = null
  }
  assert.equal(fence, null)
  for (const needle of needles) {
    assert.ok(markdown.includes(needle), `missing expected transcript text: ${needle}`)
    assert.ok(!outside.join('\n').includes(needle), `untrusted text escaped its fence: ${needle}`)
  }
}

test('renders dynamic Markdown fences that keep HTML, images, and links literal', () => {
  const hostileBody = [
    '<img src="https://example.com/tracker.png">',
    '![remote](https://example.com/pixel.png)',
    '<script>fetch("https://example.com")</script>',
    '````js',
    'console.log("still fenced")',
  ].join('\n')
  const markdown = transcriptMarkdown('/Users/alice/Title `<tag>`', [{
    kind: 'assistant',
    title: '/Users/alice/Result',
    summary: 'token=abcdefghijklmnop',
    body: hostileBody,
    time: 1_800_000_000_000,
  }])

  assert.match(markdown, /^# Agent Replay transcript/)
  assert.match(markdown, /`````text/)
  assert.match(markdown, /Exported with Agent Replay, built with Codex \(OpenAI\) assistance/)
  assertUntrustedTextIsFenced(markdown, [
    '/Users/alice/Title', '<img src=', '![remote](', '<script>fetch',
    '```js', 'still fenced', '/Users/alice/Result', 'token=abcdefghijklmnop',
  ])
})

test('prepareReplayExport returns the same sanitized Markdown shown for review', () => {
  const input = [
    { kind: 'system', title: 'Context', summary: 'SYSTEM', body: 'SYSTEM', meta: [{ label: 'Turn', value: '1' }] },
    { kind: 'user', title: 'User', summary: 'path', body: 'Read /Users/alice/file with token=abcdefghijklmnop', meta: [{ label: 'Turn', value: '1' }] },
    { kind: 'tool', title: 'read', summary: 'tool body', body: 'TOOL_OUTPUT', meta: [{ label: 'Turn', value: '1' }] },
    { kind: 'assistant', title: 'Assistant', summary: 'done', body: 'HIDDEN', publicBody: 'Final text', meta: [{ label: 'Turn', value: '1' }] },
  ]
  const prepared = prepareReplayExport('/Users/alice/Share title', input, { turns: [1] })
  assert.equal(prepared.title, '~/Share title')
  assert.deepEqual(prepared.events.map(event => event.kind), ['user', 'assistant'])
  assert.equal(prepared.markdown, transcriptMarkdown(prepared.title, prepared.events))
  assert.doesNotMatch(prepared.markdown, /SYSTEM|TOOL_OUTPUT|HIDDEN|\/Users\/alice|abcdefghijklmnop/)
  assert.match(prepared.markdown, /~\/file/)
  assert.match(prepared.markdown, /token=\[REDACTED\]/)
  assert.ok(prepared.redactions >= 3)
})

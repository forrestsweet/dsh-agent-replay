import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

test('public Studio is a local-only, offline interactive transcript tool', async () => {
  const html = await readFile(new URL('../site/studio.html', import.meta.url), 'utf8')

  assert.match(html, /<title>Agent Replay Studio/)
  assert.match(html, /default-src 'none'/)
  assert.match(html, /connect-src 'none'/)
  assert.match(html, /form-action 'none'/)
  assert.match(html, /object-src 'none'/)
  assert.match(html, /worker-src 'none'/)
  assert.match(html, /frame-src 'self'/)
  assert.match(html, /name="referrer" content="no-referrer"/)
  assert.match(html, /built with Codex \(OpenAI\) assistance/)
  assert.match(html, /No uploads\. No network APIs\./)
  assert.match(html, /Redaction is a safety net, not a guarantee/)
  assert.match(html, /sandbox="allow-scripts"/)
  assert.match(html, /href="\.\/"/)
  assert.match(html, /href="https:\/\/github\.com\/forrestsweet\/dsh-agent-replay"/)
  assert.match(html, /Synthetic Studio sample/)
  assert.match(html, /dsh-turn-export/)

  assert.doesNotMatch(html, /<script[^>]+src=/i)
  assert.doesNotMatch(html, /<link[^>]+rel="stylesheet"/i)
  assert.doesNotMatch(html, /<img[^>]+src=["']https?:/i)
  assert.doesNotMatch(html, /<iframe[^>]+src=["']https?:/i)
  assert.doesNotMatch(html, /<form\b/i)
  assert.doesNotMatch(html, /\bfetch\s*\(/)
  assert.doesNotMatch(html, /\bXMLHttpRequest\b/)
  assert.doesNotMatch(html, /\bnew\s+WebSocket\b/)
  assert.doesNotMatch(html, /\.sendBeacon\s*\(/)
  assert.equal((html.match(/<\/script>/gi) ?? []).length, 1)
})

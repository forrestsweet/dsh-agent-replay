/** DeepSeek Harness host half for the Agent Replay browser plugin. */
export const name = 'dsh-agent-replay'

export {
  defaultReplayTurns, getReplayTurn, inferReplayTurns, listReplayTurns, redactText,
  replayTurnKey, sanitizeReplayEvents, selectReplayEvents, suggestReplayTitle,
} from './privacy.ts'
import { escapeHtml, prepareReplayExport, shareHtml, transcriptMarkdown } from './share.ts'
import type { ReplayShareEvent } from './share.ts'

export { escapeHtml, prepareReplayExport, shareHtml, transcriptMarkdown }

/** Add a visible, escaped notice to a standalone replay, such as a synthetic-demo disclosure. */
export function shareHtmlWithNotice(
  title: string,
  events: readonly ReplayShareEvent[],
  notice: string,
): string {
  const html = shareHtml(title, events)
  const marker = '<div class="overview">'
  const banner = '<div role="note" style="flex:none;padding:7px 12px;border-bottom:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-secondary);white-space:normal;overflow-wrap:anywhere">'
    + `${escapeHtml(notice)}</div>`
  return html.replace(marker, `${banner}${marker}`)
}

/** The first release is browser-only; the host entry participates in bundle discovery. */
export function apply(): void {}

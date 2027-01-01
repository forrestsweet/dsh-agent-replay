//#region src/privacy.ts
const TRACE_KINDS = new Set([
	"tool",
	"command",
	"error"
]);
const EXPORTABLE_KINDS = new Set([
	"user",
	"assistant",
	"tool",
	"command",
	"error"
]);
/** Redact common local-user paths and credential shapes before sharing a replay. */
function redactText(input) {
	let value = input;
	let count = 0;
	const replace = (pattern, replacement) => {
		value = value.replace(pattern, () => {
			count += 1;
			return replacement;
		});
	};
	replace(/\/Users\/[^/\s]+/g, "~");
	replace(/\b[A-Za-z]:\\Users\\[^\\\s]+/gi, "~");
	replace(/\b(?:sk|ghp|github_pat|xox[baprs])[-_][A-Za-z0-9_-]{12,}\b/g, "[REDACTED_SECRET]");
	replace(/\bBearer\s+[A-Za-z0-9._~+\/-]{12,}=*/gi, "Bearer [REDACTED]");
	value = value.replace(/\b(api[_-]?key|token|secret|password)\s*[:=]\s*["']?[^\s,"']{8,}/gi, (_match, key) => {
		count += 1;
		return `${key}=[REDACTED]`;
	});
	return {
		value,
		count
	};
}
/** Read the numeric Harness turn carried by a replay event, when present. */
function getReplayTurn(event) {
	const value = event.meta?.find((item) => item.label === "Turn")?.value.trim();
	if (!value || !/^\d+$/.test(value)) return null;
	const turn = Number(value);
	return Number.isSafeInteger(turn) ? turn : null;
}
/** Stable UI key for a numeric turn or the ungrouped fallback. */
function replayTurnKey(turn) {
	return turn === null ? "ungrouped" : `turn-${turn}`;
}
/**
* Fill missing numeric turn metadata for public replay events using nearby explicit
* turns. DSH records turns on assistant nodes, while user, steering, and tool-result
* nodes omit them: user-side events prefer the following turn, and trace-side events
* prefer the preceding turn.
*/
function inferReplayTurns(events) {
	const explicit = events.map((event) => !event.live && EXPORTABLE_KINDS.has(event.kind) ? getReplayTurn(event) : null);
	return events.map((event, index) => {
		if (event.live || !EXPORTABLE_KINDS.has(event.kind) || explicit[index] !== null) return event;
		let previous = null;
		for (let cursor = index - 1; cursor >= 0; cursor -= 1) if (explicit[cursor] !== null) {
			previous = explicit[cursor];
			break;
		}
		let next = null;
		for (let cursor = index + 1; cursor < explicit.length; cursor += 1) if (explicit[cursor] !== null) {
			next = explicit[cursor];
			break;
		}
		const turn = event.kind === "user" ? next ?? previous : previous ?? next;
		if (turn === null) return event;
		const metadata = event.meta?.filter((item) => item.label !== "Turn") ?? [];
		return {
			...event,
			meta: [{
				label: "Turn",
				value: String(turn)
			}, ...metadata]
		};
	});
}
/** List public-eligible turns without exposing system or live events in the choice list. */
function listReplayTurns(events) {
	const groups = /* @__PURE__ */ new Map();
	for (const event of events) {
		if (event.kind === "system" || event.live) continue;
		const turn = getReplayTurn(event);
		const group = groups.get(turn);
		if (group) group.push(event);
		else groups.set(turn, [event]);
	}
	return [...groups.entries()].map(([turn, groupedEvents]) => ({
		turn,
		events: groupedEvents
	})).sort((left, right) => {
		if (left.turn === null) return right.turn === null ? 0 : 1;
		if (right.turn === null) return -1;
		return left.turn - right.turn;
	});
}
/** Privacy-first default: latest numeric turn, or the ungrouped turn when no number exists. */
function defaultReplayTurns(events) {
	const turns = listReplayTurns(events);
	if (turns.length === 0) return [];
	const numeric = turns.filter((group) => group.turn !== null);
	if (numeric.length > 0) return [numeric.at(-1)?.turn ?? null];
	return [null];
}
function stripAttachmentPlaceholders(input) {
	return input.replace(/\[Image attachment\]/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
function sanitizeEvent(event, transform) {
	const title = redactText(transform(event.title));
	const summary = redactText(transform(event.summary));
	const publicBody = redactText(transform(event.publicBody ?? event.body));
	const sanitized = {
		...event,
		title: title.value,
		summary: summary.value,
		body: publicBody.value
	};
	if (event.publicBody !== void 0) sanitized.publicBody = publicBody.value;
	return {
		event: sanitized,
		redactions: title.count + summary.count + publicBody.count
	};
}
/** Select share-safe events and apply redaction without mutating the session data. */
function sanitizeReplayEvents(events) {
	let redactions = 0;
	return {
		events: events.filter((event) => event.kind !== "system" && !event.live).map((event) => {
			const sanitized = sanitizeEvent(event, (value) => value);
			redactions += sanitized.redactions;
			return sanitized.event;
		}),
		redactions
	};
}
/**
* Select explicit turns, defaulting each to its user messages and final public answer.
* Tool/command/error events and attachment placeholders require explicit opt-in.
*/
function selectReplayEvents(events, options) {
	const selectedTurns = new Set(options.turns);
	const transform = options.includeAttachments ? (value) => value : stripAttachmentPlaceholders;
	const candidates = events.filter((event) => event.kind !== "system" && !event.live && selectedTurns.has(getReplayTurn(event)));
	const finalAssistant = /* @__PURE__ */ new Map();
	for (const event of candidates) {
		const publicText = transform(event.publicBody ?? event.body).trim();
		if (event.kind === "assistant" && publicText) finalAssistant.set(getReplayTurn(event), event);
	}
	let redactions = 0;
	return {
		events: candidates.filter((event) => {
			if (event.kind === "user") return transform(event.publicBody ?? event.body).trim().length > 0;
			if (event.kind === "assistant") return finalAssistant.get(getReplayTurn(event)) === event;
			return options.includeTrace === true && TRACE_KINDS.has(event.kind);
		}).map((event) => {
			const sanitized = sanitizeEvent(event, transform);
			redactions += sanitized.redactions;
			return sanitized.event;
		}),
		redactions
	};
}
/**
* Suggest a title only from the user messages in the selected public turns.
* This prevents an unselected earlier turn from leaking through the default title.
*/
function suggestReplayTitle(events, options, fallback) {
	return selectReplayEvents(events, options).events.find((event) => event.kind === "user")?.summary.trim() || fallback;
}

//#endregion
//#region src/share.ts
/** Standalone HTML renderer shared by the plugin export and the public demo. */
function escapeHtml(value) {
	return value.replace(/[&<>"']/g, (char) => ({
		"&": "&amp;",
		"<": "&lt;",
		">": "&gt;",
		"\"": "&quot;",
		"'": "&#039;"
	})[char] ?? char);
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
	"worker-src 'none'"
].join("; ");
function fencedText(input) {
	const text = input.replace(/\r\n?/g, "\n");
	let longestRun = 0;
	for (const match of text.matchAll(/`+/g)) longestRun = Math.max(longestRun, match[0].length);
	const fence = "`".repeat(Math.max(3, longestRun + 1));
	return `${fence}text\n${text}\n${fence}`;
}
function transcriptEventHeading(kind) {
	if (kind === "user") return "User";
	if (kind === "assistant") return "Assistant";
	if (kind === "tool") return "Tool";
	if (kind === "command") return "Command";
	if (kind === "error") return "Error";
	return "Event";
}
function transcriptTime(time) {
	if (time === null || time === void 0 || !Number.isFinite(time)) return null;
	try {
		return new Date(time).toISOString();
	} catch {
		return null;
	}
}
/**
* Render a self-contained Markdown transcript. All session-derived text stays inside
* dynamically sized code fences so HTML, images, and links are never interpreted.
*/
function transcriptMarkdown(title, events) {
	const sections = [
		"# Agent Replay transcript",
		"",
		"## Shared title",
		"",
		fencedText(title),
		"",
		`- Included events: ${events.length}`,
		"- Privacy: system context, live events, hidden reasoning, and unselected turns are omitted.",
		""
	];
	for (const event of events) {
		const lines = [`Title: ${event.title}`, `Summary: ${event.summary}`];
		const time = transcriptTime(event.time);
		if (time) lines.push(`Time: ${time}`);
		if (event.body) lines.push("", "Content:", event.body);
		sections.push(`## ${transcriptEventHeading(event.kind)}`, "", fencedText(lines.join("\n")), "");
	}
	sections.push("---", "", "> Exported with Agent Replay, built with Codex (OpenAI) assistance. Message contents are fenced as literal plain text.", "");
	return sections.join("\n");
}
/** Produce the exact title, event list, and Markdown shown in the final export preview. */
function prepareReplayExport(title, events, options) {
	const safeTitle = redactText(title);
	const selected = selectReplayEvents(events, options);
	return {
		title: safeTitle.value,
		events: selected.events,
		redactions: safeTitle.count + selected.redactions,
		markdown: transcriptMarkdown(safeTitle.value, selected.events)
	};
}
function shareHtml(title, events) {
	const safeTitle = escapeHtml(title);
	return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${SHARE_CSP}"><meta name="referrer" content="no-referrer"><meta name="generator" content="Agent Replay; built with Codex (OpenAI) assistance"><link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%234176e6'/%3E%3Cpath d='M9 9h14v3H12v3h9v3h-9v5H9z' fill='white'/%3E%3C/svg%3E"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safeTitle}</title><style>
:root{color-scheme:light;--dsw-alias-bg-layer-1:#fff;--dsw-alias-bg-layer-2:#fff;--dsw-alias-bg-module-platform:#f5f6f7;--dsw-specific-sidebar-fill:#f9fafb;--dsw-alias-border-l1:rgba(0,0,0,.04);--dsw-alias-border-l2:rgba(0,0,0,.1);--dsw-alias-label-primary:#0f1115;--dsw-alias-label-secondary:#61666b;--dsw-alias-label-tertiary:#81858c;--dsw-alias-label-caption:#adb2b8;--dsw-alias-interactive-bg-hover:rgba(38,49,72,.06);--dsw-alias-interactive-bg-active:rgba(38,49,72,.1);--dsw-alias-brand:#4176e6;--dsw-alias-warn:#dd8629;--dsw-alias-error:#ec1313;--dsw-code:#fafafa}
@media(prefers-color-scheme:dark){:root{color-scheme:dark;--dsw-alias-bg-layer-1:#232324;--dsw-alias-bg-layer-2:#2c2c2e;--dsw-alias-bg-module-platform:#353638;--dsw-specific-sidebar-fill:#1b1b1c;--dsw-alias-border-l1:rgba(255,255,255,.06);--dsw-alias-border-l2:rgba(255,255,255,.12);--dsw-alias-label-primary:#f9fafb;--dsw-alias-label-secondary:#cfd3d6;--dsw-alias-label-tertiary:#adb2b8;--dsw-alias-label-caption:#81858c;--dsw-alias-interactive-bg-hover:rgba(255,255,255,.08);--dsw-alias-interactive-bg-active:rgba(255,255,255,.14);--dsw-alias-brand:#5686fe;--dsw-alias-warn:#dd8629;--dsw-alias-error:#f25a5a;--dsw-code:#1b1b1c}}
*{box-sizing:border-box}html,body{height:100%}body{margin:0;overflow:hidden;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1);font:12px/18px Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}.root{display:flex;flex-direction:column;height:100%}.toolbar{display:flex;align-items:center;height:32px;flex:none;padding:0 6px;gap:6px;border-bottom:1px solid var(--dsw-alias-border-l2)}.toolbar strong{padding:0 5px;font-weight:500}.toolbar button{display:inline-flex;align-items:center;height:20px;padding:0 7px;border:0;border-radius:3px;color:var(--dsw-alias-label-tertiary);background:transparent;cursor:pointer;font:inherit}.toolbar button:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover)}.toolbar .count{margin-left:auto;color:var(--dsw-alias-label-tertiary)}.overview{display:grid;grid-template-columns:46px 1fr;height:72px;flex:none;border-bottom:1px solid var(--dsw-alias-border-l2);background:var(--dsw-specific-sidebar-fill)}.lanes{display:grid;grid-template-rows:repeat(3,1fr);align-items:center;padding-left:8px;color:var(--dsw-alias-label-caption);font-size:10px}.timeline{display:grid;grid-template-rows:repeat(3,1fr);padding:5px 8px 5px 0;gap:2px}.lane{display:flex;align-items:center;gap:2px;min-width:0}.block{height:8px;min-width:3px;flex:1;border-radius:1px;background:var(--dsw-alias-label-caption);opacity:.8}.block[data-kind=user]{background:var(--dsw-alias-brand)}.block[data-kind=assistant]{height:10px;background:var(--dsw-alias-brand)}.block[data-kind=tool]{background:var(--dsw-alias-warn)}.block[data-kind=error]{background:var(--dsw-alias-error)}.split{display:flex;flex:1;min-height:0}.tablePane{width:54%;min-width:320px;overflow:auto;border-right:1px solid var(--dsw-alias-border-l2)}table{width:100%;border-spacing:0;table-layout:fixed}th{position:sticky;top:0;z-index:1;height:30px;padding:0 8px;border-bottom:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-tertiary);background:var(--dsw-specific-sidebar-fill);font-weight:500;text-align:left}th:first-child{width:104px;text-align:right}td{height:30px;padding:0 8px;border-bottom:1px solid var(--dsw-alias-border-l1);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}tr{cursor:default}tbody tr:hover{background:var(--dsw-alias-interactive-bg-hover)}tbody tr.active{background:var(--dsw-alias-interactive-bg-active)}tbody tr.active td:first-child{box-shadow:inset 3px 0 var(--dsw-alias-brand)}.kind{display:inline-flex;align-items:center;height:19px;padding:0 5px;border-radius:4px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-module-platform);font-size:10px;font-weight:650;letter-spacing:.035em}.kind[data-kind=user],.kind[data-kind=assistant]{color:var(--dsw-alias-brand)}.kind[data-kind=tool]{color:var(--dsw-alias-warn)}.kind[data-kind=error]{color:var(--dsw-alias-error)}.seq{color:var(--dsw-alias-label-caption);font-variant-numeric:tabular-nums}.details{display:flex;flex:1;flex-direction:column;min-width:0;overflow:auto}.detailsHeader{padding:14px 16px;border-bottom:1px solid var(--dsw-alias-border-l2);background:var(--dsw-specific-sidebar-fill)}.detailsHeader span{color:var(--dsw-alias-label-tertiary)}.detailsHeader h2{margin:3px 0 0;font-size:14px;line-height:20px}.detailsHeader p{margin:4px 0 0;color:var(--dsw-alias-label-secondary)}.facts{display:grid;grid-template-columns:repeat(3,1fr);border-bottom:1px solid var(--dsw-alias-border-l2)}.fact{padding:9px 12px;border-right:1px solid var(--dsw-alias-border-l2)}.fact span,.fact strong{display:block}.fact span{color:var(--dsw-alias-label-tertiary)}.fact strong{margin-top:2px;font-weight:500}.payloadHead{height:30px;padding:6px 12px;border-bottom:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-tertiary);background:var(--dsw-specific-sidebar-fill)}pre{flex:1;min-height:180px;margin:0;padding:12px;overflow:auto;color:var(--dsw-alias-label-primary);background:var(--dsw-code);white-space:pre-wrap;word-break:break-word;font:12px/19px ui-monospace,SFMono-Regular,Menlo,monospace}@media(max-width:700px){.overview{display:none}.split{overflow:auto;flex-direction:column}.tablePane{width:100%;height:48%;min-width:0;border-right:0;border-bottom:1px solid var(--dsw-alias-border-l2)}.details{min-height:52%}}
</style></head><body><main class="root"><div class="toolbar"><strong>${safeTitle}</strong><button id="play">▶ Replay</button><span class="count" id="count"></span></div><div class="overview"><div class="lanes"><span>Input</span><span>Model</span><span>Tools</span></div><div class="timeline"><div class="lane" id="inputLane"></div><div class="lane" id="modelLane"></div><div class="lane" id="toolLane"></div></div></div><div class="split"><div class="tablePane"><table><thead><tr><th>Event</th><th>Content</th><th>Time</th></tr></thead><tbody id="rows"></tbody></table></div><section class="details"><header class="detailsHeader"><span id="kind"></span><h2 id="title"></h2><p id="summary"></p></header><div class="facts"><div class="fact"><span>Sequence</span><strong id="sequence"></strong></div><div class="fact"><span>Time</span><strong id="time"></strong></div><div class="fact"><span>Duration</span><strong id="duration"></strong></div></div><div class="payloadHead">Recorded content</div><pre id="body"></pre></section></div></main><script>const events=${JSON.stringify(events.map((event) => ({
		kind: event.kind,
		title: event.title,
		summary: event.summary,
		body: event.body,
		time: event.time,
		durationMs: event.durationMs
	}))).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029")};const rows=document.querySelector('#rows');const inputLane=document.querySelector('#inputLane');const modelLane=document.querySelector('#modelLane');const toolLane=document.querySelector('#toolLane');let active=0,timer=null;document.querySelector('#count').textContent=events.length+' events';const fmt=t=>t?new Date(t).toLocaleTimeString(): '—';const dur=n=>n==null?'—':n<1000?Math.round(n)+' ms':(n/1000).toFixed(1)+' s';function select(i){active=i;document.querySelectorAll('tbody tr').forEach((el,n)=>el.classList.toggle('active',n===i));const e=events[i];document.querySelector('#kind').textContent=e.kind.toUpperCase();document.querySelector('#title').textContent=e.title;document.querySelector('#summary').textContent=e.summary;document.querySelector('#sequence').textContent='#'+(i+1);document.querySelector('#time').textContent=fmt(e.time);document.querySelector('#duration').textContent=dur(e.durationMs);document.querySelector('#body').textContent=e.body||e.summary;document.querySelectorAll('.block').forEach((el,n)=>el.style.opacity=n<=i?'.9':'.22')}events.forEach((e,i)=>{const tr=document.createElement('tr');const a=document.createElement('td');const tag=document.createElement('span');tag.className='kind';tag.dataset.kind=e.kind;tag.textContent=e.kind.toUpperCase();a.appendChild(tag);const b=document.createElement('td');b.textContent=e.title+' · '+e.summary;const c=document.createElement('td');c.className='seq';c.textContent=fmt(e.time);tr.append(a,b,c);tr.onclick=()=>{clearInterval(timer);timer=null;select(i)};rows.appendChild(tr);const block=document.createElement('i');block.className='block';block.dataset.kind=e.kind;(e.kind==='user'?inputLane:e.kind==='assistant'?modelLane:toolLane).appendChild(block)});document.querySelector('#play').onclick=()=>{clearInterval(timer);select(0);timer=setInterval(()=>{if(active>=events.length-1){clearInterval(timer);timer=null;return}select(active+1)},900)};if(events.length)select(0)<\/script></body></html>`;
}

//#endregion
//#region src/index.ts
/** DeepSeek Harness host half for the Agent Replay browser plugin. */
const name = "dsh-agent-replay";
/** Add a visible, escaped notice to a standalone replay, such as a synthetic-demo disclosure. */
function shareHtmlWithNotice(title, events, notice) {
	const html = shareHtml(title, events);
	const marker = "<div class=\"overview\">";
	const banner = `<div role="note" style="flex:none;padding:7px 12px;border-bottom:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-secondary);white-space:normal;overflow-wrap:anywhere">${escapeHtml(notice)}</div>`;
	return html.replace(marker, `${banner}${marker}`);
}
/** The first release is browser-only; the host entry participates in bundle discovery. */
function apply() {}

//#endregion
export { apply, defaultReplayTurns, escapeHtml, getReplayTurn, inferReplayTurns, listReplayTurns, name, prepareReplayExport, redactText, replayTurnKey, sanitizeReplayEvents, selectReplayEvents, shareHtml, shareHtmlWithNotice, suggestReplayTitle, transcriptMarkdown };
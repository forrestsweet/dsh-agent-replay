window.__ModuleLoader__.load({ id: "dsh-agent-replay", factory: (require) => {
var module = { exports: {} }; var exports = module.exports;
let __deepseek_ai_dsh_client_ui_primitives_client = require("@deepseek-ai/dsh-client-ui-primitives/client");
let react = require("react");
let react_jsx_runtime = require("react/jsx-runtime");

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
const HOME_PATH_PATTERNS = [
	/\/mnt\/[A-Za-z]\/Users\/[^/\s"'<>]+/g,
	/\/home\/[^/\s"'<>]+/g,
	/\/Users\/[^/\s"'<>]+/g,
	/\b[A-Za-z]:\\+Users\\+[^\\\s"'<>|?*]+/gi
];
const PRIVATE_KEY_BLOCK = /-----BEGIN [A-Z0-9 ]{0,80}PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]{0,80}PRIVATE KEY-----|$)/g;
const URL_CREDENTIALS = /\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@:]+:[^\s/@]+@/gi;
const BEARER_TOKEN = /\bBearer\s+[A-Za-z0-9._~+/-]{8,}=*/gi;
const BASIC_CREDENTIALS = /\bBasic\s+[A-Za-z0-9+/]{8,}={0,2}(?![A-Za-z0-9+/=])/gi;
const SENSITIVE_ASSIGNMENT = /(^|[^A-Za-z0-9_.-])((?:--?)?(?:[A-Za-z0-9.-]{1,40}[_-]){0,3}(?:api[_-]?key|secret[_-]?key|private[_-]?key|signing[_-]?key|encryption[_-]?key|access[_-]?key|auth[_-]?key|client[_-]?secret|access[_-]?token|auth[_-]?token|refresh[_-]?token|id[_-]?token|session[_-]?token|csrf[_-]?token|token|secret|password|passphrase|passwd|pwd|credential(?:s)?))(["']?\s*[:=]\s*)((?:"[^"\r\n]{0,512}"|'[^'\r\n]{0,512}'|[^\s"'`,;&}<>]{1,}))/gi;
const JWT = /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const PROVIDER_TOKEN = /\b(?:github_pat_[A-Za-z0-9_]{12,}|gh[pousr]_[A-Za-z0-9]{12,}|gl(?:pat|rt|dt|cbt|oas|ptt)-[A-Za-z0-9_-]{12,}|npm_[A-Za-z0-9]{12,}|pypi-[A-Za-z0-9_-]{12,}|hf_[A-Za-z0-9]{12,}|gsk_[A-Za-z0-9]{12,}|xai-[A-Za-z0-9_-]{12,}|do[opr]_v1_[a-f0-9]{24,}|AKIA[0-9A-Z]{16}|ASIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{20,}|ya29\.[A-Za-z0-9_-]{20,}|(?:sk|rk)[_-][A-Za-z0-9_-]{12,}|xox[baprs]-[A-Za-z0-9-]{10,})\b/g;
/**
* Redact likely local-user paths and credential shapes before sharing a replay.
* This is a defensive safety net; the export preview remains the final review step.
*/
function redactText(input) {
	let value = input;
	let count = 0;
	const replace = (pattern, replacement) => {
		value = value.replace(pattern, () => {
			count += 1;
			return replacement;
		});
	};
	replace(PRIVATE_KEY_BLOCK, "[REDACTED_PRIVATE_KEY]");
	value = value.replace(URL_CREDENTIALS, (_match, scheme) => {
		count += 1;
		return `${scheme}[REDACTED]@`;
	});
	replace(BEARER_TOKEN, "Bearer [REDACTED]");
	replace(BASIC_CREDENTIALS, "Basic [REDACTED]");
	value = value.replace(SENSITIVE_ASSIGNMENT, (_match, leading, key, separator, rawValue) => {
		const quote = rawValue.length >= 2 && (rawValue.startsWith("\"") || rawValue.startsWith("'")) && rawValue.endsWith(rawValue[0]) ? rawValue[0] : "";
		const inner = quote ? rawValue.slice(1, -1) : rawValue;
		if (/^\[REDACTED(?:_[A-Z_]+)?\]$/.test(inner)) return _match;
		count += 1;
		return `${leading}${key}${separator}${quote}[REDACTED]${quote}`;
	});
	replace(JWT, "[REDACTED_JWT]");
	replace(PROVIDER_TOKEN, "[REDACTED_SECRET]");
	for (const pattern of HOME_PATH_PATTERNS) replace(pattern, "~");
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
		if (event.kind === "assistant" && event.answerRole !== "intermediate" && publicText) finalAssistant.set(getReplayTurn(event), event);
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
//#region src/import.ts
const MAX_REPLAY_IMPORT_BYTES = 8 * 1024 * 1024;
const SNAPSHOT_KINDS = new Set([
	"user",
	"assistant",
	"tool",
	"command",
	"error"
]);
const SNAPSHOT_META_LABELS = new Set(["Turn", "Step"]);
function safeSnapshotMeta(event) {
	return (event.meta ?? []).filter((item) => SNAPSHOT_META_LABELS.has(item.label) && /^\d+$/.test(item.value.trim())).map((item) => ({
		label: item.label,
		value: item.value.trim()
	})).slice(0, 8);
}
function safeSnapshotEvent(event) {
	if (event.live === true || !SNAPSHOT_KINDS.has(event.kind)) return null;
	const title = redactText(event.title);
	const summary = redactText(event.summary);
	const publicBody = redactText(event.publicBody ?? event.body);
	const time = event.time === void 0 || event.time === null || !Number.isFinite(event.time) ? null : event.time;
	const result = {
		kind: event.kind,
		title: title.value,
		summary: summary.value,
		body: publicBody.value,
		meta: safeSnapshotMeta(event),
		time
	};
	if (event.answerRole === "final" || event.answerRole === "intermediate") result.answerRole = event.answerRole;
	if (event.durationMs !== void 0 && Number.isFinite(event.durationMs) && event.durationMs >= 0) result.durationMs = event.durationMs;
	if (event.attachments !== void 0 && Number.isSafeInteger(event.attachments) && event.attachments >= 0) result.attachments = event.attachments;
	return result;
}
/** Produce a portable, redacted snapshot that the public Studio can reopen. */
function serializeReplaySnapshot(title, events) {
	const safeEvents = events.map(safeSnapshotEvent).filter((event) => event !== null);
	const payload = {
		format: "agent-replay/v1",
		generatedBy: "Agent Replay; built with Codex (OpenAI) assistance",
		title: redactText(title).value,
		events: safeEvents
	};
	return `${JSON.stringify(payload, null, 2)}\n`;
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
function shareHtmlBase(title, events) {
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
/**
* Render a standalone replay with a visible AI-assistance disclosure in its
* toolbar in addition to the machine-readable generator metadata.
*/
function shareHtml(title, events) {
	return shareHtmlBase(title, events).replace("</style>", `.toolbar strong{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.toolbar button,.toolbar .count{white-space:nowrap}</style>`).replace("<button id=\"play\">", `<span role="note" aria-label="Built with Codex (OpenAI) assistance" style="flex:none;padding:1px 5px;border:1px solid var(--dsw-alias-border-l2);border-radius:3px;color:var(--dsw-alias-label-secondary);font-size:10px;white-space:nowrap">AI-assisted</span><button id="play">`);
}

//#endregion
//#region src/client/styles.ts
/**
* This stylesheet deliberately follows ui-trajectory's dimensions and states:
* 32px toolbar, 20px toolbar actions, 30px ledger rows, split inspector,
* semantic --dsw-* tokens, and the same hover/focus treatments.
*/
const STYLES = String.raw`
[data-agent-replay="true"]{display:none}
/* Replay is a read-only full-height view. The active view is the only mounted
   conversation.view entry, so :has(.ar-root) scopes this to Replay and the
   composer returns as soon as the user switches back to Chat or Trajectory.
   Harness 0.4 publishes the live composer height; the negative end margin
   follows the same full-bleed layout contract as the official Trajectory view. */
[data-conversation-scroll]:has(.ar-root)>[data-composer-seat]{display:none}
.ar-root,.ar-root *{box-sizing:border-box}
.ar-root{isolation:isolate;z-index:1;display:flex;flex:1 1 0;flex-direction:column;overflow:hidden;width:100%;min-width:0;min-height:0;margin-block:1px calc(-1 * var(--dsh-composer-height,152px));color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1);font-family:var(--dsw-font-family)}
.ar-toolbar{position:sticky;top:0;z-index:4;display:flex;align-items:center;width:100%;height:32px;flex:none;padding:0 6px;gap:8px;border-bottom:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1)}
.ar-toolbar-actions{display:flex;align-items:center;gap:2px;flex:none}
.ar-toolbar-button{display:inline-flex;align-items:center;height:20px;padding:0 7px;gap:4px;border:0;border-radius:3px;color:var(--dsw-alias-label-tertiary);background:transparent;cursor:pointer;font:var(--dsw-font-xxs-12)}
.ar-toolbar-button:hover,.ar-toolbar-button.active{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover)}
.ar-toolbar-button:focus-visible{outline:1px solid var(--dsw-alias-state-business-primary);outline-offset:1px}
.ar-toolbar-button svg{width:12px;height:12px;flex:none}
.ar-search{display:flex;align-items:center;width:164px;min-width:84px;height:22px;margin-left:auto;padding:0 6px;gap:4px;border:1px solid var(--dsw-alias-border-l2);border-radius:4px;color:var(--dsw-alias-label-caption);background:var(--dsw-alias-bg-layer-2)}
.ar-search:hover{border-color:var(--dsw-alias-label-caption)}.ar-search:focus-within{border-color:var(--dsw-alias-state-business-primary);background:var(--dsw-alias-bg-layer-1)}
.ar-search svg{width:11px;height:11px;flex:none}.ar-search input{width:100%;min-width:0;padding:0;border:0;outline:0;color:var(--dsw-alias-label-primary);background:transparent;font:var(--dsw-font-xxs-12)}.ar-search input::placeholder{color:var(--dsw-alias-label-caption)}
.ar-status{display:flex;align-items:center;gap:5px;flex:none;color:var(--dsw-alias-label-tertiary);font:var(--dsw-font-xxs-12)}.ar-status>i{width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-state-success-primary)}.ar-status>i.live{animation:ar-pulse 1.5s ease-in-out infinite}.ar-status>b{padding-left:8px;border-left:1px solid var(--dsw-alias-border-l2);font-weight:400;color:var(--dsw-alias-label-caption)}
.ar-summary{display:flex;align-items:center;height:50px;flex:none;padding:0 12px;border-bottom:1px solid var(--dsw-alias-border-l2);background:var(--dsw-specific-sidebar-fill)}
.ar-metric{display:flex;align-items:baseline;gap:5px;min-width:82px;padding:0 12px;border-right:1px solid var(--dsw-alias-border-l2)}.ar-metric:first-child{padding-left:0}.ar-metric strong{font:var(--dsw-font-s-strong-14);font-variant-numeric:tabular-nums}.ar-metric span{color:var(--dsw-alias-label-tertiary);font:var(--dsw-font-xxs-12)}.ar-metric.danger strong{color:var(--dsw-alias-state-error-primary)}
.ar-event-map{display:flex;align-items:center;justify-content:flex-end;height:22px;flex:1;margin-left:12px;gap:2px;overflow:hidden}.ar-event-map i{display:block;width:3px;height:7px;flex:none;border-radius:1px;background:var(--dsw-alias-label-caption)}.ar-event-map i.user{height:12px;background:var(--dsw-alias-state-business-primary)}.ar-event-map i.assistant{height:16px;background:var(--dsw-alias-brand-primary-new-colorprimary-new-color)}.ar-event-map i.tool{height:10px;background:var(--dsw-alias-state-warn-label)}.ar-event-map i.error{height:16px;background:var(--dsw-alias-state-error-primary)}
.ar-workspace{display:flex;flex:1;width:100%;min-height:0;overflow:hidden;background:var(--dsw-alias-bg-layer-1)}
.ar-sidebar{display:flex;flex-direction:column;width:40%;min-width:300px;min-height:0;border-right:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1)}
.ar-filters{display:flex;align-items:center;height:30px;flex:none;padding:0 6px;gap:2px;border-bottom:1px solid var(--dsw-alias-border-l2);background:var(--dsw-specific-sidebar-fill);overflow-x:auto}
.ar-filters button{display:inline-flex;align-items:center;height:20px;padding:0 5px;border:0;border-radius:3px;color:var(--dsw-alias-label-tertiary);background:transparent;cursor:pointer;font:var(--dsw-font-xxs-12);white-space:nowrap}.ar-filters button:hover,.ar-filters button.active{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover)}
.ar-list{flex:1;min-height:0;overflow-y:auto}.ar-event{position:relative;display:grid;grid-template-columns:28px minmax(0,1fr) 44px;align-items:center;width:100%;height:44px;padding:0 8px;gap:4px;border:0;border-bottom:1px solid var(--dsw-alias-border-l1);outline:0;color:inherit;background:transparent;text-align:left;cursor:default;transition:background-color 120ms var(--ds-ease-in-out),opacity 120ms var(--ds-ease-in-out)}
.ar-event:hover{background:var(--dsw-alias-interactive-bg-hover)}.ar-event.active{background:var(--dsw-alias-interactive-bg-active)}.ar-event.active::before{position:absolute;top:0;bottom:0;left:0;width:3px;background:var(--dsw-alias-brand-primary-new-colorprimary-new-color);content:""}.ar-event.future{opacity:.24}.ar-event.played:not(.active){opacity:.62}
.ar-event-icon{display:flex;align-items:center;justify-content:center;width:20px;height:20px;color:var(--dsw-alias-label-secondary)}.ar-event-icon.assistant{color:var(--dsw-alias-brand-primary-new-colorprimary-new-color)}.ar-event-icon.tool{color:var(--dsw-alias-state-warn-label)}.ar-event-icon.error{color:var(--dsw-alias-state-error-primary)}.ar-icon-svg{width:13px;height:13px}
.ar-event-copy{display:flex;flex-direction:column;min-width:0}.ar-event-copy strong,.ar-event-copy span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ar-event-copy strong{font:var(--dsw-font-xs-13);font-weight:500}.ar-event-copy span{margin-top:1px;color:var(--dsw-alias-label-tertiary);font:var(--dsw-font-xxs-12)}.ar-event-time{color:var(--dsw-alias-label-caption);font:var(--dsw-font-xxs-12);font-variant-numeric:tabular-nums;text-align:right}
.ar-older{display:flex;align-items:center;justify-content:center;width:100%;height:29px;border:0;border-bottom:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-1);cursor:pointer;font:var(--dsw-font-xxs-12)}.ar-older:hover:not(:disabled){color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover)}.ar-older:disabled{cursor:default}
.ar-no-match{display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;color:var(--dsw-alias-label-tertiary);text-align:center}.ar-no-match svg{width:16px;margin-bottom:8px}.ar-no-match strong{font:var(--dsw-font-xs-13)}.ar-no-match span{margin-top:4px;font:var(--dsw-font-xxs-12)}
.ar-player{display:flex;align-items:center;height:42px;flex:none;padding:0 6px;gap:6px;border-top:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1)}.ar-play,.ar-restart{display:inline-flex;align-items:center;height:24px;padding:0 6px;gap:4px;border:0;border-radius:3px;color:var(--dsw-alias-label-tertiary);background:transparent;cursor:pointer;font:var(--dsw-font-xxs-12)}.ar-play:hover,.ar-restart:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover)}.ar-play svg,.ar-restart svg{width:12px;height:12px}.ar-restart{width:24px;justify-content:center}
.ar-progress{display:flex;align-items:center;flex:1;min-width:40px;gap:6px}.ar-progress>div{height:2px;flex:1;background:var(--dsw-alias-border-l2)}.ar-progress i{display:block;height:100%;background:var(--dsw-alias-state-business-primary);transition:width 120ms var(--ds-ease-in-out)}.ar-progress span{color:var(--dsw-alias-label-caption);font:var(--dsw-font-xxs-12);font-variant-numeric:tabular-nums;white-space:nowrap}.ar-player select{height:22px;padding:0 4px;border:1px solid var(--dsw-alias-border-l2);border-radius:4px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2);font:var(--dsw-font-xxs-12)}
.ar-detail{flex:1;min-width:0;min-height:0;overflow-y:auto;background:var(--dsw-alias-bg-layer-1)}.ar-detail-head{display:grid;grid-template-columns:32px minmax(0,1fr) auto;align-items:start;padding:16px;gap:8px;border-bottom:1px solid var(--dsw-alias-border-l2);background:var(--dsw-specific-sidebar-fill)}.ar-detail-icon{display:flex;align-items:center;justify-content:center;width:24px;height:24px;color:var(--dsw-alias-label-secondary)}.ar-detail-icon.assistant{color:var(--dsw-alias-brand-primary-new-colorprimary-new-color)}.ar-detail-icon.tool{color:var(--dsw-alias-state-warn-label)}.ar-detail-icon.error{color:var(--dsw-alias-state-error-primary)}.ar-detail-icon svg{width:14px;height:14px}.ar-detail-head>div>span{color:var(--dsw-alias-label-tertiary);font:var(--dsw-font-xxs-12)}.ar-detail-head h2{margin:3px 0 0;font:var(--dsw-font-s-strong-14)}.ar-detail-head p{margin:4px 0 0;color:var(--dsw-alias-label-secondary);font:var(--dsw-font-xs-13);line-height:1.5}.ar-live-badge{display:flex;align-items:center;gap:4px;padding:2px 5px;border-radius:3px;color:var(--dsw-alias-state-success-primary);background:var(--dsw-alias-state-success-tertiary);font:var(--dsw-font-xxs-12)}.ar-live-badge i{width:5px;height:5px;border-radius:50%;background:currentColor}
.ar-facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));border-bottom:1px solid var(--dsw-alias-border-l2)}.ar-facts>div{padding:9px 12px;border-right:1px solid var(--dsw-alias-border-l2)}.ar-facts span,.ar-facts strong{display:block}.ar-facts span{color:var(--dsw-alias-label-tertiary);font:var(--dsw-font-xxs-12)}.ar-facts strong{margin-top:3px;font:var(--dsw-font-xs-13);font-weight:500;font-variant-numeric:tabular-nums}
.ar-content-card{margin:12px;border:1px solid var(--dsw-alias-border-l2);border-radius:4px;overflow:hidden}.ar-content-head{display:flex;align-items:center;justify-content:space-between;height:30px;padding:0 8px;border-bottom:1px solid var(--dsw-alias-border-l2);background:var(--dsw-specific-sidebar-fill)}.ar-content-head>span{color:var(--dsw-alias-label-tertiary);font:var(--dsw-font-xxs-12);font-weight:500}.ar-content-head button{display:flex;align-items:center;height:20px;padding:0 5px;gap:4px;border:0;border-radius:3px;color:var(--dsw-alias-label-tertiary);background:transparent;cursor:pointer;font:var(--dsw-font-xxs-12)}.ar-content-head button:hover:not(:disabled){color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover)}.ar-content-head button svg{width:11px}.ar-content-card pre{min-height:160px;max-height:52vh;margin:0;padding:12px;overflow:auto;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-markdown-code-block);white-space:pre-wrap;word-break:break-word;font:var(--dsw-font-markdown-code-block-small);line-height:1.6}.ar-truth-note{display:flex;align-items:center;margin:0 12px 12px;gap:5px;color:var(--dsw-alias-label-caption);font:var(--dsw-font-xxs-12)}.ar-truth-note svg{width:11px}.ar-select-hint{display:grid;place-items:center;height:100%;color:var(--dsw-alias-label-tertiary);font:var(--dsw-font-xs-13)}
.ar-publish{width:100%;min-height:100%}.ar-publish-head{display:flex;align-items:flex-start;justify-content:space-between;padding:16px;border-bottom:1px solid var(--dsw-alias-border-l2);background:var(--dsw-specific-sidebar-fill)}.ar-publish-head>div>span{color:var(--dsw-alias-label-tertiary);font:var(--dsw-font-xxs-12)}.ar-publish-head h2{margin:3px 0 0;font:var(--dsw-font-s-strong-14)}.ar-publish-head p{max-width:560px;margin:4px 0 0;color:var(--dsw-alias-label-secondary);font:var(--dsw-font-xs-13);line-height:1.5}.ar-publish-head>svg{width:16px;color:var(--dsw-alias-label-tertiary)}
.ar-settings{border-bottom:1px solid var(--dsw-alias-border-l2)}.ar-settings>label,.ar-setting-row{display:grid;grid-template-columns:150px minmax(0,1fr);align-items:center;min-height:44px;padding:6px 12px;border-bottom:1px solid var(--dsw-alias-border-l1)}.ar-settings>label>span:first-child,.ar-setting-row>span{display:flex;align-items:center;gap:5px;color:var(--dsw-alias-label-secondary);font:var(--dsw-font-xs-13)}.ar-setting-row>span svg{width:13px}.ar-settings-input{width:100%}.ar-setting-row>div{display:flex;flex-direction:column;min-width:0}.ar-setting-row strong{font:var(--dsw-font-xs-13);font-weight:400}.ar-setting-row small{margin-top:2px;color:var(--dsw-alias-label-tertiary);font:var(--dsw-font-xxs-12)}
.ar-turns-row{align-items:start}.ar-turns-row>span{padding-top:3px}.ar-turn-picker{display:flex;flex-direction:column;gap:7px;min-width:0}.ar-turn-actions{display:flex;align-items:center;flex-wrap:wrap;gap:4px}.ar-turn-actions button{height:21px;padding:0 6px;border:1px solid var(--dsw-alias-border-l2);border-radius:3px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2);cursor:pointer;font:var(--dsw-font-xxs-12)}.ar-turn-actions button:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover)}.ar-turn-actions small{margin:0 0 0 auto}.ar-turn-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:4px 10px;max-height:132px;overflow:auto}.ar-check{display:flex;align-items:flex-start;gap:7px;min-width:0;cursor:pointer}.ar-check input{width:13px;height:13px;flex:none;margin:2px 0 0;accent-color:var(--dsw-alias-state-business-primary)}.ar-check>span{display:flex;flex-direction:column;min-width:0}.ar-check strong{line-height:1.4}.ar-check:has(input:disabled){cursor:default;opacity:.55}
.ar-share-preview{position:relative;margin:12px;padding:14px;border:1px solid var(--dsw-alias-border-l2);border-radius:4px;background:var(--dsw-alias-bg-layer-3)}.ar-share-preview>span{color:var(--dsw-alias-label-tertiary);font:var(--dsw-font-xxs-12)}.ar-share-preview h3{margin:9px 0 0;overflow-wrap:anywhere;font:var(--dsw-font-l-strong-16)}.ar-share-preview p{margin:6px 0 0;color:var(--dsw-alias-label-tertiary);font:var(--dsw-font-xs-13);line-height:1.45}.ar-transcript-preview{max-height:360px;margin:10px 0 0;padding:10px;overflow:auto;border:1px solid var(--dsw-alias-border-l2);border-radius:3px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-markdown-code-block);white-space:pre-wrap;overflow-wrap:anywhere;font:var(--dsw-font-markdown-code-block-small);line-height:1.55}.ar-preview-empty{margin-top:10px;padding:16px;border:1px dashed var(--dsw-alias-border-l2);border-radius:3px;color:var(--dsw-alias-label-tertiary);font:var(--dsw-font-xs-13);text-align:center}.ar-export-actions{display:flex;flex-wrap:wrap;gap:8px;margin:12px}.ar-export{margin:12px}
.ar-empty-root{align-items:center;justify-content:center;text-align:center}.ar-empty-mark{display:grid;place-items:center;width:32px;height:32px;color:var(--dsw-alias-label-tertiary)}.ar-empty-mark svg{width:18px}.ar-empty-root h2{margin:8px 0 0;font:var(--dsw-font-s-strong-14)}.ar-empty-root p{max-width:360px;margin:4px 20px 0;color:var(--dsw-alias-label-tertiary);font:var(--dsw-font-xs-13);line-height:1.5}
@keyframes ar-pulse{50%{opacity:.35}}@media(prefers-reduced-motion:reduce){.ar-status>i.live{animation:none}}@media(max-width:760px){.ar-status>b,.ar-metric:nth-child(2),.ar-metric:nth-child(3){display:none}.ar-sidebar{min-width:270px;width:42%}.ar-settings>label,.ar-setting-row{grid-template-columns:110px minmax(0,1fr)}}@media(max-width:600px){.ar-status{display:none}.ar-workspace{overflow-y:auto;flex-direction:column}.ar-sidebar{width:100%;min-width:0;height:360px;flex:none;border-right:0;border-bottom:1px solid var(--dsw-alias-border-l2)}.ar-detail{overflow:visible}.ar-event-map{display:none}}
`;

//#endregion
//#region src/client/index.tsx
const COPY = {
	en: {
		tab: "Replay",
		title: "Session replay",
		subtitle: "A local timeline built from this session’s real events",
		local: "Local session data",
		search: "Search events",
		all: "All",
		user: "User",
		assistant: "Assistant",
		tool: "Tools",
		command: "Commands",
		system: "System",
		error: "Errors",
		events: "events",
		tools: "tools",
		errors: "errors",
		elapsed: "elapsed",
		running: "Running",
		recorded: "Recorded",
		play: "Play replay",
		pause: "Pause replay",
		restart: "Replay from start",
		copy: "Copy",
		copied: "Copied",
		details: "Event details",
		emptyTitle: "Nothing to replay yet",
		emptyBody: "Send a message in Chat. Real session events will appear here automatically.",
		noMatch: "No matching events",
		noMatchBody: "Try another search or filter.",
		earlier: "Load earlier history",
		loading: "Loading…",
		loadedWindow: "Loaded window",
		sequence: "Sequence",
		event: "Event",
		timestamp: "Timestamp",
		duration: "Duration",
		turn: "Turn",
		step: "Step",
		live: "LIVE",
		speed: "Speed",
		startReplay: "Replay from start",
		resume: "Resume",
		raw: "Recorded content",
		select: "Select an event to inspect it.",
		publish: "Create share page",
		publishTitle: "Share page",
		publishHint: "Choose the turns to share, inspect the exact content in the preview, then export as standalone HTML or Markdown.",
		pageTitle: "Title",
		privacy: "Privacy",
		privacyReady: "System context, live events, and hidden reasoning excluded · paths and common secrets redacted",
		included: "Public replay",
		includedHint: "User messages and the final public assistant answer from each selected turn",
		includedHintTrace: "User messages, the final public assistant answer, and the opted-in tool trace",
		turns: "Turns",
		latestTurn: "Latest turn",
		allTurns: "All turns",
		clearTurns: "Clear",
		ungroupedTurn: "No turn metadata",
		selectedTurns: "selected",
		includeTrace: "Tool trace",
		traceHint: "Optional: include tool calls, commands, and errors",
		attachments: "Attachment placeholders",
		attachmentsHint: "Optional: keep “[Image attachment]” markers. File contents are never loaded or embedded.",
		noAttachments: "No attachment markers in the selected turns",
		noSelection: "Select at least one turn to export.",
		preview: "Final transcript preview",
		previewHint: "The selected, redacted title and transcript exactly match both exports. Review paths and links before exporting.",
		exportHtml: "Export HTML",
		exportMarkdown: "Export Markdown",
		back: "Event details",
		redacted: "redactions",
		exportSnapshot: "Export snapshot JSON"
	},
	zh: {
		tab: "回放",
		title: "会话回放",
		subtitle: "完全基于当前会话真实事件生成的本地时间线",
		local: "本地会话数据",
		search: "搜索事件",
		all: "全部",
		user: "用户",
		assistant: "助手",
		tool: "工具",
		command: "命令",
		system: "系统",
		error: "错误",
		events: "个事件",
		tools: "次工具",
		errors: "个错误",
		elapsed: "总耗时",
		running: "运行中",
		recorded: "已记录",
		play: "播放回放",
		pause: "暂停回放",
		restart: "从头回放",
		copy: "复制",
		copied: "已复制",
		details: "事件详情",
		emptyTitle: "还没有可回放的内容",
		emptyBody: "先在「对话」中发送一条消息，真实会话事件会自动出现在这里。",
		noMatch: "没有匹配的事件",
		noMatchBody: "请尝试其他关键词或筛选条件。",
		earlier: "加载更早记录",
		loading: "加载中…",
		loadedWindow: "当前加载范围",
		sequence: "序号",
		event: "事件",
		timestamp: "时间",
		duration: "耗时",
		turn: "轮次",
		step: "步骤",
		live: "实时",
		speed: "速度",
		startReplay: "从头回放",
		resume: "继续",
		raw: "记录内容",
		select: "选择一个事件查看详情。",
		publish: "生成分享页",
		publishTitle: "分享页",
		publishHint: "选择要分享的轮次，检查最终离开本机的内容，再导出独立 HTML 或 Markdown。",
		pageTitle: "页面标题",
		privacy: "隐私处理",
		privacyReady: "始终排除系统上下文、实时事件和隐藏推理，并脱敏本地路径和常见密钥",
		included: "公开内容",
		includedHint: "每个所选轮次的用户消息与最后一条公开助手回答",
		includedHintTrace: "用户消息、最后一条公开助手回答，以及手动选中的工具轨迹",
		turns: "轮次",
		latestTurn: "最新一轮",
		allTurns: "全部轮次",
		clearTurns: "清空",
		ungroupedTurn: "无轮次元数据",
		selectedTurns: "已选",
		includeTrace: "工具轨迹",
		traceHint: "可选：包含工具调用、命令和错误",
		attachments: "附件占位",
		attachmentsHint: "可选：保留“[Image attachment]”占位标记；插件不会读取或嵌入附件文件内容。",
		noAttachments: "所选轮次没有附件占位",
		noSelection: "请至少选择一个轮次后再导出。",
		preview: "最终转录预览",
		previewHint: "下方所选内容脱敏后的标题与转录将原样写入两种导出文件。导出前请检查路径和链接。",
		exportHtml: "导出 HTML",
		exportMarkdown: "导出 Markdown",
		back: "事件详情",
		redacted: "处脱敏",
		exportSnapshot: "导出快照 JSON"
	}
};
function language() {
	return (document.documentElement.lang || navigator.language).toLowerCase().startsWith("zh") ? "zh" : "en";
}
const PlayIcon = __deepseek_ai_dsh_client_ui_primitives_client.IconPlayOutlineRegular;
const PauseIcon = __deepseek_ai_dsh_client_ui_primitives_client.IconPauseOutlineRegular;
const RestartIcon = __deepseek_ai_dsh_client_ui_primitives_client.IconRefreshOutlineRegular;
const SearchIcon = __deepseek_ai_dsh_client_ui_primitives_client.IconSearchOutlineRegular;
const CopyIcon = __deepseek_ai_dsh_client_ui_primitives_client.IconCopyOutlineRegular;
const ShareIcon = __deepseek_ai_dsh_client_ui_primitives_client.IconShareOutlineRegular;
const DownloadIcon = __deepseek_ai_dsh_client_ui_primitives_client.IconDownloadOutlineRegular;
const ShieldIcon = __deepseek_ai_dsh_client_ui_primitives_client.IconShieldOutlineRegular;
const ClockIcon = __deepseek_ai_dsh_client_ui_primitives_client.IconClockOutlineRegular;
function EventIcon({ kind }) {
	const props = { className: "ar-icon-svg" };
	if (kind === "user") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(__deepseek_ai_dsh_client_ui_primitives_client.IconUserOutlineRegular, { ...props });
	if (kind === "assistant") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(__deepseek_ai_dsh_client_ui_primitives_client.IconSparkleRegular, { ...props });
	if (kind === "tool") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(__deepseek_ai_dsh_client_ui_primitives_client.IconCordisPluginOutlineRegular, { ...props });
	if (kind === "command") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(__deepseek_ai_dsh_client_ui_primitives_client.IconCodeOutlineRegular, { ...props });
	if (kind === "error") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(__deepseek_ai_dsh_client_ui_primitives_client.IconWarningOutlineRegular, { ...props });
	return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(__deepseek_ai_dsh_client_ui_primitives_client.IconSettingsOutlineRegular, { ...props });
}
function toPretty(value) {
	try {
		return JSON.stringify(JSON.parse(value), null, 2);
	} catch {
		return value;
	}
}
function stringifyUnknown(value) {
	if (typeof value === "string") return value;
	if (value === void 0 || value === null) return "";
	try {
		return JSON.stringify(value, null, 2);
	} catch {
		return String(value);
	}
}
function toolArgsText(args) {
	const record = {};
	for (const key of args.keys()) {
		const text = args.text(key);
		if (text !== void 0) {
			record[key] = text;
			continue;
		}
		const value = args.value(key);
		if (value !== void 0) record[key] = value;
	}
	return Object.keys(record).length === 0 ? "" : JSON.stringify(record, null, 2);
}
function contentText(content) {
	return content.map((block) => {
		if (typeof block !== "object" || block === null) return stringifyUnknown(block);
		const item = block;
		if (typeof item.text === "string") return item.text;
		if (item.type === "image") return "[Image attachment]";
		if (item.type === "tool-result" && "content" in item) {
			if (typeof item.content === "string") return item.content;
			if (Array.isArray(item.content)) return contentText(item.content);
			return stringifyUnknown(item.content);
		}
		return stringifyUnknown(block);
	}).filter(Boolean).join("\n\n");
}
function countAttachments(content) {
	return content.reduce((count, block) => {
		if (typeof block !== "object" || block === null) return count;
		const item = block;
		if (item.type === "image") return count + 1;
		if (item.type === "tool-result" && Array.isArray(item.content)) return count + countAttachments(item.content);
		return count;
	}, 0);
}
function assistantText(blocks) {
	return blocks.map((block) => {
		if (block.kind === "text") return block.text;
		if (block.kind === "reasoning") return block.text;
		if (block.kind === "tool-call") return `${block.name}\n${toPretty(block.argsRaw)}`;
		if (block.kind === "image") return "[Image attachment]";
		return stringifyUnknown(block.block);
	}).filter(Boolean).join("\n\n");
}
function oneLine(value, fallback) {
	const text = value.replace(/\s+/g, " ").trim();
	if (!text) return fallback;
	return text.length > 100 ? `${text.slice(0, 100)}…` : text;
}
function baseMeta(node) {
	const record = node;
	const meta = [];
	if (typeof record.turn === "number") meta.push({
		label: "Turn",
		value: String(record.turn)
	});
	if (typeof record.step === "number") meta.push({
		label: "Step",
		value: String(record.step)
	});
	return meta;
}
function nodeEvent(node) {
	const base = {
		id: `node-${node.seq}`,
		seq: node.seq,
		time: node.time,
		sourceKind: node.kind
	};
	const meta = baseMeta(node);
	switch (node.kind) {
		case "user": {
			const body = contentText(node.content);
			const attachments = countAttachments(node.content);
			return {
				...base,
				kind: "user",
				title: "User message",
				summary: oneLine(body, "Message"),
				body,
				meta,
				attachments
			};
		}
		case "steering": {
			const body = contentText(node.content);
			const attachments = countAttachments(node.content);
			return {
				...base,
				kind: "user",
				title: "Steering message",
				summary: oneLine(body, "Steering"),
				body,
				meta,
				attachments
			};
		}
		case "assistant": {
			const body = assistantText(node.blocks);
			const attachments = node.blocks.filter((block) => block.kind === "image").length;
			const publicBody = node.blocks.filter((block) => block.kind === "text").map((block) => block.kind === "text" ? block.text : "").filter(Boolean).join("\n\n");
			const model = node.providerMetadata?.model ?? node.requestConfig?.model;
			const timing = node.timing;
			const durationMs = timing?.stepStartTime === null || timing?.stepStartTime === void 0 ? void 0 : Math.max(0, timing.completedTime - timing.stepStartTime);
			return {
				...base,
				kind: "assistant",
				title: model ? `Assistant · ${model}` : "Assistant response",
				summary: oneLine(publicBody || body, node.interrupted ? "Interrupted response" : "Response"),
				body,
				publicBody,
				meta,
				durationMs,
				attachments,
				answerRole: node.interrupted || node.blocks.some((block) => block.kind === "tool-call") ? "intermediate" : "final"
			};
		}
		case "tool-result": {
			const name = node.name || node.callId;
			const result = contentText(node.content);
			const attachments = countAttachments(node.content);
			const args = node.call === null ? toolArgsText(node.args) : toPretty(node.call.argsRaw);
			const body = [args && `Arguments\n${args}`, result && `Result\n${result}`].filter(Boolean).join("\n\n");
			return {
				...base,
				kind: node.isError ? "error" : "tool",
				title: name,
				summary: node.isError ? oneLine(result, "Tool failed") : oneLine(result, "Tool completed"),
				body,
				meta,
				durationMs: node.callTime === null ? void 0 : Math.max(0, node.time - node.callTime),
				attachments
			};
		}
		case "command": {
			const command = `/${node.name ?? "command"}${node.args ?? ""}`;
			const outcome = node.outcome?.text ?? (node.outcome === null ? "Running" : node.outcome.kind);
			return {
				...base,
				kind: node.outcome?.kind === "error" ? "error" : "command",
				title: command,
				summary: oneLine(outcome, command),
				body: outcome,
				meta
			};
		}
		case "turn-error": return {
			...base,
			kind: "error",
			title: node.code ?? "Turn error",
			summary: node.message,
			body: node.message,
			meta
		};
		case "model-retry": return {
			...base,
			kind: "system",
			title: "Model retry",
			summary: node.retryState,
			body: stringifyUnknown(node),
			meta
		};
		case "turn-max-tokens": return {
			...base,
			kind: "system",
			title: "Token limit reached",
			summary: "The turn ended at its output token limit.",
			body: "",
			meta
		};
		case "compaction": {
			const body = [node.shadowedItemCount === null ? null : `${node.shadowedItemCount} items replaced`, node.shadowedTokenCount === null ? null : `${node.shadowedTokenCount} estimated tokens replaced`].filter(Boolean).join("\n");
			return {
				...base,
				kind: "system",
				title: "Context compacted",
				summary: node.shadowedItemCount === null ? "Conversation context compacted" : `${node.shadowedItemCount} items compacted`,
				body,
				meta
			};
		}
		case "context": {
			const body = contentText(node.content);
			return {
				...base,
				kind: "system",
				title: node.producer.label ?? "Context",
				summary: oneLine(body, "Context injected"),
				body,
				meta
			};
		}
		default: return {
			...base,
			kind: "system",
			title: node.type,
			summary: oneLine(stringifyUnknown(node), node.type),
			body: stringifyUnknown(node),
			meta
		};
	}
}
function runningToolEvent(call, index) {
	const body = call.phase === "start" ? toPretty(call.argsRaw) : toolArgsText(call.args);
	return {
		id: `running-${call.callId}`,
		seq: Number.MAX_SAFE_INTEGER - 1e3 + index,
		time: call.time,
		kind: "tool",
		sourceKind: "tool-call",
		title: call.name,
		summary: oneLine(body, "Tool is running"),
		body,
		meta: [{
			label: "Turn",
			value: String(call.turn)
		}, {
			label: "Step",
			value: String(call.step)
		}],
		live: true
	};
}
function partialEvent(snapshot) {
	if (snapshot.partial === null) return null;
	const body = assistantText(snapshot.partial.blocks);
	return {
		id: `partial-${snapshot.partial.turn}-${snapshot.partial.step}`,
		seq: Number.MAX_SAFE_INTEGER,
		time: null,
		kind: "assistant",
		sourceKind: "assistant-partial",
		title: "Assistant streaming",
		summary: oneLine(body, "Generating response…"),
		body,
		meta: [{
			label: "Turn",
			value: String(snapshot.partial.turn)
		}, {
			label: "Step",
			value: String(snapshot.partial.step)
		}],
		live: true
	};
}
function buildEvents(snapshot) {
	const settled = inferReplayTurns(snapshot.eventNodes.slice().sort((a, b) => a.seq - b.seq).map(nodeEvent));
	const running = snapshot.runningCalls.map(runningToolEvent);
	const partial = partialEvent(snapshot);
	return [
		...settled,
		...running,
		...partial === null ? [] : [partial]
	].sort((a, b) => a.seq - b.seq);
}
function formatClock(time, live) {
	if (time === null) return live;
	return new Intl.DateTimeFormat(void 0, {
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit"
	}).format(time);
}
function formatDuration(ms) {
	if (ms < 1e3) return `${Math.round(ms)} ms`;
	if (ms < 6e4) return `${(ms / 1e3).toFixed(ms < 1e4 ? 1 : 0)} s`;
	return `${Math.floor(ms / 6e4)}m ${Math.floor(ms % 6e4 / 1e3).toString().padStart(2, "0")}s`;
}
function offsetLabel(time, start, live) {
	if (time === null || start === null) return live;
	const seconds = Math.max(0, Math.round((time - start) / 1e3));
	return `+${Math.floor(seconds / 60).toString().padStart(2, "0")}:${(seconds % 60).toString().padStart(2, "0")}`;
}
function ReplayView({ useSession, useTrajectory, loadOlder }) {
	const snapshot = useTrajectory((value) => value);
	const session = useSession((value) => value);
	const t = COPY[language()];
	const events = (0, react.useMemo)(() => buildEvents(snapshot), [snapshot]);
	const turns = (0, react.useMemo)(() => listReplayTurns(events), [events]);
	const [filter, setFilter] = (0, react.useState)("all");
	const [query, setQuery] = (0, react.useState)("");
	const [selectedId, setSelectedId] = (0, react.useState)(null);
	const [playing, setPlaying] = (0, react.useState)(false);
	const [replaying, setReplaying] = (0, react.useState)(false);
	const [rate, setRate] = (0, react.useState)(1);
	const [copied, setCopied] = (0, react.useState)(false);
	const [publishOpen, setPublishOpen] = (0, react.useState)(false);
	const titleStorageKey = `agent-replay:title:${session.sessionId}`;
	const [shareTitleState, setShareTitleState] = (0, react.useState)(() => ({
		sessionId: session.sessionId,
		value: localStorage.getItem(titleStorageKey) ?? ""
	}));
	const shareTitle = shareTitleState.sessionId === session.sessionId ? shareTitleState.value : localStorage.getItem(titleStorageKey) ?? "";
	const [selectedTurns, setSelectedTurns] = (0, react.useState)(() => defaultReplayTurns(events));
	const [includeTrace, setIncludeTrace] = (0, react.useState)(false);
	const [includeAttachments, setIncludeAttachments] = (0, react.useState)(false);
	(0, react.useEffect)(() => {
		localStorage.removeItem("agent-replay:repo");
		localStorage.removeItem("agent-replay:title");
	}, []);
	(0, react.useEffect)(() => {
		setPublishOpen(false);
	}, [session.sessionId]);
	const filtered = (0, react.useMemo)(() => {
		const needle = query.trim().toLowerCase();
		return events.filter((event) => (filter === "all" || event.kind === filter) && (!needle || `${event.title}\n${event.summary}\n${event.body}`.toLowerCase().includes(needle)));
	}, [
		events,
		filter,
		query
	]);
	const activeIndex = Math.max(0, filtered.findIndex((event) => event.id === selectedId));
	const active = filtered[activeIndex] ?? null;
	const timed = events.filter((event) => event.time !== null);
	const startTime = timed[0]?.time ?? null;
	const endTime = timed.at(-1)?.time ?? startTime;
	const elapsed = startTime === null || endTime === null ? 0 : Math.max(0, endTime - startTime);
	const toolCount = events.filter((event) => event.sourceKind === "tool-result").length;
	const errorCount = events.filter((event) => event.kind === "error").length;
	const defaultTitle = (0, react.useMemo)(() => suggestReplayTitle(events, {
		turns: selectedTurns,
		includeTrace,
		includeAttachments
	}, t.title), [
		events,
		selectedTurns,
		includeTrace,
		includeAttachments,
		t.title
	]);
	const resolvedTitle = shareTitle.trim() || defaultTitle;
	const prepared = (0, react.useMemo)(() => prepareReplayExport(resolvedTitle, events, {
		turns: selectedTurns,
		includeTrace,
		includeAttachments
	}), [
		resolvedTitle,
		events,
		selectedTurns,
		includeTrace,
		includeAttachments
	]);
	const attachmentCount = (0, react.useMemo)(() => {
		const selected = new Set(selectedTurns);
		return events.filter((event) => event.kind !== "system" && !event.live && selected.has(getReplayTurn(event)) && (event.kind === "user" || includeTrace && (event.kind === "tool" || event.kind === "command" || event.kind === "error"))).reduce((total, event) => total + (event.attachments ?? 0), 0);
	}, [
		events,
		selectedTurns,
		includeTrace
	]);
	(0, react.useEffect)(() => {
		if (filtered.length === 0) {
			setPlaying(false);
			return;
		}
		if (selectedId === null || !filtered.some((event) => event.id === selectedId)) setSelectedId(filtered.at(-1)?.id ?? null);
	}, [filtered, selectedId]);
	(0, react.useEffect)(() => {
		const available = new Set(turns.map((group) => replayTurnKey(group.turn)));
		setSelectedTurns((current) => {
			const valid = current.filter((turn) => available.has(replayTurnKey(turn)));
			if (valid.length === current.length) return current;
			return valid.length > 0 ? valid : defaultReplayTurns(events);
		});
	}, [events, turns]);
	(0, react.useEffect)(() => {
		if (attachmentCount === 0) setIncludeAttachments(false);
	}, [attachmentCount]);
	(0, react.useEffect)(() => {
		if (!playing || filtered.length === 0) return;
		const index = filtered.findIndex((event) => event.id === selectedId);
		const current = filtered[index];
		const next = filtered[index + 1];
		if (current === void 0 || next === void 0) {
			setPlaying(false);
			setReplaying(false);
			return;
		}
		const recordedGap = current.time === null || next.time === null ? 800 : Math.max(0, next.time - current.time);
		const delay = Math.min(4e3, Math.max(350, recordedGap / rate));
		const timer = window.setTimeout(() => {
			const index$1 = filtered.findIndex((event) => event.id === selectedId);
			if (index$1 < 0 || index$1 >= filtered.length - 1) {
				setPlaying(false);
				setReplaying(false);
				return;
			}
			setSelectedId(filtered[index$1 + 1]?.id ?? null);
		}, delay);
		return () => window.clearTimeout(timer);
	}, [
		filtered,
		playing,
		rate,
		selectedId
	]);
	const filters = [
		"all",
		"user",
		"assistant",
		"tool",
		"command",
		"system",
		"error"
	];
	const filterLabels = {
		all: t.all,
		user: t.user,
		assistant: t.assistant,
		tool: t.tool,
		command: t.command,
		system: t.system,
		error: t.error
	};
	const progress = filtered.length <= 1 ? 100 : activeIndex / (filtered.length - 1) * 100;
	function replayFromStart() {
		setSelectedId(filtered[0]?.id ?? null);
		setReplaying(true);
		setPlaying(filtered.length > 1);
	}
	async function copyBody() {
		if (!active) return;
		try {
			await navigator.clipboard.writeText(active.body || active.summary);
			setCopied(true);
			window.setTimeout(() => setCopied(false), 1400);
		} catch {}
	}
	function togglePublishView() {
		if (!publishOpen) {
			setSelectedTurns(defaultReplayTurns(events));
			setIncludeTrace(false);
			setIncludeAttachments(false);
		}
		setPublishOpen(!publishOpen);
		setPlaying(false);
	}
	function toggleTurn(turn) {
		setSelectedTurns((current) => current.includes(turn) ? current.filter((item) => item !== turn) : [...current, turn]);
	}
	function exportReplay(format) {
		if (prepared.events.length === 0) return;
		localStorage.setItem(titleStorageKey, shareTitle);
		localStorage.removeItem("agent-replay:repo");
		const content = format === "html" ? shareHtml(prepared.title, prepared.events) : format === "markdown" ? prepared.markdown : serializeReplaySnapshot(prepared.title, prepared.events);
		const mime = format === "html" ? "text/html" : format === "markdown" ? "text/markdown" : "application/json";
		const extension = format === "html" ? "html" : format === "markdown" ? "md" : "agent-replay.json";
		const blob = new Blob([content], { type: `${mime};charset=utf-8` });
		const href = URL.createObjectURL(blob);
		const anchor = document.createElement("a");
		anchor.href = href;
		anchor.download = `${prepared.title.replace(/[^a-z0-9\u4e00-\u9fff]+/gi, "-").replace(/^-|-$/g, "") || "agent-replay"}.${extension}`;
		anchor.click();
		window.setTimeout(() => URL.revokeObjectURL(href), 1e3);
	}
	if (events.length === 0) return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
		className: "ar-root ar-empty-root",
		children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: "ar-empty-mark",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(PlayIcon, {})
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", { children: t.emptyTitle }),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: t.emptyBody })
		]
	});
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
		className: "ar-root",
		children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("header", {
				className: "ar-toolbar",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "ar-toolbar-actions",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
							className: "ar-toolbar-button",
							onClick: playing ? () => setPlaying(false) : replayFromStart,
							children: [playing ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(PauseIcon, {}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(PlayIcon, {}), playing ? t.pause : t.startReplay]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
							className: `ar-toolbar-button ${publishOpen ? "active" : ""}`,
							onClick: togglePublishView,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(ShareIcon, {}), publishOpen ? t.back : t.publish]
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "ar-search",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SearchIcon, {}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
							value: query,
							onChange: (event) => setQuery(event.target.value),
							placeholder: t.search
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "ar-status",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(__deepseek_ai_dsh_client_ui_primitives_client.StateDot, {
								state: session.running ? "ongoing" : "done",
								size: 10
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: session.running ? t.running : t.recorded }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("b", { children: t.local })
						]
					})
				]
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: "ar-summary",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "ar-metric",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: events.length }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t.events })]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "ar-metric",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: toolCount }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t.tools })]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: `ar-metric ${errorCount > 0 ? "danger" : ""}`,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: errorCount }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t.errors })]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "ar-metric",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: formatDuration(elapsed) }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t.elapsed })]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "ar-event-map",
						"aria-hidden": "true",
						children: events.slice(-80).map((event) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("i", { className: event.kind }, event.id))
					})
				]
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "ar-workspace",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("aside", {
					className: "ar-sidebar",
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: "ar-filters",
							children: filters.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								className: filter === item ? "active" : "",
								onClick: () => setFilter(item),
								children: filterLabels[item]
							}, item))
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "ar-list",
							children: [session.hasMore && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								className: "ar-older",
								disabled: session.loadingOlder,
								onClick: () => void loadOlder(),
								children: session.loadingOlder ? t.loading : t.earlier
							}), filtered.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "ar-no-match",
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SearchIcon, {}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: t.noMatch }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t.noMatchBody })
								]
							}) : filtered.map((event, index) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
								className: `ar-event ${active?.id === event.id ? "active" : ""} ${replaying && index > activeIndex ? "future" : ""} ${replaying && index < activeIndex ? "played" : ""}`,
								onClick: () => {
									setSelectedId(event.id);
									setPlaying(false);
									setReplaying(false);
									setPublishOpen(false);
								},
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: `ar-event-icon ${event.kind}`,
										children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(EventIcon, { kind: event.kind })
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
										className: "ar-event-copy",
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: event.title }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: event.summary })]
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "ar-event-time",
										children: offsetLabel(event.time, startTime, t.live)
									})
								]
							}, event.id))]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "ar-player",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
									className: "ar-play",
									onClick: () => {
										if (playing) {
											setPlaying(false);
											return;
										}
										if (!replaying || activeIndex >= filtered.length - 1) {
											replayFromStart();
											return;
										}
										setPlaying(true);
									},
									"aria-label": playing ? t.pause : replaying ? t.resume : t.play,
									children: [playing ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(PauseIcon, {}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(PlayIcon, {}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: playing ? t.pause : replaying ? t.resume : t.play })]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "ar-progress",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("i", { style: { width: `${progress}%` } }) }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: filtered.length === 0 ? "0 / 0" : `${activeIndex + 1} / ${filtered.length}` })]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
									value: rate,
									onChange: (event) => setRate(Number(event.target.value)),
									"aria-label": t.speed,
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
											value: "1",
											children: "1×"
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
											value: "2",
											children: "2×"
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
											value: "4",
											children: "4×"
										})
									]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									className: "ar-restart",
									onClick: replayFromStart,
									"aria-label": t.restart,
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(RestartIcon, {})
								})
							]
						})
					]
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("main", {
					className: "ar-detail",
					children: publishOpen ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "ar-publish",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "ar-publish-head",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t.publishTitle }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", { children: t.publish }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: t.publishHint })
								] }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ShareIcon, {})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "ar-settings",
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t.pageTitle }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(__deepseek_ai_dsh_client_ui_primitives_client.Input, {
										className: "ar-settings-input",
										value: shareTitle,
										onChange: (event) => setShareTitleState({
											sessionId: session.sessionId,
											value: event.target.value
										}),
										placeholder: defaultTitle
									})] }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: "ar-setting-row ar-turns-row",
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(ShareIcon, {}), t.turns] }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: "ar-turn-picker",
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
												className: "ar-turn-actions",
												children: [
													/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
														onClick: () => setSelectedTurns(defaultReplayTurns(events)),
														children: t.latestTurn
													}),
													/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
														onClick: () => setSelectedTurns(turns.map((group) => group.turn)),
														children: t.allTurns
													}),
													/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
														onClick: () => setSelectedTurns([]),
														children: t.clearTurns
													}),
													/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("small", { children: [
														selectedTurns.length,
														" / ",
														turns.length,
														" ",
														t.selectedTurns
													] })
												]
											}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
												className: "ar-turn-list",
												children: turns.map((group) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
													className: "ar-check",
													children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
														type: "checkbox",
														checked: selectedTurns.includes(group.turn),
														onChange: () => toggleTurn(group.turn)
													}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: group.turn === null ? t.ungroupedTurn : `${t.turn} ${group.turn}` }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("small", { children: [
														group.events.length,
														" ",
														t.events
													] })] })]
												}, replayTurnKey(group.turn)))
											})]
										})]
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: "ar-setting-row",
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t.includeTrace }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
											className: "ar-check",
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
												type: "checkbox",
												checked: includeTrace,
												onChange: (event) => setIncludeTrace(event.target.checked)
											}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: t.traceHint }) })]
										}) })]
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: "ar-setting-row",
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t.attachments }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
											className: "ar-check",
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
												type: "checkbox",
												checked: includeAttachments,
												disabled: attachmentCount === 0,
												onChange: (event) => setIncludeAttachments(event.target.checked)
											}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: attachmentCount === 0 ? t.noAttachments : t.attachmentsHint }) })]
										}) })]
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: "ar-setting-row",
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(ShieldIcon, {}), t.privacy] }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: t.privacyReady }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("small", { children: [
											prepared.redactions,
											" ",
											t.redacted
										] })] })]
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: "ar-setting-row",
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(ShareIcon, {}), t.included] }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("strong", { children: [
											prepared.events.length,
											" ",
											t.events
										] }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("small", { children: includeTrace ? t.includedHintTrace : t.includedHint })] })]
									})
								]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "ar-share-preview",
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t.preview }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: t.previewHint }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: prepared.title }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", { children: [
										prepared.events.length,
										" ",
										t.events,
										" · ",
										selectedTurns.length,
										" / ",
										turns.length,
										" ",
										t.selectedTurns
									] }),
									prepared.events.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
										className: "ar-preview-empty",
										children: t.noSelection
									}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
										className: "ar-transcript-preview",
										children: prepared.markdown
									})
								]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "ar-export-actions",
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(__deepseek_ai_dsh_client_ui_primitives_client.Button, {
										size: "sm",
										variant: "primary",
										icon: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(DownloadIcon, { size: 13 }),
										disabled: prepared.events.length === 0,
										onClick: () => exportReplay("html"),
										children: t.exportHtml
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(__deepseek_ai_dsh_client_ui_primitives_client.Button, {
										size: "sm",
										variant: "outline",
										icon: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(__deepseek_ai_dsh_client_ui_primitives_client.IconCodeOutlineRegular, { size: 13 }),
										disabled: prepared.events.length === 0,
										onClick: () => exportReplay("markdown"),
										children: t.exportMarkdown
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(__deepseek_ai_dsh_client_ui_primitives_client.Button, {
										size: "sm",
										variant: "outline",
										icon: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(DownloadIcon, { size: 13 }),
										disabled: prepared.events.length === 0,
										onClick: () => exportReplay("snapshot"),
										children: t.exportSnapshot
									})
								]
							})
						]
					}) : active === null ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "ar-select-hint",
						children: t.select
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "ar-detail-head",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: `ar-detail-icon ${active.kind}`,
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(EventIcon, { kind: active.kind })
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
										t.details,
										" · ",
										active.sourceKind
									] }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", { children: active.title }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: active.summary })
								] }),
								active.live && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("b", {
									className: "ar-live-badge",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("i", {}), t.live]
								})
							]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "ar-facts",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t.sequence }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("strong", { children: ["#", active.seq > 1e9 ? "—" : active.seq] })] }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t.timestamp }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: formatClock(active.time, t.live) })] }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t.duration }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: active.durationMs === void 0 ? "—" : formatDuration(active.durationMs) })] }),
								active.meta.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: item.label === "Turn" ? t.turn : item.label === "Step" ? t.step : item.label }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: item.value })] }, item.label))
							]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
							className: "ar-content-card",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "ar-content-head",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t.raw }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
									onClick: () => void copyBody(),
									disabled: !active.body,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(CopyIcon, {}), copied ? t.copied : t.copy]
								})]
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", { children: active.body || active.summary })]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "ar-truth-note",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(ClockIcon, {}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
								t.loadedWindow,
								": ",
								startTime === null ? "—" : formatClock(startTime, t.live),
								" — ",
								endTime === null ? "—" : formatClock(endTime, t.live)
							] })]
						})
					] })
				})]
			})
		]
	});
}
/** Services required by the browser plugin. */
const inject = ["slots", "sessions"];
/** Add a native, session-scoped Replay tab to the conversation view ring. */
function apply(ctx) {
	ctx.effect(() => {
		const style = document.createElement("style");
		style.dataset.agentReplay = "true";
		style.textContent = STYLES;
		document.head.appendChild(style);
		return () => style.remove();
	}, "agent-replay: styles");
	ctx.slots.inject("conversation.view", () => ctx.slots.register({
		name: "conversation.view",
		id: "agent-replay",
		order: 20,
		label: () => COPY[language()].tab,
		inject: (sessionId) => ({ loadOlder: async () => {
			await ctx.sessions.binding(sessionId)?.session.loadOlder();
		} })
	}, ReplayView));
}

//#endregion
exports.apply = apply;
exports.inject = inject;
return module.exports; } });
//# sourceMappingURL=client.js.map
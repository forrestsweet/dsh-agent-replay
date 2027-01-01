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
const MAX_REPLAY_IMPORT_EVENTS = 5e3;
const MAX_REPLAY_IMPORT_TURNS = 500;
const MAX_FIELD_CHARS = 1e6;
const SNAPSHOT_KINDS = new Set([
	"user",
	"assistant",
	"tool",
	"command",
	"error"
]);
const SNAPSHOT_META_LABELS = new Set(["Turn", "Step"]);
function isRecord(value) {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}
function stringField(record, key, path) {
	const value = record[key];
	if (value === void 0 || value === null) return void 0;
	if (typeof value !== "string") throw new Error(`${path}.${key} must be a string`);
	if (value.length > MAX_FIELD_CHARS) throw new Error(`${path}.${key} is too large to import safely`);
	return value;
}
function numberField(record, key, path) {
	const value = record[key];
	if (value === void 0 || value === null) return void 0;
	if (typeof value !== "number" || !Number.isFinite(value)) throw new Error(`${path}.${key} must be a finite number`);
	return value;
}
function timeField(record, path) {
	return numberField(record, "time", path) ?? null;
}
function oneLine(value, fallback) {
	const text = value.replace(/\s+/g, " ").trim();
	if (!text) return fallback;
	return text.length > 100 ? `${text.slice(0, 100)}...` : text;
}
function prettyUnknown(value) {
	if (typeof value === "string") return value;
	if (value === void 0 || value === null) return "";
	try {
		return JSON.stringify(value, null, 2);
	} catch {
		return String(value);
	}
}
function snapshotMeta(record, path) {
	const raw = record.meta;
	if (raw === void 0) return [];
	if (!Array.isArray(raw)) throw new Error(`${path}.meta must be an array`);
	const meta = [];
	for (let index = 0; index < raw.length; index += 1) {
		const item = raw[index];
		const itemPath = `${path}.meta[${index}]`;
		if (!isRecord(item)) throw new Error(`${itemPath} must be an object`);
		const label = stringField(item, "label", itemPath);
		const value = stringField(item, "value", itemPath);
		if (label === void 0 || value === void 0) throw new Error(`${itemPath} needs label and value`);
		if (!SNAPSHOT_META_LABELS.has(label)) continue;
		if (label === "Turn" && !/^\d+$/.test(value.trim())) continue;
		if (label === "Step" && !/^\d+$/.test(value.trim())) continue;
		meta.push({
			label,
			value: value.trim()
		});
	}
	return meta;
}
function parseSnapshotEvent(value, index) {
	const path = `events[${index}]`;
	if (!isRecord(value)) throw new Error(`${path} must be an object`);
	const kind = stringField(value, "kind", path);
	if (kind === void 0 || !SNAPSHOT_KINDS.has(kind)) return null;
	if (value.live === true) return null;
	const title = stringField(value, "title", path);
	const summary = stringField(value, "summary", path);
	const body = stringField(value, "body", path);
	if (title === void 0 || summary === void 0 || body === void 0) throw new Error(`${path} needs kind, title, summary, and body strings`);
	const event = {
		kind,
		title,
		summary,
		body,
		meta: snapshotMeta(value, path),
		time: timeField(value, path)
	};
	const publicBody = stringField(value, "publicBody", path);
	if (publicBody !== void 0) event.publicBody = publicBody;
	const answerRole = stringField(value, "answerRole", path);
	if (answerRole === "final" || answerRole === "intermediate") event.answerRole = answerRole;
	const durationMs = numberField(value, "durationMs", path);
	if (durationMs !== void 0) {
		if (durationMs < 0) throw new Error(`${path}.durationMs must not be negative`);
		event.durationMs = durationMs;
	}
	const attachments = numberField(value, "attachments", path);
	if (attachments !== void 0) {
		if (!Number.isSafeInteger(attachments) || attachments < 0 || attachments > 1e3) throw new Error(`${path}.attachments must be an integer from 0 to 1000`);
		event.attachments = attachments;
	}
	return event;
}
function parseAgentSnapshot(record) {
	const rawEvents = record.events;
	if (!Array.isArray(rawEvents)) throw new Error("Agent Replay snapshot needs an events array");
	if (rawEvents.length > MAX_REPLAY_IMPORT_EVENTS) throw new Error(`Import is limited to ${MAX_REPLAY_IMPORT_EVENTS} events`);
	const events = [];
	let skipped = 0;
	for (let index = 0; index < rawEvents.length; index += 1) {
		const event = parseSnapshotEvent(rawEvents[index], index);
		if (event === null) skipped += 1;
		else events.push(event);
	}
	if (events.length === 0) throw new Error("No share-safe replay events were found in this snapshot");
	return {
		format: "agent-replay.v1",
		title: stringField(record, "title", "snapshot") ?? "",
		events,
		warnings: skipped === 0 ? [] : [`${skipped} non-public snapshot event(s) were ignored.`]
	};
}
function dshMeta(turn, step) {
	return step === void 0 ? [{
		label: "Turn",
		value: String(turn)
	}] : [{
		label: "Turn",
		value: String(turn)
	}, {
		label: "Step",
		value: String(step)
	}];
}
function errorDetails(record, path) {
	const raw = record.error;
	if (raw === void 0 || raw === null) return "";
	if (!isRecord(raw)) return prettyUnknown(raw);
	return [stringField(raw, "code", `${path}.error`), stringField(raw, "message", `${path}.error`)].filter(Boolean).join(": ");
}
function parseDshEvent(value, turn, index) {
	const path = `turn ${turn}.events[${index}]`;
	if (!isRecord(value)) throw new Error(`${path} must be an object`);
	const type = stringField(value, "type", path);
	if (type === void 0) throw new Error(`${path}.type must be a string`);
	const time = timeField(value, path);
	const stepValue = numberField(value, "step", path);
	const meta = dshMeta(turn, stepValue !== void 0 && Number.isSafeInteger(stepValue) && stepValue >= 0 ? stepValue : void 0);
	if (type === "user/message") {
		const text = stringField(value, "text", path) ?? "";
		if (!text.trim()) return null;
		return {
			kind: "user",
			title: "User message",
			summary: oneLine(text, "Message"),
			body: text,
			meta,
			time
		};
	}
	if (type === "assistant/message") {
		const text = stringField(value, "text", path) ?? "";
		if (!text.trim()) return null;
		return {
			kind: "assistant",
			title: "Assistant response",
			summary: oneLine(text, "Response"),
			body: text,
			publicBody: text,
			meta,
			time,
			answerRole: value.callsTools === true ? "intermediate" : "final"
		};
	}
	if (type === "tool/call") {
		const name$1 = stringField(value, "name", path) ?? "Tool call";
		const args = prettyUnknown(value.arguments);
		return {
			kind: "tool",
			title: name$1,
			summary: oneLine(args, "Tool call"),
			body: args ? `Arguments\n${args}` : "Arguments",
			meta,
			time
		};
	}
	if (type === "tool/result") {
		const result = stringField(value, "text", path) ?? "";
		const error = errorDetails(value, path);
		const isError = value.isError === true || Boolean(error);
		const body = [result && `Result\n${result}`, error && `Error\n${error}`].filter(Boolean).join("\n\n");
		return {
			kind: isError ? "error" : "tool",
			title: "Tool result",
			summary: oneLine(result || error, isError ? "Tool failed" : "Tool completed"),
			body,
			meta,
			time
		};
	}
	if (type === "llm/retry" || type === "llm/retry-started") {
		const retry = numberField(value, "retry", path);
		const delay = numberField(value, "delayMs", path);
		const error = errorDetails(value, path);
		const label = retry === void 0 ? "LLM retry" : `LLM retry #${retry}`;
		const facts = [delay === void 0 ? "" : `Delay: ${delay} ms`, error ? `Error: ${error}` : ""].filter(Boolean);
		return {
			kind: "error",
			title: label,
			summary: oneLine(error || facts.join(" · "), label),
			body: facts.join("\n"),
			meta,
			time
		};
	}
	if (type === "turn/end") {
		const reason = stringField(value, "reason", path);
		const error = errorDetails(value, path);
		if (!error) return null;
		return {
			kind: "error",
			title: reason ? `Turn ${reason}` : "Turn error",
			summary: oneLine(error, "Turn failed"),
			body: error,
			meta,
			time
		};
	}
	return null;
}
function parseDshTurnExport(record) {
	const rawTurns = record.turns;
	if (!Array.isArray(rawTurns)) throw new Error("DSH Turn Export JSON needs a turns array");
	if (rawTurns.length > MAX_REPLAY_IMPORT_TURNS) throw new Error(`Import is limited to ${MAX_REPLAY_IMPORT_TURNS} turns`);
	const events = [];
	let skipped = 0;
	let accepted = 0;
	for (let turnIndex = 0; turnIndex < rawTurns.length; turnIndex += 1) {
		const rawTurn = rawTurns[turnIndex];
		const turnPath = `turns[${turnIndex}]`;
		if (!isRecord(rawTurn)) throw new Error(`${turnPath} must be an object`);
		const turn = numberField(rawTurn, "turn", turnPath);
		if (turn === void 0 || !Number.isSafeInteger(turn) || turn < 0) throw new Error(`${turnPath}.turn must be a non-negative integer`);
		const rawEvents = rawTurn.events;
		if (!Array.isArray(rawEvents)) throw new Error(`${turnPath}.events must be an array`);
		for (let eventIndex = 0; eventIndex < rawEvents.length; eventIndex += 1) {
			accepted += 1;
			if (accepted > MAX_REPLAY_IMPORT_EVENTS) throw new Error(`Import is limited to ${MAX_REPLAY_IMPORT_EVENTS} events`);
			const event = parseDshEvent(rawEvents[eventIndex], turn, eventIndex);
			if (event === null) skipped += 1;
			else events.push(event);
		}
	}
	if (events.length === 0) throw new Error("No supported public or trace events were found in this export");
	const metadata = record.metadata;
	const metadataTitle = isRecord(metadata) ? stringField(metadata, "title", "metadata") : void 0;
	const warnings = skipped === 0 ? [] : [`${skipped} unsupported or empty event(s) were ignored.`];
	return {
		format: "dsh-turn-export.json",
		title: metadataTitle ?? "",
		events,
		warnings
	};
}
function parseReplayImport(value) {
	if (!isRecord(value)) throw new Error("Expected a JSON object from a supported export");
	if (value.format === "agent-replay/v1") return parseAgentSnapshot(value);
	if (Array.isArray(value.turns)) return parseDshTurnExport(value);
	throw new Error("Unsupported JSON. Use an Agent Replay snapshot or a dsh-turn-export JSON file.");
}
function parseReplayImportText(input) {
	if (new TextEncoder().encode(input).byteLength > MAX_REPLAY_IMPORT_BYTES) throw new Error(`Import is limited to ${MAX_REPLAY_IMPORT_BYTES / 1024 / 1024} MiB`);
	let value;
	try {
		value = JSON.parse(input);
	} catch (error) {
		const detail = error instanceof Error ? error.message : "invalid JSON";
		throw new Error(`Could not parse JSON: ${detail}`);
	}
	return parseReplayImport(value);
}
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
//#region src/studio/page.ts
const STUDIO_CSP = [
	"default-src 'none'",
	"base-uri 'none'",
	"connect-src 'none'",
	"font-src 'none'",
	"form-action 'none'",
	"frame-src 'self'",
	"img-src data:",
	"object-src 'none'",
	"script-src 'unsafe-inline'",
	"style-src 'unsafe-inline'",
	"worker-src 'none'"
].join("; ");
const STUDIO_CSS = String.raw`
:root{
  color-scheme:light;
  --paper:#ffffff;
  --canvas:#eef1f5;
  --band:#f7f8fa;
  --ink:#17202c;
  --muted:#596674;
  --faint:#7d8895;
  --line:#d8dee6;
  --line-soft:#e8ecf1;
  --blue:#245fc7;
  --blue-dark:#174a9f;
  --blue-soft:#e9f0fc;
  --green:#147653;
  --green-soft:#e5f3ec;
  --amber:#9a570a;
  --amber-soft:#fff0dc;
  --red:#b52d36;
  --red-soft:#fcebed;
  --shadow:0 12px 34px rgba(25,37,56,.08);
}
*{box-sizing:border-box}
html{min-width:320px;background:var(--canvas)}
body{
  min-height:100vh;margin:0;color:var(--ink);background:var(--canvas);
  font:14px/1.5 Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;
}
button,input,textarea{font:inherit}
button,a,input,textarea,summary{ -webkit-tap-highlight-color:transparent }
button:focus-visible,a:focus-visible,input:focus-visible,textarea:focus-visible,summary:focus-visible,.dropzone:focus-visible{
  outline:2px solid var(--blue);outline-offset:2px;
}
[hidden]{display:none!important}
.svg-sprite{position:absolute;width:0;height:0;overflow:hidden}
.icon{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}
.topbar{
  display:flex;align-items:center;justify-content:space-between;min-height:58px;padding:0 28px;
  border-bottom:1px solid var(--line);background:var(--paper);
}
.brand{display:flex;align-items:center;gap:10px;min-width:0}
.brand-mark{display:grid;place-items:center;width:30px;height:30px;border-radius:7px;color:#fff;background:var(--ink)}
.brand-mark .icon{width:18px;height:18px}
.brand-copy{display:flex;align-items:baseline;gap:7px;white-space:nowrap}
.brand-copy strong{font-size:15px;letter-spacing:-.01em}
.brand-copy span{padding-left:7px;border-left:1px solid var(--line);color:var(--muted);font-size:13px}
.top-actions{display:flex;align-items:center;gap:16px;font-size:13px}
.top-actions a{color:var(--muted);text-decoration:none}
.top-actions a:hover{color:var(--ink);text-decoration:underline;text-underline-offset:3px}
.local-badge{display:inline-flex;align-items:center;gap:6px;padding:4px 8px;border:1px solid #b8d9ca;border-radius:999px;color:var(--green);background:var(--green-soft);font-weight:600}
.local-badge .icon{width:13px;height:13px}
main{width:min(1480px,100%);margin:0 auto;padding:30px 28px 44px}
.intro{
  display:grid;grid-template-columns:minmax(0,1.2fr) minmax(300px,.8fr);align-items:end;gap:48px;
  padding:8px 2px 26px;
}
.eyebrow{margin:0 0 8px;color:var(--blue);font-size:11px;font-weight:750;letter-spacing:.12em}
.intro h1{margin:0;max-width:760px;font-size:38px;line-height:1.08;letter-spacing:-.035em}
.intro>p{max-width:570px;margin:0 0 3px;color:var(--muted);font-size:15px;line-height:1.65}
.workspace{
  display:grid;grid-template-columns:minmax(330px,390px) minmax(0,1fr);min-height:760px;
  border:1px solid var(--line);background:var(--paper);box-shadow:var(--shadow);
}
.controls{min-width:0;border-right:1px solid var(--line);background:var(--band)}
.control-section{padding:20px;border-bottom:1px solid var(--line)}
.control-section:last-child{border-bottom:0}
.section-head{display:flex;align-items:flex-start;gap:10px;margin-bottom:14px}
.step{display:grid;place-items:center;width:22px;height:22px;flex:none;margin-top:1px;border:1px solid #b8cae9;border-radius:50%;color:var(--blue);background:var(--blue-soft);font-size:11px;font-weight:750}
.section-head h2{margin:0;font-size:14px;line-height:1.35}
.section-head p{margin:3px 0 0;color:var(--muted);font-size:12px;line-height:1.5}
.dropzone{
  display:flex;align-items:center;justify-content:center;min-height:92px;padding:16px;gap:12px;
  border:1px dashed #9eabb9;background:var(--paper);cursor:pointer;text-align:left;
  transition:border-color 120ms ease,background-color 120ms ease;
}
.dropzone:hover,.dropzone.dragging{border-color:var(--blue);background:var(--blue-soft)}
.dropzone-icon{display:grid;place-items:center;width:34px;height:34px;flex:none;border:1px solid var(--line);background:var(--band);color:var(--blue)}
.dropzone strong,.dropzone span{display:block}
.dropzone strong{font-size:13px}
.dropzone span{margin-top:2px;color:var(--muted);font-size:11px;line-height:1.45}
.paste-drawer{margin-top:10px;border:1px solid var(--line);background:var(--paper)}
.paste-drawer summary{padding:8px 10px;color:var(--muted);cursor:pointer;font-size:12px}
.paste-drawer summary:hover{color:var(--ink)}
.paste-body{padding:0 10px 10px}
.paste-body textarea{
  display:block;width:100%;min-height:112px;resize:vertical;padding:9px 10px;border:1px solid var(--line);
  border-radius:0;color:var(--ink);background:#fbfcfd;font:11px/1.55 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
}
.paste-actions{display:flex;justify-content:flex-end;margin-top:8px}
.import-row{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:10px}
.source-meta{min-width:0;color:var(--faint);font-size:11px;text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.message{margin-top:12px;padding:9px 10px;border-left:3px solid var(--green);background:var(--green-soft);color:#174f3b;font-size:12px;line-height:1.45;overflow-wrap:anywhere}
.message[data-tone=error]{border-left-color:var(--red);background:var(--red-soft);color:var(--red)}
.message[data-tone=warn]{border-left-color:var(--amber);background:var(--amber-soft);color:var(--amber)}
.button{
  display:inline-flex;align-items:center;justify-content:center;min-height:34px;padding:0 12px;gap:7px;
  border:1px solid var(--line);border-radius:4px;color:var(--ink);background:var(--paper);cursor:pointer;
  font-size:12px;font-weight:650;white-space:nowrap;
}
.button:hover:not(:disabled){border-color:#aeb8c4;background:#fff}
.button:disabled{opacity:.45;cursor:not-allowed}
.button.primary{border-color:var(--blue);color:#fff;background:var(--blue)}
.button.primary:hover:not(:disabled){border-color:var(--blue-dark);background:var(--blue-dark)}
.button.quiet{border-color:transparent;background:transparent;color:var(--blue)}
.button.quiet:hover:not(:disabled){background:var(--blue-soft)}
.field{display:block}
.field>span,.field-label{display:block;margin-bottom:6px;color:var(--muted);font-size:12px;font-weight:600}
.text-input{
  width:100%;height:36px;padding:0 10px;border:1px solid var(--line);border-radius:0;
  color:var(--ink);background:var(--paper);font-size:13px;
}
.text-input::placeholder{color:#96a0ab}
.control-block{padding-top:15px;margin-top:15px;border-top:1px solid var(--line-soft)}
.toggle-actions{display:flex;align-items:center;flex-wrap:wrap;gap:5px}
.toggle-actions .button{min-height:28px;padding:0 8px;font-size:11px}
.selection-count{margin-left:auto;color:var(--faint);font-size:11px;white-space:nowrap}
.turn-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin-top:10px;max-height:160px;overflow:auto}
.turn-option{display:flex;align-items:flex-start;min-width:0;padding:7px 8px;gap:7px;border:1px solid var(--line);background:var(--paper);cursor:pointer}
.turn-option:has(input:checked){border-color:#aac1e8;background:var(--blue-soft)}
.turn-option input{width:14px;height:14px;flex:none;margin:1px 0 0;accent-color:var(--blue)}
.turn-option strong,.turn-option small{display:block}
.turn-option strong{font-size:11px;line-height:1.35}
.turn-option small{margin-top:2px;color:var(--muted);font-size:10px}
.toggle-list{display:grid;gap:8px;margin-top:10px}
.toggle{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:start;gap:8px;padding:8px 10px;border:1px solid var(--line);background:var(--paper);cursor:pointer}
.toggle input{width:15px;height:15px;margin:1px 0 0;accent-color:var(--blue)}
.toggle strong,.toggle small{display:block}
.toggle strong{font-size:12px}
.toggle small{margin-top:2px;color:var(--muted);font-size:10.5px;line-height:1.45}
.toggle:has(input:disabled){cursor:default;opacity:.58}
.facts{display:grid;grid-template-columns:1fr 1fr;margin-top:12px;border:1px solid var(--line);background:var(--paper)}
.fact{padding:9px 10px;border-right:1px solid var(--line)}
.fact:last-child{border-right:0}
.fact span,.fact strong{display:block}
.fact span{color:var(--faint);font-size:10px;font-weight:600;text-transform:uppercase;letter-spacing:.06em}
.fact strong{margin-top:2px;font-size:13px;font-variant-numeric:tabular-nums}
.export-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.export-actions .button{min-height:38px}
.export-actions .wide{grid-column:1/-1}
.snapshot-row{grid-column:1/-1;padding-top:8px;border-top:1px solid var(--line-soft)}
.snapshot-row .button{width:100%}
.preview{display:flex;flex-direction:column;min-width:0;min-height:0;background:var(--paper)}
.preview-head{display:flex;align-items:flex-start;justify-content:space-between;gap:20px;padding:20px 22px 15px}
.preview-head h2{margin:0;font-size:16px;line-height:1.35}
.preview-head p{margin:3px 0 0;color:var(--muted);font-size:12px}
.preview-counts{text-align:right;color:var(--faint);font-size:11px;line-height:1.5;white-space:nowrap}
.preview-counts strong{display:block;color:var(--ink);font-size:13px}
.tabs{display:flex;min-height:38px;padding:0 22px;gap:2px;border-top:1px solid var(--line);border-bottom:1px solid var(--line);background:var(--band)}
.tab{display:inline-flex;align-items:center;padding:0 12px;border:0;border-bottom:2px solid transparent;color:var(--muted);background:transparent;cursor:pointer;font-size:12px;font-weight:650}
.tab:hover{color:var(--ink)}
.tab[aria-selected=true]{border-bottom-color:var(--blue);color:var(--blue);background:var(--paper)}
.preview-stage{position:relative;flex:1;min-height:610px;padding:18px 22px;background:#edf0f4;overflow:hidden}
.empty-preview{display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;min-height:520px;padding:24px;border:1px dashed #aeb8c3;color:var(--muted);background:rgba(255,255,255,.62);text-align:center}
.empty-preview-icon{display:grid;place-items:center;width:42px;height:42px;margin-bottom:12px;border:1px solid var(--line);background:var(--paper);color:var(--blue)}
.empty-preview strong{color:var(--ink);font-size:14px}
.empty-preview p{max-width:440px;margin:5px 0 0;font-size:12px;line-height:1.55}
.html-preview{display:block;width:100%;height:100%;min-height:574px;border:1px solid #bdc6d1;background:#fff;box-shadow:0 8px 24px rgba(28,40,58,.1)}
.markdown-preview{
  width:100%;height:100%;min-height:574px;max-height:760px;margin:0;padding:18px;overflow:auto;
  border:1px solid #bdc6d1;color:#202a36;background:#fff;box-shadow:0 8px 24px rgba(28,40,58,.1);
  white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.65 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
}
.preview-foot{display:flex;align-items:center;justify-content:space-between;gap:16px;min-height:40px;padding:0 22px;border-top:1px solid var(--line);color:var(--faint);font-size:11px}
.preview-foot span:last-child{text-align:right}
.page-foot{display:flex;align-items:flex-start;justify-content:space-between;gap:30px;padding:16px 2px 0;color:var(--muted);font-size:11px;line-height:1.6}
.page-foot p{max-width:860px;margin:0}
.page-foot a{color:var(--muted);text-decoration:underline;text-underline-offset:3px}
.page-foot a:hover{color:var(--ink)}
@media(max-width:1040px){
  .intro{grid-template-columns:1fr;gap:12px}
  .workspace{grid-template-columns:minmax(310px,360px) minmax(0,1fr)}
  .preview-stage{padding:14px}
}
@media(max-width:820px){
  .topbar{padding:0 18px}
  main{padding:22px 18px 34px}
  .workspace{grid-template-columns:1fr}
  .controls{border-right:0;border-bottom:1px solid var(--line)}
  .preview-stage{min-height:520px}
  .html-preview,.markdown-preview{min-height:480px}
}
@media(max-width:560px){
  .topbar{min-height:54px;padding:0 14px}
  .brand-copy span{display:none}
  .top-actions{gap:10px}
  .local-badge{padding:4px 6px;font-size:11px}
  .top-actions>a:first-of-type{display:none}
  main{padding:18px 12px 28px}
  .intro{padding:2px 2px 18px}
  .intro h1{font-size:30px;line-height:1.1}
  .intro>p{font-size:14px}
  .control-section,.preview-head{padding:16px}
  .preview-counts{display:none}
  .tabs{padding:0 10px}
  .preview-stage{min-height:440px;padding:10px}
  .empty-preview,.html-preview,.markdown-preview{min-height:410px}
  .preview-foot{display:block;padding:9px 12px}
  .preview-foot span{display:block}
  .preview-foot span:last-child{margin-top:2px;text-align:left}
  .page-foot{display:block}
  .page-foot a{display:inline-block;margin-top:6px}
  .export-actions{grid-template-columns:1fr}
  .export-actions .wide{grid-column:auto}
  .snapshot-row{grid-column:auto}
}
@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important;transition:none!important}}
`;
const STUDIO_MARKUP = String.raw`
<svg class="svg-sprite" aria-hidden="true">
  <symbol id="i-logo" viewBox="0 0 24 24"><path d="M5 6h14v3h-8v3h7v3h-7v5H5z"/></symbol>
  <symbol id="i-shield" viewBox="0 0 24 24"><path d="M20 13c0 5-3.5 7.5-7.7 9a1 1 0 0 1-.6 0C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.2-2.7a1 1 0 0 1 1.6 0C14.5 3.8 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/></symbol>
  <symbol id="i-upload" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/></symbol>
  <symbol id="i-eye" viewBox="0 0 24 24"><path d="M2.1 12a10.9 10.9 0 0 1 19.8 0 10.9 10.9 0 0 1-19.8 0"/><circle cx="12" cy="12" r="3"/></symbol>
  <symbol id="i-copy" viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></symbol>
  <symbol id="i-download" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/></symbol>
  <symbol id="i-code" viewBox="0 0 24 24"><path d="m16 18 6-6-6-6"/><path d="m8 6-6 6 6 6"/></symbol>
  <symbol id="i-file" viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8"/><path d="M8 17h6"/></symbol>
</svg>
<header class="topbar">
  <div class="brand">
    <span class="brand-mark"><svg class="icon"><use href="#i-logo"></use></svg></span>
    <span class="brand-copy"><strong>Agent Replay</strong><span>Studio</span></span>
  </div>
  <nav class="top-actions" aria-label="Project links">
    <span class="local-badge"><svg class="icon"><use href="#i-shield"></use></svg>Local only</span>
    <a href="./">Synthetic demo</a>
    <a href="https://github.com/forrestsweet/dsh-agent-replay" rel="noopener noreferrer">GitHub</a>
  </nav>
</header>
<main>
  <section class="intro">
    <div>
      <p class="eyebrow">PRIVACY-FIRST SHARE WORKFLOW</p>
      <h1>Turn an agent transcript into a safer share file.</h1>
    </div>
    <p>Load a snapshot or dsh-turn-export JSON. Pick turns, inspect the exact sanitized result, and download HTML, Markdown, or a reopenable snapshot. Processing stays in this browser tab.</p>
  </section>

  <div class="workspace">
    <aside class="controls" aria-label="Import and export settings">
      <section class="control-section">
        <div class="section-head">
          <span class="step">1</span>
          <div><h2>Load transcript</h2><p>Open a local JSON file, paste one, or try the synthetic sample.</p></div>
        </div>
        <div id="dropZone" class="dropzone" role="button" tabindex="0">
          <span class="dropzone-icon"><svg class="icon"><use href="#i-upload"></use></svg></span>
          <span><strong>Drop a JSON file here</strong><span>or choose a file from this device</span></span>
          <input id="fileInput" type="file" accept=".json,application/json" hidden>
        </div>
        <details class="paste-drawer">
          <summary>Paste JSON instead</summary>
          <div class="paste-body">
            <textarea id="pasteInput" spellcheck="false" placeholder="Paste an Agent Replay snapshot or dsh-turn-export JSON"></textarea>
            <div class="paste-actions"><button id="pasteButton" class="button quiet" type="button">Load pasted JSON</button></div>
          </div>
        </details>
        <div class="import-row">
          <button id="sampleButton" class="button" type="button">Load synthetic sample</button>
          <span id="sourceMeta" class="source-meta">No file loaded</span>
        </div>
        <div id="message" class="message" role="status" aria-live="polite" hidden></div>
      </section>

      <section class="control-section">
        <div class="section-head">
          <span class="step">2</span>
          <div><h2>Choose what leaves the browser</h2><p>The latest turn is selected first. Trace data and attachment markers stay off until you opt in.</p></div>
        </div>
        <label class="field">
          <span>Share title</span>
          <input id="titleInput" class="text-input" type="text" maxlength="200" disabled placeholder="Agent Replay">
        </label>
        <div class="control-block">
          <span class="field-label">Turns</span>
          <div class="toggle-actions">
            <button id="latestButton" class="button" type="button" disabled>Latest</button>
            <button id="allButton" class="button" type="button" disabled>All</button>
            <button id="clearButton" class="button" type="button" disabled>Clear</button>
            <span id="selectionCount" class="selection-count">0 selected</span>
          </div>
          <div id="turnList" class="turn-list"></div>
        </div>
        <div class="toggle-list">
          <label class="toggle">
            <input id="traceToggle" type="checkbox" disabled>
            <span><strong>Include tool, command, and error trace</strong><small>Opt in only when those intermediate details are safe to share.</small></span>
          </label>
          <label class="toggle">
            <input id="attachmentToggle" type="checkbox" disabled>
            <span><strong>Keep attachment placeholders</strong><small id="attachmentHint">No attachment markers are loaded. Attachment bytes are never read or embedded.</small></span>
          </label>
        </div>
        <div class="facts" aria-label="Export summary">
          <div class="fact"><span>Included</span><strong id="includedCount">0 events</strong></div>
          <div class="fact"><span>Redactions</span><strong id="redactionCount">0 applied</strong></div>
        </div>
      </section>

      <section class="control-section">
        <div class="section-head">
          <span class="step">3</span>
          <div><h2>Review and export</h2><p>The preview matches the generated files exactly. Check paths, links, and names before publishing.</p></div>
        </div>
        <div class="export-actions">
          <button id="downloadHtml" class="button primary" type="button" disabled><svg class="icon"><use href="#i-download"></use></svg>HTML</button>
          <button id="downloadMarkdown" class="button" type="button" disabled><svg class="icon"><use href="#i-code"></use></svg>Markdown</button>
          <button id="copyMarkdown" class="button wide" type="button" disabled><svg class="icon"><use href="#i-copy"></use></svg><span id="copyLabel">Copy Markdown</span></button>
          <div class="snapshot-row">
            <button id="downloadSnapshot" class="button" type="button" disabled><svg class="icon"><use href="#i-file"></use></svg>Export reopenable snapshot JSON</button>
          </div>
        </div>
      </section>
    </aside>

    <section class="preview" aria-label="Final export preview">
      <header class="preview-head">
        <div><h2 id="previewTitle">Final export preview</h2><p id="previewHint">Load a transcript to inspect what will leave this browser.</p></div>
        <div class="preview-counts"><strong id="previewEvents">0 events</strong><span id="previewTurns">0 turns selected</span></div>
      </header>
      <div class="tabs" role="tablist" aria-label="Preview format">
        <button id="htmlTab" class="tab" type="button" role="tab" aria-selected="true" aria-controls="htmlPreview">HTML replay</button>
        <button id="markdownTab" class="tab" type="button" role="tab" aria-selected="false" aria-controls="markdownPreview">Markdown</button>
      </div>
      <div class="preview-stage">
        <div id="emptyPreview" class="empty-preview">
          <span class="empty-preview-icon"><svg class="icon"><use href="#i-eye"></use></svg></span>
          <strong>Nothing loaded yet</strong>
          <p>Load an Agent Replay snapshot or a dsh-turn-export JSON file. You can also paste JSON or open the synthetic sample without downloading anything.</p>
        </div>
        <iframe id="htmlPreview" class="html-preview" sandbox="allow-scripts" referrerpolicy="no-referrer" title="Interactive HTML replay preview" hidden></iframe>
        <pre id="markdownPreview" class="markdown-preview" tabindex="0" hidden></pre>
      </div>
      <footer class="preview-foot">
        <span>System context, live events, hidden reasoning, and unselected turns are omitted.</span>
        <span>No uploads. No network APIs. Review before sharing.</span>
      </footer>
    </section>
  </div>

  <footer class="page-foot">
    <p>Agent Replay and this Studio were built with Codex (OpenAI) assistance. This page does not disguise automated output as human writing. Redaction is a safety net, not a guarantee, so review every file before publishing.</p>
    <a href="https://github.com/forrestsweet/dsh-agent-replay" rel="noopener noreferrer">Source and privacy model</a>
  </footer>
</main>
`;
function inlineScript(source) {
	return source.replace(/<\/script/gi, "<\\u002fscript").replace(/<!--/g, "<\\u0021--");
}
function studioHtml(bundle) {
	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${STUDIO_CSP}">
<meta name="referrer" content="no-referrer">
<meta name="generator" content="Agent Replay Studio; built with Codex (OpenAI) assistance">
<meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%2317202c'/%3E%3Cpath d='M9 9h14v3H12v3h9v3h-9v5H9z' fill='white'/%3E%3C/svg%3E">
<title>Agent Replay Studio - local transcript redaction and export</title>
<style>${STUDIO_CSS}</style>
</head>
<body>
${STUDIO_MARKUP}
<script>${inlineScript(bundle)}<\/script>
</body>
</html>
`;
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
//#region src/index.ts
/** DeepSeek Harness host half for the Agent Replay browser plugin. */
const name = "dsh-agent-replay";
/** Add a visible, escaped notice to a standalone replay, such as a synthetic-demo disclosure. */
function shareHtmlWithNotice(title, events, notice, link) {
	const html = shareHtml(title, events);
	const marker = "<div class=\"overview\">";
	const banner = `<div role="note" style="flex:none;padding:7px 12px;border-bottom:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-secondary);white-space:normal;overflow-wrap:anywhere">${escapeHtml(notice)}` + (link === void 0 ? "" : ` <a href="${escapeHtml(link.href)}" style="color:var(--dsw-alias-brand);font-weight:600;text-underline-offset:2px">${escapeHtml(link.label)}</a>`) + "</div>";
	return html.replace(marker, `${banner}${marker}`);
}
/** The first release is browser-only; the host entry participates in bundle discovery. */
function apply() {}

//#endregion
export { MAX_REPLAY_IMPORT_BYTES, MAX_REPLAY_IMPORT_EVENTS, MAX_REPLAY_IMPORT_TURNS, apply, defaultReplayTurns, escapeHtml, getReplayTurn, inferReplayTurns, listReplayTurns, name, parseReplayImport, parseReplayImportText, prepareReplayExport, redactText, replayTurnKey, sanitizeReplayEvents, selectReplayEvents, serializeReplaySnapshot, shareHtml, shareHtmlWithNotice, studioHtml, suggestReplayTitle, transcriptMarkdown };
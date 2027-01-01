(function() {


//#region src/privacy.ts
	const TRACE_KINDS = new Set([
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
	/** List public-eligible turns without exposing system or live events in the choice list. */
	function listReplayTurns(events$1) {
		const groups = /* @__PURE__ */ new Map();
		for (const event of events$1) {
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
	function defaultReplayTurns(events$1) {
		const turns$1 = listReplayTurns(events$1);
		if (turns$1.length === 0) return [];
		const numeric = turns$1.filter((group) => group.turn !== null);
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
	function selectReplayEvents(events$1, options) {
		const selectedTurns$1 = new Set(options.turns);
		const transform = options.includeAttachments ? (value) => value : stripAttachmentPlaceholders;
		const candidates = events$1.filter((event) => event.kind !== "system" && !event.live && selectedTurns$1.has(getReplayTurn(event)));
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
	function suggestReplayTitle(events$1, options, fallback) {
		return selectReplayEvents(events$1, options).events.find((event) => event.kind === "user")?.summary.trim() || fallback;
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
		const events$1 = [];
		let skipped = 0;
		for (let index = 0; index < rawEvents.length; index += 1) {
			const event = parseSnapshotEvent(rawEvents[index], index);
			if (event === null) skipped += 1;
			else events$1.push(event);
		}
		if (events$1.length === 0) throw new Error("No share-safe replay events were found in this snapshot");
		return {
			format: "agent-replay.v1",
			title: stringField(record, "title", "snapshot") ?? "",
			events: events$1,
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
			const name = stringField(value, "name", path) ?? "Tool call";
			const args = prettyUnknown(value.arguments);
			return {
				kind: "tool",
				title: name,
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
		const events$1 = [];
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
				else events$1.push(event);
			}
		}
		if (events$1.length === 0) throw new Error("No supported public or trace events were found in this export");
		const metadata = record.metadata;
		const metadataTitle = isRecord(metadata) ? stringField(metadata, "title", "metadata") : void 0;
		const warnings = skipped === 0 ? [] : [`${skipped} unsupported or empty event(s) were ignored.`];
		return {
			format: "dsh-turn-export.json",
			title: metadataTitle ?? "",
			events: events$1,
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
	function serializeReplaySnapshot(title, events$1) {
		const safeEvents = events$1.map(safeSnapshotEvent).filter((event) => event !== null);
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
	function transcriptMarkdown(title, events$1) {
		const sections = [
			"# Agent Replay transcript",
			"",
			"## Shared title",
			"",
			fencedText(title),
			"",
			`- Included events: ${events$1.length}`,
			"- Privacy: system context, live events, hidden reasoning, and unselected turns are omitted.",
			""
		];
		for (const event of events$1) {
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
	function prepareReplayExport(title, events$1, options) {
		const safeTitle = redactText(title);
		const selected = selectReplayEvents(events$1, options);
		return {
			title: safeTitle.value,
			events: selected.events,
			redactions: safeTitle.count + selected.redactions,
			markdown: transcriptMarkdown(safeTitle.value, selected.events)
		};
	}
	function shareHtmlBase(title, events$1) {
		const safeTitle = escapeHtml(title);
		return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${SHARE_CSP}"><meta name="referrer" content="no-referrer"><meta name="generator" content="Agent Replay; built with Codex (OpenAI) assistance"><link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%234176e6'/%3E%3Cpath d='M9 9h14v3H12v3h9v3h-9v5H9z' fill='white'/%3E%3C/svg%3E"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safeTitle}</title><style>
:root{color-scheme:light;--dsw-alias-bg-layer-1:#fff;--dsw-alias-bg-layer-2:#fff;--dsw-alias-bg-module-platform:#f5f6f7;--dsw-specific-sidebar-fill:#f9fafb;--dsw-alias-border-l1:rgba(0,0,0,.04);--dsw-alias-border-l2:rgba(0,0,0,.1);--dsw-alias-label-primary:#0f1115;--dsw-alias-label-secondary:#61666b;--dsw-alias-label-tertiary:#81858c;--dsw-alias-label-caption:#adb2b8;--dsw-alias-interactive-bg-hover:rgba(38,49,72,.06);--dsw-alias-interactive-bg-active:rgba(38,49,72,.1);--dsw-alias-brand:#4176e6;--dsw-alias-warn:#dd8629;--dsw-alias-error:#ec1313;--dsw-code:#fafafa}
@media(prefers-color-scheme:dark){:root{color-scheme:dark;--dsw-alias-bg-layer-1:#232324;--dsw-alias-bg-layer-2:#2c2c2e;--dsw-alias-bg-module-platform:#353638;--dsw-specific-sidebar-fill:#1b1b1c;--dsw-alias-border-l1:rgba(255,255,255,.06);--dsw-alias-border-l2:rgba(255,255,255,.12);--dsw-alias-label-primary:#f9fafb;--dsw-alias-label-secondary:#cfd3d6;--dsw-alias-label-tertiary:#adb2b8;--dsw-alias-label-caption:#81858c;--dsw-alias-interactive-bg-hover:rgba(255,255,255,.08);--dsw-alias-interactive-bg-active:rgba(255,255,255,.14);--dsw-alias-brand:#5686fe;--dsw-alias-warn:#dd8629;--dsw-alias-error:#f25a5a;--dsw-code:#1b1b1c}}
*{box-sizing:border-box}html,body{height:100%}body{margin:0;overflow:hidden;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1);font:12px/18px Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}.root{display:flex;flex-direction:column;height:100%}.toolbar{display:flex;align-items:center;height:32px;flex:none;padding:0 6px;gap:6px;border-bottom:1px solid var(--dsw-alias-border-l2)}.toolbar strong{padding:0 5px;font-weight:500}.toolbar button{display:inline-flex;align-items:center;height:20px;padding:0 7px;border:0;border-radius:3px;color:var(--dsw-alias-label-tertiary);background:transparent;cursor:pointer;font:inherit}.toolbar button:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover)}.toolbar .count{margin-left:auto;color:var(--dsw-alias-label-tertiary)}.overview{display:grid;grid-template-columns:46px 1fr;height:72px;flex:none;border-bottom:1px solid var(--dsw-alias-border-l2);background:var(--dsw-specific-sidebar-fill)}.lanes{display:grid;grid-template-rows:repeat(3,1fr);align-items:center;padding-left:8px;color:var(--dsw-alias-label-caption);font-size:10px}.timeline{display:grid;grid-template-rows:repeat(3,1fr);padding:5px 8px 5px 0;gap:2px}.lane{display:flex;align-items:center;gap:2px;min-width:0}.block{height:8px;min-width:3px;flex:1;border-radius:1px;background:var(--dsw-alias-label-caption);opacity:.8}.block[data-kind=user]{background:var(--dsw-alias-brand)}.block[data-kind=assistant]{height:10px;background:var(--dsw-alias-brand)}.block[data-kind=tool]{background:var(--dsw-alias-warn)}.block[data-kind=error]{background:var(--dsw-alias-error)}.split{display:flex;flex:1;min-height:0}.tablePane{width:54%;min-width:320px;overflow:auto;border-right:1px solid var(--dsw-alias-border-l2)}table{width:100%;border-spacing:0;table-layout:fixed}th{position:sticky;top:0;z-index:1;height:30px;padding:0 8px;border-bottom:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-tertiary);background:var(--dsw-specific-sidebar-fill);font-weight:500;text-align:left}th:first-child{width:104px;text-align:right}td{height:30px;padding:0 8px;border-bottom:1px solid var(--dsw-alias-border-l1);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}tr{cursor:default}tbody tr:hover{background:var(--dsw-alias-interactive-bg-hover)}tbody tr.active{background:var(--dsw-alias-interactive-bg-active)}tbody tr.active td:first-child{box-shadow:inset 3px 0 var(--dsw-alias-brand)}.kind{display:inline-flex;align-items:center;height:19px;padding:0 5px;border-radius:4px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-module-platform);font-size:10px;font-weight:650;letter-spacing:.035em}.kind[data-kind=user],.kind[data-kind=assistant]{color:var(--dsw-alias-brand)}.kind[data-kind=tool]{color:var(--dsw-alias-warn)}.kind[data-kind=error]{color:var(--dsw-alias-error)}.seq{color:var(--dsw-alias-label-caption);font-variant-numeric:tabular-nums}.details{display:flex;flex:1;flex-direction:column;min-width:0;overflow:auto}.detailsHeader{padding:14px 16px;border-bottom:1px solid var(--dsw-alias-border-l2);background:var(--dsw-specific-sidebar-fill)}.detailsHeader span{color:var(--dsw-alias-label-tertiary)}.detailsHeader h2{margin:3px 0 0;font-size:14px;line-height:20px}.detailsHeader p{margin:4px 0 0;color:var(--dsw-alias-label-secondary)}.facts{display:grid;grid-template-columns:repeat(3,1fr);border-bottom:1px solid var(--dsw-alias-border-l2)}.fact{padding:9px 12px;border-right:1px solid var(--dsw-alias-border-l2)}.fact span,.fact strong{display:block}.fact span{color:var(--dsw-alias-label-tertiary)}.fact strong{margin-top:2px;font-weight:500}.payloadHead{height:30px;padding:6px 12px;border-bottom:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-tertiary);background:var(--dsw-specific-sidebar-fill)}pre{flex:1;min-height:180px;margin:0;padding:12px;overflow:auto;color:var(--dsw-alias-label-primary);background:var(--dsw-code);white-space:pre-wrap;word-break:break-word;font:12px/19px ui-monospace,SFMono-Regular,Menlo,monospace}@media(max-width:700px){.overview{display:none}.split{overflow:auto;flex-direction:column}.tablePane{width:100%;height:48%;min-width:0;border-right:0;border-bottom:1px solid var(--dsw-alias-border-l2)}.details{min-height:52%}}
</style></head><body><main class="root"><div class="toolbar"><strong>${safeTitle}</strong><button id="play">▶ Replay</button><span class="count" id="count"></span></div><div class="overview"><div class="lanes"><span>Input</span><span>Model</span><span>Tools</span></div><div class="timeline"><div class="lane" id="inputLane"></div><div class="lane" id="modelLane"></div><div class="lane" id="toolLane"></div></div></div><div class="split"><div class="tablePane"><table><thead><tr><th>Event</th><th>Content</th><th>Time</th></tr></thead><tbody id="rows"></tbody></table></div><section class="details"><header class="detailsHeader"><span id="kind"></span><h2 id="title"></h2><p id="summary"></p></header><div class="facts"><div class="fact"><span>Sequence</span><strong id="sequence"></strong></div><div class="fact"><span>Time</span><strong id="time"></strong></div><div class="fact"><span>Duration</span><strong id="duration"></strong></div></div><div class="payloadHead">Recorded content</div><pre id="body"></pre></section></div></main><script>const events=${JSON.stringify(events$1.map((event) => ({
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
	function shareHtml(title, events$1) {
		return shareHtmlBase(title, events$1).replace("</style>", `.toolbar strong{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.toolbar button,.toolbar .count{white-space:nowrap}</style>`).replace("<button id=\"play\">", `<span role="note" aria-label="Built with Codex (OpenAI) assistance" style="flex:none;padding:1px 5px;border:1px solid var(--dsw-alias-border-l2);border-radius:3px;color:var(--dsw-alias-label-secondary);font-size:10px;white-space:nowrap">AI-assisted</span><button id="play">`);
	}

//#endregion
//#region src/studio/main.ts
	const SAMPLE_TEXT = JSON.stringify({
		format: "agent-replay/v1",
		generatedBy: "Synthetic Studio sample; no real session data",
		title: "SYNTHETIC SAMPLE - release checklist",
		events: [
			{
				kind: "system",
				title: "Private context",
				summary: "This synthetic system event must be omitted.",
				body: "SYNTHETIC_PRIVATE_CONTEXT",
				meta: [],
				time: 17987664e5
			},
			{
				kind: "user",
				title: "User message",
				summary: "Inspect a synthetic release folder and its checklist.",
				body: "Inspect /Users/demo-operator/demo-repo/release with token=demo-fixture-not-a-secret.",
				meta: [{
					label: "Turn",
					value: "1"
				}],
				time: 1798766401e3
			},
			{
				kind: "assistant",
				title: "Assistant response",
				summary: "I will inspect the synthetic checklist.",
				body: "I will inspect the synthetic checklist with the available tool.",
				meta: [{
					label: "Turn",
					value: "1"
				}, {
					label: "Step",
					value: "1"
				}],
				answerRole: "intermediate",
				time: 1798766402e3
			},
			{
				kind: "tool",
				title: "read_file",
				summary: "Read the synthetic release checklist.",
				body: "Arguments\n{\"path\":\"/Users/demo-operator/demo-repo/checklist.md\"}\n\nResult\n3 checks passed; 1 note is missing.",
				meta: [{
					label: "Turn",
					value: "1"
				}, {
					label: "Step",
					value: "1"
				}],
				time: 1798766403e3
			},
			{
				kind: "assistant",
				title: "Assistant response",
				summary: "The synthetic checklist has one missing release note.",
				body: "The synthetic checklist has one missing release note. Add it before publishing.",
				meta: [{
					label: "Turn",
					value: "1"
				}, {
					label: "Step",
					value: "2"
				}],
				answerRole: "final",
				time: 1798766404e3
			},
			{
				kind: "user",
				title: "User message",
				summary: "Draft a short handoff for the synthetic release.",
				body: "Draft a short handoff for the synthetic release.\n\n[Image attachment]",
				meta: [{
					label: "Turn",
					value: "2"
				}],
				attachments: 1,
				time: 1798766405e3
			},
			{
				kind: "tool",
				title: "search_files",
				summary: "Find the synthetic release note.",
				body: "Arguments\n{\"query\":\"release-note\"}\n\nResult\nNo matching synthetic file.",
				meta: [{
					label: "Turn",
					value: "2"
				}, {
					label: "Step",
					value: "1"
				}],
				time: 1798766406e3
			},
			{
				kind: "assistant",
				title: "Assistant response",
				summary: "Include the release owner, checks, and one unresolved note.",
				body: "Include the release owner, the three completed checks, and the one unresolved release note. Keep it in /Users/demo-operator/demo-repo/handoff.md.",
				meta: [{
					label: "Turn",
					value: "2"
				}, {
					label: "Step",
					value: "2"
				}],
				answerRole: "final",
				time: 1798766407e3
			}
		]
	});
	let imported = null;
	let events = [];
	let turns = [];
	let selectedTurns = [];
	let shareTitle = "";
	let includeTrace = false;
	let includeAttachments = false;
	let previewMode = "html";
	let lastHtmlKey = "";
	let copyTimer;
	function element(id) {
		const node = document.getElementById(id);
		if (node === null) throw new Error(`Studio is missing required element #${id}`);
		return node;
	}
	const dropZone = element("dropZone");
	const fileInput = element("fileInput");
	const pasteInput = element("pasteInput");
	const pasteButton = element("pasteButton");
	const sampleButton = element("sampleButton");
	const sourceMeta = element("sourceMeta");
	const message = element("message");
	const titleInput = element("titleInput");
	const latestButton = element("latestButton");
	const allButton = element("allButton");
	const clearButton = element("clearButton");
	const selectionCount = element("selectionCount");
	const turnList = element("turnList");
	const traceToggle = element("traceToggle");
	const attachmentToggle = element("attachmentToggle");
	const attachmentHint = element("attachmentHint");
	const includedCount = element("includedCount");
	const redactionCount = element("redactionCount");
	const downloadHtml = element("downloadHtml");
	const downloadMarkdown = element("downloadMarkdown");
	const copyMarkdown = element("copyMarkdown");
	const copyLabel = element("copyLabel");
	const downloadSnapshot = element("downloadSnapshot");
	const previewTitle = element("previewTitle");
	const previewHint = element("previewHint");
	const previewEvents = element("previewEvents");
	const previewTurns = element("previewTurns");
	const htmlTab = element("htmlTab");
	const markdownTab = element("markdownTab");
	const emptyPreview = element("emptyPreview");
	const htmlPreview = element("htmlPreview");
	const markdownPreview = element("markdownPreview");
	function errorText(error) {
		return error instanceof Error ? error.message : String(error);
	}
	function plural(count, singular) {
		return `${count} ${singular}${count === 1 ? "" : "s"}`;
	}
	function setMessage(text, tone) {
		message.textContent = text;
		message.dataset.tone = tone;
		message.hidden = false;
	}
	function attachmentMarkerCount() {
		const selected = new Set(selectedTurns);
		return events.filter((event) => event.kind !== "system" && !event.live && selected.has(getReplayTurn(event)) && (event.kind === "user" || includeTrace && (event.kind === "tool" || event.kind === "command" || event.kind === "error"))).reduce((total, event) => total + (event.attachments ?? 0), 0);
	}
	function applyImport(result, source) {
		imported = result;
		events = result.events;
		turns = listReplayTurns(events);
		selectedTurns = defaultReplayTurns(events);
		shareTitle = "";
		includeTrace = false;
		includeAttachments = false;
		lastHtmlKey = "";
		sourceMeta.textContent = `${source} - ${result.format} - ${plural(events.length, "event")}`;
		if (result.warnings.length > 0) setMessage(`${result.warnings.join(" ")} Review the loaded events before exporting.`, "warn");
		else setMessage(`Loaded ${plural(events.length, "event")} from ${source}. Everything remains in this tab.`, "success");
		render();
	}
	function loadText(text, source) {
		try {
			applyImport(parseReplayImportText(text), source);
		} catch (error) {
			setMessage(errorText(error), "error");
		}
	}
	async function readFile(file) {
		if (file.size > MAX_REPLAY_IMPORT_BYTES) {
			setMessage(`Import is limited to ${MAX_REPLAY_IMPORT_BYTES / 1024 / 1024} MiB. This file is too large.`, "error");
			return;
		}
		try {
			loadText(await file.text(), file.name || "Local file");
		} catch (error) {
			setMessage(`Could not read that file: ${errorText(error)}`, "error");
		} finally {
			fileInput.value = "";
		}
	}
	function toggleTurn(turn) {
		selectedTurns = selectedTurns.includes(turn) ? selectedTurns.filter((item) => item !== turn) : [...selectedTurns, turn];
		render();
	}
	function setPreviewMode(mode) {
		previewMode = mode;
		render();
	}
	function renderTurnList() {
		turnList.replaceChildren();
		for (const group of turns) {
			const label = document.createElement("label");
			label.className = "turn-option";
			const checkbox = document.createElement("input");
			checkbox.type = "checkbox";
			checkbox.checked = selectedTurns.includes(group.turn);
			checkbox.addEventListener("change", () => toggleTurn(group.turn));
			const copy = document.createElement("span");
			const name = document.createElement("strong");
			name.textContent = group.turn === null ? "No turn metadata" : `Turn ${group.turn}`;
			const count = document.createElement("small");
			count.textContent = plural(group.events.length, "event");
			copy.append(name, count);
			label.append(checkbox, copy);
			turnList.append(label);
		}
	}
	function encodedFileBase(title) {
		return title.replace(/[^a-z0-9\u4e00-\u9fff]+/gi, "-").replace(/^-|-$/g, "") || "agent-replay";
	}
	function download(name, mime, content) {
		const blob = new Blob([content], { type: `${mime};charset=utf-8` });
		const href = URL.createObjectURL(blob);
		const anchor = document.createElement("a");
		anchor.href = href;
		anchor.download = name;
		anchor.click();
		window.setTimeout(() => URL.revokeObjectURL(href), 1e3);
	}
	async function copyText(text) {
		try {
			if (navigator.clipboard?.writeText) {
				await navigator.clipboard.writeText(text);
				return true;
			}
		} catch {}
		const fallback = document.createElement("textarea");
		fallback.value = text;
		fallback.setAttribute("aria-hidden", "true");
		fallback.style.position = "fixed";
		fallback.style.left = "-9999px";
		fallback.style.top = "0";
		document.body.append(fallback);
		fallback.select();
		let copied = false;
		try {
			copied = document.execCommand("copy");
		} catch {}
		fallback.remove();
		return copied;
	}
	function render() {
		const loaded = imported !== null;
		const attachmentCount = attachmentMarkerCount();
		if (attachmentCount === 0) includeAttachments = false;
		const options = {
			turns: selectedTurns,
			includeTrace,
			includeAttachments
		};
		const fallbackTitle = loaded ? suggestReplayTitle(events, options, "Agent Replay") : "Agent Replay";
		const resolvedTitle = shareTitle.trim() || fallbackTitle;
		const prepared = loaded ? prepareReplayExport(resolvedTitle, events, options) : {
			title: "",
			events: [],
			redactions: 0,
			markdown: ""
		};
		const hasOutput = prepared.events.length > 0;
		if (titleInput.value !== shareTitle) titleInput.value = shareTitle;
		titleInput.disabled = !loaded;
		titleInput.placeholder = fallbackTitle;
		latestButton.disabled = turns.length === 0;
		allButton.disabled = turns.length === 0;
		clearButton.disabled = turns.length === 0;
		selectionCount.textContent = `${selectedTurns.length} selected`;
		traceToggle.disabled = events.length === 0;
		traceToggle.checked = includeTrace;
		attachmentToggle.disabled = attachmentCount === 0;
		attachmentToggle.checked = includeAttachments;
		attachmentHint.textContent = attachmentCount === 0 ? "No attachment markers are loaded for the selected turns. Attachment bytes are never read or embedded." : `Keep ${plural(attachmentCount, "marker")}. Attachment bytes are never read or embedded.`;
		includedCount.textContent = plural(prepared.events.length, "event");
		redactionCount.textContent = `${prepared.redactions} applied`;
		renderTurnList();
		downloadHtml.disabled = !hasOutput;
		downloadMarkdown.disabled = !hasOutput;
		copyMarkdown.disabled = !hasOutput;
		downloadSnapshot.disabled = !hasOutput;
		htmlTab.setAttribute("aria-selected", String(previewMode === "html"));
		markdownTab.setAttribute("aria-selected", String(previewMode === "markdown"));
		previewTitle.textContent = loaded ? prepared.title || "Untitled replay" : "Final export preview";
		previewHint.textContent = loaded ? hasOutput ? "This is the exact sanitized title and transcript written to the HTML and Markdown exports." : "Select at least one turn to create an export." : "Load a transcript to inspect what will leave this browser.";
		previewEvents.textContent = plural(prepared.events.length, "event");
		previewTurns.textContent = `${selectedTurns.length} / ${turns.length} turns selected`;
		emptyPreview.hidden = hasOutput;
		htmlPreview.hidden = !hasOutput || previewMode !== "html";
		markdownPreview.hidden = !hasOutput || previewMode !== "markdown";
		if (!hasOutput) {
			lastHtmlKey = "";
			htmlPreview.removeAttribute("srcdoc");
			markdownPreview.textContent = "";
			return;
		}
		if (previewMode === "html") {
			const htmlKey = `${prepared.title}\n${prepared.markdown}`;
			if (htmlKey !== lastHtmlKey) {
				htmlPreview.srcdoc = shareHtml(prepared.title, prepared.events);
				lastHtmlKey = htmlKey;
			}
		} else markdownPreview.textContent = prepared.markdown;
		downloadHtml.onclick = () => {
			if (!hasOutput) return;
			download(`${encodedFileBase(prepared.title)}.html`, "text/html", shareHtml(prepared.title, prepared.events));
		};
		downloadMarkdown.onclick = () => {
			if (!hasOutput) return;
			download(`${encodedFileBase(prepared.title)}.md`, "text/markdown", prepared.markdown);
		};
		copyMarkdown.onclick = async () => {
			if (!hasOutput) return;
			copyLabel.textContent = await copyText(prepared.markdown) ? "Copied Markdown" : "Copy failed";
			if (copyTimer !== void 0) window.clearTimeout(copyTimer);
			copyTimer = window.setTimeout(() => {
				copyLabel.textContent = "Copy Markdown";
				copyTimer = void 0;
			}, 1800);
		};
		downloadSnapshot.onclick = () => {
			if (!hasOutput) return;
			download(`${encodedFileBase(prepared.title)}.agent-replay.json`, "application/json", serializeReplaySnapshot(prepared.title, prepared.events));
		};
	}
	dropZone.addEventListener("click", () => fileInput.click());
	dropZone.addEventListener("keydown", (event) => {
		if (event.key !== "Enter" && event.key !== " ") return;
		event.preventDefault();
		fileInput.click();
	});
	dropZone.addEventListener("dragenter", (event) => {
		event.preventDefault();
		dropZone.classList.add("dragging");
	});
	dropZone.addEventListener("dragover", (event) => {
		event.preventDefault();
		dropZone.classList.add("dragging");
	});
	dropZone.addEventListener("dragleave", (event) => {
		if (event.relatedTarget instanceof Node && dropZone.contains(event.relatedTarget)) return;
		dropZone.classList.remove("dragging");
	});
	dropZone.addEventListener("drop", (event) => {
		event.preventDefault();
		dropZone.classList.remove("dragging");
		const file = event.dataTransfer?.files[0];
		if (file) readFile(file);
	});
	fileInput.addEventListener("change", () => {
		const file = fileInput.files?.[0];
		if (file) readFile(file);
	});
	pasteButton.addEventListener("click", () => {
		if (!pasteInput.value.trim()) {
			setMessage("Paste a JSON export into the text box first.", "error");
			return;
		}
		loadText(pasteInput.value, "Pasted JSON");
	});
	sampleButton.addEventListener("click", () => {
		loadText(SAMPLE_TEXT, "Synthetic sample");
		pasteInput.value = "";
	});
	titleInput.addEventListener("input", () => {
		shareTitle = titleInput.value;
		render();
	});
	latestButton.addEventListener("click", () => {
		selectedTurns = defaultReplayTurns(events);
		render();
	});
	allButton.addEventListener("click", () => {
		selectedTurns = turns.map((group) => group.turn);
		render();
	});
	clearButton.addEventListener("click", () => {
		selectedTurns = [];
		render();
	});
	traceToggle.addEventListener("change", () => {
		includeTrace = traceToggle.checked;
		render();
	});
	attachmentToggle.addEventListener("change", () => {
		includeAttachments = attachmentToggle.checked;
		render();
	});
	htmlTab.addEventListener("click", () => setPreviewMode("html"));
	markdownTab.addEventListener("click", () => setPreviewMode("markdown"));
	render();

//#endregion
})();
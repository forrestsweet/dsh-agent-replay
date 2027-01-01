# Agent Replay for DeepSeek Harness

English | [简体中文](README.md)

<p align="center">
  <img src="docs/assets/hero.svg" alt="Agent Replay turns a Harness session into a replay and redacted standalone HTML" width="100%" />
</p>

<p align="center">
  <a href="https://github.com/forrestsweet/dsh-agent-replay/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/forrestsweet/dsh-agent-replay/ci.yml?branch=main&style=flat-square" /></a>
  <a href="https://github.com/forrestsweet/dsh-agent-replay/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/forrestsweet/dsh-agent-replay?style=flat-square&logo=github" /></a>
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-2f7d4a?style=flat-square" /></a>
  <a href="https://github.com/topics/dsh-plugin"><img alt="DeepSeek Harness plugin" src="https://img.shields.io/badge/DeepSeek_Harness-plugin-4176e6?style=flat-square" /></a>
  <a href="https://forrestsweet.github.io/dsh-agent-replay/"><img alt="Synthetic live demo" src="https://img.shields.io/badge/demo-synthetic-6956e5?style=flat-square" /></a>
</p>

**Replay what an agent actually did, then export a safer version to share.** Agent Replay adds a native **Replay** tab to DeepSeek Harness. It turns real session messages, model responses, tool calls, commands, errors, and timing into a searchable timeline and a standalone HTML or Markdown transcript.

## See it in 10 seconds

[**Open the interactive, synthetic demo**](https://forrestsweet.github.io/dsh-agent-replay/)

The public demo needs no installation and makes no API requests. It is clearly labeled as synthetic, uses only fictional events, and was assembled with Codex (OpenAI) assistance from the same standalone HTML renderer that ships with the plugin.

[**Open the local-only Agent Replay Studio**](https://forrestsweet.github.io/dsh-agent-replay/studio.html)

Studio works without installing the Harness plugin. Open a local JSON file, paste JSON, or load the synthetic sample; choose turns, inspect the exact output, and download HTML, Markdown, or a reopenable redacted snapshot. Processing stays inside the current browser tab and the page CSP disables network connections. It accepts both `agent-replay/v1` snapshots and `dsh-turn-export` JSON, clearly discloses Codex (OpenAI) assistance, and does not present automated output as human writing.

| Replay the real session | Prepare a share-safe export |
| --- | --- |
| ![Replay tab inside DeepSeek Harness](docs/assets/replay.png) | ![Share page with privacy summary and HTML export](docs/assets/share.png) |

1. Open any non-empty Harness session and select **Replay**.
2. Search, filter, inspect, or play events with their recorded timing.
3. Select **Create share page**, choose the turns to include, inspect the final redacted preview, then export standalone `.html` or `.md`.

## Why this exists

Harness already ships **Trajectory**, an excellent developer diagnostics surface. Agent Replay complements it instead of replacing it:

| | Harness Trajectory | Agent Replay |
| --- | --- | --- |
| Primary job | Inspect and debug the complete event ledger | Replay and communicate a session |
| Audience | Agent developers | Teammates, maintainers, docs readers |
| Data | Raw requests, usage, timing, event detail | Selected messages, tools, commands, errors, timing |
| Sharing | In-product diagnosis | Redacted, standalone interactive HTML or Markdown |
| Privacy boundary | Full local diagnostic context | System events excluded; common paths and secrets redacted |

## Features

- Native session-scoped `conversation.view` tab
- Real Harness snapshot data, including messages, tools, commands, errors, timestamps, and durations
- Recorded-time playback at 1×, 2×, or 4×
- Event search, type filters, detail inspection, copy, and older-history loading
- Selective turn export that defaults to the latest turn, each turn's user messages, and its final public assistant answer
- Explicit opt-in for tool/command/error traces and image attachment placeholders
- Exact pre-export transcript preview covering the sanitized title, event metadata, paths, and links
- Install-free, local-only Studio with file, paste, and synthetic-sample input; turn selection; exact preview; clipboard copy; and three local download formats
- Reopenable redacted snapshot JSON from both the plugin and Studio, with an allowlist and second redaction pass during serialization
- Standalone HTML export with a Trajectory-like ledger, overview lanes, inspector, dark mode, and no runtime dependency
- A visible `AI-assisted` disclosure in the standalone HTML toolbar
- Standalone Markdown export that fences all session-derived text so embedded HTML, images, and links remain literal
- Strict offline HTML content security policy, no external assets, and no network-capable runtime API
- Share selection that excludes system/context events and assistant reasoning
- Built-in redaction for macOS, Linux, Windows (including JSON-escaped backslashes), and WSL user paths
- Built-in redaction for common provider tokens, JWTs, PEM private keys, Bearer/Basic credentials, URL user info and query credentials, and prefixed, quoted, or JSON-key credential assignments
- English and Chinese UI, following the active Harness locale
- Official Harness primitives, semantic tokens, dimensions, hover states, icons, and light/dark behavior

## Install

### From a prebuilt release package (recommended)

Requirements: Node.js `^24.22.3` or `>=26.13.1`, and DeepSeek Harness `0.4.0-rc.2`.

The release package contains the compiled host and client bundles. Installation does not run the `prepare` build and does not require an `allowBuilds` entry:

```bash
curl -fLO https://github.com/forrestsweet/dsh-agent-replay/releases/download/v0.6.0/dsh-agent-replay-0.6.0.tgz
curl -fLO https://github.com/forrestsweet/dsh-agent-replay/releases/download/v0.6.0/dsh-agent-replay-0.6.0.tgz.sha256
shasum -a 256 -c dsh-agent-replay-0.6.0.tgz.sha256
dsh plugin --profile web add ./dsh-agent-replay-0.6.0.tgz
dsh web
```

On Linux, verify with `sha256sum -c dsh-agent-replay-0.6.0.tgz.sha256`. When upgrading, use the matching filename and links on that release's page.

### From source

Requirements: Node.js `^24.22.3` or `>=26.13.1`, pnpm, and DeepSeek Harness `0.4.0-rc.2`.

```bash
git clone https://github.com/forrestsweet/dsh-agent-replay.git
cd dsh-agent-replay
pnpm install
pnpm check
dsh plugin --profile web add .
dsh web
```

Open a non-empty session and select **Replay** beside Chat and Trajectory.

### Directly from GitHub source

```bash
dsh plugin --profile web add github:forrestsweet/dsh-agent-replay#<full-commit-SHA>
```

Git dependencies run this repository's `prepare` build. pnpm 10 and newer (including pnpm 11.25 used in verification) refuse the first install until the profile's `pnpm-workspace.yaml` explicitly allows the build. Pin and review a full commit SHA first. The first `add` fails and `dsh` prints the exact `allowBuilds` key required by the current pnpm version; after reviewing that commit, copy the key verbatim into the profile's `pnpm-workspace.yaml` path printed by `dsh`, for example:

```yaml
allowBuilds:
  'dsh-agent-replay@https://codeload.github.com/forrestsweet/dsh-agent-replay/tar.gz/<full-commit-SHA>': true
```

Then rerun the same `add` command. That allowance permits this exact package version to execute build scripts on your machine at install time; do not allow an unreviewed branch or tag, and do not open the allowlist to unrelated packages. See the official [Harness publishing guide](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/develop/basic/publish.md#installing-from-github-the-build-script-catch).

### Remove

```bash
dsh plugin --profile web remove dsh-agent-replay
```

## Privacy model

Agent Replay runs in the Harness web client and reads the session snapshot already available there. It does not upload session content and does not require another model key.

Before HTML export it:

- excludes system/context events and live/incomplete events;
- exports only the turns you select, defaulting to the latest turn;
- includes each selected turn's user messages and its final public assistant answer by default, never hidden reasoning;
- requires explicit opt-in for tool/command/error traces and `[Image attachment]` markers;
- never loads or embeds attachment file contents; the plugin only has the placeholder exposed by the Harness snapshot;
- previews the exact title and transcript being exported;
- replaces `/Users/<name>`, `/home/<name>`, `/mnt/<drive>/Users/<name>`, and
  `C:\\Users\\<name>` prefixes, including double-backslash JSON escaping;
- redacts common developer and AI platform tokens, JWTs, PEM private keys,
  Bearer/Basic credentials, URL credentials, and prefixed, quoted, or JSON-key
  credential assignments.

The standalone HTML applies a strict content security policy and contains only inline styles/scripts plus a data-URI favicon. Markdown bodies are placed in dynamically sized code fences, so embedded HTML, remote images, and links are displayed as literal text.

Redaction is a safety net, not a guarantee. Always review an exported replay before publishing it. If you find a bypass, please follow [SECURITY.md](SECURITY.md) instead of opening a public issue.

## Development

```bash
pnpm install
pnpm typecheck
pnpm test
pnpm build
pnpm demo:build
npm pack --dry-run --ignore-scripts
```

The package builds three browser-facing bundles from these source areas:

- `src/index.ts` is the Harness host bundle entry.
- `src/client/index.tsx` registers the Replay view and renders session data.
- `src/privacy.ts` owns independently tested public-event selection and redaction.
- `src/import.ts` parses, limits, and allowlist-filters snapshots and `dsh-turn-export` JSON, then produces reopenable redacted snapshots.
- `src/share.ts` prepares the sanitized export, renders standalone HTML for the plugin and public demo, and emits fenced Markdown transcripts.
- `src/studio/` contains the local-only Agent Replay Studio page, styles, and browser interaction logic.
- `scripts/build-demo.mjs` builds the clearly labeled synthetic demo and Studio page into `site/`.
- `cordis.patch.yml` composes the plugin into a Harness profile.

The UI deliberately follows `ui-trajectory` and `ui-primitives` from DeepSeek Harness. Contributions should reuse Harness primitives and `--dsw-*` semantic tokens rather than introduce a separate visual system.

## Compatibility

The current release targets DeepSeek Harness `0.4.0-rc.2` and is tested against client, session-controller, and Trajectory packages from the same release. It follows the 0.4 view-root layout contract and no longer relies on the removed composer overlay mark. Harness is pre-1.0, so client slot or snapshot contracts may change. Open a compatibility issue with both versions when reporting a regression.

Issues and pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md), and see [CHANGELOG.md](CHANGELOG.md) for release history.

## License

[MIT](LICENSE) © Agent Replay contributors.

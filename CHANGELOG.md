# Changelog

All notable changes to this project will be documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and releases use [Semantic Versioning](https://semver.org/).

## [0.6.0] - 2027-01-02

### Added

- Redaction for Linux, WSL, and JSON-escaped Windows user paths in addition to macOS paths.
- Redaction for prefixed and JSON-style sensitive assignments, quoted values, URL user info and query credentials, Basic authentication, JWTs, PEM private keys, and additional provider token formats.
- Idempotent redaction coverage so a second serialization or preview pass preserves existing placeholders without double-redacting them.

### Fixed

- Credential assignments such as `GITHUB_TOKEN=...`, `OPENAI_API_KEY`, and `DB_PASSWORD` could miss redaction because their key names contain a prefix.
- Windows paths inside JSON tool arguments could retain the username when serialized with double backslashes.

### Verified

- `pnpm check` (21 tests)

### Notes

- Redaction hardening, tests, and documentation were assisted by Codex (OpenAI).

## [0.5.0] - 2027-01-01

### Added

- Install-free Agent Replay Studio at `https://forrestsweet.github.io/dsh-agent-replay/studio.html` for processing local JSON files, pasted JSON, or the synthetic sample entirely inside the browser tab.
- Support for both reopenable `agent-replay/v1` snapshots and `dsh-turn-export` JSON in Studio.
- Studio turn selection, latest/all/clear controls, explicit trace and attachment opt-ins, exact HTML and Markdown previews, clipboard copy, and local HTML, Markdown, and snapshot downloads.
- Plugin and Studio snapshot export using a strict event allowlist and a second redaction pass before serialization.
- Visible `AI-assisted` disclosure in standalone HTML exports, alongside the existing generator metadata and visible Markdown notice.
- Import limits of 8 MiB, 5,000 events, and 500 turns, with tests for malformed, unsupported, non-public, and oversized inputs.
- Studio unit tests, screenshot-backed desktop/mobile browser verification, and offline/no-network checks.

### Changed

- Assistant events marked `intermediate` are never selected as a turn's final public answer.
- Agent Replay Studio is included in the prebuilt package as `lib/studio.js` and generated from the same privacy and rendering modules as the plugin.
- Both READMEs now lead with the install-free Studio and document its offline privacy boundary and supported inputs.
- Standalone replay toolbars now keep their title, disclosure, controls, and event count on one line with ellipsis at narrow widths.

### Verified

- `pnpm check`
- `npm pack --dry-run --ignore-scripts`
- Headless Chrome at `1440x900` and `390x844` with no console error, page error, external request, or horizontal overflow

### Notes

- Studio design, implementation, tests, documentation, and browser verification were assisted by Codex (OpenAI).

## [0.4.0] - 2027-01-01

### Added

- Selective turn export with a privacy-first latest-turn default.
- Per-turn default of user messages plus the final public assistant answer; intermediate responses stay out.
- Explicit opt-in for tool/command/error traces and `[Image attachment]` placeholders. Attachment bytes are never loaded or embedded.
- Exact pre-export transcript preview covering the sanitized title, event metadata, paths, and links.
- Standalone Markdown export with dynamically sized code fences so embedded HTML, remote images, and links stay literal.
- Strict offline content security policy and no-referrer metadata in standalone HTML exports.
- Unit coverage for turn grouping, final-answer selection, trace and attachment opt-ins, redaction parity, dynamic Markdown fences, and HTML hardening.

### Changed

- Sharing no longer exports every public event by default.
- HTML event data escapes every `<`, line separator, and paragraph separator before insertion into the inline script.
- README privacy guidance now distinguishes attachment placeholders from attachment file contents.

### Notes

- Feature design, implementation, tests, and documentation were assisted by Codex (OpenAI).

## [0.3.1] - 2027-01-01

### Added

- Public, install-free synthetic demo hosted by GitHub Pages, generated from the shipping HTML renderer.
- Reusable `shareHtml` and `shareHtmlWithNotice` exports for standalone replay pages with an explicit disclosure banner.
- Inline SVG favicon in standalone exports, avoiding an extra network request or missing-site-icon error.
- Automated checks for HTML escaping, notice rendering, synthetic labeling, and demo redaction boundaries.
- Prebuilt release tarball plus SHA-256 checksum, allowing installation without running `prepare` or granting an `allowBuilds` entry.

### Documentation

- Clarified direct GitHub installation for pnpm 10+ and the exact, commit-pinned `allowBuilds` key printed by DeepSeek Harness.
- Added the verified prebuilt release-package installation path to both READMEs.

### Notes

- Demo content, test coverage, and maintenance were assisted by Codex (OpenAI).

## [0.3.0] - 2027-01-01

### Changed

- Updated the client plugin to DeepSeek Harness `0.4.0-rc.2` and Cordis `~4.3.0`.
- Removed the retired `data-conversation-composer-overlay` attribute.
- Adopted the 0.4 full-bleed view layout with a live composer-height end margin and isolated stacking context.
- Aligned the package and CI Node.js requirement with Harness 0.4 (`^24.22.3 || >=26.13.1`).

### Verified

- `pnpm check` (TypeScript, build, and privacy tests)
- `npm pack --dry-run --ignore-scripts`
- Manifest, pack, plugin-profile, and `--dump-config` validation
- Headless-Chrome boot of the Harness 0.4 web profile with the plugin style injected and no runtime errors

### Notes

- Release maintenance, migration, and verification were assisted by Codex (OpenAI).

## [0.2.0] - 2027-01-01

### Changed

- Updated the client plugin to DeepSeek Harness `0.3.0-rc.2`.
- Moved session state to `useSession` and replay data to the `useTrajectory` snapshot, matching the 0.3 session-scoped view contract.
- Migrated transcript nodes, compaction counts, command outcomes, and streaming tool arguments to the 0.3 data shapes.
- Updated controls and icons to the 0.3 UI primitives and client externals.
- Updated package metadata for Cordis `~4.2.0` and React 19 development tooling.

### Notes

- Release maintenance, migration, and verification were assisted by Codex (OpenAI).

## [0.1.0] - 2026-08-14

### Added

- Native Replay tab for DeepSeek Harness sessions.
- Real-event timeline, playback, search, filtering, history loading, and event details.
- Standalone interactive HTML export styled after the official Trajectory surface.
- Share selection that excludes system context and assistant reasoning.
- Redaction of local user paths and common credential patterns.
- English and Chinese product UI.
- Bilingual English and Simplified Chinese documentation.
- Privacy unit tests, community health files, issue forms, pull request template, and CI.
- Real, privacy-safe Harness screenshots and a concise project overview graphic.

[Unreleased]: https://github.com/forrestsweet/dsh-agent-replay/compare/v0.6.0...HEAD
[0.6.0]: https://github.com/forrestsweet/dsh-agent-replay/releases/tag/v0.6.0
[0.5.0]: https://github.com/forrestsweet/dsh-agent-replay/releases/tag/v0.5.0
[0.4.0]: https://github.com/forrestsweet/dsh-agent-replay/releases/tag/v0.4.0
[0.3.1]: https://github.com/forrestsweet/dsh-agent-replay/releases/tag/v0.3.1
[0.3.0]: https://github.com/forrestsweet/dsh-agent-replay/releases/tag/v0.3.0
[0.2.0]: https://github.com/forrestsweet/dsh-agent-replay/releases/tag/v0.2.0
[0.1.0]: https://github.com/forrestsweet/dsh-agent-replay/releases/tag/v0.1.0

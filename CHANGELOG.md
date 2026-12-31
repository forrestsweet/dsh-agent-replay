# Changelog

All notable changes to this project will be documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and releases use [Semantic Versioning](https://semver.org/).

## [Unreleased]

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

[Unreleased]: https://github.com/forrestsweet/dsh-agent-replay/compare/v0.1.0...HEAD
[0.2.0]: https://github.com/forrestsweet/dsh-agent-replay/releases/tag/v0.2.0
[0.1.0]: https://github.com/forrestsweet/dsh-agent-replay/releases/tag/v0.1.0

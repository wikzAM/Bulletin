# Workboard: who builds what in parallel

Units are file-disjoint so three tools can work at once without conflicts. Claim a unit by
putting your branch next to it. Merge happens only from the Claude Code session, after verify.

| Unit | Owner | Branch | Files (only these) | Done means |
|------|-------|--------|--------------------|------------|
| general | Claude Code | `claude/general` | `apps/api/src/general.ts`, `apps/api/test/general.test.ts`, `apps/api/src/cli.ts` | goal text in, validated plan.json out; one retry with feedback; tests use an injected fake model |
| warroom-api | Codex | `codex/warroom-api` | `apps/api/src/server.ts`, `apps/api/src/server.test.ts`, new files under `apps/api/src/routes/` | Fastify routes: list missions, get one mission, SSE event stream; reads engine events; tests use fastify inject |
| web-shell | Cursor | `cursor/web-shell` | `apps/web/**` | Next.js shell: mission list page and a war table page that renders events from the SSE route; `pnpm --filter web build` and lint pass |

## Rules for overlap
- `apps/api/src/cli.ts` belongs to `general` only. If Codex needs a CLI hook, ask on `BULLETIN.md`.
- The event shapes are defined in `packages/core`; read them, do not change them. Cursor codes against the SSE route shape Codex publishes in `docs/API.md` (Codex writes it first, in its first commit).
- Next units after these land: Managed Agents runner, Docker pass-worker, Treasury view.

## Status
- general: done (bulletin plan --goal), on claude/general
- warroom-api: not started
- web-shell: done on `cursor/web-shell`, verify and `pnpm --filter web build` green, not merged.
  - `/` lists missions; `/missions/[id]` shows task cards by batch (status icon and text, merge stage, tries, spend) and a live activity feed.
  - All fetching is in `apps/web/lib/api.ts`; mock data in `lib/mock.ts` until `NEXT_PUBLIC_BULLETIN_API_URL` is set and `docs/API.md` lands.
  - Card state comes from the pure reducer `lib/war-table.ts` (24 web tests); duplicate event ids are dropped so SSE reconnects are safe.
  - Plain-language copy lives in `lib/copy.ts`; no new dependencies (plain CSS, no Tailwind or React Flow yet).
  - Open on BULLETIN.md: API shapes to confirm with Codex, a browser-safe core entry, and the env var in `.env.example`.

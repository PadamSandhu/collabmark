# CollabMark

Real-time collaborative Markdown and technical RFC workspace built with Operational Transformation (OT), WebSockets, SQLite (`sql.js`), Express, and React.

## Architecture

- `src/shared/ot.ts`: `TextOperation` engine with canonical op normalization (`retain`, `delete`, `insert`), `apply`, `invert`, `compose`, `transform`, and minimal prefix/suffix diffing.
- `src/shared/cursor.ts`: Cursor and selection range transformation (`transformCursor`) across remote inserts and deletes.
- `src/server/store.ts` & `src/server/schema.ts`: SQLite persistence layer storing RFC documents, append-only revision history, named snapshots, line diffs, and atomic snapshot restores.
- `src/server/ws-hub.ts`: Room-based WebSocket hub (`/ws`) that rebases stale client `baseRev` operations against intervening server revisions, emits `ack` / `op` / `cursor` / `presence` frames, and broadcasts snapshot restores.
- `src/server/app.ts`: Express REST API for health checks, RFC listing/filtering, creation, metadata updates, revision logs, snapshot diffs/restores, and Markdown rendering.
- `src/client/`: Client OT state machine (`Synchronized`, `AwaitingConfirm`, `AwaitingWithBuffer`) and React workspace components (`DocSidebar`, `PresenceBar`, `EditorPane`, `PreviewPane`, `RevisionTimeline`).

## Quick Start

```bash
npm install --no-package-lock
npm test
npm run build
node dist-test/scripts/seed.js
npm start
```

## API Endpoints

- `GET /api/health`
- `GET /api/docs?q=...&status=draft|review|accepted|superseded`
- `POST /api/docs`
- `GET /api/docs/:id`
- `PATCH /api/docs/:id`
- `GET /api/docs/:id/revisions`
- `GET /api/docs/:id/snapshots`
- `POST /api/docs/:id/snapshots`
- `GET /api/docs/:id/snapshots/:snapshotId/diff`
- `POST /api/docs/:id/restore/:snapshotId`
- `POST /api/render`

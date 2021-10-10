# collabmark

This was written as an experiment into keeping collaborative Markdown clients in sync when one or more other users edit the same document. All changes are sent via WebSockets, transformed against changes received from the server, and appended to a SQLite table. This allows diffs to be generated, or any previous state restored. Changes made locally are held pending acknowledgment from the server, and other users' cursors displayed.

## Quick Start

```bash
npm install --no-package-lock
npm test
npm run build
node dist-test/scripts/seed.js
npm start
```

## HTTP & WebSocket Routes

- `WS /ws` (`join`, `op`, `ack`, `cursor`, `presence`, `restored`)
- `GET /api/health`
- `GET /api/docs?q=...&status=draft|review|accepted|superseded`
- `POST /api/docs`
- `GET /api/docs/:id` / `PATCH /api/docs/:id`
- `GET /api/docs/:id/revisions`
- `GET /api/docs/:id/snapshots` / `POST /api/docs/:id/snapshots`
- `GET /api/docs/:id/snapshots/:snapshotId/diff`
- `POST /api/docs/:id/restore/:snapshotId`
- `POST /api/render`

## License

MIT

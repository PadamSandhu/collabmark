# collabmark

The original motivation for `collabmark` was to synchronize one or more Markdown editors running in different browsers, all communicating over WebSockets. Operations are applied locally, and held pending acknowledgment from the server. Incoming operations are transformed over any pending local operations, and used to update other users' cursors.

![Workspace preview](./docs/ui-preview.png)

## Snapshots, rollback & HTML preview

All operations, and snapshots, are recorded in an SQLite database, so it is straightforward to generate a diff between two snapshots (`GET /api/docs/:id/snapshots/:snapshotId/diff`) and to roll back to any snapshot (`POST /api/docs/:id/restore/:snapshotId`, notifying other users via `/ws`). Documents may be listed according to their `draft`, `review`, `accepted` and `superseded` states (`GET /api/docs`) and converted to safe HTML (`POST /api/render`).

![Architecture](./docs/architecture.svg)

## Building from source

To build, test and initialize the database, see the commands under `scripts` in `package.json`:

```bash
npm install
npm test
npm run build
node dist-test/scripts/seed.js
npm start
```

import express, { Express, NextFunction, Request, Response } from 'express';
import { DocStatus } from '../shared/types';
import { isValidStatus, WorkspaceStore } from './store';
import { renderMarkdown } from './markdown';
import { CollaborationHub } from './ws-hub';

function paramStr(value: string | string[]): string {
  return Array.isArray(value) ? value[0] : value;
}

export function createApp(
  store: WorkspaceStore,
  getHub?: () => CollaborationHub | null
): Express {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    const docs = store.listDocs();
    res.json({
      status: 'ok',
      documents: docs.length,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/docs', (req: Request, res: Response) => {
    try {
      const search = typeof req.query.q === 'string' ? req.query.q : undefined;
      const rawStatus =
        typeof req.query.status === 'string' ? req.query.status : 'all';
      if (rawStatus !== 'all' && !isValidStatus(rawStatus)) {
        res.status(400).json({ error: `Invalid status filter: ${rawStatus}` });
        return;
      }
      const docs = store.listDocs({
        search,
        status: rawStatus as DocStatus | 'all',
      });
      res.json({ docs });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to list documents',
      });
    }
  });

  app.post('/api/docs', (req: Request, res: Response) => {
    try {
      const { title, slug, status, content } = req.body || {};
      if (!title || typeof title !== 'string' || !title.trim()) {
        res.status(400).json({ error: 'title is required' });
        return;
      }
      if (status !== undefined && !isValidStatus(status)) {
        res.status(400).json({ error: `Invalid status: ${status}` });
        return;
      }
      const doc = store.createDoc({
        title,
        slug: typeof slug === 'string' ? slug : undefined,
        status,
        content: typeof content === 'string' ? content : undefined,
      });
      res.status(201).json({ doc });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to create document',
      });
    }
  });

  app.get('/api/docs/:id', (req: Request, res: Response) => {
    const doc = store.getDoc(paramStr(req.params.id));
    if (!doc) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    const snapshots = store.listSnapshots(doc.id);
    const hub = getHub ? getHub() : null;
    const peers = hub ? hub.getRoomPeers(doc.id) : [];
    res.json({ doc, snapshots, peers });
  });

  app.patch('/api/docs/:id', (req: Request, res: Response) => {
    try {
      const { title, status } = req.body || {};
      const updated = store.updateDocMeta(paramStr(req.params.id), { title, status });
      if (!updated) {
        res.status(404).json({ error: 'Document not found' });
        return;
      }
      res.json({ doc: updated });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to update document',
      });
    }
  });

  app.get('/api/docs/:id/revisions', (req: Request, res: Response) => {
    const doc = store.getDoc(paramStr(req.params.id));
    if (!doc) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    const rawLimit = Number(req.query.limit || 50);
    const limit = Number.isFinite(rawLimit)
      ? Math.max(1, Math.min(200, Math.floor(rawLimit)))
      : 50;
    const revisions = store.getRevisions(doc.id, limit);
    res.json({ revisions });
  });

  app.get('/api/docs/:id/snapshots', (req: Request, res: Response) => {
    const doc = store.getDoc(paramStr(req.params.id));
    if (!doc) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    const snapshots = store.listSnapshots(doc.id);
    res.json({ snapshots });
  });

  app.post('/api/docs/:id/snapshots', (req: Request, res: Response) => {
    const doc = store.getDoc(paramStr(req.params.id));
    if (!doc) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    const { label, createdBy } = req.body || {};
    const snapshot = store.createSnapshot(
      doc.id,
      typeof label === 'string' ? label : '',
      typeof createdBy === 'string' ? createdBy : 'workspace'
    );
    res.status(201).json({ snapshot });
  });

  app.get('/api/docs/:id/snapshots/:snapshotId/diff', (req: Request, res: Response) => {
    try {
      const lines = store.diffSnapshot(
        paramStr(req.params.id),
        paramStr(req.params.snapshotId)
      );
      res.json({ lines });
    } catch (err) {
      res.status(404).json({
        error: err instanceof Error ? err.message : 'Snapshot diff failed',
      });
    }
  });

  app.post('/api/docs/:id/restore/:snapshotId', (req: Request, res: Response) => {
    try {
      const restoredBy =
        req.body && typeof req.body.restoredBy === 'string'
          ? req.body.restoredBy
          : 'restore';
      const snapshotId = paramStr(req.params.snapshotId);
      const { document } = store.restoreSnapshot(
        paramStr(req.params.id),
        snapshotId,
        restoredBy
      );
      const hub = getHub ? getHub() : null;
      if (hub) {
        hub.notifyRestore(document.id, document, snapshotId);
      }
      res.json({ doc: document });
    } catch (err) {
      res.status(404).json({
        error: err instanceof Error ? err.message : 'Failed to restore snapshot',
      });
    }
  });

  app.post('/api/render', (req: Request, res: Response) => {
    const markdown =
      req.body && typeof req.body.markdown === 'string' ? req.body.markdown : '';
    const rendered = renderMarkdown(markdown);
    res.json(rendered);
  });

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    res.status(500).json({ error: err.message || 'Internal server error' });
  });

  return app;
}

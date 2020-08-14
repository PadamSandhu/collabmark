import express, { Express, NextFunction, Request, Response } from 'express';
import { DocStatus } from '../shared/types';
import { isValidStatus, WorkspaceStore } from './store';
import { renderMarkdown } from './markdown';

export function createApp(
  store: WorkspaceStore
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
    const doc = store.getDoc(req.params.id);
    if (!doc) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    const snapshots = store.listSnapshots(doc.id);
    res.json({ doc, snapshots, peers: [] });
  });

  app.post('/api/render', (req: Request, res: Response) => {
    const markdown =
      req.body && typeof req.body.markdown === 'string' ? req.body.markdown : '';
    res.json(renderMarkdown(markdown));
  });

  return app;
}

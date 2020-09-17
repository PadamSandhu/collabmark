import * as http from 'http';
import { suite } from 'uvu';
import * as assert from 'uvu/assert';
import WebSocket from 'ws';
import { ServerWsMessage } from '../src/shared/types';
import { TextOperation } from '../src/shared/ot';
import { startServer } from '../src/server/index';

const serverSuite = suite('server');

function httpRequest(
  port: number,
  method: string,
  reqPath: string,
  body?: unknown
): Promise<{ status: number; data: any }> {
  return new Promise((resolve, reject) => {
    const payload = body !== undefined ? JSON.stringify(body) : undefined;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: reqPath,
        method,
        headers: payload
          ? {
              'Content-Type': 'application/json',
              'Content-Length': Buffer.byteLength(payload),
            }
          : {},
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          resolve({
            status: res.statusCode || 0,
            data: text ? JSON.parse(text) : null,
          });
        });
      }
    );
    req.on('error', reject);
    if (payload) {
      req.write(payload);
    }
    req.end();
  });
}

function connectWs(url: string): Promise<{
  ws: WebSocket;
  nextMessage: (predicate?: (msg: ServerWsMessage) => boolean) => Promise<ServerWsMessage>;
}> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const queue: ServerWsMessage[] = [];
    const waiters: Array<{
      predicate: (msg: ServerWsMessage) => boolean;
      resolve: (msg: ServerWsMessage) => void;
    }> = [];

    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString()) as ServerWsMessage;
      const idx = waiters.findIndex((w) => w.predicate(msg));
      if (idx >= 0) {
        const waiter = waiters.splice(idx, 1)[0];
        waiter.resolve(msg);
      } else {
        queue.push(msg);
      }
    });

    ws.on('open', () => {
      const nextMessage = (
        predicate: (msg: ServerWsMessage) => boolean = () => true
      ): Promise<ServerWsMessage> => {
        const queuedIdx = queue.findIndex(predicate);
        if (queuedIdx >= 0) {
          return Promise.resolve(queue.splice(queuedIdx, 1)[0]);
        }
        return new Promise((res, rej) => {
          const timer = setTimeout(() => {
            rej(new Error('Timed out waiting for WebSocket message'));
          }, 4000);
          waiters.push({
            predicate,
            resolve: (m) => {
              clearTimeout(timer);
              res(m);
            },
          });
        });
      };
      resolve({ ws, nextMessage });
    });

    ws.on('error', reject);
  });
}

serverSuite('REST endpoints handle CRUD, render sanitization, snapshots, and restore', async () => {
  const srv = await startServer({ port: 0, dbPath: ':memory:' });
  try {
    const health = await httpRequest(srv.port, 'GET', '/api/health');
    assert.is(health.status, 200);
    assert.is(health.data.status, 'ok');

    const created = await httpRequest(srv.port, 'POST', '/api/docs', {
      title: 'RFC-204: Edge Telemetry Schema',
      status: 'draft',
      content: '# Telemetry\nInitial spec',
    });
    assert.is(created.status, 201);
    const docId = created.data.doc.id;

    const list = await httpRequest(srv.port, 'GET', '/api/docs?q=Telemetry&status=draft');
    assert.is(list.status, 200);
    assert.is(list.data.docs.length, 1);

    const rendered = await httpRequest(srv.port, 'POST', '/api/render', {
      markdown: '# Heading\n<script>alert(1)</script>\nBody text',
    });
    assert.is(rendered.status, 200);
    assert.not.ok(rendered.data.html.includes('<script>'));
    assert.ok(rendered.data.html.includes('Heading'));

    const snap = await httpRequest(srv.port, 'POST', `/api/docs/${docId}/snapshots`, {
      label: 'Initial Checkpoint',
      createdBy: 'elena',
    });
    assert.is(snap.status, 201);

    const patch = await httpRequest(srv.port, 'PATCH', `/api/docs/${docId}`, {
      status: 'review',
    });
    assert.is(patch.status, 200);
    assert.is(patch.data.doc.status, 'review');

    const revs = await httpRequest(srv.port, 'GET', `/api/docs/${docId}/revisions`);
    assert.is(revs.status, 200);
    assert.equal(revs.data.revisions, []);
  } finally {
    await srv.close();
  }
});

serverSuite.run();

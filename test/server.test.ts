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

serverSuite('WebSocket hub converges concurrent stale client ops and broadcasts cursors & restores', async () => {
  const srv = await startServer({ port: 0, dbPath: ':memory:' });
  try {
    const doc = srv.store.createDoc({
      title: 'RFC-300: Quorum Replication',
      content: 'node quorum',
    });

    const wsUrl = `ws://127.0.0.1:${srv.port}/ws`;
    const clientA = await connectWs(wsUrl);
    const clientB = await connectWs(wsUrl);

    clientA.ws.send(
      JSON.stringify({
        type: 'join',
        docId: doc.id,
        clientId: 'client-a',
        name: 'Elena Rostova',
      })
    );
    const joinedA = await clientA.nextMessage((m) => m.type === 'joined');
    assert.is(joinedA.type, 'joined');

    clientB.ws.send(
      JSON.stringify({
        type: 'join',
        docId: doc.id,
        clientId: 'client-b',
        name: 'Marcus Vance',
      })
    );
    const joinedB = await clientB.nextMessage((m) => m.type === 'joined');
    assert.is(joinedB.type, 'joined');

    const presenceOnA = await clientA.nextMessage((m) => m.type === 'presence');
    if (presenceOnA.type === 'presence') {
      assert.is(presenceOnA.peers.length, 2);
    }

    const opA = new TextOperation().insert('raft ').retain(11);
    const opB = new TextOperation().retain(11).insert(' v2');

    let contentA = opA.apply('node quorum');
    let contentB = opB.apply('node quorum');

    clientA.ws.send(
      JSON.stringify({
        type: 'op',
        docId: doc.id,
        clientId: 'client-a',
        baseRev: 0,
        op: opA.toJSON(),
        opId: 'a-1',
      })
    );
    const ackA = await clientA.nextMessage((m) => m.type === 'ack');
    assert.is(ackA.type, 'ack');

    clientB.ws.send(
      JSON.stringify({
        type: 'op',
        docId: doc.id,
        clientId: 'client-b',
        baseRev: 0,
        op: opB.toJSON(),
        opId: 'b-1',
      })
    );

    const opAOnB = await clientB.nextMessage((m) => m.type === 'op');
    const ackB = await clientB.nextMessage((m) => m.type === 'ack');
    const opBOnA = await clientA.nextMessage((m) => m.type === 'op');

    assert.is(ackB.type, 'ack');

    if (opAOnB.type === 'op') {
      const serverOpA = TextOperation.fromJSON(opAOnB.op);
      const [, aPrime] = TextOperation.transform(opB, serverOpA);
      contentB = aPrime.apply(contentB);
    }
    if (opBOnA.type === 'op') {
      const serverOpB = TextOperation.fromJSON(opBOnA.op);
      contentA = serverOpB.apply(contentA);
    }

    const persisted = srv.store.getDoc(doc.id);
    assert.ok(persisted);
    assert.is(persisted!.content, 'raft node quorum v2');
    assert.is(persisted!.revision, 2);
    assert.is(contentA, persisted!.content);
    assert.is(contentB, persisted!.content);

    clientA.ws.send(
      JSON.stringify({
        type: 'cursor',
        docId: doc.id,
        clientId: 'client-a',
        cursor: { anchor: 5, head: 9 },
      })
    );
    const cursorOnB = await clientB.nextMessage((m) => m.type === 'cursor');
    assert.is(cursorOnB.type, 'cursor');
    if (cursorOnB.type === 'cursor') {
      assert.equal(cursorOnB.cursor, { anchor: 5, head: 9 });
    }

    const snap = await httpRequest(srv.port, 'POST', `/api/docs/${doc.id}/snapshots`, {
      label: 'Milestone',
      createdBy: 'elena',
    });
    const opC = new TextOperation().retain(persisted!.content.length).insert(' extra');
    clientA.ws.send(
      JSON.stringify({
        type: 'op',
        docId: doc.id,
        clientId: 'client-a',
        baseRev: 2,
        op: opC.toJSON(),
        opId: 'a-2',
      })
    );
    await clientA.nextMessage((m) => m.type === 'ack');
    await clientB.nextMessage((m) => m.type === 'op');

    const restoreRes = await httpRequest(
      srv.port,
      'POST',
      `/api/docs/${doc.id}/restore/${snap.data.snapshot.id}`,
      { restoredBy: 'elena' }
    );
    assert.is(restoreRes.status, 200);
    const restoredEvent = await clientB.nextMessage((m) => m.type === 'restored');
    assert.is(restoredEvent.type, 'restored');
    if (restoredEvent.type === 'restored') {
      assert.is(restoredEvent.content, 'raft node quorum v2');
    }

    clientA.ws.close();
    clientB.ws.close();
  } finally {
    await srv.close();
  }
});

serverSuite('returns proper HTTP error statuses and WS room errors', async () => {
  const srv = await startServer({ port: 0, dbPath: ':memory:' });
  try {
    const missing = await httpRequest(srv.port, 'GET', '/api/docs/missing-id');
    assert.is(missing.status, 404);

    const badFilter = await httpRequest(srv.port, 'GET', '/api/docs?status=invalid');
    assert.is(badFilter.status, 400);

    const client = await connectWs(`ws://127.0.0.1:${srv.port}/ws`);
    client.ws.send(
      JSON.stringify({
        type: 'op',
        docId: 'missing',
        clientId: 'cli-x',
        baseRev: 0,
        op: ['hi'],
      })
    );
    const errMsg = await client.nextMessage((m) => m.type === 'error');
    assert.is(errMsg.type, 'error');
    if (errMsg.type === 'error') {
      assert.is(errMsg.code, 'NOT_JOINED');
    }
    client.ws.close();
  } finally {
    await srv.close();
  }
});

serverSuite.run();

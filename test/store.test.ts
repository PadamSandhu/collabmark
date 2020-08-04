import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { suite } from 'uvu';
import * as assert from 'uvu/assert';
import { TextOperation } from '../src/shared/ot';
import { computeLineDiff, WorkspaceStore } from '../src/server/store';

const storeSuite = suite('store');

storeSuite('creates, searches, filters, and updates RFC metadata', async () => {
  const store = await WorkspaceStore.open(':memory:');

  const d1 = store.createDoc({
    title: 'RFC-101: Token Bucket Limits',
    status: 'draft',
    content: '# RFC-101\nInitial draft',
  });
  const d2 = store.createDoc({
    title: 'RFC-102: Event Bus Partitioning',
    status: 'accepted',
    content: '# RFC-102\nKafka partitioning keys',
  });

  assert.is(store.listDocs().length, 2);
  assert.is(store.listDocs({ status: 'accepted' }).length, 1);
  assert.is(store.listDocs({ search: 'partition' })[0].id, d2.id);

  const updated = store.updateDocMeta(d1.id, { status: 'review' });
  assert.ok(updated);
  assert.is(updated!.status, 'review');

  const fetchedBySlug = store.getDoc(d1.slug);
  assert.ok(fetchedBySlug);
  assert.is(fetchedBySlug!.id, d1.id);

  store.close();
});

storeSuite('rebases stale client operations against intervening server revisions', async () => {
  const store = await WorkspaceStore.open(':memory:');
  const doc = store.createDoc({
    title: 'Concurrent Spec',
    content: 'alpha gamma',
  });

  const op1 = new TextOperation().retain(6).insert('beta ').retain(5);
  const res1 = store.applyRevision(doc.id, 0, 'elena', op1);
  assert.is(res1.document.revision, 1);
  assert.is(res1.document.content, 'alpha beta gamma');

  const staleOp2 = new TextOperation().retain(11).insert(' delta');
  const res2 = store.applyRevision(doc.id, 0, 'marcus', staleOp2);
  assert.is(res2.document.revision, 2);
  assert.is(res2.document.content, 'alpha beta gamma delta');

  const history = store.getRevisions(doc.id, 10);
  assert.is(history.length, 2);
  assert.is(history[0].rev, 2);
  assert.is(history[1].rev, 1);

  store.close();
});

storeSuite('creates snapshots, computes line diffs, and restores snapshots', async () => {
  const store = await WorkspaceStore.open(':memory:');
  const doc = store.createDoc({
    title: 'RFC Snapshot Test',
    content: 'line one\nline two',
  });

  const snap = store.createSnapshot(doc.id, 'v1 baseline', 'priya');
  assert.is(snap.rev, 0);

  const edit = TextOperation.diffToOperation(doc.content, 'line one\nline two updated\nline three');
  store.applyRevision(doc.id, 0, 'priya', edit);

  const diff = store.diffSnapshot(doc.id, snap.id);
  assert.ok(diff.some((line) => line.type === 'remove' && line.text === 'line two'));
  assert.ok(diff.some((line) => line.type === 'add' && line.text === 'line three'));

  const restored = store.restoreSnapshot(doc.id, snap.id, 'devon');
  assert.is(restored.document.content, 'line one\nline two');
  assert.is(restored.document.revision, 2);

  store.close();
});

storeSuite.run();

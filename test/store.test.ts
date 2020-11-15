import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { suite } from 'uvu';
import * as assert from 'uvu/assert';
import { TextOperation } from '../src/shared/ot';
import { computeLineDiff, WorkspaceStore } from '../src/server/store';
import { seedWorkspace } from '../scripts/seed';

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

storeSuite('persists documents, revisions, and snapshots to sqlite file on disk', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'collabmark-store-'));
  const dbPath = path.join(tmpDir, 'workspace.sqlite');

  try {
    const store1 = await WorkspaceStore.open(dbPath);
    await seedWorkspace(store1);
    const docsBefore = store1.listDocs();
    assert.is(docsBefore.length, 4);
    store1.close();

    const store2 = await WorkspaceStore.open(dbPath);
    await seedWorkspace(store2);
    const docsAfter = store2.listDocs();
    assert.is(docsAfter.length, 4);
    const rfc14 = store2.getDoc('rfc-014');
    assert.ok(rfc14);
    assert.is(rfc14!.revision, 1);
    assert.is(store2.listSnapshots('rfc-014').length, 1);
    store2.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

storeSuite('computeLineDiff handles insertions and deletions accurately', () => {
  const diff = computeLineDiff('a\nb\nc', 'a\nx\nc\nd');
  assert.ok(diff.some((l) => l.type === 'remove' && l.text === 'b'));
  assert.ok(diff.some((l) => l.type === 'add' && l.text === 'x'));
  assert.ok(diff.some((l) => l.type === 'add' && l.text === 'd'));
});

storeSuite('rejects invalid RFC statuses, missing documents, and cross-doc snapshots', async () => {
  const store = await WorkspaceStore.open(':memory:');
  assert.is(store.getDoc('nonexistent'), null);
  assert.throws(() => store.createDoc({ title: 'Bad', status: 'archived' as any }));

  const d1 = store.createDoc({ title: 'Doc One', content: 'one' });
  const d2 = store.createDoc({ title: 'Doc Two', content: 'two' });
  const snap1 = store.createSnapshot(d1.id, 's1', 'elena');
  assert.throws(() => store.restoreSnapshot(d2.id, snap1.id, 'elena'), /Snapshot not found/);
  store.close();
});

storeSuite.run();

import * as React from 'react';
import * as ReactDOMServer from 'react-dom/server';
import { suite } from 'uvu';
import * as assert from 'uvu/assert';
import { ClientSyncSession, OutboundOp } from '../src/client/client-sync';
import { App } from '../src/client/App';
import { DocSidebar } from '../src/client/components/DocSidebar';
import { PresenceBar } from '../src/client/components/PresenceBar';
import { EditorPane } from '../src/client/components/EditorPane';
import { PreviewPane } from '../src/client/components/PreviewPane';
import { RevisionTimeline } from '../src/client/components/RevisionTimeline';
import { TextOperation } from '../src/shared/ot';
import { CollaboratorPresence, RfcDocument } from '../src/shared/types';

const uiSuite = suite('ui');

uiSuite('ClientSyncSession transitions through Synchronized, AwaitingConfirm, and AwaitingWithBuffer', () => {
  const sent: OutboundOp[] = [];
  const session = new ClientSyncSession('alpha', 0, (op) => sent.push(op));

  assert.is(session.getStateName(), 'Synchronized');

  session.applyLocalText('alpha beta');
  assert.is(session.getStateName(), 'AwaitingConfirm');
  assert.is(sent.length, 1);

  session.applyLocalText('alpha beta gamma');
  assert.is(session.getStateName(), 'AwaitingWithBuffer');
  assert.is(sent.length, 1);

  const remoteInsert = new TextOperation().insert('00 ').retain(5);
  session.applyRemoteOperation(remoteInsert.toJSON(), 1);
  assert.is(session.content, '00 alpha beta gamma');
  assert.is(session.revision, 1);
  assert.is(session.getStateName(), 'AwaitingWithBuffer');

  session.serverAck(2);
  assert.is(session.getStateName(), 'AwaitingConfirm');
  assert.is(sent.length, 2);
  assert.is(sent[1].baseRev, 2);

  session.serverAck(3);
  assert.is(session.getStateName(), 'Synchronized');
  assert.is(session.hasPendingEdits(), false);
});

uiSuite('App and workspace components render semantic HTML via ReactDOMServer', () => {
  const doc: RfcDocument = {
    id: 'rfc-014',
    slug: 'rfc-014-rate-limiter',
    title: 'RFC-014: Sliding-Window Rate Limiter',
    status: 'accepted',
    content: '# Sliding-Window Rate Limiter\n\n## Overview\nToken bucket thresholds per tenant.',
    revision: 4,
    updated_at: '2020-11-12T19:32:25.000Z',
  };

  const peers: CollaboratorPresence[] = [
    {
      clientId: 'cli-1',
      name: 'Elena Rostova',
      color: '#2563eb',
      cursor: { anchor: 10, head: 14 },
      lastSeenAt: '2020-11-12T19:32:25.000Z',
    },
  ];

  const html = ReactDOMServer.renderToString(
    React.createElement(App, {
      initialDocs: [doc],
      initialDoc: doc,
      initialPeers: peers,
    })
  );

  assert.ok(html.includes('CollabMark'));
  assert.ok(html.includes('RFC-014: Sliding-Window Rate Limiter'));
  assert.ok(html.includes('Elena Rostova'));
  assert.ok(html.includes('Token bucket thresholds per tenant.'));
  assert.ok(html.includes('rev 4'));

  const emptyHtml = ReactDOMServer.renderToString(React.createElement(App, {}));
  assert.ok(emptyHtml.includes('Select an RFC document from the sidebar'));
});

uiSuite('PreviewPane renders headings outline and strips unsafe script tags', () => {
  const html = ReactDOMServer.renderToString(
    React.createElement(PreviewPane, {
      content: '# Protocol Spec\n## Rollout Plan\n<script>alert(1)</script>\nSafe text.',
    })
  );

  assert.ok(html.includes('Protocol Spec'));
  assert.ok(html.includes('Rollout Plan'));
  assert.ok(html.includes('Safe text.'));
  assert.not.ok(html.includes('<script>'));
});

uiSuite('RevisionTimeline and PresenceBar render snapshots, diffs, and controls', () => {
  const noop = () => undefined;

  const sidebarHtml = ReactDOMServer.renderToString(
    React.createElement(DocSidebar, {
      docs: [],
      activeDocId: null,
      searchQuery: '',
      statusFilter: 'all',
      onSearchChange: noop,
      onStatusFilterChange: noop,
      onSelectDoc: noop,
      onCreateDoc: noop,
    })
  );
  assert.ok(sidebarHtml.includes('No documents match the current filter.'));

  const presenceHtml = ReactDOMServer.renderToString(
    React.createElement(PresenceBar, {
      title: 'RFC-019',
      status: 'review',
      revision: 3,
      connected: true,
      syncState: 'AwaitingWithBuffer',
      peers: [],
      content: 'hello',
      showHistory: true,
      onStatusChange: noop,
      onToggleHistory: noop,
      onSaveSnapshot: noop,
    })
  );
  assert.ok(presenceHtml.includes('Buffered'));

  const editorHtml = ReactDOMServer.renderToString(
    React.createElement(EditorPane, {
      content: 'line1\nline2',
      localCursor: { anchor: 0, head: 2 },
      peers: [],
      onChange: noop,
      onCursorChange: noop,
    })
  );
  assert.ok(editorHtml.includes('2 lines'));

  const closedDrawer = ReactDOMServer.renderToString(
    React.createElement(RevisionTimeline, {
      open: false,
      revisions: [],
      snapshots: [],
      selectedSnapshotId: null,
      diffLines: [],
      onClose: noop,
      onCreateSnapshot: noop,
      onSelectSnapshot: noop,
      onRestoreSnapshot: noop,
    })
  );
  assert.is(closedDrawer, '');

  const openDrawer = ReactDOMServer.renderToString(
    React.createElement(RevisionTimeline, {
      open: true,
      revisions: [
        {
          doc_id: 'rfc-014',
          rev: 2,
          author_id: 'priya',
          op_json: '[5,"!"]',
          created_at: '2020-11-12T19:32:25.000Z',
        },
      ],
      snapshots: [
        {
          id: 'snap-1',
          doc_id: 'rfc-014',
          rev: 1,
          label: 'Pre-Review',
          content: 'old line',
          created_by: 'elena',
          created_at: '2020-11-12T19:00:00.000Z',
        },
      ],
      selectedSnapshotId: 'snap-1',
      diffLines: [
        { type: 'remove', text: 'old line', lineNumber: 1 },
        { type: 'add', text: 'new line', lineNumber: 1 },
      ],
      onClose: noop,
      onCreateSnapshot: noop,
      onSelectSnapshot: noop,
      onRestoreSnapshot: noop,
    })
  );
  assert.ok(openDrawer.includes('Pre-Review'));
  assert.ok(openDrawer.includes('Diff vs Current'));
  assert.ok(openDrawer.includes('new line'));
});

uiSuite('EditorPane renders remote collaborator caret indicators and ClientSyncSession guards acks', () => {
  const session = new ClientSyncSession('seed', 0);
  assert.throws(() => session.serverAck(1), /Unexpected serverAck/);

  const html = ReactDOMServer.renderToString(
    React.createElement(EditorPane, {
      content: 'first line\nsecond line',
      localCursor: { anchor: 0, head: 0 },
      peers: [
        {
          clientId: 'p1',
          name: 'Priya Nair',
          color: '#059669',
          cursor: { anchor: 11, head: 14 },
          lastSeenAt: '2020-11-12T19:32:25.000Z',
        },
      ],
      onChange: () => undefined,
      onCursorChange: () => undefined,
    })
  );
  assert.ok(html.includes('Priya Nair'));
  assert.ok(html.includes('L2:C4'));
});

uiSuite.run();

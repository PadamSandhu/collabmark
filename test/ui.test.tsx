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

uiSuite.run();

import * as React from 'react';
import {
  CollaboratorPresence,
  CursorRange,
  DiffLine,
  DocStatus,
  RevisionRecord,
  RfcDocument,
  RfcDocumentSummary,
  ServerWsMessage,
  SnapshotRecord,
} from '../shared/types';
import { ClientSyncSession, SyncStateName } from './client-sync';
import { DocSidebar } from './components/DocSidebar';
import { PresenceBar } from './components/PresenceBar';
import { EditorPane } from './components/EditorPane';
import { PreviewPane } from './components/PreviewPane';
import { RevisionTimeline } from './components/RevisionTimeline';

export interface AppProps {
  initialDocs?: RfcDocumentSummary[];
  initialDoc?: RfcDocument | null;
  initialPeers?: CollaboratorPresence[];
  initialRevisions?: RevisionRecord[];
  initialSnapshots?: SnapshotRecord[];
  clientName?: string;
  apiBase?: string;
  wsUrl?: string;
}

export const App: React.FC<AppProps> = ({
  initialDocs = [],
  initialDoc = null,
  initialPeers = [],
  initialRevisions = [],
  initialSnapshots = [],
  clientName = 'Elena Rostova',
  apiBase = '',
  wsUrl,
}) => {
  const [docs, setDocs] = React.useState<RfcDocumentSummary[]>(initialDocs);
  const [activeDoc, setActiveDoc] = React.useState<RfcDocument | null>(initialDoc);
  const [content, setContent] = React.useState<string>(
    initialDoc ? initialDoc.content : ''
  );
  const [revision, setRevision] = React.useState<number>(
    initialDoc ? initialDoc.revision : 0
  );
  const [peers, setPeers] = React.useState<CollaboratorPresence[]>(initialPeers);
  const [revisions, setRevisions] = React.useState<RevisionRecord[]>(initialRevisions);
  const [snapshots, setSnapshots] = React.useState<SnapshotRecord[]>(initialSnapshots);
  const [selectedSnapshotId, setSelectedSnapshotId] = React.useState<string | null>(null);
  const [diffLines, setDiffLines] = React.useState<DiffLine[]>([]);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<DocStatus | 'all'>('all');
  const [showHistory, setShowHistory] = React.useState(false);
  const [connected, setConnected] = React.useState(false);
  const [syncState, setSyncState] = React.useState<SyncStateName>('Synchronized');
  const [localCursor, setLocalCursor] = React.useState<CursorRange | null>(null);

  const clientIdRef = React.useRef<string>(
    `cli_${Math.random().toString(36).slice(2, 10)}`
  );
  const wsRef = React.useRef<WebSocket | null>(null);
  const sessionRef = React.useRef<ClientSyncSession>(
    new ClientSyncSession(
      initialDoc ? initialDoc.content : '',
      initialDoc ? initialDoc.revision : 0
    )
  );

  const loadDocs = React.useCallback(
    async (query: string, status: DocStatus | 'all') => {
      if (typeof fetch !== 'function') {
        return;
      }
      const params = new URLSearchParams();
      if (query.trim()) {
        params.set('q', query.trim());
      }
      if (status !== 'all') {
        params.set('status', status);
      }
      const res = await fetch(`${apiBase}/api/docs?${params.toString()}`);
      if (res.ok) {
        const body = await res.json();
        setDocs(body.docs || []);
      }
    },
    [apiBase]
  );

  const loadDoc = React.useCallback(
    async (docId: string) => {
      if (typeof fetch !== 'function') {
        return;
      }
      const [docRes, revRes] = await Promise.all([
        fetch(`${apiBase}/api/docs/${encodeURIComponent(docId)}`),
        fetch(`${apiBase}/api/docs/${encodeURIComponent(docId)}/revisions`),
      ]);
      if (docRes.ok) {
        const data = await docRes.json();
        const doc: RfcDocument = data.doc;
        setActiveDoc(doc);
        setContent(doc.content);
        setRevision(doc.revision);
        setSnapshots(data.snapshots || []);
        setPeers(data.peers || []);
        setSelectedSnapshotId(null);
        setDiffLines([]);
        sessionRef.current.reset(doc.content, doc.revision);
        setSyncState(sessionRef.current.getStateName());
      }
      if (revRes.ok) {
        const revData = await revRes.json();
        setRevisions(revData.revisions || []);
      }
    },
    [apiBase]
  );

  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof WebSocket === 'undefined') {
      return;
    }
    if (!activeDoc) {
      return;
    }

    const targetUrl =
      wsUrl ||
      `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${
        window.location.host
      }/ws`;
    const ws = new WebSocket(targetUrl);
    wsRef.current = ws;

    sessionRef.current.setSendHandler((outbound) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'op',
            docId: activeDoc.id,
            clientId: clientIdRef.current,
            baseRev: outbound.baseRev,
            op: outbound.op,
            opId: outbound.opId,
          })
        );
      }
    });

    ws.onopen = () => {
      setConnected(true);
      ws.send(
        JSON.stringify({
          type: 'join',
          docId: activeDoc.id,
          clientId: clientIdRef.current,
          name: clientName,
        })
      );
    };

    ws.onmessage = (event) => {
      const msg = JSON.parse(String(event.data)) as ServerWsMessage;
      if (msg.type === 'joined') {
        sessionRef.current.reset(msg.content, msg.revision);
        setContent(msg.content);
        setRevision(msg.revision);
        setPeers(msg.peers);
        setSyncState(sessionRef.current.getStateName());
      } else if (msg.type === 'ack') {
        sessionRef.current.serverAck(msg.revision);
        setRevision(msg.revision);
        setSyncState(sessionRef.current.getStateName());
      } else if (msg.type === 'op') {
        sessionRef.current.applyRemoteOperation(msg.op, msg.revision);
        setContent(sessionRef.current.content);
        setRevision(sessionRef.current.revision);
        setLocalCursor(sessionRef.current.cursor);
        setSyncState(sessionRef.current.getStateName());
      } else if (msg.type === 'presence') {
        setPeers(msg.peers);
      } else if (msg.type === 'cursor') {
        setPeers((prev) =>
          prev.map((peer) =>
            peer.clientId === msg.clientId
              ? { ...peer, cursor: msg.cursor }
              : peer
          )
        );
      } else if (msg.type === 'restored') {
        sessionRef.current.reset(msg.content, msg.revision);
        setContent(msg.content);
        setRevision(msg.revision);
        setSyncState(sessionRef.current.getStateName());
      }
    };

    ws.onclose = () => {
      setConnected(false);
    };

    return () => {
      ws.close();
      wsRef.current = null;
    };
  }, [activeDoc ? activeDoc.id : null, clientName, wsUrl]);

  const handleEditorChange = (nextText: string, nextCursor: CursorRange | null) => {
    sessionRef.current.applyLocalText(nextText, nextCursor);
    setContent(sessionRef.current.content);
    setLocalCursor(sessionRef.current.cursor);
    setSyncState(sessionRef.current.getStateName());
  };

  const handleCursorChange = (cursor: CursorRange | null) => {
    setLocalCursor(cursor);
    sessionRef.current.cursor = cursor;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN && activeDoc) {
      wsRef.current.send(
        JSON.stringify({
          type: 'cursor',
          docId: activeDoc.id,
          clientId: clientIdRef.current,
          cursor,
        })
      );
    }
  };

  const handleCreateDoc = async (title: string, status: DocStatus) => {
    if (typeof fetch !== 'function') {
      return;
    }
    const res = await fetch(`${apiBase}/api/docs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, status }),
    });
    if (res.ok) {
      const data = await res.json();
      await loadDocs(searchQuery, statusFilter);
      await loadDoc(data.doc.id);
    }
  };

  const handleStatusChange = async (status: DocStatus) => {
    if (!activeDoc || typeof fetch !== 'function') {
      return;
    }
    const res = await fetch(`${apiBase}/api/docs/${encodeURIComponent(activeDoc.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      const data = await res.json();
      setActiveDoc(data.doc);
      await loadDocs(searchQuery, statusFilter);
    }
  };

  const handleCreateSnapshot = async (label: string) => {
    if (!activeDoc || typeof fetch !== 'function') {
      return;
    }
    const res = await fetch(
      `${apiBase}/api/docs/${encodeURIComponent(activeDoc.id)}/snapshots`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label, createdBy: clientName }),
      }
    );
    if (res.ok) {
      const data = await res.json();
      setSnapshots((prev) => [data.snapshot, ...prev]);
      setShowHistory(true);
    }
  };

  const handleSelectSnapshot = async (snapshotId: string) => {
    if (!activeDoc || typeof fetch !== 'function') {
      return;
    }
    setSelectedSnapshotId(snapshotId);
    const res = await fetch(
      `${apiBase}/api/docs/${encodeURIComponent(
        activeDoc.id
      )}/snapshots/${encodeURIComponent(snapshotId)}/diff`
    );
    if (res.ok) {
      const data = await res.json();
      setDiffLines(data.lines || []);
    }
  };

  const handleRestoreSnapshot = async (snapshotId: string) => {
    if (!activeDoc || typeof fetch !== 'function') {
      return;
    }
    const res = await fetch(
      `${apiBase}/api/docs/${encodeURIComponent(
        activeDoc.id
      )}/restore/${encodeURIComponent(snapshotId)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ restoredBy: clientName }),
      }
    );
    if (res.ok) {
      const data = await res.json();
      sessionRef.current.reset(data.doc.content, data.doc.revision);
      setContent(data.doc.content);
      setRevision(data.doc.revision);
      setSyncState(sessionRef.current.getStateName());
      await loadDoc(activeDoc.id);
    }
  };

  return (
    <div className="cm-shell">
      <DocSidebar
        docs={docs}
        activeDocId={activeDoc ? activeDoc.id : null}
        searchQuery={searchQuery}
        statusFilter={statusFilter}
        onSearchChange={(q) => {
          setSearchQuery(q);
          loadDocs(q, statusFilter);
        }}
        onStatusFilterChange={(st) => {
          setStatusFilter(st);
          loadDocs(searchQuery, st);
        }}
        onSelectDoc={(id) => loadDoc(id)}
        onCreateDoc={handleCreateDoc}
      />

      <main className="cm-workspace">
        {activeDoc ? (
          <>
            <PresenceBar
              title={activeDoc.title}
              status={activeDoc.status}
              revision={revision}
              connected={connected}
              syncState={syncState}
              peers={peers}
              content={content}
              showHistory={showHistory}
              onStatusChange={handleStatusChange}
              onToggleHistory={() => setShowHistory((v) => !v)}
              onSaveSnapshot={() =>
                handleCreateSnapshot(`Checkpoint r${revision}`)
              }
            />

            <div className="cm-split-stage">
              <div className="cm-split-panes">
                <EditorPane
                  content={content}
                  localCursor={localCursor}
                  peers={peers}
                  onChange={handleEditorChange}
                  onCursorChange={handleCursorChange}
                />
                <PreviewPane content={content} />
              </div>

              <RevisionTimeline
                open={showHistory}
                revisions={revisions}
                snapshots={snapshots}
                selectedSnapshotId={selectedSnapshotId}
                diffLines={diffLines}
                onClose={() => setShowHistory(false)}
                onCreateSnapshot={handleCreateSnapshot}
                onSelectSnapshot={handleSelectSnapshot}
                onRestoreSnapshot={handleRestoreSnapshot}
              />
            </div>
          </>
        ) : (
          <div className="cm-empty-workspace">
            <h1>CollabMark RFC Workspace</h1>
            <p>Select an RFC document from the sidebar or create a new draft.</p>
          </div>
        )}
      </main>
    </div>
  );
};

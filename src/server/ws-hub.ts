import * as http from 'http';
import WebSocket from 'ws';
import {
  ClientWsMessage,
  CollaboratorPresence,
  CursorRange,
  RfcDocument,
  ServerWsMessage,
} from '../shared/types';
import { TextOperation } from '../shared/ot';
import { clampCursor, transformCursor } from '../shared/cursor';
import { WorkspaceStore } from './store';

interface PeerSession {
  ws: WebSocket;
  docId: string;
  clientId: string;
  name: string;
  color: string;
  cursor: CursorRange | null;
  lastSeenAt: string;
  isAlive: boolean;
}

const PALETTE = [
  '#2563eb',
  '#059669',
  '#d97706',
  '#dc2626',
  '#7c3aed',
  '#0891b2',
];

function pickColor(clientId: string): string {
  let hash = 0;
  for (let i = 0; i < clientId.length; i++) {
    hash = (hash * 31 + clientId.charCodeAt(i)) | 0;
  }
  return PALETTE[Math.abs(hash) % PALETTE.length];
}

export class CollaborationHub {
  readonly wss: WebSocket.Server;
  private store: WorkspaceStore;
  private rooms: Map<string, Map<WebSocket, PeerSession>> = new Map();
  private sessions: Map<WebSocket, PeerSession> = new Map();
  private heartbeat: NodeJS.Timeout;

  constructor(server: http.Server, store: WorkspaceStore, path = '/ws') {
    this.store = store;
    this.wss = new WebSocket.Server({ server, path });
    this.wss.on('connection', (ws) => this.handleConnection(ws));

    this.heartbeat = setInterval(() => {
      for (const [ws, session] of this.sessions.entries()) {
        if (!session.isAlive) {
          ws.terminate();
          this.removePeer(ws);
          continue;
        }
        session.isAlive = false;
        if (ws.readyState === WebSocket.OPEN) {
          ws.ping();
        }
      }
    }, 30000);
    if (this.heartbeat.unref) {
      this.heartbeat.unref();
    }
  }

  close(): Promise<void> {
    clearInterval(this.heartbeat);
    for (const ws of this.sessions.keys()) {
      ws.terminate();
    }
    this.sessions.clear();
    this.rooms.clear();
    return new Promise((resolve) => {
      this.wss.close(() => resolve());
    });
  }

  getRoomPeers(docId: string): CollaboratorPresence[] {
    const room = this.rooms.get(docId);
    if (!room) {
      return [];
    }
    return Array.from(room.values()).map((peer) => ({
      clientId: peer.clientId,
      name: peer.name,
      color: peer.color,
      cursor: peer.cursor,
      lastSeenAt: peer.lastSeenAt,
    }));
  }

  notifyRestore(docId: string, document: RfcDocument, snapshotId: string): void {
    const room = this.rooms.get(docId);
    if (!room) {
      return;
    }
    for (const peer of room.values()) {
      peer.cursor = clampCursor(peer.cursor, document.content.length);
    }
    this.broadcast(docId, {
      type: 'restored',
      docId,
      revision: document.revision,
      content: document.content,
      snapshotId,
    });
  }

  private handleConnection(ws: WebSocket): void {
    ws.on('pong', () => {
      const session = this.sessions.get(ws);
      if (session) {
        session.isAlive = true;
      }
    });

    ws.on('message', (raw) => {
      let msg: ClientWsMessage;
      try {
        msg = JSON.parse(raw.toString()) as ClientWsMessage;
      } catch (_err) {
        this.send(ws, {
          type: 'error',
          code: 'INVALID_JSON',
          message: 'Message must be valid JSON',
        });
        return;
      }

      if (!msg || typeof msg.type !== 'string') {
        this.send(ws, {
          type: 'error',
          code: 'INVALID_MESSAGE',
          message: 'Missing message type',
        });
        return;
      }

      if (msg.type === 'join') {
        this.handleJoin(ws, msg);
      } else if (msg.type === 'op') {
        this.handleOp(ws, msg);
      } else if (msg.type === 'cursor') {
        this.handleCursor(ws, msg);
      } else {
        this.send(ws, {
          type: 'error',
          code: 'UNKNOWN_TYPE',
          message: 'Unsupported message type',
        });
      }
    });

    ws.on('close', () => this.removePeer(ws));
    ws.on('error', () => this.removePeer(ws));
  }

  private handleJoin(
    ws: WebSocket,
    msg: Extract<ClientWsMessage, { type: 'join' }>
  ): void {
    const doc = this.store.getDoc(msg.docId);
    if (!doc) {
      this.send(ws, {
        type: 'error',
        code: 'DOC_NOT_FOUND',
        message: `Document ${msg.docId} not found`,
      });
      return;
    }

    this.removePeer(ws);

    const session: PeerSession = {
      ws,
      docId: doc.id,
      clientId: msg.clientId,
      name: (msg.name || 'Anonymous').slice(0, 48),
      color: msg.color || pickColor(msg.clientId),
      cursor: null,
      lastSeenAt: new Date().toISOString(),
      isAlive: true,
    };

    let room = this.rooms.get(doc.id);
    if (!room) {
      room = new Map();
      this.rooms.set(doc.id, room);
    }
    room.set(ws, session);
    this.sessions.set(ws, session);

    const peers = this.getRoomPeers(doc.id);
    this.send(ws, {
      type: 'joined',
      docId: doc.id,
      revision: doc.revision,
      content: doc.content,
      status: doc.status,
      title: doc.title,
      peers,
    });

    this.broadcast(
      doc.id,
      {
        type: 'presence',
        docId: doc.id,
        peers,
      },
      ws
    );
  }

  private handleOp(
    ws: WebSocket,
    msg: Extract<ClientWsMessage, { type: 'op' }>
  ): void {
    const session = this.sessions.get(ws);
    if (!session || session.docId !== msg.docId) {
      this.send(ws, {
        type: 'error',
        code: 'NOT_JOINED',
        message: 'Join document room before submitting operations',
      });
      return;
    }

    try {
      const incomingOp = TextOperation.fromJSON(msg.op);
      const { document, appliedOp } = this.store.applyRevision(
        session.docId,
        msg.baseRev,
        session.clientId,
        incomingOp
      );

      session.lastSeenAt = new Date().toISOString();
      const room = this.rooms.get(session.docId);
      if (room) {
        for (const peer of room.values()) {
          if (peer.ws !== ws && peer.cursor) {
            peer.cursor = transformCursor(peer.cursor, appliedOp, false);
          }
        }
      }

      this.send(ws, {
        type: 'ack',
        docId: session.docId,
        revision: document.revision,
        opId: msg.opId,
      });

      this.broadcast(
        session.docId,
        {
          type: 'op',
          docId: session.docId,
          clientId: session.clientId,
          revision: document.revision,
          op: appliedOp.toJSON(),
        },
        ws
      );
    } catch (err) {
      this.send(ws, {
        type: 'error',
        code: 'OP_REJECTED',
        message: err instanceof Error ? err.message : 'Failed to apply operation',
      });
    }
  }

  private handleCursor(
    ws: WebSocket,
    msg: Extract<ClientWsMessage, { type: 'cursor' }>
  ): void {
    const session = this.sessions.get(ws);
    if (!session || session.docId !== msg.docId) {
      return;
    }
    const doc = this.store.getDoc(session.docId);
    if (!doc) {
      return;
    }
    session.cursor = clampCursor(msg.cursor, doc.content.length);
    session.lastSeenAt = new Date().toISOString();

    this.broadcast(
      session.docId,
      {
        type: 'cursor',
        docId: session.docId,
        clientId: session.clientId,
        cursor: session.cursor,
      },
      ws
    );
  }

  private removePeer(ws: WebSocket): void {
    const session = this.sessions.get(ws);
    if (!session) {
      return;
    }
    this.sessions.delete(ws);
    const room = this.rooms.get(session.docId);
    if (room) {
      room.delete(ws);
      if (room.size === 0) {
        this.rooms.delete(session.docId);
      } else {
        this.broadcast(session.docId, {
          type: 'presence',
          docId: session.docId,
          peers: this.getRoomPeers(session.docId),
        });
      }
    }
  }

  private send(ws: WebSocket, payload: ServerWsMessage): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  private broadcast(
    docId: string,
    payload: ServerWsMessage,
    exclude?: WebSocket
  ): void {
    const room = this.rooms.get(docId);
    if (!room) {
      return;
    }
    const encoded = JSON.stringify(payload);
    for (const ws of room.keys()) {
      if (ws !== exclude && ws.readyState === WebSocket.OPEN) {
        ws.send(encoded);
      }
    }
  }
}

export type DocStatus = 'draft' | 'review' | 'accepted' | 'superseded';

export type OpComponent = number | string;

export interface CursorRange {
  anchor: number;
  head: number;
}

export interface CollaboratorPresence {
  clientId: string;
  name: string;
  color: string;
  cursor: CursorRange | null;
  lastSeenAt: string;
}

export interface RfcDocument {
  id: string;
  slug: string;
  title: string;
  status: DocStatus;
  content: string;
  revision: number;
  updated_at: string;
}

export interface RfcDocumentSummary {
  id: string;
  slug: string;
  title: string;
  status: DocStatus;
  revision: number;
  updated_at: string;
}

export interface RevisionRecord {
  doc_id: string;
  rev: number;
  author_id: string;
  op_json: string;
  created_at: string;
}

export interface SnapshotRecord {
  id: string;
  doc_id: string;
  rev: number;
  label: string;
  content: string;
  created_by: string;
  created_at: string;
}

export interface DiffLine {
  type: 'equal' | 'add' | 'remove';
  text: string;
  lineNumber: number;
}

export type ClientWsMessage =
  | {
      type: 'join';
      docId: string;
      clientId: string;
      name: string;
      color?: string;
    }
  | {
      type: 'op';
      docId: string;
      clientId: string;
      baseRev: number;
      op: OpComponent[];
      opId?: string;
    }
  | {
      type: 'cursor';
      docId: string;
      clientId: string;
      cursor: CursorRange | null;
    };

export type ServerWsMessage =
  | {
      type: 'joined';
      docId: string;
      revision: number;
      content: string;
      status: DocStatus;
      title: string;
      peers: CollaboratorPresence[];
    }
  | {
      type: 'ack';
      docId: string;
      revision: number;
      opId?: string;
    }
  | {
      type: 'op';
      docId: string;
      clientId: string;
      revision: number;
      op: OpComponent[];
    }
  | {
      type: 'cursor';
      docId: string;
      clientId: string;
      cursor: CursorRange | null;
    }
  | {
      type: 'presence';
      docId: string;
      peers: CollaboratorPresence[];
    }
  | {
      type: 'restored';
      docId: string;
      revision: number;
      content: string;
      snapshotId: string;
    }
  | {
      type: 'error';
      code: string;
      message: string;
    };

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


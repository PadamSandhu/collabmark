import * as fs from 'fs';
import * as path from 'path';
import initSqlJs, { SqlDatabase } from 'sql.js';
import { nanoid } from 'nanoid';
import {
  DiffLine,
  DocStatus,
  RevisionRecord,
  RfcDocument,
  RfcDocumentSummary,
  SnapshotRecord,
} from '../shared/types';
import { TextOperation } from '../shared/ot';
import { SCHEMA_SQL } from './schema';

const VALID_STATUSES: DocStatus[] = ['draft', 'review', 'accepted', 'superseded'];

export function isValidStatus(value: string): value is DocStatus {
  return VALID_STATUSES.includes(value as DocStatus);
}

function slugify(title: string): string {
  const base = title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || `rfc-${nanoid(6).toLowerCase()}`;
}

function mapDoc(row: Record<string, any>): RfcDocument {
  return {
    id: String(row.id),
    slug: String(row.slug),
    title: String(row.title),
    status: String(row.status) as DocStatus,
    content: String(row.content),
    revision: Number(row.revision),
    updated_at: String(row.updated_at),
  };
}

function mapRevision(row: Record<string, any>): RevisionRecord {
  return {
    doc_id: String(row.doc_id),
    rev: Number(row.rev),
    author_id: String(row.author_id),
    op_json: String(row.op_json),
    created_at: String(row.created_at),
  };
}

function mapSnapshot(row: Record<string, any>): SnapshotRecord {
  return {
    id: String(row.id),
    doc_id: String(row.doc_id),
    rev: Number(row.rev),
    label: String(row.label),
    content: String(row.content),
    created_by: String(row.created_by),
    created_at: String(row.created_at),
  };
}

export interface CreateDocInput {
  id?: string;
  slug?: string;
  title: string;
  status?: DocStatus;
  content?: string;
}

export interface ListDocsFilter {
  search?: string;
  status?: DocStatus | 'all';
}

export interface RevisionApplyResult {
  document: RfcDocument;
  appliedOp: TextOperation;
}

export class WorkspaceStore {
  private db: SqlDatabase;
  private dbPath: string;

  private constructor(db: SqlDatabase, dbPath: string) {
    this.db = db;
    this.dbPath = dbPath;
  }

  static async open(dbPath = ':memory:'): Promise<WorkspaceStore> {
    const wasmPath = require.resolve('sql.js/dist/sql-wasm.wasm');
    const wasmBinary = fs.readFileSync(wasmPath);
    const SQL = await initSqlJs({ wasmBinary });

    let existing: Buffer | null = null;
    if (dbPath !== ':memory:' && fs.existsSync(dbPath)) {
      existing = fs.readFileSync(dbPath);
    }

    const db = existing ? new SQL.Database(existing) : new SQL.Database();
    db.run('PRAGMA foreign_keys = ON;');
    db.run(SCHEMA_SQL);

    const store = new WorkspaceStore(db, dbPath);
    store.persist();
    return store;
  }

  close(): void {
    this.persist();
    this.db.close();
  }

  persist(): void {
    if (this.dbPath === ':memory:') {
      return;
    }
    const dir = path.dirname(this.dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const data = Buffer.from(this.db.export());
    const tmpPath = `${this.dbPath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, data);
    fs.renameSync(tmpPath, this.dbPath);
  }

  private queryAll<T>(
    sql: string,
    params: any[],
    mapper: (row: Record<string, any>) => T
  ): T[] {
    const stmt = this.db.prepare(sql);
    if (params.length > 0) {
      stmt.bind(params);
    }
    const rows: T[] = [];
    while (stmt.step()) {
      rows.push(mapper(stmt.getAsObject()));
    }
    stmt.free();
    return rows;
  }

  private queryOne<T>(
    sql: string,
    params: any[],
    mapper: (row: Record<string, any>) => T
  ): T | null {
    const rows = this.queryAll(sql, params, mapper);
    return rows.length > 0 ? rows[0] : null;
  }

  createDoc(input: CreateDocInput): RfcDocument {
    const title = (input.title || '').trim();
    if (!title) {
      throw new Error('Document title is required');
    }
    const status = input.status || 'draft';
    if (!isValidStatus(status)) {
      throw new Error(`Invalid RFC status: ${status}`);
    }
    const id = input.id || `doc_${nanoid(10)}`;
    const baseSlug = input.slug ? slugify(input.slug) : slugify(title);
    const existingSlug = this.getDocBySlug(baseSlug);
    const slug = existingSlug ? `${baseSlug}-${nanoid(4).toLowerCase()}` : baseSlug;
    const content = input.content !== undefined ? input.content : `# ${title}\n\n`;
    const now = new Date().toISOString();

    this.db.run(
      `INSERT INTO documents (id, slug, title, status, content, revision, updated_at)
       VALUES (?, ?, ?, ?, ?, 0, ?)`,
      [id, slug, title, status, content, now]
    );
    this.persist();
    return this.getDoc(id)!;
  }

  getDoc(id: string): RfcDocument | null {
    return this.queryOne(
      `SELECT id, slug, title, status, content, revision, updated_at
       FROM documents WHERE id = ? OR slug = ? LIMIT 1`,
      [id, id],
      mapDoc
    );
  }

  getDocBySlug(slug: string): RfcDocument | null {
    return this.queryOne(
      `SELECT id, slug, title, status, content, revision, updated_at
       FROM documents WHERE slug = ? LIMIT 1`,
      [slug],
      mapDoc
    );
  }

  listDocs(filter: ListDocsFilter = {}): RfcDocumentSummary[] {
    const conditions: string[] = [];
    const params: any[] = [];

    if (filter.status && filter.status !== 'all') {
      if (!isValidStatus(filter.status)) {
        throw new Error(`Invalid status filter: ${filter.status}`);
      }
      conditions.push('status = ?');
      params.push(filter.status);
    }

    if (filter.search && filter.search.trim().length > 0) {
      const term = `%${filter.search.trim().toLowerCase()}%`;
      conditions.push('(LOWER(title) LIKE ? OR LOWER(slug) LIKE ? OR LOWER(content) LIKE ?)');
      params.push(term, term, term);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    return this.queryAll(
      `SELECT id, slug, title, status, revision, updated_at
       FROM documents ${where} ORDER BY updated_at DESC, id ASC`,
      params,
      (row) => ({
        id: String(row.id),
        slug: String(row.slug),
        title: String(row.title),
        status: String(row.status) as DocStatus,
        revision: Number(row.revision),
        updated_at: String(row.updated_at),
      })
    );
  }

  updateDocMeta(
    id: string,
    patch: { title?: string; status?: DocStatus }
  ): RfcDocument | null {
    const existing = this.getDoc(id);
    if (!existing) {
      return null;
    }
    const title = patch.title !== undefined ? patch.title.trim() : existing.title;
    if (!title) {
      throw new Error('Title cannot be empty');
    }
    const status = patch.status !== undefined ? patch.status : existing.status;
    if (!isValidStatus(status)) {
      throw new Error(`Invalid RFC status: ${status}`);
    }
    const now = new Date().toISOString();
    this.db.run(
      `UPDATE documents SET title = ?, status = ?, updated_at = ? WHERE id = ?`,
      [title, status, now, existing.id]
    );
    this.persist();
    return this.getDoc(existing.id);
  }

  getRevisionsAfter(docId: string, afterRev: number): RevisionRecord[] {
    return this.queryAll(
      `SELECT doc_id, rev, author_id, op_json, created_at
       FROM revisions WHERE doc_id = ? AND rev > ? ORDER BY rev ASC`,
      [docId, afterRev],
      mapRevision
    );
  }

  getRevisions(docId: string, limit = 100): RevisionRecord[] {
    const doc = this.getDoc(docId);
    if (!doc) {
      return [];
    }
    return this.queryAll(
      `SELECT doc_id, rev, author_id, op_json, created_at
       FROM revisions WHERE doc_id = ? ORDER BY rev DESC LIMIT ?`,
      [doc.id, limit],
      mapRevision
    );
  }

  applyRevision(
    docId: string,
    baseRev: number,
    authorId: string,
    incomingOp: TextOperation
  ): RevisionApplyResult {
    const doc = this.getDoc(docId);
    if (!doc) {
      throw new Error(`Document not found: ${docId}`);
    }
    if (!Number.isInteger(baseRev) || baseRev < 0 || baseRev > doc.revision) {
      throw new Error(
        `Invalid base revision ${baseRev} for document at revision ${doc.revision}`
      );
    }

    let transformed = incomingOp;
    if (baseRev < doc.revision) {
      const intervening = this.getRevisionsAfter(doc.id, baseRev);
      if (intervening.length !== doc.revision - baseRev) {
        throw new Error('Revision history gap detected during OT rebase');
      }
      for (const record of intervening) {
        const serverOp = TextOperation.fromJSON(JSON.parse(record.op_json));
        const [rebased] = TextOperation.transform(transformed, serverOp);
        transformed = rebased;
      }
    }

    const nextContent = transformed.apply(doc.content);
    const nextRevision = doc.revision + 1;
    const now = new Date().toISOString();
    const opJson = JSON.stringify(transformed.toJSON());

    this.db.run('BEGIN TRANSACTION;');
    try {
      this.db.run(
        `INSERT INTO revisions (doc_id, rev, author_id, op_json, created_at)
         VALUES (?, ?, ?, ?, ?)`,
        [doc.id, nextRevision, authorId, opJson, now]
      );
      this.db.run(
        `UPDATE documents SET content = ?, revision = ?, updated_at = ? WHERE id = ?`,
        [nextContent, nextRevision, now, doc.id]
      );
      this.db.run('COMMIT;');
    } catch (err) {
      this.db.run('ROLLBACK;');
      throw err;
    }

    this.persist();
    return {
      document: this.getDoc(doc.id)!,
      appliedOp: transformed,
    };
  }

  createSnapshot(docId: string, label: string, createdBy: string): SnapshotRecord {
    const doc = this.getDoc(docId);
    if (!doc) {
      throw new Error(`Document not found: ${docId}`);
    }
    const cleanLabel = (label || '').trim() || `Revision ${doc.revision}`;
    const id = `snap_${nanoid(10)}`;
    const now = new Date().toISOString();

    this.db.run(
      `INSERT INTO snapshots (id, doc_id, rev, label, content, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, doc.id, doc.revision, cleanLabel, doc.content, createdBy || 'system', now]
    );
    this.persist();
    return this.getSnapshot(id)!;
  }

  getSnapshot(snapshotId: string): SnapshotRecord | null {
    return this.queryOne(
      `SELECT id, doc_id, rev, label, content, created_by, created_at
       FROM snapshots WHERE id = ? LIMIT 1`,
      [snapshotId],
      mapSnapshot
    );
  }

  listSnapshots(docId: string): SnapshotRecord[] {
    const doc = this.getDoc(docId);
    if (!doc) {
      return [];
    }
    return this.queryAll(
      `SELECT id, doc_id, rev, label, content, created_by, created_at
       FROM snapshots WHERE doc_id = ? ORDER BY rev DESC, created_at DESC`,
      [doc.id],
      mapSnapshot
    );
  }

  diffSnapshot(docId: string, snapshotId: string): DiffLine[] {
    const doc = this.getDoc(docId);
    if (!doc) {
      throw new Error(`Document not found: ${docId}`);
    }
    const snap = this.getSnapshot(snapshotId);
    if (!snap || snap.doc_id !== doc.id) {
      throw new Error(`Snapshot not found: ${snapshotId}`);
    }
    return computeLineDiff(snap.content, doc.content);
  }

  restoreSnapshot(
    docId: string,
    snapshotId: string,
    restoredBy: string
  ): RevisionApplyResult {
    const doc = this.getDoc(docId);
    if (!doc) {
      throw new Error(`Document not found: ${docId}`);
    }
    const snap = this.getSnapshot(snapshotId);
    if (!snap || snap.doc_id !== doc.id) {
      throw new Error(`Snapshot not found: ${snapshotId}`);
    }
    const restoreOp = TextOperation.diffToOperation(doc.content, snap.content);
    return this.applyRevision(doc.id, doc.revision, restoredBy || 'restore', restoreOp);
  }
}

export function computeLineDiff(oldText: string, newText: string): DiffLine[] {
  const a = oldText.split('\n');
  const b = newText.split('\n');
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  let lineNum = 1;

  while (i < m && j < n) {
    if (a[i] === b[j]) {
      lines.push({ type: 'equal', text: a[i], lineNumber: lineNum++ });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      lines.push({ type: 'remove', text: a[i++], lineNumber: lineNum });
    } else {
      lines.push({ type: 'add', text: b[j++], lineNumber: lineNum++ });
    }
  }

  while (i < m) {
    lines.push({ type: 'remove', text: a[i++], lineNumber: lineNum });
  }
  while (j < n) {
    lines.push({ type: 'add', text: b[j++], lineNumber: lineNum++ });
  }

  return lines;
}

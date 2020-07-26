export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft', 'review', 'accepted', 'superseded')),
  content TEXT NOT NULL DEFAULT '',
  revision INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS revisions (
  doc_id TEXT NOT NULL,
  rev INTEGER NOT NULL,
  author_id TEXT NOT NULL,
  op_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (doc_id, rev),
  FOREIGN KEY (doc_id) REFERENCES documents(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS snapshots (
  id TEXT PRIMARY KEY,
  doc_id TEXT NOT NULL,
  rev INTEGER NOT NULL,
  label TEXT NOT NULL,
  content TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (doc_id) REFERENCES documents(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_documents_status ON documents(status);
CREATE INDEX IF NOT EXISTS idx_revisions_doc_rev ON revisions(doc_id, rev);
CREATE INDEX IF NOT EXISTS idx_snapshots_doc_rev ON snapshots(doc_id, rev);
`;

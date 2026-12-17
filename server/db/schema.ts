export const schema = `
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY,
  source_key TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  markdown TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS image_assets (
  id TEXT PRIMARY KEY,
  fixture_key TEXT UNIQUE,
  storage_name TEXT NOT NULL UNIQUE,
  original_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL,
  width INTEGER,
  height INTEGER,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS document_image_occurrences (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  asset_id TEXT NOT NULL REFERENCES image_assets(id),
  markdown_src TEXT NOT NULL,
  alt_text TEXT NOT NULL,
  UNIQUE(document_id, id)
);
CREATE INDEX IF NOT EXISTS occurrences_by_document ON document_image_occurrences(document_id);
CREATE TABLE IF NOT EXISTS screenshot_edits (
  occurrence_id TEXT PRIMARY KEY REFERENCES document_image_occurrences(id) ON DELETE CASCADE,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  asset_id TEXT NOT NULL REFERENCES image_assets(id),
  schema_version INTEGER NOT NULL,
  revision INTEGER NOT NULL,
  state_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS screenshot_edits_by_document ON screenshot_edits(document_id);
CREATE TABLE IF NOT EXISTS export_jobs (
  sequence INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  document_id TEXT NOT NULL REFERENCES documents(id),
  document_revision INTEGER NOT NULL CHECK(document_revision > 0),
  snapshot TEXT NOT NULL CHECK(json_valid(snapshot)),
  status TEXT NOT NULL CHECK(status IN ('pending','processing','completed','failed')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts >= 0),
  created_at TEXT NOT NULL,
  started_at TEXT,
  completed_at TEXT,
  updated_at TEXT NOT NULL,
  output_name TEXT,
  error_code TEXT,
  error_message TEXT,
  CHECK((status = 'completed') = (output_name IS NOT NULL)),
  CHECK((status IN ('completed','failed')) = (completed_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS export_fifo ON export_jobs(status,sequence);
CREATE INDEX IF NOT EXISTS document_exports ON export_jobs(document_id,sequence);
CREATE INDEX IF NOT EXISTS export_expiry ON export_jobs(completed_at);
CREATE TABLE IF NOT EXISTS document_versions (
  id TEXT PRIMARY KEY NOT NULL,
  document_id TEXT NOT NULL REFERENCES documents(id),
  number INTEGER NOT NULL CHECK(number > 0),
  revision INTEGER NOT NULL CHECK(revision > 0),
  snapshot_json TEXT NOT NULL CHECK(json_valid(snapshot_json)),
  content_hash TEXT NOT NULL,
  description TEXT CHECK(length(description) <= 160),
  version_type TEXT NOT NULL CHECK(version_type IN ('manual','safety_checkpoint','restoration')),
  restored_from_version_id TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(document_id,number),
  UNIQUE(document_id,id),
  FOREIGN KEY(document_id,restored_from_version_id) REFERENCES document_versions(document_id,id),
  CHECK((version_type='restoration') = (restored_from_version_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS versions_by_content ON document_versions(document_id,content_hash);
`;

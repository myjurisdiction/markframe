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
`;

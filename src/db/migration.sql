-- Drop table if exists (untuk re-run migration)
DROP TABLE IF EXISTS mentions;

-- Buat tabel utama
CREATE TABLE mentions (
  id            SERIAL PRIMARY KEY,
  external_id   TEXT NOT NULL UNIQUE,
  source        TEXT NOT NULL,
  title         TEXT,
  content       TEXT,
  url           TEXT,
  author        TEXT,
  published_at  TIMESTAMPTZ,
  engagement    INTEGER NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index untuk pencarian keyword (title dan content)
CREATE INDEX idx_mentions_source ON mentions(source);
CREATE INDEX idx_mentions_published_at ON mentions(published_at);
CREATE INDEX idx_mentions_fts ON mentions USING GIN (
  to_tsvector('english', COALESCE(title, '') || ' ' || COALESCE(content, ''))
);
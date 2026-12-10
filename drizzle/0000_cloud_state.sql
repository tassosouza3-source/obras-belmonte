CREATE TABLE cloud_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision INTEGER NOT NULL DEFAULT 0,
  records TEXT NOT NULL DEFAULT '[]',
  migrations TEXT NOT NULL DEFAULT '[]',
  operation TEXT,
  updated_at TEXT
);

-- End-of-term peer reviews (AI Tech Team). Once a project closes, everyone on its team rates
-- each teammate, lead included. Reviews of a lead are for execs only.
CREATE TABLE reviews (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  reviewer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reviewee_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  delivery INTEGER NOT NULL CHECK (delivery BETWEEN 1 AND 5),
  communication INTEGER NOT NULL CHECK (communication BETWEEN 1 AND 5),
  quality INTEGER NOT NULL CHECK (quality BETWEEN 1 AND 5),
  teamwork INTEGER NOT NULL CHECK (teamwork BETWEEN 1 AND 5),
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (project_id, reviewer_id, reviewee_id)
);
CREATE INDEX reviews_reviewee ON reviews(reviewee_id);

-- Where a notification leads, when it isn't the project's board.
ALTER TABLE notifications ADD COLUMN href TEXT;

-- The SOW can be under NDA: only the exec who uploaded it and the project lead open it.
-- Anyone else asks, and the uploader, the lead and the President must all approve.
ALTER TABLE projects ADD COLUMN sow_owner INTEGER REFERENCES users(id) ON DELETE SET NULL;
UPDATE projects SET sow_owner = lead_id WHERE sow_name IS NOT NULL;

CREATE TABLE sow_grants (
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  granted_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (project_id, user_id)
);

CREATE TABLE sow_requests (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  outcome TEXT CHECK (outcome IN ('granted', 'denied')),
  closed_at TEXT
);
CREATE UNIQUE INDEX sow_requests_open ON sow_requests(project_id, user_id) WHERE closed_at IS NULL;

CREATE TABLE sow_approvals (
  request_id INTEGER NOT NULL REFERENCES sow_requests(id) ON DELETE CASCADE,
  approver_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  approved INTEGER NOT NULL,
  decided_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (request_id, approver_id)
);

-- Every download, kept even after the file is removed.
CREATE TABLE sow_opens (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  opened_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX sow_opens_project ON sow_opens(project_id, opened_at);

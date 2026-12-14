-- Onboarding: a user is "in the system" once they've joined and given their name.
ALTER TABLE users ADD COLUMN name TEXT;

-- Exec brief for the lead; a project is a draft (lead + execs only) until published.
ALTER TABLE projects ADD COLUMN scope TEXT;
ALTER TABLE projects ADD COLUMN deliverables TEXT; -- one per line
ALTER TABLE projects ADD COLUMN published_at TEXT;
UPDATE projects SET published_at = created_at; -- boards that already exist stay visible

CREATE TABLE sprints (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  start_date TEXT,
  end_date TEXT
);
ALTER TABLE tasks ADD COLUMN sprint_id INTEGER REFERENCES sprints(id) ON DELETE SET NULL;

CREATE TABLE notifications (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  read_at TEXT
);
CREATE INDEX notifications_user ON notifications(user_id, read_at);

CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

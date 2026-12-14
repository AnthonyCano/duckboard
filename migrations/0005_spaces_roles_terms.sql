-- Two spaces in one app. People can be in either or both, with a role per space.
CREATE TABLE spaces (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL
);
INSERT INTO spaces (id, name) VALUES (1, 'AI Tech Team'), (2, 'QuackHacks');

CREATE TABLE space_members (
  space_id INTEGER NOT NULL REFERENCES spaces(id),
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('member', 'exec')),
  PRIMARY KEY (space_id, user_id)
);
-- Existing execs were super users: exec in both. Everyone else starts on the Tech Team.
INSERT INTO space_members (space_id, user_id, role)
  SELECT s.id, u.id, 'exec' FROM users u, spaces s WHERE u.is_exec = 1;
INSERT INTO space_members (space_id, user_id, role)
  SELECT 1, id, 'member' FROM users WHERE is_exec = 0;
ALTER TABLE users DROP COLUMN is_exec;

-- Invite links: one code, a role in each space it covers.
CREATE TABLE invites (
  code TEXT NOT NULL,
  space_id INTEGER NOT NULL REFERENCES spaces(id),
  role TEXT NOT NULL CHECK (role IN ('member', 'exec')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (code, space_id)
);
DELETE FROM settings WHERE key = 'join_code';

-- Every board belongs to one space and one term.
-- term = year * 10 + quarter: 1 Winter, 2 Spring, 3 Fall. 20263 = Fall 2026, 20271 = Winter 2027.
ALTER TABLE projects ADD COLUMN space_id INTEGER NOT NULL DEFAULT 1; -- spaces.id
ALTER TABLE projects ADD COLUMN term INTEGER;
UPDATE projects SET term = CAST(strftime('%Y', created_at) AS INTEGER) * 10 + CASE
  WHEN CAST(strftime('%m', created_at) AS INTEGER) <= 3 THEN 1
  WHEN CAST(strftime('%m', created_at) AS INTEGER) <= 6 THEN 2
  ELSE 3 END;
CREATE INDEX projects_space ON projects(space_id, archived);

-- Who was on which project, as what, and when. Leaving ends the row instead of deleting it.
CREATE TABLE project_roles (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('lead', 'member')),
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  ended_at TEXT
);
CREATE UNIQUE INDEX project_roles_current ON project_roles(project_id, user_id) WHERE ended_at IS NULL;
CREATE INDEX project_roles_user ON project_roles(user_id);
INSERT INTO project_roles (project_id, user_id, role, started_at)
  SELECT m.project_id, m.user_id, CASE WHEN p.lead_id = m.user_id THEN 'lead' ELSE 'member' END, p.created_at
  FROM project_members m JOIN projects p ON p.id = m.project_id;

-- The current team, read-only. Write to project_roles.
DROP TABLE project_members;
CREATE VIEW project_members AS
  SELECT project_id, user_id, role FROM project_roles WHERE ended_at IS NULL;

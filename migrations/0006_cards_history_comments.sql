-- Due dates get a time. Stored in UTC as 'YYYY-MM-DD HH:MM:SS' so they compare with datetime('now').
-- original_due_at is the date on-time is measured against: frozen once the board is published.
ALTER TABLE tasks ADD COLUMN due_at TEXT;
ALTER TABLE tasks ADD COLUMN original_due_at TEXT;
UPDATE tasks SET due_at = datetime(due_date || ' 23:59:00', '+8 hours') WHERE due_date IS NOT NULL; -- end of day, Pacific
UPDATE tasks SET original_due_at = due_at;
ALTER TABLE tasks DROP COLUMN due_date;
CREATE INDEX tasks_due ON tasks(due_at);

-- What happened to a card, by whom. A moved deadline carries the lead's reason in note.
CREATE TABLE task_events (
  id INTEGER PRIMARY KEY,
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  kind TEXT NOT NULL CHECK (kind IN ('created', 'status', 'assignee', 'sprint', 'due')),
  from_value TEXT,
  to_value TEXT,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX task_events_task ON task_events(task_id);

CREATE TABLE task_comments (
  id INTEGER PRIMARY KEY,
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  edited_at TEXT
);
CREATE INDEX task_comments_task ON task_comments(task_id);

-- A closed project is finished: its numbers are final and its board is read-only.
-- previous_id links a project to the term it continues.
ALTER TABLE projects ADD COLUMN closed_at TEXT;
ALTER TABLE projects ADD COLUMN previous_id INTEGER REFERENCES projects(id);

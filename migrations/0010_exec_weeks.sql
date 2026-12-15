-- Exec weekly tracker. Execs don't all work off a board, so each one keeps a running list
-- (dictated or typed) and their own KPIs.

-- One line of what an exec did or still has to do. week is the Monday (Pacific) of the week
-- it was done; NULL means it is still on their to-do list.
CREATE TABLE exec_items (
  id INTEGER PRIMARY KEY,
  space_id INTEGER NOT NULL REFERENCES spaces(id),
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  week TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX exec_items_user ON exec_items(space_id, user_id, week);

-- An exec's own measures, each with a target per term. Weekly counts add up toward it,
-- so a heavy week makes up for a light one.
CREATE TABLE exec_kpis (
  id INTEGER PRIMARY KEY,
  space_id INTEGER NOT NULL REFERENCES spaces(id),
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  target INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE exec_kpi_counts (
  kpi_id INTEGER NOT NULL REFERENCES exec_kpis(id) ON DELETE CASCADE,
  week TEXT NOT NULL,
  amount INTEGER NOT NULL,
  PRIMARY KEY (kpi_id, week)
);

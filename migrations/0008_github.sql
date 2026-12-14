-- GitHub: who is who, which repos belong to which project, and what happened in them.
-- Events arrive from the GitHub App's webhook; people link their account once.
CREATE TABLE github_accounts (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  github_id INTEGER NOT NULL UNIQUE,
  login TEXT NOT NULL COLLATE NOCASE,
  linked_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE project_repos (
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  repo TEXT NOT NULL COLLATE NOCASE, -- owner/name
  PRIMARY KEY (project_id, repo)
);
CREATE INDEX project_repos_repo ON project_repos(repo);

CREATE TABLE gh_commits (
  repo TEXT NOT NULL COLLATE NOCASE,
  sha TEXT NOT NULL,
  login TEXT COLLATE NOCASE, -- GitHub username, when GitHub could match the commit email
  message TEXT,
  url TEXT,
  committed_at TEXT NOT NULL,
  PRIMARY KEY (repo, sha)
);
CREATE INDEX gh_commits_login ON gh_commits(login);

CREATE TABLE gh_pulls (
  repo TEXT NOT NULL COLLATE NOCASE,
  number INTEGER NOT NULL,
  login TEXT COLLATE NOCASE,
  title TEXT NOT NULL,
  branch TEXT,
  url TEXT NOT NULL,
  state TEXT NOT NULL, -- open, closed
  merged_at TEXT,
  created_at TEXT NOT NULL,
  task_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL, -- the card it names (DB-12)
  PRIMARY KEY (repo, number)
);
CREATE INDEX gh_pulls_login ON gh_pulls(login);
CREATE INDEX gh_pulls_task ON gh_pulls(task_id);

CREATE TABLE gh_reviews (
  id INTEGER PRIMARY KEY, -- GitHub's review id
  repo TEXT NOT NULL COLLATE NOCASE,
  number INTEGER NOT NULL,
  login TEXT COLLATE NOCASE,
  state TEXT NOT NULL,
  submitted_at TEXT NOT NULL
);
CREATE INDEX gh_reviews_login ON gh_reviews(login);

-- Everyone keeps a week now, not only execs. source marks an item that came from somewhere
-- else (a merged pull request: "pr:owner/name#12") so it isn't suggested twice.
ALTER TABLE exec_items RENAME TO week_items;
ALTER TABLE week_items ADD COLUMN source TEXT;
CREATE UNIQUE INDEX week_items_source ON week_items(space_id, user_id, source) WHERE source IS NOT NULL;

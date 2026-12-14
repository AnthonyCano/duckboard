-- The scope of work is an uploaded file (stored in KV under sow/<project id>).
ALTER TABLE projects ADD COLUMN sow_name TEXT;
ALTER TABLE projects ADD COLUMN sow_size INTEGER;
ALTER TABLE projects ADD COLUMN sow_type TEXT;

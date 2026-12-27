-- "Org" becomes "Client": blank for a club's own projects, filled in for outside clients.
-- The club already shows as the space, so club names here are cleared.
UPDATE projects SET org = '' WHERE org IN ('Tech Team', 'AI Tech Team', 'AISA', 'QuackHacks');

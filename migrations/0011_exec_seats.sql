-- Each exec holds one seat (President, Vice President, a Director). Its North Star and starter KPIs live in lib/seats.ts.
ALTER TABLE space_members ADD COLUMN seat TEXT;

-- count and dollars add up week by week toward the term target;
-- level and percent are a reading, and the latest one this term is where the KPI stands.
ALTER TABLE exec_kpis ADD COLUMN kind TEXT NOT NULL DEFAULT 'count' CHECK (kind IN ('count', 'dollars', 'level', 'percent'));

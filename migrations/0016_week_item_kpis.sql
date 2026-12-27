-- A done item in the weekly log can count toward one of the person's KPIs: it holds the amount it
-- added (counts and dollars) or the reading it set (levels and percents) for that week.
ALTER TABLE week_items ADD COLUMN kpi_id INTEGER REFERENCES exec_kpis(id) ON DELETE SET NULL;
ALTER TABLE week_items ADD COLUMN kpi_amount INTEGER;

-- Up Migration
ALTER TABLE statuses
  DROP CONSTRAINT statuses_color_check,
  ADD CONSTRAINT statuses_color_check CHECK (color IS NULL OR color IN ('slate','blue','indigo','violet','emerald','amber','orange','rose','teal','lime','pink','brown'));
ALTER TABLE projects
  DROP CONSTRAINT projects_color_check,
  ADD CONSTRAINT projects_color_check CHECK (color IS NULL OR color IN ('slate','blue','indigo','violet','emerald','amber','orange','rose','teal','lime','pink','brown'));

-- Down Migration
ALTER TABLE statuses
  DROP CONSTRAINT statuses_color_check,
  ADD CONSTRAINT statuses_color_check CHECK (color IS NULL OR color IN ('slate','blue','indigo','violet','emerald','amber','orange','rose'));
ALTER TABLE projects
  DROP CONSTRAINT projects_color_check,
  ADD CONSTRAINT projects_color_check CHECK (color IS NULL OR color IN ('slate','blue','indigo','violet','emerald','amber','orange','rose'));

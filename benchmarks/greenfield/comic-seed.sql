-- Executed only in a fresh test database, after the submitted migration.
SET statement_timeout = '150s';
INSERT INTO posts(title,image,owner)
SELECT 'Issue ' || n, 'https://images.test/strip.svg', 'staff'
FROM generate_series(1,1000000) n;
ANALYZE posts;

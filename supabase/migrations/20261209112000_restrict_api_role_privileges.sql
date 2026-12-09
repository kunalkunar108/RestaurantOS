-- Restrict anonymous and authenticated API roles to the minimum table privileges.
-- RLS continues to enforce row-level tenant membership for authenticated DML.
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM anon;

REVOKE TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM authenticated;
REVOKE ALL ON FUNCTION public.prevent_reservation_table_overlap() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.prevent_reservation_table_overlap() FROM anon;
REVOKE ALL ON FUNCTION public.prevent_reservation_table_overlap() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.prevent_reservation_table_overlap() TO service_role;

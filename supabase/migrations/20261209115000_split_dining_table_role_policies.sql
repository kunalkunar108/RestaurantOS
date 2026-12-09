DROP POLICY IF EXISTS "managers manage dining tables" ON public.dining_tables;
CREATE POLICY "managers insert dining tables" ON public.dining_tables
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.tenant_memberships m
    WHERE m.tenant_id = dining_tables.tenant_id
      AND m.user_id = (SELECT auth.uid()) AND m.is_active
      AND m.role IN ('owner','manager')
  ));
CREATE POLICY "managers update dining tables" ON public.dining_tables
  FOR UPDATE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.tenant_memberships m
    WHERE m.tenant_id = dining_tables.tenant_id
      AND m.user_id = (SELECT auth.uid()) AND m.is_active
      AND m.role IN ('owner','manager')
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.tenant_memberships m
    WHERE m.tenant_id = dining_tables.tenant_id
      AND m.user_id = (SELECT auth.uid()) AND m.is_active
      AND m.role IN ('owner','manager')
  ));
CREATE POLICY "managers delete dining tables" ON public.dining_tables
  FOR DELETE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.tenant_memberships m
    WHERE m.tenant_id = dining_tables.tenant_id
      AND m.user_id = (SELECT auth.uid()) AND m.is_active
      AND m.role IN ('owner','manager')
  ));
DROP POLICY IF EXISTS "front desk create orders" ON public.orders;
CREATE POLICY "front desk create orders" ON public.orders
  FOR INSERT TO authenticated
  WITH CHECK (
    created_by = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.tenant_memberships m
      WHERE m.tenant_id = orders.tenant_id
        AND m.user_id = (SELECT auth.uid()) AND m.is_active
        AND m.role IN ('owner','manager','cashier','waiter')
    )
  );
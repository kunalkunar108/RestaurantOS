-- Enforce RestaurantOS staff permissions in Postgres, not only in the UI.
-- Front-of-house roles: owner, manager, cashier, waiter. Kitchen can advance preparation status only.

-- Customers: kitchen staff do not need customer records.
DROP POLICY IF EXISTS "members manage customers" ON public.customers;
CREATE POLICY "front desk manage customers" ON public.customers
  FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.tenant_memberships m
    WHERE m.tenant_id = customers.tenant_id
      AND m.user_id = (SELECT auth.uid()) AND m.is_active
      AND m.role IN ('owner','manager','cashier','waiter')
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.tenant_memberships m
    WHERE m.tenant_id = customers.tenant_id
      AND m.user_id = (SELECT auth.uid()) AND m.is_active
      AND m.role IN ('owner','manager','cashier','waiter')
  ));

-- Dining table configuration is restricted to owners/managers; all staff can read table status.
DROP POLICY IF EXISTS "members manage dining tables" ON public.dining_tables;
CREATE POLICY "members read dining tables" ON public.dining_tables
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.tenant_memberships m
    WHERE m.tenant_id = dining_tables.tenant_id
      AND m.user_id = (SELECT auth.uid()) AND m.is_active
  ));
CREATE POLICY "managers manage dining tables" ON public.dining_tables
  FOR ALL TO authenticated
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

-- Reservations are a front-of-house workflow; kitchen staff cannot read or change guest bookings.
DROP POLICY IF EXISTS "members manage reservations" ON public.reservations;
CREATE POLICY "front desk manage reservations" ON public.reservations
  FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.tenant_memberships m
    WHERE m.tenant_id = reservations.tenant_id
      AND m.user_id = (SELECT auth.uid()) AND m.is_active
      AND m.role IN ('owner','manager','cashier','waiter')
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.tenant_memberships m
    WHERE m.tenant_id = reservations.tenant_id
      AND m.user_id = (SELECT auth.uid()) AND m.is_active
      AND m.role IN ('owner','manager','cashier','waiter')
  ));

-- Orders: all active members can read. Front-of-house roles can create.
-- Direct UPDATE/DELETE are disabled; status changes and failed-order cleanup use narrow RPCs below.
DROP POLICY IF EXISTS "members manage orders" ON public.orders;
CREATE POLICY "members read orders" ON public.orders
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.tenant_memberships m
    WHERE m.tenant_id = orders.tenant_id
      AND m.user_id = (SELECT auth.uid()) AND m.is_active
  ));
CREATE POLICY "front desk create orders" ON public.orders
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.tenant_memberships m
    WHERE m.tenant_id = orders.tenant_id
      AND m.user_id = (SELECT auth.uid()) AND m.is_active
      AND m.role IN ('owner','manager','cashier','waiter')
  ));

-- Order items: all active members can read; front-of-house roles can add items.
DROP POLICY IF EXISTS "members manage order items" ON public.order_items;
CREATE POLICY "members read order items" ON public.order_items
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.tenant_memberships m
    WHERE m.tenant_id = order_items.tenant_id
      AND m.user_id = (SELECT auth.uid()) AND m.is_active
  ));
CREATE POLICY "front desk add order items" ON public.order_items
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.tenant_memberships m
    WHERE m.tenant_id = order_items.tenant_id
      AND m.user_id = (SELECT auth.uid()) AND m.is_active
      AND m.role IN ('owner','manager','cashier','waiter')
  ));

-- Payment records are append-only through the client API. Refund/void workflows need a dedicated audited flow.
REVOKE UPDATE, DELETE ON public.payments FROM authenticated;

-- Membership updates may change role/active status, but never tenant_id or user_id.
REVOKE UPDATE ON public.tenant_memberships FROM authenticated;
GRANT UPDATE (role, is_active) ON public.tenant_memberships TO authenticated;

-- Orders are changed only by the status RPC; deletion is limited to empty failed orders via cleanup RPC.
REVOKE UPDATE, DELETE ON public.orders FROM authenticated;
REVOKE UPDATE, DELETE ON public.order_items FROM authenticated;

CREATE OR REPLACE FUNCTION public.advance_order_status(p_order_id uuid)
RETURNS public.order_status
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_tenant_id uuid;
  v_status public.order_status;
  v_next public.order_status;
  v_role public.member_role;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT o.tenant_id, o.status
    INTO v_tenant_id, v_status
    FROM public.orders o
   WHERE o.id = p_order_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  SELECT m.role
    INTO v_role
    FROM public.tenant_memberships m
   WHERE m.tenant_id = v_tenant_id
     AND m.user_id = auth.uid()
     AND m.is_active;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active workspace membership required';
  END IF;

  IF v_role = 'kitchen' AND v_status NOT IN ('pending','preparing') THEN
    RAISE EXCEPTION 'Kitchen staff can only advance preparation stages';
  END IF;

  v_next := CASE v_status
    WHEN 'pending' THEN 'preparing'::public.order_status
    WHEN 'preparing' THEN 'ready'::public.order_status
    WHEN 'ready' THEN 'served'::public.order_status
    WHEN 'served' THEN 'completed'::public.order_status
    ELSE NULL
  END;

  IF v_next IS NULL THEN
    RAISE EXCEPTION 'This order cannot be advanced from its current status';
  END IF;

  UPDATE public.orders
     SET status = v_next, updated_at = now()
   WHERE id = p_order_id AND tenant_id = v_tenant_id;

  RETURN v_next;
END;
$function$;

CREATE OR REPLACE FUNCTION public.delete_empty_order(p_order_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_tenant_id uuid;
  v_created_by uuid;
  v_status public.order_status;
  v_role public.member_role;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT o.tenant_id, o.created_by, o.status
    INTO v_tenant_id, v_created_by, v_status
    FROM public.orders o
   WHERE o.id = p_order_id
   FOR UPDATE;

  IF NOT FOUND OR v_created_by IS DISTINCT FROM auth.uid() OR v_status <> 'pending' THEN
    RAISE EXCEPTION 'Only your own empty pending order can be cleaned up';
  END IF;

  SELECT m.role
    INTO v_role
    FROM public.tenant_memberships m
   WHERE m.tenant_id = v_tenant_id
     AND m.user_id = auth.uid()
     AND m.is_active
     AND m.role IN ('owner','manager','cashier','waiter');

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active front-of-house membership required';
  END IF;

  IF EXISTS (SELECT 1 FROM public.order_items oi WHERE oi.order_id = p_order_id AND oi.tenant_id = v_tenant_id) THEN
    RAISE EXCEPTION 'Order contains items and cannot be cleaned up';
  END IF;

  DELETE FROM public.orders WHERE id = p_order_id AND tenant_id = v_tenant_id;
  RETURN FOUND;
END;
$function$;

REVOKE ALL ON FUNCTION public.advance_order_status(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.advance_order_status(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.delete_empty_order(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_empty_order(uuid) TO authenticated;

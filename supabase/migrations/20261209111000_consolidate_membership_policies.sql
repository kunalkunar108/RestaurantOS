-- Consolidate overlapping tenant/branch membership policies without changing access intent.

DROP POLICY IF EXISTS "members manage branches" ON public.branches;
CREATE POLICY "owners and managers insert branches"
  ON public.branches FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.tenant_memberships m
      WHERE m.tenant_id = branches.tenant_id
        AND m.user_id = (SELECT auth.uid())
        AND m.is_active
        AND m.role = ANY (ARRAY['owner'::public.member_role, 'manager'::public.member_role])
    )
  );
CREATE POLICY "owners and managers update branches"
  ON public.branches FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tenant_memberships m
      WHERE m.tenant_id = branches.tenant_id
        AND m.user_id = (SELECT auth.uid())
        AND m.is_active
        AND m.role = ANY (ARRAY['owner'::public.member_role, 'manager'::public.member_role])
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.tenant_memberships m
      WHERE m.tenant_id = branches.tenant_id
        AND m.user_id = (SELECT auth.uid())
        AND m.is_active
        AND m.role = ANY (ARRAY['owner'::public.member_role, 'manager'::public.member_role])
    )
  );
CREATE POLICY "owners and managers delete branches"
  ON public.branches FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tenant_memberships m
      WHERE m.tenant_id = branches.tenant_id
        AND m.user_id = (SELECT auth.uid())
        AND m.is_active
        AND m.role = ANY (ARRAY['owner'::public.member_role, 'manager'::public.member_role])
    )
  );

DROP POLICY IF EXISTS "owners add team memberships" ON public.tenant_memberships;
DROP POLICY IF EXISTS "owners add themselves to own tenants" ON public.tenant_memberships;
CREATE POLICY "authorized membership inserts"
  ON public.tenant_memberships FOR INSERT TO authenticated
  WITH CHECK (
    (private.can_manage_tenant(tenant_id) AND role <> 'owner'::public.member_role)
    OR
    (user_id = (SELECT auth.uid()) AND role = 'owner'::public.member_role AND private.is_tenant_creator(tenant_id))
  );

DROP POLICY IF EXISTS "members can read own tenant memberships" ON public.tenant_memberships;
DROP POLICY IF EXISTS "owners and managers read team" ON public.tenant_memberships;
CREATE POLICY "members read own membership or managers read team"
  ON public.tenant_memberships FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR private.can_manage_tenant(tenant_id)
  );

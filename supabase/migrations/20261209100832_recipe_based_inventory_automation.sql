create table if not exists public.menu_item_recipes (
 id uuid primary key default gen_random_uuid(),tenant_id uuid not null references public.tenants(id) on delete cascade,
 branch_id uuid not null,menu_item_id uuid not null,inventory_item_id uuid not null,
 quantity_per_item numeric(12,3) not null check(quantity_per_item>0),created_at timestamptz not null default now(),
 unique(tenant_id,branch_id,menu_item_id,inventory_item_id),
 foreign key(branch_id,tenant_id) references public.branches(id,tenant_id) on delete cascade,
 foreign key(menu_item_id,tenant_id) references public.menu_items(id,tenant_id) on delete cascade,
 foreign key(inventory_item_id,tenant_id) references public.inventory_items(id,tenant_id) on delete cascade
);
create table if not exists public.order_inventory_consumption (
 id uuid primary key default gen_random_uuid(),tenant_id uuid not null references public.tenants(id) on delete cascade,
 order_id uuid not null references public.orders(id) on delete cascade,order_item_id uuid not null references public.order_items(id) on delete cascade,
 inventory_item_id uuid not null references public.inventory_items(id) on delete cascade,
 quantity numeric(12,3) not null check(quantity>0),restored_at timestamptz,created_at timestamptz not null default now(),
 unique(order_item_id,inventory_item_id)
);
create index if not exists menu_item_recipes_menu_idx on public.menu_item_recipes(tenant_id,branch_id,menu_item_id);
create index if not exists order_inventory_consumption_order_idx on public.order_inventory_consumption(tenant_id,order_id);
alter table public.menu_item_recipes enable row level security;
alter table public.order_inventory_consumption enable row level security;
drop policy if exists "managers manage recipes" on public.menu_item_recipes;
create policy "managers manage recipes" on public.menu_item_recipes for all to authenticated
using(exists(select 1 from public.tenant_memberships m where m.tenant_id=menu_item_recipes.tenant_id and m.user_id=(select auth.uid()) and m.is_active and m.role in ('owner','manager')))
with check(exists(select 1 from public.tenant_memberships m where m.tenant_id=menu_item_recipes.tenant_id and m.user_id=(select auth.uid()) and m.is_active and m.role in ('owner','manager')));
drop policy if exists "managers read stock consumption" on public.order_inventory_consumption;
create policy "managers read stock consumption" on public.order_inventory_consumption for select to authenticated
using(exists(select 1 from public.tenant_memberships m where m.tenant_id=order_inventory_consumption.tenant_id and m.user_id=(select auth.uid()) and m.is_active and m.role in ('owner','manager')));
grant select,insert,update,delete on public.menu_item_recipes to authenticated;
grant select on public.order_inventory_consumption to authenticated;

create or replace function public.validate_menu_item_recipe()
returns trigger language plpgsql set search_path=''
as $$
begin
 if not exists(select 1 from public.menu_items i where i.id=new.menu_item_id and i.tenant_id=new.tenant_id and i.branch_id=new.branch_id) then raise exception 'Menu item must belong to the selected branch.'; end if;
 if not exists(select 1 from public.inventory_items i where i.id=new.inventory_item_id and i.tenant_id=new.tenant_id and i.branch_id=new.branch_id) then raise exception 'Ingredient must belong to the selected branch.'; end if;
 return new;
end;
$$;
drop trigger if exists menu_item_recipe_validate on public.menu_item_recipes;
create trigger menu_item_recipe_validate before insert or update on public.menu_item_recipes for each row execute function public.validate_menu_item_recipe();
revoke all on function public.validate_menu_item_recipe() from public,anon,authenticated;

create or replace function public.consume_recipe_stock_for_order_item()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_order public.orders%rowtype; v_recipe record; v_needed numeric(12,3);
begin
 if new.menu_item_id is null then return new; end if;
 select * into v_order from public.orders where id=new.order_id and tenant_id=new.tenant_id;
 if not found or v_order.status='cancelled' then return new; end if;
 for v_recipe in select r.inventory_item_id,r.quantity_per_item from public.menu_item_recipes r where r.tenant_id=new.tenant_id and r.branch_id=v_order.branch_id and r.menu_item_id=new.menu_item_id loop
  v_needed:=v_recipe.quantity_per_item*new.quantity;
  update public.inventory_items set quantity=quantity-v_needed,updated_at=now() where id=v_recipe.inventory_item_id and tenant_id=new.tenant_id and quantity>=v_needed;
  if not found then raise exception 'Insufficient ingredient stock to place this order.'; end if;
  insert into public.order_inventory_consumption(tenant_id,order_id,order_item_id,inventory_item_id,quantity) values(new.tenant_id,new.order_id,new.id,v_recipe.inventory_item_id,v_needed);
  insert into public.stock_movements(tenant_id,inventory_item_id,movement_type,quantity,note,created_by) values(new.tenant_id,v_recipe.inventory_item_id,'consumption',v_needed,'Auto-consumed for order #'||v_order.order_number,auth.uid());
 end loop;
 return new;
end;
$$;
revoke all on function public.consume_recipe_stock_for_order_item() from public,anon,authenticated;
drop trigger if exists order_items_consume_recipe_stock on public.order_items;
create trigger order_items_consume_recipe_stock after insert on public.order_items for each row execute function public.consume_recipe_stock_for_order_item();

create or replace function public.restore_cancelled_order_recipe_stock()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_consumption record;
begin
 if new.status<>'cancelled'::public.order_status or old.status='cancelled'::public.order_status then return new; end if;
 for v_consumption in select * from public.order_inventory_consumption where order_id=new.id and tenant_id=new.tenant_id and restored_at is null for update loop
  update public.inventory_items set quantity=quantity+v_consumption.quantity,updated_at=now() where id=v_consumption.inventory_item_id and tenant_id=new.tenant_id;
  insert into public.stock_movements(tenant_id,inventory_item_id,movement_type,quantity,note,created_by) values(new.tenant_id,v_consumption.inventory_item_id,'purchase',v_consumption.quantity,'Restored from cancelled order #'||new.order_number,auth.uid());
  update public.order_inventory_consumption set restored_at=now() where id=v_consumption.id;
 end loop;
 return new;
end;
$$;
revoke all on function public.restore_cancelled_order_recipe_stock() from public,anon,authenticated;
drop trigger if exists orders_restore_cancelled_recipe_stock on public.orders;
create trigger orders_restore_cancelled_recipe_stock after update of status on public.orders for each row execute function public.restore_cancelled_order_recipe_stock();

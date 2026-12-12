-- ============================================================================
-- Nana Herbiotics — security fixes (V1: price tampering & order forgery)
-- Run in Supabase: SQL Editor > New query > paste all > Run. Safe to re-run.
--
-- Root cause: checkout inserted orders directly with the anon key, and the RLS
-- policy was `insert ... with check (true)`, so the browser decided the price.
-- Fix: the browser may no longer insert into `orders` at all. It calls a trusted
-- database function that looks up real prices server-side, recomputes the totals,
-- and ignores anything the client claims.
-- ============================================================================

-- 1) Defense-in-depth: no order can hold negative money.
--    NOT VALID so the forged demo rows don't block the migration; new rows are checked.
alter table public.orders drop constraint if exists orders_nonneg_money;
alter table public.orders
  add constraint orders_nonneg_money
  check (subtotal >= 0 and delivery >= 0 and total >= 0) not valid;

-- 2) Authoritative price list — the server's single source of truth for the
--    fixed catalogue (admin-added products keep their price in `products`).
create table if not exists public.catalog_prices (
  id    text primary key,
  name  text not null,
  size  text not null,
  price integer not null check (price > 0)
);

insert into public.catalog_prices (id, name, size, price) values
  ('herbal-shampoo',     'Herbal Shampoo',     '200 ml', 1599),
  ('hibiscus-shampoo',   'Hibiscus Shampoo',   '200 ml', 1599),
  ('herbal-conditioner', 'Herbal Conditioner', '200 ml', 1499),
  ('herbal-face-wash',   'Herbal Face Wash',   '150 ml', 1200),
  ('herbal-body-wash',   'Herbal Body Wash',   '300 ml',  899),
  ('brightening-serum',  'Brightening Serum',  '50 ml',  1099),
  ('acne-soap',          'Acne Soap',          '1 bar',   549),
  ('brightening-soap',   'Brightening Soap',   '1 bar',   499)
on conflict (id) do update set name = excluded.name, size = excluded.size, price = excluded.price;

alter table public.catalog_prices enable row level security;
drop policy if exists "read catalog prices" on public.catalog_prices;
create policy "read catalog prices" on public.catalog_prices
  for select to anon, authenticated using (true);

-- 3) The trusted checkout path. SECURITY DEFINER = runs as the owner and does the
--    pricing itself; the client only supplies product ids + quantities + contact.
create or replace function public.place_order(p_items jsonb, p_customer jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item     jsonb;
  v_id       text;
  v_qty      int;
  v_name     text;
  v_size     text;
  v_price    int;
  v_subtotal int := 0;
  v_delivery int;
  v_total    int;
  v_products jsonb := '[]'::jsonb;
  v_order_id text;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'order has no items';
  end if;
  if jsonb_array_length(p_items) > 50 then
    raise exception 'too many line items';
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_id  := v_item->>'id';
    v_qty := floor(coalesce((v_item->>'qty')::numeric, 0))::int;
    if v_qty < 1 or v_qty > 99 then
      raise exception 'invalid quantity for %', v_id;
    end if;

    -- Authoritative price: fixed catalogue first, then admin-added products.
    select name, size, price into v_name, v_size, v_price
      from public.catalog_prices where id = v_id;
    if v_price is null then
      select name, size, price into v_name, v_size, v_price
        from public.products where id = v_id;
    end if;
    if v_price is null then
      raise exception 'unknown product: %', v_id;
    end if;

    v_subtotal := v_subtotal + v_price * v_qty;
    v_products := v_products || jsonb_build_object(
      'name', v_name, 'size', v_size, 'qty', v_qty, 'price', v_price
    );
  end loop;

  -- Delivery rule mirrors src/lib/shop.ts (free over Rs 3000, else Rs 250).
  v_delivery := case when v_subtotal > 3000 then 0 else 250 end;
  v_total := v_subtotal + v_delivery;

  -- Coarse abuse throttle: at most 5 orders / 10 min per phone number.
  -- (Real rate-limiting belongs at the edge — CAPTCHA / IP limit in an Edge Function.)
  if (select count(*) from public.orders
        where customer_phone = left(coalesce(p_customer->>'phone',''), 20)
          and created_at > now() - interval '10 minutes') >= 5 then
    raise exception 'too many orders in a short time — please try again later';
  end if;

  v_order_id := 'NH-' || to_char(now(), 'YYMMDD') || '-' || upper(substr(md5(random()::text), 1, 4));

  insert into public.orders (order_id, customer_name, customer_email, customer_phone,
                             products, subtotal, delivery, total, city, address, notes)
  values (
    v_order_id,
    left(coalesce(p_customer->>'name',  ''), 80),
    left(coalesce(p_customer->>'email', ''), 120),
    left(coalesce(p_customer->>'phone', ''), 20),
    v_products, v_subtotal, v_delivery, v_total,
    left(coalesce(p_customer->>'city',    ''), 60),
    left(coalesce(p_customer->>'address', ''), 300),
    left(nullif(p_customer->>'notes', ''), 500)
  );

  -- Return the AUTHORITATIVE figures the server computed (the client's are ignored).
  return jsonb_build_object(
    'order_id', v_order_id,
    'subtotal', v_subtotal,
    'delivery', v_delivery,
    'total',    v_total
  );
end
$$;

-- 4) Shut the direct-insert door. The browser can no longer write orders itself;
--    it must go through place_order(). Reading stays admin-only (unchanged).
revoke insert on public.orders from anon, authenticated;
drop policy if exists "place order" on public.orders;  -- the old `with check (true)` INSERT policy
grant execute on function public.place_order(jsonb, jsonb) to anon, authenticated;

-- Check: should list place_order and NO insert policy on orders.
select 'place_order ready' as status;

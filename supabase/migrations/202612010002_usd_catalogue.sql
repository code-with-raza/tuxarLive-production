begin;

create sequence public.product_code_seq;
alter table public.products
  add column product_code text,
  add column price_usd_cents integer,
  add column compare_price_usd_cents integer;

-- 2026-11-30 reference snapshot used only to preserve existing price levels
-- at cutover. Daily storefront quotes never use this migration rate.
update public.products set
  product_code = 'TX-' || lpad(nextval('public.product_code_seq')::text, 8, '0'),
  price_usd_cents = round(price_pence::numeric * 1.31)::integer,
  compare_price_usd_cents = round(compare_price_pence::numeric * 1.31)::integer;

alter table public.products
  alter column product_code set not null,
  alter column price_usd_cents set not null,
  add constraint products_product_code_unique unique (product_code),
  add constraint products_usd_price_nonnegative check (price_usd_cents >= 0 and compare_price_usd_cents >= 0);

create function public.sync_product_catalogue_price()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
declare sequence_value text;
begin
  if tg_op = 'INSERT' then
    sequence_value := nextval('public.product_code_seq')::text;
    new.product_code := 'TX-' || lpad(sequence_value, greatest(8, length(sequence_value)), '0');
    if new.price_usd_cents is null then
      new.price_usd_cents := round(new.price_pence::numeric * 1.31)::integer;
    else
      new.price_pence := round(new.price_usd_cents::numeric / 1.31)::integer;
    end if;
    if new.compare_price_usd_cents is null then
      new.compare_price_usd_cents := round(new.compare_price_pence::numeric * 1.31)::integer;
    else
      new.compare_price_pence := round(new.compare_price_usd_cents::numeric / 1.31)::integer;
    end if;
  else
    new.product_code := old.product_code;
    if new.price_usd_cents is distinct from old.price_usd_cents then
      new.price_pence := round(new.price_usd_cents::numeric / 1.31)::integer;
    elsif new.price_pence is distinct from old.price_pence then
      new.price_usd_cents := round(new.price_pence::numeric * 1.31)::integer;
    end if;
    if new.compare_price_usd_cents is distinct from old.compare_price_usd_cents then
      new.compare_price_pence := round(new.compare_price_usd_cents::numeric / 1.31)::integer;
    elsif new.compare_price_pence is distinct from old.compare_price_pence then
      new.compare_price_usd_cents := round(new.compare_price_pence::numeric * 1.31)::integer;
    end if;
  end if;
  return new;
end $$;

revoke all on function public.sync_product_catalogue_price() from public, anon, authenticated;
create trigger sync_product_catalogue_price
  before insert or update of product_code, price_pence, compare_price_pence, price_usd_cents, compare_price_usd_cents
  on public.products for each row execute function public.sync_product_catalogue_price();
commit;

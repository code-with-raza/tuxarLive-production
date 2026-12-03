begin;

alter table public.products
  add column storefront_audience text check (storefront_audience in ('men', 'women')),
  add column storefront_collection text check (storefront_collection ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(storefront_collection) <= 120);

-- Reuse the existing draft validation and preserve its all-or-nothing write.
create function public.create_storefront_product(details jsonb, colours jsonb)
returns uuid language plpgsql security invoker set search_path = pg_catalog, public as $$
declare
  product_id uuid;
begin
  if details->>'storefront_audience' is null or details->>'storefront_audience' not in ('men', 'women')
    or nullif(details->>'category', '') is null or details ? 'family_parent_slug' then
    raise exception 'Choose a storefront category for the parent product.';
  end if;
  if coalesce(details->>'status', 'draft') not in ('draft', 'active') then
    raise exception 'Choose Draft or Active.';
  end if;
  product_id := public.create_catalogue_colour_draft(details, colours);
  update public.products set
    storefront_audience = details->>'storefront_audience',
    storefront_collection = details->>'storefront_collection',
    weight = coalesce(details->>'weight', '')
  where id = product_id;
  if details->>'status' = 'active' then
    update public.products set status = 'active' where id = product_id;
  end if;
  return product_id;
end $$;

revoke all on function public.create_storefront_product(jsonb,jsonb) from public, anon;
grant execute on function public.create_storefront_product(jsonb,jsonb) to authenticated;
commit;

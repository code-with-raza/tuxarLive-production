begin;

alter table public.products
  add column storefront_title text check (storefront_title is null or length(trim(storefront_title)) between 1 and 200),
  add column family_parent_slug text references public.products(slug) on update cascade,
  add column family_colour text check (family_colour is null or length(trim(family_colour)) between 1 and 50),
  add constraint valid_colour_parent check (family_parent_slug is null or (family_parent_slug <> slug and family_colour is not null));

create unique index products_family_colour_unique on public.products (family_parent_slug, lower(family_colour))
  where family_parent_slug is not null;

-- Runs with the caller's catalogue permissions and commits the entire draft together.
create function public.create_catalogue_colour_draft(details jsonb, colours jsonb)
returns uuid language plpgsql security invoker set search_path = pg_catalog, public as $$
declare
  parent_id uuid;
  colour_id uuid;
  parent_slug text := details->>'slug';
  existing_parent public.products%rowtype;
  attach_to text := nullif(details->>'family_parent_slug', '');
  item jsonb;
  item_number integer := 0;
  label text;
  variant jsonb;
  image_count integer;
begin
  if jsonb_typeof(colours) is distinct from 'array' or jsonb_array_length(colours) not between 1 and 20 then
    raise exception 'Add between 1 and 20 colours.';
  end if;
  if attach_to is not null then
    if jsonb_array_length(colours) <> 1 then raise exception 'Add one colour at a time to an existing product.'; end if;
    select * into existing_parent from public.products where slug = attach_to and family_parent_slug is null;
    if not found then raise exception 'The parent product could not be found.'; end if;
    parent_slug := attach_to;
    details := jsonb_build_object('name', coalesce(existing_parent.storefront_title, existing_parent.name),
      'category', existing_parent.category, 'description', existing_parent.description, 'tagline', existing_parent.tagline,
      'material', existing_parent.material);
  end if;
  if nullif(trim(details->>'name'), '') is null or length(details->>'name') > 200 then
    raise exception 'Enter a product title of 1 to 200 characters.';
  end if;
  if (select count(distinct lower(trim(value->>'name'))) from jsonb_array_elements(colours)) <> jsonb_array_length(colours) then
    raise exception 'Enter a different name for each colour.';
  end if;
  for item in select value from jsonb_array_elements(colours) loop
    item_number := item_number + 1;
    label := trim(item->>'name');
    if label is null or length(label) not between 1 and 50 or coalesce(item->>'hex','') !~ '^#[0-9a-fA-F]{6}$' then
      raise exception 'Each colour needs a name and a valid swatch.';
    end if;
    if jsonb_typeof(item->'sizes') is distinct from 'array' or jsonb_array_length(item->'sizes') not between 1 and 30 then
      raise exception 'Add between 1 and 30 sizes per colour.';
    end if;
    insert into public.products (slug, name, category, description, tagline, material, seo_title, seo_description,
      status, price_usd_cents, compare_price_usd_cents, storefront_title, family_parent_slug, family_colour)
    values (case when attach_to is not null then parent_slug || '-colour-' || gen_random_uuid()::text
      when item_number = 1 then parent_slug else parent_slug || '-colour-' || item_number end,
      case when attach_to is null and item_number = 1 then trim(details->>'name') else trim(details->>'name') || ' · ' || label end,
      details->>'category', coalesce(details->>'description',''), coalesce(details->>'tagline',''),
      coalesce(details->>'material',''), coalesce(details->>'seo_title',''), coalesce(details->>'seo_description',''),
      'draft', (item->>'price')::integer, (item->>'compare')::integer,
      case when attach_to is null and item_number = 1 then trim(details->>'name') end,
      case when attach_to is not null or item_number > 1 then parent_slug end, label)
    returning id into colour_id;
    if item_number = 1 then parent_id := colour_id; end if;
    if jsonb_typeof(item->'images') is distinct from 'array' or jsonb_array_length(item->'images') > 30 then
      raise exception 'Use up to 30 images per colour.';
    end if;
    insert into public.product_images (product_id, media_asset_id, url, alt_text, position)
    select colour_id, asset.id, asset.secure_url, asset.alt_text, image.position::integer - 1
    from jsonb_array_elements_text(item->'images') with ordinality as image(id, position)
    join public.media_assets as asset on asset.id = image.id::uuid
    where asset.entity_type = 'product' and asset.entity_key = item->>'media_key'
      and asset.status = 'active' and asset.media_scope = 'website' and asset.media_role = 'gallery';
    get diagnostics image_count = row_count;
    if image_count <> jsonb_array_length(item->'images') then raise exception 'A colour image is unavailable. Upload it again.'; end if;
    update public.media_assets set entity_id = colour_id, entity_key = null
    where entity_key = item->>'media_key'
      and id in (select media_asset_id from public.product_images where product_id = colour_id);
    get diagnostics image_count = row_count;
    if image_count <> jsonb_array_length(item->'images') then raise exception 'A colour image was already linked. Reload before saving.'; end if;
    for variant in select value from jsonb_array_elements(item->'sizes') loop
      if nullif(trim(variant->>'size'),'') is null or length(variant->>'size') > 30
        or (variant->>'stock') is null then raise exception 'Every size needs a size label and stock.'; end if;
      insert into public.product_variants (product_id, sku, size, color, color_hex, stock)
      values (colour_id, coalesce(nullif(trim(variant->>'sku'),''), 'TX-' || upper(gen_random_uuid()::text)),
        trim(variant->>'size'), label, item->>'hex', (variant->>'stock')::integer);
    end loop;
  end loop;
  return parent_id;
end $$;

revoke all on function public.create_catalogue_colour_draft(jsonb,jsonb) from public, anon;
grant execute on function public.create_catalogue_colour_draft(jsonb,jsonb) to authenticated;

create function public.publish_draft_product_colours()
returns trigger language plpgsql security invoker set search_path = pg_catalog, public as $$
begin
  update public.products set status = 'active', updated_at = now()
  where family_parent_slug = new.slug and status = 'draft';
  return null;
end $$;

create trigger publish_draft_product_colours
  after update of status on public.products for each row
  when (old.status = 'draft' and new.status = 'active' and new.family_parent_slug is null and new.family_colour is not null)
  execute function public.publish_draft_product_colours();

revoke all on function public.publish_draft_product_colours() from public, anon, authenticated;

commit;

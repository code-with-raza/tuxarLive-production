create function public.storefront_notices() returns jsonb
language sql stable security definer set search_path = '' as $$
  with recent as (
    select i.product_slug, max(o.paid_at) as latest
    from public.orders o join public.order_items i on i.order_id=o.id
    where o.payment_status='paid' and o.order_status <> 'cancelled'
      and coalesce(o.refund_status::text,'') in ('','none','failed')
      and o.stripe_checkout_session_id ~ '^cs_live_[a-zA-Z0-9]+$'
      and o.total_pence > 0 and o.paid_at <= now()
      and o.paid_at > now()-interval '7 days'
    group by i.product_slug order by latest desc limit 12
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'slug',p.slug,'name',p.name,'image',(
      select url from public.product_images where product_id=p.id
      and url like 'https://res.cloudinary.com/%' order by position limit 1
    )) order by r.latest desc),'[]'::jsonb)
  from recent r join public.products p on p.slug=r.product_slug where p.status='active';
$$;
revoke all on function public.storefront_notices() from public;
grant execute on function public.storefront_notices() to anon, authenticated;

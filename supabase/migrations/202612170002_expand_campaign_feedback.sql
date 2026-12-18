create or replace function public.campaign_feedback(product_key text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with purchases as (
    select i.id, o.paid_at, o.payment_status, o.order_status, o.refund_status
    from public.orders o join public.order_items i on i.order_id=o.id
    where i.product_slug=product_key and product_key in (
      'mens-black-striped-sleeve-leather-cafe-racer-jacket',
      'mens-black-four-pocket-leather-cafe-racer-jacket',
      'mens-black-quilted-patch-leather-motorcycle-style-jacket',
      'mens-black-black-cross-cross-back-leather-zip-up-jacket',
      'womens-black-cape-shoulder-belted-leather-jacket',
      'mens-black-red-white-colour-block-leather-biker-jacket',
      'mens-black-quilted-sleeve-zip-up-leather-biker-jacket',
      'mens-black-croc-effect-leather-zip-up-jacket',
      'mens-black-stand-collar-leather-puffer-jacket',
      'mens-black-front-pocket-leather-motorcycle-style-jacket')
    and o.stripe_checkout_session_id ~ '^cs_live_[a-zA-Z0-9]+$'
    and o.paid_at <= now() and o.total_pence > 0
  )
  select jsonb_build_object(
    'recent', exists(select 1 from purchases where payment_status='paid'
      and order_status <> 'cancelled' and coalesce(refund_status::text,'') in ('','none','failed')
      and paid_at > now()-interval '7 days'),
    'reviews', coalesce((select jsonb_agg(jsonb_build_object('stars',r.stars,'body',r.review_text)
       order by r.submitted_at desc) from public.campaign_product_reviews r
       join purchases p on p.id=r.order_item_id where r.approved), '[]'::jsonb)
  );
$$;
revoke all on function public.campaign_feedback(text) from public;
grant execute on function public.campaign_feedback(text) to anon, authenticated;

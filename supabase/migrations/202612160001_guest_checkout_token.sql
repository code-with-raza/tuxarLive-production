alter table public.orders
  add column guest_checkout_token_hash text
  check (guest_checkout_token_hash is null or (
    user_id is null and guest_checkout_token_hash ~ '^[0-9a-f]{64}$'
  ));

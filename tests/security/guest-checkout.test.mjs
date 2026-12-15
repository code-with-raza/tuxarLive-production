import test from 'node:test';
import assert from 'node:assert/strict';
import {createGuestToken, hashGuestToken} from '../../supabase/functions/_shared/guest-checkout.ts';

test('guest verification binds receipt proof to a paid session and matching total', async t => {
  const env = {SITE_URL:'https://tuxar.co.uk', SUPABASE_URL:'https://db.example', SUPABASE_SERVICE_ROLE_KEY:'fixture', STRIPE_SECRET_KEY:'fixture'};
  const token = createGuestToken();
  const digest = await hashGuestToken(token);
  let handle, stripeCalls = 0, total = 19900;
  globalThis.Deno = {env:{get:k=>env[k]},serve:fn=>{handle=fn}};
  t.after(()=>{delete globalThis.Deno});
  t.mock.method(globalThis,'fetch',async url=>{
    if(url.includes('consume_security_rate_limit')) return Response.json(true);
    if(url.includes('/orders?')){
      const q = new URL(url).searchParams;
      if(q.get('guest_checkout_token_hash')!=='eq.'+digest || q.get('user_id')!=='is.null' || q.get('stripe_checkout_session_id')!=='eq.cs_test_example') return Response.json([]);
      return Response.json([{id:'example',order_number:'TX-test',currency:'GBP',total_pence:19900,subtotal_pence:19900,order_items:[]}]);
    }
    if(url.startsWith('https://api.stripe.com/')){
      stripeCalls++;
      return Response.json({status:'complete',payment_status:'paid',currency:'gbp',amount_total:total,client_reference_id:'TX-test'});
    }
    throw Error('unexpected request');
  });
  await import('../../supabase/functions/verify-checkout-session/index.ts');
  const check = (guestToken, sessionId='cs_test_example')=>handle(new Request('https://db.example/verify',{method:'POST',headers:{Origin:env.SITE_URL,'Content-Type':'application/json'},body:JSON.stringify({guestToken,sessionId})}));
  assert.equal((await check()).ok,false);
  assert.equal((await check(createGuestToken())).ok,false);
  assert.equal((await check(token,'cs_test_other')).ok,false);
  assert.equal(stripeCalls,0);
  assert.equal((await (await check(token)).json()).verified,true);
  total++;
  assert.equal((await (await check(token)).json()).verified,false);
});

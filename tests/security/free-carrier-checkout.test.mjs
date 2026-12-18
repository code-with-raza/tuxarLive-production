import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';
import * as delivery from '../../supabase/functions/_shared/delivery.ts';
import * as currencyHelpers from '../../supabase/functions/_shared/currency.ts';
import * as usdQuoteHelpers from '../../supabase/functions/_shared/usd-quote.ts';
import * as usdMoney from '../../supabase/functions/_shared/usd-money.ts';
import {HttpError} from '../../supabase/functions/_shared/http.ts';

const source = ts.transpileModule(await fs.readFile('supabase/functions/create-checkout-session/index.ts','utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
async function run(method, country='Germany', currency, options={}) {
  const fixture=options;
  const date=new Date().toISOString().slice(0,10);
  const signed=await usdQuoteHelpers.signUsdQuote({version:1,rateE8:131000000,date,expiresAt:Date.now()+3600000},'fixture-not-a-secret');
  const token='token' in options ? options.token : signed.token;
  const total=options.total ?? (currency === 'GBP' ? 19900 : 26069);
  let handler, order, stripe;
  const calls=[];
  const fetch=async(url,options={})=>{
    calls.push(url);
    if(url.includes('/rest/v1/products?') && url.includes('slug=eq.parent-jacket')) return Response.json(fixture.parentActive ? [{slug:'parent-jacket'}] : []);
    if(url.includes('/rest/v1/products?')) return Response.json([{name:'Jacket',price_usd_cents:fixture.price??26069,family_parent_slug:fixture.parentSlug,product_variants:[{sku:'TEST-M',stock:15,active:true,price_pence:fixture.variantPrice??null}]}]);
    if(url.includes('/customer_profiles?'))return Response.json([{user_id:'customer'}]);
    if(url.endsWith('/rest/v1/orders')) {order=JSON.parse(options.body);return Response.json([{id:'order-1'}]);}
    if(url.endsWith('/rest/v1/order_items'))return new Response(null,{status:201});
    if(url==='https://api.stripe.com/v1/checkout/sessions'){stripe=options.body;return Response.json({id:'cs_fixture',url:'https://checkout.stripe.com/c/pay/fixture'});}
    if(url.includes('/rest/v1/orders?id='))return new Response(null,{status:204});
    throw Error('Unexpected outbound URL: '+url);
  };
  vm.runInNewContext(source,{exports:{},require:name=>name.includes('delivery')?delivery:name.includes('currency')?currencyHelpers:name.includes('usd-quote')?usdQuoteHelpers:name.includes('usd-money')?usdMoney:{HttpError,secureServe:(_name,_policy,fn)=>{handler=fn;}},Deno:{env:{get:()=> 'fixture-not-a-secret'}},Response,URLSearchParams,crypto,fetch});
  const response=await handler({method:'POST',json:async()=>({currency,usdQuoteToken:token,exchangeQuoteToken:options.eurToken,expectedTotalMinor:total,locale:'en',items:[{slug:'jacket',size:'M',color:'Black',qty:options.qty??1}],customer:{customerName:'Customer Test',customerPhone:'12345678',streetAddress:'1 Test Street',city:'Berlin',postalCode:'10115',country,shippingMethod:method}})},{user:{id:'customer',email:'test@example.com'}});
  return {response,order,stripe,calls};
}
test('a managed colour can be purchased only while its parent is published',async()=>{
  const available=await run('UPS','Italy','USD',{parentSlug:'parent-jacket',parentActive:true});
  assert.equal(available.response.status,200);
  const archived=await run('UPS','Italy','USD',{parentSlug:'parent-jacket',parentActive:false});
  assert.equal(archived.response.status,400);
  assert.equal(archived.order,undefined);
  assert.equal(archived.stripe,undefined);
});
test('every carrier is free in all five markets, retains its choice and gets its own working-day window',async()=>{
  for(const country of delivery.DELIVERY_COUNTRIES) for(const option of delivery.DELIVERY_OPTIONS){
    const result=await run(option.id,country.name);
    assert.equal(result.response.status,200);
    assert.equal(result.order.courier,option.name);
    assert.equal(result.order.shipping_method,'STANDARD'); // existing database constraint, not carrier identity
    assert.equal(result.order.shipping_pence,0);
    assert.equal(result.order.total_pence,26069);
    assert.equal(result.order.currency,'USD');
    assert.equal(result.stripe.get('line_items[0][price_data][currency]'),'usd');
    assert.equal(result.order.estimated_delivery_to,delivery.estimatedDeliveryWindow(new Date(),option.maxDays,country.name).to);
    assert.equal(result.stripe.get('metadata[delivery_carrier]'),option.name);
    assert.deepEqual(delivery.DELIVERY_COUNTRIES.map((_,index)=>result.stripe.get(`shipping_address_collection[allowed_countries][${index}]`)),['GB','DE','ES','FR','IT']);
    assert.equal(result.stripe.has('line_items[1][price_data][unit_amount]'),false);
  }
});
test('unknown carriers and unsupported destinations fail before database writes or Stripe requests',async()=>{
  for(const [method,country] of [['INVALID','Germany'],['UPS','United States']]){
    const result=await run(method,country);
    assert.equal(result.response.status,400); assert.equal(result.calls.length,0);
  }
});
test('cached Standard/Express clients remain accepted with zero server delivery charge',async()=>{
  for(const [method,name] of [['STANDARD','UPS'],['EXPRESS','DPD Geopost']]){
    const result=await run(method);
    assert.equal(result.response.status,200);assert.equal(result.order.courier,name);assert.equal(result.order.shipping_pence,0);
  }
});

test('manual GBP/EUR choice is saved and charged using GBP or the verified EUR quote; unsupported currencies never create an order',async()=>{
  for(const currency of ['GBP','EUR']){
    const quote=await usdQuoteHelpers.signUsdQuote({version:1,currency:'EUR',rateE8:117432100,date:new Date().toISOString().slice(0,10),expiresAt:Date.now()+3600000},'fixture-not-a-secret');
    const expected=currency==='EUR'?23369:19900;
    const result=await run('UPS','Italy',currency,currency==='EUR'?{eurToken:quote.token,total:expected}:{});
    assert.equal(result.response.status,200);assert.equal(result.order.currency,currency);
    assert.equal(result.order.total_pence,expected);assert.equal(result.stripe.get('line_items[0][price_data][unit_amount]'),String(expected));
    if(currency==='EUR')assert.equal(result.order.eur_rate_e8,117432100);
    assert.equal(result.stripe.get('adaptive_pricing[enabled]'),'false');
    assert.equal(result.stripe.get('line_items[0][price_data][currency]'),currency.toLowerCase());
  }
  const unquoted=await run('UPS','Italy','EUR');assert.equal(unquoted.response.status,409);assert.equal(unquoted.calls.length,0);
 const stale=await run('UPS','Italy','GBP',{total:19899});assert.equal(stale.response.status,409);assert.equal(stale.order,undefined);
  const invalid=await run('UPS','Italy','CAD');assert.equal(invalid.response.status,400);assert.equal(invalid.calls.length,0);
});

test('USD charges use a signed rate and current catalogue price, ignoring legacy SKU prices and rounding each unit',async()=>{
 const quote=await usdQuoteHelpers.signUsdQuote({version:1,rateE8:130713333,date:new Date().toISOString().slice(0,10),expiresAt:Date.now()+3600000},'fixture-not-a-secret');
 const result=await run('UPS','Italy','USD',{token:quote.token,total:3924,price:1308,variantPrice:15000,qty:3});
 assert.equal(result.response.status,200);assert.equal(result.order.currency,'USD');
 assert.equal(result.order.total_pence,3924);assert.equal(result.order.base_subtotal_pence,3003);assert.equal(result.order.usd_rate_e8,130713333);
 assert.equal(result.stripe.get('line_items[0][price_data][unit_amount]'),'1308');
 assert.equal(result.stripe.get('line_items[0][quantity]'),'3');assert.equal(result.stripe.get('line_items[0][price_data][currency]'),'usd');
});

test('missing or forged USD rates and stale displayed totals never create an order or payment session',async()=>{
 const quote=await usdQuoteHelpers.signUsdQuote({version:1,rateE8:130713333,date:new Date().toISOString().slice(0,10),expiresAt:Date.now()+3600000},'fixture-not-a-secret');
 for(const options of [{token:undefined,total:1},{token:quote.token.slice(0,-8)+'forged00',total:1},{token:quote.token,total:1}]){
  const result=await run('UPS','Italy','USD',options);
  assert.equal(result.response.status,409);assert.equal(result.order,undefined);assert.equal(result.stripe,undefined);
 }
});

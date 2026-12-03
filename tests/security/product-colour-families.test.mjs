import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { createRequire } from 'node:module';
const nativeRequire=createRequire(import.meta.url);
const families=JSON.parse(fs.readFileSync('src/data/product-colour-families.json','utf8'));
function module(file,require=()=>{throw Error('Unexpected import')}) {
 const exports={};const source=fs.readFileSync(file,'utf8').replaceAll('import.meta.env.DEV','true').replaceAll('import.meta.env.SSR','false');vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require,URL});return exports;
}
const inventory=module('src/lib/product-inventory.ts');
const api=module('src/lib/product-colour-families.ts',id=>id.endsWith('.json')?{default:families}:inventory);
const family=families[0];
test('a database-created family displays its saved title and keeps each colour price and gallery',()=>{
 const make=(slug,colour,price,extra={})=>({slug,name:slug,colourLabel:colour,colors:[{name:colour,hex:'#111111'}],sizes:['M'],
  image:slug+'.webp',gallery:[slug+'.webp'],priceGBP:price,priceUSD:price*2,...extra});
 const parent=make('new-jacket','Black',80,{storefrontTitle:'New Jacket'});
 const navy=make('new-jacket-colour-2','Navy',90,{colourParentSlug:parent.slug});
 const [group]=api.groupColourProducts([parent,navy]);
 assert.equal(group.name,'New Jacket');
 assert.equal(group.colourOptions.length,2);
 assert.equal(api.colourProduct(group,'Navy').priceUSD,180);
 assert.equal(api.colourProduct(group,'Navy').image,'new-jacket-colour-2.webp');
 assert.equal(api.groupColourProducts([navy]).length,0);
});
test('adding a child to a parent with several legacy colours keeps all its selectable colours',()=>{
 const make=(slug,colors,extra={})=>({slug,name:slug,colors:colors.map(name=>({name,hex:'#111111'})),sizes:['M'],
  image:slug+'.webp',gallery:[slug+'.webp'],priceGBP:80,...extra});
 const parent=make('old-jacket',['Black','Tan']);
 const navy=make('old-jacket-colour-2',['Navy'],{colourLabel:'Navy',colourParentSlug:parent.slug});
 const [group]=api.groupColourProducts([parent,navy]);
 assert.deepEqual([...group.colors.map(item=>item.name)],['Black','Tan','Navy']);
 assert.equal(api.colourProduct(group,'Tan',[{color:'Tan',sourceSlug:parent.slug}]).colour,'Tan');
 assert.deepEqual([...api.inventoryProductSlugs(group)],[parent.slug,navy.slug]);
});
test('all configured families use existing same-design records with unique colours and complete titles',()=>{
 const accessories=module('src/data/products/accessories.ts',()=>({getProductAsset:url=>url})).ACCESSORY_PRODUCTS;
 const catalogue=[...['approved-catalogue','approved-womens-catalogue'].flatMap(file=>JSON.parse(fs.readFileSync(`src/data/products/${file}.json`,'utf8')).products),...accessories];
 const used=new Set();
 assert.equal(families.length,48);
 for(const family of families){
  assert.ok(family.members.some(member=>member.slug===family.parentSlug));
  const records=family.members.map(member=>{
   assert.equal(used.has(member.slug),false,member.slug);used.add(member.slug);
   const record=catalogue.find(product=>product.slug===member.slug);assert.ok(record,member.slug);
   assert.equal(record.colors.length,1);assert.equal(record.colors[0].name,member.colour);assert.ok(record.gallery.includes(record.image));return record;
  });
  assert.equal(new Set(records.map(record=>record.itemGroupId)).size,1,'same existing design group');
  assert.equal(new Set(records.map(record=>record.audience??'men')).size,1,'do not mix men and women');
  assert.equal(new Set(family.members.map(member=>member.colour)).size,family.members.length);
  assert.equal(family.name,family.names.en);
  for(const locale of ['en','de','fr','it','es'])assert.ok(family.names[locale]?.trim(),family.parentSlug+' '+locale);
 }
 assert.equal(used.size,catalogue.length,'every approved Men/Women colour listing accounted for');
 const grouped=api.groupColourProducts(catalogue);
 assert.equal(grouped.length,families.length);
 for(const parent of grouped)for(const option of parent.colourOptions){
  const source=catalogue.find(record=>record.slug===option.slug);
  assert.equal(option.image,source.image);
  assert.equal(option.priceGBP,source.priceGBP);
  assert.deepEqual([...option.gallery],[...source.gallery]);
 }
 for(const parent of grouped)assert.equal(parent.colourOptions[0].slug,parent.slug,'parent colour stays first');
});
test('approved men and women bypass local single-colour draft overrides while unapproved drafts remain previews',()=>{
 const local=module('src/lib/local-catalogue.ts',id=>{
  if(id==='@/assets')return {getProductAsset:url=>url};
  if(id==='@/lib/catalogue-preview-edits')return {previewProduct:product=>product};
  const data=JSON.parse(fs.readFileSync(id.replace('@/data/','src/data/'),'utf8'));
  if(id.endsWith('/local-jackets.json'))data.products.push({...data.products[0],slug:'unapproved-preview-fixture'});
  return {default:data};
 });
 for(const name of ['approved-catalogue','approved-womens-catalogue'])for(const product of JSON.parse(fs.readFileSync(`src/data/products/${name}.json`,'utf8')).products){
  assert.equal(local.getLocalCatalogueProduct(product.slug),undefined,product.slug);
 }
 assert.ok(local.getLocalCatalogueProduct('unapproved-preview-fixture'));
});
test('gloves share one neutral parent and retain separate colour photos, prices and purchase identities',()=>{
 const products=module('src/data/products/accessories.ts',()=>({getProductAsset:url=>url})).ACCESSORY_PRODUCTS;
 const [parent]=api.groupColourProducts(products);assert.equal(parent.slug,'rider-gloves-carbon-white');
 assert.equal(parent.name,'Leather Motorcycle Gloves with Carbon Knuckles');assert.equal(parent.colourOptions.length,2);
 assert.equal(api.colourProduct(parent,'Black').slug,'rider-gloves-carbon-noir');
 assert.notEqual(api.colourProduct(parent,'Black').image,api.colourProduct(parent,'White/Noir').image);
 assert.equal(families[0].name,"Men's Leather Biker Jacket");
 const category=fs.readFileSync('src/routes/$locale.$category.tsx','utf8');
 assert.match(category,/groupColourProducts\(\[\.\.\.LOCAL_JACKET_PRODUCTS/,'direct category listings use the same parent grouping');
});
test('short colour labels match the approved swatches without hiding different colour combinations',()=>{
 for(const family of families){
  const choices=family.members.map(member=>({name:member.colour}));
  assert.equal(new Set(choices.map(choice=>api.colourChoiceLabel(choice.name,choices))).size,choices.length);
 }
 assert.equal(api.colourChoiceLabel('Black / Red / White',[{name:'Black / Red / White'},{name:'Navy / Grey / White'}]),'Black');
 assert.equal(api.colourChoiceLabel('Black / Red',[{name:'Black / Red'},{name:'Black / Yellow'}]),'Black / Red');
});
const products=family.members.map((m,i)=>({slug:m.slug,name:m.colour,colors:[{name:m.colour,hex:'#111111'}],sizes:['S','M'],image:`https://example.com/opaque-${i}-front`,gallery:[`https://example.com/opaque-${i}-front`,`https://example.com/opaque-${i}-back`],priceGBP:126.99+i,comparePriceGBP:i?undefined:150,collections:['new-in'],tagline:'Leather',description:'Jacket',specs:[]}));
test('six colour listings become one parent without changing source records, prices or image ownership',()=>{
 const before=JSON.stringify(products),other={...products[0],slug:'unrelated-jacket'};
 const grouped=api.groupColourProducts([...products,other]);assert.equal(grouped.length,2);assert.equal(grouped[1].slug,'unrelated-jacket');
 const parent=grouped[0];assert.equal(parent.slug,family.parentSlug);assert.equal(parent.colourOptions.length,6);assert.equal(parent.colors.length,6);
 for(let i=0;i<products.length;i++){const option=api.colourProduct(parent,family.members[i].colour);assert.equal(option.slug,products[i].slug);assert.equal(option.priceGBP,products[i].priceGBP);assert.equal(option.gallery[0],products[i].gallery[0]);assert.equal(option.comparePriceGBP,products[i].comparePriceGBP)}
 assert.equal(JSON.stringify(products),before,'no stock, price or SKU records rewritten');
 assert.equal(parent.gallery.length,12,'all colour photos belong to the public parent');
});
test('unpublished colours disappear and a missing parent does not publish its children separately',()=>{
 const parent=api.groupColourProducts(products.slice(0,-1))[0];assert.equal(parent.colourOptions.length,5);assert.equal(api.colourProduct(parent,family.members[5].colour),undefined);
 assert.equal(api.groupColourProducts(products.slice(1)).length,0);
});
test('family inventory preserves separate stock, purchase identity, prices and out-of-stock choices',()=>{
 const parent=api.groupColourProducts(products)[0];const rows=products.map((p,i)=>({slug:p.slug,product_variants:[{size:'M',color:family.members[i].colour,color_hex:'#111111',stock:i===1?0:i+2,active:true}]}));
 const combined=api.colourFamilyInventory(parent,rows);assert.equal(combined.length,6);
 assert.equal(inventory.stockForSelection(combined,'M',family.members[1].colour),0);assert.equal(inventory.stockForSelection(combined,'M',family.members[2].colour),4);
 assert.equal(combined[2].sourceSlug,products[2].slug);assert.equal(combined[2].priceGBP,products[2].priceGBP);
 assert.equal(inventory.initialInventorySelection(combined,null,family.members[2].colour).color,family.members[2].colour);
 const offers=inventory.inventoryOffers(combined,999,'GBP','https://tuxar.co.uk/en/product/parent');assert.equal(offers[2].price,products[2].priceGBP);assert.equal(offers[1].availability,'https://schema.org/OutOfStock');
 assert.throws(()=>api.colourFamilyInventory(parent,rows.slice(1)),/Availability could not be checked/);
});
test('product page binds gallery and basket to the selected source colour, not filename matches',()=>{
 const route=fs.readFileSync('src/routes/$locale.product.$slug.tsx','utf8');
 assert.match(route,/gallery: selectedColour.gallery/);assert.match(route,/\.eq\("slug", purchaseSlug\)/);assert.match(route,/slug: purchaseSlug/);assert.match(route,/catalogueUsd\(sourcePrice\)/);
});
test('legacy saved colours resolve to the parent without changing unrelated product identities',()=>{
 for(const member of family.members)assert.equal(api.parentProductSlug(member.slug),family.parentSlug);
 assert.equal(api.parentProductSlug('unrelated-jacket'),'unrelated-jacket');
});
test('saving and removing a parent handles old colour wishlists without changing basket lines',()=>{
 const store=module('src/store/shop.ts',id=>id==='@/lib/product-colour-families'?api:nativeRequire(id)).useShop;
 const line={slug:family.members[2].slug,size:'M',color:family.members[2].colour,qty:2,priceGBP:128.99};
 store.setState({cart:[line],wishlist:[family.members[1].slug,family.members[2].slug,'unrelated-jacket']});
 assert.equal(store.getState().isWished(family.parentSlug),true);store.getState().toggleWish(family.parentSlug);
 assert.equal(store.getState().wishlist.length,1);assert.equal(store.getState().wishlist[0],'unrelated-jacket');assert.equal(store.getState().cart[0],line);
 store.getState().toggleWish(family.members[3].slug);assert.equal(store.getState().wishlist[1],family.parentSlug);
});

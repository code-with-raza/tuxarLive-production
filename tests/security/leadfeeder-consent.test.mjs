import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';
const source=await fs.readFile('src/lib/leadfeeder.ts','utf8');
function setup({gpc=false,optOut=false,path='/en',existing}={}) {
 const scripts=[],timers=[],window={location:{pathname:path},ldfdr:existing};
 const document={createElement:()=>({}),head:{appendChild(s){s.remove=()=>scripts.splice(scripts.indexOf(s),1);scripts.push(s)}},getElementById:id=>scripts.find(s=>s.id===id)};
 const exports={};
 const require=()=>({globalPrivacyControl:()=>gpc,marketingOptedOut:()=>optOut,publicTrackingPath:p=>!/^\/en\/(admin|account|checkout)/.test(p)});
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require,window,document,setTimeout:cb=>timers.push(cb)});
 return {...exports,scripts,timers,window};
}
test('Leadfeeder preserves supplied ID and queue, and loads once only with Marketing consent',()=>{
 const api=setup();api.startLeadfeeder(false);assert.equal(api.scripts.length,0);
 api.startLeadfeeder(true);assert.equal(api.scripts[0].src,'https://sc.lfeeder.com/lftracker_v1_lYNOR8xRNVQ4WQJZ.js');assert.equal(api.scripts[0].async,true);
 assert.equal(api.window.ldfdr._q,undefined,'integration submits no identity data');
 api.window.ldfdr('example');assert.equal(api.window.ldfdr._q[0][0],'example');
 api.window.location.pathname='/en/product/example';api.startLeadfeeder(true);assert.equal(api.scripts.length,1);
 const existing=()=>{};const preserved=setup({existing});preserved.startLeadfeeder(true);assert.equal(preserved.window.ldfdr,existing);
});
test('GPC, opt-out and private routes block Leadfeeder even with a saved Marketing grant',()=>{
 for(const options of [{gpc:true},{optOut:true},{path:'/en/admin'},{path:'/en/account'},{path:'/en/checkout'}]){const api=setup(options);api.startLeadfeeder(true);assert.equal(api.scripts.length,0)}
});
test('failed Leadfeeder download retries without duplicate nodes and rechecks consent',()=>{
 const api=setup();api.startLeadfeeder(true);api.scripts[0].onerror();assert.equal(api.scripts.length,0);api.timers.shift()();assert.equal(api.scripts.length,1);api.startLeadfeeder(true);assert.equal(api.scripts.length,1);
 const declined=setup();declined.startLeadfeeder(true);declined.scripts[0].onerror();declined.startLeadfeeder(false);declined.timers.shift()();assert.equal(declined.scripts.length,0);
});
test('withdrawal clears the script and blocks pending retries; existing reload boundary covers Leadfeeder',async()=>{
 const api=setup();api.startLeadfeeder(true);api.scripts[0].onerror();api.clearLeadfeeder();api.timers.shift()();api.startLeadfeeder(true);assert.equal(api.scripts.length,0);assert.equal(api.leadfeederStarted(),true);
 const consent=await fs.readFile('src/components/site/CookieConsent.tsx','utf8');
 assert.match(consent,/if \(metaPixelStarted\(\)\) stopMarketing\(true, target\)/);
 assert.match(consent,/clearLeadfeeder\(\); clearRB2B\(\); stopHappierleads\(saved, destination\)/);
 assert.doesNotMatch(consent,/\bstart(?:Leadfeeder|Happierleads|RB2B)\s*\(/);
 assert.match(consent,/if \(!marketingConsent\) return;\s*syncMetaPage\(\);/);
 assert.match(consent,/window\.addEventListener\("online", syncMetaPage\);\s*return \(\) => window\.removeEventListener\("online", syncMetaPage\);/);
});

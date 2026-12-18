import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function setup(connection={}) {
 const images=[],timers=new Map();let serial=0;
 class Image {
  complete=false;naturalWidth=0;
  constructor(){images.push(this)}
  async decode(){this.decoded=true}
  async load(){this.complete=true;this.naturalWidth=960;await this.onload()}
 }
 const exports={},window={innerWidth:1200,devicePixelRatio:1,setTimeout:(fn,ms)=>{timers.set(++serial,{fn,ms});return serial},clearTimeout:id=>timers.delete(id)};
 const transform=(url,{width,height,crop})=>`${url}?w=${width}&h=${height}&crop=${crop}`;
 vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/lib/product-colour-images.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:()=>({cloudinaryUrl:transform}),window,navigator:{connection},Image});
 const start=()=>{for(const [id,timer] of [...timers])if(timer.ms===2000){timers.delete(id);timer.fn()}};
 return {api:exports,images,timers,start};
}
test('warm colour uses exactly the hero responsive source and decodes before becoming ready',async()=>{
 const {api,images}=setup();const ready=api.prepareColourImage('navy');assert.equal(api.colourImagePrepared('navy'),false);
 assert.equal(api.prepareColourImage('navy','high'),ready);assert.equal(images.length,1);assert.equal(images[0].fetchPriority,'high');
 const sources=api.productImageSources('navy');assert.equal(images[0].src,sources.src);assert.equal(images[0].srcset,sources.srcSet);assert.equal(images[0].sizes,sources.sizes);
 await images[0].load();await ready;assert.equal(images[0].decoded,true);assert.equal(api.colourImagePrepared('navy'),true);
});
test('failed or stalled colour downloads can retry',async()=>{
 const {api,images,timers}=setup();const first=api.prepareColourImage('navy');images[0].onerror();await first;
 const retry=api.prepareColourImage('navy');assert.equal(images.length,2);
 [...timers.values()].find(timer=>timer.ms===15000).fn();await retry;
 api.prepareColourImage('navy');assert.equal(images.length,3);
});
test('background warming waits two seconds, deduplicates, runs only two downloads and can stop queued work',async()=>{
 const {api,images,start}=setup();const stop=api.prepareColourChoices(['a','b','a','c','d']);assert.equal(images.length,0);start();assert.equal(images.length,2);
 await images[0].load();await Promise.resolve();assert.equal(images.length,3);stop();await images[1].load();await images[2].load();assert.equal(images.length,3);
});
test('background colour downloads respect Save-Data and slow connections',()=>{
 for(const connection of [{saveData:true},{effectiveType:'2g'},{effectiveType:'slow-2g'}]){
  const {api,images,start}=setup(connection);api.prepareColourChoices(['a','b']);start();assert.equal(images.length,0);
  api.prepareColourImage('a','high');assert.equal(images.length,1,'explicit colour intent can still load the selected image');
 }
});

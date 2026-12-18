import { startDetail, query } from "./lib/detail-rows";
import { earlyBag } from "./lib/early-bag";
import { validatedInventory, stockForSelection, initialInventorySelection } from "./lib/product-inventory";
import { productImageSources } from "./lib/product-colour-images";
import { measurements } from "./lib/jacket-measurements";

const slug = document.querySelector<HTMLMetaElement>('meta[name="tuxar-product"]')?.content;
if (slug && /^\/(en|it|fr|es|de)\/product\//.test(location.pathname)) {
  const request = startDetail(slug);
  if (request) void request.then(rows => {
    if (!rows || earlyBag.closed) return;
    const attach = () => { if (!earlyBag.closed) bind(slug, rows); };
    if (document.readyState === "loading") {
      // Do not wait for the main module and its deferred imports.
      document.addEventListener("readystatechange",attach,{once:true});
    } else attach();
  }).catch(()=>{ /* The regular product route retries an unavailable read. */ });
}

type Rows = NonNullable<Awaited<ReturnType<typeof query>>>;
function bind(parent:string, rows:Rows) {
  const root = document.querySelector<HTMLElement>("#root[data-prerendered-home]");
  if (!root || !rows.some(row=>row.slug === parent && row.status === "active")) return;
  const buttons = (key:string) => Array.from(root.querySelectorAll<HTMLButtonElement>("button[data-"+key+"]"));
  const colours = buttons("choice"), sizes = buttons("size"), buy = buttons("buy");
  const text = (key:string,value:string) => {
    const node = root.querySelector<HTMLElement>("[data-"+key+"]");
    if (node) node.textContent = value;
  };
  const locale = document.documentElement.lang || "en";
  const copy = ({
    en:["Available to order","Out of stock","Checking stock…","Added to bag","Please retry"],
    it:["Disponibile","Esaurito","Verifica…","Aggiunto al carrello","Riprova"],
    de:["Verfügbar","Ausverkauft","Prüfung…","Im Warenkorb","Erneut versuchen"],
    fr:["Disponible","Épuisé","Vérification…","Ajouté au panier","Réessayer"],
    es:["Disponible","Agotado","Comprobando…","Añadido a la cesta","Vuelve a intentarlo"]
  } as Record<string,string[]>)[locale];
  if (!copy || !buy.length || !colours.length || !sizes.length) return;
  const choices = colours.flatMap(button=>{
    const row=rows.find(r=>r.slug===button.dataset.sku && r.status==="active");
    const color=button.dataset.choice!;
    if (!row || !Number.isSafeInteger(row.price_usd_cents) || row.price_usd_cents<=0 ||
        !Number.isSafeInteger(row.price_pence) || row.price_pence<0) return [];
    const variants=validatedInventory(row.product_variants).filter(v=>v.color===color);
    if (!variants.length) return [];
    return [{row,button,color,variants}];
  });
  if (!choices.length) return;
  const params = new URLSearchParams(location.search);
  let choice = choices.find(c=>c.color===params.get("color")) ??
    choices.find(c=>c.button.getAttribute("aria-pressed")==="true") ?? choices[0];
  const initial=initialInventorySelection(choice.variants,params.get("size"),choice.color);
  if (!initial || !sizes.some(b=>b.dataset.size===initial.size)) return;
  const state = earlyBag.selection = {slug:parent,color:choice.color,size:initial.size,qty:1,cm:locale!=="en"};
  const money = new Intl.NumberFormat(locale==="en"?"en-US":locale,{style:"currency",currency:"USD"});
  const labels = buy.map(b=>b.textContent!.split("·")[0].trim());

  let busy=false;
  const stock=()=>stockForSelection(choice.variants,state.size,state.color);
  function update() {
    const count=stock();
    const price=choice.row.price_usd_cents/100;
    for(const button of colours){
      button.disabled=busy || !choices.some(c=>c.button===button);
      button.setAttribute("aria-pressed",String(button===choice.button));
      const dot=button.firstElementChild;
      for(const c of ["ring-2","ring-foreground","ring-offset-2"]) dot?.classList.toggle(c,button===choice.button);
    }
    for(const button of sizes){
      button.disabled=busy || !stockForSelection(choice.variants,button.dataset.size!,state.color);
      const on=button.dataset.size===state.size;
      button.setAttribute("aria-pressed",String(on));
      for(const c of ["bg-foreground","text-background"]) button.classList.toggle(c,on);
    }
    for(const b of buttons("step")) b.disabled=busy || (b.dataset.step==="1"?state.qty>=count:state.qty<=1);
    const label=choice.button.getAttribute("aria-label") || state.color;
    text("quantity",String(state.qty));
    text("current-colour",label);
    text("unit-price",money.format(price));
    text("mobile-summary",[state.size,label,money.format(price*state.qty)].join(" · "));
    text("availability",busy?copy[2]:count?copy[0]:copy[1]);
    text("stock",count?String(count):copy[1]);
    const values=measurements(state.size);
    text("fit-size",state.size);
    for(const b of buttons("fit-unit")) b.setAttribute("aria-pressed",String(b.dataset.fitUnit===(state.cm?"cm":"in")));
    root!.querySelectorAll<HTMLElement>("[data-fit-value]").forEach((node,i)=>{
      node.textContent=values?(values[i]*(state.cm?2.54:1)).toLocaleString(locale,{maximumFractionDigits:1})+(state.cm?" cm":" in"):"—";
    });
    buy.forEach((b,i)=>{
      b.disabled=busy || count<state.qty;
      b.textContent=busy?copy[2]:labels[i]+" · "+money.format(price*state.qty);
    });
  }
  function photo(){
    const image=root!.querySelector<HTMLImageElement>("[data-gallery-main]");
    if (!image || !choice.button.dataset.photo) return;
    const source=productImageSources(choice.button.dataset.photo);
    image.sizes=source.sizes; image.srcset=source.srcSet!; image.src=source.src;
  }
  async function add(){
    busy=true;
    update();
    try {
      const {row}=choice;
      const [fresh,{useShop}] = await Promise.all([query(parent,{sku:row.slug,size:state.size,color:state.color}),import("./store/shop")]);
      const current=fresh?.find(r=>r.slug===row.slug && r.status==="active");
      if(!fresh?.some(r=>r.slug===parent) || !current || current.price_usd_cents!==row.price_usd_cents ||
         current.price_pence!==row.price_pence) throw new Error("Product changed");
      const available=stockForSelection(validatedInventory(current.product_variants),state.size,state.color);
      const existing=useShop.getState().cart.find(i=>i.slug===row.slug && i.size===state.size && i.color===state.color);
      if (available < state.qty+(existing?.qty??0)) throw new Error("Stock changed");
      const item={slug:row.slug,name:root!.querySelector("h1")!.textContent!,image:choice.button.dataset.photo!,
        priceUSD:current.price_usd_cents/100,priceGBP:current.price_pence/100,
        color:state.color,size:state.size,qty:state.qty};
      useShop.getState().addToCart(item);
      earlyBag.added=item;
      text("availability",copy[3]);
      buy.forEach(b=>{b.textContent=copy[3]+" ✓";});
    } catch {
      busy=false; update(); text("availability",copy[4]);
      buy.forEach(b=>{b.textContent=copy[4];});
    }
  }
  const listener = new AbortController();
  earlyBag.detach = () => listener.abort();
  root.addEventListener("click",event=>{
    if(busy || earlyBag.closed || !(event.target instanceof Element)) return;
    const b=event.target.closest("button");
    if(!b || b.disabled) return;
    if(buy.includes(b)) {earlyBag.pending=add();return;}
    if(b.dataset.size) {state.size=b.dataset.size;state.qty=1;}
    else if(b.dataset.choice){
      const next=choices.find(c=>c.button===b);
      if(!next)return;
      choice=next;state.color=choice.color;
      if(!stock()) state.size=initialInventorySelection(choice.variants,null,state.color)?.size??state.size;
      state.qty=1;photo();
    } else if(b.dataset.step) state.qty=Math.max(1,Math.min(stock(),state.qty+Number(b.dataset.step)));
    else if(b.dataset.fitUnit) state.cm=b.dataset.fitUnit==="cm";
    else return;
    update();
  }, {signal:listener.signal});
  if(params.has("color"))photo();
  update();
  document.dispatchEvent(new Event("tuxar:controls-ready"));
}

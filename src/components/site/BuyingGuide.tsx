import { useEffect, useState } from "react";
import { estimatedDeliveryWindow } from "../../../supabase/functions/_shared/delivery";
import type { Locale } from "@/i18n/i18n";

import { earlyBag } from "@/lib/early-bag";
import { measurements } from "@/lib/jacket-measurements";
const copy = {
  en:["Chest Waist Length Shoulder Sleeve Wrist","Secure card payment · Guest checkout available","Free delivery","7–14 working days from order. We’ll email tracking details at dispatch."],
  it:["Torace Vita Lunghezza Spalle Manica Polso","Pagamento sicuro · Acquisto senza registrazione","Consegna gratuita","7–14 giorni lavorativi dall’ordine. Riceverai il tracking via email alla spedizione."],
  de:["Brust Taille Länge Schulter Ärmel Handgelenk","Sichere Kartenzahlung · Gastbestellung","Kostenlose Lieferung","7–14 Werktage ab Bestellung. Versanddetails per E-Mail."],
  fr:["Poitrine Taille Longueur Épaules Manche Poignet","Paiement sécurisé · Achat sans compte","Livraison gratuite","7 à 14 jours ouvrés après commande. Suivi par e-mail à l’expédition."],
  es:["Pecho Cintura Largo Hombro Manga Muñeca","Pago seguro · Compra sin registro","Envío gratuito","7–14 días laborables desde el pedido. Enviaremos el seguimiento por correo al despachar."],
};
export function Fit({size,locale,mens,specs,sizes}:{size:string;locale:Locale;mens:boolean;specs:{label:string;value:string}[];sizes:string[]}) {
  const [cm,setCm] = useState(() => earlyBag.selection?.cm ?? (locale !== "en"));
  const values = mens ? measurements(size) : undefined;
  if (!Array.isArray(values)) {
    const dimensions = specs.filter(s=>/dimensions|measurements|width|height|length|capacity|maße|dimensioni|medidas|capacité|abmessungen/i.test(s.label));
    return <section className="mt-4 bg-section p-4 text-sm" aria-live="polite">
      <strong>{({en:"Size",it:"Taglia",de:"Größe",fr:"Taille",es:"Talla"})[locale]} · {size || sizes.join(" / ")}</strong>
      <dl className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {dimensions.length ? dimensions.map(d=><div key={d.label}><dt className="text-xs text-muted-foreground">{d.label}</dt><dd>{d.value}</dd></div>) :
          <div className="col-span-full"><dt className="text-xs text-muted-foreground">{({en:"Available sizes",it:"Taglie disponibili",de:"Größen",fr:"Tailles",es:"Tallas"})[locale]}</dt><dd>{sizes.join(" · ")}</dd></div>}
      </dl>
    </section>;
  }
  return <section className="mt-4 bg-section p-4 text-sm">
    <div className="flex items-center gap-2"><strong data-fit-size="" className="mr-auto">{size}</strong>
      {["in","cm"].map(unit => <button data-fit-unit={unit} key={unit} type="button" aria-pressed={cm === (unit==="cm")} className="border px-3 py-2 aria-pressed:bg-foreground aria-pressed:text-background" onClick={()=>setCm(unit==="cm")}>{unit}</button>)}
    </div>
    <dl className="grid grid-cols-2 gap-3 py-2 sm:grid-cols-3" aria-live="polite">
      {copy[locale][0].split(" ").map((label,i)=><div key={label}><dt className="text-xs text-muted-foreground">{label}</dt>
        <dd data-fit-value={i}>{(values[i]*(cm?2.54:1)).toLocaleString(locale,{maximumFractionDigits:1})} {cm?"cm":"in"}</dd></div>)}
    </dl>
  </section>;
}
export function Arrival({locale}:{locale:Locale}) {
  const [range,setRange] = useState("");
  useEffect(()=>{
    const update = () => {
      const country = document.cookie.match(/(?:^|;\s*)tuxar-country=(GB|IT|FR|DE|ES)(?:;|$)/)?.[1];
      const {from,to} = estimatedDeliveryWindow(new Date(),14,country ?? (locale==="en"?"GB":"IT"));
      const fmt = new Intl.DateTimeFormat(locale==="en"?"en-GB":locale,{timeZone:"UTC",weekday:"short",day:"numeric",month:"short"});
      setRange(fmt.format(new Date(from))+" – "+fmt.format(new Date(to)));
    };
    update();
    window.addEventListener("tuxar-country-change",update);
    const id = window.setInterval(update,60000);
    return ()=>{ window.clearInterval(id); window.removeEventListener("tuxar-country-change",update); };
  },[locale]);
  const [,payment,title,note] = copy[locale];
  return <><p className="py-3 text-center text-xs">{payment}</p>
    <section className="border-y py-4"><h2 className="text-xs uppercase tracking-widest">{title}</h2>
    <p className="font-display text-xl min-h-7">{range}</p><p className="text-sm text-muted-foreground">{note}</p></section></>;
}

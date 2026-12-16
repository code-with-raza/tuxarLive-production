import { useEffect, useState } from "react";
import { pilot } from "./CampaignReviews";
import { publicSupabase as supabase } from "@/lib/supabase";

type Item = { slug: string; name: string; image: string | null; featured?: boolean };
const labels: Record<string, string[]> = {
  en: ["Purchased this past week", "Dismiss purchase notices"],
  it: ["Acquistato negli ultimi 7 giorni", "Chiudi notifiche"],
  es: ["Comprado en los últimos 7 días", "Cerrar avisos"],
  de: ["In den letzten 7 Tagen gekauft", "Hinweise schließen"],
  fr: ["Acheté ces 7 derniers jours", "Fermer les notifications"],
};
const featureLabels: Record<string, string[]> = {
  en: ["Featured product", "View jacket", "Dismiss notifications"],
  it: ["In primo piano", "Vedi giacca", "Chiudi notifiche"],
  es: ["Producto destacado", "Ver chaqueta", "Cerrar avisos"],
  de: ["Im Fokus", "Jacke ansehen", "Hinweise schließen"],
  fr: ["À découvrir", "Voir la veste", "Fermer les notifications"],
};

async function featuredItems(): Promise<Item[]> {
  const {data, error} = await supabase.from("products")
    .select("slug,name,product_images(url,position)")
    .eq("status","active").in("slug", Array.from(pilot));
  if (error || !data) return [];
  return Array.from(pilot).flatMap(slug => {
    const row = data.find(product => product.slug === slug);
    const photo = row?.product_images?.slice().sort((a: {position:number},b: {position:number}) => a.position-b.position)
      .find((img: {url:string}) => img.url?.startsWith("https://res.cloudinary.com/") && img.url.includes("/image/upload/"));
    if (!photo || !row?.name) return [];
    return [{slug, name:row.name, featured:true,
      image:photo.url.replace("/image/upload/", "/image/upload/c_fit,w_160,h_180,f_auto,q_auto/")}];
  });
}

const muted = "tuxar-notices-muted";

export function PurchaseNotices({locale, pathname}: {locale: string; pathname: string}) {
  const [item, setItem] = useState<Item>();
  const allowed = !/\/(checkout|confirmation|account|login|register|admin|cart|bag|auth|payment|orders?|reset-password)(\/|$)/i.test(pathname);
  useEffect(() => {
    setItem(undefined);
    if (!allowed) return;
    let active = true;
    let timer: number;
    let hide: number;
    let queue: Item[] = [];
    const show = () => {
      if (!active || !queue.length) return;
      try {
        if (sessionStorage.getItem(muted)) return;
        if (!document.hidden && !document.querySelector('[role="dialog"],dialog[open],[aria-modal="true"]')) {
          while (queue.length) {
            const next = queue.shift()!;
            if (next.featured && window.location.pathname.endsWith("/"+next.slug)) continue;
            const key = (next.featured ? "tuxar-feature:" : "tuxar-notice:") + next.slug;
            if (sessionStorage.getItem(key)) continue;
            const delay = Number(sessionStorage.getItem("tuxar-next-notice")) - Date.now();
            if (delay > 0) {
              queue.unshift(next);
              timer = window.setTimeout(show, delay);
              return;
            }
            sessionStorage.setItem(key, "1");
            sessionStorage.setItem("tuxar-next-notice", String(Date.now()+45000));
            setItem(next);
            hide = window.setTimeout(() => setItem(undefined), 5500);
            break;
          }
        }
        if (queue.length) timer = window.setTimeout(show, 2500);
      } catch { /* Skip if storage is unavailable. */ }
    };
    void (async () => {
      try {
        if (sessionStorage.getItem(muted)) return;
        const {data,error} = await supabase.rpc("storefront_notices");
        if (active && !error && Array.isArray(data)) {
          const items = data.length ? data : await featuredItems();
          if (!active) return;
          queue = items.filter((entry: Item) => !entry.featured || !window.location.pathname.endsWith("/"+entry.slug));
          if (!queue.length) return;
          timer = window.setTimeout(show, 6500);
        }
      } catch { /* Optional notices must never block browsing. */ }
    })();
    return () => { active = false; clearTimeout(timer); clearTimeout(hide); };
  }, [allowed]);
  if (!item || !allowed || (item.featured && pathname.endsWith("/"+item.slug))) return null;
  const [title, close] = labels[locale] ?? labels.en;
  const [featured, view, dismiss] = featureLabels[locale] ?? featureLabels.en;
  return <aside role="status" className="fixed inset-x-4 top-[101px] z-30 flex items-center gap-3 border bg-background p-3 shadow-lg lg:inset-auto lg:bottom-9 lg:left-9 lg:w-96">
    {item.image && <img alt="" src={item.image} className="h-20 w-16 shrink-0 object-contain"/>}
    <a href={ "/"+locale+"/product/"+encodeURIComponent(item.slug) } className="min-w-0 flex-1">
      <p className="text-[10px] uppercase tracking-[.18em]">{item.featured ? featured : title}</p>
      <p className="my-1 font-display text-lg leading-tight">{item.name}</p>
      {item.featured && <span className="text-xs underline underline-offset-4">{view} ↗</span>}
    </a>
    <button aria-label={item.featured ? dismiss : close} className="ml-auto self-start p-2" onClick={() => {
      setItem(undefined);
      try { sessionStorage.setItem(muted,"1"); } catch { /* Storage disabled */ }
    }}>×</button>
  </aside>;
}

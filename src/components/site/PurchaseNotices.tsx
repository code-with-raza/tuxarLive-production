import { useEffect, useRef, useState } from "react";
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

const deadlineKey = "tuxar-next-notice";
const lastKey = "tuxar-last-notice";
const randomItem = (items: Item[]) => items[Math.floor(Math.random() * items.length)];

export function PurchaseNotices({locale, pathname}: {locale: string; pathname: string}) {
  const [item, setItem] = useState<Item>();
  const dismissCurrent = useRef<(() => void) | null>(null);
  const allowed = !/\/(checkout|confirmation|account|login|register|admin|cart|bag|auth|payment|orders?|reset-password)(\/|$)/i.test(pathname);
  useEffect(() => {
    setItem(undefined);
    if (!allowed) return;
    let active = true;
    let timer: number;
    let hide: number;
    const medium = new URLSearchParams(window.location.search).get("utm_medium") || "";
    const paid = /^(paid[ _-]?(social|search)?|cpc|ppc|cpm)$/i.test(medium);
    const firstAt = Date.now() + (paid ? 15000 : 3000);
    let purchases: Item[] = [];
    let features: Item[] = [];

    function schedule(delay: number) {
      clearTimeout(timer);
      timer = window.setTimeout(show, Math.max(0, delay));
    }

    function show() {
      if (!active) return;
      try {
        const wait = Number(sessionStorage.getItem(deadlineKey)) - Date.now();
        if (wait > 0) return schedule(wait);
        if (document.hidden || document.querySelector('[role="dialog"],dialog[open],[aria-modal="true"]')) {
          schedule(1000);
          return;
        }
        const last = sessionStorage.getItem(lastKey);
        const eligible = (entry: Item) => !window.location.pathname.endsWith("/" + entry.slug);
        const fresh = purchases.filter(entry => eligible(entry) && entry.slug !== last &&
          !sessionStorage.getItem("tuxar-notice:" + entry.slug));
        let next: Item;
        if (fresh.length) {
          next = randomItem(fresh);
          sessionStorage.setItem("tuxar-notice:" + next.slug, "1");
        } else {
          const pool = features.filter(entry => eligible(entry) && entry.slug !== last);
          if (!pool.length) return;
          let remaining = pool.filter(entry => !sessionStorage.getItem("tuxar-feature:" + entry.slug));
          if (!remaining.length) {
            for (const entry of features) sessionStorage.removeItem("tuxar-feature:" + entry.slug);
            remaining = pool;
          }
          next = randomItem(remaining);
          sessionStorage.setItem("tuxar-feature:" + next.slug, "1");
        }
        sessionStorage.setItem(lastKey, next.slug);
        sessionStorage.setItem(deadlineKey, String(Date.now() + 45000));
        setItem(next);
        hide = window.setTimeout(() => setItem(undefined), 5500);
        schedule(45000);
      } catch { /* Skip if storage is unavailable. */ }
    }

    dismissCurrent.current = () => {
      clearTimeout(hide);
      setItem(undefined);
      try {
        sessionStorage.setItem(deadlineKey, String(Date.now() + (paid ? 45000 : 15000)));
        schedule(paid ? 45000 : 15000);
      } catch { clearTimeout(timer); }
    };
    void (async () => {
      try {
        const [result, products] = await Promise.all([
          supabase.rpc("storefront_notices"), featuredItems().catch(() => []),
        ]);
        if (!active) return;
        purchases = !result.error && Array.isArray(result.data) ? result.data : [];
        features = products;
        const saved = Number(sessionStorage.getItem(deadlineKey));
        schedule((paid ? Math.max(saved || 0, firstAt) : saved > Date.now() ? saved : firstAt) - Date.now());
      } catch { /* Optional notices must never block browsing. */ }
    })();
    return () => {
      active = false;
      dismissCurrent.current = null;
      clearTimeout(timer);
      clearTimeout(hide);
    };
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
    <button aria-label={item.featured ? dismiss : close} className="ml-auto self-start p-2" onClick={() => dismissCurrent.current?.()}>×</button>
  </aside>;
}

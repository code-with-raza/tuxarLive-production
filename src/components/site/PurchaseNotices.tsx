import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type Item = { slug: string; name: string; image: string | null };
const labels: Record<string, string[]> = {
  en: ["Purchased this past week", "Dismiss purchase notices"],
  it: ["Acquistato negli ultimi 7 giorni", "Chiudi notifiche"],
  es: ["Comprado en los últimos 7 días", "Cerrar avisos"],
  de: ["In den letzten 7 Tagen gekauft", "Hinweise schließen"],
  fr: ["Acheté ces 7 derniers jours", "Fermer les notifications"],
};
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
            const key = "tuxar-notice:" + next.slug;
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
        if (queue.length) timer = window.setTimeout(show, 45000);
      } catch { /* Skip if storage is unavailable. */ }
    };
    void (async () => {
      try {
        if (sessionStorage.getItem(muted)) return;
        const {data,error} = await supabase.rpc("storefront_notices");
        if (active && !error && Array.isArray(data)) {
          queue = data;
          timer = window.setTimeout(show, 6500);
        }
      } catch { /* Optional notices must never block browsing. */ }
    })();
    return () => { active = false; clearTimeout(timer); clearTimeout(hide); };
  }, [allowed]);
  if (!item || !allowed) return null;
  const [title, close] = labels[locale] ?? labels.en;
  return <aside role="status" className="fixed inset-x-4 top-[101px] z-30 flex items-center gap-3 border bg-background p-3 shadow-lg lg:inset-auto lg:bottom-9 lg:left-9 lg:w-96">
    {item.image && <img alt="" src={item.image} className="h-16 w-14 object-cover"/>}
    <div><p className="text-xs uppercase tracking-widest">{title}</p><p className="font-display text-lg leading-tight">{item.name}</p></div>
    <button aria-label={close} className="ml-auto self-start p-2" onClick={() => {
      setItem(undefined);
      try { sessionStorage.setItem(muted,"1"); } catch { /* Storage disabled */ }
    }}>×</button>
  </aside>;
}

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

const pilot = new Set([
  "mens-black-striped-sleeve-leather-cafe-racer-jacket",
  "mens-black-four-pocket-leather-cafe-racer-jacket",
  "mens-black-quilted-patch-leather-motorcycle-style-jacket",
  "mens-black-black-cross-cross-back-leather-zip-up-jacket",
  "womens-black-cape-shoulder-belted-leather-jacket",
]);

type Feedback = { slug: string; reviews: {stars:number; body:string}[]; recent:boolean };

export function useCampaignFeedback(slug: string, locale: string) {
  const [result, setResult] = useState<Feedback>();
  const enabled = locale === "en" && pilot.has(slug);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void (async () => {
      try {
        const {data,error} = await supabase.rpc("campaign_feedback", {product_key:slug});
        if (active && !error && Array.isArray(data?.reviews))
          setResult({slug,reviews:data.reviews,recent:data.recent === true});
      } catch { /* Optional feedback never blocks checkout. */ }
    })();
    return () => { active = false; };
  }, [enabled,slug]);
  return enabled && result?.slug === slug ? result : undefined;
}

export function ReviewLink({feedback}:{feedback?:Feedback}) {
  if (!feedback?.reviews.length) return null;
  const rows = feedback.reviews;
  const mean = rows.reduce((n,r)=>n+r.stars,0)/rows.length;
  return <a href="#customer-reviews" className="block text-sm underline underline-offset-4">★ {mean.toFixed(1)} / 5 · {rows.length} {rows.length===1?"review":"reviews"}</a>;
}

export function CampaignReviews({feedback,name,image}:{feedback:Feedback;name:string;image:string}) {
  const [visible,setVisible] = useState(false);
  const [limit,setLimit] = useState(3);
  useEffect(()=>{
    if (!feedback.recent) return;
    const show = window.setTimeout(()=>{
      if (document.hidden || window.scrollY > 100 || document.querySelector('[role="dialog"]')) return;
      try {
        if (sessionStorage.getItem("tuxar-notice-shown")) return;
        sessionStorage.setItem("tuxar-notice-shown","1");
      } catch { return; }
      setVisible(true);
    },3500);
    const hide = window.setTimeout(()=>setVisible(false),8500);
    return ()=>{clearTimeout(show);clearTimeout(hide);};
  },[feedback.recent]);
  return <section id="customer-reviews" className="mx-auto my-12 max-w-6xl scroll-mt-32 border-t px-5 py-8">
    <h2 className="font-display text-3xl">Customer reviews</h2>
    <div className="my-5 flex flex-wrap items-center justify-between gap-4">
      {feedback.reviews.length ? <ReviewLink feedback={feedback}/> : <p>Bought this jacket? Share your experience with the fit and feel.</p>}
      <a className="bg-foreground px-5 py-3 text-xs uppercase tracking-widest text-background" href={"mailto:tuxar.co@gmail.com?subject="+encodeURIComponent("Review — "+name)+"&body="+encodeURIComponent("Order number (private):\nRating out of 5:\nReview for publication without my name:\n")}>Write a review</a>
    </div>
    {feedback.reviews.slice(0,limit).map((r,i)=><article key={i} className="grid gap-3 border-t py-5 md:grid-cols-[25%_1fr]">
      <div aria-label={r.stars+" out of 5"}>{"★".repeat(r.stars)+"☆".repeat(5-r.stars)}</div>
      <p className="whitespace-pre-wrap break-words">{r.body}</p>
    </article>)}
    {feedback.reviews.length>limit && <button className="underline" onClick={()=>setLimit(limit+6)}>Show more reviews</button>}
    {visible && <aside role="status" className="fixed inset-x-4 top-[101px] z-30 flex items-center gap-3 border bg-background p-3 shadow-lg lg:inset-auto lg:bottom-9 lg:left-9 lg:w-96">
      <img alt="" src={image} className="h-16 w-14 object-cover"/>
      <div><p className="text-xs uppercase tracking-widest">Purchased this past week</p><p className="font-display text-lg leading-tight">{name}</p></div>
      <button aria-label="Dismiss purchase notice" className="ml-auto self-start p-2" onClick={()=>setVisible(false)}>×</button>
    </aside>}
  </section>;
}

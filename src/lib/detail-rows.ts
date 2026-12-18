import families from "../data/product-colour-families.json";

// Anonymous catalogue only. Keep this early read independent of auth and React.
const endpoint = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY;
export async function query(slug: string, item?: {sku:string; size:string; color:string}) {
  if (!endpoint || !key) throw new Error("Catalogue is not configured");
  const members = item ? new Set([slug,item.sku]) : new Set([slug, ...(families.find(f => f.parentSlug === slug)?.members.map(m => m.slug) ?? [])]);
  if ([...members].some(id => !/^[a-z0-9_-]+$/i.test(id))) return;
  const url = new URL("/rest/v1/products", endpoint);
  url.searchParams.set("select", item ? "slug,status,price_pence,price_usd_cents,product_variants(color,size,active,stock)" : "slug,status,price_pence,compare_price_pence,price_usd_cents,compare_price_usd_cents,storefront_title,family_parent_slug,family_colour,storefront_audience,storefront_collection,product_images(url,position),name,description,tagline,category,material,weight,seo_title,seo_description,product_variants(color,color_hex,size,active,stock),product_collections(collection_slug)");
  url.searchParams.set("status", "eq.active");
  if (item) {
    url.searchParams.set("slug", "in.(" + [...members].join(",") + ")");
    url.searchParams.set("product_variants.size", "eq." + item.size);
    url.searchParams.set("product_variants.color", "eq." + item.color);
    url.searchParams.set("product_variants.active", "eq.true");
  } else url.searchParams.set("or", "(slug.in.(" + [...members].join(",") + "),family_parent_slug.eq." + slug + ")");
  url.searchParams.set("order", "slug.asc");
  const headers = new Headers({ apikey: key });
  if (key.startsWith("eyJ")) headers.set("Authorization", "Bearer " + key);
  const response = await fetch(url, {
    headers, cache:"no-store", credentials: "omit", referrerPolicy: "no-referrer", redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error("Product details unavailable");
  const data = await response.json();
  if (!Array.isArray(data)) throw new Error("Invalid product response");
  return data;
}

declare global { interface Window { tuxarDetail?: { slug: string; at: number; request: ReturnType<typeof query> } } }
let consumed = false;
export function startDetail(slug: string) {
  if (consumed || !endpoint || !key || typeof window === "undefined") return;
  const prior = window.tuxarDetail;
  if (prior?.slug === slug && performance.now()-prior.at < 15000) return prior.request;
  const request = query(slug);
  window.tuxarDetail = { slug, at: performance.now(), request };
  void request.catch(() => { if (window.tuxarDetail?.request === request) delete window.tuxarDetail; });
  return request;
}
export function takeDetailRows(slug: string) {
  consumed = true;
  if (typeof window === "undefined") return query(slug);
  const initial = window.tuxarDetail;
  delete window.tuxarDetail;
  return initial?.slug === slug && performance.now() - initial.at < 15000 ? initial.request : query(slug);
}

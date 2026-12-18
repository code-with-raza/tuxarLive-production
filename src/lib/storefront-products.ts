import { PRODUCTS, type Product } from "@/data/products";
import { publicSupabase as supabase, isSupabaseConfigured } from "@/lib/supabase";
import { validatedInventory } from "./product-inventory";
import { takeDetailRows } from "./detail-rows";
import { colourFamilyInventory, groupColourProducts } from "./product-colour-families";

export type StorefrontPrice = {
  slug: string; status: string; price_pence: number; compare_price_pence: number | null;
  price_usd_cents?: number; compare_price_usd_cents?: number | null;
  storefront_title?: string | null; family_parent_slug?: string | null; family_colour?: string | null;
  storefront_audience?: Product["audience"] | null;
  storefront_collection?: string | null;
  product_images?: { url: string; position: number }[];
};
type ManagedProduct = StorefrontPrice & {
  name: string; description: string; tagline: string; category: Product["category"]; material: string; weight: string;
  seo_title: string; seo_description: string;
  product_collections?: { collection_slug: string }[];
  product_variants?: { color: string; color_hex: string; size: string; active: boolean; stock: number }[];
};

function galleryUrls(row: StorefrontPrice) {
  return [...(row.product_images ?? [])]
    .filter(image => /^https:\/\/res\.cloudinary\.com\/[a-z0-9_-]+\/image\/upload\//i.test(image.url))
    .sort((a, b) => a.position - b.position).map(image => image.url);
}

function fromManagedProduct(row: ManagedProduct): Product {
  // Keep the colour selectable when its last size is disabled.
  const variants = row.product_variants ?? [];
  const gallery = galleryUrls(row);
  return {
    slug: row.slug, name: row.name, description: row.description, tagline: row.tagline,
    category: row.category, material: row.material, weight: row.weight,
    seoTitle: row.seo_title || undefined, seoDescription: row.seo_description || undefined,
    collections: row.product_collections?.map(item => item.collection_slug),
    priceGBP: row.price_pence / 100, currency: "GBP", gallery, image: gallery[0] ?? "",
    colors: row.family_colour ? [{ name: row.family_colour, hex: variants.find(item => item.color === row.family_colour)?.color_hex ?? "#111111" }] :
      [...new Map(variants.map(item => [item.color, { name: item.color, hex: item.color_hex }])).values()],
    sizes: [...new Set(variants.map(item => item.size))], inStock: variants.some(item => item.active && item.stock > 0),
    rating: 0, reviewCount: 0, specs: [],
  };
}

/** The database owns publication, prices and uploaded galleries; retain source fallbacks. */
export function applyStorefrontPrices(products: Product[], rows: StorefrontPrice[]): Product[] {
  const active = new Map(rows.filter(row => row.status === "active").map(row => [row.slug, row]));
  return products.flatMap(product => {
    const row = active.get(product.slug);
    if (!row || !Number.isInteger(row.price_pence) || row.price_pence < 0) return [];
    const gallery = galleryUrls(row);
    return [{ ...product, priceGBP: row.price_pence / 100,
      storefrontTitle: row.storefront_title ?? undefined,
      audience: row.storefront_audience ?? product.audience,
      collections: row.storefront_collection ? [...new Set([...(product.collections ?? []), row.storefront_collection])] : product.collections,
      colourParentSlug: row.family_parent_slug ?? undefined, colourLabel: row.family_colour ?? undefined,
      priceUSD: row.price_usd_cents === undefined ? undefined : row.price_usd_cents / 100,
      comparePriceUSD: row.compare_price_usd_cents == null ? undefined : row.compare_price_usd_cents / 100,
      ...(gallery.length ? { image: gallery[0], gallery: [...new Set(gallery)] } : {}),
      comparePriceGBP: row.compare_price_pence !== null && row.compare_price_pence > row.price_pence
        ? row.compare_price_pence / 100 : undefined }];
  });
}

// Navigation may reuse a recent membership snapshot. Product loaders always
// read current prices, and inventory is checked separately for each selection.
let navigationSnapshot: { at: number; products: Product[] } | undefined;
export function navigationProducts() {
  if (pending) return pending;
  if (navigationSnapshot && Date.now() - navigationSnapshot.at < 15000) {
    return Promise.resolve(navigationSnapshot.products);
  }
  return getStorefrontProducts();
}
let pending: Promise<Product[]> | undefined;
let buildSnapshot: Product[] | undefined;

// The product route must not wait for navigation, recommendations or other stock.
async function readDetail(slug: string): Promise<Product | undefined> {
  const data = await takeDetailRows(slug);
  if (!data) return;
  const rows = data as ManagedProduct[];
  const selected = rows.find(r => r.slug === slug);
  if (!selected) return;
  const bundled = PRODUCTS.filter(p => rows.some(r => r.slug === p.slug));
  const managed = rows.filter(r => !bundled.some(p => p.slug === r.slug) &&
    (r.family_colour || rows.some(child => child.family_parent_slug === r.slug)));
  const product = groupColourProducts(applyStorefrontPrices([...bundled, ...managed.map(fromManagedProduct)], rows))
    .find(p => p.slug === slug);
  if (!product) return;
  product.inventory = product.colourOptions
    ? colourFamilyInventory(product, rows.map(r => ({ slug:r.slug, product_variants:r.product_variants ?? [] })))
    : validatedInventory(selected.product_variants ?? []);
  product.inStock = product.inventory.some(row => row.stock > 0);
  return product;
}

export const getProductDetail = readDetail;

export function getStorefrontProducts(): Promise<Product[]> {
  if (import.meta.env.SSR && buildSnapshot) return Promise.resolve(buildSnapshot);
  if (!isSupabaseConfigured()) {
    // Local design previews can run without a backend. Production must never fall back to old prices.
    return import.meta.env.DEV ? Promise.resolve(groupColourProducts(PRODUCTS)) : Promise.reject(new Error("The catalogue is unavailable. Please try again."));
  }
  if (pending) return pending;
  pending = (async () => {
    const rows: StorefrontPrice[] = [];
    // Page explicitly so PostgREST's row limit cannot silently hide the end of the catalogue.
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await supabase.from("products")
        .select("slug,status,price_pence,compare_price_pence,price_usd_cents,compare_price_usd_cents,storefront_title,family_parent_slug,family_colour,storefront_audience,storefront_collection,product_images(url,position)").eq("status", "active")
        .order("slug").range(offset, offset + 499).abortSignal(AbortSignal.timeout(15000));
      if (error) throw new Error("The catalogue could not be loaded. Please try again.");
      rows.push(...(data ?? []));
      if ((data?.length ?? 0) < 500) break;
    }
    const bundled = new Set(PRODUCTS.map(product => product.slug));
    const managed: Product[] = [];
    const images = new Map(rows.map(row => [row.slug, row.product_images]));
    const linkedParents = new Set(rows.map(row => row.family_parent_slug).filter(Boolean));
    const slugs = rows.filter(row => (row.family_colour || linkedParents.has(row.slug)) && !bundled.has(row.slug)).map(row => row.slug);
    for (let offset = 0; offset < slugs.length; offset += 100) {
      const { data, error } = await supabase.from("products")
        .select("slug,name,description,tagline,category,material,weight,seo_title,seo_description,price_pence,family_colour,product_variants(color,color_hex,size,active,stock),product_collections(collection_slug)")
        .in("slug", slugs.slice(offset, offset + 100)).eq("status", "active").abortSignal(AbortSignal.timeout(15000));
      if (error) throw new Error("The catalogue could not be loaded. Please try again.");
      managed.push(...(data as ManagedProduct[]).map(row => fromManagedProduct({ ...row, product_images: images.get(row.slug) })));
    }
    const products = applyStorefrontPrices([...PRODUCTS, ...managed], rows);
    // Unpublished local fixtures remain development-only and cannot override database products.
    const previews = import.meta.env.DEV ? PRODUCTS.filter(p => "cataloguePreview" in p && p.cataloguePreview === true) : [];
    const result = groupColourProducts([...products, ...previews.filter(p => !rows.some(row => row.slug === p.slug))]);
    if (import.meta.env.SSR) buildSnapshot = result;
    else navigationSnapshot = { at: Date.now(), products: result };
    return result;
  })().finally(() => { pending = undefined; });
  return pending;
}

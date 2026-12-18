import { useEffect, useState } from "react";
import { COLLECTIONS, PRODUCTS, type Product } from "@/data/products";
import { navigationProducts } from "./storefront-products";
import { collectionAudience, isProductForAudience } from "./product-audience";
import { categoryIncludes } from "./catalogCategories";
import { resolveSlug, type Locale } from "@/i18n/i18n";

export function collectionItems(products: Product[], slug: string, source: string = slug) {
  const audience = collectionAudience(slug);
  return products.filter(p => (p.collections?.includes(slug) || p.collections?.includes(source))
    && (!audience || isProductForAudience(p, audience)));
}

export function useVisibleLinks(locale: Locale) {
  const [products,setProducts] = useState<Product[]>(PRODUCTS);
  useEffect(() => {
    let active = true;
    void navigationProducts().then(rows => { if(active) setProducts(rows); }).catch(() => { /* Retain bundled navigation offline. */ });
    return () => { active = false; };
  }, []);
  return (to: string, param?: string, audience?: "men"|"women") => {
    const id = to.split("/").at(-1) || "";
    if (to.includes("/collections/")) {
      const slug = resolveSlug(param || id,"collection",locale);
      const source = COLLECTIONS.find(c=>c.slug===slug)?.sourceCollection;
      return collectionItems(products,slug,source).length > 0;
    }
    if (!audience) return true;
    return products.some(p => isProductForAudience(p,audience)
      && categoryIncludes(id,p.category,p.collections?.map(collection_slug=>({collection_slug}))));
  };
}

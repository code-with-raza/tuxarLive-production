import type { Product } from "@/data/product-types";

export function previewAdminRows(existing: { slug: string }[], drafts: Product[], status: string) {
  if (!["all", "draft"].includes(status)) return [];
  const slugs = new Set(existing.map((product) => product.slug));
  return drafts
    .filter((product) => !slugs.has(product.slug))
    .map((product) => ({
      id: `preview--${product.slug}`,
      slug: product.slug,
      name: product.name,
      category: product.category,
      price_pence: Math.round(product.priceGBP * 100),
      status: "draft",
      product_variants: [],
    }));
}
export const normaliseCatalogueSearch = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/['’‘]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

export function matchesCatalogueSearch(terms: string[], words: string[]) {
  return terms.every(term => words.some(word =>
    word.startsWith(term) || (/^\d+$/.test(term) && word.includes(term)),
  ));
}

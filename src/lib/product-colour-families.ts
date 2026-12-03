import families from "@/data/product-colour-families.json";
import type { Product } from "@/data/product-types";
import { validatedInventory, type ProductVariantStock } from "./product-inventory";

const byMember = new Map(families.flatMap(family => family.members.map(member => [member.slug, family] as const)));

export function colourFamily(slug: string) {
  return byMember.get(slug);
}

export function parentProductSlug(slug: string): string {
  return colourFamily(slug)?.parentSlug ?? slug;
}

/** Keep compact labels unambiguous when colourways share a base colour. */
export function colourChoiceLabel(value: string, choices: { name: string }[]): string {
  const base = value.split(/\s*\/\s*|\s*&\s*/)[0];
  return choices.filter(choice => choice.name.split(/\s*\/\s*|\s*&\s*/)[0] === base).length === 1 ? base : value;
}

/** A public parent retains the original purchasable records: no stock or order migration. */
export function groupColourProducts(products: Product[]): Product[] {
  const bySlug = new Map(products.map(product => [product.slug, product]));
  const children = new Map<string, Product[]>();
  for (const product of products) {
    if (!product.colourParentSlug) continue;
    const siblings = children.get(product.colourParentSlug) ?? [];
    siblings.push(product);
    children.set(product.colourParentSlug, siblings);
  }
  return products.flatMap(product => {
    if (product.colourParentSlug) return [];
    const family = colourFamily(product.slug);
    if (family && product.slug !== family.parentSlug) return [];
    const siblings = children.get(product.slug) ?? [];
    if (!family && !product.colourLabel && !siblings.length) return [product];
    const members = family?.members ?? product.colors.map(colour => ({ slug: product.slug, colour: colour.name }));
    const orderedMembers = [...[...members].sort((a, b) => Number(b.slug === product.slug) - Number(a.slug === product.slug)),
      ...siblings.map(child => ({ slug: child.slug, colour: child.colourLabel }))];
    const options = orderedMembers.flatMap(member => {
      const source = bySlug.get(member.slug);
      if (!source) return [];
      const colour = source.colors.find(colour => colour.name === member.colour);
      if (!colour) throw new Error(`Colour mapping needs review: ${member.slug}`);
      return [{ slug: source.slug, colour: colour.name, hex: colour.hex, image: source.image,
        gallery: [...source.gallery], sizes: [...source.sizes], priceGBP: source.priceGBP,
        comparePriceGBP: source.comparePriceGBP, priceUSD: source.priceUSD, comparePriceUSD: source.comparePriceUSD, name: source.name, tagline: source.tagline,
        description: source.description, specs: source.specs }];
    });
    const title = product.storefrontTitle ?? family?.name ?? product.name;
    return [{ ...product, name: title, seoTitle: (family ? undefined : product.seoTitle) || `${title} | Tuxar`, colourOptions: options,
      gallery: [...new Set(options.flatMap(option => option.gallery))],
      colors: options.map(option => ({ name: option.colour, hex: option.hex })),
      sizes: [...new Set(options.flatMap(option => option.sizes))],
      collections: [...new Set([...(product.collections ?? []), ...orderedMembers.flatMap(member => bySlug.get(member.slug)?.collections ?? [])])] }];
  });
}

export function colourProduct(product: Product, colour: string, inventory?: ProductVariantStock[]) {
  const source = inventory?.find(variant => variant.color === colour)?.sourceSlug;
  return product.colourOptions?.find(option => option.colour === colour && (!source || option.slug === source));
}

export function inventoryProductSlugs(product: Product): string[] {
  return product.colourOptions ? [...new Set(product.colourOptions.map(option => option.slug))] : [product.slug];
}

export function colourFamilyInventory(product: Product, rows: { slug: string; product_variants: ProductVariantStock[] }[]): ProductVariantStock[] {
  const expected = inventoryProductSlugs(product);
  if (expected.some(slug => !rows.some(row => row.slug === slug))) throw new Error("Availability could not be checked. Please try again.");
  const combined = rows.flatMap(row => {
    if (!expected.includes(row.slug)) return [];
    const option = product.colourOptions?.find(option => option.slug === row.slug);
    return validatedInventory(row.product_variants)
      .map(variant => ({ ...variant, ...(option ? { sourceSlug: row.slug, priceGBP: option.priceGBP, priceUSD: option.priceUSD } : {}) }));
  });
  const owners = new Map<string, string>();
  for (const variant of combined) {
    if (!variant.sourceSlug) continue;
    if (owners.has(variant.color) && owners.get(variant.color) !== variant.sourceSlug) throw new Error("Multiple colour records use the same name. Review the colour mapping.");
    owners.set(variant.color, variant.sourceSlug);
  }
  return combined;
}

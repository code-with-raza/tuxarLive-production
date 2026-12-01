import { CATALOGUE_CUTOVER_RATE, usdMinor } from "../../supabase/functions/_shared/usd-money";

export type CataloguePrice = { priceGBP: number; priceUSD?: number; comparePriceGBP?: number; comparePriceUSD?: number };

export const legacyCatalogueCents = (pence: number) => usdMinor(pence, CATALOGUE_CUTOVER_RATE);

export function catalogueUsd(product: CataloguePrice) {
  return product.priceUSD ?? legacyCatalogueCents(Math.round(product.priceGBP * 100)) / 100;
}

export function catalogueCompareUsd(product: CataloguePrice) {
  return product.comparePriceUSD ?? (product.comparePriceGBP === undefined
    ? undefined : legacyCatalogueCents(Math.round(product.comparePriceGBP * 100)) / 100);
}

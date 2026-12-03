export type ColourPrices = { price: string; compare: string };

export function colourPriceCents({ price, compare }: ColourPrices) {
  const parse = (amount: string) => {
    if (!/^\d+(?:\.\d{1,2})?$/.test(amount.trim())) throw new Error("Enter a USD price with up to two decimal places.");
    const cents = Math.round(Number(amount) * 100);
    if (!Number.isSafeInteger(cents) || cents > 2147483647) throw new Error("Enter a valid USD price.");
    return cents;
  };
  const selling = parse(price);
  const compareAt = compare.trim() ? parse(compare) : null;
  if (compareAt !== null && compareAt < selling) throw new Error("Compare-at price must be at least the selling price.");
  return { price_usd_cents: selling, compare_price_usd_cents: compareAt };
}

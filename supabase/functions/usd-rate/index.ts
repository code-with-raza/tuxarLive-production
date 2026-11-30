import { secureServe, HttpError } from "../_shared/http.ts";
import { signUsdQuote } from "../_shared/usd-quote.ts";
import { validUsdRate, type QuoteCurrency, type UsdRate } from "../_shared/usd-money.ts";

const cache = new Map<QuoteCurrency, { rateE8: number; date: string; fetchedAt: number }>();
const requests = new Map<QuoteCurrency, Promise<void>>();
async function updateRate(currency: QuoteCurrency) {
  const response = await fetch(`https://api.frankfurter.dev/v2/rate/gbp/${currency.toLowerCase()}`, { signal: AbortSignal.timeout(8000), redirect: "error" });
  if (!response.ok) throw new HttpError(503, `${currency} pricing is temporarily unavailable. Retry or choose GBP.`);
  const data = await response.json();
  if (data.base !== "GBP" || data.quote !== currency || typeof data.rate !== "number") throw new HttpError(503, "Exchange rate provider returned an invalid rate");
  const rate: UsdRate = { version: 1, currency, rateE8: Math.round(data.rate * 100000000), date: data.date, expiresAt: Date.now() + 2 * 3600000 };
  if (!validUsdRate(rate)) throw new HttpError(503, `A current ${currency} exchange rate is unavailable`);
  cache.set(currency, { rateE8: rate.rateE8, date: rate.date, fetchedAt: Date.now() });
}
secureServe("usd-rate", { auth: "public", limit: 30, windowSeconds: 60 }, async (request) => {
  const payload = await request.json().catch(() => null);
  const currency = payload?.currency ?? "USD";
  if (currency !== "USD" && currency !== "EUR") throw new HttpError(400, "Unsupported quote currency");
  const previous = cache.get(currency);
  if (!previous || Date.now() - previous.fetchedAt > 3600000) {
    if (!requests.has(currency)) requests.set(currency, updateRate(currency).finally(() => requests.delete(currency)));
    await requests.get(currency);
  }
  const cached = cache.get(currency);
  if (!cached) throw new HttpError(503, `${currency} pricing is unavailable`);
  const quote = await signUsdQuote({ version: 1, currency, rateE8: cached.rateE8, date: cached.date, expiresAt: Date.now() + 2 * 3600000 }, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "");
  return Response.json(quote);
});

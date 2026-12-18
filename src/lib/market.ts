import { useSyncExternalStore } from "react";
import { publicSupabase } from "./supabase";
import { fromUsdMinor, RATE_SCALE, validUsdRate, type QuoteCurrency, type UsdQuote } from "../../supabase/functions/_shared/usd-money";
import { catalogueUsd, type CataloguePrice } from "./catalogue-money";
export type Currency = "GBP" | "EUR" | "USD";
const formats = new Map<string, Intl.NumberFormat>();
const listeners = new Set<() => void>();
if (typeof window !== "undefined") window.addEventListener?.("tuxar-country-change", () => listeners.forEach(listener => listener()));
const valid = (value: unknown): value is Currency => value === "GBP" || value === "EUR" || value === "USD";
const quoteListeners = new Set<() => void>();
const emptyQuote = { quote: null as UsdQuote | null, loading: false, error: null as string | null };
const quotes: Record<QuoteCurrency, typeof emptyQuote> = { EUR: emptyQuote, USD: emptyQuote };
const pending = new Map<QuoteCurrency, Promise<void>>();
const timers = new Map<QuoteCurrency, ReturnType<typeof setTimeout>>();
const cacheKey = (currency: QuoteCurrency) => "tuxar-fx-quote-v1-" + currency;
function publishQuote(currency: QuoteCurrency, next: typeof emptyQuote) {
  quotes[currency] = next;
  quoteListeners.forEach(listener => listener());
}
function acceptQuote(currency: QuoteCurrency, quote: UsdQuote) {
  if (!validUsdRate(quote) || (quote.currency ?? "USD") !== currency || typeof quote.token !== "string" || quote.token.length > 2048) throw new Error("Invalid exchange rate quote");
  clearTimeout(timers.get(currency));
  publishQuote(currency, { quote, loading: false, error: null });
  timers.set(currency, setTimeout(() => {
    const selectedCurrency = selected() ?? "USD";
    if (selectedCurrency !== "USD" && (currency === "USD" || selectedCurrency === currency)) void refreshExchangePricing(currency);
    else publishQuote(currency, { quote: null, loading: false, error: "Pricing expired. Refresh the exchange rate." });
  }, Math.max(1, quote.expiresAt - Date.now())));
  try { window.sessionStorage.setItem(cacheKey(currency), JSON.stringify(quote)); } catch { /* In-memory pricing remains available. */ }
}
export function refreshExchangePricing(currency: QuoteCurrency): Promise<void> {
  const existing = pending.get(currency);
  if (existing) return existing;
  const request = Promise.resolve().then(async () => {
    try {
      for (const delay of [0, 900, 2500]) {
        if (delay) await new Promise<void>(resolve => setTimeout(resolve, delay));
        const { data, error } = await publicSupabase.functions.invoke("usd-rate", { body: { currency }, timeout: 12000 });
        if (!error && data) {
          acceptQuote(currency, data);
          return;
        }
        const status = error?.context?.status;
        if (status && status < 500 && status !== 408) break;
      }
      throw new Error("We couldn't confirm your total. Refresh the exchange rate to try again.");
    } catch (error) {
      publishQuote(currency, { quote: null, loading: false, error: error instanceof Error ? error.message : "Exchange rate unavailable" });
    } finally { pending.delete(currency); }
  });
  pending.set(currency, request);
  clearTimeout(timers.get(currency));
  publishQuote(currency, { ...quotes[currency], loading: true, error: null });
  return request;
}
function initializeQuote(currency: QuoteCurrency) {
  const state = quotes[currency];
  if (state.quote || state.loading || state.error) return;
  try {
    const cached = JSON.parse(window.sessionStorage.getItem(cacheKey(currency)) || "null");
    if (validUsdRate(cached)) { acceptQuote(currency, cached as UsdQuote); return; }
  } catch { /* Refresh missing, invalid or expired browser data. */ }
  void refreshExchangePricing(currency);
}
function selected(): Currency | null {
  if (typeof document === "undefined") return null;
  const cookies = document.cookie;
  if (!/(?:^|;\s*)tuxar-currency-manual=1(?:;|$)/.test(cookies)) {
    const country = cookies.match(/(?:^|;\s*)tuxar-country=(GB|IT|FR|ES|DE)(?:;|$)/)?.[1];
    return country === "GB" ? "GBP" : country ? "EUR" : null;
  }
  const value = cookies.match(/(?:^|;\s*)tuxar-currency=(GBP|EUR|USD)(?:;|$)/)?.[1];
  return valid(value) ? value : null;
}
export function setCurrency(value: Currency, manual = true) {
  if (!valid(value)) return;
  document.cookie = `tuxar-currency=${value}; path=/; max-age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
  if (manual) document.cookie = `tuxar-currency-manual=1; path=/; max-age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
  listeners.forEach(listener => listener());
}
// Canonical product offers use the catalogue currency on every language route.
export function localeCurrency(_locale?: string): Currency { return "USD"; }
export function countryDetectionNotice(locale: string) {
  return ({
    en:"We use Country.is to estimate your country from your IP address and suggest a language. No GPS location, account details or bag contents are sent. You can change language and currency yourself; your choices are remembered.",
    it:"Utilizziamo Country.is per stimare il paese dall’indirizzo IP e proporre la lingua. Non inviamo posizione GPS, dati dell’account o contenuto del carrello. Puoi modificare lingua e valuta; le tue scelte vengono ricordate.",
    de:"Country.is ermittelt anhand Ihrer IP-Adresse das ungefähre Land, um eine Sprache vorzuschlagen. GPS-Standort, Kontodaten und Warenkorbinhalte werden nicht gesendet. Sprache und Währung können Sie selbst wählen; Ihre Auswahl wird gespeichert.",
    fr:"Country.is estime votre pays à partir de votre adresse IP pour proposer une langue. Aucune position GPS, donnée de compte ou contenu du panier n’est transmis. Vous pouvez modifier la langue et la devise ; vos choix sont mémorisés.",
    es:"Country.is estima tu país a partir de tu dirección IP para sugerir un idioma. No se envían ubicación GPS, datos de cuenta ni contenido de la bolsa. Puedes cambiar el idioma y la moneda; tus elecciones se guardan.",
  } as Record<string,string>)[locale] || "";
}
export function useMarketCurrency(locale = "en", forCheckout = false) {
  const chosen = useSyncExternalStore(listener => { listeners.add(listener); return () => { listeners.delete(listener); }; }, selected, () => null);
  const currency = chosen ?? localeCurrency(locale);
  const subscribe = (listener: () => void, target: QuoteCurrency, needed: boolean) => {
    // Distinct subscribers allow the two quote stores to share notifications safely.
    const notify = () => listener();
    quoteListeners.add(notify);
    if (needed) initializeQuote(target);
    return () => { quoteListeners.delete(notify); };
  };
  const needsUsd = currency !== "USD" || forCheckout;
  const usd = useSyncExternalStore(listener => subscribe(listener, "USD", needsUsd), () => needsUsd ? quotes.USD : emptyQuote, () => emptyQuote);
  const eur = useSyncExternalStore(listener => subscribe(listener, "EUR", currency === "EUR"), () => currency === "EUR" ? quotes.EUR : emptyQuote, () => emptyQuote);
  const usdQuote = validUsdRate(usd.quote) && !usd.loading && !usd.error ? usd.quote : null;
  const eurQuote = validUsdRate(eur.quote) && !eur.loading && !eur.error ? eur.quote : null;
  const coherent = currency !== "EUR" || Boolean(eurQuote && eurQuote.date === usdQuote?.date);
  const currencyReady = !needsUsd || Boolean(usdQuote && coherent);
  const targetRate = currency === "EUR" ? eurQuote?.rateE8 : RATE_SCALE;
  const toMinor = (amountUSD: number) => {
    const cents = Math.round(amountUSD * 100);
    return currency === "USD" ? cents : currencyReady && usdQuote && targetRate ? fromUsdMinor(cents, usdQuote.rateE8, targetRate) : 0;
  };
  const toGbpMinor = (amountUSD: number) => usdQuote
    ? fromUsdMinor(Math.round(amountUSD * 100), usdQuote.rateE8, RATE_SCALE) : 0;
  const key = locale + currency;
  let formatter = formats.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale === "en" ? (currency === "USD" ? "en-US" : "en-GB") : locale, {
      style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2,
    });
    formats.set(key,formatter);
  }
  const formatMinor = (minor: number) => !currencyReady ? "—" : formatter.format(minor / 100);
  const cartMinor = (cart: (CataloguePrice & { qty: number })[]) => cart.reduce((sum, item) => sum + toMinor(catalogueUsd(item)) * item.qty, 0);
  return { currency, setCurrency, currencyReady, toMinor, formatMinor, cartMinor,
    formatMoney: (amount: number) => formatMinor(toMinor(amount)),
    formatSaving: (previous: number, current: number) => formatMinor(toMinor(previous) - toMinor(current)),
    formatLineMoney: (amount: number, qty: number) => formatMinor(toMinor(amount) * qty),
    formatCartTotal: (cart: (CataloguePrice & { qty: number })[]) => formatMinor(cartMinor(cart)),
    toGbpMinor, usdQuote, eurQuote,
    rateError: usd.error ?? eur.error ?? (usdQuote && eurQuote && !coherent ? "Reference rates are updating. Refresh pricing." : null),
    rateInfo: currency === "USD" ? "USD catalogue price" : usdQuote && targetRate && coherent
      ? `1 USD ≈ ${(targetRate / usdQuote.rateE8).toFixed(6)} ${currency} · ${usdQuote.date}` : `Loading ${currency} pricing…`,
    refreshPricing: () => Promise.all([refreshExchangePricing("USD"), ...(currency === "EUR" ? [refreshExchangePricing("EUR")] : [])]),
  };
}

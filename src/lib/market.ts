import { useSyncExternalStore } from "react";
import { publicSupabase } from "./supabase";
import { usdMinor, validUsdRate, type QuoteCurrency, type UsdQuote } from "../../supabase/functions/_shared/usd-money";
export type Currency = "GBP" | "EUR" | "USD";
const listeners = new Set<() => void>();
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
  timers.set(currency, setTimeout(() => publishQuote(currency, { quote, loading: false, error: "Pricing expired. Refresh the rate and review your total." }), Math.max(1, quote.expiresAt - Date.now())));
  try { window.sessionStorage.setItem(cacheKey(currency), JSON.stringify(quote)); } catch { /* In-memory pricing remains available. */ }
}
export function refreshExchangePricing(currency: QuoteCurrency): Promise<void> {
  const existing = pending.get(currency);
  if (existing) return existing;
  const request = Promise.resolve().then(async () => {
    try {
      const { data, error } = await publicSupabase.functions.invoke("usd-rate", { body: { currency } });
      if (error || !data) throw new Error(currency + " pricing is temporarily unavailable. Retry or choose GBP.");
      acceptQuote(currency, data);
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
  if (!/(?:^|;\s*)tuxar-currency-manual=1(?:;|$)/.test(document.cookie)) return null;
  const value = document.cookie.match(/(?:^|;\s*)tuxar-currency=(GBP|EUR|USD)(?:;|$)/)?.[1];
  return valid(value) ? value : null;
}
export function setCurrency(value: Currency, manual = true) {
  if (!valid(value)) return;
  document.cookie = `tuxar-currency=${value}; path=/; max-age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
  if (manual) document.cookie = `tuxar-currency-manual=1; path=/; max-age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
  listeners.forEach(listener => listener());
}
// Canonical prices and structured data are GBP on every language route.
export function localeCurrency(_locale?: string): Currency { return "GBP"; }
export function countryDetectionNotice(locale: string) {
  return ({
    en:"We use Country.is to estimate your country from your IP address and suggest a language. No GPS location, account details or bag contents are sent. You can change language and currency yourself; your choices are remembered.",
    it:"Utilizziamo Country.is per stimare il paese dall’indirizzo IP e proporre la lingua. Non inviamo posizione GPS, dati dell’account o contenuto del carrello. Puoi modificare lingua e valuta; le tue scelte vengono ricordate.",
    de:"Country.is ermittelt anhand Ihrer IP-Adresse das ungefähre Land, um eine Sprache vorzuschlagen. GPS-Standort, Kontodaten und Warenkorbinhalte werden nicht gesendet. Sprache und Währung können Sie selbst wählen; Ihre Auswahl wird gespeichert.",
    fr:"Country.is estime votre pays à partir de votre adresse IP pour proposer une langue. Aucune position GPS, donnée de compte ou contenu du panier n’est transmis. Vous pouvez modifier la langue et la devise ; vos choix sont mémorisés.",
    es:"Country.is estima tu país a partir de tu dirección IP para sugerir un idioma. No se envían ubicación GPS, datos de cuenta ni contenido de la bolsa. Puedes cambiar el idioma y la moneda; tus elecciones se guardan.",
  } as Record<string,string>)[locale] || "";
}
export function useMarketCurrency(locale = "en") {
  const chosen = useSyncExternalStore(listener => { listeners.add(listener); return () => { listeners.delete(listener); }; }, selected, () => null);
  const currency = chosen ?? localeCurrency(locale);
  const fx = useSyncExternalStore(listener => {
    quoteListeners.add(listener);
    if (currency !== "GBP") initializeQuote(currency);
    return () => { quoteListeners.delete(listener); };
  }, () => currency === "GBP" ? emptyQuote : quotes[currency], () => emptyQuote);
  const currencyReady = currency === "GBP" || Boolean(fx.quote && !fx.loading && !fx.error && validUsdRate(fx.quote));
  const toMinor = (amount: number) => {
    const gbpMinor = Math.round(amount * 100);
    return currency === "GBP" ? gbpMinor : currencyReady && fx.quote ? usdMinor(gbpMinor, fx.quote.rateE8) : 0;
  };
  const formatMinor = (minor: number) => !currencyReady ? "—" : new Intl.NumberFormat(locale === "en" ? (currency === "USD" ? "en-US" : "en-GB") : locale, {
    style: "currency", currency, minimumFractionDigits: currency !== "GBP" || minor % 100 ? 2 : 0, maximumFractionDigits: 2,
  }).format(minor / 100);
  const cartMinor = (cart: { priceGBP: number; qty: number }[]) => cart.reduce((sum, item) => sum + toMinor(item.priceGBP) * item.qty, 0);
  return { currency, setCurrency, currencyReady, toMinor, formatMinor, cartMinor,
    formatMoney: (amount: number) => formatMinor(toMinor(amount)),
    formatSaving: (previous: number, current: number) => formatMinor(toMinor(previous) - toMinor(current)),
    formatLineMoney: (amount: number, qty: number) => formatMinor(toMinor(amount) * qty),
    formatCartTotal: (cart: { priceGBP: number; qty: number }[]) => formatMinor(cartMinor(cart)),
    exchangeQuote: fx.quote,
    rateError: fx.error,
    rateInfo: fx.quote ? `1 GBP = ${fx.quote.rateE8 / 100000000} ${currency} · Reference rate ${fx.quote.date}` : `Loading ${currency} pricing…`,
    refreshPricing: () => currency === "GBP" ? Promise.resolve() : refreshExchangePricing(currency),
  };
}

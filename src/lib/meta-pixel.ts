import { readCookiePreferences } from "./cookie-preferences";
import { globalPrivacyControl, marketingOptedOut, publicTrackingPath } from "./happierleads";

const pixelId = import.meta.env.VITE_META_PIXEL_ID?.trim();
const scriptId = "tuxar-meta-pixel";
type MetaQueue = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void;
  queue: IArguments[];
  push?: MetaQueue;
  loaded: boolean;
  version: string;
  disablePushState: boolean;
};
const metaWindow = () => window as Window & { fbq?: MetaQueue; _fbq?: MetaQueue };
type Item = { id: string; quantity: number; item_price: number };
export type MetaPurchase = { orderId: string; value: number; currency: string; items: Item[] };
let started = false;
let loaded = false;
let blocked = false;
let lastPage: string | undefined;
let lastProductPage: string | undefined;
let checkoutStarted = false;
let checkout: { page: string; items: Item[]; value: number; currency: string } | undefined;
let product: { page: string; item: Item } | undefined;
const pendingPurchases = new Map<string, MetaPurchase>();
const sentPurchases = new Set<string>();

function canTrack() {
  return typeof window !== "undefined" && Boolean(pixelId && /^\d{5,30}$/.test(pixelId)) &&
    !blocked && !globalPrivacyControl() && !marketingOptedOut() && readCookiePreferences()?.marketing === true;
}

export function metaTrackingPath(path: string) {
  return publicTrackingPath(path) || /^\/(?:en|de|es|fr|it)\/(?:checkout|confirmation)\/?$/.test(path);
}

function injectMeta() {
  const vendor = metaWindow();
  if (vendor.fbq && !started) return false; // Leave any externally installed pixel alone.
  if (!vendor.fbq) {
    // The SDK expects arguments objects in its bootstrap queue.
    const fbq: MetaQueue = Object.assign(function (...args: unknown[]) {
      if (fbq.callMethod) fbq.callMethod(...args);
      // eslint-disable-next-line prefer-rest-params
      else fbq.queue.push(arguments);
    }, { queue: [] as IArguments[], loaded: true, version: "2.0", disablePushState: true });
    fbq.push = fbq;
    vendor.fbq = vendor._fbq = fbq;
    fbq("set", "autoConfig", false, pixelId);
    fbq("init", pixelId);
  }
  if (document.getElementById(scriptId) || loaded) return true;
  started = true;
  const script = document.createElement("script");
  script.id = scriptId;
  script.async = true;
  script.fetchPriority = "low";
  script.referrerPolicy = "no-referrer";
  script.src = "https://connect.facebook.net/en_US/fbevents.js";
  script.onload = () => {
    if (!canTrack()) return;
    loaded = true;
    for (const purchase of pendingPurchases.values()) sendPurchase(purchase);
    pendingPurchases.clear();
  };
  script.onerror = () => {
    script.remove();
    // Preserve the bootstrap queue and retry on the next eligible action.
  };
  document.head.appendChild(script);
  return true;
}

const send = (event: string, params?: object, eventID?: string) =>
  metaWindow().fbq?.("trackSingle", pixelId, event, params ?? {}, ...(eventID ? [{ eventID }] : []));

export function syncMetaPage() {
  if (!canTrack()) return;
  const { pathname, search } = window.location;
  if (checkout?.page === pathname && !checkoutStarted && !search && !window.location.hash &&
      /\/checkout\/?$/.test(pathname) && injectMeta()) {
    checkoutStarted = true;
    send("InitiateCheckout", contents(checkout.items, checkout.value, checkout.currency));
  }
  if (!publicTrackingPath(pathname) || hasPrivateQuery(search) || !injectMeta()) return;
  if (lastPage !== pathname) {
    lastPage = pathname;
    lastProductPage = undefined;
    send("PageView");
  }
  if (product?.page === pathname && lastProductPage !== pathname) {
    lastProductPage = pathname;
    send("ViewContent", contents([product.item], product.item.item_price, "USD"));
  }
}

function hasPrivateQuery(search: string) {
  return [...new URLSearchParams(search).keys()].some(key => /^(?:code|token|access_token|token_hash|session_id|orderNumber|email)$/i.test(key));
}

function contents(items: Item[], value: number, currency: string) {
  return { content_type: "product", content_ids: [...new Set(items.map(item => item.id))],
    contents: items, num_items: items.reduce((sum, item) => sum + item.quantity, 0), value, currency };
}

export function trackMetaProduct(id: string, priceUSD: number) {
  product = { page: window.location.pathname, item: { id, quantity: 1, item_price: priceUSD } };
  syncMetaPage();
}

export function trackMetaAddToCart(id: string, priceUSD: number, quantity: number) {
  if (!canTrack() || !publicTrackingPath(window.location.pathname) || hasPrivateQuery(window.location.search) || !injectMeta()) return;
  send("AddToCart", contents([{ id, quantity, item_price: priceUSD }], Math.round(priceUSD * 100) * quantity / 100, "USD"));
}

export function trackMetaCheckout(items: Item[], value: number, currency: string) {
  checkout = { page: window.location.pathname, items, value, currency };
  syncMetaPage();
}

function purchaseSeen(orderId: string) {
  if (sentPurchases.has(orderId)) return true;
  try { return localStorage.getItem(`tuxar-meta-purchase:${pixelId}:${orderId}`) === "1"; } catch { return false; }
}

function sendPurchase(purchase: MetaPurchase) {
  if (!canTrack() || purchaseSeen(purchase.orderId)) return;
  send("Purchase", contents(purchase.items, purchase.value, purchase.currency), purchase.orderId);
  sentPurchases.add(purchase.orderId);
  try { localStorage.setItem(`tuxar-meta-purchase:${pixelId}:${purchase.orderId}`, "1"); } catch { /* Stable event ID remains available. */ }
}

export function trackMetaPurchase(purchase: MetaPurchase | undefined, checkoutReference: string) {
  if (!canTrack() || !purchase?.orderId || purchaseSeen(purchase.orderId) ||
      !Number.isFinite(purchase.value) || purchase.value < 0 || !/^(GBP|EUR|USD)$/.test(purchase.currency) ||
      !/\/confirmation\/?$/.test(window.location.pathname)) return;
  // Keep the Stripe reference out of the URL visible to the SDK. Preserve it
  // in this history entry so refreshing still re-verifies the same payment.
  try {
    history.replaceState({ ...history.state, tuxarCheckoutReference: checkoutReference }, "", window.location.pathname);
  } catch { return; }
  if (!injectMeta()) return;
  if (loaded) sendPurchase(purchase);
  else pendingPurchases.set(purchase.orderId, purchase);
}

export function metaPixelStarted() { return started; }

export function stopMetaPixel() {
  blocked = true;
  pendingPurchases.clear();
  if (!started) return;
  const fbq = metaWindow().fbq;
  if (!loaded && fbq) fbq.queue.length = 0;
  fbq?.("consent", "revoke");
  document.getElementById(scriptId)?.remove();
  for (const raw of document.cookie.split(";")) {
    const name = raw.split("=")[0]?.trim();
    if (name !== "_fbp" && name !== "_fbc") continue;
    document.cookie = `${name}=; Max-Age=0; Path=/; SameSite=Lax`;
    document.cookie = `${name}=; Max-Age=0; Path=/; Domain=.tuxar.co.uk; SameSite=Lax`;
  }
}

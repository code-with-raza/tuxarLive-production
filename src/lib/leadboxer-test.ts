import { readCookiePreferences } from "./cookie-preferences";
import { globalPrivacyControl, marketingOptedOut } from "./happierleads";

const SCRIPT_ID = "tuxar-leadboxer-test";
const SCRIPT_URL = "https://script.leadboxer.com/?dataset=d1b693f222484cdf855283c6182ab9a1";

export function leadboxerTestPage(href: string): boolean {
  if (!import.meta.env.DEV || typeof window === "undefined") return false;
  const url = new URL(href, window.location.origin);
  return url.origin === window.location.origin && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
    url.pathname === "/en" &&
    url.search === "?leadboxer-test=1" && !url.hash;
}

export function leadboxerStarted(): boolean {
  return import.meta.env.DEV && Boolean(document.getElementById(SCRIPT_ID));
}

export function startLeadboxerTest(): boolean {
  if (!leadboxerTestPage(window.location.href) || !readCookiePreferences()?.marketing ||
      globalPrivacyControl() || marketingOptedOut() || leadboxerStarted()) return false;
  const script = document.createElement("script");
  script.id = SCRIPT_ID;
  script.src = SCRIPT_URL;
  script.defer = true;
  script.referrerPolicy = "no-referrer";
  document.head.appendChild(script);
  return true;
}

export function removeLeadboxerTest(): void {
  if (import.meta.env.DEV) document.getElementById(SCRIPT_ID)?.remove();
}

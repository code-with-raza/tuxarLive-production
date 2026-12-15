export const CONSENT_SAVED_EVENT = "tuxar:cookie-preferences-saved";
export const CONSENT_KEY = "tuxar-cookie-consent";
export type CookiePreferences = { version: 4; analytics: boolean; marketing: boolean; reviewRequired?: true };
export const essentialOnly = (): CookiePreferences => ({ version: 4, analytics: false, marketing: false });
export function parseCookiePreferences(value: string | null): CookiePreferences | null {
  if (value === "accepted") return { ...essentialOnly(), analytics: true };
  if (value === "rejected") return essentialOnly();
  try {
    const saved = JSON.parse(value || "null");
    if (typeof saved?.analytics !== "boolean" || typeof saved.marketing !== "boolean") return null;
    // Renew existing Marketing grants for the new disclosure, keeping Analytics independent.
    if (saved.version === 3) return { ...essentialOnly(), analytics: saved.analytics, ...(saved.marketing ? { reviewRequired: true } : {}) };
    return saved.version === 4 ? saved : null;
  } catch { return null; }
}
export function readCookiePreferences(): CookiePreferences | null {
  try { return parseCookiePreferences(window.localStorage.getItem(CONSENT_KEY)); } catch { return null; }
}
export function saveCookiePreferences(value: CookiePreferences): boolean {
  try {
    const saved = JSON.stringify({ version: value.version, analytics: value.analytics, marketing: value.marketing });
    window.localStorage.setItem(CONSENT_KEY, saved);
    return window.localStorage.getItem(CONSENT_KEY) === saved;
  } catch { return false; }
}

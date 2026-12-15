import { useEffect, useState } from "react";
import { Link, useRouter, useRouterState } from "@tanstack/react-router";
import { analyticsConfigured, disableAnalytics, loadAnalytics, trackPageView } from "@/lib/analytics";
import { DEFAULT_LOCALE, SUPPORTED_LOCALES, type Locale } from "@/i18n/i18n";
import { CONSENT_KEY, essentialOnly, readCookiePreferences, saveCookiePreferences, type CookiePreferences } from "@/lib/cookie-preferences";
import { globalPrivacyControl, marketingOptedOut, publicTrackingPath, stopHappierleads, trackingBoundaryUrl } from "@/lib/happierleads";
import { clearRB2B } from "@/lib/rb2b";
import { clearLeadfeeder } from "@/lib/leadfeeder";
import { metaPixelStarted, metaTrackingPath, stopMetaPixel, syncMetaPage } from "@/lib/meta-pixel";
import { leadboxerStarted, leadboxerTestPage, removeLeadboxerTest, startLeadboxerTest } from "@/lib/leadboxer-test";
const OPEN_EVENT = "tuxar:open-cookie-settings";
const stopMarketing = (saved: boolean, destination?: string) => { removeLeadboxerTest(); stopMetaPixel(); clearLeadfeeder(); clearRB2B(); stopHappierleads(saved, destination); };
export function openCookieSettings() { window.dispatchEvent(new Event(OPEN_EVENT)); }
export function CookieConsent() {
  const router = useRouter();
  const location = useRouterState({ select: state => state.location });
  const [preferences, setPreferences] = useState<CookiePreferences | null>(null);
  const [draft, setDraft] = useState(essentialOnly);
  const [open, setOpen] = useState(false);
  const [managing, setManaging] = useState(false);
  const [gpc, setGpc] = useState(false);
  const [leadboxerRequested, setLeadboxerRequested] = useState(false);
  const first = location.pathname.split("/")[1] as Locale;
  const locale = SUPPORTED_LOCALES.includes(first) ? first : DEFAULT_LOCALE;
  useEffect(() => {
    // A full document boundary prevents the public pixel observing private SPA URLs.
    const unblock = router.history.block({ enableBeforeUnload: false, blockerFn: ({ currentLocation, nextLocation }: { currentLocation: { pathname: string }; nextLocation: { pathname: string; href: string } }) => {
      if ((leadboxerStarted() && !leadboxerTestPage(nextLocation.href)) ||
          publicTrackingPath(currentLocation.pathname) !== publicTrackingPath(nextLocation.pathname) ||
          metaTrackingPath(currentLocation.pathname) !== metaTrackingPath(nextLocation.pathname)) {
        const target = trackingBoundaryUrl(nextLocation.href);
        if (metaPixelStarted() || leadboxerStarted()) stopMarketing(true, target);
        else window.location.assign(target);
        return true;
      }
      return false;
    }});
    const refresh = (resetDraft = false) => {
      const saved = readCookiePreferences(), privacy = globalPrivacyControl();
      const effective = { ...(saved || essentialOnly()), marketing: Boolean(saved?.marketing && !privacy && !marketingOptedOut()) };
      if (!effective.analytics) disableAnalytics();
      setGpc(privacy);
      setPreferences(previous => previous?.analytics === effective.analytics && previous.marketing === effective.marketing ? previous : effective);
      if (resetDraft) setDraft(effective);
      else if (privacy) setDraft(previous => ({ ...previous, marketing: false }));
      if (!effective.marketing && (metaPixelStarted() || leadboxerStarted())) stopMarketing(saveCookiePreferences(effective));
      return saved;
    };
    const saved = refresh(true);
    if (saved?.reviewRequired) setManaging(true);
    setOpen(!saved || Boolean(saved.reviewRequired));
    const handleOpen = () => { refresh(true); setManaging(true); setOpen(true); };
    const changed = (event: StorageEvent) => { if (event.key === CONSENT_KEY || event.key === null) refresh(true); };
    const focused = () => { refresh(); };
    window.addEventListener(OPEN_EVENT, handleOpen); window.addEventListener("storage", changed);
    window.addEventListener("focus", focused); window.addEventListener("pageshow", focused);
    return () => { unblock(); window.removeEventListener(OPEN_EVENT, handleOpen); window.removeEventListener("storage", changed); window.removeEventListener("focus", focused); window.removeEventListener("pageshow", focused); };
  }, [router]);
  const analyticsConsent = preferences?.analytics;
  const marketingConsent = preferences?.marketing;
  useEffect(() => {
    if (analyticsConsent) {
      loadAnalytics();
      if (analyticsConfigured()) trackPageView(`${location.pathname}${location.searchStr || ""}`, document.title);
    } else if (analyticsConsent === false) disableAnalytics();
  }, [analyticsConsent, location.pathname, location.searchStr]);
  useEffect(() => { if (marketingConsent) syncMetaPage(); }, [marketingConsent, location.pathname]);
  const save = (next: CookiePreferences) => {
    const effective = { ...next, marketing: next.marketing && !globalPrivacyControl() && !marketingOptedOut() };
    const persisted = saveCookiePreferences(effective);
    if (!effective.analytics) disableAnalytics();
    setPreferences(effective); setDraft(effective); setOpen(false);
    if (!effective.marketing && (metaPixelStarted() || leadboxerStarted())) stopMarketing(persisted);
  };
  if (!open) {
    if (!leadboxerTestPage(location.href)) return null;
    return <aside aria-label="LeadBoxer test" className="fixed inset-x-3 bottom-3 z-[100] mx-auto max-w-xl border border-border bg-background p-4 shadow-lg">
      <p className="text-sm">LeadBoxer can receive your test visit and browser information. Use a fresh browser session with no customer information.</p>
      {marketingConsent
        ? <button type="button" onClick={() => setLeadboxerRequested(startLeadboxerTest())} disabled={leadboxerRequested} className="mt-3 min-h-11 border px-4 text-sm">
            {leadboxerRequested ? "LeadBoxer script requested" : "Run LeadBoxer test"}
          </button>
        : <button type="button" onClick={openCookieSettings} className="mt-3 min-h-11 border px-4 text-sm">Open cookie settings</button>}
    </aside>;
  }
  return <section role="dialog" aria-modal="true" aria-labelledby="cookie-consent-title" className="fixed inset-x-3 bottom-3 z-[100] mx-auto max-w-3xl max-h-[85vh] overflow-y-auto border border-border bg-background p-5 shadow-2xl sm:inset-x-6 sm:p-6">
    <h2 id="cookie-consent-title" className="font-display text-xl">Your privacy choices</h2>
    <p className="mt-2 text-sm text-muted-foreground">Essential storage supports your bag, language, account and privacy choices. Optional analytics and marketing stay off until you accept them. You can change or withdraw consent in Cookie settings.</p>
    {managing && <div id="cookie-preferences">
    <label className="mt-4 flex items-start gap-3 text-sm"><input type="checkbox" checked={draft.analytics} onChange={event => setDraft({ ...draft, analytics: event.target.checked })} className="mt-1 h-4 w-4 shrink-0"/><span><strong>Analytics</strong><span className="block text-muted-foreground">Google Analytics helps us understand how the shop is used.</span></span></label>
    <label className="mt-4 flex items-start gap-3 text-sm"><input type="checkbox" checked={draft.marketing && !gpc} disabled={gpc} onChange={event => setDraft({ ...draft, marketing: event.target.checked })} className="mt-1 h-4 w-4 shrink-0"/><span><strong>Marketing</strong><span className="block text-muted-foreground">Meta Pixel measures ads and helps build audiences.</span></span></label>
    </div>}
    {gpc && <p role="status" className="mt-3 text-sm">Global Privacy Control is enabled. Marketing tracking is blocked.</p>}
    <p className="mt-3 text-sm text-muted-foreground">With Marketing permission, Meta Pixel shares storefront visits and shopping events, including product IDs and purchase totals, with Meta to measure ads and build audiences.</p>
    <Link to="/$locale/privacy-policy" params={{ locale }} className="mt-3 inline-block text-xs underline">Read our privacy policy</Link>
    <div className="mt-5 flex flex-wrap gap-3">
      <button type="button" onClick={() => save({ ...essentialOnly(), analytics: true, marketing: true })} className="min-h-11 border border-foreground px-5 text-xs uppercase tracking-widest">Accept all</button>
      <button type="button" onClick={() => save(essentialOnly())} className="min-h-11 border border-foreground px-5 text-xs uppercase tracking-widest">Reject optional</button>
      {managing
        ? <button type="button" onClick={() => save(draft)} className="min-h-11 border border-foreground px-5 text-xs uppercase tracking-widest">Save preferences</button>
        : <button type="button" onClick={() => setManaging(true)} aria-expanded={false} aria-controls="cookie-preferences" className="min-h-11 border border-foreground px-5 text-xs uppercase tracking-widest">Manage preferences</button>}
    </div>
  </section>;
}

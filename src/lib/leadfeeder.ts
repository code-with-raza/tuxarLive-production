import { globalPrivacyControl, marketingOptedOut, publicTrackingPath } from "./happierleads";

export const LEADFEEDER_URL = "https://sc.lfeeder.com/lftracker_v1_lYNOR8xRNVQ4WQJZ.js";
const SCRIPT_ID = "tuxar-leadfeeder";
type Queue = ((...args: unknown[]) => void) & { _q?: unknown[][] };
let started = false;
let failed = false;
let blocked = false;
let marketingAllowed = false;
let retryScheduled = false;

export function startLeadfeeder(marketing: boolean): void {
  marketingAllowed = marketing;
  if (!marketing || blocked || (started && !failed) || marketingOptedOut() || globalPrivacyControl() || !publicTrackingPath(window.location.pathname)) return;
  const vendorWindow = window as Window & { ldfdr?: Queue };
  // Preserve the supplied initialization queue. Never enqueue customer/account data.
  vendorWindow.ldfdr = vendorWindow.ldfdr || Object.assign(function (...args: unknown[]) {
    const queue = vendorWindow.ldfdr!;
    (queue._q = queue._q || []).push(args);
  }, {});
  started = true; failed = false;
  const script = document.createElement("script");
  script.id = SCRIPT_ID; script.src = LEADFEEDER_URL; script.async = true;
  script.onerror = () => {
    if (document.getElementById(SCRIPT_ID) !== script) return;
    failed = true; script.remove();
    if (!retryScheduled) { retryScheduled = true; setTimeout(() => startLeadfeeder(marketingAllowed), 1000); }
  };
  document.head.appendChild(script);
}

export function leadfeederStarted(): boolean { return started; }

/** The shared consent boundary reloads immediately after removing the tracker. */
export function clearLeadfeeder(): void {
  blocked = true;
  marketingAllowed = false;
  document.getElementById(SCRIPT_ID)?.remove();
}

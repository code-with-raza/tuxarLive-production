import { cloudinaryUrl } from "./cloudinary";

const widths = [360, 480, 640, 768, 960, 1200];
export function productImageSources(url: string, chart = false) {
  return {
    src: cloudinaryUrl(url, { width: 960, height: 1200, crop: "fit" }),
    srcSet: chart ? undefined : widths.map(width => `${cloudinaryUrl(url, { width, height: width * 1.25, crop: "fit" })} ${width}w`).join(", "),
    sizes: "(min-width: 1024px) 48vw, (min-width: 768px) 85vw, calc(100vw - 40px)",
  };
}

type PreparedImage = { image: HTMLImageElement; ready: Promise<void>; decoded: boolean };
const prepared = new Map<string, PreparedImage>();
function imageKey(url: string) {
  const viewport = window.innerWidth;
  const slot = viewport >= 1024 ? viewport * .48 : viewport >= 768 ? viewport * .85 : viewport - 40;
  const width = widths.find(width => width >= slot * (window.devicePixelRatio || 1)) ?? 1200;
  return `${url}|${width}`;
}

/** Same srcset as the visible image: warm the resource the browser will actually select. */
export function prepareColourImage(url: string, priority: "low" | "high" = "low"): Promise<void> {
  if (!url || typeof window === "undefined") return Promise.resolve();
  const key = imageKey(url), cached = prepared.get(key);
  if (cached) { if (priority === "high") cached.image.fetchPriority = "high"; return cached.ready; }
  const image = new Image();
  let finish!: () => void;
  const entry = { image, decoded: false, ready: new Promise<void>(resolve => { finish = resolve; }) };
  prepared.set(key, entry);
  // Retain only a small number of primary colour images across product navigation.
  if (prepared.size > 20) prepared.delete(prepared.keys().next().value!);
  image.decoding = "async"; image.fetchPriority = priority;
  const fail = () => {
    window.clearTimeout(timer);
    if (prepared.get(key) === entry) prepared.delete(key);
    finish();
  };
  const timer = window.setTimeout(fail, 15000);
  image.onload = async () => {
    window.clearTimeout(timer);
    try { if (image.decode) await image.decode(); entry.decoded = image.naturalWidth > 0; }
    catch { entry.decoded = image.complete && image.naturalWidth > 0; }
    finish();
  };
  image.onerror = fail;
  const sources = productImageSources(url);
  image.sizes = sources.sizes; image.srcset = sources.srcSet!; image.src = sources.src;
  return entry.ready;
}

export function colourImagePrepared(url: string): boolean {
  return typeof window !== "undefined" && prepared.get(imageKey(url))?.decoded === true;
}

/** Yield to the current gallery and respect constrained connections. Never preload whole galleries. */
export function prepareColourChoices(urls: string[]): () => void {
  if (typeof window === "undefined") return () => {};
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (connection?.saveData || /(^|-)2g$/.test(connection?.effectiveType ?? "")) return () => {};
  let cancelled = false, next = 0;
  const unique = [...new Set(urls.filter(Boolean))];
  const worker = async () => { while (!cancelled && next < unique.length) await prepareColourImage(unique[next++]); };
  // Give the hero, stock and selected currency priority over speculative colours.
  const timer = window.setTimeout(() => { void worker(); void worker(); }, 2000);
  return () => { cancelled = true; window.clearTimeout(timer); };
}

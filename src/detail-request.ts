import { startDetail } from "./lib/detail-rows";

// Start the shared anonymous request before layout and module evaluation.
const slug = document.querySelector<HTMLMetaElement>('meta[name="tuxar-product"]')?.content;
if (slug) startDetail(slug);

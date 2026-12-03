import { useState } from "react";
import { ImageOff } from "lucide-react";
import { getProductAsset } from "@/assets";
import { cloudinaryUrl } from "@/lib/cloudinary";
import heritageBomber from "@/assets/products/bomber/jacket_bomber.webp";

export function AdminProductThumbnail({ images = [], fallback, slug }: {
  images?: { url: string; position: number }[];
  fallback?: string;
  slug?: string;
}) {
  const [failed, setFailed] = useState<string[]>([]);
  const urls = [...images].sort((a, b) => a.position - b.position).map(image => image.url);
  const original = slug === "heritage-patch-bomber" ? heritageBomber : undefined;
  const source = [...urls, fallback, original].filter((url): url is string => Boolean(url))
    .map(url => /^\/?src\/assets\//.test(url) ? getProductAsset(url) : url)
    .filter(url => /^\/(?!\/)|^https:\/\/res\.cloudinary\.com\//i.test(url))
    .find(url => !failed.includes(url));
  const frame = "h-[50px] w-10 shrink-0 bg-section";
  return source
    ? <img src={cloudinaryUrl(source, { width: 96, height: 120, crop: "fit" })} alt="" width={40} height={50}
        loading="lazy" decoding="async" className={`${frame} object-contain`} onError={() => setFailed(previous => [...previous, source])} />
    : <span role="img" aria-label="Image unavailable" className={`${frame} grid place-items-center text-muted-foreground`}><ImageOff size={16} aria-hidden="true" /></span>;
}

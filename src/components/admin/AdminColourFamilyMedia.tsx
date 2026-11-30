import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { colourFamily } from "@/lib/product-colour-families";
import { AdminMediaManager } from "./AdminMediaManager";
import { Trash2 } from "lucide-react";
import { getProductAsset } from "@/assets";

type Image = { id: string; url: string; alt_text: string; position: number };
type Source = { id: string; slug: string; name: string; product_images: Image[] };

/** Manage the parent's colour galleries without moving SKUs or rewriting order history. */
export function AdminColourFamilyMedia({ slug, locale }: { slug: string; locale: string }) {
  const family = colourFamily(slug)!;
  const [selected, setSelected] = useState(slug);
  const [source, setSource] = useState<Source | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const current = useRef(selected); current.current = selected;
  const sequence = useRef(0);
  const load = useCallback(async (signal?: AbortSignal) => {
    const request = ++sequence.current;
    setLoading(true); setError("");
    const result = await supabase.from("products").select("id,slug,name,product_images(id,url,alt_text,position)").eq("slug", selected).abortSignal(signal ?? AbortSignal.timeout(15000)).single();
    if (signal?.aborted || request !== sequence.current || current.current !== selected) return;
    if (result.error) { setSource(null); setError("Could not load this colour's images. Retry, or check that its product record exists."); }
    else setSource(result.data);
    setLoading(false);
  }, [selected]);
  useEffect(() => { const controller = new AbortController(); void load(controller.signal); return () => controller.abort(); }, [load]);
  const linkImage = async (asset: { id: string; secure_url: string; alt_text: string }) => {
    if (!source) return;
    if (source.product_images.some(image => image.url === asset.secure_url)) { toast.info("This image is already linked to this colour"); return; }
    const { error } = await supabase.from("product_images").insert({ product_id: source.id, url: asset.secure_url, alt_text: asset.alt_text,
      position: Math.max(-1, ...source.product_images.map(image => image.position)) + 1, media_asset_id: asset.id });
    if (error) { toast.error(`Image uploaded but could not be linked: ${error.message}. Select it from the media library to retry.`); return; }
    toast.success("Colour image saved");
    if (current.current === source.slug) await load();
  };
  return <section className="bg-background border p-6 space-y-4">
    <h2 className="font-display text-2xl">Colour images</h2>
    <p className="text-sm text-muted-foreground">One public product with a separate gallery for each colour. Existing SKUs, prices and stock stay with their original colour records.</p>
    <label className="block text-xs uppercase tracking-widest">Colour
      <select className="mt-2 h-11 w-full border bg-background px-3 text-sm" value={selected} onChange={event => setSelected(event.target.value)}>
        {family.members.map(member => <option key={member.slug} value={member.slug}>{member.colour}</option>)}
      </select>
    </label>
    {loading ? <p role="status">Loading colour images…</p> : error ? <div role="alert"><p>{error}</p><button type="button" className="underline" onClick={() => void load()}>Retry</button></div> : source && <>
      <AdminMediaManager key={source.id} entityType="product" entityId={source.id} contextName={source.name} scope="website" defaultRole="gallery" compact onUploaded={linkImage} onSelect={linkImage}/>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[...source.product_images].sort((a,b) => a.position-b.position).map(image => <figure key={image.id} className="relative border aspect-square bg-section">
          <img src={getProductAsset(image.url)} alt={image.alt_text} className="w-full h-full object-contain" loading="lazy"/>
          <button type="button" aria-label="Remove colour image" className="absolute right-2 top-2 bg-background border p-2" onClick={async () => {
            const { error } = await supabase.from("product_images").delete().eq("id", image.id).eq("product_id", source.id);
            if (error) toast.error(error.message);
            else if (current.current === source.slug) await load();
          }}><Trash2 className="h-4 w-4"/></button>
        </figure>)}
      </div>
      <a className="inline-block text-sm underline" href={`/${locale}/admin/products/${source.id}`}>Edit this colour’s details, sizes, price and stock</a>
    </>}
  </section>;
}

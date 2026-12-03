import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { AdminDraftColours, draftColourPayload, newDraftColour } from "./AdminDraftColours";
import { AdminStorefrontCategory, type StorefrontPlacement } from "./AdminStorefrontCategory";

export function AdminNewProduct({ locale }: { locale: string }) {
  const [placement, setPlacement] = useState<StorefrontPlacement>();
  const [colours, setColours] = useState(() => [newDraftColour()]);
  const [uploads, setUploads] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const busy = saving || uploads.length > 0;
  const field = "mt-1 block h-11 w-full border bg-background px-3";
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!placement) { toast.error("Choose a storefront category."); return; }
    setSaving(true);
    try {
      const details = {
        ...Object.fromEntries(new FormData(event.currentTarget)),
        category: placement.category,
        storefront_audience: placement.audience,
        storefront_collection: placement.collection,
      };
      const { data, error } = await supabase.rpc("create_storefront_product", { details, colours: draftColourPayload(colours) });
      if (error || typeof data !== "string") throw new Error(error?.message ?? "The draft could not be created.");
      window.location.assign(`/${locale}/admin/products/${data}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The draft could not be created.");
      setSaving(false);
    }
  }
  return <main className="admin-actions bg-section min-h-screen py-10">
    <div className="container-luxe max-w-6xl">
      <a href={`/${locale}/admin?section=products`} className="text-sm underline">Back to products</a>
      <h1 className="my-5 font-display text-4xl">New product</h1>
      <form onSubmit={save}>
        <fieldset disabled={saving} className="min-w-0 space-y-5">
          <div className="grid gap-5 lg:grid-cols-[2fr_1fr]">
            <section className="grid gap-4 border bg-background p-5 md:grid-cols-2">
              <h2 className="font-display text-2xl md:col-span-2">Product details</h2>
              <label>Product name<input name="name" className={field} required maxLength={200} /></label>
              <label>URL slug<input name="slug" className={field} required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" /></label>
              <label>Tagline<input name="tagline" className={field} /></label>
              <label>Material<input name="material" className={field} /></label>
              <label>Weight<input name="weight" className={field} /></label>
              <label className="md:col-span-2">Description<textarea name="description" required className="mt-1 block min-h-28 w-full border p-3" /></label>
            </section>
            <section className="space-y-3 border bg-background p-5">
              <h2 className="font-display text-2xl">Publishing</h2>
              <label>Status<select name="status" className={field} defaultValue="draft">
                <option value="draft">Draft</option>
                <option value="active">Active</option>
              </select></label>
              <AdminStorefrontCategory value={placement} onChange={setPlacement} />
            </section>
          </div>
          <section className="space-y-3 border bg-background p-5">
            <h2 className="font-display text-2xl">Search engine listing</h2>
            <label className="block">SEO title<input name="seo_title" className={field} /></label>
            <label className="block">SEO description<textarea name="seo_description" maxLength={160} className="mt-1 block min-h-20 w-full border p-3" /></label>
          </section>
          <AdminDraftColours colours={colours} setColours={setColours} mediaBusy={uploads.length > 0} onMediaBusy={(key, uploading) =>
            setUploads(current => uploading ? [...new Set([...current, key])] : current.filter(item => item !== key))} />
          <button type="submit" disabled={busy} className="h-11 bg-foreground px-5 text-sm text-background">
            {saving ? "Saving…" : uploads.length ? "Uploading images…" : "Save product"}
          </button>
        </fieldset>
      </form>
    </div>
  </main>;
}

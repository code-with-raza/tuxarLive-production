import { FormEvent, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Eye, EyeOff, Loader2, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { RichTextEditor } from "@/components/admin/RichTextEditor";
import { AdminMediaManager } from "@/components/admin/AdminMediaManager";
import { PreviewProductEditor } from "@/components/admin/PreviewCatalogueEditors";
import { getProductAsset } from "@/assets";
import { categoryLabel } from "@/lib/catalogCategories";
import { colourFamily } from "@/lib/product-colour-families";
import { AdminDraftColours, draftColourPayload, newDraftColour } from "./AdminDraftColours";
import { AdminProductThumbnail } from "./AdminProductThumbnail";
import { AdminStorefrontCategory } from "./AdminStorefrontCategory";
import { colourPriceCents, type ColourPrices } from "@/lib/admin-colour-prices";

type Variant = {
  id: string;
  sku: string;
  size: string;
  color: string;
  color_hex: string;
  stock: number;
  active: boolean;
};
type Media = { id: string; url: string; alt_text: string; position: number };
const fallbackCategories = [
  "leather-jackets",
  "motorcycle-suits",
  "leather-bags",
  "accessories",
  "varsity",
  "bomber",
  "racing",
  "classic",
  "flight_jacket",
];

export function AdminProductEditor({ id, locale }: { id: string; locale: string }) {
  if (id.startsWith("preview--")) return <PreviewProductEditor slug={id.slice(9)} locale={locale} />;
  if (id.startsWith("slug--")) return <ProductSlugEditor slug={id.slice(6)} locale={locale} />;
  return <ProductFamilyEditor key={id} id={id} locale={locale} />;
}
function ProductSlugEditor({ slug, locale }: { slug: string; locale: string }) {
  const [id, setId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => { let active = true; void supabase.from("products").select("id").eq("slug", slug).maybeSingle().then(({ data, error }) => { if (!active) return; if (error) toast.error(error.message); setId(data?.id ?? null); setLoading(false); }); return () => { active = false; }; }, [slug]);
  return loading ? <p>Loading product…</p> : id ? <ProductFamilyEditor key={id} id={id} locale={locale} /> : <p>This product is not in the database yet.</p>;
}

type FamilyRow = { id: string; slug: string; name: string; storefront_title: string | null; family_parent_slug: string | null; family_colour: string | null };
type FamilyChoice = { id: string; label: string; colour: string; hex?: string; images?: { url: string; position: number }[]; status: string; prices: ColourPrices };

function ProductFamilyEditor({ id, locale }: { id: string; locale: string }) {
  const [choices, setChoices] = useState<FamilyChoice[]>([]);
  const [selected, setSelected] = useState(id);
  const [visited, setVisited] = useState([id]);
  const editors = useRef(new Map<string, () => Promise<boolean>>());
  const register = useCallback((key: string, save: () => Promise<boolean>) => {
    editors.current.set(key, save);
    return () => { editors.current.delete(key); };
  }, []);
  const selectColour = (key: string) => {
    setVisited(rows => rows.includes(key) ? rows : [...rows, key]);
    setSelected(key);
  };
  const [parent, setParent] = useState<FamilyRow | null>(null);
  const [savedTitle, setSavedTitle] = useState("");
  const [title, setTitle] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [savingTitle, setSavingTitle] = useState(false);
  const [adding, setAdding] = useState(false);
  const [draftColours, setDraftColours] = useState(() => [newDraftColour()]);
  const [uploading, setUploading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [priceEdits, setPriceEdits] = useState<Record<string, ColourPrices>>({});
  const [savingPrice, setSavingPrice] = useState<string | null>(null);
  const [galleryId, setGalleryId] = useState<string | null>(null);
  const [focusPanel, setFocusPanel] = useState<{ id: string; section: "gallery" | "inventory" } | null>(null);
  const [grouped, setGrouped] = useState(false);
  const select = "id,slug,name,storefront_title,family_parent_slug,family_colour,status,price_usd_cents,compare_price_usd_cents,product_images(url,position),product_variants(color,color_hex)";
  const load = useCallback(async (signal?: AbortSignal, refresh = false) => {
    if (!refresh) { setLoading(true); setError(""); }
    const first = await supabase.from("products").select(select).eq("id", id).abortSignal(signal ?? AbortSignal.timeout(15000)).single();
    if (signal?.aborted) return;
    if (first.error) {
      if (refresh) throw new Error(first.error.message);
      setError(first.error.message); setLoading(false); return;
    }
    const current = first.data;
    const fixed = colourFamily(current.family_parent_slug ?? current.slug);
    const parentSlug = fixed?.parentSlug ?? current.family_parent_slug ?? current.slug;
    const [known, added] = await Promise.all([
      supabase.from("products").select(select).in("slug", fixed?.members.map(member => member.slug) ?? [parentSlug]),
      supabase.from("products").select(select).eq("family_parent_slug", parentSlug).order("created_at"),
    ]);
    if (signal?.aborted) return;
    const main = known.data?.find(row => row.slug === parentSlug);
    if (known.error || added.error || !main) {
      const message = known.error?.message ?? added.error?.message ?? "Parent product not found.";
      if (refresh) throw new Error(message);
      setError(message); setLoading(false); return;
    }
    const choice = (row: typeof main, colour: string): FamilyChoice => ({
      id: row.id, label: colour || "Parent", colour,
      hex: row.product_variants.find(variant => variant.color === colour)?.color_hex,
      images: row.product_images, status: row.status,
      prices: { price: (row.price_usd_cents / 100).toFixed(2),
        compare: row.compare_price_usd_cents === null ? "" : (row.compare_price_usd_cents / 100).toFixed(2) },
    });
    const parentColours = [...new Set(main.product_variants.map(variant => variant.color))];
    const parentColour = main.family_colour ?? (parentColours.length === 1 ? parentColours[0] : "");
    const familyRows = (fixed?.members ?? [{slug: main.slug, colour: parentColour}]).flatMap(member => {
      const row = known.data?.find(candidate => candidate.slug === member.slug);
      return row ? [choice(row, member.colour)] : [];
    });
    const variants = [...familyRows, ...(added.data ?? []).map(row => choice(row, row.family_colour ?? row.name))];
    setGrouped(Boolean(fixed || main.family_colour || variants.length > 1));
    setChoices([...new Map(variants.map(variant => [variant.id, variant])).values()]
      .sort((a, b) => Number(b.id === main.id) - Number(a.id === main.id)));
    setParent(main);
    const heading = main.storefront_title ?? fixed?.name ?? main.name;
    if (!refresh) { setSavedTitle(heading); setTitle(heading); }
    setLoading(false);
  }, [id]);
  useEffect(() => { const controller = new AbortController(); void load(controller.signal); return () => controller.abort(); }, [load]);
  const saveTitle = async () => {
    if (!parent || !title.trim() || title.length > 200) { toast.error("Enter a storefront title of 1 to 200 characters."); return false; }
    if (title.trim() === savedTitle) return true;
    setSavingTitle(true);
    try {
      const result = await supabase.from("products").update({ storefront_title: title.trim() }).eq("id", parent.id).select("id").single();
      if (result.error) { toast.error(result.error.message); return false; }
      setSavedTitle(title.trim()); setTitle(title.trim());
      return true;
    } finally { setSavingTitle(false); }
  };
  const savePrices = async (changes: { choice: FamilyChoice; prices: ColourPrices }[], announce: boolean) => {
    if (savingPrice) return false;
    if (!changes.length) return true;
    setSavingPrice(changes[0].choice.id);
    try {
      // Validate the whole batch before writing, then track each confirmed write so retrying is safe.
      const planned = changes.map(({ choice, prices }) => ({
        choice, prices, values: colourPriceCents(prices), original: { price_usd_cents: Math.round(Number(choice.prices.price) * 100),
          compare_price_usd_cents: choice.prices.compare ? Math.round(Number(choice.prices.compare) * 100) : null },
      }));
      for (const { choice, prices, values, original } of planned) {
        let query = supabase.from("products").update({ ...values, updated_at: new Date().toISOString() })
          .eq("id", choice.id).eq("price_usd_cents", original.price_usd_cents);
        query = original.compare_price_usd_cents === null
          ? query.is("compare_price_usd_cents", null) : query.eq("compare_price_usd_cents", original.compare_price_usd_cents);
        const result = await query.select("id").maybeSingle();
        if (result.error || !result.data) throw new Error(result.error?.message ?? `${choice.label}: prices changed since this page loaded. Reload and review them before saving.`);
        setChoices(rows => rows.map(row => row.id === choice.id ? { ...row, prices } : row));
      }
      if (announce) toast.success("Prices saved");
      return true;
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Prices could not be saved.");
      return false;
    } finally { setSavingPrice(null); }
  };
  const prepareColourSave = () => {
    if (!parent || uploading || creating) throw new Error("Wait for the colour draft to finish uploading.");
    const colours = draftColourPayload(draftColours);
    if (choices.some(choice => choice.label.toLowerCase() === colours[0].name.toLowerCase())) {
      throw new Error("This product already has a colour with that name.");
    }
    return async () => {
      setCreating(true);
      try {
        const { data, error: createError } = await supabase.rpc("create_catalogue_colour_draft", {
          details: { family_parent_slug: parent.slug }, colours,
        });
        if (createError || typeof data !== "string") throw new Error(createError?.message ?? "The colour could not be created.");
        setAdding(false);
        setDraftColours([newDraftColour()]);
        try {
          await load(undefined, true);
          selectColour(data);
        } catch {
          toast.info("The colour draft was saved. Refresh to view it.");
        }
      } finally { setCreating(false); }
    };
  };
  const addColour = async () => {
    try {
      await prepareColourSave()();
      toast.success("Colour saved as a draft. Set it to Active when ready.");
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "The colour could not be created.");
    }
  };
  if (loading) return <p role="status" className="container-luxe py-12">Loading product…</p>;
  if (error) return <div role="alert" className="container-luxe py-12">{error} <button className="underline" onClick={() => void load()}>Retry</button></div>;
  const parentChoice = choices.find(choice => choice.id === parent?.id);
  const parentPrices = parentChoice && (priceEdits[parentChoice.id] ?? parentChoice.prices);
  return <>{choices.filter(choice => visited.includes(choice.id)).map(current => <div key={current.id} hidden={current.id !== selected}>
    <DatabaseProductEditor id={current.id} locale={locale} register={register}
    family={{
      choices, current, select: selectColour, title, setTitle, savedTitle, saveTitle, savingTitle, grouped,
      parentId: parent?.id, parentPrices, priceEdits, savingPrice,
      savePrices: (choice, prices) => savePrices([{ choice, prices }], true),
      savePendingPrices: () => savePrices(choices.flatMap(choice => {
        const prices = priceEdits[choice.id];
        return prices && (prices.price !== choice.prices.price || prices.compare !== choice.prices.compare) ? [{ choice, prices }] : [];
      }), false),
      setPrice: (key, prices) => setPriceEdits(rows => ({ ...rows, [key]: prices })),
      galleryOpen: galleryId === current.id, setGallery: setGalleryId,
      focusSection: focusPanel?.id === current.id ? focusPanel.section : undefined,
      revealSection: (id, section) => setFocusPanel({ id, section }),
      clearFocus: () => setFocusPanel(null),
      onImageChange: images => setChoices(rows => rows.map(row => row.id === current.id ? { ...row, images } : row)),
      onStatusChange: status => setChoices(rows => rows.map(row => row.id === current.id ? { ...row, status } : row)),
      parentChoice,
      saveEditors: async active => {
        const ordered = [...editors.current].sort(([a], [b]) => Number(b === active) - Number(a === active));
        for (const [, save] of ordered) if (!(await save())) return false;
        return true;
      },
      onAdd: () => setAdding(true),
      colourBusy: uploading || creating,
      prepareColourSave: adding ? prepareColourSave : undefined,
      addForm: adding && <div className="space-y-3" onKeyDown={event => {
        if (event.key === "Enter" && event.target instanceof HTMLInputElement) event.preventDefault();
      }}>
        <AdminDraftColours colours={draftColours} setColours={setDraftColours} single parentPrices={parentPrices} mediaBusy={uploading} onMediaBusy={(_key, busy) => setUploading(busy)} />
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={uploading || creating} className="border min-h-11 px-4 text-sm bg-foreground text-background"
            onClick={() => void addColour()}>Save colour draft</button>
          <button type="button" disabled={creating || uploading} className="border min-h-11 px-4 text-sm" onClick={() => setAdding(false)}>Cancel</button>
        </div>
      </div>,
    }} /></div>)}</>;
}

function DatabaseProductEditor({ id, locale, family, register }: {
  id: string; locale: string;
  register: (id: string, save: () => Promise<boolean>) => () => void;
  family?: {
    choices: FamilyChoice[]; current: FamilyChoice; select: (id: string) => void; grouped: boolean;
    title: string; setTitle: (name: string) => void; savedTitle: string; saveTitle: () => Promise<boolean>; savingTitle: boolean;
    onAdd: () => void; addForm: ReactNode; parentId?: string; parentPrices?: ColourPrices;
    colourBusy: boolean; prepareColourSave?: () => () => Promise<void>;
    priceEdits: Record<string, ColourPrices>; setPrice: (id: string, prices: ColourPrices) => void;
    savePrices: (choice: FamilyChoice, prices: ColourPrices) => Promise<boolean>; savePendingPrices: () => Promise<boolean>; savingPrice: string | null;
    galleryOpen: boolean; setGallery: (id: string | null) => void; onImageChange: (images: Media[]) => void;
    focusSection?: "gallery" | "inventory";
    revealSection: (id: string, section: "gallery" | "inventory") => void;
    clearFocus: () => void;
    onStatusChange: (status: string) => void; parentChoice?: FamilyChoice; saveEditors: (active: string) => Promise<boolean>;
  };
}) {
  const [product, setProduct] = useState<any>(null);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [images, setImages] = useState<Media[]>([]);
  const galleryImages = useRef<Media[]>([]);
  const [uploadingImages, setUploadingImages] = useState(false);
  const [styleCategories, setStyleCategories] = useState<string[]>([]);
  const [categories, setCategories] = useState<string[]>(fallbackCategories);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const savedProduct = useRef<Record<string, unknown>>({});
  const savedVariants = useRef(new Map<string, Variant>());
  const galleryPanel = useRef<HTMLElement>(null);
  const inventoryPanel = useRef<HTMLElement>(null);
  const loadVersion = useRef(0);
  const load = useCallback(async () => {
    const version = ++loadVersion.current;
    setLoading(true);
    const result = await supabase
      .from("products")
      .select("*,product_variants(*),product_images(*),product_collections(collection_slug)")
      .eq("id", id)
      .single();
    if (version !== loadVersion.current) return;
    if (result.error) toast.error(result.error.message);
    else {
      const { product_collections: memberships, ...record } = result.data;
      setProduct(record);
      savedProduct.current = record;
      setStyleCategories([...new Set<string>((memberships ?? []).map((item: { collection_slug: string }) => item.collection_slug.replace(/^women-/, "")))]
        .filter(slug => !["best-sellers", "featured-pieces", "new-in", "all", "leather-jackets"].includes(slug)));
      setVariants(result.data.product_variants ?? []);
      savedVariants.current = new Map((result.data.product_variants ?? []).map((item: Variant) => [item.id, item]));
      galleryImages.current = (result.data.product_images ?? []).sort((a: Media, b: Media) => a.position - b.position);
      setImages(galleryImages.current);
    }
    setLoading(false);
  }, [id]);
  useEffect(() => {
    void load();
    return () => { loadVersion.current += 1; };
  }, [load]);
  useEffect(() => {
    void supabase
      .from("product_categories")
      .select("slug")
      .neq("status", "archived")
      .order("position")
      .then(({ data, error }) => {
        if (!error && data?.length) setCategories(data.map((category) => category.slug));
      });
  }, []);
  const field = "h-11 w-full border bg-background px-3 text-sm";
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (saving || uploadingImages || family?.savingPrice || family?.colourBusy) return;
    setSaving(true);
    try {
      if (family?.grouped && !family.title.trim()) { toast.error("Enter a storefront title."); return; }
      const saveNewColour = family?.prepareColourSave?.();
      if (family && (!(await family.savePendingPrices()) || !(await family.saveEditors(id)))) return;
      if (!family && !(await saveRecord())) return;
      if (family?.grouped && !(await family.saveTitle())) return;
      if (saveNewColour) await saveNewColour();
      toast.success("All product changes saved");
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "The product changes could not be saved.");
    } finally { setSaving(false); }
  };
  const saveRecord = async () => {
    if (uploadingImages) { toast.error("Wait for image uploads to finish before saving."); return false; }
    if (!product) return true;
    for (const variant of variants) {
      if (!(await persistVariant(variant))) return false;
    }
    const editable = ["name", "description", "tagline", "price_usd_cents", "compare_price_usd_cents",
      "status", "category", "slug", "material", "weight", "seo_title", "seo_description", "storefront_audience", "storefront_collection"];
    const values = Object.fromEntries(editable.filter(key => product[key] !== savedProduct.current[key]).map(key => [key, product[key]]));
    if (!Object.keys(values).length) return true;
    const result = await supabase.from("products")
      .update({ ...values, updated_at: new Date().toISOString() }).eq("id", id).select("id").single();
    if (result.error) { toast.error(result.error.message); return false; }
    savedProduct.current = { ...savedProduct.current, ...values };
    if ("status" in values) family?.onStatusChange(product.status);
    return true;
  };
  const persistVariant = async (v: Variant) => {
    if (savedVariants.current.get(v.id) === v) return true;
    if (!v.size.trim() || !v.sku.trim() || !v.color.trim() || !Number.isSafeInteger(v.stock) || v.stock < 0) {
      toast.error("Enter a size, SKU, colour and a non-negative whole stock quantity.");
      return false;
    }
    const previous = savedVariants.current.get(v.id);
    const { id: _id, ...fields } = v;
    const keys = ["sku", "size", "color", "color_hex", "stock", "active"] as const;
    const patch = Object.fromEntries(keys.filter(key => !previous || previous[key] !== fields[key]).map(key => [key, fields[key]]));
    if (!Object.keys(patch).length) return true;
    let result;
    if (!previous) {
      result = await supabase.from("product_variants").insert({ ...patch, product_id: id }).select("*").single();
    } else {
      let update = supabase.from("product_variants").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", v.id).eq("product_id", id);
      if ("stock" in patch) update = update.eq("stock", previous.stock);
      result = await update.select("*").maybeSingle();
    }
    if (result.error || !result.data) {
      toast.error(result.error?.message ?? "Stock changed since this page loaded. Reload and review the current quantity before saving.");
      return false;
    }
    savedVariants.current.set(result.data.id, result.data);
    setVariants(rows => rows.map(row => row.id === v.id ? result.data as Variant : row));
    return true;
  };
  useEffect(() => register(id, saveRecord));
  useEffect(() => {
    if (loading || !family?.focusSection) return;
    const panel = family.focusSection === "gallery" ? galleryPanel.current : inventoryPanel.current;
    panel?.scrollIntoView({ block: "nearest" });
    family.clearFocus();
  }, [family, loading]);
  const saveVariant = async (v: Variant) => { if (await persistVariant(v)) toast.success("Variant saved"); };
  const toggleVariant = async (v: Variant) => {
    const active = !v.active;
    if (v.id.startsWith("new-")) { setVariants(rows => rows.map(row => row.id === v.id ? { ...row, active } : row)); return; }
    const result = await supabase
      .from("product_variants")
      .update({ active, updated_at: new Date().toISOString() })
      .eq("id", v.id);
    if (result.error) toast.error(result.error.message);
    else {
      const previous = savedVariants.current.get(v.id);
      if (previous) savedVariants.current.set(v.id, { ...previous, active });
      setVariants((rows) => rows.map((row) => (row.id === v.id ? { ...row, active } : row)));
    }
  };
  const addVariant = () => {
    setVariants(rows => [...rows, {
      id: `new-${crypto.randomUUID()}`, sku: `TX-${crypto.randomUUID().toUpperCase()}`, size: "",
      color: family?.current.colour || rows[0]?.color || "Black", color_hex: rows[0]?.color_hex ?? "#111111",
      stock: 0, active: true,
    }]);
  };
  const removeVariant = async (v: Variant) => {
    if (v.id.startsWith("new-")) { setVariants(rows => rows.filter(row => row.id !== v.id)); return; }
    const result = await supabase.from("product_variants").delete().eq("id", v.id);
    if (result.error) toast.error(result.error.message);
    else setVariants((rows) => rows.filter((x) => x.id !== v.id));
  };
  const removeImage = async (media: Media) => {
    const result = await supabase.from("product_images").delete().eq("id", media.id).eq("product_id", id);
    if (result.error) toast.error(result.error.message);
    else {
      galleryImages.current = galleryImages.current.filter(image => image.id !== media.id);
      setImages(galleryImages.current);
      family?.onImageChange(galleryImages.current);
    }
  };
  const linkImage = async (asset: { id: string; secure_url: string; alt_text: string }) => {
    if (galleryImages.current.some(image => image.url === asset.secure_url)) return;
    const result = await supabase.from("product_images").insert({
      product_id: id, url: asset.secure_url, alt_text: asset.alt_text,
      position: Math.max(-1, ...galleryImages.current.map(image => image.position)) + 1, media_asset_id: asset.id,
    }).select("id,url,alt_text,position").single();
    if (result.error) throw new Error(result.error.message);
    galleryImages.current = [...galleryImages.current, result.data];
    setImages(galleryImages.current);
    family?.onImageChange(galleryImages.current);
  };
  if (loading)
    return (
      <div className="min-h-[60vh] grid place-items-center">
        <Loader2 className="animate-spin" />
      </div>
    );
  if (!product) return <div className="container-luxe py-20">Product not found.</div>;
  const gallery = (
<section ref={galleryPanel} className="bg-background border p-6 scroll-mt-28">
              <div className="mb-4">
                <h2 className="font-display text-2xl">{family ? `${family.current.label} images` : "Media"}</h2>
              </div>
              <AdminMediaManager
                entityType="product"
                entityId={id}
                contextName={product.name}
                scope="website"
                defaultRole="gallery"
                compact multiple
                onBusyChange={setUploadingImages}
                onUploaded={linkImage}
                onSelect={asset => void linkImage(asset).catch(error => toast.error(error.message))}
              />
              {images.length ? (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  {images.map((image) => (
                    <div key={image.id} className="relative border aspect-square bg-section">
                      <img
                        src={getProductAsset(image.url)}
                        alt={image.alt_text}
                        className="w-full h-full object-contain"
                      />
                      <button
                        type="button"
                        disabled={uploadingImages}
                        onClick={() => void removeImage(image)}
                        className="absolute right-2 top-2 bg-background border p-2"
                        aria-label="Remove image"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No images uploaded.</p>
              )}
            </section>
  );
  return (
    <main className="admin-actions bg-section min-h-screen py-10">
      <div className="container-luxe max-w-6xl">
        <a
          href={(() => {
            const previous = new URLSearchParams(window.location.search).get("returnTo");
            return previous?.startsWith(`/${locale}/admin?section=products`) ? previous : `/${locale}/admin?section=products`;
          })()}
          className="inline-flex gap-2 text-xs uppercase tracking-widest mb-6"
        >
          <ArrowLeft className="h-4 w-4" />
          Products
        </a>
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="eyebrow">Product editor</p>
            <h1 className="font-display text-4xl">{family?.grouped ? family.savedTitle : product.name}</h1>
          </div>
          <button
            form={`product-form-${id}`}
            disabled={saving || uploadingImages || Boolean(family?.savingPrice || family?.savingTitle || family?.colourBusy)}
            className="h-11 bg-foreground text-background px-6 inline-flex items-center gap-2 text-xs uppercase tracking-widest"
          >
            <Save className="h-4 w-4" />
            {saving ? "Saving…" : "Save all changes"}
          </button>
        </div>
        <form id={`product-form-${id}`} onSubmit={save}>
          <fieldset disabled={saving} className="min-w-0 space-y-6">
          <div className="grid lg:grid-cols-[1fr_340px] gap-6">
          <div className="space-y-6">
            <section className="bg-background border p-6 space-y-4">
              <h2 className="font-display text-2xl">Product details</h2>
              {!family?.grouped && <label className="block text-xs uppercase tracking-widest">
                Title
                <input
                  className={`${field} mt-2`}
                  value={product.name}
                  onChange={(e) => setProduct({ ...product, name: e.target.value })}
                />
              </label>}
              <RichTextEditor
                label="Product description"
                value={product.description}
                onChange={(description) => setProduct({ ...product, description })}
                minHeight="220px"
              />
              <label className="block text-xs uppercase tracking-widest">
                Tagline
                <input
                  className={`${field} mt-2`}
                  value={product.tagline}
                  onChange={(e) => setProduct({ ...product, tagline: e.target.value })}
                />
              </label>
              {product.product_code && <p className="text-xs text-muted-foreground">Product code <code>{product.product_code}</code></p>}
              {!family && <div className="grid md:grid-cols-2 gap-4">
                <label className="text-xs uppercase tracking-widest">
                  Selling price (USD)
                  <input
                    type="number"
                    min="0"
                    step=".01"
                    className={`${field} mt-2`}
                    value={product.price_usd_cents / 100}
                    onChange={(e) =>
                      setProduct({
                        ...product,
                        price_usd_cents: Math.round(Number(e.target.value) * 100),
                      })
                    }
                  />
                </label>
                <label className="text-xs uppercase tracking-widest">
                  Compare-at price (USD){" "}
                  <span className="normal-case tracking-normal text-muted-foreground">
                    (optional)
                  </span>
                  <input
                    type="number"
                    min="0"
                    step=".01"
                    className={`${field} mt-2`}
                    value={product.compare_price_usd_cents == null ? "" : product.compare_price_usd_cents / 100}
                    onChange={(e) =>
                      setProduct({
                        ...product,
                        compare_price_usd_cents: e.target.value
                          ? Math.round(Number(e.target.value) * 100)
                          : null,
                      })
                    }
                  />
                </label>
              </div>}
            </section>
            {!family && gallery}

          </div>
          <aside className="space-y-6">
            <section className="bg-background border p-6 space-y-4">
              <h2 className="font-display text-2xl">Publishing</h2>
              {family?.parentChoice && family.parentId !== id && <p className="text-sm text-muted-foreground">
                Colour status is separate. The parent appears in the storefront when active. Parent status: {family.parentChoice.status}.
              </p>}
              {(!family || family.parentId === id) && <AdminStorefrontCategory
                value={product.storefront_audience ? { audience: product.storefront_audience, category: product.category, collection: product.storefront_collection } : undefined}
                onChange={value => setProduct({ ...product, category: value.category, storefront_audience: value.audience, storefront_collection: value.collection })} />}
              {family?.parentChoice && family.parentId !== id && <button type="button" className="border px-3 py-2 text-sm"
                onClick={() => family.select(family.parentChoice!.id)}>Edit parent product</button>}
              {product.family_colour && !product.family_parent_slug && product.status === "draft" &&
                <p className="text-sm text-muted-foreground">Publishing this parent also publishes its draft colours.</p>}
              <select
                className={field}
                value={product.status}
                onChange={(e) => setProduct({ ...product, status: e.target.value })}
              >
                <option value="active">Active</option>
                <option value="draft">Draft</option>
                <option value="archived">Archived</option>
              </select>
              <label className="block text-xs uppercase tracking-widest">
                Catalogue group
                <select
                  className={`${field} mt-2`}
                  value={product.category}
                  onChange={(e) => setProduct({ ...product, category: e.target.value, storefront_collection: null })}
                >
                  {[...new Set([...categories, product.category])].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              {styleCategories.length > 0 && <div className="text-sm">
                <span className="block text-xs uppercase tracking-widest mb-2">Style categories</span>
                {styleCategories.map(slug => categoryLabel(slug)).join(", ")}
              </div>}
            </section>
            <section className="bg-background border p-6 space-y-4">
              <h2 className="font-display text-2xl">Organization</h2>
              <label className="block text-xs uppercase tracking-widest">
                URL handle
                <input
                  className={`${field} mt-2`}
                  value={product.slug}
                  readOnly={Boolean(family?.grouped)}
                  onChange={(e) => setProduct({ ...product, slug: e.target.value })}
                />
              </label>
              <label className="block text-xs uppercase tracking-widest">
                Material
                <input
                  className={`${field} mt-2`}
                  value={product.material}
                  onChange={(e) => setProduct({ ...product, material: e.target.value })}
                />
              </label>
              <label className="block text-xs uppercase tracking-widest">
                Weight
                <input
                  className={`${field} mt-2`}
                  value={product.weight}
                  onChange={(e) => setProduct({ ...product, weight: e.target.value })}
                />
              </label>
            </section>
            <section className="bg-background border p-6 space-y-4">
              <h2 className="font-display text-2xl">Search engine listing</h2>
              <input
                className={field}
                placeholder="SEO title"
                value={product.seo_title}
                onChange={(e) => setProduct({ ...product, seo_title: e.target.value })}
              />
              <textarea
                className="w-full min-h-28 border p-3"
                maxLength={160}
                placeholder="SEO description"
                value={product.seo_description}
                onChange={(e) => setProduct({ ...product, seo_description: e.target.value })}
              />
            </section>
          </aside>
          </div>
        {family?.galleryOpen && gallery}
        {family && <section data-colour-schemes className="bg-background border p-6 space-y-4">
          {family.grouped && <div className="flex flex-wrap gap-3 items-end">
            <label className="grow min-w-48 text-xs uppercase tracking-widest">Storefront title (English)
              <input className={`${field} mt-2`} value={family.title} maxLength={200} onChange={event => family.setTitle(event.target.value)} />
            </label>
            <button type="button" disabled={saving || family.savingTitle || !family.title.trim() || family.title.trim() === family.savedTitle} className="h-11 border px-4 text-sm" onClick={() => void family.saveTitle().then(saved => { if (saved) toast.success("Storefront title saved"); })}>Save title</button>
          </div>}
          <div className="flex flex-wrap justify-between items-center gap-2">
            <h2 className="font-display text-2xl">Colour schemes</h2>
            {!family.addForm && <button type="button" disabled={saving || uploadingImages} className="border min-h-11 px-4 text-sm" onClick={family.onAdd}>+ Add colour</button>}
          </div>
          <div role="group" aria-label="Colour schemes">
            {family.choices.map(choice => {
              const prices = family.priceEdits[choice.id] ?? choice.prices;
              const isParent = choice.id === family.parentId;
              const open = (showImages: boolean) => {
                family.setGallery(showImages ? choice.id : null);
                family.select(choice.id);
              };
              return <div key={choice.id} className="grid grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,21rem)] gap-3 items-end py-3 border-t">
                <div className="col-span-2 lg:col-span-1 flex items-center gap-3 self-center">
                  <AdminProductThumbnail images={choice.images} />
                  <span>{choice.label}{isParent && choice.label !== "Parent" && <small className="block text-muted-foreground">Parent</small>}</span>
                </div>
                <label className="text-xs">Selling price (USD)
                  <input type="number" min="0" step="0.01" className={`${field} mt-1`} value={prices.price} disabled={saving || Boolean(family.savingPrice)}
                    onChange={e => family.setPrice(choice.id, { ...prices, price: e.target.value })} />
                </label>
                <label className="text-xs">Compare-at (USD)
                  <input type="number" min="0" step="0.01" className={`${field} mt-1`} value={prices.compare} disabled={saving || Boolean(family.savingPrice)}
                    onChange={e => family.setPrice(choice.id, { ...prices, compare: e.target.value })} />
                </label>
                <div className="col-span-2 lg:col-span-1 grid grid-cols-[1.5fr_1fr_.7fr_1.15fr] gap-2 text-xs">
                  <button type="button" className={`min-h-11 border px-2 ${isParent ? "invisible" : ""}`} disabled={!family.parentPrices?.price || saving || Boolean(family.savingPrice)}
                    onClick={() => { if (family.parentPrices) family.setPrice(choice.id, { ...family.parentPrices }); }}>Use parent prices</button>
                  <button type="button" className="min-h-11 border px-2" disabled={saving || Boolean(family.savingPrice) || (prices.price === choice.prices.price && prices.compare === choice.prices.compare)}
                    onClick={() => void family.savePrices(choice, prices)}>Save prices</button>
                  <button type="button" className="min-h-11 border px-2" disabled={saving || uploadingImages || Boolean(family.addForm)} aria-expanded={choice.id === id && family.galleryOpen}
                    onClick={() => {
                      const show = !(choice.id === id && family.galleryOpen);
                      open(show);
                      if (show) family.revealSection(choice.id, "gallery");
                    }}>Images</button>
                  <button type="button" className="min-h-11 border px-2" disabled={saving || uploadingImages || Boolean(family.addForm)} aria-pressed={choice.id === id}
                    onClick={() => { open(false); family.revealSection(choice.id, "inventory"); }}>Sizes &amp; stock</button>
                </div>
              </div>;
            })}
          </div>
          {family.addForm}
        </section>}
            <section ref={inventoryPanel} className="bg-background border p-6 scroll-mt-28">
              <div className="flex justify-between mb-4">
                <div>
                  <h2 className="font-display text-2xl">Variants and inventory</h2>
                  <p className="text-sm text-muted-foreground">
                    Manage every size, colour, SKU and stock quantity.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addVariant}
                  className="border px-3 inline-flex items-center gap-2 text-xs"
                >
                  <Plus className="h-4 w-4" />
                  Add
                </button>
              </div>
              <div className="hidden md:grid grid-cols-[1.5fr_.6fr_1fr_.6fr_auto_auto_auto] gap-2 mb-2 text-[10px] uppercase tracking-widest text-muted-foreground">
                <span>SKU</span>
                <span>Size</span>
                <span>Colour</span>
                <span>Stock</span>
                <span>Visible</span>
                <span>Save</span>
                <span>Remove</span>
              </div>
              <div className="space-y-3">
                {variants.map((v, index) => (
                  <div
                    key={v.id}
                    className={`grid grid-cols-2 md:grid-cols-[1.5fr_.6fr_1fr_.6fr_auto_auto_auto] gap-2 items-center ${v.active ? "" : "opacity-50"}`}
                  >
                    <label>
                      <span className="md:hidden text-[10px] uppercase">SKU</span>
                      <input
                        aria-label="SKU"
                        className={field}
                        value={v.sku}
                        onChange={(e) =>
                          setVariants((rows) =>
                            rows.map((x, i) => (i === index ? { ...x, sku: e.target.value } : x)),
                          )
                        }
                      />
                    </label>
                    <label>
                      <span className="md:hidden text-[10px] uppercase">Size</span>
                      <input
                        aria-label="Size"
                        className={field}
                        value={v.size}
                        onChange={(e) =>
                          setVariants((rows) =>
                            rows.map((x, i) => (i === index ? { ...x, size: e.target.value } : x)),
                          )
                        }
                      />
                    </label>
                    <label>
                      <span className="md:hidden text-[10px] uppercase">Colour</span>
                      <input
                        aria-label="Colour"
                        readOnly={Boolean(family?.grouped && family.current.colour)}
                        className={field}
                        value={v.color}
                        onChange={(e) =>
                          setVariants((rows) =>
                            rows.map((x, i) => (i === index ? { ...x, color: e.target.value } : x)),
                          )
                        }
                      />
                    </label>
                    <label>
                      <span className="md:hidden text-[10px] uppercase">Stock</span>
                      <input
                        aria-label="Stock"
                        type="number"
                        min="0"
                        className={field}
                        value={v.stock}
                        onChange={(e) =>
                          setVariants((rows) =>
                            rows.map((x, i) =>
                              i === index ? { ...x, stock: Number(e.target.value) } : x,
                            ),
                          )
                        }
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => void toggleVariant(v)}
                      aria-label={v.active ? "Hide variant" : "Show variant"}
                      title={v.active ? "Visible — click to hide" : "Hidden — click to show"}
                      className="border h-11 px-3 grid place-items-center"
                    >
                      {v.active ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => void saveVariant(v)}
                      className="border h-11 px-3 text-xs"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => void removeVariant(v)}
                      className="border h-11 px-3"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </fieldset>
        </form>
      </div>
    </main>
  );
}

import { useEffect, useRef, useState } from "react";
import { COLLECTIONS } from "@/data/product-types";
import { collectionAudience, getAudienceCollection, type ProductAudience } from "@/lib/product-audience";
import { storefrontManagedCategories } from "@/lib/catalogCategories";
import { menLinks, womenLinks } from "@/components/site/Header";
import { supabase } from "@/lib/supabase";
import { resolveSlug } from "@/i18n/i18n";

export type StorefrontPlacement = {
  audience: ProductAudience;
  category: string;
  collection: string | null;
};

function catalogueGroup(collection: string) {
  const group = collection.replace(/^women-/, "");
  return group === "motorcycle-jackets" || group === "motorcycle-suits" ? group : "leather-jackets";
}

export function AdminStorefrontCategory({ value, onChange }: {
  value?: StorefrontPlacement;
  onChange: (value: StorefrontPlacement) => void;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const [audience, setAudience] = useState<ProductAudience>(value?.audience ?? "men");
  const [managed, setManaged] = useState<{ name: string; slug: string; audience: string }[]>([]);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    void supabase.from("product_categories").select("name,slug,audience").eq("status", "active").order("position")
      .then(result => {
        if (!active) return;
        setManaged(result.data ?? []);
        setError(Boolean(result.error));
        setLoading(false);
      });
    return () => { active = false; };
  }, []);
  const options = (side: ProductAudience) => {
    const menu = Object.values(side === "men" ? menLinks("en") : womenLinks("en")).flat();
    const visible = menu.map(item => ({
      label: item.label,
      collection: item.params?.slug ? resolveSlug(item.params.slug, "collection", "en") : null,
      category: item.params ? catalogueGroup(item.params.slug)
        : item.to.split("/").at(-1)!.replace(/^women-/, ""),
    }));
    const catalogue = COLLECTIONS.filter(item => collectionAudience(item.slug) === side && !item.comingSoon)
      .map(item => ({ label: item.title, collection: item.slug, category: catalogueGroup(item.slug) }));
    const additional = storefrontManagedCategories(managed, side).map(item => ({
      label: item.name,
      collection: side === "women" ? getAudienceCollection(item.slug, item.name, side, COLLECTIONS)?.slug ?? null : null,
      category: item.slug,
    }));
    return [...new Map([...additional, ...catalogue, ...visible].map(option => [option.collection ?? option.category, option])).values()];
  };
  const selected = value && options(value.audience).find(option =>
    value.collection ? option.collection === value.collection : !option.collection && option.category === value.category);
  return <div className="space-y-2">
    <span className="block text-xs uppercase tracking-widest">Storefront category</span>
    <button type="button" className="h-11 w-full border px-3 text-left text-sm" onClick={() => {
      setAudience(value?.audience ?? "men");
      modal.current?.showModal();
    }}>{value ? `${value.audience === "men" ? "Men" : "Women"} › ${selected?.label ?? value.collection ?? value.category}` : "Choose storefront category"}</button>
    <dialog ref={modal} aria-label="Choose storefront category" className="w-[calc(100%-2rem)] max-w-2xl border bg-background p-5 text-foreground backdrop:bg-black/40">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-2xl">Choose storefront category</h2>
        <button type="button" className="border px-3 py-2" onClick={() => modal.current?.close()}>Close</button>
      </div>
      <div className="my-4 flex gap-2" aria-label="Storefront audience">
        {(["men", "women"] as const).map(side => <button key={side} type="button" aria-pressed={side === audience}
          className="border px-4 py-2 aria-pressed:bg-foreground aria-pressed:text-background" onClick={() => setAudience(side)}>
          {side === "men" ? "Men" : "Women"}</button>)}
      </div>
      {loading && <p role="status">Loading live categories…</p>}
      {error && <p role="alert">Managed categories could not be loaded. Storefront menu categories are available.</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        {options(audience).map(option => <button key={option.collection ?? option.category} type="button"
          className="border px-3 py-2 text-left text-sm" onClick={() => {
            onChange({ audience, category: option.category, collection: option.collection });
            modal.current?.close();
          }}>{option.label}</button>)}
      </div>
    </dialog>
  </div>;
}

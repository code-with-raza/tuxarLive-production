import { useState, type Dispatch, type SetStateAction } from "react";
import { AdminMediaManager } from "./AdminMediaManager";
import { colourPriceCents, type ColourPrices } from "@/lib/admin-colour-prices";

export type DraftColour = {
  key: string;
  name: string;
  hex: string;
  price: string;
  compare: string;
  images: { id: string; url: string }[];
  sizes: { key: string; size: string; sku: string; stock: string }[];
};

const blankSize = () => ({ key: crypto.randomUUID(), size: "", sku: "", stock: "0" });
export const newDraftColour = (): DraftColour => ({
  key: crypto.randomUUID(), name: "", hex: "#111111", price: "", compare: "", images: [], sizes: [blankSize()],
});

export function draftColourPayload(colours: DraftColour[]) {
  return colours.map(colour => {
    if (!colour.name.trim()) throw new Error("Enter a name for each colour scheme.");
    const { price_usd_cents: price, compare_price_usd_cents: compare } = colourPriceCents(colour);
    return {
      name: colour.name.trim(), hex: colour.hex, price, compare, media_key: colour.key, images: colour.images.map(image => image.id),
      sizes: colour.sizes.map(row => {
        const stock = Number(row.stock);
        if (!row.size.trim() || !row.stock.trim() || !Number.isSafeInteger(stock) || stock < 0) {
          throw new Error(`Enter a size and a non-negative whole stock quantity for ${colour.name}.`);
        }
        return { size: row.size.trim(), sku: row.sku.trim(), stock };
      }),
    };
  });
}

export function AdminDraftColours({ colours, setColours, onMediaBusy, parentPrices, mediaBusy = false, single = false }: {
  colours: DraftColour[]; setColours: Dispatch<SetStateAction<DraftColour[]>>;
  onMediaBusy: (key: string, busy: boolean) => void;
  single?: boolean;
  parentPrices?: ColourPrices;
  mediaBusy?: boolean;
}) {
  const [active, setActive] = useState(0);
  const field = "h-11 w-full border bg-background px-3 text-sm";
  const colour = colours[active] ?? colours[0];
  const change = (patch: Partial<DraftColour>) =>
    setColours(current => current.map(item => item.key === colour.key ? { ...item, ...patch } : item));
  const addImage = (asset: { id: string; secure_url: string }) => setColours(current => current.map(item =>
    item.key === colour.key && !item.images.some(image => image.id === asset.id)
      ? { ...item, images: [...item.images, { id: asset.id, url: asset.secure_url }] } : item));
  const sourcePrices = parentPrices ?? colours[0];
  return <section className="md:col-span-2 border p-4 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-display text-2xl">{single ? "New colour scheme" : "Colour schemes"}</h2>
      {!single && <button type="button" disabled={mediaBusy || colours.length >= 20} className="border min-h-11 px-4 text-sm" onClick={() => {
        setActive(colours.length); setColours([...colours, newDraftColour()]);
      }}>+ Add colour</button>}
    </div>
    {!single && <div role="group" aria-label="Draft colours" className="flex flex-wrap gap-2">
      {colours.map((item, index) => <button type="button" key={item.key} aria-pressed={item.key === colour.key}
        disabled={mediaBusy}
        className={`border min-h-11 px-4 text-sm ${item.key === colour.key ? "bg-foreground text-background" : ""}`}
        onClick={() => setActive(index)}>
        {item.images[0] && <img src={item.images[0].url} alt="" className="inline-block w-9 h-10 object-contain mr-2" />}
        {item.name || `Colour ${index + 1}`}{index === 0 ? " · Parent" : ""}
        {item.price && <small className="block">USD {item.price}{item.compare && ` · Compare at ${item.compare}`}</small>}
      </button>)}
    </div>}
    <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
      <label>Colour name<input className={field} value={colour.name} maxLength={50} onChange={e => change({ name: e.target.value })} /></label>
      <label>Swatch<input type="color" className={field} value={colour.hex} onChange={e => change({ hex: e.target.value })} /></label>
      <label>{!single && colour === colours[0] ? "Parent selling price (USD)" : "Selling price (USD)"}<input type="number" min="0" step="0.01" className={field} value={colour.price} onChange={e => change({ price: e.target.value })} /></label>
      <label>{!single && colour === colours[0] ? "Parent compare-at (USD)" : "Compare at (USD)"}<input type="number" min="0" step="0.01" className={field} value={colour.compare} onChange={e => change({ compare: e.target.value })} /></label>
    </div>
    {(single || colour !== colours[0]) && <button type="button" disabled={!sourcePrices.price}
      className="border min-h-11 px-3 text-sm" onClick={() => change({ price: sourcePrices.price, compare: sourcePrices.compare })}>Use parent prices</button>}
    <div>
      <h3 className="font-display text-xl mb-2">Colour images</h3>
      <AdminMediaManager key={colour.key} entityType="product" entityKey={colour.key}
        contextName={colour.name || "Draft colour"} compact multiple
        onUploaded={addImage} onSelect={addImage}
        onBusyChange={busy => onMediaBusy(colour.key, busy)}
        onArchive={id => setColours(current => current.map(item => item.key === colour.key
          ? { ...item, images: item.images.filter(image => image.id !== id) } : item))} />
      {colour.images.length > 0 && <div className="flex flex-wrap gap-2 mt-2">
        {colour.images.map((image, index) => <div key={image.id} className="grid gap-1">
          <img src={image.url} alt={`${colour.name || "Colour"} image ${index + 1}`} className="w-16 h-20 object-contain border" />
          <button type="button" disabled={mediaBusy} className="border px-1 py-2 text-xs" onClick={() => change({ images: colour.images.filter(item => item.id !== image.id) })}>Remove</button>
        </div>)}
      </div>}
    </div>
    <div className="space-y-2">
      {colour.sizes.map(row => <div key={row.key} className="grid grid-cols-2 sm:grid-cols-[1fr_2fr_1fr_auto] gap-2 items-end text-sm">
        {([{ key: "size", label: "Size" }, { key: "sku", label: "SKU (optional)" }, { key: "stock", label: "Stock" }] as const).map(({ key, label }) =>
          <label key={key}>{label}<input className={field} type={key === "stock" ? "number" : "text"} min={key === "stock" ? 0 : undefined}
            value={row[key]} onChange={e => change({ sizes: colour.sizes.map(item => item.key === row.key ? { ...item, [key]: e.target.value } : item) })} /></label>)}
        <button type="button" disabled={colour.sizes.length === 1} className="border min-h-11 px-3" onClick={() => change({ sizes: colour.sizes.filter(item => item.key !== row.key) })}>Remove size</button>
      </div>)}
    </div>
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={colour.sizes.length >= 30} className="border min-h-11 px-3 text-sm" onClick={() => change({ sizes: [...colour.sizes, blankSize()] })}>+ Add size</button>
      {!single && <button type="button" disabled={mediaBusy || colours.length === 1} className="border min-h-11 px-3 text-sm"
        onClick={() => { setColours(colours.filter(item => item.key !== colour.key)); setActive(0); }}>Remove colour</button>}
    </div>
  </section>;
}

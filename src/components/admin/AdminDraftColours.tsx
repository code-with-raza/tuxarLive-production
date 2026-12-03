import { useState, type Dispatch, type SetStateAction } from "react";
import { AdminMediaManager } from "./AdminMediaManager";

export type DraftColour = {
  key: string;
  name: string;
  hex: string;
  price: string;
  compare: string;
  images: string[];
  sizes: { key: string; size: string; sku: string; stock: string }[];
};

const blankSize = () => ({ key: crypto.randomUUID(), size: "", sku: "", stock: "0" });
export const newDraftColour = (): DraftColour => ({
  key: crypto.randomUUID(), name: "", hex: "#111111", price: "", compare: "", images: [], sizes: [blankSize()],
});

export function draftColourPayload(colours: DraftColour[]) {
  return colours.map(colour => {
    const price = Math.round(Number(colour.price) * 100);
    const compare = colour.compare === "" ? null : Math.round(Number(colour.compare) * 100);
    if (!colour.name.trim() || !colour.price.trim() || !Number.isSafeInteger(price) || price < 0 ||
      (compare !== null && (!Number.isSafeInteger(compare) || compare < price))) {
      throw new Error("Each colour needs a name and USD price. Compare-at price must be at least the selling price.");
    }
    return {
      name: colour.name.trim(), hex: colour.hex, price, compare, media_key: colour.key, images: colour.images,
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

export function AdminDraftColours({ colours, setColours, onMediaBusy, single = false }: {
  colours: DraftColour[]; setColours: Dispatch<SetStateAction<DraftColour[]>>;
  onMediaBusy: (key: string, busy: boolean) => void;
  single?: boolean;
}) {
  const [active, setActive] = useState(0);
  const field = "h-11 w-full border bg-background px-3 text-sm";
  const colour = colours[active] ?? colours[0];
  const change = (patch: Partial<DraftColour>) =>
    setColours(current => current.map(item => item.key === colour.key ? { ...item, ...patch } : item));
  const addImage = (asset: { id: string }) => setColours(current => current.map(item => item.key === colour.key
    ? { ...item, images: [...new Set([...item.images, asset.id])] } : item));
  return <section className="md:col-span-2 border p-4 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-display text-2xl">{single ? "New colour" : "Colours and inventory"}</h2>
      {!single && <button type="button" disabled={colours.length >= 20} className="border min-h-11 px-4 text-sm" onClick={() => {
        setActive(colours.length); setColours([...colours, newDraftColour()]);
      }}>+ Add colour</button>}
    </div>
    {!single && <div role="group" aria-label="Draft colours" className="flex flex-wrap gap-2">
      {colours.map((item, index) => <button type="button" key={item.key} aria-pressed={item.key === colour.key}
        className={`border min-h-11 px-4 text-sm ${item.key === colour.key ? "bg-foreground text-background" : ""}`}
        onClick={() => setActive(index)}>{item.name || `Colour ${index + 1}`}</button>)}
    </div>}
    <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
      <label>Colour name<input className={field} value={colour.name} maxLength={50} onChange={e => change({ name: e.target.value })} /></label>
      <label>Swatch<input type="color" className={field} value={colour.hex} onChange={e => change({ hex: e.target.value })} /></label>
      <label>Price (USD)<input type="number" min="0" step="0.01" className={field} value={colour.price} onChange={e => change({ price: e.target.value })} /></label>
      <label>Compare at (USD)<input type="number" min="0" step="0.01" className={field} value={colour.compare} onChange={e => change({ compare: e.target.value })} /></label>
    </div>
    <div>
      <h3 className="font-display text-xl mb-2">Colour images</h3>
      <AdminMediaManager key={colour.key} entityType="product" entityKey={colour.key}
        contextName={colour.name || "Draft colour"} compact
        onUploaded={addImage} onSelect={addImage}
        onBusyChange={busy => onMediaBusy(colour.key, busy)}
        onArchive={id => setColours(current => current.map(item => item.key === colour.key
          ? { ...item, images: item.images.filter(image => image !== id) } : item))} />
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
      {!single && <button type="button" disabled={colours.length === 1} className="border min-h-11 px-3 text-sm"
        onClick={() => { setColours(colours.filter(item => item.key !== colour.key)); setActive(0); }}>Remove colour</button>}
    </div>
  </section>;
}

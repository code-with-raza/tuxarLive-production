import assert from "node:assert/strict";
import fs from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { colourPriceCents } from "../../src/lib/admin-colour-prices.ts";

test("colour scheme price edits preserve exact cents and permit clearing compare-at", () => {
  assert.deepEqual(colourPriceCents({ price: "166.36", compare: "209.60" }), {
    price_usd_cents: 16636, compare_price_usd_cents: 20960,
  });
  assert.deepEqual(colourPriceCents({ price: "0", compare: "" }), {
    price_usd_cents: 0, compare_price_usd_cents: null,
  });
  assert.throws(() => colourPriceCents({ price: "4.001", compare: "" }), /two decimal/);
  assert.throws(() => colourPriceCents({ price: "4", compare: "3" }), /at least/);
});

test("creating, publishing, and adding colours preserves individual prices, media and stock", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create table products (
        id uuid primary key default gen_random_uuid(), slug text unique not null, name text not null,
        category text not null, description text, tagline text, material text, seo_title text, seo_description text, weight text,
        status text not null default 'draft', price_pence integer not null, compare_price_pence integer, updated_at timestamptz default now()
      );
      create table product_variants (
        product_id uuid references products(id), sku text unique not null, size text, color text, color_hex text,
        stock integer check(stock >= 0), unique(product_id, size, color)
      );
      create table media_assets (
        id uuid primary key, secure_url text, alt_text text, entity_type text, entity_key text,
        status text, media_scope text, media_role text
      );
      alter table media_assets add column entity_id uuid;
      create table product_images (product_id uuid references products(id), media_asset_id uuid, url text, alt_text text, position integer);
      grant select, insert, update on products, product_variants, product_images to authenticated;
      grant select, update on media_assets to authenticated;
      alter table products enable row level security;
      create policy test_admin on products to authenticated
        using (current_setting('test.admin', true) = 'yes') with check (current_setting('test.admin', true) = 'yes');
      insert into products (slug,name,category,price_pence,status) values ('old','Original','leather-jackets',15000,'active');
      insert into media_assets (id,secure_url,alt_text,entity_type,entity_key,status,media_scope,media_role)
      values ('00000000-0000-4000-8000-000000000010','https://res.cloudinary.com/demo/image/upload/navy.webp','Navy','product','navy-key','active','website','gallery'),
             ('00000000-0000-4000-8000-000000000011','https://res.cloudinary.com/demo/image/upload/navy-back.webp','Navy back','product','navy-key','active','website','gallery');
    `);
    for (const migration of ["202612010002_usd_catalogue", "202612030001_admin_product_colours", "202612040001_storefront_product_placement"]) {
      await db.exec(await fs.readFile(`supabase/migrations/${migration}.sql`, "utf8"));
    }
    const colour = (name, price, stock) => ({
      name, hex: "#111111", price, compare: null, images: [],
      sizes: [{ size: "M", sku: "SKU-" + name, stock }],
    });
    const input = { slug: "test-jacket", name: "Test Jacket", category: "motorcycle-jackets",
      storefront_audience: "women", storefront_collection: "women-motorcycle-jackets", weight: "1.5 kg" };
    const black = colour("Black", 12000, 4);
    const navy = { ...colour("Navy", 14000, 7), media_key: "navy-key", images: [
      "00000000-0000-4000-8000-000000000010", "00000000-0000-4000-8000-000000000011",
    ] };
    const create = (details, colours) => db.query("select create_catalogue_colour_draft($1::jsonb,$2::jsonb) as id", [JSON.stringify(details), JSON.stringify(colours)]);
    await db.exec("set role authenticated");
    const createProduct = (details, colours) => db.query("select create_storefront_product($1::jsonb,$2::jsonb) as id", [JSON.stringify(details), JSON.stringify(colours)]);
    await assert.rejects(createProduct(input, [black, navy]), /row-level security/);
    await db.exec("set test.admin='yes'");
    await assert.rejects(create(input, [black, { ...navy, sizes: [{...navy.sizes[0], sku: black.sizes[0].sku}] }]), /unique constraint/);
    assert.equal((await db.query("select count(*)::int as count from products")).rows[0].count, 1, "failed creation leaves no partial product");
    const { rows: [{ id }] } = await createProduct(input, [black, navy]);
    const { rows: placement } = await db.query("select storefront_audience, storefront_collection, weight from products where id=$1", [id]);
    assert.deepEqual(placement, [{ storefront_audience: "women", storefront_collection: "women-motorcycle-jackets", weight: "1.5 kg" }]);
    const selectFamily = () => db.query(`
      select p.slug,p.family_parent_slug,p.storefront_title,p.price_usd_cents,p.status,v.stock,
        (select array_agg(url order by position) from product_images i where i.product_id=p.id) as images
      from products p join product_variants v on v.product_id=p.id order by p.slug`);
    const before = (await selectFamily()).rows;
    assert.deepEqual(before.map(row => [row.status, row.price_usd_cents, row.stock]), [["draft", 12000, 4], ["draft", 14000, 7]]);
    assert.equal(before[0].storefront_title, "Test Jacket");
    assert.equal(before[1].family_parent_slug, "test-jacket");
    assert.equal(before[0].images, null);
    assert.deepEqual(before[1].images.map(url => url.split("/").at(-1)), ["navy.webp", "navy-back.webp"]);
    await db.query("update products set status='active' where id=$1", [id]);
    assert.deepEqual((await selectFamily()).rows.map(row => row.status), ["active", "active"]);
    await create({ family_parent_slug: "test-jacket" }, [colour("Olive", 16000, 2)]);
    assert.equal((await selectFamily()).rows.find(row => row.price_usd_cents === 16000).status, "draft");
    assert.equal((await db.query("select price_pence from products where slug='old'")).rows[0].price_pence, 15000);
  } finally { await db.close(); }
});

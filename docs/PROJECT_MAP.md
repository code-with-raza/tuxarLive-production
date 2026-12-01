# Tuxar task map

```mermaid
flowchart TD
  Browser --> Root[React entry and locale layout]
  Root --> Storefront[Home, shop, collections, sales and products]
  Root --> Journal[Journal and information pages]
  Root --> Account[Authentication, profile, wishlist and orders]
  Root --> Admin[Admin editors and catalogue tools]
  Root --> Consent[Cookie settings and tracking]
  Storefront --> Catalog[Catalogue, localized copy and live inventory]
  Storefront --> Money[Currency preference, rates and price formatting]
  Storefront --> Basket[Basket and checkout]
  Money --> Basket
  Basket --> Edge[Supabase Edge Functions]
  Edge --> Payments[Stripe and order verification]
  Edge --> DB[(Supabase database and policies)]
  Admin --> DB
  Catalog --> DB
  Catalog --> Media[Cloudinary galleries]
  Journal --> DB
  Account --> DB
  GitHub[GitHub Actions] --> Build[Vite, sitemap and route snapshots]
  Build --> Hosting[LiteSpeed, PHP router and FTPS publisher]
  Hosting --> Browser
```

| Area | First files to inspect |
|---|---|
| App entry and layout | `src/main.tsx`, `src/routes/__root.tsx`, `src/routes/$locale.tsx`, `src/styles.css` |
| Homepage and media | `src/routes/$locale.index.tsx`, `src/lib/homepage-slides.ts`, `src/lib/cloudinary.ts` |
| Shop, sales and categories | `src/routes/$locale.shop.tsx`, `$locale.sales.tsx`, `$locale.$category.tsx`, `src/components/site/ProductCard.tsx` |
| Public URL and language mappings | `src/i18n/i18n.ts`, `src/i18n/locales/`, `src/i18n/preferred-locale.ts` |
| Basket and payment display | `src/store/shop.ts`, `src/routes/$locale.cart.tsx`, `$locale.checkout.tsx`, `src/lib/market.ts` |
| Orders and payments | `supabase/functions/create-checkout-session/`, `create-cod-order/`, `verify-checkout-session/`, `stripe-webhook/`, `src/lib/order-money.ts` |
| Account and admin entry | `src/routes/$locale.account.tsx`, `$locale.admin.tsx`, `src/components/admin/`, `src/lib/supabase.ts` |
| Consent and analytics | `src/components/site/CookieConsent.tsx`, `src/lib/cookie-preferences.ts`, `src/lib/analytics.ts`, `src/lib/meta-pixel.ts`, `src/lib/happierleads.ts`, `src/lib/rb2b.ts`, `src/lib/leadfeeder.ts`. Set the public `VITE_META_PIXEL_ID` in the GitHub production environment. Meta Purchase uses the confirmed result from `verify-checkout-session`. |
| Database permissions and deploy checks | `supabase/migrations/`, `supabase/functions/_shared/`, `tests/security/`, `tests/ci/` |

The graph maps feature entry points. Start with the matching row, then follow its imports or the relevant database function. Generated route trees, HTML snapshots and build output are rebuilt from source.

```mermaid
flowchart LR
  Admin[Admin editors] --> DB[(Supabase with RLS)]
  DB --> Public[Public route loaders]
  Public --> React[Rendered pages and metadata]
  Public --> Build[Prerender build]
  Build --> Apache[Apache / PHP hosting]
  Apache --> Gate[Live product and article visibility check]
  Gate --> Snapshot[Approved HTML snapshot or application]
  English[English article save] --> Reviews[Private translation review drafts]
  Reviews --> Approval[Staff enters and reviews translated text]
  Approval --> DB
```

| Task | Start here |
|---|---|
| Deployment / HTTPS / rollback | `.github/workflows/deploy.yml`, `scripts/ci/hosting.py`, `scripts/ci/smoke.mjs` |
| HTTP 404 / immediate unpublishing | `public/.htaccess`, `public/server-router.php`, `scripts/prerender-public-pages.mjs` |
| Blog publication / legacy fallback | `src/lib/blog/published.ts`, `src/lib/blog/content.ts`, `blog_publication_states` |
| Blog date / typography / images | `src/lib/blog/date.ts`, `src/styles.css` (`journal-content`), `src/assets/index.ts`, `vite.config.ts` |
| Blog list / detail / SEO | `src/routes/$locale.blog.index.tsx`, `src/routes/$locale.blog.$slug.tsx` |
| Blog editor / draft recovery | `src/components/admin/AdminArticleEditor.tsx`, `RichTextEditor.tsx`, `src/lib/article-draft.ts` |
| Translations / review | `AdminArticleTranslations.tsx`, `blog_translation_drafts`, migration `202611210002_content_publication.sql` |
| General page content | `src/components/admin/AdminPages.tsx`, `src/lib/site-pages.ts`, `src/components/site/ManagedPageContent.tsx`, `src/routes/$locale.tsx` |
| Collection name / descriptions / SEO | `AdminCategoryEditor.tsx`, `src/lib/collection-content.ts`, `storefront-collection-content.ts`, `$locale.collections.$slug.tsx` |
| Prices / publication | `src/lib/storefront-products.ts`, `AdminProductEditor.tsx` |
| Variant stock / buying controls | `src/lib/product-inventory.ts`, `$locale.product.$slug.tsx`, `src/hooks/useCartInventory.ts` |
| Parent products / colour-specific galleries | `src/data/product-colour-families.json`, `src/lib/product-colour-families.ts`, `src/lib/product-colour-images.ts`, `AdminColourFamilyMedia.tsx`; 48 design families (47 Men/Women jacket groups plus the gloves) use labelled swatches and bounded responsive-image warming; `src/lib/local-catalogue.ts` excludes approved men and women from single-colour draft overrides; public cards collapse to a parent while original colour SKUs, live prices and stock remain authoritative. Old colour URLs redirect through the release route manifest. |
| Checkout validation | `supabase/functions/create-checkout-session`, `create-cod-order` |
| Men's local preview / direct category cards | `src/lib/local-catalogue.ts` excludes approved men and women from draft overrides; `src/routes/$locale.$category.tsx` applies the shared parent grouping to direct category lists. Verify development as well as compiled previews. |
| Header / currency / footer | `src/components/site/Header.tsx`, `Footer.tsx` |
| USD catalogue, product codes and GBP/EUR quotes | `src/lib/market.ts`, `supabase/functions/usd-rate`, `_shared/usd-money.ts`, `_shared/usd-quote.ts`, `create-checkout-session`, migration `202612010002_usd_catalogue.sql`, `src/lib/catalogue-money.ts` |
| Banner editing | `AdminBannerEditor.tsx`, `AdminHomepageBanner.tsx`, homepage-slides helpers |

Page content: seven informational pages allow full body replacement. Home, shop, contact, category landing pages and Journal allow editable introductions while preserving controls. Product, collection, article and banner content use their dedicated editors. Account, authentication and payment logic are code, not editable CMS content.

Published database edits appear on fresh client navigation. Initial HTML content/SEO updates still need the existing publish workflow, clearly linked in admin. Product/article URLs check live publication before serving snapshots, and generated article/product cards are filtered against current publication status on the server. Visibility tombstones prevent archived/deleted bundled blogs returning. A successful status check must not be cached across requests.

Translations: no API configured. English edits queue private review workspaces, retain previous translation text, and never silently overwrite published translations. Translate text manually (including assistance in chat), then explicitly publish after review. English source revision is checked again by the database. `blog_posts.translation_source_id` links reviewed language versions; public article loaders and the header use only published language URLs. Untouched bundled translations remain available unless explicitly archived.

Tests: targeted Node security tests, `npm run typecheck`, `npm run lint`, Python hosting/router checks. PHP CLI is available in CI, not on this Windows machine. Avoid parallel fixture-writing test files.

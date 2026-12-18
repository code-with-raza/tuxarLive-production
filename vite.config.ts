import { buildSync } from "esbuild";
import { defineConfig, loadEnv } from "vite";
import { readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { assertPublicEnvironment } from "./scripts/public-env.mjs";
import react from "@vitejs/plugin-react";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import tailwindcss from "@tailwindcss/vite";
import tsconfigPaths from "vite-tsconfig-paths";
export default defineConfig(({ mode }) => {
  assertPublicEnvironment({ ...loadEnv(mode, process.cwd(), "VITE_"), ...process.env });
  return {
  plugins: [
    {
      name: "product-read-entry",
      apply: "build",
      transformIndexHtml() {
        const endpoint = process.env.VITE_SUPABASE_URL || loadEnv(mode, process.cwd(), "VITE_").VITE_SUPABASE_URL;
        if (!endpoint || !endpoint.startsWith("https://")) return;
        return [{tag:"link", attrs:{rel:"preconnect", href:new URL(endpoint).origin, crossorigin:"anonymous"}}];
      },
      buildStart() {
        const env = { ...loadEnv(mode, process.cwd(), "VITE_"), ...process.env };
        const define = Object.fromEntries(["VITE_SUPABASE_URL","VITE_SUPABASE_PUBLISHABLE_KEY","VITE_SUPABASE_ANON_KEY"]
          .map(key => ["import.meta.env." + key, JSON.stringify(env[key] || "")]));
        const request = buildSync({entryPoints:["src/detail-request.ts"], bundle:true, write:false,
          format:"iife", minify:true, target:"es2022", define});
        this.emitFile({type:"asset",name:"detail-request.js",source:request.outputFiles[0].text});
        this.emitFile({type:"chunk",id:path.resolve("src/product-boot.ts"),name:"product-boot"});
        this.emitFile({ type: "chunk", id: path.resolve("src/detail-start.ts"), name: "detail-start" });
      },
    },
    {
      name: "storefront-language-index",
      apply: "build",
      enforce: "pre",
      load(id, options) {
        // Keep cross-language links synchronous. SSR still gets the complete dictionaries.
        if (options?.ssr || !/\/i18n\/locales\/(de|es|fr|it)\.json$/.test(id)) return;
        const data = JSON.parse(readFileSync(id, "utf8"));
        for (const slug of Object.keys(data.products)) {
          data.products[slug] = { slug: data.products[slug].slug };
        }
        return JSON.stringify({ ...data, partialProducts: true });
      },
    },
    {
      name: "cloudinary-content-images",
      writeBundle() {
        // Keep source originals for verification, but do not ship unused copies.
        const output = path.resolve("dist");
        for (const relative of [
          "size-charts/mens-jackets.webp", "size-charts/womens-jackets.webp",
        ]) {
          const target = path.resolve(output, relative);
          if (!target.startsWith(output + path.sep)) throw new Error("Invalid public image path");
          rmSync(target, { force: true });
        }
      },
    },
    tanstackRouter({
      target: "react",
      autoCodeSplitting: true,
    }),
    react(),
    tailwindcss(),
    tsconfigPaths(),
  ],
  define: {
    global: "globalThis",
  },
  esbuild: { drop: ["debugger"], pure: ["console.debug", "console.log"] },
  build: {
    sourcemap: false,
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks: {
          "bag-state": ["zustand","zustand/middleware","react"],
          router: ["@tanstack/react-query", "@tanstack/react-router"],
          supabase: ["@supabase/supabase-js"],
          "storefront-ui": [
            "@radix-ui/react-dialog",
            "@radix-ui/react-dropdown-menu",
            "lucide-react",
            "sonner",
          ],
        },
      },
    },
  },
  preview: {
    port: 4173,
    headers: Object.fromEntries(readFileSync(new URL("./public/.htaccess", import.meta.url), "utf8").split(/\r?\n/).flatMap((line) => {
      const header = line.match(/^\s*Header always set ([\w-]+) "([^"]*)"$/);
      return header ? [[header[1], header[2]]] : [];
    })),
  },
  };
});

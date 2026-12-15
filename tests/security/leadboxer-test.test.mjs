import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import vm from "node:vm";
import ts from "typescript";

const source = await fs.readFile("src/lib/leadboxer-test.ts", "utf8");

function fixture({ dev = true, marketing = true, privacy = false, optedOut = false, path = "/en?leadboxer-test=1" } = {}) {
  const origin = "http://localhost:5173";
  const scripts = new Map();
  const document = {
    createElement: () => ({ remove() { scripts.delete(this.id); } }),
    getElementById: id => scripts.get(id),
    head: { appendChild: script => scripts.set(script.id, script) },
  };
  const modules = {
    "./cookie-preferences": { readCookiePreferences: () => ({ marketing }) },
    "./happierleads": { globalPrivacyControl: () => privacy, marketingOptedOut: () => optedOut },
  };
  const exports = {};
  const { outputText } = ts.transpileModule(source.replaceAll("import.meta.env.DEV", String(dev)), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  });
  vm.runInNewContext(outputText, {
    exports, require: key => modules[key], window: { location: new URL(path, origin) }, document, URL,
  });
  return { ...exports, scripts };
}

test("LeadBoxer is loaded once after an explicit test action on the consented Tuxar preview", () => {
  const preview = fixture();
  assert.equal(preview.scripts.size, 0);
  assert.equal(preview.startLeadboxerTest(), true);
  assert.equal(preview.startLeadboxerTest(), false);
  assert.equal(preview.scripts.size, 1);
  const [script] = preview.scripts.values();
  assert.equal(script.src, "https://script.leadboxer.com/?dataset=d1b693f222484cdf855283c6182ab9a1");
  assert.equal(script.referrerPolicy, "no-referrer");
  preview.removeLeadboxerTest();
  assert.equal(preview.leadboxerStarted(), false);
});

test("LeadBoxer stays off in production, outside the test URL and without marketing permission", () => {
  for (const options of [
    { dev: false },
    { marketing: false },
    { privacy: true },
    { optedOut: true },
    { path: "/en" },
    { path: "/en/account?leadboxer-test=1" },
    { path: "/en?leadboxer-test=1&email=private" },
    { path: "/en?leadboxer-test=1#private" },
    { path: "https://other.example/en?leadboxer-test=1" },
  ]) {
    const preview = fixture(options);
    assert.equal(preview.startLeadboxerTest(), false, JSON.stringify(options));
    assert.equal(preview.scripts.size, 0);
  }
});

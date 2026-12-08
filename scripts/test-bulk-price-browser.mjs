import assert from "node:assert/strict";
import { createServer } from "node:http";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

// Real Chrome/React, local fixtures only. No Playwright install or portal traffic.
const root = fileURLToPath(new URL("../", import.meta.url));
const a = { id: "1", name: "Pump OEM-123", image: "", externalId: "", status: "ACTIVE", stock: 2, price: { amount: "100", currency: "PLN" } };
const units = ["10", "11"].map((id, i) => ({ id, name: "Pump", manufacturerCode: "OEM-123", externalId: `tymo:555:1:u:${i + 1}`, status: "0", price: "50" }));
const snapshot = { allegro: [a], ovoko: units, transfers: { "1": { state: "transferred", stockMode: "separate", partIds: ["10", "11"], totalUnits: 2, completedUnits: 2 } }, sellerId: "555", allegroComplete: true, ovokoComplete: true, allegroTotal: 1, ovokoTotal: 2, statuses: { "0": "Na stanie" }, errors: [], admin: false, checkedAt: "" };
const bundle = await build({ stdin: { contents: `import React from 'react';import {createRoot} from 'react-dom/client';import Page from './app/panel/inventory/page';let root=createRoot(document.getElementById('root'));window.unmount=()=>{root.unmount();root=null};window.renderPage=async query=>{if(!root)root=createRoot(document.getElementById('root'));root.render(await Page({searchParams:Promise.resolve({query})}))};window.renderPage(new URLSearchParams(location.search).get('query'));`, resolveDir: root, loader: "tsx" }, bundle: true, write: false, format: "iife", platform: "browser", jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' }, plugins: [{ name: "fixtures", setup(builder) {
  builder.onResolve({ filter: /^(\.\/supabase|@\/lib\/supabase)$/ }, () => ({ path: "session", namespace: "fixture" }));
  builder.onResolve({ filter: /combined-inventory-client$/ }, () => ({ path: "inventory", namespace: "fixture" }));
  builder.onResolve({ filter: /^\.\.\/account-shell$/ }, () => ({ path: "shell", namespace: "fixture" }));
  builder.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => ({ contents: path === "session" ? `export function createSupabaseBrowserClient(){return{auth:{getSession:async()=>({data:{session:{user:{id:'fixture-user'},access_token:'fixture-token'}}})}}}` : path === "inventory" ? `export async function loadCombinedInventory(){return ${JSON.stringify(snapshot)}}` : `export function AccountShell({children}){return children}`, loader: "js" }));
} }] });
let unexpected = 0;
const server = createServer((req, res) => {
  if (!req.url.startsWith("/panel/inventory") && req.url !== "/favicon.ico") unexpected++;
  res.setHeader("Content-Type", "text/html");
  res.end(`<html><body><main id="root"></main><script>${bundle.outputFiles[0].text}</script></body></html>`);
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : "playwright");
let browser;
try {
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage();
  const errors = []; page.on("pageerror", error => errors.push(error.message));
  const evaluate = expression => page.evaluate(expression);
  const until = async expression => { for (let i = 0; i < 1600; i++) { if (await evaluate(expression)) return; await new Promise(resolve => setTimeout(resolve, 25)); } throw Error(`UI timeout: ${expression}`); };
  const click = async text => { await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent===${JSON.stringify(text)});if(!b||b.disabled)throw Error('Missing enabled button: '+${JSON.stringify(text)});b.click()})()`); };
  const fill = async (label, value) => { await evaluate(`(()=>{const e=document.querySelector('[aria-label="${label}"]');const proto=e.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}))})()`); };
  await page.goto(`http://127.0.0.1:${server.address().port}/panel/inventory?query=OEM-123`);
  await until(`document.querySelector('[data-part-key="a:1"]')`);
  assert.equal(await evaluate(`document.querySelector('[aria-label="Szukaj czesci"]').value`), "OEM-123");
  assert.equal(await evaluate(`document.querySelector('[aria-label="Kanal sprzedazy"]').value`), "all");
  await fill("Kanal sprzedazy", "both");
  assert.equal(await evaluate(`document.querySelector('[aria-label="Kanal sprzedazy"]').value`), "both");
  await evaluate(`window.calls=[];window.hold=false;window.fetch=async(path,options)=>{const body=JSON.parse(options.body);calls.push({path,body});if(hold&&body.operation==='save')await new Promise(resolve=>window.release=resolve);if(body.operation==='read')return Response.json({id:body.id,revision:'a'.repeat(64),values:{price:'50',currency:path.includes('allegro')?'PLN':''}});if(body.id==='10')return Response.json({message:'Conflict fixture'},{status:409});return Response.json({state:body.id==='1'?'done':'uncertain',message:body.id==='1'?'Saved fixture':'Check fixture'})};document.querySelector('[aria-label="Zaznacz czesc a:1"]').click()`);
  async function openPreview() {
    const writesBefore = await evaluate(`calls.filter(c=>c.body.operation==='save').length`);
    await click("Edytuj ceny zaznaczonych");
    await until(`document.querySelector('dialog')?.open`);
    assert.equal(await evaluate(`document.activeElement?.closest('dialog')!==null`), true, "Native modal receives focus");
    await fill("Cena allegro", "150"); await fill("Cena ovoko", "40");
    await click("Pobierz podglad cen");
    await until(`document.querySelector('[role="alert"]')?.textContent.includes('wybierz walute')`);
    assert.equal(await evaluate(`calls.filter(c=>c.body.operation==='save').length`), writesBefore);
    await fill("Waluta allegro", "PLN"); await fill("Waluta ovoko", "EUR");
    await click("Pobierz podglad cen");
    await until(`document.querySelector('dialog').textContent.includes('Podglad: 3 gotowych')`);
  }
  await openPreview();
  assert.equal(await evaluate(`calls.length`), 3, "Preview reads all deduplicated units only");
  await click("Potwierdz zapis cen (3)");
  await until(`document.querySelector('dialog').textContent.includes('Wyniki czesciowe: zapisano 1, pominieto 1, niepewne 1')`);
  assert.equal(await evaluate(`calls.filter(c=>c.body.operation==='save').length`), 3);
  assert.equal(await evaluate(`document.querySelector('dialog').textContent.includes('niepewny - sprawdz portal')`), true);
  assert.equal(await evaluate(`[...document.querySelectorAll('button')].some(b=>b.textContent.startsWith('Potwierdz zapis'))`), false, "Confirmation is consumed, no retry");
  await click("Zamknij");
  await until(`document.querySelector('[data-part-key="a:1"]')`);
  await evaluate(`document.querySelector('[aria-label="Zaznacz czesc a:1"]').click()`);
  await openPreview();
  await evaluate(`window.hold=true;window.before=calls.length`);
  await click("Potwierdz zapis cen (3)");
  await until(`typeof window.release==='function'`);
  assert.equal(await evaluate(`!window.dispatchEvent(new Event('beforeunload',{cancelable:true}))`), true, "Busy work warns before unload");
  await click("Zatrzymaj po biezacym rekordzie");
  await evaluate(`hold=false;release()`);
  await until(`document.querySelector('dialog').textContent.includes('Wyniki czesciowe: zapisano 1, pominieto 2, niepewne 0')`);
  assert.equal(await evaluate(`calls.length-before`), 1, "Stop prevents subsequent requests");
  await click("Zamknij");
  await until(`document.querySelector('[data-part-key="a:1"]')`);
  await evaluate(`document.querySelector('[aria-label="Zaznacz czesc a:1"]').click()`);
  await openPreview();
  await evaluate(`window.hold=true;window.before=calls.length;window.release=undefined`);
  await click("Potwierdz zapis cen (3)");
  await until(`typeof window.release==='function'`);
  await evaluate(`window.unmount();hold=false;release()`);
  await new Promise(resolve => setTimeout(resolve, 2500));
  assert.equal(await evaluate(`calls.length-before`), 1, "Unmount blocks subsequent tasks");
  await evaluate(`window.renderPage('OTHER-OEM')`);
  await until(`document.querySelector('[aria-label="Szukaj czesci"]')?.value==='OTHER-OEM'`);
  assert.equal(await evaluate(`document.querySelectorAll('[data-part-key]').length`), 0, "Async page query is applied on new navigation");
  assert.equal(unexpected, 0, "No real API endpoints were called");
  assert.deepEqual(errors, []);
  console.log("Chrome UI: async deep link, both-channel filter, currency validation, native modal/focus, read-only preview, explicit confirmation, partial/conflict/uncertain results, stop, unmount and unload warning passed. All API traffic mocked.");
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}

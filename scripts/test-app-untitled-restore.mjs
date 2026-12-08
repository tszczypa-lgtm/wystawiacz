import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { webcrypto } from "node:crypto";

// Execute production restore/snapshot bodies, not a title-aware imitation of them.
function extract(source, start, end) {
  const from = source.indexOf(start), to = source.indexOf(end, from);
  assert.ok(from >= 0 && to > from, `Missing production function: ${start}`);
  return source.slice(from, to);
}
const plain = value => JSON.parse(JSON.stringify(value));
for (const portal of ["wystawiacz", "wystawiacz-beta"]) {
  const base = new URL(`../public/${portal}/`, import.meta.url);
  const source = await readFile(new URL("app.js", base), "utf8");
  const safety = await readFile(new URL("session-safety.js", base), "utf8");
  const context = vm.createContext({ crypto: webcrypto, structuredClone, console });
  vm.runInContext(`
    const window=globalThis;
    const publishingProducts=new Set(),selectedProductIds=new Set();let batchPublishing=false,activeProductId='';
    const state={products:[],vehicles:[],photoRotations:new Map()};let form={};
    const sessionNameInput={value:'Test'},sessionStatus={textContent:''},addButton={textContent:''};
    const localStorage={getItem:()=>null};window.BetaStorage=localStorage;
    function resetForm(){form={id:'draft',title:'',stock:1,photoNames:[]};activeProductId='';}
    async function restorePhotoRotations(){}
    function normalizeVehicle(value){return value}
    function renderProducts(){}function renderVehicles(){}function recoverInterruptedPublication(){}
    function editProduct(id){form=structuredClone(state.products.find(product=>product.id===id));}
    function getFormProduct(id){return {...structuredClone(form),id};}
    function saveActiveProductDraft(){}
    ${safety}
    ${extract(source, "async function restoreSessionPayload(raw)", "function toFileName")}
    ${extract(source, "function sessionSnapshot()", "function saveSession()")}
  `, context);
  const draft = { id: "draft", title: "", stock: 2, photoNames: ["important.jpg"], enteredPartNumber: "KEEP-OEM", descriptionText: "KEEP-DESCRIPTION", price: "123.45", ovokoListing: { enabled: true, price: "40", vehicleId: "", vehicleName: "", categoryId: "", stockMode: "separate" } };
  const original = { format: portal === "wystawiacz" ? "wystawiacz-allegro-session" : "wystawiacz-beta-session", name: "Before rotation", products: [{ id: "existing", title: "Existing auction", stock: 1, photoNames: ["old.jpg"], allegroOfferId: "123" }], vehicles: [], draft, activeProductId: "" };
  async function restore(payload) {
    context.input = plain(payload);
    await vm.runInContext("restoreSessionPayload(input)", context);
    return plain(vm.runInContext("sessionSnapshot()", context));
  }
  function checkDraft(actual) {
    for (const key of ["title", "stock", "photoNames", "enteredPartNumber", "descriptionText", "price", "ovokoListing"]) assert.deepEqual(actual[key], draft[key], `${portal}: untitled draft retains ${key}`);
  }
  const restored = await restore(original);
  checkDraft(restored.draft);
  assert.deepEqual(restored.products, original.products, "Draft is not inserted into or substituted for an existing auction");
  const roundtrip = await restore(restored);
  checkDraft(roundtrip.draft);
  vm.runInContext("form.price='999'", context);
  const nextSave = plain(vm.runInContext("sessionSnapshot()", context));
  assert.equal(nextSave.draft.enteredPartNumber, draft.enteredPartNumber);
  assert.equal(nextSave.draft.descriptionText, draft.descriptionText);
  assert.deepEqual(nextSave.draft.photoNames, draft.photoNames);
  const continuation = await restore({ ...original, name: "Part 2", products: [] });
  checkDraft(continuation.draft);
  assert.deepEqual(continuation.products, [], "Continuation keeps the untitled draft outside the auction list");
  console.log(`PASS ${portal}: actual untitled restore, snapshot/reload roundtrip, subsequent price save and continuation preserve OEM/photos/description/prices`);
}

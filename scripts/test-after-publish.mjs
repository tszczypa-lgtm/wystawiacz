import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import ts from "typescript";

for (const editor of ["wystawiacz", "wystawiacz-beta"]) {
  const source = await readFile(new URL(`../public/${editor}/app.js`, import.meta.url), "utf8");
  const ast = ts.createSourceFile("app.js", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const functions = ast.statements.filter(ts.isFunctionDeclaration).filter(fn => ["finishProductEntry", "finishPublishedProduct", "publishCurrentTarget"].includes(fn.name.text)).map(fn => fn.getText(ast)).join("\n");
  const actions = [];
  const product = { id: "one" }, next = { id: "two" };
  const context = vm.createContext({
    state: { products: [product, next] }, activeProductId: "one", afterProductMode: "next", batchPublishing: false,
    document: { querySelector: () => ({ scrollIntoView() {} }), getElementById: () => null, dispatchEvent() {} }, Event,
    editProduct: id => actions.push(["edit", id]), resetForm: () => actions.push(["clear"]), showToast() {},
    partNumber: { value: "OEM" }, addButton: {}, updatePartNumberHint() {}, renderPhotos() {}, updateProductNavigation() {},
    publishCurrentButton: {}, window: {},
    addCurrentProductToList: finish => { assert.equal(finish, false, "Do not clear current form before publishing"); return product; },
    publishProduct: async id => actions.push(["publish", id]),
  });
  vm.runInContext(functions, context);
  context.finishPublishedProduct(product, "allegro");
  assert.equal(actions.length, 0, "Failure without receipt keeps current offer");
  product.allegroOfferId = "123";
  context.finishPublishedProduct(product, "both");
  assert.equal(actions.length, 0, "Partial both-portal success stays on current offer");
  product.ovokoResult = { done: true };
  context.finishPublishedProduct(product, "both");
  assert.deepEqual(actions.pop(), ["edit", "two"]);
  context.batchPublishing = true;
  context.finishPublishedProduct(product, "both");
  assert.equal(actions.length, 0, "Batch never changes active offer");
  context.batchPublishing = false; context.activeProductId = "two";
  context.finishPublishedProduct(product, "both");
  assert.equal(actions.length, 0, "Do not move a user who switched offers while publishing");
  next.ovokoResult = { done: true };
  context.finishPublishedProduct(next, "ovoko");
  assert.deepEqual(actions.pop(), ["clear"], "Last offer opens clean form without cycling to first");
  context.activeProductId = "one"; context.afterProductMode = "keep";
  context.finishPublishedProduct(product, "allegro");
  assert.equal(context.partNumber.value, "");
  assert.equal(context.activeProductId, "");
  context.afterProductMode = "clear"; context.activeProductId = "one";
  context.finishPublishedProduct(product, "allegro");
  assert.deepEqual(actions.pop(), ["clear"]);
  await context.publishCurrentTarget("allegro");
  assert.deepEqual(actions.pop(), ["publish", "one"]);
  assert.match(source, /\["keep", "next"\]\.includes\(saved\)/, "Persist the new preference");
  const html = await readFile(new URL(`../public/${editor}/index.html`, import.meta.url), "utf8");
  assert.match(html, /name="afterProduct" value="next"/);
}
console.log("Both editors: successful publication navigation, partial/failure protection, batch guard, last offer and preference persistence passed. No live writes.");

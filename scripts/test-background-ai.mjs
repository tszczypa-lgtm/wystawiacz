import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const context = vm.createContext({}); // No window, document, fetch, or DOM.
vm.runInContext(await readFile(new URL("../public/wystawiacz-beta/background-ai.js", import.meta.url), "utf8"), context);
const { safeApply } = context.BackgroundAI;
const clone = value => JSON.parse(JSON.stringify(value));
const base = () => ({id:"original", title:"Czesc 1", enteredPartNumber:"", price:"", descriptionText:"", categoryId:"", selectedVehicleId:"", betaLocation:"", parameterValues:{}, photoNames:["a.jpg"], betaComment:"note"});
const options = {
  vehicles:[{id:"car", full:"BMW F40"}],
  categories:[{id:"cat", name:"Parts", parameters:[
    {id:"color", name:"Color", type:"dictionary", dictionary:[{id:"red", value:"Red"}]},
    {id:"oem", name:"NUMER KATALOGOWY", type:"string"},
    {id:"text", name:"Notes", type:"string", restrictions:{multipleChoices:true}}
  ]}],
  isCatalogNumberParameter:name => name === "numer katalogowy"
};
const values = {title:"Pump", partNumber:"123", pricePLN:"12,50", description:"Good", vehicleId:"car", categoryId:"cat", location:"A1", parameters:[{id:"color", valueIds:["red"]}, {id:"oem", values:["BAD"]}]};
{
  const product = base(), baseline = clone(product), other = base(), otherBefore = clone(other);
  const inputs = clone({baseline, values, options:{categories:options.categories, vehicles:options.vehicles}});
  const result = safeApply(product, baseline, values, options);
  assert.equal(product.title, "Pump"); assert.equal(product.enteredPartNumber, "123"); assert.equal(product.price, "12.50");
  assert.equal(product.descriptionText, "**{{CZESC}}**\n\nGood\n\n{{AUTO}}");
  assert.equal(product.selectedVehicleId, "car"); assert.equal(product.categoryId, "cat"); assert.equal(product.betaLocation, "A1");
  assert.equal(product.parameterValues.color, "red"); assert.equal(product.parameterValues.oem, undefined);
  assert.ok(result.appliedKeys.includes("parameter:color")); assert.ok(result.skippedKeys.includes("parameter:oem"));
  product.vehicleSnapshot.full = "Changed";
  assert.deepEqual({baseline, values, options:{categories:options.categories, vehicles:options.vehicles}}, inputs);
  assert.deepEqual(other, otherBefore);
}
{
  const product = {...base(), title:"Manual title", enteredPartNumber:"OEM", price:"99", descriptionText:"Manual description", categoryId:"manual", selectedVehicleId:"manual", betaLocation:"Shelf", parameterValues:{color:"manual"}};
  const baseline = clone(product), before = clone(product);
  assert.equal(safeApply(product, baseline, values, options).appliedKeys.length, 0);
  assert.deepEqual(product, before);
}
{
  const product = base(), baseline = clone(product);
  Object.assign(product, {title:"New edit", enteredPartNumber:"New OEM", price:"1", descriptionText:"New description", categoryId:"other", selectedVehicleId:"other", betaLocation:"Other", parameterValues:{color:"red"}});
  const before = clone(product);
  safeApply(product, baseline, values, options);
  assert.deepEqual(product, before, "Edits made after baseline must survive");
  product.title = "";
  baseline.title = "Previously filled";
  safeApply(product, baseline, {title:"AI"}, options);
  assert.equal(product.title, "", "Manual clearing also counts as an edit");
}
for (const proposal of [{id:"color",valueIds:["bogus"]}, {id:"color",values:["Red"]}, {id:"color",valueIds:["red","bogus"]}, {id:"unknown",values:["x"]}]) {
  const product = {...base(),categoryId:"cat"};
  const result = safeApply(product, clone(product), {parameters:[proposal]}, options);
  assert.deepEqual(product.parameterValues, {}); assert.equal(result.skippedKeys.length, 1);
}
{
  const product = {...base(),categoryId:"cat"};
  safeApply(product, clone(product), {categoryId:"different",parameters:[{id:"color",valueIds:["red"]}]}, options);
  assert.deepEqual(product.parameterValues, {}, "An explicit category mismatch blocks parameters");
  const baseline = clone(product);
  safeApply(product, baseline, {parameters:[{id:"text",values:["one","two"]}]}, options);
  assert.deepEqual(Array.from(product.parameterValues.text), ["one","two"]);
  assert.deepEqual(baseline.parameterValues, {});
}
for (const guard of [{allegroOfferId:"123"}, {ovokoResult:{done:true}}, {ovokoNativeStarted:true}]) {
  const product = {...base(), ...guard}, before = clone(product);
  const result = safeApply(product, clone(product), values, options);
  assert.equal(result.appliedKeys.length, 0); assert.ok(result.skippedKeys.length); assert.deepEqual(product, before);
}
{
  const product = {...base(),title:"Old AI",descriptionText:"Old body",betaAIApplied:{title:"Old AI",description:"Old body"}};
  safeApply(product, clone(product), {title:"New AI",conditionNotes:"New body"}, {...options,buildDescription:(body,confirmed) => `${body}:${confirmed}`});
  assert.equal(product.title, "New AI"); assert.equal(product.descriptionText, "New body:false");
  product.title = "Manual";
  safeApply(product, clone(product), {title:"No"}, options);
  assert.equal(product.title, "Manual", "Stale AI provenance does not authorize replacing manual text");
}
{
  const product = base();
  safeApply(product, {...clone(product),id:"wrong"}, values, options);
  assert.deepEqual(product, base(), "A different baseline product must be rejected");
  safeApply(product, clone(product), {partName:"Pump",side:"Left",pricePLN:"NaN",description:"Body {{AUTO}}"}, options);
  assert.equal(product.title, "Pump Left"); assert.equal(product.price, "");
  assert.equal(product.descriptionText, "**{{CZESC}}**\n\nBody");
}
{
  const product = {...base(),descriptionText:"{{TYTUL}}\n\nCzesc uzywana. Stan do sprawdzenia.\n\n{{AUTO}}"};
  safeApply(product, clone(product), {description:"Good"}, options);
  assert.equal(product.descriptionText, "**{{CZESC}}**\n\nGood");
  const manual = {...base(),title:"Czesc 1 recznie",descriptionText:"Old AI without provenance"}, before = clone(manual);
  safeApply(manual, clone(manual), {title:"AI",description:"AI"}, options);
  assert.deepEqual(manual, before);
}
{
  const shared = {}, product = {...base(),categoryId:"cat",parameterValues:shared}, baseline = {...product};
  const proposal = {parameters:[{id:"color",valueIds:["red"]}]};
  safeApply(product, baseline, proposal, {...options,isCatalogNumberParameter:undefined});
  assert.deepEqual(product.parameterValues, {}, "Missing catalog predicate must fail closed");
  safeApply(product, baseline, proposal, options);
  assert.equal(product.parameterValues.color, "red");
  assert.deepEqual(shared, {}, "Do not mutate parameter objects shared with baseline or other products");
}
for(const title of ['Czesc 1 5Q0 907 338 E','CZĘŚĆ 11 5Q0907338E','5Q0-907-338-E']){
  const product={...base(),title,enteredPartNumber:'5Q0907338E'};
  const result=safeApply(product,clone(product),{title:'STEROWNIK REFLEKTOROW',description:'Opis z AI'},options);
  assert.equal(product.title,'STEROWNIK REFLEKTOROW',`Replace automatic placeholder/OEM title: ${title}`);
  assert.ok(result.appliedKeys.includes('title'));
}
{
  const product={...base(),title:'Czesc 1 5Q0907338E recznie',enteredPartNumber:'5Q0907338E'};
  const result=safeApply(product,clone(product),{title:'AI',description:'Opis z AI'},options);
  assert.equal(product.title,'Czesc 1 5Q0907338E recznie');
  assert.ok(result.skippedKeys.includes('title'));
  assert.ok(result.appliedKeys.includes('descriptionText'));
}
console.log("BackgroundAI tests passed (including OEM placeholders, Polish titles and manual-title protection)");

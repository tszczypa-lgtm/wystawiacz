import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
const compiled = ts.transpileModule(readFileSync(new URL("../lib/ovoko-suggestions.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { suggestPartNumbers, suggestOvokoCategories, searchOvokoCategories, suggestionSearchMatches, suggestOvokoBrands, suggestOvokoModels, vehicleSuggestionText, ovokoAutomaticFields, automaticOvokoBrand, automaticOvokoModel, ovokoModelHasConflict } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);
const numbers = (title, parameters) => suggestPartNumbers(title, parameters).map(item => item.number);
const carCode = ts.transpileModule(readFileSync(new URL("../lib/ovoko-car-selection.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { ovokoCarYear, preferredOvokoCar } = await import(`data:text/javascript;base64,${Buffer.from(carCode).toString("base64")}`);
const carSource = (title = "", description = "", parameters = []) => ({ title, description, parameters });
const carModel = { id: "164", name: "M-Class (W164)", years: "2005 - 2011" };
assert.equal(ovokoCarYear(carSource("MERCEDES ML W164 2009 A1649020300"), carModel).year, "2009");
assert.equal(ovokoCarYear(carSource("ML W164", "Rok produkcji: 2008"), carModel).year, "2008");
assert.equal(ovokoCarYear(carSource("", "", [{ name: "Rok produkcji", values: ["2010"] }]), carModel).year, "2010");
for (const [title, description] of [["ML W164 A2009123456", ""], ["ML W164 2005-2011", ""], ["ML W164 2005/11", ""], ["ML W164 2009.00 PLN", ""], ["ML W164", "Copyright 2009; telefon 200912345; cena 2010 PLN"], ["", "Rok produkcji 2008-2011"], ["ML W164 2009 2010", ""]]) {
  const result = ovokoCarYear(carSource(title, description), carModel);
  assert.equal(result.year, "2005", title + description); assert.equal(result.technical, true);
}
assert.equal(ovokoCarYear(carSource("A2009123456"), { id: "1", name: "unknown" }).year, "");
assert.equal(ovokoCarYear(carSource("W164 2020"), carModel).technical, true, "Ignore out-of-generation years");
assert.equal(preferredOvokoCar([{ id: "2", years: "2008" }, { id: "10", years: "2009" }], "2009").id, "10");
assert.equal(preferredOvokoCar([{ id: "10" }, { id: "2" }], "").id, "2");
for (const suffix of ["E", "EA", "ABCD", "e", "1"]) {
  const code = `5Q0959593${suffix}`;
  assert.deepEqual(numbers(`AUDI S3 SPORTBACK 8VA/8VF 2012 - 2020 STEROWNIK ZAMKA ${code}`), [code.toUpperCase()]);
}
for (const raw of ["5Q0 959 593 E", "5q0 959 593 e", "5Q0 959 593E", "5Q0-959-593-E", "5Q0.959.593E", "5Q0959593 E", "5Q0959593-E"]) {
  const result = suggestPartNumbers(`STEROWNIK ${raw}`);
  assert.deepEqual(result.map(item => item.number), ["5Q0959593E"], raw);
  assert.ok(result[0].evidence.some(item => item.raw === raw));
}
assert.deepEqual(numbers("POMPA ABS 5Q0959593E 5Q0959593F"), ["5Q0959593E", "5Q0959593F"]);
assert.deepEqual(numbers("5Q0959593E/5Q0959593F"), ["5Q0959593E", "5Q0959593F"]);
assert.deepEqual(numbers("5Q0959593/E"), [], "Unsupported slash index must not produce a shortened base");
assert.deepEqual(numbers("5Q0959593 (E)"), [], "Unsupported parenthesized index must not produce a shortened base");
assert.deepEqual(numbers("5Q0959593E Z AUDI"), ["5Q0959593E"], "Never append another title word to an already indexed code");
assert.deepEqual(numbers("2012-2020 2012.2020 2.0 TDI 1.9 TDI AUDI A4 B8 8VA/8VF"), []);
assert.deepEqual(numbers("BOSCH 0 281 010 038"), ["0281010038"], "Leading zero is preserved");
assert.deepEqual(numbers("MODUL 61 35 9 123 456"), ["61359123456"]);
assert.deepEqual(numbers("MODUL 98 462824 80"), ["9846282480"]);
assert.deepEqual(numbers("MODUL 5Q0959593 ABS"), ["5Q0959593"], "Part name ABS is not appended as an invented suffix");
const title = "STEROWNIK ZAMKA AUDI 5Q0959593E";
assert.deepEqual(numbers(title, [{ name: "Numer katalogowy części", values: [title, "5Q0959593"] }]), ["5Q0959593E"], "A full title in MPN is ignored and a shorter parameter cannot replace the indexed title number");
assert.deepEqual(numbers("5Q0959593 5Q0959593E"), ["5Q0959593", "5Q0959593E"], "Two explicitly written title variants remain visible");
assert.deepEqual(numbers("POMPA ABS", [{ name: "Numer katalogowy części", values: ["ABC123"] }]), ["ABC123"]);
assert.deepEqual(numbers("POMPA ABS", [{ name: "Producent", values: ["ABC123"] }]), [], "Non-MPN parameters are not guessed as codes");
assert.deepEqual(numbers("A" + "1".repeat(40)), [], "Overlong numbers are rejected whole, never truncated");
const variants = suggestPartNumbers("5Q0959593E 5Q0 959 593 E"); assert.equal(variants.length, 1); assert.equal(variants[0].evidence.length, 2);
const categories = [{ id: "1", name: "Uklad hamulcowy", level: "1", parentId: "0" }, { id: "2", name: "ABS", level: "2", parentId: "1" }, { id: "3", name: "Pompy ABS", level: "3", parentId: "2" }, { id: "4", name: "Pompa paliwa", level: "3", parentId: "0" }, { id: "5", name: "Sterownik zamka", level: "3", parentId: "0" }, { id: "6", name: "Sterowniki silnika", level: "3", parentId: "0" }, { id: "7", name: "Nadwozie", level: "3", parentId: "0" }];
const suggestions = suggestOvokoCategories("AUDI POMPA ABS 5Q0959593E", categories);
assert.equal(suggestions[0].id, "3"); assert.deepEqual(suggestions[0].matches, ["pompa", "abs"]); assert.equal(suggestions[0].weak, false); assert.match(suggestions[0].path, /Uklad hamulcowy \/ ABS \/ Pompy ABS/);
assert.ok(suggestions.every(item => !["1", "2", "4", "7"].includes(item.id)), "An ABS pump must not suggest a fuel pump from the generic pump word alone");
assert.equal(suggestOvokoCategories("STEROWNIK ZAMKA AUDI", categories)[0].id, "5");
const radioCategories = [{ id: "90", name: "Radio", level: "3", parentId: "0" }, { id: "91", name: "Nadwozie", level: "3", parentId: "0" }];
assert.equal(suggestOvokoCategories("NAWIGACJA MULTIMEDIA NAC WAVE2 PEUGEOT CITROEN OPEL 9821908880", radioCategories)[0].id, "90");
assert.equal(suggestOvokoCategories("JEDNOSTKA TUNER RADIO RCC CITROEN PEUGEOT OPEL 9855270480", radioCategories)[0].id, "90");
const realRadioCategories = [
  { id: "101", name: "Mapy do nawigacji CD/DVD", level: "3", parentId: "0" },
  { id: "102", name: "Jednostka sterujaca Adblue", level: "3", parentId: "0" },
  { id: "103", name: "Panel / Radioodtwarzacz CD/DVD/GPS", level: "3", parentId: "0" },
  { id: "104", name: "Radio", level: "3", parentId: "0" },
];
for (const title of [
  "NAWIGACJA MULTIMEDIA NAC WAVE2 PEUGEOT CITROEN OPEL 9821908880",
  "RADIO NAWIGACJA NAC WAVE2 CITROEN PEUGEOT OPEL TWOJ VIN!!! 9834626780",
  "JEDNOSTKA MULTIMEDIA NAC WAVE2 PEUGEOT CITROEN OPEL 9846282480",
  "JEDNOSTKA TUNER RADIO RCC CITROEN PEUGEOT OPEL 9855270480",
  "RADIO NAWIGACJA AUDI MMI 4G0035061 CD DVD GPS",
]) {
  const ranked = suggestOvokoCategories(title, realRadioCategories);
  assert.equal(ranked[0]?.id, "103", title);
  assert.ok(!ranked.some(row => ["101", "102"].includes(row.id)), "Never suggest map media or AdBlue for multimedia hardware");
  assert.equal(ovokoAutomaticFields({ title, parameters: [] }, { categories: realRadioCategories }).categoryId, "103", "The automatic field uses the corrected ranking, not only the displayed suggestions");
}
assert.equal(suggestOvokoCategories("MAPY DO NAWIGACJI CD DVD EUROPA", realRadioCategories)[0]?.id, "101");
assert.equal(suggestOvokoCategories("JEDNOSTKA STERUJACA ADBLUE", realRadioCategories)[0]?.id, "102");
assert.deepEqual(suggestOvokoCategories("JEDNOSTKA MULTIMEDIA NAC WAVE2", realRadioCategories.slice(0, 2)), [], "Missing hardware category does not fall back to an unrelated leaf");
assert.deepEqual(suggestOvokoCategories("FORmentor 5Q0959593E", categories), [], "Car model and part number alone are not category evidence");
const original = JSON.stringify(categories); suggestOvokoCategories("pompa", categories); assert.equal(JSON.stringify(categories), original, "Never mutate supplier dictionaries");
assert.equal(suggestionSearchMatches("Układ hamulcowy / Części", "uklad"), true); assert.equal(suggestionSearchMatches("Sterownik silnika", "ZAMEK"), false);
const electronics=[{id:"900",name:"Elektronika",level:"1",parentId:"0"},{id:"901",name:"Engine control unit",level:"3",parentId:"900"},{id:"902",name:"Modul komfortu BSI BCM",level:"3",parentId:"900"},{id:"903",name:"Modul sterujacy drzwiami",level:"3",parentId:"900"},{id:"904",name:"Sterownik reflektora",level:"3",parentId:"900"},{id:"905",name:"Czujnik parkowania",level:"3",parentId:"900"}];
for(const [title,id] of [["ECU BOSCH 0281010038","901"],["MODUL STEROWNIK BSI CITROEN 9819855580","902"],["MODUL PRZEDNICH DRZWI FORD","903"],["STEROWNIK POZIOMOWANIA REFLEKTOROW VW","904"],["CZUJNIK PDC BMW","905"]])assert.equal(suggestOvokoCategories(title,electronics)[0]?.id,id,title);
assert.equal(searchOvokoCategories("sterownik silnika",electronics)[0]?.id,"901");
assert.equal(searchOvokoCategories("ECU",electronics)[0]?.id,"901");
assert.equal(searchOvokoCategories("drzw",electronics)[0]?.id,"903");
assert.equal(searchOvokoCategories("902",electronics)[0]?.id,"902");
assert.ok(searchOvokoCategories("elektronika",electronics).every(row=>row.path.startsWith("Elektronika / ")));
assert.ok(!searchOvokoCategories("elektronika",electronics).some(row=>row.id==="900"),'Only publishable leaf categories are selectable');
assert.deepEqual(searchOvokoCategories("constructor",electronics),[],"User search text is not an inherited object property");
const brands = [{ id: "1", name: "Audi" }, { id: "2", name: "Volkswagen" }];
assert.deepEqual(suggestOvokoBrands("AUDI A4", brands).map(row => row.id), ["1"]);
assert.deepEqual(suggestOvokoBrands("VW GOLF", brands).map(row => row.id), ["2"]);
assert.equal(suggestOvokoBrands("AUDITOR 5Q0959593E", brands).length, 0);
assert.equal(suggestOvokoBrands("AUDI VW", brands).length, 2, "Ambiguous brands stay ambiguous");
const landRoverTitle = "MODUŁ STEROWNIK DRZWI LAND ROVER RANGE ROVER SPORT L494 JPLA-14D617-BA";
const expandedBrands = [...brands, { id: "3", name: "Land Rover" }, { id: "4", name: "Rover" }, { id: "5", name: "AC" }];
assert.deepEqual(suggestOvokoBrands(landRoverTitle, expandedBrands).map(row => row.id), ["3"], "Full compound make wins over Rover in the reported title");
assert.equal(automaticOvokoBrand(landRoverTitle, [], expandedBrands), "3");
assert.deepEqual(suggestOvokoBrands("STEROWNIK RANGE ROVER SPORT L494", expandedBrands).map(row => row.id), ["3"]);
assert.equal(automaticOvokoBrand("STEROWNIK RANGE ROVER SPORT L494", [], expandedBrands), "3");
assert.equal(automaticOvokoBrand("STEROWNIK", [{ name: "Marka pojazdu", values: ["Range Rover"] }], expandedBrands), "3");
assert.equal(automaticOvokoBrand("STEROWNIK RANGE ROVER", [], [{ id: "4", name: "Rover" }]), "", "Never substitute unrelated Rover when Land Rover is absent from the dictionary");
assert.equal(automaticOvokoBrand("ROVER 75 STEROWNIK", [], expandedBrands), "4", "Standalone Rover remains a valid make");
assert.equal(automaticOvokoBrand("AUDI A4 AC", [], expandedBrands), "1", "An incidental AC token does not defeat an explicit longer make");
assert.equal(automaticOvokoBrand("AUDI VW", [], expandedBrands), "1");
assert.equal(automaticOvokoBrand("VW AUDI", [], expandedBrands), "2");
assert.equal(automaticOvokoBrand("VW AUDI", [], [...expandedBrands].reverse()), "2", "Selection follows title order, not dictionary order");
const psaBrands = [{ id: "11", name: "Opel" }, { id: "12", name: "Peugeot" }, { id: "13", name: "Citroen" }];
assert.equal(automaticOvokoBrand("RADIO NAC CITROEN PEUGEOT OPEL 9834626780", [], psaBrands), "13");
assert.equal(automaticOvokoBrand("RADIO NAC PEUGEOT CITROEN OPEL 9846282480", [], psaBrands), "12");
assert.equal(automaticOvokoBrand("RADIO NAC CITROEN PEUGEOT OPEL", [{ name: "Marka pojazdu", values: ["Opel"] }], psaBrands), "11");
assert.equal(automaticOvokoBrand("RADIO NAC CITROEN PEUGEOT OPEL", [{ name: "Marka pojazdu", values: ["Unknown"] }], psaBrands), "", "Unrecognized explicit vehicle data still blocks title guesses");
assert.equal(automaticOvokoBrand("AUDI VW", [{ name: "Marka pojazdu", values: ["Audi"] }], expandedBrands), "1");
assert.equal(automaticOvokoBrand("AUDI", [{ name: "Producent", values: ["Bosch"] }], expandedBrands), "1", "Generic parts manufacturers are not vehicle brands");
const kangooTitle = "MODUL STEROWNIK PARKOWANIA PDC KANGOO III 259903137R";
const renaultBrands = [...expandedBrands, { id: "7", name: "Renault" }];
assert.equal(automaticOvokoBrand(kangooTitle, [], renaultBrands), "7", "Distinctive Kangoo model infers Renault without make in title");
assert.equal(automaticOvokoBrand("MODUL 259903137R", [{ name: "Producent", values: ["Renault"] }], renaultBrands), "7");
assert.equal(automaticOvokoBrand("MODUL", [{ name: "Producent czesci", values: ["Bosch"] }], renaultBrands), "");
assert.equal(automaticOvokoBrand(kangooTitle, [{ name: "Producent", values: ["Audi"] }], renaultBrands), "", "Conflicting model/producer is not silently guessed");
assert.equal(automaticOvokoBrand("KANGOOL 259903137R", [], renaultBrands), "", "Model matching uses token boundaries");
assert.equal(automaticOvokoBrand("MODUL", [{ name: "Model pojazdu", values: ["Kangoo III"] }], renaultBrands), "7");
assert.equal(automaticOvokoModel(kangooTitle, [{ id: "70", name: "Kangoo II" }, { id: "71", name: "Kangoo III" }]), "71");
assert.equal(ovokoAutomaticFields({ title: landRoverTitle, parameters: [], condition: "", status: "ACTIVE", stock: 1, bundle: false }, {}).manufacturerCode, "JPLA-14D617-BA");
assert.equal(ovokoAutomaticFields({ title: landRoverTitle, parameters: [], condition: "", status: "ACTIVE", stock: 1, bundle: false }, {}).additionalCodes, "JPLA14D617BA");
assert.equal(vehicleSuggestionText("Pompa", [{ name: "Producent", values: ["Bosch"] }, { name: "Marka pojazdu", values: ["Audi"] }]), "Pompa Audi");
const models = [{ id: "10", name: "A4, S4 (B8)", years: "2008 - 2015" }, { id: "11", name: "A4, S4 (B9)", years: "2015 - " }];
assert.equal(suggestOvokoModels("AUDI A4 B9", models)[0].id, "11");
assert.equal(suggestOvokoModels("AUDI A4 B9", [models[0]]).length, 0, "Never suggest a conflicting generation even if only one model is returned");
const ambiguous = suggestOvokoModels("AUDI A4", models); assert.equal(ambiguous[0].score, ambiguous[1].score);
assert.equal(suggestOvokoModels("AUDI A40 5Q0959593E", models).length, 0, "No substring or MPN compatibility guessing");
const fordTitle = "FORD EDGE S-MAX MK2 KUGA CZYTNIK KART SD USB EM2T14F014AA EM2T-14F014-AA";
const fordModels = [{ id: "41", name: "Edge (U387)", years: "2006 - 2014" }, { id: "42", name: "S-Max II", years: "2015 - 2023" }, { id: "43", name: "S Max I", years: "2006 - 2015" }, { id: "44", name: "Kuga I", years: "2008 - 2012" }];
assert.deepEqual(new Set(suggestOvokoModels(fordTitle, fordModels).map(row => row.id)), new Set(["41", "42", "43", "44"]), "The reported Ford title exposes every mentioned family; MK2 does not hide Kuga I");
assert.equal(automaticOvokoModel(fordTitle, fordModels), "42", "Best draft model is filled even when several compatible families are mentioned");
assert.equal(automaticOvokoModel("FORD S-MAX MK2 CZYTNIK", fordModels), "42");
assert.equal(automaticOvokoModel("FORD SMAX MK 2 CZYTNIK", fordModels), "42");
assert.equal(automaticOvokoModel("FORD S MAX MKII CZYTNIK", fordModels), "42");
assert.equal(automaticOvokoModel("FORD S-MAX MK2", [fordModels[2]]), "", "Never auto-select a conflicting generation simply because it is the only row");
assert.equal(automaticOvokoModel("AUDI A4 B9", models), "11");
assert.equal(ovokoModelHasConflict("AUDI A4 B9", models[0]), true);
assert.equal(ovokoModelHasConflict("RADIO CITROEN PEUGEOT", models[0]), false);
assert.equal(ovokoModelHasConflict("FORD S-MAX MK2", fordModels[2]), true);
assert.equal(automaticOvokoModel("RANGE ROVER SPORT L494", [{ id: "50", name: "Range Rover (L405)" }, { id: "51", name: "Range Rover Sport (L494)" }]), "51", "Specific family still wins over a contained shorter model name");
const metadata = { categories, qualities: [{ id: "0", name: "Używany" }, { id: "17", name: "Nowy" }, { id: "18", name: "Uszkodzony" }, { id: "19", name: "Regenerowany" }], statuses: [{ id: "0", name: "Na stanie" }, { id: "22", name: "Sprzedano" }] };
const sourceOffer = { title: "AUDI POMPA ABS 5Q0959593E", parameters: [], condition: "used", stock: 1, status: "ACTIVE", bundle: false };
const automatic = ovokoAutomaticFields(sourceOffer, metadata);
assert.equal(ovokoAutomaticFields({ ...sourceOffer, title: "POMPA 0 281 010 038" }, metadata).manufacturerCode, "0281010038", "A unique numeric code is filled without losing its leading zero");
assert.equal(ovokoAutomaticFields({ ...sourceOffer, title: "POMPA 5Q0 959 593 E" }, metadata).manufacturerCode, "5Q0959593E", "A separate index remains complete");
assert.equal(ovokoAutomaticFields({ ...sourceOffer, title: "WAUZZZ8K9DA123456" }, metadata).manufacturerCode, undefined, "Potential VINs remain excluded");
assert.deepEqual(automatic, { manufacturerCode: "5Q0959593E", categoryId: "3", qualityId: "0", statusId: "0" });
const tiedCategories = [{ id: "81", name: "Sterowniki parkowania A", level: "3", parentId: "0" }, { id: "82", name: "Sterowniki parkowania B", level: "3", parentId: "0" }];
const tied = suggestOvokoCategories(kangooTitle, tiedCategories);
assert.equal(tied[0].score, tied[1].score);
assert.equal(ovokoAutomaticFields({ ...sourceOffer, title: kangooTitle }, { categories: tiedCategories }).categoryId, tied[0].id, "Category ties always fill the first displayed proposal");
for (const [condition, qualityId] of [["new", "17"], ["damaged", "18"], ["restored", "19"]]) assert.equal(ovokoAutomaticFields({ ...sourceOffer, condition }, metadata).qualityId, qualityId);
assert.equal(ovokoAutomaticFields({ ...sourceOffer, condition: "" }, metadata).qualityId, undefined, "Availability does not prove condition");
for (const changed of [{ stock: 0 }, { stock: null }, { status: "ENDED" }, { status: "INACTIVE" }, { bundle: true }]) assert.equal(ovokoAutomaticFields({ ...sourceOffer, ...changed }, metadata).statusId, undefined);
assert.equal(ovokoAutomaticFields({ ...sourceOffer, stock: 5 }, metadata).statusId, "0", "Positive multi-unit stock remains available, never silently reduced to one");
assert.equal(ovokoAutomaticFields(sourceOffer, { ...metadata, qualities: [{ id: "9", name: "Used" }, { id: "0", name: "Używany" }] }).qualityId, undefined, "Duplicate semantic mappings are not selected");
assert.equal(ovokoAutomaticFields(sourceOffer, { ...metadata, statuses: [{ id: "0", name: "Zarezerwowano" }] }).statusId, undefined, "Never rely on an ID without its live dictionary meaning");
const multiple = ovokoAutomaticFields({ ...sourceOffer, title: "AUDI POMPA ABS 5Q0959593E 5Q0959593F" }, metadata);
assert.equal(multiple.manufacturerCode, "5Q0959593E"); assert.equal(multiple.additionalCodes, "5Q0959593F");
const mercedesTitle = "MERCEDES-BENZ ML W164 STEROWNIK SAM TYŁ A1645457716 A1649020300 A1649004200";
const mercedes = ovokoAutomaticFields({ ...sourceOffer, title: mercedesTitle }, {});
assert.equal(mercedes.manufacturerCode, "A1645457716"); assert.equal(mercedes.additionalCodes, "A1649020300\nA1649004200");
const mercedesModels = [{ id: "164", name: "M-Class (W164)", years: "2005 - 2011" }, { id: "163", name: "M-Class (W163)", years: "1997 - 2005" }, { id: "166", name: "ML-Class (W166)", years: "2011 - 2015" }];
assert.equal(automaticOvokoModel(mercedesTitle, mercedesModels), "164", "W164 and ML match the provider's M-Class name");
assert.equal(automaticOvokoModel("MERCEDES W164 STEROWNIK", mercedesModels), "164", "An exact chassis can identify a model without a matching class-name token");
assert.equal(automaticOvokoModel("AUDI A4", models), "10", "A tie produces a stable draft choice, not an empty selector");
const beforeAutomatic = JSON.stringify({ sourceOffer, metadata }); ovokoAutomaticFields(sourceOffer, metadata); assert.equal(JSON.stringify({ sourceOffer, metadata }), beforeAutomatic);
console.log("Ovoko suggestions: complete indexed codes, categories, vehicle-specific parameters, brand boundaries and aliases, model generation ranking and ambiguity passed.");

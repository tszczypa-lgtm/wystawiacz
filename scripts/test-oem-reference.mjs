import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import ts from 'typescript';
const root=fileURLToPath(new URL('../',import.meta.url)),native=createRequire(import.meta.url),cache=new Map();
function load(file){
 if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 new Function('require','module','exports',ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(name=>name.startsWith('.')?load(path.resolve(path.dirname(file),name+'.ts')):native(name),module,module.exports);
 return module.exports;
}
const {referenceHint,referencePriority}=load(path.join(root,'lib/oem-reference.ts'));
const {localResearchNumbers,numberFragment}=load(path.join(root,'lib/local-catalog.ts'));
const {localListingInput,localListingSpec}=load(path.join(root,'lib/local-listing.ts'));
for(const [number,family] of [
 ['A 212 900 83 27','mercedes-a'],['5Q0 959 593 F','vag'],['9823457080','psa'],['98249153DX','psa'],
 ['169102698R','renault'],['52121648','fiat'],['BK21-12A650-AC','ford-jlr-engineering'],['J8A2-14D618-CC','ford-jlr-engineering'],
 ['LR070051','jlr-service'],['78110-K0030','asian-5-5'],['22765AK711','subaru'],['37820-RCA-L55','honda'],
 ['B61L-67XCX','mazda'],['66325A84CF7','bmw-mini'],['61359196538','bmw-mini'],['81.25806-7076','man'],
 ['9196538','bmw-mini-short'],['5A84CF7','bmw-mini-short'],['7 585 261-12','bmw-mini-index'],['13 53 7 585 261-12','bmw-mini-index'],
])assert.ok(referenceHint(number).families.includes(family),number+' should receive non-exclusive family guidance');
assert.equal(referenceHint('0261 S16 707').role,'supplier');
assert.equal(referenceHint('A2-C741-6100').role,'supplier');
assert.equal(referenceHint('150800-3650',[],['DENSO']).role,'supplier');
assert.notEqual(referenceHint('150800-3650').role,'supplier','Do not identify a supplier from a generic numeric layout alone');
for(const number of ['12V','PBT-GF30','dane_1','18/10/2018','2018-10-18','SW 14/07_00','SN 12345678','110 R 01-6083','WVWZZZ1KZAW000001'])assert.equal(referenceHint(number).role,'non_part',number);
assert.equal(referenceHint('XYZ-123456789012').role,'unknown');
assert.ok(referencePriority('66325A84CF7',['BMW'])>referencePriority('66325A84CF7'));
assert.equal(referenceHint('61359196538').contextMatch,false,'No make inferred from overlapping BMW/MAN layouts');
assert.equal(referenceHint('9196538').contextMatch,false,'A short number alone does not establish BMW');
assert.ok(!referenceHint('9196538-123').families.includes('bmw-mini-index'),'Do not trim arbitrary suffixes');
assert.ok(!referenceHint('919653812').families.includes('bmw-mini-index'),'Require the actual dash, not guessed grouping');
assert.equal(numberFragment('52121648',['52121648-3218']),false);
assert.equal(numberFragment('150800',['150800-3650']),true);
const label=number=>({number,kind:'unknown',legibility:'clear',lines:[number]});
assert.deepEqual(localResearchNumbers('',[label('0261 S16 707'),label('169102698R')]),['169102698R','0261 S16 707']);
assert.deepEqual(localResearchNumbers('',[label('XYZ-123456789012'),label('12V'),label('PBT-GF30')]),['XYZ-123456789012']);
assert.deepEqual(localResearchNumbers('',[label('9196538')]),['9196538'],'Never pad a short BMW reading');
const numbers=['169102698R','0261 S16 707','XYZ-123456789012','9196538'];
const payload=localListingInput({payload:{comment:'Sprawdz etykiete.',context:{}},labels:numbers.map(label)});
const before=JSON.stringify(payload.labels),spec=localListingSpec(payload),context=JSON.parse(spec.input).context;
assert.match(context.referenceGuide,/nie katalog/);
assert.match(context.referenceGuide,/ostatnie 7/);
assert.match(context.referenceGuide,/Zachowaj indeks/);
assert.equal(context.referenceHints.find(h=>h.number==='0261 S16 707').role,'supplier');
assert.ok(context.referenceHints.some(h=>h.number==='XYZ-123456789012'&&h.role==='unknown'));
assert.equal(JSON.stringify(payload.labels),before,'Hints must not mutate saved OCR');
assert.deepEqual(JSON.parse(spec.input).context.vehicles,[],'Formats must not invent a vehicle');
assert.ok(spec.input.length<=48000&&spec.instructions.length<=8000,'Keep within existing worker limits');
const many=localListingInput({payload:{comment:'Sprawdz etykiete.',context:{}},labels:Array.from({length:64},(_,i)=>label('XYZ-'+(100000+i)))});
assert.equal(JSON.parse(localListingSpec(many).input).context.referenceHints.length,12,'Do not send a giant reference dictionary');
console.log('OEM guidance: brand families, supplier distinction, unknown fallback, exact readings, bounded model hints and no inferred vehicles passed.');

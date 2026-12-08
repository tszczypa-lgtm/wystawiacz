import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const context=vm.createContext({window:{}});
vm.runInContext(readFileSync(new URL('../public/wystawiacz-beta/label-ocr.js',import.meta.url),'utf8'),context);
const {combine,chooseOEM}=context.window.LabelOCR;
const number=(number,kind='oem',legibility='clear',lineIndex=0)=>({number,kind,legibility,lineIndex});
const photo=(name,lines,numbers,fingerprint=name)=>({name,fingerprint,data:{lines,numbers,warnings:[]}});
const pick=reads=>chooseOEM(combine(reads));
const permutations=items=>items.length?items.flatMap((item,i)=>permutations(items.filter((_,j)=>i!==j)).map(rest=>[item,...rest])):[[]];

// Several independently clear OEM readings must still yield one stable reference.
const multiple=[
  photo('c.jpg',['OEM: 900003'],[number('900003')]),
  photo('b.jpg',['OEM: 900002'],[number('900002')]),
  photo('a.jpg',['OEM: 900001'],[number('900001')])
];
for(const reads of permutations(multiple))assert.equal(pick(reads).number,'900001');
const repeated=[...multiple,photo('b-close.jpg',['OEM: 900002'],[number('900002')])];
assert.equal(pick(repeated).number,'900002','Clear independent photo frequency breaks equal provenance ties');

// A positively labelled OEM outranks more frequent but unlabelled classifications.
const priority=[photo('oem.jpg',['OEM No: 900003'],[number('900003')]),
  photo('x.jpg',['900001'],[number('900001')]),photo('y.jpg',['900001'],[number('900001')])];
assert.equal(pick(priority).number,'900003');
const unknown=[photo('clear.jpg',['OEM: 900002'],[number('900002')]),
  photo('other.jpg',['900002'],[number('900002','unknown')])];
for(const reads of permutations(unknown)) {
  const combined=combine(reads),candidate=combined.numbers[0];
  assert.equal(candidate.kind,'oem','Unknown must not downgrade independently clear OEM evidence');
  assert.equal(candidate.photoName,'clear.jpg','Preview provenance must point to the OEM label, not the unknown reading');
  assert.equal(candidate.evidence.length,2);
  assert.equal(chooseOEM(combined).number,'900002');
}
const old=combine(unknown);old.numbers[0].kind='unknown';
assert.equal(chooseOEM(old).number,'900002','Old downgraded aggregates are reconstructed from saved photo labels');
const unknownFrequency=[...multiple,photo('unknown-a.jpg',['900003'],[number('900003','unknown')]),photo('unknown-b.jpg',['900003'],[number('900003','unknown')])];
assert.equal(pick(unknownFrequency).number,'900001','Unknown sightings cannot inflate clear OEM frequency');
const duplicates=[...multiple,photo('alias.jpg',['OEM: 900003'],[number('900003')],'c.jpg')];
assert.equal(pick(duplicates).number,'900001','The same photo bytes under another name are not independent corroboration');

// Positive supplier/serial evidence is not an unknown vote and must veto autofill.
for(const conflicting of [
  photo('supplier.jpg',['900002'],[number('900002','supplier')]),
  photo('supplier-label.jpg',['Supplier No: 900002'],[number('900002')]),
  photo('serial.jpg',['S/N: 900002'],[number('900002')]),
  photo('serial-long.jpg',['SERIAL NUMBER: 900002'],[number('900002')])
]) {
  for(const reads of permutations([unknown[0],conflicting]))assert.equal(pick(reads),null);
}
assert.equal(pick([photo('supplier-only.jpg',['0261201110'],[number('0261201110','supplier')])]),null);
assert.equal(pick([photo('serial-only.jpg',['S/N: 900002'],[number('900002')])]),null);
assert.equal(pick([photo('unknown-only.jpg',['OEM: 900002'],[number('900002','unknown')])]),null,'An unknown classification is still review-only');
assert.equal(pick([photo('blurred.jpg',['OEM: 900002'],[number('900002','oem','uncertain')])]),null);
assert.equal(pick([photo('mismatch.jpg',['OEM: 900003'],[number('900002')])]),null,'Unsupported source lines cannot be auto-filled');
const legacyNumber={number:'900002',kind:'oem',legibility:'clear'};
assert.equal(pick([photo('old.jpg',[],[legacyNumber])]).number,'900002','Legacy clear OEM without lineIndex remains eligible even with an empty lines array');
assert.equal(chooseOEM({numbers:[legacyNumber]}).number,'900002','Legacy number-only results remain eligible');
assert.equal(pick([photo('old.jpg',['OEM: 900003'],[legacyNumber])]).number,'900002','Absent lineIndex is not an explicit contradicted source claim');
for(const lineIndex of [null,-1,99,0.5,'0'])assert.equal(pick([photo('invalid.jpg',['OEM: 900002'],[{...legacyNumber,lineIndex}])]),null,'Explicit invalid lineIndex is review-only');
assert.equal(pick([photo('explicit-empty.jpg',[],[{...legacyNumber,lineIndex:0}])]),null,'Explicit source claims still need their referenced line');
assert.equal(pick([photo('two-labels.jpg',['S/N: 900002; OEM: 900003'],[number('900002'),number('900003')])]).number,'900003','Serial classification must be associated with its number, not every number in a row');

// Same-number spacing variants merge without losing the strongest visible spelling.
const variants=[photo('oem.jpg',['OEM: 90 0002'],[number('90 0002')]),photo('unknown.jpg',['900002'],[number('900002','unknown')])];
assert.equal(combine(variants).numbers.length,1);assert.equal(pick(variants).number,'90 0002');
const before=JSON.stringify(repeated),data=combine(repeated),dataBefore=JSON.stringify(data);
const ordered=combine([photo('order.jpg',['900001','900002'],[number('900001','unknown','uncertain'),number('900002','oem','clear',1)])]);
assert.equal(ordered.numbers[0].number,'900002','Clear OEM appears before uncertain candidates in the manual chooser');
assert.equal(chooseOEM(data,'MANUAL-123'),null,'Manual entries must never be replaced by automatic selection');
chooseOEM(data);assert.equal(JSON.stringify(data),dataBefore);assert.equal(JSON.stringify(repeated),before,'Ranking does not mutate cached or manual data');
console.log('PASS label OCR: multiple clear OEM candidates, deterministic provenance/frequency ties, OEM+unknown recovery, per-photo evidence, supplier/serial veto, uncertain review-only, duplicate fingerprints and manual-number protection. No network calls.');

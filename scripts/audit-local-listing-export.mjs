import {readFileSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import ts from 'typescript';

const [inputFile,reportFile]=process.argv.slice(2);
if(!inputFile)throw Error('Usage: node scripts/audit-local-listing-export.mjs input.json [report.md]');
const native=createRequire(import.meta.url),cache=new Map();
function load(file){
 if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 new Function('require','module','exports',ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(name=>name.startsWith('.')?load(path.resolve(path.dirname(file),name+'.ts')):native(name),module,module.exports);
 return module.exports;
}
const root=fileURLToPath(new URL('../',import.meta.url));
const {localResearchNumbers}=load(path.join(root,'lib/local-catalog.ts'));
const {listingReference}=load(path.join(root,'lib/local-listing-text.ts'));
const session=JSON.parse(readFileSync(inputFile,'utf8'));
if(!Array.isArray(session.products))throw Error('Export has no products array');
const counts=new Map(),rows=[];
const fold=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/ł/g,'l');
for(const [index,product]of session.products.entries()){
 const proposal=product.betaAIProposal||{},labels=product.betaLabelOCR?.numbers||[],flags=[];
 const add=message=>{flags.push(message);counts.set(message,(counts.get(message)||0)+1);};
 const candidates=localResearchNumbers('',labels);
 if(!proposal.partName)add('Brak rozpoznanej nazwy czesci.');
 if(!proposal.application)add('Brak modelu w wyniku. Nie wolno uzupelniac go z samego prefiksu OEM.');
 if(!product.categoryId)add('Brak kategorii Allegro.');
 if(/^czesc\s+\d/i.test(fold(product.title)))add('Zostal zastepczy tytul Czesc N.');
 if(product.enteredPartNumber&&!listingReference(product.enteredPartNumber))add('Wpisane oznaczenie nie przechodzi filtra referencji: data, krotki kod lub sklejone dane.');
 if(product.enteredPartNumber&&candidates.length&&fold(candidates[0])!==fold(product.enteredPartNumber))add('Ponownie porownac wybor numeru z pelnymi referencjami na etykiecie. Ranking nie jest potwierdzeniem OEM.');
 if(/\b(?:screw|control unit|engine control|ventilator|ventilatore)\b/i.test(proposal.partName||''))add('Obce lub blednie przetlumaczone slowa w nazwie.');
 if(/^(?:Fiat|Peugeot|Citroen|Ford|Toyota)\s+\d$/i.test(proposal.application||''))add('Podejrzany model: pojedyncza cyfra mogla pochodzic z pojemnosci silnika.');
 if(proposal.application&&fold(product.title).split(fold(proposal.application)).length>2)add('Model powtorzony w tytule.');
 if(/duze dane/.test(product.betaAIError?.message||'')||(proposal.warnings||[]).some(w=>/duze dane/.test(w)))add('Analize lub ponowienie po kategorii zablokowal rozmiar danych.');
 if(product.betaAIError&&product.betaAIResult?.includes('blad'))add('Aktualny status pokazuje blad; zapisano szczegoly techniczne.');
 if(!product.betaAIResearch)add('Eksport nie zawiera tytulow i opisow zrodel wyszukiwania. Nie da sie z niego odtworzyc, co model otrzymal z internetu.');
 const description=String(product.descriptionText||'').replace(/\s+/g,' ').slice(0,400);
 rows.push(`## ${index+1}. ${String(product.title||'Bez tytulu').replace(/\n/g,' ')}\n`+
  `Numer w formularzu: ${product.enteredPartNumber||'(pusty)'}\n\n`+
  `Nazwa: ${proposal.partName||'(brak)'}; model: ${proposal.application||'(brak)'}; kategoria: ${product.categoryId||'(brak)'}.\n\n`+
  `Pelne kandydaty do ponownego wyszukania: ${candidates.slice(0,4).join(' | ')||'(brak czytelnej referencji)'}.\n\n`+
  `Opis (fragment): ${description||'(pusty)'}.\n\n`+
  flags.map(flag=>'- '+flag).join('\n'));
}
const report=`# Audyt eksportu lokalnego AI\n\nSprawdzono ${rows.length} aukcji, bez zmieniania pliku zrodlowego i bez wywolywania platnego AI lub wyszukiwarki.\n\n`+
 `To audyt zapisanych danych, nie potwierdzenie zgodnosci katalogowej kazdego egzemplarza. Brak zapisanych zrodel uniemozliwia uczciwe odtworzenie ich tresci.\n\n`+
 `## Zestawienie\n${[...counts].map(([message,count])=>'- '+count+': '+message).join('\n')}\n\n`+rows.join('\n\n')+'\n';
if(reportFile)writeFileSync(reportFile,report,'utf8');else process.stdout.write(report);
console.error(JSON.stringify({auctions:rows.length,findings:Object.fromEntries(counts)}));

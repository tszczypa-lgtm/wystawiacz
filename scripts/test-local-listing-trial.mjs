import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import ts from 'typescript';
import {analyzeDraft,draftRemote} from '../public/local-draft-worker.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),native=createRequire(import.meta.url),cache=new Map();
function load(file){if(cache.has(file))return cache.get(file).exports;const module={exports:{}};cache.set(file,module);new Function('require','module','exports',ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(name=>name.startsWith('.')?load(path.resolve(path.dirname(file),name+'.ts')):native(name),module,module.exports);return module.exports;}
const {localListingInput,localListingResult,localListingSpec}=load(path.join(root,'lib/local-listing.ts'));
const {researchLocalCatalog,localResearchNumbers}=load(path.join(root,'lib/local-catalog.ts'));
assert.deepEqual(localResearchNumbers('',[{number:'10145177',kind:'oem',legibility:'clear'},{number:'HK83-14D618-BB',kind:'unknown',legibility:'clear'},{number:'14C064 BB',kind:'unknown',legibility:'clear'}]).slice(0,2),['HK83-14D618-BB','10145177'],'Research likely manufacturer codes before generic markings; this is not OEM confirmation');
const catalogId='12345678-1234-1234-1234-123456789abc',catalogCalls=[];
const catalog=await researchLocalCatalog('catalog-owner',['169102698R'],async route=>{catalogCalls.push(route);return {products:[{id:catalogId,name:'Sterownik silnika 169102698R'},{id:'22345678-1234-1234-1234-123456789abc',name:'Zly numer 169102698R1'}]};});
assert.equal(catalog.status,'ready');assert.equal(catalog.sources.length,1);assert.equal(catalog.sources[0].id,catalogId);assert.match(catalogCalls[0],/^\/api\/catalog-products\?number=169102698R$/);
assert.equal((await researchLocalCatalog('catalog-owner',['169102698R'],async()=>{throw Error('cache miss');})).status,'ready');
const {handleLocalDraftAI}=load(path.join(root,'lib/local-draft-ai.ts'));
const input=localListingInput({payload:{comment:'Sterownik silnika, uzywany, cena 200 PLN, polka A3',context:{vehicles:[{id:'one',full:'Car WVWZZZ1KZAW000001'}],categories:[{id:'123',name:'Sterowniki'}],parameters:[{id:'side',name:'Strona',type:'dictionary',dictionary:[{id:'left',value:'lewa'}]}],current:{},memory:{permanent:'Krotko.'},OPENAI_API_KEY:'never-forward'}},labels:[{number:'169102698R',kind:'oem',legibility:'clear',lines:['169102698R']},{number:'0261 S16 707',kind:'supplier',legibility:'clear',lines:['0261 S16 707']}]});
const proposal={title:'Sterownik silnika 169102698R',partName:'Sterownik silnika',partNumber:'169102698R',description:'Sterownik silnika.',side:null,conditionNotes:'uzywany',pricePLN:'200',location:'A3',vehicleId:'one',categoryId:'123',additionalNumbers:['0261 S16 707','invented'],parameters:[{id:'side',valueIds:['left'],values:[]},{id:'bad',valueIds:['x'],values:[]}],evidence:['title','partName','partNumber','description'].map(field=>({field,source:'label',detail:'169102698R'})).concat(['conditionNotes','pricePLN','location'].map(field=>({field,source:'comment',detail:input.input.comment})),[{field:'vehicleId',source:'vehicle',detail:'one'},{field:'categoryId',source:'current',detail:'123'}]),warnings:[],questions:[]};
const result=localListingResult(proposal,input);
const generic=localListingInput({payload:{comment:'Brak informacji o czesci.',context:{current:{title:'Czesc 66'}}},labels:[]});
assert.equal(generic.input.context.current.title,'','Do not teach the model a placeholder title');
const sparse={...proposal,title:'Czesc 66',description:null,evidence:proposal.evidence.filter(e=>e.field!=='description')};
const repaired=localListingResult(sparse,input);
assert.equal(repaired.proposal.title,proposal.title);
assert.match(repaired.proposal.description,/Sterownik silnika/);
assert.match(repaired.proposal.description,/169102698R/);
assert.match(repaired.proposal.description,/0261 S16 707/);
assert.equal(repaired.incomplete,false);
const omitted=localListingResult({...sparse,evidence:proposal.evidence.filter(e=>!['partName','title','description'].includes(e.field))},input);
assert.equal(omitted.proposal.partName,'Sterownik silnika');assert.match(omitted.proposal.description,/Sterownik silnika/);
assert.equal(localListingResult({...sparse,partName:'Pompa paliwa',evidence:[]},input).proposal.partName,null,'Do not infer a different name from codes or absent evidence');
const noName=localListingResult({...proposal,title:'Czesc 66',partName:null,description:null},generic);
assert.equal(noName.proposal.title,null);assert.equal(noName.proposal.description,null);assert.equal(noName.incomplete,true);
const classified=localListingInput({payload:{comment:'Sprawdz etykiete.',context:{}},labels:[{number:'0261 S16 707',kind:'oem',legibility:'clear'}]});
assert.equal(classified.labels[0].kind,'supplier','Known Bosch supplier format must not masquerade as vehicle OEM');
const subaru=localListingInput({payload:{comment:'Sprawdz etykiete.',context:{current:{title:'150800 - Czesc uzywana'}}},labels:[{number:'150800',kind:'oem',legibility:'clear'},{number:'150800-3650',kind:'supplier',legibility:'clear'},{number:'3650',kind:'unknown',legibility:'clear'},{number:'98221SG230',kind:'unknown',legibility:'clear'}]});
assert.equal(subaru.input.context.current.title,'','Condition plus number is not a part name');
const genericResult=localListingResult({...proposal,title:'150800 - Czesc uzywana',partName:'Czesc uzywana',partNumber:'150800',description:'Czesc uzywana. Stan do sprawdzenia.',additionalNumbers:['150800-3650','3650'],evidence:['title','partName','partNumber','description'].map(field=>({field,source:'label',detail:'150800'}))},subaru);
assert.equal(genericResult.proposal.title,null);assert.equal(genericResult.proposal.partName,null);assert.equal(genericResult.proposal.description,null);assert.equal(genericResult.proposal.partNumber,null);assert.equal(genericResult.incomplete,true);assert.deepEqual(genericResult.proposal.additionalNumbers,['150800-3650']);
assert.deepEqual(localResearchNumbers('150800',subaru.labels).slice(0,2),['98221SG230','150800-3650'],'Search full manufacturer reference, never its partial prefix');
assert.equal(JSON.parse(localListingSpec(subaru).input).labels.find(item=>item.number==='150800').fragment,true);
const sourced={...input,catalog};const catalogProposal={...proposal,evidence:proposal.evidence.map(e=>e.field==='title'?{...e,source:'catalog',detail:catalogId}:e)};
assert.equal(localListingResult(catalogProposal,sourced).proposal.title,proposal.title);
assert.equal(localListingResult({...catalogProposal,title:'Invented title',partName:null,evidence:catalogProposal.evidence.map(e=>e.field==='title'?{...e,detail:'invented-source'}:e)},sourced).proposal.title,proposal.title,'Untrusted title rejected; reconstruct only the known physical part name');
const suppliedURL={...catalogProposal,evidence:catalogProposal.evidence.map(e=>e.field==='title'?{...e,detail:catalog.sources[0].url}:e)};
assert.equal(localListingResult(suppliedURL,sourced).proposal.title,proposal.title,'Accept an exact provided source URL, not only an internal ID');
const fiat=localListingInput({payload:{comment:'Sprawdz sfotografowana czesc.',useWeb:true,context:{current:{title:'Czesc 78 52143167',partNumber:'52143167'}}},labels:[{number:'52143167',kind:'unknown',legibility:'clear',lines:['52143167']}]});
assert.equal(localResearchNumbers('',[{number:'500L 95HP MT EU6 D LIGHT',kind:'unknown',legibility:'clear'},...fiat.labels])[0],'52143167','Prefer likely full manufacturer reference over the vehicle specification line');
fiat.web={status:'ready',sources:[{id:'web-1',title:'Tuning file 52143167 MJD 9DF.X3',number:'52143167',url:'https://files.example/52143167'},{id:'web-2',title:'Sterownik silnika ECU 52143167 MJD 9DF.X3',number:'52143167',url:'https://parts.example/52143167'}]};
const emptyModel={...proposal,title:null,partName:null,partNumber:null,description:null,evidence:[],warnings:['Numer wystepuje w pliku kalibracji.']};
const mixed=localListingInput({payload:{comment:'Sprawdz sfotografowana czesc.',context:{}},labels:[{number:'9801916680',kind:'unknown',legibility:'clear'},{number:'0-1801095-5',kind:'unknown',legibility:'clear'}]});
mixed.web={status:'ready',sources:[{id:'main',number:'9801916680',title:'Fan speed control unit Peugeot 3008 9801916680',url:'https://parts.example/main'},{id:'connector',number:'0-1801095-5',title:'Engine control unit connector 0-1801095-5',url:'https://parts.example/connector'}]};
assert.equal(localListingResult(emptyModel,mixed).proposal.partName,'Sterownik wentylatora','A connector reference must not veto the main physical part identity');
const snippet=localListingInput({payload:{comment:'Sprawdz sfotografowana czesc.',context:{}},labels:[{number:'J8A2-14D618-CC',kind:'unknown',legibility:'clear'}]});
snippet.web={status:'ready',sources:[{id:'door',number:'J8A2-14D618-CC',title:'Door control module J8A2-14D618-CC',excerpt:'Range Rover Velar L560',url:'https://parts.example/door'}]};
const snippetResult=localListingResult({...emptyModel,application:'Range Rover Velar L560'},snippet);
assert.equal(snippetResult.proposal.application,'Range Rover Velar L560','A model literally supplied in a search excerpt is as valid as one supplied in its title');
assert.equal(snippetResult.proposal.title,'Sterownik drzwi Range Rover Velar L560 J8A2-14D618-CC');
const duplicated={...snippet,web:{status:'ready',sources:[{id:'pdc',number:'J8A2-14D618-CC',title:'Czujnik PDC Skoda Octavia I J8A2-14D618-CC',url:'https://parts.example/pdc'}]}};
const cleanTitle=localListingResult({...emptyModel,partName:'Czujnik PDC Skoda Octavia I',application:'Skoda Octavia I',evidence:[{field:'partName',source:'catalog',detail:'pdc'}]},duplicated);
assert.equal(cleanTitle.proposal.title,'Czujnik PDC Skoda Octavia I J8A2-14D618-CC','Do not duplicate the application already included by a small model in partName');
assert.equal(listingPartNameForTest(),null);
function listingPartNameForTest(){return load(path.join(root,'lib/local-listing-text.ts')).listingPartName('Screw Piaggio',['Screw Piaggio 672380'],'',true);}
const decimal={...snippet,web:{status:'ready',sources:[{...snippet.web.sources[0],title:'Sterownik silnika Fiat 1.2 51994073',excerpt:''}]},labels:[{number:'51994073',kind:'unknown',legibility:'clear',lines:[]}]};
decimal.web.sources[0].number='51994073';
assert.equal(localListingResult(emptyModel,decimal).proposal.application,null,'Fiat 1.2 is an engine size, never the fictitious model Fiat 1');
assert.equal(localResearchNumbers('22.02.19',[{number:'22.02.19',kind:'unknown',legibility:'clear'},{number:'C74781-102',kind:'unknown',legibility:'clear'}])[0],'C74781-102','Never research a production date as the OEM');
assert.equal(localResearchNumbers('181024',[{number:'181024',kind:'unknown',legibility:'clear'},{number:'98249153DX',kind:'unknown',legibility:'clear'}])[0],'98249153DX','A complete manufacturer reference outranks an unexplained short marking');
assert.equal(localResearchNumbers('116RAI-000029',[{number:'116RAI-000029',kind:'unknown',legibility:'clear'},{number:'1365823080',kind:'unknown',legibility:'clear'}])[0],'1365823080','Do not search a homologation approval as the part reference');
const largeBody={payload:{comment:'Sterownik silnika.',context:{parameters:Array.from({length:40},(_,i)=>({id:String(i),name:'Parametr',type:'dictionary',dictionary:Array.from({length:300},(_,j)=>({id:String(j),value:'Wartosc '.repeat(15)}))})),current:{}}},labels:[]};
assert.ok(JSON.stringify(largeBody).length>65536);
assert.ok(new TextEncoder().encode(JSON.stringify(localListingInput(largeBody))).byteLength<=28000,'A category with large dictionaries must fit the bounded local task without rejecting the auction');
const joined=localListingInput({payload:{comment:'Sprawdz sfotografowana czesc.',context:{}},labels:[{number:'BC.0114255.A 51933470',kind:'unknown',legibility:'clear',lines:['BC.0114255.A 51933470']},{number:'110 00 6063',kind:'unknown',legibility:'clear'}]});
assert.ok(joined.labels.some(label=>label.number==='51933470'),'Extract a literal full reference printed alongside another field, without guessing or correcting digits');
assert.equal(localResearchNumbers('',joined.labels)[0],'51933470');
const {sourcePartName}=load(path.join(root,'lib/local-catalog.ts'));
assert.equal(sourcePartName({title:'Control unit for tailgate C74781-102 Range Rover Velar L560'}),'Sterownik klapy bagażnika');
assert.equal(sourcePartName({title:'Accelerator pedal Toyota Yaris 78110-K0030'}),'Pedał gazu');
assert.equal(sourcePartName({title:'INTERIOR LIGHTING UNIT 9828517980'}),'Moduł oświetlenia wnętrza');
const vag=localListingInput({payload:{comment:'Sprawdz czesc.',context:{}},labels:[{number:'5Q0 959 593 F',kind:'unknown',legibility:'clear'},{number:'5Q0 959 593 F 001',kind:'unknown',legibility:'clear'}]});
assert.equal(localResearchNumbers('',vag.labels)[0],'5Q0 959 593 F','A full structured reference is not a fragment merely because OCR also returned it with a trailing field');
const fiatResult=localListingResult(emptyModel,fiat);
assert.equal(fiatResult.proposal.title,'Sterownik silnika 52143167');assert.match(fiatResult.proposal.description,/52143167/);assert.equal(fiatResult.incomplete,false);
const fiatCar={...fiat,web:{status:'ready',sources:[{...fiat.web.sources[1],title:'Sterownik silnika Fiat 500L 52143167 MJD 9DF.X3'}]}};
const carResult=localListingResult(emptyModel,fiatCar);
assert.equal(carResult.proposal.application,'Fiat 500L');assert.equal(carResult.proposal.title,'Sterownik silnika Fiat 500L 52143167');assert.match(carResult.proposal.description,/Model: Fiat 500L/);assert.equal(carResult.proposal.vehicleId,null,'Internet fitment does not select an unrelated donor');
assert.equal(localListingResult(emptyModel,{...fiatCar,web:{status:'ready',sources:[{...fiatCar.web.sources[0],title:'Sterownik silnika Fiat 500 L 52143167'}]}}).proposal.application,'Fiat 500L','Do not truncate the L suffix from the model');
const negativeInput=localListingInput({payload:{comment:'Nie pasuje do Fiat 500L.',context:{}},labels:[]});
assert.equal(localListingResult({...emptyModel,application:'Fiat 500L'},negativeInput).proposal.application,null,'Negative compatibility is not confirmation');
const badCar=localListingResult({...emptyModel,application:'Opel Astra',title:'Sterownik Opel Astra',description:'Pasuje do Opel Astra'},fiatCar);
assert.equal(badCar.proposal.application,'Fiat 500L');assert.equal(badCar.proposal.title,'Sterownik silnika Fiat 500L 52143167');assert.equal(badCar.proposal.description.includes('Opel'),false,'Reject unsupported model in title and description');
const suppliedModel=localListingResult({...emptyModel,application:'Fiat Panda'}, {...fiat,web:{status:'ready',sources:[{...fiat.web.sources[1],title:'Sterownik silnika Fiat Panda 52143167'}]}});
assert.equal(suppliedModel.proposal.title,'Sterownik silnika Fiat Panda 52143167','Text model can supply a word-named model, but must quote an exact source');
const donorInput=localListingInput({payload:{comment:'Sterownik silnika.',context:{selectedVehicleId:'donor',vehicles:[{id:'donor',manufacturer:'Volkswagen',short:'Golf',full:'Volkswagen Golf'}]}},labels:[{number:'52143167',kind:'unknown',legibility:'clear'}]});
const donorResult=localListingResult({...emptyModel,partName:'Sterownik silnika',partNumber:'52143167'},donorInput);
assert.equal(donorResult.proposal.application,'Volkswagen Golf');assert.match(donorResult.proposal.description,/Samochód dawca: Volkswagen Golf/);assert.doesNotMatch(donorResult.proposal.description,/Zastosowanie/,'Donor identity is not a universal compatibility claim');
const english=localListingResult({...emptyModel,title:'Engine control unit Fiat 500L 52143167',partName:'Engine control unit Magneti Marelli',description:'This unit is compatible with cars worldwide.',application:'Fiat 500L',evidence:['title','partName','description'].map(field=>({field,source:'catalog',detail:'web-2'}))},fiatCar);
assert.equal(english.proposal.title,'Sterownik silnika Fiat 500L 52143167');assert.match(english.proposal.description,/Sterownik silnika/);assert.doesNotMatch(english.proposal.description,/Magneti Marelli|worldwide|This unit|wedlug zrodla|wg zrodla|odczytane/,'Manufacturer cannot be copied from an unsupported model assertion');
const concise=localListingResult({...emptyModel,partName:'Sterownik silnika',description:'Sterownik silnika. '.repeat(200),evidence:[{field:'partName',source:'catalog',detail:'web-2'},{field:'description',source:'catalog',detail:'web-2'}]},fiatCar);
assert.ok(concise.proposal.description.length<600,'Do not pass an article-length generated listing');
const translatedParts=[
 ['JPLA-19E110-BB','Opcja USB w konsoli sterującej','Gniazdo port USB Jaguar XE JPLA-19E110-BB','Gniazdo USB'],
 ['5Q0959407G','Motor okna','Window regulator motor 5Q0959407G','Silnik podnośnika szyby'],
 ['52128723','Sensor czujnika miejscowego przeszkod','Jeep Renegade blind spot sensor 52128723','Czujnik martwego pola'],
 ['HK83-14D619-BB','Moduł sterujący drzwiami prawym tylnym','Door control module HK83-14D619-BB','Sterownik drzwi'],
 ['88035FJ120','KEYLESS CONTROL UNIT','Keyless control unit Subaru XV 88035FJ120','Sterownik systemu bezkluczykowego'],
 ['30919AE440','Skrzynia biegów CVT','Transmission control unit CVT Subaru 30919AE440','Sterownik skrzyni biegów'],
 ['132700-0030','Glow plug','Glow plug control module Subaru 132700-0030','Sterownik świec żarowych'],
];
for(const [number,badName,title,expected]of translatedParts){
 const fixture=localListingInput({payload:{comment:'Sprawdz sfotografowana czesc.',context:{}},labels:[{number,kind:'oem',legibility:'clear'}]});
 fixture.web={status:'ready',sources:[{id:'web-1',url:'https://parts.example/item',number,title}]};
 const actual=localListingResult({...emptyModel,partName:badName,partNumber:number,title:badName+' '+number,description:'Wzorzec z oferty: 100,00 € TTC. Wszystkie dane potwierdzone w web-1. Dostępny w wersji 1.5 HDI z 2017 r. Zgodny z wszystkimi autami.',evidence:['partName','title','description','partNumber'].map(field=>({field,source:'catalog',detail:'web-1'}))},fixture);
 assert.equal(actual.proposal.partName,expected);assert.match(actual.proposal.title,new RegExp(expected));
 assert.ok(actual.proposal.description.includes(number));assert.doesNotMatch(actual.proposal.description,/100,00|TTC|web-1|HDI|2017|wszystkimi|Wzorzec/);
}
const office=localListingInput({payload:{comment:'Sprawdz sfotografowana czesc.',context:{}},labels:[{number:'55281054',kind:'oem',legibility:'clear'}]});
office.web={status:'ready',sources:[{id:'web-1',url:'https://office.example/item',number:'55281054',title:'Zszywacz Leitz NeXXt WOW Mini 55281054'}]};
const stapler=localListingResult({...emptyModel,partName:'Zszywacz Leitz NeXXt WOW Mini',title:'Zszywacz Leitz 55281054',description:'Zszywacz.',evidence:['partName','title','description'].map(field=>({field,source:'catalog',detail:'web-1'}))},office);
assert.equal(stapler.proposal.partName,null);assert.equal(stapler.proposal.title,null);assert.equal(stapler.proposal.description,null);assert.equal(JSON.parse(localListingSpec(office).input).web.sources.length,0,'Do not feed non-automotive code collisions to the text model');
const {listingReference}=load(path.join(root,'lib/local-listing-text.ts'));
const {listingPartName}=load(path.join(root,'lib/local-listing-text.ts'));
assert.equal(listingPartName('Uchwyt alternatora',['Alternator mounting bracket 12345678'],'',true),'Uchwyt alternatora','A Polish translation can be grounded in a real English source without literal word overlap');
assert.equal(listingPartName('Uchwyt alternatora',[],'',true),null,'No source still means no invented translated identity');
assert.equal(listingPartName('Moduł sterujący ventilatorem',['Centralina ventola 9801916680'],'',true),'Sterownik wentylatora','Normalize a cited model translation even when the foreign source wording is outside the phrase table');
assert.equal(listingPartName('Sterownik silnika',['Engine control unit 12345678','Airbag control unit 12345678'],'',true),null,'A translation must not silently resolve contradictory specific source identities');
for(const fixture of [
 {number:'9801916680',name:'Moduł sterujący ventilatorem',sources:[{title:'Relais Peugeot 3008 9801916680'},{title:'Boitier relais ventilateur 9801916680'}],expected:'Sterownik wentylatora'},
 {number:'9823457080',name:'Moduł elektroniczny',sources:[{title:'Center console Peugeot 2008 9823457080'},{title:'Airco bedieningspaneel Peugeot 208 9823457080 9823457180'}],expected:'Panel klimatyzacji'},
 {number:'52121648',name:'Moduł elektroniczny',sources:[{title:'Controller 52121648 BC.0177253.A Lancia FPT',excerpt:'Part name: Engine control unit, computer – ECU'},{title:'Lancia Ypsilon 1.2 engine control unit 52121648'}],expected:'Sterownik silnika',car:'Lancia Ypsilon'},
]){
 const payload=localListingInput({payload:{comment:'Sprawdz sfotografowana czesc.',context:{}},labels:[{number:fixture.number,kind:'oem',legibility:'clear'}]});
 payload.web={status:'ready',sources:fixture.sources.map((s,i)=>({...s,id:'web-'+i,number:fixture.number,url:'https://parts.example/'+i}))};
 const value=localListingResult({...emptyModel,partName:fixture.name,evidence:[{field:'partName',source:'catalog',detail:'web-0'}]},payload);
 assert.equal(value.proposal.partName,fixture.expected);assert.ok(value.proposal.title.includes(fixture.expected));assert.ok(value.proposal.description.includes(fixture.number));assert.equal(value.incomplete,false);
 if(fixture.car)assert.equal(value.proposal.application,fixture.car,'A word-named Lancia model is not silently discarded');
 assert.doesNotMatch(value.proposal.title,/ventilator|center console|moduł elektroniczny/i);
}
assert.equal(listingPartName('NSO 6004K',['NSO 6004K 0439308'],''),null,'A code is not a part name');
assert.equal(listingPartName('07S VW AG',['07S VW AG'],''),null,'A marking plus brand is not a part name');
for(const number of ['20220716','02.12.15','12Volt','00','10R-03 7831','FP6 12V','BOSCH 085 Made in Germany 3158 2197 785'])assert.equal(listingReference(number),false,number);
for(const number of ['0 263 014 166','169102698R','A2C15940004','150800-3650'])assert.equal(listingReference(number),true,number);
const styledInput=localListingInput({payload:{comment:'Sterownik.',context:{categoryId:'123',memory:{permanent:'Krótkie opisy po polsku.',currentOrdinal:3,styleExamples:[{id:'100',categoryId:'123',title:'Wzorzec tytułu',description:'**{{TYTUL}}**\n\nKrótki opis.'},{id:'101',categoryId:'123',title:'Wzorzec drugi',description:'Oznaczenia: ...'}],sessionExamples:[{ordinal:2,categoryId:'123',title:'Zapisana aukcja',description:'**{{CZESC}}**\n\nKrótka treść ze znakami polskimi.'}]}}},labels:[]});
assert.equal(styledInput.input.context.memory.styleExamples.length,2);assert.equal(styledInput.input.context.memory.sessionExamples.length,1);assert.match(styledInput.input.context.memory.sessionExamples[0].description,/Krótka treść/);assert.match(localListingSpec(styledInput).instructions,/MUSZA byc po polsku/);assert.match(localListingSpec(styledInput).instructions,/Tylko do stylu|TYLKO do stylu/);
const fileCar=localListingResult({...emptyModel,application:'Fiat 500L'},{...fiat,web:{status:'ready',sources:[{...fiat.web.sources[0],title:'Tuning file Fiat 500L 52143167'}]}});
assert.equal(fileCar.proposal.application,null,'Firmware result alone does not establish physical fitment');
const longName=localListingResult({...emptyModel,partName:'Bardzo dluga potwierdzona nazwa sterownika silnika z dodatkowym wyposazeniem',evidence:[{field:'partName',source:'comment',detail:'nazwa'}]},fiatCar);
assert.ok(longName.proposal.title.length<=75);assert.ok(longName.proposal.title.endsWith('Fiat 500L 52143167'),'Keep full model and OEM, do not truncate the number');
const onlyFile=localListingResult(emptyModel,{...fiat,web:{status:'ready',sources:[fiat.web.sources[0]]}});
assert.equal(onlyFile.proposal.title,null,'A calibration file alone cannot prove the physical part type');
const conflicting=localListingResult(emptyModel,{...fiat,web:{status:'ready',sources:[...fiat.web.sources,{id:'web-3',title:'Sterownik poduszek airbag control unit 52143167',number:'52143167',url:'https://parts.example/conflict'}]}});
assert.equal(conflicting.proposal.partName,null,'Do not silently resolve conflicting physical part types');
assert.match(localListingSpec(sourced).instructions,/catalog.sources/);
const webSource={id:'web-1',url:'https://parts.example/renault',number:'169102698R',title:'Sterownik silnika 169102698R',provider:'web'};
const webInput={...input,web:{status:'ready',sources:[webSource]}};
const webProposal={...proposal,evidence:proposal.evidence.map(e=>e.field==='title'?{...e,source:'catalog',detail:'web-1'}:e)};
assert.equal(localListingResult(webProposal,webInput).proposal.title,proposal.title);
assert.deepEqual(localListingResult(webProposal,webInput).sources,[webSource.url]);
const recovered=localListingResult({...webProposal,partNumber:null},webInput);
assert.equal(recovered.proposal.partNumber,'169102698R','A unique exact internet/OCR match may recover an omitted number, not invent it');
const ambiguous=localListingResult({...proposal,partNumber:null},{...input,catalog:{status:'ready',sources:[{id:'one',number:'169102698R',title:'part',url:'https://parts.example/one'},{id:'two',number:'OTHER123',title:'part',url:'https://parts.example/two'}]},labels:[...input.labels,{number:'OTHER123',kind:'unknown',legibility:'clear',lines:['OTHER123']}]});
assert.equal(ambiguous.proposal.partNumber,null);
assert.equal(result.proposal.partNumber,'169102698R');assert.deepEqual(result.proposal.additionalNumbers,['0261 S16 707']);assert.match(result.proposal.description,/0261 S16 707/);assert.equal(result.proposal.pricePLN,'200');assert.equal(result.catalogVerified,false);assert.equal(result.proposal.parameters.length,1);
assert.equal(JSON.stringify(input).includes('never-forward'),false);assert.equal(JSON.stringify(input).includes('WVWZZZ1KZAW000001'),false);
assert.equal(localListingResult({...proposal,partNumber:'invented'},input).proposal.partNumber,null);
assert.equal(localListingResult({...proposal,partNumber:'0261 S16 707'},input).proposal.partNumber,null);
assert.equal(localListingResult({...proposal,pricePLN:'900',conditionNotes:'sprawny'},input).proposal.pricePLN,null);
assert.equal(localListingResult({...proposal,pricePLN:'900',conditionNotes:'sprawny'},input).proposal.conditionNotes,null);
assert.equal(localListingResult({...proposal,vehicleId:'other',categoryId:'other'},input).proposal.vehicleId,null);
assert.throws(()=>localListingInput({payload:{comment:'x'},labels:[{number:'dane_1'}]}));
const spec=localListingSpec(input);assert.ok(spec.schema.properties.description);assert.ok(spec.schema.required.includes('application'));assert.match(spec.instructions,/FORMAT TYTULU/);assert.match(spec.instructions,/nie przegladasz WWW/);assert.equal(JSON.parse(spec.input).input,undefined,'Compact task, no duplicated input wrapper');
let lmBody;
const lm=await analyzeDraft({...spec},'text-model','http://127.0.0.1:1235',new AbortController().signal,async(url,options)=>{assert.equal(url,'http://127.0.0.1:1235/v1/chat/completions');lmBody=JSON.parse(options.body);return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(proposal)}}]});});
assert.equal(lm.partNumber,'169102698R');assert.equal(typeof lmBody.messages[1].content,'string');assert.equal(JSON.stringify(lmBody).includes('image_url'),false);assert.equal(lmBody.tools,undefined);
await assert.rejects(()=>draftRemote({server:'https://app.test',token:'secret'},'publish',{},null));
const owner='00000000-0000-4000-8000-000000000001',device='00000000-0000-4000-8000-000000000002',job='00000000-0000-4000-8000-000000000003',lease='00000000-0000-4000-8000-000000000004';
const env={LOCAL_PHOTO_AI_ENABLED:'true',SUPABASE_SERVICE_ROLE_KEY:'server-secret'};const token=`lpa_${device}.${'a'.repeat(64)}`,original=fetch;let args,actionResponse={},webFetches=0,rpcCalls=0;
const req=(route,method='GET',body,worker=false,origin='https://app.test')=>new Request('https://app.test/api/local-photo-ai/draft/'+route,{method,headers:{Authorization:'Bearer '+(worker?token:'user'),'Content-Type':'application/json',...(!worker&&origin?{Origin:origin}:{})},...(body?{body:JSON.stringify(body)}:{})});
globalThis.fetch=async(url,options={})=>{url=new URL(url);if(url.origin==='https://api.search.brave.com'){webFetches++;assert.equal(url.searchParams.get('q'),'"98221SG230"');return Response.json({web:{results:[{title:'Sterownik poduszek 98221SG230',url:'https://parts.example/subaru'}]}});}assert.equal(url.origin,'https://wgshalvkjfefavnbccil.supabase.co','Never calls OpenAI or portals');if(url.pathname==='/auth/v1/user')return Response.json({id:owner,email_confirmed_at:'today'});if(url.pathname.includes('customer_accounts'))return Response.json([{owner_id:owner,suspended:false,access_mode:'free',company:{}}]);if(url.pathname.includes('account_admins'))return Response.json([]);if(/\/workspace_(?:vehicles|sessions)$/.test(url.pathname)){assert.equal(url.searchParams.get('owner_id'),'eq.'+owner);return Response.json(url.pathname.endsWith('workspace_vehicles')?[{id:'library-lancia',payload:{manufacturer:'Lancia',short:'Ypsilon 1.2',full:'PRIVATE VIN MUST NOT REACH MODEL'}}]:[]);}assert.equal(url.pathname,'/rest/v1/rpc/local_draft_queue');rpcCalls++;args=JSON.parse(options.body);return Response.json(typeof actionResponse==='function'?actionResponse(args):actionResponse);};
try{
 assert.equal((await handleLocalDraftAI(req('status'),{})).status,503);
 assert.equal((await handleLocalDraftAI(req('configure','POST',{enabled:true},false,'https://evil.test'),env)).status,403);
 actionResponse={enabled:true};await handleLocalDraftAI(req('configure','POST',{enabled:true,p_owner:'victim'}),env);assert.equal(args.p_owner,owner);assert.deepEqual(args.p_payload,{enabled:true});
 const status=await(await handleLocalDraftAI(req('status'),{...env,BRAVE_SEARCH_API_KEY:'never-return-this-key'})).json();assert.equal(status.webConfigured,true);assert.equal(JSON.stringify(status).includes('never-return-this-key'),false);
 const beforeCheck=rpcCalls;
 assert.equal((await handleLocalDraftAI(req('check-web','POST',{},false,'https://evil.test'),env)).status,403);
 assert.equal((await(await handleLocalDraftAI(req('check-web','POST',{}),env)).json()).webCheck.status,'not_configured');assert.equal(webFetches,0);
 const checked=await(await handleLocalDraftAI(req('check-web','POST',{number:'arbitrary-user-data'}),{...env,BRAVE_SEARCH_API_KEY:'never-return-this-key'})).json();
 assert.equal(checked.webCheck.status,'ready');assert.equal(checked.webCheck.sources[0].number,'98221SG230');assert.equal(webFetches,1);assert.equal(rpcCalls,beforeCheck,'Diagnostic must not enqueue, write or inspect any auction');assert.equal(JSON.stringify(checked).includes('never-return-this-key'),false);
 const catalogBridge=[];let bridgeProductName='Sterownik silnika Lancia Ypsilon 52121648';
 cache.set(path.join(root,'lib/allegro-api.ts'),{exports:{handleAllegroApi:async request=>{
  const url=new URL(request.url);catalogBridge.push(url.pathname);assert.equal(url.origin,'https://app.test');assert.equal(url.pathname,'/api/allegro/catalog-products','The internal bridge must use the real Allegro route prefix');assert.equal(request.headers.get('Authorization'),'Bearer user');
  return Response.json({products:[{id:catalogId,name:bridgeProductName}]});
 }}});
 actionResponse=args=>args.p_action==='status'?{enabled:true,online:true}:{saved:true};
 const enqueue=await handleLocalDraftAI(req('job?id='+job,'POST',{payload:{comment:'Sprawdz czesc.',useWeb:true,context:{}},labels:[{number:'52121648',kind:'oem',legibility:'clear'}]}),env);
 assert.equal(enqueue.status,200);assert.equal(catalogBridge.length,1);assert.equal(args.p_action,'enqueue');assert.equal(args.p_payload.input.catalog.sources[0].title,'Sterownik silnika Lancia Ypsilon 52121648');assert.equal(args.p_payload.input.catalog.status,'ready');
 assert.equal(args.p_payload.input.vehicleLookup.state,'matched','An empty session must still use the account helper library');assert.equal(args.p_payload.input.vehicleLookup.ids[0],'library-lancia');assert.equal(JSON.stringify(args).includes('PRIVATE VIN'),false);
 const largeResponse=await handleLocalDraftAI(req('job?id='+job,'POST',largeBody),env);
 assert.equal(largeResponse.status,200,'Large category dictionaries must pass the request reader, then be reduced before enqueue');
 const localCars=[...Array.from({length:20},(_,i)=>({id:'ford-'+i,manufacturer:'Ford',short:'Transit '+i,full:'Ford Transit'})),{id:'my-lancia',manufacturer:'Lancia',short:'Ypsilon 1.2',full:'Lancia Ypsilon VIN ZLA31200000000001'}];
 const engineBody=(comment,vehicles=localCars,selectedVehicleId='',number='52121648')=>({payload:{comment,useWeb:true,context:{vehicles,selectedVehicleId}},labels:[{number,kind:'oem',legibility:'clear',lines:[number]}]});
 const webEnv={...env,BRAVE_SEARCH_API_KEY:'mock-search-key'},beforeMatchWeb=webFetches;
 assert.equal((await handleLocalDraftAI(req('job?id='+job,'POST',engineBody('Sterownik silnika Lancia Ypsilon.')),webEnv)).status,200);
 const helperMatch=args.p_payload.input;
 assert.equal(helperMatch.vehicleLookup.state,'matched');assert.equal(helperMatch.vehicleLookup.source,'comment');assert.equal(helperMatch.input.context.vehicles[0].id,'my-lancia','Check the full helper list before trimming the model context to 12');assert.equal(helperMatch.web.status,'not_requested');assert.equal(webFetches,beforeMatchWeb,'A list hit plus known part identity must not query Brave');
 const known=localListingResult({...emptyModel,application:'Ford Focus',vehicleId:'my-lancia'},helperMatch);
 assert.equal(known.proposal.application,'Lancia Ypsilon');assert.equal(known.proposal.vehicleId,null);assert.match(known.proposal.description,/Model: Lancia Ypsilon/);assert.doesNotMatch(known.proposal.description,/VIN|Samochód dawca|Ford Focus/);assert.equal(known.proposal.warnings.some(w=>w.startsWith('Wyszukiwanie WWW:')),false,'An intentional skipped search is not an unavailable provider');
 assert.equal(JSON.parse(localListingSpec(helperMatch).input).context.vehicleLookup.application,'Lancia Ypsilon');
 assert.equal((await handleLocalDraftAI(req('job?id='+job,'POST',engineBody('Sprawdz sfotografowana czesc.')),webEnv)).status,200);
 assert.equal(args.p_payload.input.vehicleLookup.source,'catalog');assert.equal(webFetches,beforeMatchWeb,'Model from free catalog checked against the list before paid web fallback');
 const originalBackendFetch=globalThis.fetch;
 globalThis.fetch=async(url,options={})=>{
  const parsed=new URL(url);if(parsed.origin==='https://api.search.brave.com'){
   webFetches++;const query=parsed.searchParams.get('q');assert.ok(['"52121648"','"ABC12345"'].includes(query),'Search contains only the exact part reference, never helper-list VIN or notes');
   const number=query.slice(1,-1);return Response.json({web:{results:[{title:'Sterownik silnika Lancia Ypsilon '+number,url:'https://parts.example/'+number}]}});
  }return originalBackendFetch(url,options);
 };
 const differentCars=[{id:'golf',manufacturer:'VW',short:'Golf VII'},{id:'focus',manufacturer:'Ford',short:'Focus MK3'}];
 assert.equal((await handleLocalDraftAI(req('job?id='+job,'POST',engineBody('VW Golf VII albo Ford Focus MK3.',differentCars)),webEnv)).status,200);
 assert.equal(args.p_payload.input.vehicleLookup.state,'ambiguous');assert.equal(args.p_payload.input.webPurpose,'vehicle_fallback');assert.equal(webFetches,beforeMatchWeb+1,'Ambiguous local data uses the existing internet fallback rather than choosing the first list car');
 assert.equal((await handleLocalDraftAI(req('job?id='+job,'POST',engineBody('Lancia Ypsilon.',differentCars,'golf')),webEnv)).status,200);
 const manualCar=localListingResult({...emptyModel,application:'Lancia Ypsilon'},args.p_payload.input);
 assert.equal(manualCar.proposal.application,'VW Golf VII');assert.equal(manualCar.proposal.vehicleId,'golf');assert.equal(webFetches,beforeMatchWeb+1,'Selected car remains protected and does not trigger a model web search');
 bridgeProductName='Element ABC12345';
 assert.equal((await handleLocalDraftAI(req('job?id='+job,'POST',engineBody('Lancia Ypsilon.',localCars,'','ABC12345')),webEnv)).status,200);
 assert.equal(args.p_payload.input.vehicleLookup.state,'matched');assert.equal(args.p_payload.input.webPurpose,'part_identity');assert.equal(webFetches,beforeMatchWeb+2,'Knowing the model must not disable part identification when the catalog has no part type');
 const disabled=engineBody('Lancia Ypsilon.');disabled.payload.useWeb=false;
 assert.equal((await handleLocalDraftAI(req('job?id='+job,'POST',disabled),webEnv)).status,200);assert.equal(webFetches,beforeMatchWeb+2,'Explicit web=false remains offline');
 globalThis.fetch=originalBackendFetch;
 actionResponse={error:'disabled'};assert.equal((await handleLocalDraftAI(req('claim','POST',{model:'text'},true),env)).status,403);
 actionResponse={job:{id:job,lease,payload:input}};const claim=await(await handleLocalDraftAI(req('claim','POST',{model:'text',owner:'victim'},true),env)).json();assert.ok(claim.job.instructions);assert.equal(claim.job.payload,undefined);assert.equal(args.p_owner,undefined);assert.deepEqual(args.p_payload,{model:'text'});
 actionResponse=value=>value.p_action==='inspect'?{payload:input}:{saved:true};const response=await handleLocalDraftAI(req('finish','POST',{id:job,lease,failed:false,result:proposal},true),env);assert.equal(response.status,200);assert.equal(args.p_payload.result.catalogVerified,false);assert.equal(args.p_payload.result.proposal.partNumber,'169102698R');
 actionResponse={saved:true};await handleLocalDraftAI(req('finish','POST',{id:job,lease,failed:false,result:proposal},true),env);assert.equal(args.p_action,'inspect','Lost acknowledgement is idempotent, not a second inference');
}finally{globalThis.fetch=original;}
console.log('Local full trial: complete proposal schema, exact OCR references, Bosch retention, no invented price/state/IDs, owner scope/opt-in, text-only loopback, no OpenAI/publication, idempotent finish passed.');

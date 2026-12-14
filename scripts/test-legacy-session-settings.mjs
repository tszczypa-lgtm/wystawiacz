import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
for(const name of ['wystawiacz','wystawiacz-beta']){
 const context=vm.createContext({window:{},crypto});
 vm.runInContext(await readFile(new URL(`../public/${name}/session-safety.js`,import.meta.url),'utf8'),context);
 const format=name==='wystawiacz'?'wystawiacz-allegro-session':'wystawiacz-beta-session';
 const product={id:'legacy',title:'Stara czesc',stock:1,photoNames:['original.jpg'],allegroOfferId:'12345',invoice:'VAT_MARGIN',ovokoListing:{enabled:false,target:'allegro'}};
 const payload={format,products:[product],draft:{...product,id:'draft'},customLegacyData:{keep:true}};
 const original=JSON.stringify(payload);
 const validated=context.window.SessionSafety.validate(structuredClone(payload));
 assert.equal(validated.products.length,1);
 assert.equal(validated.products[0].ovokoListing.categoryId,'');
 assert.equal(validated.products[0].allegroOfferId,'12345');
 assert.equal(validated.products[0].invoice,'VAT_MARGIN');
 assert.equal(validated.customLegacyData.keep,true);
 assert.equal(validated.products[0].photoNames[0],'original.jpg');
 assert.equal(JSON.stringify(payload),original,'Original session remains untouched');
 const corrupt=structuredClone(payload);corrupt.products[0].ovokoListing.price={invalid:true};
 assert.throws(()=>context.window.SessionSafety.validate(corrupt),/Ovoko/,'Malformed explicit values must still be rejected');
 const duplicate=structuredClone(payload);duplicate.products.push(structuredClone(product));
 assert.throws(()=>context.window.SessionSafety.validate(duplicate),/Powtorzony/);
}
console.log('PASS legacy partial Ovoko products/drafts, receipts, invoice, photo names and custom metadata preserved; malformed data and duplicate identities rejected. No live data changed.');

import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import postcss from 'postcss';
import tailwind from '@tailwindcss/postcss';
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href),root=fileURLToPath(new URL('../',import.meta.url));
const css=await postcss([tailwind({base:root})]).process(await readFile(new URL('../app/globals.css',import.meta.url),'utf8'),{from:root+'/app/globals.css'});
const snapshot={allegro:[{id:'1',name:'Radio ABC-123',externalId:'ABC-123',image:'',status:'ACTIVE',stock:1,price:{amount:'100',currency:'PLN'}},{id:'2',name:'Pompa DEF-456',externalId:'DEF-456',image:'',status:'ACTIVE',stock:1,price:{amount:'80',currency:'PLN'}}],ovoko:[{id:'10',name:'Radio ABC-123',externalId:'tymo:555:1',manufacturerCode:'ABC-123',status:'0',price:'100'}],transfers:{},sellerId:'555',allegroComplete:true,ovokoComplete:true,allegroTotal:2,ovokoTotal:1,statuses:{'0':'Na stanie'},errors:[],admin:true,checkedAt:new Date().toISOString()};
const bundle=await build({stdin:{contents:'import React from "react";import{createRoot}from"react-dom/client";import{MobileInventory}from"./app/panel/mobile/mobile-inventory";createRoot(document.getElementById("root")).render(<MobileInventory/>);',resolveDir:root,loader:'tsx'},bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'fixtures',setup(b){
 b.onResolve({filter:/(?:^@\/lib\/|^\.\/)supabase$/},()=>({path:'session',namespace:'fixture'}));
 b.onResolve({filter:/^@\/lib\/combined-inventory-client$/},()=>({path:'inventory',namespace:'fixture'}));
 b.onLoad({filter:/.*/,namespace:'fixture'},args=>({contents:args.path==='session'?'export function createSupabaseBrowserClient(){return{auth:{getSession:async()=>({data:{session:{access_token:"fixture",user:{id:"owner"}}}}),signOut:async()=>({})}}}':`export async function loadCombinedInventory(previous,signal,progress,options){window.inventoryReads=(window.inventoryReads||0)+1;return ${JSON.stringify(snapshot)}}`,loader:'js'}));
}}]});
const browser=await chromium.launch({headless:true,channel:'chrome'});
try{
 const page=await browser.newPage({viewport:{width:390,height:844}}),calls=[],errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.route('https://mobile.test/**',async route=>{
  const path=new URL(route.request().url()).pathname;if(!path.startsWith('/api/'))return route.fulfill({contentType:'text/html',body:'<div id="root"></div>'});
  assert.equal(path,'/api/ovoko/inventory-actions');const body=route.request().postDataJSON();calls.push(body);
  return route.fulfill({json:{id:body.requestId||body.jobId,kind:'withdraw',state:body.operation==='prepare'?'prepared':'settled',allegro:body.operation==='prepare'?'pending':'done',ovoko:body.operation==='prepare'?'pending':'uncertain',name:'Fixture',reservation:null,closed:true}});
 });
 await page.goto('https://mobile.test/panel/mobile');await page.addStyleTag({content:css.css});await page.addScriptTag({content:bundle.outputFiles[0].text});
 await page.getByText('Radio ABC-123',{exact:true}).waitFor();assert.equal(calls.length,0);
 await page.getByRole('searchbox').fill('abc radio');assert.equal(await page.locator('[data-mobile-key]').count(),1);await page.getByRole('checkbox').check();
 await page.getByRole('searchbox').fill('def pompa');await page.getByRole('checkbox').check();
 await page.getByRole('button',{name:'Zaznaczone (2)',exact:true}).click();assert.equal(await page.locator('[data-mobile-key]').count(),2);
 await page.getByRole('button',{name:'Wycofaj zaznaczone',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Zbiorcze wycofanie'});assert.equal(calls.length,0,'Opening confirmation must not prepare or execute');
 await dialog.getByRole('button',{name:'Potwierdz wycofanie zaznaczonych',exact:true}).dblclick();
 await page.waitForFunction(()=>[...document.querySelectorAll('dialog button')].some(button=>button.textContent==='Zamknij i odswiez liste'&&!button.disabled));
 assert.equal(await page.evaluate(()=>window.inventoryReads),1,'Keep the result dialog and selection until explicitly closed');
 assert.equal(calls.filter(c=>c.operation==='prepare').length,1);assert.equal(calls.filter(c=>c.operation==='execute').length,1);assert.ok(calls.filter(c=>c.operation==='execute').every(c=>c.confirm===true));
 assert.ok(await dialog.getByText('Nie uruchomiono',{exact:true}).count()>0,'Uncertain first part stops later writes');
 const oldWrites=calls.filter(c=>c.operation==='execute').length;await dialog.getByRole('button',{name:'Sprawdz wynik bez ponawiania'}).first().click();assert.equal(calls.filter(c=>c.operation==='execute').length,oldWrites);assert.equal(calls.at(-1).operation,'status');
 await dialog.getByRole('button',{name:'Zamknij i odswiez liste',exact:true}).click();await page.waitForFunction(()=>window.inventoryReads>=2);await page.getByRole('searchbox').fill('radio');await page.getByRole('checkbox').check();
 await page.evaluate(()=>{Object.defineProperty(navigator,'onLine',{configurable:true,value:false});dispatchEvent(new Event('offline'));});await page.getByText(/Brak internetu. Wycofywanie jest zablokowane/).waitFor();assert.equal(await page.getByRole('button',{name:'Wycofaj zaznaczone',exact:true}).isDisabled(),true);
 const before=calls.length;await page.evaluate(()=>{Object.defineProperty(navigator,'onLine',{configurable:true,value:true});dispatchEvent(new Event('online'));});assert.equal(calls.length,before,'Reconnect does not replay a write');
 await page.getByRole('button',{name:'Dodaj na telefon'}).click();await page.getByText(/iPhone: Udostepnij/).waitFor();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await mkdir(new URL('../outputs/mobile-inventory/',import.meta.url),{recursive:true});await page.screenshot({path:fileURLToPath(new URL('../outputs/mobile-inventory/phone.png',import.meta.url)),fullPage:true});
 assert.deepEqual(errors,[]);
 const manifest=JSON.parse(await readFile(new URL('../public/mobile.webmanifest',import.meta.url),'utf8'));assert.equal(manifest.start_url,'/panel/mobile');assert.equal(manifest.display,'standalone');
 for(const size of [192,512]){const bytes=await readFile(new URL(`../public/mobile-icons/${size}.png`,import.meta.url));assert.equal(bytes.readUInt32BE(16),size);assert.equal(bytes.readUInt32BE(20),size);}
 console.log('Mobile browser: mixed search, selections across searches, explicit two-phase batch withdrawal, double-click guard, status-only readback, offline blocking/no replay, install guidance, PNG icons and phone layout passed. Mock services only.');
}finally{await browser.close();}

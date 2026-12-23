import assert from "node:assert/strict";
import {fileURLToPath,pathToFileURL} from "node:url";
import {build} from "esbuild";
const root=fileURLToPath(new URL('../',import.meta.url));
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const rows=Array.from({length:6},(_,i)=>({key:'a:'+String(i+1),name:'Czesc '+String(i+1),allegro:{id:String(i+1),name:'Czesc '+String(i+1),stock:1,status:'ACTIVE',price:{amount:'100',currency:'PLN'}}}));
const bundle=await build({stdin:{contents:`import React,{useState}from'react';import{createRoot}from'react-dom/client';import{BulkInventoryActions}from'./app/panel/inventory/bulk-inventory-actions';function App(){const[ready,setReady]=useState(false),[shown,setShown]=useState(true);return <><button onClick={()=>setReady(true)}>Dokoncz odczyt</button>{shown&&<BulkInventoryActions rows={${JSON.stringify(rows)}} reservationReady={ready} onFinished={()=>{window.refreshes=(window.refreshes||0)+1;setShown(false)}}/>}</>}createRoot(document.getElementById('root')).render(<App/>);`,resolveDir:root,loader:'tsx'},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'session',setup(b){b.onResolve({filter:/^(\.\/supabase|@\/lib\/supabase)$/},()=>({path:'session',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export function createSupabaseBrowserClient(){return{auth:{getSession:async()=>({data:{session:{access_token:"fixture",user:{id:"owner"}}}})}}}',loader:'js'}));}}]});
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
 const page=await browser.newPage(),calls=[],jobs=new Map(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://reservation.test/**',async route=>{
  if(!route.request().url().includes('/api/'))return route.fulfill({contentType:'text/html',body:'<div id="root"></div>'});
  const body=route.request().postDataJSON();calls.push(body);
  if(body.operation==='list')return route.fulfill({json:{rows:[]}});
  if(body.operation==='prepare'){
   if(body.offerId==='4')return route.fulfill({status:429,json:{message:'Limit operacji. Odczekaj chwile.'}});
   const job={id:body.requestId,kind:'reserve',name:'Czesc '+body.offerId,state:'prepared',allegro:'pending',ovoko:'not_requested'};jobs.set(job.id,job);return route.fulfill({json:job});
  }
  assert.equal(body.operation,'execute');const job={...jobs.get(body.jobId),state:'settled',allegro:'done'};jobs.set(job.id,job);return route.fulfill({json:job});
 });
 await page.goto('https://reservation.test/');await page.evaluate(()=>{const original=window.setTimeout;window.setTimeout=(fn,ms,...args)=>original(fn,[2500,6250].includes(ms)?0:ms,...args);});await page.addScriptTag({content:bundle.outputFiles[0].text});
 const reserve=page.getByRole('button',{name:'Zarezerwuj zaznaczone',exact:true});assert.equal(await reserve.isDisabled(),true);assert.equal(calls.length,0);
 await page.getByRole('button',{name:'Dokoncz odczyt',exact:true}).click();await reserve.click();
 const dialog=page.getByRole('dialog',{name:'Rezerwacja zaznaczonych czesci'});await dialog.getByLabel('Klient rezerwacji').fill('Fixture customer');await dialog.getByLabel('Termin rezerwacji').fill(new Date(Date.now()+86400000).toISOString().slice(0,16));
 await dialog.getByLabel('Zaliczka',{exact:true}).fill('101');await dialog.getByRole('button',{name:'Potwierdz rezerwacje zaznaczonych',exact:true}).click();await dialog.getByRole('alert').filter({hasText:'Sprawdz cene i zaliczke'}).first().waitFor();assert.equal(calls.filter(c=>c.operation==='prepare').length,0,'Validate all amounts before the first plan/write');await dialog.getByLabel('Zaliczka',{exact:true}).fill('0');
 await dialog.getByRole('button',{name:'Potwierdz rezerwacje zaznaczonych',exact:true}).dblclick();await dialog.getByText('Limit operacji. Odczekaj chwile.',{exact:true}).waitFor();
 assert.equal(await dialog.isVisible(),true);assert.equal(await page.evaluate(()=>window.refreshes||0),0);assert.ok((await dialog.getByRole('status').innerText()).includes('3 / 6'));
 assert.deepEqual(calls.filter(c=>c.operation==='prepare').map(c=>c.offerId),['1','2','3','4']);assert.equal(calls.filter(c=>c.operation==='execute').length,3);assert.equal(await dialog.getByText('Nie uruchomiono',{exact:true}).count(),3);
 await dialog.getByRole('button',{name:'Zamknij i odswiez liste',exact:true}).click();assert.equal(await page.evaluate(()=>window.refreshes),1);assert.equal(await page.getByRole('dialog').count(),0);assert.deepEqual(errors,[]);
 console.log('Reservation UI: incomplete read blocked, 3/6 confirmed, fourth failure stops remainder, no auto-refresh/unmount, explicit close and double-click guard passed. Mock APIs only.');
}finally{await browser.close();}

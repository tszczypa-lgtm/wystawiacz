import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {pathToFileURL} from 'node:url';
import {readFile} from 'node:fs/promises';
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const bundle=await build({stdin:{contents:'import React from "react";import{createRoot}from"react-dom/client";import{AutoresponderPanel}from"./app/panel/autoresponder/autoresponder-panel";createRoot(document.getElementById("root")).render(<AutoresponderPanel/>);',resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'session',setup(b){b.onResolve({filter:/^(\.\/supabase|@\/lib\/supabase)$/},()=>({path:'session',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export function createSupabaseBrowserClient(){return{auth:{getSession:async()=>({data:{session:{access_token:"user"}}})}}}',loader:'js'}));}}]});
const browser=await chromium.launch({headless:true,channel:'chrome'});
try{
 const page=await browser.newPage(),errors=[],writes=[],consents=[];let configured=true,settings=null;
 page.on('pageerror',e=>errors.push(e.message));
 await page.context().route('https://allegro.pl/**',route=>route.fulfill({contentType:'text/html',body:'<p>Mock consent only</p>'}));
 await page.route('https://auto.test/**',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.pathname==='/api/allegro/auth/start'){assert.equal(req.method(),'POST');consents.push(req.postDataJSON());return route.fulfill({json:{url:'https://allegro.pl/auth/oauth/authorize?fixture=true'}});}
  if(url.pathname!=='/api/autoresponder')return route.fulfill({contentType:'text/html',body:'<html><body><main id="root"></main></body></html>'});
  assert.equal(req.headers().authorization,'Bearer user');
  if(req.method()==='PUT'){const b=req.postDataJSON();writes.push(b);assert.equal(b.confirm,b.enabled);settings={enabled:b.enabled,template:b.template,delay_minutes:b.delayMinutes,include_discussions:b.includeDiscussions,seller_id:'123',last_checked_at:null,last_error:null};}
  return route.fulfill({json:{configured,settings,jobs:[],defaultTemplate:'Dziekujemy za wiadomosc.'}});
 });
 await page.goto('https://auto.test/panel/autoresponder');await page.addScriptTag({content:bundle.outputFiles[0].text});
 const text=page.getByRole('textbox',{name:'Tresc automatycznej odpowiedzi'}),enable=page.getByRole('button',{name:'Wlacz od teraz',exact:true});
 await text.waitFor();await page.waitForFunction(()=>document.querySelector('textarea').value.length>0);
 assert.equal(writes.length,0);assert.equal(await enable.isDisabled(),true);
 await text.fill('Moj zapisany tekst.');await page.getByRole('button',{name:'Odswiez status'}).click();await page.waitForFunction(()=>!Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Odswiez status').disabled);assert.equal(await text.inputValue(),'Moj zapisany tekst.','Status refresh preserves unsaved edits');
 await page.getByRole('checkbox',{name:/Odpisuj takze/}).check();
 const popupPromise=page.waitForEvent('popup');await page.getByRole('button',{name:'Nadaj dostep do wiadomosci i Dyskusji',exact:true}).click();const popup=await popupPromise;await popup.waitForURL('https://allegro.pl/auth/oauth/authorize?fixture=true');assert.deepEqual(consents,[{messaging:true,discussions:true}]);await popup.close();
 await page.getByRole('checkbox',{name:/Rozumiem/}).check();await enable.click();await page.getByRole('status').filter({hasText:'Wlaczono dla nowych'}).waitFor();assert.equal(writes.length,1);assert.equal(writes[0].delayMinutes,10);assert.equal(writes[0].template,'Moj zapisany tekst.');assert.equal(writes[0].includeDiscussions,true);
 await page.getByRole('button',{name:'Wylacz',exact:true}).click();await page.getByRole('status').filter({hasText:'Wylaczono'}).waitFor();assert.equal(writes.length,2);assert.equal(writes[1].enabled,false);
 configured=false;await page.getByRole('button',{name:'Odswiez status'}).click();await page.getByText('Przed wlaczeniem administrator musi', {exact:false}).waitFor();assert.equal(await enable.isDisabled(),true);assert.equal(writes.length,2);
 assert.match(await readFile(new URL('../app/panel/account-shell.tsx',import.meta.url),'utf8'),/\["\/panel\/autoresponder",\s*"Autoresponder"\]/);
 assert.deepEqual(errors,[]);
 console.log('Autoresponder browser: main menu entry, no writes on mount, explicit consent, default 10 minutes, preserved unsaved edits, enable/disable and deployment flag guard passed.');
}finally{await browser.close();}

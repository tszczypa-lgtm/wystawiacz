import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {readFile,mkdir} from 'node:fs/promises';
import postcss from 'postcss';
import tailwind from '@tailwindcss/postcss';
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const policy=await build({entryPoints:['lib/allegro-autoresponder-rules.ts'],bundle:true,write:false,platform:'node',format:'esm'});
const {legacyAutoRules,parseAutoRules}=await import(`data:text/javascript;base64,${Buffer.from(policy.outputFiles[0].text).toString('base64')}`);
const css=await postcss([tailwind({base:process.cwd()})]).process(await readFile(new URL('../app/globals.css',import.meta.url),'utf8'),{from:fileURLToPath(new URL('../app/globals.css',import.meta.url))});
const bundle=await build({stdin:{contents:'import React from "react";import{createRoot}from"react-dom/client";import{AutoresponderPanel}from"./app/panel/autoresponder/autoresponder-panel";createRoot(document.getElementById("root")).render(<AutoresponderPanel/>);',resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'session',setup(b){b.onResolve({filter:/^(\.\/supabase|@\/lib\/supabase)$/},()=>({path:'session',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export function createSupabaseBrowserClient(){return{auth:{getSession:async()=>({data:{session:{access_token:"user"}}})}}}',loader:'js'}));}}]});
assert.ok(!bundle.outputFiles[0].text.includes('auth/oauth/token'),'Browser rules do not import provider credentials/refresh code');
const browser=await chromium.launch({headless:true,channel:'chrome'});
try{
 const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[],writes=[],consents=[];let configured=true,loadFailure=false;
 let settings={enabled:true,template:'LEGACY TEXT',delay_minutes:10,include_discussions:true,seller_id:'123',last_checked_at:null,last_error:null};settings.rules=legacyAutoRules(settings);
 page.on('pageerror',e=>errors.push(e.message));
 await page.context().route('https://allegro.pl/**',route=>route.fulfill({contentType:'text/html',body:'<p>Mock consent only</p>'}));
 await page.route('https://auto.test/**',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.pathname==='/api/allegro/auth/start'){consents.push(req.postDataJSON());return route.fulfill({json:{url:'https://allegro.pl/auth/oauth/authorize?fixture=true'}});}
  if(url.pathname!=='/api/autoresponder')return route.fulfill({contentType:'text/html',body:`<html><body style="background:#0d1117;color:white;padding:24px"><main id="root"></main></body></html>`});
  assert.equal(req.headers().authorization,'Bearer user');
  if(loadFailure)return route.fulfill({status:503,json:{message:'Baza autorespondera ma niepelny schemat. [ustawienia: PGRST204]'}});
  if(url.searchParams.has('diagnose')){
   assert.equal(req.method(),'GET');assert.equal(url.searchParams.get('thread'),'thread-1');assert.equal(url.searchParams.get('channel'),'message');
   return route.fulfill({json:{diagnosis:{configured:true,enabled:true,channelEnabled:true,armedAt:'2026-12-15T23:06:00Z',lastChecked:'2026-12-15T23:37:00Z',lastError:null,scheduleAllowed:true,reason:'eligible',firstDelay:10,nextDelay:15,maxAge:120,messageCount:1,messages:[{actor:'buyer',eligible:true,messageType:'ASK_QUESTION',deliveryStatus:'DELIVERED',createdAt:'2026-12-15T23:14:00Z'}],sourceAt:'2026-12-15T23:14:00Z',jobs:[]}}});
  }
  if(req.method()==='PUT'){const b=req.postDataJSON();writes.push(b);if(b.rules){assert.equal(b.confirm,true);assert.equal(b.enabled,Object.values(b.rules).some(r=>r.enabled));settings={...settings,enabled:b.enabled,rules:parseAutoRules(b.rules)};}else{assert.deepEqual(b,{enabled:false});settings={...settings,enabled:false};}}
  return route.fulfill({json:{configured,settings,jobs:[{id:'history1',channel:'discussion',thread_id:'issue:fixture',state:'sent',due_at:'2026-12-15T10:00:00Z',reason:'acknowledgement_only'}],defaultRules:legacyAutoRules(null)}});
 });
 async function load(){await page.goto('https://auto.test/panel/autoresponder');await page.addStyleTag({content:css.css});await page.addScriptTag({content:bundle.outputFiles[0].text});await page.waitForFunction(()=>document.querySelector('textarea')?.value==='LEGACY TEXT'||document.querySelector('textarea')?.value==='MESSAGE FIRST');}
 const first=channel=>page.getByRole('textbox',{name:`${channel}: pierwsza odpowiedz`,exact:true}),next=channel=>page.getByRole('textbox',{name:`${channel}: kolejna odpowiedz`,exact:true});
 const save=()=>page.getByRole('button',{name:'Zapisz ustawienia',exact:true});
 async function checkReplyHelp(){
  for(const channel of ['Wiadomosci','Dyskusje','Problemy z zakupem','Reklamacje']){
   await page.getByRole('tab',{name:channel,exact:true}).click();
   for(const field of ['Pierwsza odpowiedz','Kolejna odpowiedz']){
    await page.getByRole('button',{name:`Informacja: ${field}`,exact:true}).hover();
    const text=await page.getByRole('tooltip').innerText();assert.match(text,/Wysylamy dokladnie Twoj tekst, bez zadnych dopiskow/);assert.ok(!text.includes('Dodajemy oznaczenie'));
    await page.mouse.move(1400,950);
   }
  }
  await page.getByRole('tab',{name:'Wiadomosci',exact:true}).click();
 }
 async function persist(){await save().click();await page.getByRole('status').filter({hasText:'Ustawienia zapisane'}).waitFor();}
 await load();assert.equal(writes.length,0);assert.equal(await page.getByRole('tooltip').count(),0);assert.equal(await first('Wiadomosci').inputValue(),'LEGACY TEXT');
 await checkReplyHelp();
 await page.getByRole('button',{name:'Diagnostyka rozmowy',exact:true}).click();await page.getByRole('dialog').waitFor();await page.getByRole('textbox',{name:'ID lub adres rozmowy',exact:true}).fill('https://salescenter.allegro.com/message-center/messages/thread/thread-1?threadStatus=OPEN&tab=selling');await page.getByRole('button',{name:'Sprawdz rozmowe',exact:true}).click();await page.getByText('Brak zaplanowanej odpowiedzi.',{exact:true}).waitFor();assert.equal(writes.length,0,'Diagnosis does not save settings or send messages');await page.getByRole('button',{name:'Zamknij',exact:true}).click();assert.equal(await page.getByRole('dialog').count(),0);
 await first('Wiadomosci').fill('MESSAGE FIRST');await next('Wiadomosci').fill('MESSAGE NEXT');await page.getByRole('textbox',{name:'Pierwsza po (min)',exact:true}).fill('5');
 await page.getByRole('tab',{name:'Dyskusje',exact:true}).click();assert.equal(await first('Dyskusje').inputValue(),'LEGACY TEXT');await first('Dyskusje').fill('DISCUSSION FIRST');await next('Dyskusje').fill('DISCUSSION NEXT');await page.getByRole('textbox',{name:'Pierwsza po (min)',exact:true}).fill('7');await page.getByRole('button',{name:'Poza godzinami pracy',exact:true}).click();await page.getByLabel('Pon od',{exact:true}).fill('09:00');
 await page.getByRole('tab',{name:'Problemy z zakupem',exact:true}).click();await first('Problemy z zakupem').fill('PROBLEM FIRST');
 await page.getByRole('tab',{name:'Reklamacje',exact:true}).click();await page.getByRole('switch',{name:'Autoresponder: Reklamacje',exact:true}).check();await first('Reklamacje').fill('CLAIM FIRST');
 const popupPromise=page.waitForEvent('popup');await page.getByRole('button',{name:'Dostep Allegro',exact:true}).click();const popup=await popupPromise;await popup.waitForURL('https://allegro.pl/auth/oauth/authorize?fixture=true');assert.deepEqual(consents,[{messaging:true,discussions:true}]);await popup.close();
 await page.getByRole('tab',{name:'Wiadomosci',exact:true}).click();assert.equal(await first('Wiadomosci').inputValue(),'MESSAGE FIRST');await page.getByRole('button',{name:'Odswiez',exact:true}).click();await page.waitForFunction(()=>!Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Odswiez').disabled);assert.equal(await first('Wiadomosci').inputValue(),'MESSAGE FIRST');assert.equal(writes.length,0);
 await persist();assert.equal(writes.length,1);const b=writes[0];assert.equal(b.rules.message.firstDelay,5);assert.equal(b.rules.discussion.firstDelay,7);assert.equal(b.rules.discussion.firstText,'DISCUSSION FIRST');assert.equal(b.rules.discussion.nextText,'DISCUSSION NEXT');assert.equal(b.rules.discussion.schedule.mode,'outside');assert.equal(b.rules.discussion.schedule.week[0].from,'09:00');assert.equal(b.rules.problem.firstText,'PROBLEM FIRST');assert.equal(b.rules.claim.firstText,'CLAIM FIRST');
 await page.getByRole('textbox',{name:'Pierwsza po (min)',exact:true}).fill('0');await save().click();await page.getByRole('alert').waitFor();assert.equal(writes.length,1,'Invalid form never writes');
 await page.getByRole('button',{name:'Zatrzymaj',exact:true}).click();await page.getByRole('status').filter({hasText:'Autoresponder zatrzymany.'}).waitFor();assert.deepEqual(writes.at(-1),{enabled:false},'Emergency stop bypasses invalid draft validation');assert.equal(await page.getByRole('textbox',{name:'Pierwsza po (min)',exact:true}).inputValue(),'5');
 await page.getByRole('switch',{name:'Autoresponder: Wiadomosci',exact:true}).check();await persist();
 await load();assert.equal(await first('Wiadomosci').inputValue(),'MESSAGE FIRST');await page.getByRole('tab',{name:'Dyskusje',exact:true}).click();assert.equal(await first('Dyskusje').inputValue(),'DISCUSSION FIRST');await page.getByRole('tab',{name:'Wiadomosci',exact:true}).click();
 const info=page.getByRole('button',{name:'Informacja: Autoresponder',exact:true});await info.hover();await page.getByRole('tooltip').waitFor();assert.match(await page.getByRole('tooltip').innerText(),/Bez decyzji/);await page.mouse.move(1400,950);assert.equal(await page.getByRole('tooltip').count(),0);
 assert.equal(await page.locator('details[open]').count(),0,'History is collapsed');
 await mkdir(new URL('../outputs/autoresponder-rules/',import.meta.url),{recursive:true});await page.screenshot({path:fileURLToPath(new URL('../outputs/autoresponder-rules/desktop.png',import.meta.url)),fullPage:true});
 await page.setViewportSize({width:390,height:900});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'No mobile horizontal scrolling');await info.focus();await page.getByRole('tooltip').waitFor();const bounds=await page.getByRole('tooltip').boundingBox();assert.ok(bounds.x>=0&&bounds.x+bounds.width<=390);await info.press('Escape');await page.screenshot({path:fileURLToPath(new URL('../outputs/autoresponder-rules/mobile.png',import.meta.url)),fullPage:true});
 configured=false;await page.getByRole('button',{name:'Odswiez',exact:true}).click();await page.getByText('Automat nie jest jeszcze uruchomiony na serwerze.',{exact:true}).waitFor();assert.equal(await save().isDisabled(),true);
 loadFailure=true;const writesBeforeFailure=writes.length;
 await page.goto('https://auto.test/panel/autoresponder');await page.addScriptTag({content:bundle.outputFiles[0].text});await page.getByRole('alert').waitFor();assert.match(await page.getByRole('alert').innerText(),/PGRST204/);assert.equal(await save().isDisabled(),true);assert.equal(await page.getByText('Ustawienia na serwerze',{exact:true}).count(),0);await page.getByText('Nie wczytano ustawien',{exact:true}).waitFor();
 loadFailure=false;configured=true;await page.getByRole('button',{name:'Odswiez',exact:true}).click();await page.getByText('Ustawienia na serwerze',{exact:true}).waitFor();assert.equal(await save().isDisabled(),false);assert.equal(writes.length,writesBeforeFailure,'Recovery only reads; defaults never overwrite saved preferences');
 assert.deepEqual(errors,[]);
 console.log('Autoresponder browser: compact desktop/mobile tabs, migrated text, separate first/follow-up templates and schedules, consent scopes, batched explicit save, preserved drafts across tabs/refresh, reload persistence, hover/focus tooltips and guarded invalid/offline configuration passed.');
}finally{await browser.close();}

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

const root=new URL('../public/',import.meta.url), calls=[], errors=[];
const owner='00000000-0000-4000-8000-000000000001';
const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://fixture'),path=url.pathname;
  if(path.startsWith('/api/')){
    calls.push({path,search:url.search,method:req.method});res.setHeader('Content-Type','application/json');
    if(path==='/api/capture/session'||path==='/api/capture/audio'){res.statusCode=404;return res.end(JSON.stringify({message:'Nie znaleziono sesji na tym koncie.'}));}
    if(path==='/api/capture/sessions')return res.end(JSON.stringify({owner,accountLabel:'target-account',sessions:[]}));
    if(path==='/api/workspace/unified-sessions')return res.end(JSON.stringify({owner,complete:true,total:0,sessions:[],nextOffset:null}));
    if(path==='/api/workspace/tool-session'||path==='/api/workspace/session')return res.end(JSON.stringify(req.method==='GET'?{payload:null,revision:0,owner}:{revision:1,owner}));
    if(path.endsWith('/status'))return res.end(JSON.stringify({aiEnabled:false,publishing:true}));
    return res.end(JSON.stringify({connected:false,categories:[],parameters:[],sessions:[],vehicles:[]}));
  }
  try{
    if(path.endsWith('/web-auth.js')){res.setHeader('Content-Type','text/javascript');return res.end('window.getWystawiaczToken=async()=>"fixture-token";');}
    if(!/^\/(?:wystawiacz-beta|wystawiacz)\/[a-z0-9./-]+$/i.test(path)||path.includes('..'))throw Error();
    res.setHeader('Content-Type',path.endsWith('.html')?'text/html':path.endsWith('.css')?'text/css':'text/javascript');res.end(await readFile(new URL(path.slice(1),root)));
  }catch{res.statusCode=404;res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const browser=await chromium.launch({channel:'chrome',headless:true});
const base=`http://127.0.0.1:${server.address().port}/wystawiacz-beta/index.html`;
async function openFile(context,payload){
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>dialog.accept());
  await page.goto(`${base}#owner=${owner}&release=1&mode=phone`);
  await page.waitForFunction(()=>window.BetaWorkflow?.canEdit());
  await page.locator('#betaMobileFileInput').setInputFiles({name:`sesja-${payload.id}.json`,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(payload))});
  await page.waitForFunction(id=>BetaMobile.isFileSession(id),payload.id);
  await page.evaluate(()=>{window.BetaShared=undefined;});
  await Promise.all([page.waitForEvent('load'),page.evaluate(()=>document.getElementById('betaMobileNewWorkspace').onclick())]);
  await page.waitForFunction(()=>window.BetaWorkflow?.canEdit()).catch(async error=>{console.error({errors,status:await page.locator('#betaStorageStatus').textContent(),phoneStatus:await page.locator('#betaMobileStatus').textContent(),calls:calls.slice(-10)});throw error;});
  await page.waitForFunction(id=>BetaMobile.isFileSession(id),payload.id);
  const expected=payload.parts.filter(part=>part.photos.length||part.comment.trim()||part.audio).length;
  await page.waitForFunction(count=>state.products.length===count,expected);
  assert.equal(await page.evaluate(()=>document.getElementById('betaMobileSession').selectedOptions[0].textContent.endsWith('(z pliku)')),true);
  return page;
}
try{
  const payload={format:'wystawiacz-mobile-capture-v1',id:crypto.randomUUID(),name:'Imported from another account',parts:[],currentPartId:''};
  for(let i=0;i<2;i++){
    const partId=crypto.randomUUID(),photoId=crypto.randomUUID(),bytes=`fixture-${i}`;
    payload.parts.push({id:partId,comment:`Komentarz ${i+1}`,photos:[{id:photoId,name:`WYST_${partId}_${photoId}.jpg`,mime:'image/jpeg',size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')}]});
  }
  payload.currentPartId=payload.parts[1].id;
  const context=await browser.newContext(),page=await openFile(context,payload);
  assert.equal(calls.some(call=>call.path==='/api/capture/session'),false,'Reload must not fetch source from current account');
  await page.evaluate(async payload=>{
    for(let i=0;i<payload.parts.length;i++){
      const meta=payload.parts[i].photos[0],file=new File([`fixture-${i}`],meta.name,{type:'image/jpeg'});
      state.localPhotosByName.set(meta.name,{name:meta.name,file,url:URL.createObjectURL(file)});
    }
    document.dispatchEvent(new CustomEvent('wystawiacz-folder-loaded',{detail:{files:[...state.localPhotosByName.values()].map(photo=>photo.file)}}));
  },payload);
  await page.waitForFunction(()=>state.products.every(product=>product.photoNames.length===1));
  assert.deepEqual(await page.evaluate(()=>state.products.map(product=>product.betaComment)),['Komentarz 1','Komentarz 2']);
  await page.evaluate(()=>document.getElementById('betaMobileList').onclick());
  await page.waitForFunction(()=>!document.getElementById('betaMobileList').disabled);
  assert.equal(await page.evaluate(id=>BetaMobile.isFileSession(id),payload.id),true,'Refreshing remote list preserves imported source');
  const before=calls.length;await page.evaluate(()=>BetaMobile.refreshActive());
  assert.equal(calls.slice(before).some(call=>call.path==='/api/capture/session'),false);
  const photoOrderChecks=await page.evaluate(()=>{
    const base=structuredClone(state.products[0]),names=['b2.jpg','a2.jpg','extra.jpg','a1.jpg','b1.jpg'];
    state.localPhotosByName=new Map(names.map(name=>{const file=new File(['fixture'],name,{type:'image/jpeg'});return [name,{name,file,url:URL.createObjectURL(file)}];}));
    state.products=[{...base,id:'a',photoNames:['a2.jpg','a1.jpg'],mobileExpectedPhotos:['a1.jpg','a2.jpg']},{...base,id:'b',photoNames:['b1.jpg','b2.jpg'],mobileExpectedPhotos:['b1.jpg','b2.jpg']}];
    state.selectedPhotoNames=['a2.jpg','a1.jpg'];previewPhotoName='a1.jpg';renderPhotos();
    const grid=()=>[...document.querySelectorAll('.photo-choice')].map(node=>node.dataset.photoName);
    const phone=grid();navigatePhoto(1);const next=previewPhotoName;
    renderPhotos();const rerender=grid(),publication=state.products.map(product=>publicationPhotoNames(product));
    state.products.forEach(product=>{delete product.mobileCaptureSessionId;delete product.mobileExpectedPhotos;});
    state.photoOrder=names;
    renderPhotos();const manual=grid();previewPhotoName='b2.jpg';navigatePhoto(1);
    return {phone,next,rerender,publication,manual,manualNext:previewPhotoName,mapOrder:[...state.localPhotosByName.keys()]};
  });
  assert.deepEqual(photoOrderChecks,{phone:['a1.jpg','a2.jpg','b1.jpg','b2.jpg','extra.jpg'],next:'a2.jpg',rerender:['a1.jpg','a2.jpg','b1.jpg','b2.jpg','extra.jpg'],publication:[['a2.jpg','a1.jpg'],['b1.jpg','b2.jpg']],manual:['b2.jpg','a2.jpg','extra.jpg','a1.jpg','b1.jpg'],manualNext:'a2.jpg',mapOrder:['b2.jpg','a2.jpg','extra.jpg','a1.jpg','b1.jpg']},'Phone thumbnails and navigation follow parts, preserving main photo, publication order and manual folder sorting');
  const other=await context.newPage();await other.goto(`${base}#owner=00000000-0000-4000-8000-000000000099&release=1&mode=phone`);
  await other.waitForFunction(()=>window.BetaWorkflow?.canEdit());
  assert.equal(await other.evaluate(id=>BetaStorage.getItem(`phone-file-session:${id}`),payload.id),null,'Cached file is account-scoped');
  await context.close();
  // Optional user-provided manifests are read only, never copied into this repository.
  for(const file of process.argv.slice(2)){
    const provided=JSON.parse(await readFile(file,'utf8')),ctx=await browser.newContext(),p=await openFile(ctx,provided);
    assert.deepEqual(await p.evaluate(()=>state.products.map(product=>product.id)),provided.parts.filter(part=>part.photos.length||part.comment.trim()||part.audio).map(part=>part.id));
    await ctx.close();
  }
  assert.equal(calls.some(call=>call.path==='/api/capture/session'),false,'No source capture reads for file imports');
  assert.equal(calls.some(call=>call.path.startsWith('/api/capture/')&&call.method!=='GET'),false,'Original capture sessions never modified');
  assert.deepEqual(errors,[]);
  console.log('Phone file import: reload keeps manifest, file/remote selection isolated, remote refresh keeps source, exact part split and photo hashes restored, other owners cannot see local cache. APIs mocked.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}

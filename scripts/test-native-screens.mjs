import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import ts from 'typescript';
const root=fileURLToPath(new URL('../',import.meta.url)),mobileRequire=createRequire(new URL('../mobile/package.json',import.meta.url)),React=mobileRequire('react');
const rendererFile=process.env.NATIVE_RENDERER_MODULE;if(!rendererFile)throw Error('Set NATIVE_RENDERER_MODULE to react-test-renderer 19.3 development CJS.');
const rendererModule={exports:{}};
new Function('require','module','exports',readFileSync(rendererFile,'utf8'))(name=>mobileRequire(name),rendererModule,rendererModule.exports);
const {create,act}=rendererModule.exports;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const alerts=[],events=new Map(),apiCalls=[],openedLinks=[];let rejectLink=false,photoNumber=0,galleryWrites=0,recognitionOptions,dimensions={width:390,height:844};
const rn={View:'View',Text:'Text',TextInput:'TextInput',Pressable:'Pressable',ScrollView:'ScrollView',Image:'Image',Switch:'Switch',Modal:props=>props.visible?React.createElement('Modal',props,props.children):null,
  Platform:{OS:'android',Version:35},StyleSheet:{create:value=>value,absoluteFill:{}},useWindowDimensions:()=>dimensions,BackHandler:{addEventListener:()=>({remove(){}})},Linking:{openURL:async url=>{if(rejectLink)throw Error('No mail client');openedLinks.push(url);}},
  Alert:{alert:(title,message,buttons)=>alerts.push({title,message,buttons})},AppState:{currentState:'active',addEventListener:()=>({remove(){}})},
  FlatList:props=>React.createElement('FlatList',props,...props.data.map((item,index)=>React.createElement(React.Fragment,{key:props.keyExtractor(item)},props.renderItem({item,index}))),props.data.length?null:props.ListEmptyComponent),
};
const CameraView=React.forwardRef((props,ref)=>{React.useImperativeHandle(ref,()=>({takePictureAsync:async options=>{assert.equal(options.quality,1);photoNumber++;return{uri:'file:///camera-'+photoNumber+'.jpg',width:4000,height:3000};}}),[]);React.useEffect(()=>props.onCameraReady(),[]);return React.createElement('CameraView',props);});
const speech={requestPermissionsAsync:async()=>({granted:true}),isRecognitionAvailable:()=>true,supportsOnDeviceRecognition:()=>true,start:options=>{recognitionOptions=options;},stop:()=>events.get('end')?.(),abort:()=>events.get('end')?.()};
const cache=new Map();let snapshot;
function load(file){
  if(cache.has(file))return cache.get(file).exports;
  const raw=readFileSync(file,'utf8'),module={exports:{}};cache.set(file,module);
  const source=ts.transpileModule(raw,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
  new Function('require','module','exports',source)(name=>{
    if(name==='react'||name.startsWith('react/'))return mobileRequire(name);
    if(name==='react-native')return rn;
    if(name==='react-native-safe-area-context')return{SafeAreaView:'SafeAreaView',SafeAreaProvider:'SafeAreaProvider'};
    if(name==='expo-status-bar')return{StatusBar:'StatusBar'};
    if(name==='./src/auth')return{auth:{restore:async()=>null}};
    if(name==='./src/repository')return{importLegacy:async()=>{},openRepository:()=>repo,claimLocal:()=>{}};
    if(name==='expo-camera')return{CameraView,useCameraPermissions:()=>[{granted:true},async()=>({granted:true})]};
    if(name==='expo-media-library')return{Asset:{create:async()=>{galleryWrites++;}},usePermissions:()=>[null,async()=>({granted:true})]};
    if(name==='expo-crypto')return{randomUUID};
    if(name==='expo-image-picker')return{CameraType:{front:'front',back:'back'},UIImagePickerPreferredAssetRepresentationMode:{Current:'current'},launchCameraAsync:async options=>{assert.equal(options.quality,1);return{canceled:false,assets:[{uri:'file:///system-camera.jpg',width:4000,height:3000,mimeType:'image/jpeg'}]};},launchImageLibraryAsync:async()=>({canceled:false,assets:[{uri:'file:///gallery-original.jpg',width:3000,height:2000,mimeType:'image/jpeg',fileName:'original.jpg'}]})};
    if(name==='expo-speech-recognition')return{ExpoSpeechRecognitionModule:speech,useSpeechRecognitionEvent:(name,handler)=>React.useEffect(()=>{events.set(name,handler);return()=>events.delete(name);},[name,handler])};
    if(name==='./inventory-loader')return{createInventoryLoader:()=>async()=>snapshot};
    if(name==='./native-photo')return{makePhoto:async(source,partId)=>{const id=randomUUID(),bytes=Buffer.from(source.uri);return{id,name:`WYST_${partId}_${id}.jpg`,mime:'image/jpeg',size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),uri:source.uri,inGallery:false};},photoBatches:()=>[],shareCapture:async()=>{},discardNewPhoto:()=>{}};
    if(name.startsWith('.')){let resolved=path.resolve(path.dirname(file),name);try{return load(resolved+'.ts');}catch(error){if(error.code!=='ENOENT')throw error;return load(resolved+'.tsx');}}
    return mobileRequire(name);
  },module,module.exports);return module.exports;
}
const mod=name=>load(path.join(root,'mobile/src/'+name+'.ts'));
const {createRepository}=mod('store'),{manifest}=mod('capture'),{emptyCombinedSnapshot}=mod('combined-inventory');
const {CaptureScreen}=load(path.join(root,'mobile/src/CaptureScreen.tsx')),{InventoryScreen}=load(path.join(root,'mobile/src/InventoryScreen.tsx'));
const files=new Map(),owner=randomUUID(),repo=createRepository(owner,{read:key=>files.get(key)??null,write:(key,text)=>files.set(key,text),keys:()=>[...files.keys()]});repo.saveSettings({cameraMode:'auto',speech:'ask',autoSync:false});
let remote,revision=0;
const api=async(path,options={})=>{
  apiCalls.push({path,body:options.body?JSON.parse(options.body):null});
  if(path==='/api/capture/sessions')return{owner,sessions:[]};
  if(path.startsWith('/api/capture/session')){if(options.method==='PUT'){remote=JSON.parse(options.body).payload;return{owner,revision:++revision};}return{owner,revision,payload:remote};}
  if(path==='/api/ovoko/inventory-actions'){const body=JSON.parse(options.body);return{id:body.requestId||body.jobId,kind:'withdraw',state:body.operation==='prepare'?'prepared':'settled',closed:true,allegro:body.operation==='prepare'?'pending':'done',ovoko:body.operation==='prepare'?'pending':'done'};}
  throw Error('Unexpected '+path);
};
let app;
const text=node=>typeof node==='string'?node:node?.children?.map(text).join('')||'';
async function press(label){await act(async()=>{const button=app.root.findAllByType('Pressable').find(node=>text(node)===label);assert.ok(button,'Missing '+label);assert.equal(Boolean(button.props.disabled),false,'Disabled '+label);button.props.onPress();});}
async function pressAccessible(label){await act(async()=>{const button=app.root.findAllByType('Pressable').find(node=>node.props.accessibilityLabel===label);assert.ok(button,'Missing '+label);assert.equal(Boolean(button.props.disabled),false,'Disabled '+label);button.props.onPress();});}
async function until(test){for(let n=0;n<100;n++){if(test())return;await act(async()=>{await new Promise(resolve=>setTimeout(resolve,2));});}assert.ok(test(),'UI did not reach expected state');}
try{
  await act(async()=>{app=create(React.createElement(CaptureScreen,{repository:repo,api,visible:true,onBusyChange:()=>{}}));});
  assert.deepEqual(app.root.findByProps({accessibilityLabel:'Nawigacja aukcji i zdjecia'}).findAllByType('Pressable').map(text),['Poprzednia','Zdjecia (0)','Usun','Nastepna']);
  assert.equal(app.root.findByProps({accessibilityLabel:'Komentarz z mikrofonem'}).findAllByType('TextInput').length,1);
  assert.equal(app.root.findByProps({accessibilityLabel:'Komentarz z mikrofonem'}).findAllByType('Pressable')[0].props.accessibilityLabel,'Dyktuj komentarz');
  assert.equal(app.root.findByProps({accessibilityLabel:'Migawka na dole'}).findAllByType('Pressable')[0].props.accessibilityLabel,'Zrob zdjecie');
  assert.equal(app.root.findAllByType('Pressable').some(node=>text(node)==='Usun ostatnie'),false,'Secondary actions stay out of the camera screen');
  const sessionId=repo.list()[0].capture.id;
  await pressAccessible('Zrob zdjecie');await until(()=>repo.get(sessionId).capture.parts[0].photos[0]?.inGallery);
  assert.equal(galleryWrites,1);assert.equal(photoNumber,1);
  await pressAccessible('Dyktuj komentarz');assert.equal(alerts.at(-1).title,'Dyktowanie komentarza');
  await act(async()=>{alerts.at(-1).buttons.at(-1).onPress();});await until(()=>!!recognitionOptions);
  assert.equal(recognitionOptions.recordingOptions.persist,false);
  await act(async()=>{events.get('result')({isFinal:false,results:[{transcript:'Modul'}]});});
  assert.equal(repo.get(sessionId).capture.parts[0].comment,'','Interim text is previewed, not silently finalized');
  await act(async()=>{events.get('result')({isFinal:true,results:[{transcript:'Modul A123 cena 100 zl'}]});events.get('end')();});
  assert.equal(repo.get(sessionId).capture.parts[0].comment,'Modul A123 cena 100 zl');
  await press('Nastepna');assert.equal(repo.get(sessionId).capture.parts.length,2);assert.equal(repo.get(sessionId).capture.parts[1].comment,'');
  await press('Opcje');await press('Lampa auto');await press('Zoom +');
  await act(async()=>app.root.findByProps({accessibilityLabel:'Latarka'}).props.onValueChange(true));
  await act(async()=>app.root.findByProps({accessibilityLabel:'Siatka kadrowania'}).props.onValueChange(true));
  await press('Wroc do aparatu');
  assert.equal(app.root.findByType('CameraView').props.enableTorch,true);assert.equal(app.root.findByType('CameraView').props.flash,'off');assert.equal(app.root.findByType('CameraView').props.zoom,0.1);assert.equal(repo.settings().grid,true);
  await press('Opcje');await press('Aparat: tylny');await press('Wroc do aparatu');assert.equal(app.root.findByType('CameraView').props.facing,'front');assert.equal(app.root.findByType('CameraView').props.enableTorch,false);assert.equal(app.root.findByType('CameraView').props.zoom,0);
  await press('Opcje');await press('Dodaj z galerii');await until(()=>repo.get(sessionId).capture.parts[1].photos[0]?.inGallery);assert.equal(galleryWrites,2);
  await press('Dodaj z galerii');assert.equal(repo.get(sessionId).capture.parts[1].photos.length,1,'Duplicate gallery import does not duplicate the part');assert.equal(galleryWrites,2);
  await press('Otworz aparat telefonu');await until(()=>repo.get(sessionId).capture.parts[1].photos.length===2);assert.equal(galleryWrites,3);
  await press('Wroc do aparatu');await press('Poprzednia');assert.equal(repo.get(sessionId).capture.currentPartId,repo.get(sessionId).capture.parts[0].id);
  await press('Nastepna');assert.equal(repo.get(sessionId).capture.currentPartId,repo.get(sessionId).capture.parts[1].id);assert.equal(repo.get(sessionId).capture.parts.length,2,'Next reopens the existing auction instead of duplicating it');
  await press('Zdjecia (2)');assert.equal(app.root.findAllByType('Image').length,2,'Gallery shows only this auction');
  await act(async()=>{app.root.findAllByType('Pressable').find(node=>text(node)==='Usun z czesci').props.onPress();});
  await act(async()=>alerts.at(-1).buttons.at(-1).onPress());assert.equal(repo.get(sessionId).capture.parts[1].photos.length,1);assert.equal(repo.get(sessionId).capture.parts[0].photos.length,1);
  await press('Wroc do aparatu');await press('Usun');await act(async()=>alerts.at(-1).buttons.at(-1).onPress());assert.equal(repo.get(sessionId).capture.parts[1].photos.length,0);assert.equal(galleryWrites,3,'Removing a link does not rewrite or delete gallery originals');
  await press('Opcje');
  await press('Ponow zapis');await until(()=>!repo.get(sessionId).dirty);
  assert.deepEqual(remote,manifest(repo.get(sessionId).capture));assert.equal(JSON.stringify(remote).includes('file:///'),false);
  assert.equal(apiCalls.some(call=>call.path.includes('/audio')||call.path.includes('upload-image')),false);
  await press('Nowa sesja');assert.equal(repo.list().length,2);assert.equal(repo.get(sessionId).capture.parts.length,2,'A new session preserves the previous list');
  await act(async()=>app.unmount());
  const seriesFiles=new Map(),seriesRepo=createRepository(owner,{read:key=>seriesFiles.get(key)??null,write:(key,text)=>seriesFiles.set(key,text),keys:()=>[...seriesFiles.keys()]});
  const {newCapture}=mod('capture'),full=newCapture(randomUUID(),randomUUID());
  full.parts=Array.from({length:100},()=>({id:randomUUID(),comment:'Zachowaj komentarz',photos:[]}));full.currentPartId=full.parts.at(-1).id;seriesRepo.put(full);
  await act(async()=>{app=create(React.createElement(CaptureScreen,{repository:seriesRepo,visible:true,onBusyChange:()=>{}}));});
  await press('Nastepna');
  const continued=seriesRepo.list().find(row=>row.capture.id!==full.id);
  assert.ok(continued);assert.equal(continued.capture.name,full.name+' - czesc 2');assert.equal(continued.capture.parts.length,1);
  assert.equal(seriesRepo.get(full.id).capture.parts.length,100);assert.equal(seriesRepo.get(full.id).capture.parts[99].comment,'Zachowaj komentarz');
  assert.notEqual(newCapture(randomUUID(),randomUUID()).name,newCapture(randomUUID(),randomUUID()).name,'Default names distinguish sessions created on the same day');
  await act(async()=>app.unmount());
  snapshot=emptyCombinedSnapshot();snapshot.admin=true;snapshot.sellerId='9';snapshot.statuses={'1':'Na stanie'};snapshot.allegroComplete=snapshot.ovokoComplete=true;
  snapshot.allegro=[{id:'100',name:'Sterownik ABC',image:'',externalId:'ABC',status:'ACTIVE',stock:1,shippingRateId:null,price:{amount:'100',currency:'PLN'}}];snapshot.ovoko=[{id:'1',name:'Sterownik ABC',externalId:'tymo:9:100',status:'1'}];
  await act(async()=>{app=create(React.createElement(InventoryScreen,{api,owner,repository:repo,visible:true,onBusyChange:()=>{}}));});
  assert.deepEqual(app.root.findAllByType('Pressable').filter(node=>node.props.accessibilityRole==='button').map(text),['Opcje'],'List toolbar is only search and options; no empty withdrawal bar');
  assert.equal(app.root.findAllByType('FlatList').length,1);assert.equal(app.root.findByType('FlatList').props.style.flex,1);
  await press('Opcje');await press('Allegro');await press('Zamknij');assert.equal(app.root.findAllByType('Pressable').some(node=>text(node)==='Odswiez liste'),false);
  await act(async()=>app.root.findByProps({accessibilityRole:'checkbox'}).props.onPress());
  await press('Wycofaj zaznaczone (1)');await press('Potwierdz wycofanie');await until(()=>repo.jobs()[0]?.job?.allegro==='done');
  const writes=apiCalls.filter(call=>call.path==='/api/ovoko/inventory-actions');assert.deepEqual(writes.map(call=>call.body.operation),['prepare','execute']);assert.deepEqual(writes[0].body.targets,['allegro','ovoko']);
  await press('Sprawdz wynik bez ponawiania');assert.equal(apiCalls.at(-1).body.operation,'status');
  await act(async()=>app.unmount());
  const App=load(path.join(root,'mobile/App.tsx')).default;
  await act(async()=>{app=create(React.createElement(App));});
  assert.equal(app.root.findAllByType('CameraView').length,0,'Camera does not start on home');
  assert.equal(app.root.findAllByType('FlatList').length,0,'Inventory does not load on home while logged out');
  const beforePrivacy=JSON.stringify([...files]),beforePrivacyApi=apiCalls.length;
  await press('Prywatnosc i dane');
  await press('Pelna polityka prywatnosci');assert.ok(openedLinks.at(-1).endsWith('/prywatnosc-aplikacji'));
  await press('Otworz wiadomosc o usuniecie');assert.ok(openedLinks.at(-1).startsWith('mailto:biuro@tymogarage.pl?subject='));
  assert.ok(decodeURIComponent(openedLinks.at(-1)).includes('[wpisz e-mail konta]'));
  await press('Strona usuniecia konta');assert.ok(openedLinks.at(-1).endsWith('/usun-konto'));
  rejectLink=true;await press('Otworz wiadomosc o usuniecie');
  assert.ok(app.root.findAllByType('Text').some(node=>text(node).includes('niczego nie wyslalo ani nie usunelo')));
  rejectLink=false;await press('Wroc');await press('Usun konto i dane');
  assert.ok(app.root.findAllByType('Text').some(node=>text(node).includes('Obsluga reczna')));
  await press('Wroc');
  assert.equal(JSON.stringify([...files]),beforePrivacy,'Privacy/deletion screens do not mutate local sessions');
  assert.equal(apiCalls.length,beforePrivacyApi,'Opening deletion information never submits or deletes server data');
  const {deletionEmail}=mod('privacy');const mail=deletionEmail('owner+test@example.com');
  assert.ok(decodeURIComponent(mail).includes('owner+test@example.com'));
  await press('Przygotuj aukcje');assert.equal(app.root.findAllByType('CameraView').length,1);
  dimensions={width:844,height:390};await act(async()=>{app.update(React.createElement(App));});
  assert.equal(app.root.findByProps({accessibilityLabel:'Nawigacja aukcji i zdjecia'}).findAllByType('Pressable').length,4);
  assert.equal(app.root.findByProps({accessibilityLabel:'Komentarz z mikrofonem'}).findAllByType('Pressable').length,1);
  await press('Wroc');assert.equal(app.root.findAllByType('CameraView').length,0);await press('Otworz liste czesci');assert.ok(app.root.findByProps({accessibilityLabel:'E-mail Wystawiacza'}),'Guest inventory opens login rather than a different account');
  await press('Usun konto i dane');await press('Wroc');
  assert.ok(app.root.findByProps({accessibilityLabel:'E-mail Wystawiacza'}),'Closing deletion information preserves login state');
  await act(async()=>app.unmount());
  console.log('Native screen interactions passed: home/account navigation, compact list, top options, bottom shutter, microphone next to comment, previous/next without duplicate auctions, current-auction gallery and confirmed unlink/delete-last preserving other auctions and gallery originals, landscape UI, camera controls, system camera, dictation, sync and safe withdrawal. Hardware/network mocked.');
}finally{if(app)await act(async()=>app.unmount());}

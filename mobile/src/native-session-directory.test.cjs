const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const ts = require('typescript');
const cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file).exports;
  const module = { exports: {} }; cache.set(file,module);
  const source = ts.transpileModule(readFileSync(file,'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function('require','module','exports',source)(name => name.startsWith('.') ? load(path.resolve(path.dirname(file),name+'.ts')) : require(name),module,module.exports);
  return module.exports;
}
const mod = name => load(path.join(__dirname,name+'.ts'));
const { mergeSessions, readSessionDirectory, readCaptureSession, workspacePreview } = mod('native-session-directory');
const { createApi, ApiError } = mod('api');
const { createRepository } = mod('store');
const { newCapture, manifest, photoName } = mod('capture');
const owner = randomUUID(), id = randomUUID(), workspaceId = randomUUID();
const row = { id, captureId: id, workspaceId, name: 'Same name', updated_at: new Date().toISOString() };
function repository() {
  const disk = new Map();
  return createRepository(owner,{ read: key => disk.get(key) ?? null, write: (key,text) => disk.set(key,text), keys: () => [...disk.keys()] });
}
async function screenWorkflow() {
  const repo = repository();
  repo.saveSettings({...repo.settings(),autoSync:false});
  const a = newCapture(randomUUID(),randomUUID()), b = newCapture(randomUUID(),randomUUID());
  repo.put(a); repo.put(b);
  const remote = new Map(), writes = [], workspace = randomUUID();
  let offline=false,writeAttempts=0;
  const api = async (route,options={}) => {
    if(route.startsWith('/api/workspace/unified-sessions'))return {sessions:[{id:workspace,workspaceId:workspace,name:'Desktop preview',format:'wystawiacz-beta-session'}],total:1,complete:true};
    if(route.startsWith('/api/workspace/tool-session'))return {payload:{format:'wystawiacz-beta-session',products:[{title:'Preview auction',betaComment:'Preserved comment',price:'12',status:'Draft'}]}};
    const id = new URL(route,'https://fixture.test').searchParams.get('id');
    if(options.method==='PUT') {
      writeAttempts++;
      if(offline)throw TypeError('Network request failed');
      const body=JSON.parse(options.body),old=remote.get(id);
      assert.equal(body.revision,old?.revision||0);
      assert.equal(options.body.includes('file:///'),false);
      const saved={owner,revision:(old?.revision||0)+1,payload:body.payload};
      writes.push(id);remote.set(id,saved);return saved;
    }
    return remote.get(id);
  };
  const slots=[],effects=[],timers=new Map();let cursor=0,timerId=0,changed=false,tree;
  const hooks = {
    useState(initial) {const i=cursor++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return [slots[i],value=>{const next=typeof value==='function'?value(slots[i]):value;if(!Object.is(next,slots[i])){slots[i]=next;changed=true;}}];},
    useRef(initial) {const i=cursor++;return slots[i]||(slots[i]={current:initial});},
    useEffect(callback,deps) {const i=cursor++,old=slots[i];if(!old||!deps||deps.some((value,j)=>!Object.is(value,old.deps[j]))){effects.push(()=>{old?.cleanup?.();slots[i]={deps,cleanup:callback()};});}}
  };
  const jsx=(type,props)=>({type,props});
  const rn = Object.fromEntries(['Alert','BackHandler','Image','Pressable','ScrollView','Switch','Text','TextInput','View'].map(name=>[name,name]));
  let appState;
  Object.assign(rn,{AppState:{addEventListener:(_event,callback)=>{appState=callback;return {remove(){}};}},BackHandler:{addEventListener:()=>({remove(){}})},Platform:{OS:'android',Version:35},StyleSheet:{create:value=>value,absoluteFill:{}},useWindowDimensions:()=>({width:400,height:800})});
  const mocks={react:hooks,'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':rn,'expo-camera':{CameraView:'CameraView',useCameraPermissions:()=>[{granted:false},async()=>({granted:false})]},'expo-media-library':{usePermissions:()=>[{},async()=>({granted:false})]},'expo-crypto':{randomUUID},'expo-image-picker':{},'expo-speech-recognition':{ExpoSpeechRecognitionModule:{stop(){},abort(){}},useSpeechRecognitionEvent(){}},'./native-photo':{},'./ui':{Button:'Button',Row:'Row',ui:{}}};
  mocks['./native-photo'].photoBatches=()=>[];
  const output=ts.transpileModule(readFileSync(path.join(__dirname,'CaptureScreen.tsx'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
  const module={exports:{}};
  new Function('require','module','exports','setTimeout','clearTimeout','setInterval','clearInterval',output)(name=>name in mocks?mocks[name]:mod(name.slice(2)),module,module.exports,(callback)=>{const id=++timerId;timers.set(id,callback);return id;},id=>timers.delete(id),()=>++timerId,()=>{});
  function render() {
    for(let i=0;i<20;i++) {
      changed=false;cursor=0;tree=module.exports.CaptureScreen({repository:repo,api,visible:true,onBusyChange(){}});
      effects.splice(0).forEach(effect=>effect());
      if(!changed)return;
    }
    throw Error('Mock screen did not settle');
  }
  async function settle() {for(let i=0;i<30;i++)await Promise.resolve();render();}
  function nodes(node) {if(!node||typeof node!=='object')return [];if(Array.isArray(node))return node.flatMap(nodes);return [node,...nodes(node.props?.children)];}
  function press(label) {const button=nodes(tree).find(node=>node.type==='Button'&&JSON.stringify(node.props.children).includes(label));assert.ok(button,'Missing button '+label);button.props.onPress();}
  render();await settle();
  for(const [id,callback] of [...timers]){timers.delete(id);callback();}
  await settle();
  assert.equal(writes.length,2,'Autosave drains all owner drafts despite a legacy false setting');
  assert.ok(repo.list().every(value=>!value.dirty));
  press('Opcje');await settle();
  const before=JSON.stringify(repo.list());
  press('Desktop preview');await settle();
  assert.equal(JSON.stringify(repo.list()),before,'Read-only workspace selection cannot create or change captures');
  assert.ok(JSON.stringify(tree).includes('Preview auction'));
  assert.ok(JSON.stringify(tree).includes('Tylko odczyt'));
  appState('background');render();appState('active');await settle();
  assert.equal(writes.length,2,'Resume never rewrites already-confirmed sessions');
  offline=true;repo.put({...repo.get(a.id).capture,name:'Offline edit'});
  appState('background');render();appState('active');await settle();
  for(const [id,callback] of [...timers]){timers.delete(id);callback();}
  await settle();
  assert.equal(writeAttempts,3);assert.equal(repo.get(a.id).dirty,true);
  assert.equal(timers.size,0,'Failed offline writes do not enter an automatic write loop');
  offline=false;appState('background');render();appState('active');await settle();
  for(const [id,callback] of [...timers]){timers.delete(id);callback();}
  await settle();
  assert.equal(writeAttempts,4);assert.equal(repo.get(a.id).dirty,false,'Online resume saves the preserved edit');
}
async function main() {
  const repo = repository(), original = newCapture(id,randomUUID());
  original.name = 'Same name'; repo.put(original);
  const another = newCapture(randomUUID(),randomUUID()); another.name = original.name; repo.put(another);
  const merged = mergeSessions([row,{id:workspaceId,workspaceId,name:'Same name'}],repo.list());
  assert.equal(merged.length,3,'Group by capture ID, never by display name or colliding workspace ID');
  assert.equal(merged.find(value => value.captureId === id).badge,'Offline');
  assert.equal(merged.filter(value => value.captureId === id).length,1);
  let calls = [];
  const pages = await readSessionDirectory(async route => { calls.push(route); return calls.length === 1 ? {sessions:[row],nextOffset:100,complete:true} : {sessions:[{id:workspaceId,workspaceId,name:'Desktop'}],nextOffset:null,complete:true}; });
  assert.equal(pages.sessions.length,2); assert.match(calls[1],/offset=100/);
  for (const status of [401,403,429,500,503,0]) {
    calls = [];
    await assert.rejects(readSessionDirectory(async route => {calls.push(route); throw new ApiError('fixture',status);}),/fixture/);
    assert.equal(calls.length,1,'No fallback may hide authorization, offline or server errors');
  }
  calls = [];
  const fallback = await readSessionDirectory(async route => {calls.push(route);if(calls.length===1)throw new ApiError('missing',404);return {sessions:[{id,name:'Old'}]};});
  assert.match(fallback.notice,/Starszy serwer/); assert.equal(fallback.sessions[0].captureId,id);
  for (const data of [{sessions:[row],complete:false},{sessions:[row],errors:[{source:'workspace'}]},{sessions:[row],partial:true},{sessions:[{id,name:'Unknown'}]}]) {
    await assert.rejects(readSessionDirectory(async () => data));
  }
  await assert.rejects(readSessionDirectory(async () => ({sessions:[],nextOffset:100})),/paginacja/);
  await assert.rejects(readSessionDirectory(async () => ({sessions:[row],total:2})),/wszystkich sesji/);
  await assert.rejects(readSessionDirectory(async () => ({sessions:[row,row]})),/Powtorzona/);
  let result = await readCaptureSession(repo,async () => ({owner,revision:2,payload:manifest({...original,name:'Remote change'})}),id);
  assert.match(result.warning,/Konflikt/); assert.equal(repo.get(id).capture.name,'Same name'); assert.equal(repo.get(id).dirty,true);
  repo.save({...repo.get(id),dirty:false,serverRevision:1});
  result = await readCaptureSession(repo,async () => {
    repo.put({...repo.get(id).capture,name:'Typed while loading'});
    return {owner,revision:3,payload:manifest({...original,name:'Remote newer'})};
  },id);
  assert.equal(result.draft.capture.name,'Typed while loading'); assert.match(result.warning,/Konflikt/);
  repo.save({...repo.get(id),dirty:false,serverRevision:4});
  result = await readCaptureSession(repo,async () => ({owner,revision:2,payload:manifest(original)}),id);
  assert.equal(result.draft.serverRevision,4,'Older server data cannot replace a newer phone copy');
  const before = JSON.stringify(repo.get(id));
  await assert.rejects(readCaptureSession(repo,async () => ({owner:randomUUID(),revision:5,payload:manifest(original)}),id),/konto/);
  assert.equal(JSON.stringify(repo.get(id)),before);
  const photo = {id:randomUUID(),name:'WYST.jpg',mime:'image/jpeg',size:10,sha256:'a'.repeat(64),uri:'file:///original.jpg',inGallery:true};
  photo.name = photoName(original.parts[0].id,photo.id,photo.mime);
  const withPhoto = {...original,parts:original.parts.map(part => ({...part,photos:[photo]}))};
  repo.save({...repo.get(id),capture:withPhoto,dirty:false,serverRevision:4});
  result = await readCaptureSession(repo,async () => ({owner,revision:5,payload:manifest({...withPhoto,name:'Updated desktop'})}),id);
  assert.equal(result.draft.capture.parts[0].photos[0].uri,photo.uri);
  assert.equal(result.draft.capture.parts[0].photos[0].inGallery,true);
  const previewPayload = {format:'wystawiacz-beta-session',phoneSessionId:id,products:[{title:'Module',betaComment:'Test comment',price:'123.45',betaAIStatus:'ready',photoNames:['one.jpg'],image:'not rendered'}]};
  const previewBefore = JSON.stringify(previewPayload), repoBefore = JSON.stringify(repo.list());
  assert.deepEqual(workspacePreview(previewPayload),[{title:'Module',comment:'Test comment',price:'123.45',status:'ready'}]);
  assert.equal(JSON.stringify(previewPayload),previewBefore); assert.equal(JSON.stringify(repo.list()),repoBefore);
  assert.throws(() => workspacePreview({format:'unknown',products:[]}),/format/);
  assert.deepEqual(workspacePreview({format:'wystawiacz-allegro-session',products:[]}),[]);
  let requests = 0;
  const api = createApi({getToken:async () => 'fixture',identity:() => ({id:owner})},owner,async (_url,options) => {requests++;assert.equal(options.headers.Authorization,'Bearer fixture');return Response.json({owner});});
  for (const route of ['/api/workspace/unified-sessions','/api/workspace/session?id='+id,'/api/workspace/tool-session?id='+workspaceId]) {
    await api(route);
    for (const method of ['POST','PUT','PATCH','DELETE','HEAD']) await assert.rejects(api(route,{method}),/Niedozwolony/);
    await assert.rejects(api(route,{body:'{}'}),/Niedozwolony/);
  }
  for (const route of ['/api/workspace/preferences','/api/workspace/sessions','/api/workspace/session/extra','/api/capture/../workspace/session','/api/capture/%2e%2e/workspace/session','/api/workspace/session#hidden']) await assert.rejects(api(route,{method:'PUT'}),/Niedozwolony/);
  assert.equal(requests,3);
  const screen = readFileSync(path.join(__dirname,'CaptureScreen.tsx'),'utf8');
  assert.equal(screen.includes('value={settings.autoSync}'),false,'No optional autosave switch');
  assert.ok(screen.includes('repo.list().filter(value=>value.dirty)'),'All owner drafts are considered for autosave');
  assert.ok(screen.includes("setView('preview')"),'Workspace selection opens a read-only panel');
  await screenWorkflow();
  console.log('PASS native session directory and mocked screen: ID merge, pagination, visible 404-only fallback, partial errors, dirty/in-flight conflicts, local photos, read-only preview, API allowlist, always-on multi-draft autosave, offline suppression and online resume. All network calls mocked.');
}
main().catch(error => {console.error(error);process.exitCode=1;});

import { readFile, writeFile } from 'node:fs/promises';
import ts from 'typescript';
const source = await readFile(new URL('../lib/combined-inventory.ts',import.meta.url),'utf8');
const native = source.replace('import type { OvokoReadRow } from "./ovoko-read";', 'import type { OvokoReadRow } from "./portal-types";').replace('import type { OvokoTransfer } from "./ovoko-transfer-client";', 'import type { OvokoTransfer } from "./portal-types";');
await writeFile(new URL('../mobile/src/combined-inventory.ts',import.meta.url),native);
console.log('Native inventory uses the unchanged canonical grouping, filtering and withdrawal expansion.');
const client = await readFile(new URL('../lib/combined-inventory-client.ts',import.meta.url),'utf8');
const ast = ts.createSourceFile('client.ts',client,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
const edits = [];
for (const node of ast.statements) {
  if(ts.isImportDeclaration(node)) edits.push({start:node.getFullStart(),end:node.end});
  else for(const mod of node.modifiers || []) if(mod.kind===ts.SyntaxKind.ExportKeyword)edits.push({start:mod.getStart(ast),end:mod.end});
}
let body = client;
for(const edit of edits.sort((a,b)=>b.start-a.start))body=body.slice(0,edit.start)+body.slice(edit.end);
body=body.replaceAll('signal.throwIfAborted()', 'assertNotAborted(signal)').replaceAll('new DOMException("Aborted", "AbortError")','Object.assign(new Error("Odczyt przerwany."),{name:"AbortError"})');
const header = `// Generated from lib/combined-inventory-client.ts; do not edit the portal logic here.
import { emptyCombinedSnapshot, type CombinedSnapshot, type AllegroInventoryRow } from './combined-inventory';
import type { OvokoTransfer, OvokoReadResult } from './portal-types';
import type { Api } from './api';
type AccountInfo = {isAdmin:boolean;account:{email:string};access?:{allowed:boolean;reason:string}};
function assertNotAborted(signal:AbortSignal){if(signal.aborted)throw Object.assign(new Error('Odczyt przerwany.'),{name:'AbortError'});}
export function createInventoryLoader(api:Api,owner:string){
 let cached:CombinedSnapshot|undefined,cacheTime=0;
 const accountRequest=<T>(path:string)=>api<T>('/api/account'+path);
 const allegroRequest=<T>(path:string,options:RequestInit={})=>api<T>('/api/allegro'+path,options);
 const ovokoTransferRequest=<T>(payload:unknown,signal:AbortSignal)=>api<T>('/api/ovoko/transfer-inventory',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal});
 const createSupabaseBrowserClient=()=>({auth:{getSession:async()=>({data:{session:{user:{id:owner},access_token:''}}})}});
 const readInventoryCache=async(_owner:string)=>Date.now()-cacheTime<300000?cached:undefined;
 const writeInventoryCache=async(_owner:string,value:CombinedSnapshot)=>{cached=value;cacheTime=Date.now();};
 const clearInventoryCache=async(_owner:string)=>{cached=undefined;};
`;
// The web origin/auth/cache adapters are substituted; grouping and portal checks stay canonical.
const adapted = header + body.replaceAll('const response = await fetch(`/api/ovoko/${path}`,', 'const response = await nativeFetch(`/api/ovoko/${path}`,') + '\nreturn loadCombinedInventory;\n}\n';
const withTransport = adapted.replace(' let cached:CombinedSnapshot|undefined,cacheTime=0;', ` let cached:CombinedSnapshot|undefined,cacheTime=0;
 const nativeFetch=async(path:string,options:RequestInit)=>{const data=await api(path,options);return{ok:true,json:async()=>data};};`);
await writeFile(new URL('../mobile/src/inventory-loader.ts',import.meta.url),withTransport);
await writeFile(new URL('../mobile/src/capture-wire.ts',import.meta.url),await readFile(new URL('../lib/mobile-capture.ts',import.meta.url),'utf8'));
const camera=await readFile(new URL('../lib/mobile-camera.ts',import.meta.url),'utf8');
const cameraAst=ts.createSourceFile('camera.ts',camera,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
await writeFile(new URL('../mobile/src/camera-crop.ts',import.meta.url),cameraAst.statements.filter(node=>node.name&&['CameraMode','cameraCrop'].includes(node.name.text)).map(node=>node.getText(cameraAst)).join('\n'));

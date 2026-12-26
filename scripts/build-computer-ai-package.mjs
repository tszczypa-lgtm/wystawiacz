import {readFile,writeFile} from 'node:fs/promises';
import ts from 'typescript';
const code=ts.transpileModule(await readFile(new URL('../mobile/src/zip.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {writeZip}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const names=['START-KOMPUTER-AI.cmd','komputer-ai.mjs','local-photo-worker.mjs','local-draft-worker.mjs','KOMPUTER-AI-START.md'];
const entries=[];for(const name of names){const bytes=await readFile(new URL('../public/'+name,import.meta.url));entries.push({name,size:bytes.length,read:async()=>bytes});}
const chunks=[];await writeZip(entries,bytes=>chunks.push(Buffer.from(bytes)));await writeFile(new URL('../public/komputer-ai.zip',import.meta.url),Buffer.concat(chunks));console.log('Prepared one computer AI package: '+names.join(', ')+'. No credentials.');

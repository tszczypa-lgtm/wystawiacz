import {mkdir,readFile,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
const root=new URL("../public/wystawiacz/photo-background-assets/",import.meta.url);
const files=[
  ["ort-1.23.2/ort.wasm.bundle.min.mjs","https://cdn.jsdelivr.net/npm/onnxruntime-web@1.23.2/dist/ort.wasm.bundle.min.mjs","ys47mL7kXBxA7QTge5hPtmASrKy3AuauzZAII5vzXpk="],
  ["ort-1.23.2/ort-wasm-simd-threaded.mjs","https://cdn.jsdelivr.net/npm/onnxruntime-web@1.23.2/dist/ort-wasm-simd-threaded.mjs","kKVX0VwCusRQTZW2f0MdhZRjXtKgpip/LNg9CQ/5HT4="],
  ["ort-1.23.2/ort-wasm-simd-threaded.wasm","https://cdn.jsdelivr.net/npm/onnxruntime-web@1.23.2/dist/ort-wasm-simd-threaded.wasm","ReruJ3Ya2IN0Ko1Lj84VONYM5DtRrfFyb6/MxZuMGhU="],
  ["u2netp-309c8469.onnx","https://huggingface.co/edgetools/u2netp/resolve/25dee37ab19c5b6ad64ba6578eba63f1ae07720c/u2netp.onnx",Buffer.from("309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8","hex").toString("base64")],
  ["ONNX-Runtime-LICENSE.txt","https://cdn.jsdelivr.net/gh/microsoft/onnxruntime@v1.22.0/LICENSE"],
  ["ONNX-Runtime-ThirdPartyNotices.txt","https://cdn.jsdelivr.net/gh/microsoft/onnxruntime@v1.22.0/ThirdPartyNotices.txt"],
  ["U2-Net-LICENSE.txt","https://raw.githubusercontent.com/xuebinqin/U-2-Net/master/LICENSE"],
];
const manifest=[];
for(const [name,url,expected] of files){
  const target=new URL(name,root);let bytes;
  try{const saved=await readFile(target);if(expected&&createHash("sha256").update(saved).digest("base64")===expected)bytes=saved;}catch{/* Download missing assets. */}
  if(!bytes){const response=await fetch(url,{signal:AbortSignal.timeout(120000)});if(!response.ok)throw Error(`${name}: HTTP ${response.status}`);bytes=Buffer.from(await response.arrayBuffer());}
  if(bytes.length>24*1024*1024)throw Error(`${name} exceeds static asset size limit`);
  const hash=createHash("sha256").update(bytes).digest("base64");if(expected&&hash!==expected)throw Error(`Integrity mismatch: ${name}`);
  await mkdir(new URL(".",target),{recursive:true});await writeFile(target,bytes);
  manifest.push({file:name,bytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex"),source:url});
  console.log(name,bytes.length);
}
await writeFile(new URL("manifest.json",root),JSON.stringify({runtime:"onnxruntime-web@1.23.2",model:"U2-Net-p (Qin et al., 2020)",files:manifest},null,2)+"\n");

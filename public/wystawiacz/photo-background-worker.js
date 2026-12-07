// U2-Net by Qin et al. (Apache-2.0), mirrored unchanged; ONNX Runtime (MIT).
// https://github.com/xuebinqin/U-2-Net / https://onnxruntime.ai/
// All assets are served by Wystawiacz; source photos stay on the device.
const assets=new URL("photo-background-assets/",self.location.href);
const root=new URL("ort-1.23.2/",assets).href;
const modelUrl=new URL("u2netp-309c8469.onnx",assets).href;
const modelHash="309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8";
let session;
function problem(message){const error=new Error(message);error.userFacing=true;return error;}
async function model(){
  let cache;try{cache=await caches.open("wystawiacz-background-model-v1");}catch{/* Browser HTTP caching still works. */}
  let cached;try{cached=await cache?.match(modelUrl);}catch{cache=undefined;}
  const response=cached||await fetch(modelUrl,{credentials:"omit",signal:AbortSignal.timeout(45000)});
  if(!response.ok)throw problem(`Nie pobrano modelu z serwera Wystawiacza (HTTP ${response.status}). Odswiez strone i sprobuj ponownie.`);
  const bytes=await response.arrayBuffer();
  const hash=[...new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))].map(n=>n.toString(16).padStart(2,"0")).join("");
  if(hash!==modelHash){await cache?.delete(modelUrl);throw problem("Nieprawidlowa suma kontrolna modelu. Plik zdjecia pozostal bez zmian.");}
  if(!cached)try{await cache?.put(modelUrl,new Response(bytes));}catch{/* Caching is optional. */}
  return bytes;
}
self.onmessage=async({data})=>{
  let image,stage="photo";
  try{
    if(!data.file||typeof data.file.arrayBuffer!=="function")throw problem("Brak lokalnego zdjecia do edycji.");
    image=await createImageBitmap(data.file);
    if(image.width*image.height>40000000)throw problem("Zdjecie przekracza limit 40 MP.");
    stage="runtime";
    self.postMessage({type:"progress",message:"Pobieram narzedzie usuwania tla z Wystawiacza..."});
    const ort=await import(root+"ort.wasm.bundle.min.mjs");
    ort.env.wasm.wasmPaths=root;ort.env.wasm.numThreads=1;ort.env.wasm.proxy=false;
    if(!session){
      stage="model";self.postMessage({type:"progress",message:"Pobieram model z Wystawiacza (ok. 5 MB przy pierwszym uzyciu)..."});
      const bytes=await model();
      stage="engine";self.postMessage({type:"progress",message:"Uruchamiam lokalny silnik usuwania tla..."});
      session=await ort.InferenceSession.create(bytes,{executionProviders:["wasm"],graphOptimizationLevel:"all"});
    }
    stage="inference";
    const size=320,area=size*size,small=new OffscreenCanvas(size,size),context=small.getContext("2d");
    context.drawImage(image,0,0,size,size);
    const pixels=context.getImageData(0,0,size,size).data,input=new Float32Array(area*3),mean=[0.485,0.456,0.406],std=[0.229,0.224,0.225];
    let maxValue=1;for(let i=0;i<pixels.length;i+=4)maxValue=Math.max(maxValue,pixels[i],pixels[i+1],pixels[i+2]);
    for(let i=0;i<area;i++)for(let channel=0;channel<3;channel++)input[channel*area+i]=(pixels[i*4+channel]/maxValue-mean[channel])/std[channel];
    self.postMessage({type:"progress",message:"Usuwam tlo na tym komputerze..."});
    const tensor=new ort.Tensor("float32",input,[1,3,size,size]);
    const outputs=await session.run({[session.inputNames[0]]:tensor}),prediction=outputs[session.outputNames[0]].data;
    let min=Infinity,max=-Infinity;for(const value of prediction){min=Math.min(min,value);max=Math.max(max,value);}
    if(prediction.length!==area||!Number.isFinite(min)||!Number.isFinite(max)||max-min<1e-6)throw problem("Nie wykryto wyraznego przedmiotu. Wybierz inne zdjecie lub uzyj gumki.");
    const mask=context.createImageData(size,size);
    for(let i=0;i<area;i++){const value=Math.round((prediction[i]-min)/(max-min)*255);mask.data.set([value,value,value,255],i*4);}
    context.putImageData(mask,0,0);
    const output=new OffscreenCanvas(image.width,image.height),out=output.getContext("2d");
    out.imageSmoothingEnabled=true;out.imageSmoothingQuality="high";out.drawImage(small,0,0,output.width,output.height);
    const alpha=out.getImageData(0,0,output.width,output.height).data;
    out.clearRect(0,0,output.width,output.height);out.drawImage(image,0,0);
    const original=out.getImageData(0,0,output.width,output.height);
    for(let i=3;i<original.data.length;i+=4)original.data[i]=Math.round(original.data[i]*alpha[i-3]/255);
    out.putImageData(original,0,0);
    for(const result of Object.values(outputs))result.dispose?.();tensor.dispose?.();
    const blob=await output.convertToBlob({type:"image/png"});
    self.postMessage({type:"done",blob});
  }catch(error){
    const messages={runtime:"Nie pobrano silnika usuwania tla z Wystawiacza. Odswiez strone i sprobuj ponownie.",model:"Nie pobrano modelu usuwania tla z Wystawiacza. Sprawdz polaczenie i sprobuj ponownie.",engine:"Nie uruchomiono silnika usuwania tla. Sprawdz polaczenie i aktualizacje przegladarki.",inference:"Nie udalo sie przetworzyc zdjecia. Sprobuj ponownie lub uzyj gumki.",photo:"Nie mozna odczytac tego zdjecia."};
    self.postMessage({type:"error",code:`background_${stage}`,message:error.userFacing?error.message:messages[stage],detail:String(error.message||error).slice(0,1000)});
  }
  finally{image?.close();}
};

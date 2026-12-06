// U2-Net by Qin et al. (Apache-2.0), mirrored unchanged; ONNX Runtime (MIT).
// https://github.com/xuebinqin/U-2-Net / https://onnxruntime.ai/
// Only runtime/model downloads leave the device, never the source photo.
const root="https://cdn.jsdelivr.net/npm/onnxruntime-web@1.23.2/dist/";
const modelUrl="https://huggingface.co/edgetools/u2netp/resolve/25dee37ab19c5b6ad64ba6578eba63f1ae07720c/u2netp.onnx";
const modelHash="309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8";
let session;
async function model(){
  let cache;try{cache=await caches.open("wystawiacz-background-model-v1");}catch{/* Browser HTTP caching still works. */}
  const cached=await cache?.match(modelUrl);
  const response=cached||await fetch(modelUrl,{credentials:"omit"});
  if(!response.ok)throw Error("Nie pobrano modelu usuwania tla. Sprawdz internet i sprobuj ponownie.");
  const bytes=await response.arrayBuffer();
  const hash=[...new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))].map(n=>n.toString(16).padStart(2,"0")).join("");
  if(hash!==modelHash){await cache?.delete(modelUrl);throw Error("Nieprawidlowa suma kontrolna modelu. Plik zdjecia pozostal bez zmian.");}
  if(!cached)try{await cache?.put(modelUrl,new Response(bytes));}catch{/* Caching is optional. */}
  return bytes;
}
self.onmessage=async({data})=>{
  let image;
  try{
    if(!data.file||typeof data.file.arrayBuffer!=="function")throw Error("Brak lokalnego zdjecia do edycji.");
    image=await createImageBitmap(data.file);
    if(image.width*image.height>40000000)throw Error("Zdjecie przekracza limit 40 MP.");
    self.postMessage({type:"progress",message:"Przygotowuje model lokalny (ok. 5 MB przy pierwszym uzyciu)..."});
    const ort=await import(root+"ort.bundle.min.mjs");
    ort.env.wasm.wasmPaths=root;ort.env.wasm.numThreads=1;ort.env.wasm.proxy=false;
    session ||= await ort.InferenceSession.create(await model(),{executionProviders:["wasm"],graphOptimizationLevel:"all"});
    const size=320,area=size*size,small=new OffscreenCanvas(size,size),context=small.getContext("2d");
    context.drawImage(image,0,0,size,size);
    const pixels=context.getImageData(0,0,size,size).data,input=new Float32Array(area*3),mean=[0.485,0.456,0.406],std=[0.229,0.224,0.225];
    let maxValue=1;for(let i=0;i<pixels.length;i+=4)maxValue=Math.max(maxValue,pixels[i],pixels[i+1],pixels[i+2]);
    for(let i=0;i<area;i++)for(let channel=0;channel<3;channel++)input[channel*area+i]=(pixels[i*4+channel]/maxValue-mean[channel])/std[channel];
    self.postMessage({type:"progress",message:"Usuwam tlo na tym komputerze..."});
    const tensor=new ort.Tensor("float32",input,[1,3,size,size]);
    const outputs=await session.run({[session.inputNames[0]]:tensor}),prediction=outputs[session.outputNames[0]].data;
    let min=Infinity,max=-Infinity;for(const value of prediction){min=Math.min(min,value);max=Math.max(max,value);}
    if(prediction.length!==area||!Number.isFinite(min)||!Number.isFinite(max)||max-min<1e-6)throw Error("Nie wykryto wyraznego przedmiotu. Wybierz inne zdjecie lub uzyj gumki.");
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
  }catch(error){self.postMessage({type:"error",message:error.message||"Nie udalo sie usunac tla."});}
  finally{image?.close();}
};

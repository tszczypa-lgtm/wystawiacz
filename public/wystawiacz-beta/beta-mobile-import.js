(function(){
 const panel=document.createElement("details");panel.className="beta-session-tools";panel.id="betaMobileImport";
 panel.innerHTML='<summary>Sesje z telefonu</summary><p>Na telefonie zrob zdjecia, nagraj komentarze i zapisz sesje na serwerze. Pobierz ZIP ze zdjeciami, rozpakuj na komputerze i wskaz folder zdjec w Becie.</p><div class="beta-actions"><a href="/telefon" target="_blank" rel="noopener">Aplikacja na telefon / instalacja i QR</a><button type="button" id="betaMobileList">Odczytaj sesje telefonu</button><select id="betaMobileSession" aria-label="Sesja z telefonu"></select><button type="button" id="betaMobileApply">Importuj / uzupelnij zdjecia</button><button type="button" id="betaMobileCancel" disabled>Anuluj odczyt</button></div><p id="betaMobileStatus" role="status"></p>';
 document.querySelector(".session-actions").append(panel);
 const el=id=>document.getElementById(id),uuid=/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
 let busy=false,controller;
 const status=message=>{el("betaMobileStatus").textContent=message;};
 function controls(){el("betaMobileList").disabled=el("betaMobileApply").disabled=el("betaMobileSession").disabled=busy;el("betaMobileCancel").disabled=!busy;}
 async function request(path,blob=false){const token=await window.getWystawiaczToken(),response=await fetch(`/api/capture/${path}`,{headers:{Authorization:`Bearer ${token}`},cache:"no-store",signal:AbortSignal.any([controller.signal,AbortSignal.timeout(40000)])});if(!response.ok)throw Error((await response.json()).message||"Nie odczytano sesji.");if(blob)return response.blob();const data=await response.json();if(data.owner!==window.BetaOwner)throw Error("Zmieniono konto. Niczego nie zaimportowano.");return data;}
 async function run(action){if(busy)return;if(!window.BetaWorkflow.canEdit())return;busy=true;controller=new AbortController();controls();try{await action();}catch(error){status(error.name==="AbortError"?"Anulowano. Dane pozostaly bez zmian.":error.message);}finally{busy=false;controller=null;controls();}}
 el("betaMobileCancel").onclick=()=>controller?.abort();
 el("betaMobileList").onclick=()=>void run(async()=>{const data=await request("sessions");el("betaMobileSession").replaceChildren();for(const session of data.sessions||[]){if(!uuid.test(session.id))continue;const option=document.createElement("option");option.value=session.id;option.textContent=session.name;el("betaMobileSession").append(option);}status(`Sesje na serwerze: ${el("betaMobileSession").options.length}.`);});
 const hash=async blob=>[...new Uint8Array(await crypto.subtle.digest("SHA-256",await blob.arrayBuffer()))].map(value=>value.toString(16).padStart(2,"0")).join("");
 el("betaMobileApply").onclick=()=>void run(async()=>{
  const id=el("betaMobileSession").value;if(!uuid.test(id))throw Error("Odczytaj i wybierz sesje telefonu.");
  const data=await request(`session?id=${id}`),session=data.payload;
  const products=state.products,targetId=activeProductId,checkedFiles=new Map();
  if(session?.format!=="wystawiacz-mobile-capture-v1"||session.id!==id||!Array.isArray(session.parts)||session.parts.length>200)throw Error("Nieprawidlowa sesja telefonu.");
  const items=[],ids=new Set();let missing=0,audioMissing=0;
  for(const part of session.parts){
   if(!part||!uuid.test(part.id)||ids.has(part.id)||typeof part.comment!=="string"||part.comment.length>6000||!Array.isArray(part.photos)||part.photos.length>40)throw Error("Nieprawidlowa czesc telefonu.");ids.add(part.id);
   if(!part.photos.length&&!part.comment.trim()&&!part.audio)continue;
   status(`Sprawdzam czesc ${items.length+1}: zdjecia i nagranie...`);const photoNames=[];
   for(const photo of part.photos){if(!photo||typeof photo.name!=="string"||!/^WYST_[a-f\d-]+_[a-f\d-]+\.(jpg|png|webp)$/i.test(photo.name)||!/^[a-f\d]{64}$/.test(photo.sha256))throw Error("Nieprawidlowy opis zdjecia.");const local=state.localPhotosByName.get(photo.name);if(!local?.file){missing++;continue;}if(await hash(local.file)!==photo.sha256)throw Error(`Zdjecie ${photo.name} ma inna zawartosc. Przerwano bez dopisania aukcji.`);checkedFiles.set(photo.name,local.file);photoNames.push(photo.name);}
   let audioBlob;
   if(part.audio){if(!uuid.test(part.audio.id)||!/^[a-f\d]{64}$/.test(part.audio.sha256))throw Error("Nieprawidlowy komentarz audio.");try{audioBlob=await request(`audio?id=${id}&partId=${part.id}&audioId=${part.audio.id}`,true);if(audioBlob.size>8*1024*1024||await hash(audioBlob)!==part.audio.sha256)throw Error("Niezgodne nagranie.");}catch(error){if(controller.signal.aborted)throw error;audioBlob=undefined;audioMissing++;}}
   items.push({id:part.id,comment:part.comment,photoNames,expectedPhotos:part.photos.map(photo=>photo.name),audioBlob});
  }
  if(controller.signal.aborted)throw new DOMException("Anulowano","AbortError");
  if(state.products!==products||activeProductId!==targetId||[...checkedFiles].some(([name,file])=>state.localPhotosByName.get(name)?.file!==file))throw Error("Zmieniono sesje lub zdjecia podczas odczytu. Ponow import; niczego nie dopisano.");
  if(!items.length)throw Error("Sesja nie zawiera przygotowanych czesci.");
  await window.BetaWorkflow.importCapture(id,items);
  status(`Zaimportowano/uzupelniono ${items.length} czesci. Brakujace zdjecia: ${missing}; nagrania: ${audioMissing}. Istniejacych komentarzy i poprawionych pol nie nadpisano. Niczego nie wystawiono.${missing?" Wskaz folder rozpakowanych zdjec i ponow import tej sesji.":""}${audioMissing?" Zsynchronizuj nagrania na telefonie i ponow import.":""}`);
 });
})();

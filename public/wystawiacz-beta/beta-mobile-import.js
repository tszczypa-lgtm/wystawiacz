(function(){
 const panel=document.createElement("details");panel.className="beta-session-tools";panel.id="betaMobileImport";
 panel.innerHTML='<summary>Sesje z telefonu</summary><p>Wskaz rozpakowany folder ZIP. Plik sesja-telefon.json automatycznie podzieli zdjecia i przypisze komentarze. Bez tego pliku wybierz sesje z serwera albo otworz ja ponizej.</p><div class="beta-actions"><button type="button" id="betaMobileFolder">Wybierz rozpakowany folder ZIP</button><a href="/telefon" target="_blank" rel="noopener">Aplikacja na telefon / instalacja i QR</a><button type="button" id="betaMobileList">Odczytaj sesje telefonu</button><select id="betaMobileSession" aria-label="Sesja z telefonu"></select><button type="button" id="betaMobileApply">Importuj / uzupelnij zdjecia</button><button type="button" id="betaMobileFile">Otworz sesje z ZIP / JSON</button><input id="betaMobileFileInput" type="file" accept=".json,application/json" hidden><button type="button" id="betaMobileCancel" disabled>Anuluj odczyt</button></div><p id="betaMobileAccount"></p><p id="betaMobileStatus" role="status"></p>';
 document.querySelector(".beta-mode-switch").after(panel);panel.hidden=window.BetaMode!=="phone";panel.open=window.BetaMode==="phone";
 const el=id=>document.getElementById(id),uuid=/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
 let busy=false,controller,localSession,pendingFolder;
 el("betaMobileAccount").textContent=`Konto Wystawiacza: ${window.BetaOwner}. Telefon musi uzywac tego samego konta.`;
 const status=(message,error=false)=>{el("betaMobileStatus").textContent=message;el("betaMobileStatus").setAttribute("role",error?"alert":"status");};
 function controls(){el("betaMobileFolder").disabled=el("betaMobileFile").disabled=el("betaMobileList").disabled=el("betaMobileApply").disabled=el("betaMobileSession").disabled=busy;el("betaMobileCancel").disabled=!busy;}
 async function request(path,blob=false){const token=await window.getWystawiaczToken(),response=await fetch(`/api/capture/${path}`,{headers:{Authorization:`Bearer ${token}`},cache:"no-store",signal:AbortSignal.any([controller.signal,AbortSignal.timeout(40000)])});if(!response.ok)throw Error((await response.json()).message||"Nie odczytano sesji.");if(blob)return response.blob();const data=await response.json();if(data.owner!==window.BetaOwner)throw Error("Zmieniono konto. Niczego nie zaimportowano.");return data;}
 async function run(action,requiresEdit=false){if(busy){status("Odczyt jest juz w toku. Mozesz uzyc Anuluj odczyt.");return;}if(requiresEdit&&!window.BetaWorkflow.canEdit()){status(window.BetaWorkflow.editBlockReason?.()||"Najpierw przywroc zapis Bety albo zakoncz przetwarzanie.",true);return;}busy=true;controller=new AbortController();controls();status("Odczytuje dane sesji...");try{await action();}catch(error){status(error.name==="AbortError"?"Anulowano. Dane pozostaly bez zmian.":error.message,true);}finally{busy=false;controller=null;controls();if(pendingFolder){const files=pendingFolder;pendingFolder=undefined;void importFolder(files);}}}
 el("betaMobileCancel").onclick=()=>controller?.abort();
 el("betaMobileList").onclick=()=>void run(async()=>{const selected=el("betaMobileSession").value,data=await request("sessions");localSession=undefined;el("betaMobileSession").replaceChildren();for(const session of data.sessions||[]){if(!uuid.test(session.id))continue;const option=document.createElement("option");option.value=session.id;option.textContent=session.name;el("betaMobileSession").append(option);}if([...el("betaMobileSession").options].some(option=>option.value===selected))el("betaMobileSession").value=selected;el("betaMobileAccount").textContent=`Konto Wystawiacza: ${data.accountLabel||data.owner} (ID: ${data.owner}).`;status(el("betaMobileSession").options.length?`Sesje na serwerze: ${el("betaMobileSession").options.length}.`:"Brak sesji na tym koncie. Na telefonie kliknij Zapisz sesje na komputer i poczekaj na Sesja na serwerze. Porownaj konto Wystawiacza na telefonie i tutaj; login Allegro nie jest kontem Wystawiacza.");});
 panel.addEventListener("toggle",()=>{if(panel.open&&!busy&&!localSession)el("betaMobileList").click();});
 el("betaMobileFolder").onclick=()=>relinkFolderInput.click();
 el("betaMobileFile").onclick=()=>el("betaMobileFileInput").click();
 async function readManifest(file){if(file.size>1024*1024)throw Error("Plik sesji przekracza 1 MB.");const payload=JSON.parse(await file.text());if(payload?.format!=="wystawiacz-mobile-capture-v1"||!uuid.test(payload.id)||typeof payload.name!=="string"||payload.name.length>120||!Array.isArray(payload.parts)||payload.parts.length>200)throw Error("Wybierz sesja-telefon.json z rozpakowanego ZIP, nie plik sesji standardowego Wystawiacza.");return payload;}
 function selectManifest(payload){localSession=payload;const option=document.createElement("option");option.value=payload.id;option.textContent=payload.name+" (z pliku)";el("betaMobileSession").replaceChildren(option);window.BetaWorkflow.showPhone();panel.open=true;}
 el("betaMobileFileInput").onchange=event=>{const file=event.target.files?.[0];event.target.value="";if(!file)return;void run(async()=>{selectManifest(await readManifest(file));status("Odczytano sesje z pliku. Wskaz folder zdjec - podzial i komentarze zostana wczytane automatycznie. Mozesz tez kliknac Importuj / uzupelnij zdjecia.");});};
 const hash=async blob=>[...new Uint8Array(await crypto.subtle.digest("SHA-256",await blob.arrayBuffer()))].map(value=>value.toString(16).padStart(2,"0")).join("");
 async function importSession(){
  if(!window.BetaWorkflow.canEdit())throw Error(window.BetaWorkflow.editBlockReason());
  const id=el("betaMobileSession").value;if(!uuid.test(id))throw Error("Odczytaj i wybierz sesje telefonu.");
  const session=localSession?.id===id?localSession:(await request(`session?id=${id}`)).payload;
  const products=state.products,targetId=activeProductId,checkedFiles=new Map();let byHash;
  async function findPhoto(photo,partId){const named=state.localPhotosByName.get(photo.name);if(named?.file){if(await hash(named.file)!==photo.sha256)throw Error(`Zdjecie ${photo.name} ma inna zawartosc. Przerwano bez dopisania aukcji.`);return named;}
   if(!byHash){byHash=new Map();for(const [name,local] of state.localPhotosByName){if(controller.signal.aborted)throw new DOMException("Anulowano","AbortError");if(local?.file){checkedFiles.set(name,local.file);const digest=await hash(local.file);byHash.set(digest,[...(byHash.get(digest)||[]),local]);}}}
   const candidates=byHash.get(photo.sha256)||[],linked=state.products.find(product=>product.id===partId&&product.mobileCaptureSessionId===id);return candidates.find(local=>linked?.photoNames?.includes(local.name))||candidates.find(local=>!state.products.some(product=>product.photoNames?.includes(local.name)))||candidates[0];
  }
  if(session?.format!=="wystawiacz-mobile-capture-v1"||session.id!==id||!Array.isArray(session.parts)||session.parts.length>200)throw Error("Nieprawidlowa sesja telefonu.");
  const items=[],ids=new Set();let missing=0,audioMissing=0;
  for(const part of session.parts){
   if(!part||!uuid.test(part.id)||ids.has(part.id)||typeof part.comment!=="string"||part.comment.length>6000||!Array.isArray(part.photos)||part.photos.length>40)throw Error("Nieprawidlowa czesc telefonu.");ids.add(part.id);
   if(!part.photos.length&&!part.comment.trim()&&!part.audio)continue;
   status(`Sprawdzam czesc ${items.length+1}: zdjecia i nagranie...`);const photoNames=[];
   for(const photo of part.photos){if(!photo||typeof photo.name!=="string"||!/^WYST_[a-f\d-]+_[a-f\d-]+\.(jpg|png|webp)$/i.test(photo.name)||!/^[a-f\d]{64}$/.test(photo.sha256))throw Error("Nieprawidlowy opis zdjecia.");const local=await findPhoto(photo,part.id);if(!local?.file){missing++;continue;}checkedFiles.set(local.name,local.file);photoNames.push(local.name);}
   let audioBlob;
   if(part.audio){if(!uuid.test(part.audio.id)||!/^[a-f\d]{64}$/.test(part.audio.sha256))throw Error("Nieprawidlowy komentarz audio.");try{audioBlob=await request(`audio?id=${id}&partId=${part.id}&audioId=${part.audio.id}`,true);if(audioBlob.size>8*1024*1024||await hash(audioBlob)!==part.audio.sha256)throw Error("Niezgodne nagranie.");}catch(error){if(controller.signal.aborted)throw error;audioBlob=undefined;audioMissing++;}}
   items.push({id:part.id,comment:part.comment,photoNames,expectedPhotos:part.photos.map(photo=>photo.name),audioBlob});
  }
  if(controller.signal.aborted)throw new DOMException("Anulowano","AbortError");
  if(state.products!==products||activeProductId!==targetId||[...checkedFiles].some(([name,file])=>state.localPhotosByName.get(name)?.file!==file))throw Error("Zmieniono sesje lub zdjecia podczas odczytu. Ponow import; niczego nie dopisano.");
  if(!items.length)throw Error("Sesja nie zawiera przygotowanych czesci.");
  await window.BetaWorkflow.importCapture(id,items);
  status(`Zaimportowano/uzupelniono ${items.length} czesci. Brakujace zdjecia: ${missing}; nagrania: ${audioMissing}. Recznie poprawionych komentarzy i pol nie nadpisano. Niczego nie wystawiono.${missing?" Wskaz folder rozpakowanych zdjec i ponow import tej sesji.":""}${audioMissing?" Zsynchronizuj nagrania na telefonie i ponow import.":""}`);
 }
 el("betaMobileApply").onclick=()=>void run(importSession,true);
 async function importFolder(files){
  const manifests=files.filter(file=>/^sesja-telefon(?: \(\d+\))?\.json$/i.test(file.name));
  if(!manifests.length&&!localSession)return;
  if(busy){pendingFolder=files;return;}
  await run(async()=>{
   if(manifests.length){const payload=await readManifest(manifests[0]);for(const file of manifests.slice(1)){if(JSON.stringify(await readManifest(file))!==JSON.stringify(payload))throw Error("Folder zawiera rozne sesje telefonu. Wybierz wlasciwy plik przez Otworz sesje z ZIP / JSON.");}selectManifest(payload);}
   if(!window.BetaWorkflow.canEdit()){status(window.BetaWorkflow.editBlockReason()+" Manifest jest juz odczytany; po przywroceniu kliknij Importuj / uzupelnij zdjecia.",true);return;}
   await importSession();
  });
 }
 document.addEventListener("wystawiacz-folder-loaded",event=>{void importFolder(event.detail.files);});
})();

(function(){
 const panel=document.createElement("details");panel.className="beta-session-tools";panel.id="betaMobileImport";
 panel.innerHTML='<summary>Sesje z telefonu</summary><p>Wybierz sesje z serwera i folder zdjec. Podzial aukcji i komentarze pobieramy z serwera; plik JSON nie jest wymagany.</p><div class="beta-actions"><button type="button" id="betaMobileFolder">Wybierz folder zdjec z telefonu</button><a href="/telefon" target="_blank" rel="noopener">Aplikacja na telefon / instalacja i QR</a><button type="button" id="betaMobileList">Odczytaj sesje telefonu</button><select id="betaMobileSession" aria-label="Sesja z telefonu"></select><button type="button" id="betaMobileNewWorkspace">Nowa sesja z telefonu - bez recznej listy</button><button type="button" id="betaMobileApply">Importuj / uzupelnij zdjecia</button><details><summary>Awaryjnie z pliku</summary><button type="button" id="betaMobileFile">Otworz sesje z ZIP / JSON</button><input id="betaMobileFileInput" type="file" accept=".json,application/json" hidden></details><button type="button" id="betaMobileCancel" disabled>Anuluj odczyt</button></div><p id="betaMobileAccount"></p><p id="betaMobileStatus" role="status"></p><button type="button" id="betaMobileRestore" hidden>Kontynuuj poprzednia liste i dolacz sesje</button>';
 document.querySelector(".beta-mode-switch").after(panel);panel.hidden=window.BetaMode!=="phone";panel.open=window.BetaMode==="phone";
 const el=id=>document.getElementById(id),uuid=/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
 let busy=false,controller,localSession,pendingFolder,lastFolderImages=[],lastCaptureRevision="";
 el("betaMobileAccount").textContent=`Konto Wystawiacza: ${window.BetaOwner}. Sesje z serwera wymagaja tego samego konta. Kopie JSON mozna importowac z innego konta.`;
 const status=(message,error=false)=>{el("betaMobileStatus").textContent=message;el("betaMobileStatus").setAttribute("role",error?"alert":"status");restoreControl();};
 function restoreControl(){const source=el("betaRestore"),button=el("betaMobileRestore");button.hidden=!source||source.hidden;button.disabled=busy;}
 function controls(){el("betaMobileNewWorkspace").disabled=el("betaMobileFolder").disabled=el("betaMobileFile").disabled=el("betaMobileList").disabled=el("betaMobileApply").disabled=el("betaMobileSession").disabled=busy;el("betaMobileCancel").disabled=!busy||!controller;restoreControl();}
 async function request(path,blob=false){const token=await window.getWystawiaczToken(),response=await fetch(`/api/capture/${path}`,{headers:{Authorization:`Bearer ${token}`},cache:"no-store",signal:AbortSignal.any([controller.signal,AbortSignal.timeout(40000)])});if(!response.ok)throw Error((await response.json()).message||"Nie odczytano sesji.");if(blob)return response.blob();const data=await response.json();if(data.owner!==window.BetaOwner)throw Error("Zmieniono konto. Niczego nie zaimportowano.");return data;}
 async function run(action,requiresEdit=false){if(busy){status("Odczyt jest juz w toku. Mozesz uzyc Anuluj odczyt.");return;}if(requiresEdit&&!window.BetaWorkflow.canEdit()){status(window.BetaWorkflow.editBlockReason?.()||"Najpierw przywroc zapis Bety albo zakoncz przetwarzanie.",true);return;}busy=true;controller=new AbortController();controls();status("Odczytuje dane sesji...");let completed=false;try{await action();completed=true;}catch(error){status(error.name==="AbortError"?"Anulowano. Dane pozostaly bez zmian.":error.message,true);}finally{busy=false;controller=null;controls();if(pendingFolder&&completed){const files=pendingFolder;pendingFolder=undefined;void importFolder(files);}}}
 el("betaMobileNewWorkspace").onclick=()=>void run(async()=>{
  const id=el("betaMobileSession").value;if(!uuid.test(id))throw Error("Najpierw wybierz sesje telefonu z serwera.");
  status("Otwieram osobna sesje telefonu. Reczna lista pozostaje w oddzielnym zapisie.");
  const reloading=await window.BetaWorkflow.startPhoneWorkspace(id);if(reloading)pendingFolder=undefined;else await importSession();
 });
 el("betaMobileRestore").onclick=async()=>{
  if(busy)return;const source=el("betaRestore");if(!source||source.hidden){status("Przycisk przywracania nie jest juz aktywny. Sprobuj Importuj / uzupelnij zdjecia.",true);return;}
  busy=true;controls();status("Przywracam Twoj poprzedni zapis Bety...");
  let restored=false;
  try{await source.onclick();restored=!source.hidden?false:window.BetaWorkflow.canEdit();if(!restored)status("Nie przywrocono zapisu. Jezeli anulowales potwierdzenie, poprzedni zapis pozostaje chroniony.",true);}
  catch(error){status(error.message,true);}
  finally{busy=false;controls();}
  if(!restored)return;
  if(pendingFolder){const files=pendingFolder;pendingFolder=undefined;await importFolder(files);}
  else if(uuid.test(el("betaMobileSession").value))await run(importSession,true);
  else status("Poprzedni zapis Bety zostal przywrocony. Teraz wybierz sesje telefonu i folder zdjec.");
 };
 el("betaMobileCancel").onclick=()=>controller?.abort();
 el("betaMobileList").onclick=()=>void run(async()=>{const selected=el("betaMobileSession").value||window.BetaPhoneWorkspace||"",data=await request("sessions");el("betaMobileSession").replaceChildren();for(const session of data.sessions||[]){if(!uuid.test(session.id))continue;const option=document.createElement("option");option.value=session.id;option.textContent=session.name;el("betaMobileSession").append(option);}if(localSession){const option=document.createElement("option");option.value=localSession.id;option.textContent=localSession.name+" (z pliku)";for(const old of [...el("betaMobileSession").options])if(old.value===localSession.id)old.remove();el("betaMobileSession").append(option);}if([...el("betaMobileSession").options].some(option=>option.value===selected))el("betaMobileSession").value=selected;else if(el("betaMobileSession").options.length>1){const empty=document.createElement("option");empty.value="";empty.textContent="Wybierz sesje z serwera";el("betaMobileSession").prepend(empty);el("betaMobileSession").value="";}if(uuid.test(el("betaMobileSession").value)&&lastFolderImages.length)pendingFolder=lastFolderImages;el("betaMobileAccount").textContent=`Konto Wystawiacza: ${data.accountLabel||data.owner} (ID: ${data.owner}).`;const count=(data.sessions||[]).length;status(localSession?`Plik ${localSession.name} zachowuje podzial na czesci. Sesje z serwera: ${count}. Dodaj zdjecia z folderu.`:count?`Sesje na serwerze: ${count}.`:"Brak sesji na tym koncie. Na telefonie kliknij Zapisz sesje na komputer i poczekaj na Sesja na serwerze. Porownaj konto Wystawiacza na telefonie i tutaj; login Allegro nie jest kontem Wystawiacza.");});
 panel.addEventListener("toggle",()=>{if(panel.open&&!busy&&!localSession)el("betaMobileList").click();});
 el("betaMobileSession").onchange=()=>{if(localSession?.id!==el("betaMobileSession").value){try{localSession=cachedManifest(el("betaMobileSession").value);}catch(error){status(error.message,true);return;}}if(lastFolderImages.length)void importFolder(lastFolderImages);};
 el("betaMobileFolder").onclick=()=>relinkFolderInput.click();
 el("betaMobileFile").onclick=()=>el("betaMobileFileInput").click();
 async function readManifest(file){if(file.size>1024*1024)throw Error("Plik sesji przekracza 1 MB.");const payload=JSON.parse(await file.text());if(payload?.format!=="wystawiacz-mobile-capture-v1"||!uuid.test(payload.id)||typeof payload.name!=="string"||payload.name.length>120||!Array.isArray(payload.parts)||payload.parts.length>200)throw Error("Wybierz sesja-telefon.json z rozpakowanego ZIP, nie plik sesji standardowego Wystawiacza.");return payload;}
 function selectManifest(payload){
  // Keep the explicitly imported source across the workspace reload, scoped to
  // the signed-in owner. Never try to fetch that source from another account.
  window.BetaStorage.setItem(`phone-file-session:${payload.id}`,JSON.stringify(payload));
  localSession=payload;const option=document.createElement("option");option.value=payload.id;option.textContent=payload.name+" (z pliku)";el("betaMobileSession").replaceChildren(option);window.BetaWorkflow.showPhone();panel.open=true;
 }
 function cachedManifest(id){
  if(!uuid.test(id||""))return;
  const cached=window.BetaStorage.getItem(`phone-file-session:${id}`);if(!cached)return;
  const payload=JSON.parse(cached);
  if(payload?.format!=="wystawiacz-mobile-capture-v1"||payload.id!==id||typeof payload.name!=="string"||payload.name.length>120||!Array.isArray(payload.parts)||payload.parts.length>200)throw Error("Nieprawidlowa lokalna kopia podzialu. Wybierz ponownie oryginalny JSON.");
  return payload;
 }
 el("betaMobileFileInput").onchange=event=>{const file=event.target.files?.[0];event.target.value="";if(!file)return;void run(async()=>{selectManifest(await readManifest(file));status("Odczytano sesje z pliku. Wskaz folder zdjec - podzial i komentarze zostana wczytane automatycznie. Mozesz tez kliknac Importuj / uzupelnij zdjecia.");});};
 const hash=async blob=>[...new Uint8Array(await crypto.subtle.digest("SHA-256",await blob.arrayBuffer()))].map(value=>value.toString(16).padStart(2,"0")).join("");
 async function importSession(options={}){
  if(!window.BetaWorkflow.canEdit())throw Error(window.BetaWorkflow.editBlockReason());
  const id=el("betaMobileSession").value;if(!uuid.test(id))throw Error("Odczytaj i wybierz sesje telefonu.");
  if(window.BetaPhoneImportIsolated&&window.BetaPhoneWorkspace!==id)throw Error("Najpierw kliknij Otworz te sesje. Nie dolaczono danych telefonu do biezacej listy.");
  const row=localSession?.id===id?null:await request(`session?id=${id}`);
  const session=localSession?.id===id?localSession:row.payload;
  const revisionKey=row?`${id}:${row.revision}`:`file:${id}:${JSON.stringify(session)}`;
  if(options.background&&!options.force&&revisionKey&&revisionKey===lastCaptureRevision)return;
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
  if(!items.length){if(options.background){lastCaptureRevision=revisionKey;status("Sesja otwarta. Nie ma jeszcze przygotowanych aukcji.");return;}throw Error("Sesja nie zawiera przygotowanych czesci.");}
  await window.BetaWorkflow.importCapture(id,items,options);
  lastCaptureRevision=revisionKey;
  status(`Zaimportowano/uzupelniono ${items.length} czesci. Brakujace zdjecia: ${missing}; nagrania: ${audioMissing}. Recznie poprawionych komentarzy i pol nie nadpisano. Niczego nie wystawiono.${missing?" Wskaz folder rozpakowanych zdjec i ponow import tej sesji.":""}${audioMissing?" Zsynchronizuj nagrania na telefonie i ponow import.":""}`);
 }
 el("betaMobileApply").onclick=()=>void run(importSession,true);
 async function importFolder(files){
  const manifests=files.filter(file=>/^sesja-telefon(?: \(\d+\))?\.json$/i.test(file.name));
  if(!manifests.length&&!localSession&&window.BetaMode!=="phone")return;
  if(busy){pendingFolder=files;return;}
  if(!manifests.length&&!localSession&&!uuid.test(el("betaMobileSession").value)){status("Zdjecia sa wczytane. Kliknij Odczytaj sesje telefonu i wybierz sesje z serwera - wtedy automatycznie podzielimy aukcje i wczytamy komentarze. JSON nie jest potrzebny.",true);return;}
  await run(async()=>{
   if(manifests.length){const payload=await readManifest(manifests[0]);for(const file of manifests.slice(1)){if(JSON.stringify(await readManifest(file))!==JSON.stringify(payload))throw Error("Folder zawiera rozne sesje telefonu. Wybierz wlasciwy plik przez Otworz sesje z ZIP / JSON.");}selectManifest(payload);}
   if(!window.BetaWorkflow.canEdit()){status(window.BetaWorkflow.editBlockReason()+" Zdjecia sa juz wczytane; po przywroceniu kliknij Importuj / uzupelnij zdjecia.",true);return;}
   await importSession();
  });
 }
 document.addEventListener("wystawiacz-folder-loaded",event=>{const files=event.detail.files;lastFolderImages=files.filter(file=>file.type.startsWith("image/")||/\.(heic|heif|jpe?g|png|webp)$/i.test(file.name));void importFolder(files);});
 document.addEventListener("wystawiacz-phone-open",()=>{if(busy)return;if(lastFolderImages.length&&(localSession||uuid.test(el("betaMobileSession").value)))void importFolder(lastFolderImages);else if(!localSession)el("betaMobileList").click();});
 async function refreshActive(force=false){
  const id=window.BetaActiveSession?.captureId||window.BetaPhoneWorkspace;
  if(localSession&&localSession.id!==id)return;
  if(!window.BetaRelease||!uuid.test(id)||busy||!window.BetaWorkflow?.cloudReady()||document.hidden||!force&&document.activeElement?.matches("input,textarea,select,[contenteditable=true]"))return;
  if(![...el("betaMobileSession").options].some(option=>option.value===id)){const option=document.createElement("option");option.value=id;option.textContent=window.BetaActiveSession?.name||"Sesja";el("betaMobileSession").append(option);}
  el("betaMobileSession").value=id;
  await run(()=>importSession({background:true,force}),true);
 }
 window.BetaMobile={refreshActive,isFileSession:(id=el("betaMobileSession").value)=>localSession?.id===id};
 const activeFileId=window.BetaActiveSession?.captureId||window.BetaPhoneWorkspace;
 if(uuid.test(activeFileId||"")){
  try{
   const payload=cachedManifest(activeFileId);
   if(payload){selectManifest(payload);status("Przywrocono podzial z pliku. Dodaj zdjecia z folderu; nie szukamy oryginalu na koncie serwera.");}
  }catch{status("Nie odczytano lokalnej kopii podzialu. Wybierz ponownie oryginalny JSON w Awaryjnie z pliku. Nie usuwaj sesji telefonu.",true);}
 }
 document.addEventListener("wystawiacz-session-ready",()=>void refreshActive(true));
 window.addEventListener("focus",()=>void refreshActive());
 window.addEventListener("online",()=>void refreshActive(true));
 setInterval(()=>void refreshActive(),15000);
})();

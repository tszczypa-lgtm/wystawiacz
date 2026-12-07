(function () {
  const workerUrl = new URL("photo-background-worker.js?v=3", document.currentScript.src).href;
  const digest = async file => [...new Uint8Array(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()))].map(n=>n.toString(16).padStart(2,"0")).join("");
  const toBlob = (canvas,type="image/png") => new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error("Nie udalo sie zapisac obrazu.")),type,0.95));
  const bitmap = file => createImageBitmap(file);
  window.PhotoEditor = {
    mount(hooks) {
      const actions=document.createElement("div");actions.className="photo-edit-actions";
      actions.innerHTML='<button type="button" id="removePhotoBackground" title="Lokalne usuwanie tla. Pierwsze uzycie pobiera ok. 5 MB modelu i silnik; bez oplat API.">Usun tlo</button><button type="button" id="editPreviewPhoto">Edytuj</button>';
      document.querySelector(".photo-preview").after(actions);
      const dialog=document.createElement("dialog");dialog.id="photoEditorDialog";dialog.setAttribute("aria-labelledby","photoEditorTitle");
      dialog.innerHTML='<div class="pe-heading"><h2 id="photoEditorTitle">Edytuj zdjecie</h2><button type="button" data-pe="cancel">Zamknij</button></div><div class="pe-tools"><button type="button" data-tool="crop" aria-pressed="true">Przytnij</button><button type="button" data-tool="blur" aria-pressed="false">Rozmyj</button><button type="button" data-tool="erase" aria-pressed="false" title="Usuwa pod pedzlem; w aukcji pozostaje biale tlo. Nie rekonstruuje przedmiotu.">Gumka</button><label>Pedzel <input id="photoEditorBrush" aria-label="Rozmiar pedzla" type="range" min="1" max="20" value="6"></label><button type="button" data-pe="crop" disabled>Zastosuj kadr</button><button type="button" data-pe="undo" disabled>Cofnij</button><button type="button" data-pe="reset">Od poczatku</button></div><div class="pe-stage"><canvas id="photoEditorCanvas"></canvas><div class="pe-selection" hidden></div></div><p id="photoEditorStatus" role="status" aria-live="polite"></p><div class="pe-footer"><button type="button" data-pe="download">Pobierz kopie</button><button type="button" data-pe="cancel">Anuluj</button><button type="button" data-pe="save">Zapisz w sesji</button></div>';
      document.body.append(dialog);
      const canvas=dialog.querySelector("canvas"),ctx=canvas.getContext("2d",{willReadFrequently:true}),selection=dialog.querySelector(".pe-selection"),status=dialog.querySelector("#photoEditorStatus");
      const button=name=>dialog.querySelector(`[data-pe="${name}"]`);
      let photo,sourceFile,origin,tool="crop",crop=null,start=null,last=null,history=[],dirty=false,busy=false,generation=0,worker=null,workerReject=null,workerTimer,strokeImage=null,dbOwner="",dbPromise,records=[],restoreTask;
      const checked=new WeakSet();
      const marker=()=>`wystawiacz-photo-edits-present:${String(hooks.owner()||"standard")}`;
      function hasSavedEdits(){try{return localStorage.getItem(marker())==="true"||records.length>0;}catch{return records.length>0;}}
      function message(text,error=false,detail=""){status.textContent=text;status.dataset.error=String(error);status.title=detail;}
      function allowed(target){return target?.file && hooks.canEdit(target) && !target.rotating;}
      async function database(){
        const owner=String(hooks.owner()||"standard");
        if(!dbPromise||dbOwner!==owner){dbOwner=owner;dbPromise=new Promise((resolve,reject)=>{const request=indexedDB.open(`wystawiacz-photo-edits-v1-${owner}`,1);request.onupgradeneeded=()=>request.result.createObjectStore("edits",{keyPath:"key"});request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});records=[];
          const db=await dbPromise;records=await new Promise((resolve,reject)=>{const request=db.transaction("edits").objectStore("edits").getAll();request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});}
        return dbPromise;
      }
      async function persist(file,target,original,token){
        const db=await database();
        const base=target.originalFile||original;
        const source=target.editorSource || {hash:await digest(base),size:base.size,modified:base.lastModified};
        const record={key:`${target.name}\0${source.hash}`,name:target.name,source,file,resultHash:await digest(file)};
        if(token!==generation||!dialog.open||!allowed(target)||target.file!==original)throw Error("Anulowano zapis lub zdjecie zostalo zmienione.");
        await new Promise((resolve,reject)=>{const tx=db.transaction("edits","readwrite");tx.objectStore("edits").put(record);tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(tx.error||Error("Brak miejsca na zdjecie."));});
        records=records.filter(row=>row.key!==record.key);records.push(record);
        try{localStorage.setItem(marker(),"true");}catch{/* The IndexedDB copy remains saved. */}
        return source;
      }
      function restoreAll(strict=false){
        restoreTask ||= (async()=>{
        try{
          await database();
          for(const target of hooks.photos()){
            const file=target.originalFile||target.file;
            if(!file||checked.has(file)||!(hooks.canRestore?hooks.canRestore(target):allowed(target)))continue;
            checked.add(file);
            const candidates=records.filter(row=>row.name===target.name&&((row.source.size===file.size&&row.source.modified===file.lastModified)||(row.file.size===file.size&&row.file.lastModified===file.lastModified)));
            if(!candidates.length)continue;
            const hash=await digest(file);
            if(target.originalFile!==file&&target.file!==file)continue;
            const record=candidates.find(row=>row.source.hash===hash||row.resultHash===hash);
            if(!record)continue;
            target.editorSource=record.source;
            if(record.resultHash!==hash){hooks.replace(target,record.file);checked.add(record.file);}
          }
          return true;
        }catch{return false;}
        })().finally(()=>{restoreTask=null;});
        return restoreTask.then(ok=>{if(!ok&&strict&&hasSavedEdits())throw Error("Nie odczytano zapisanych edycji zdjec. Nie wyslano oryginalow zamiast nich. Odswiez strone lub sprawdz pamiec przegladarki.");return ok;});
      }
      function refresh(){
        const enabled=allowed(hooks.current());
        for(const control of actions.querySelectorAll("button"))control.disabled=!enabled;
        void restoreAll();
      }
      function controls(){
        for(const control of dialog.querySelectorAll("button,input"))control.disabled=busy&&!control.matches('[data-pe="cancel"]');
        button("undo").disabled=busy||!history.length;button("crop").disabled=busy||!crop;button("save").disabled=busy||!dirty;
        button("download").disabled=busy||!origin;
        for(const control of dialog.querySelectorAll("[data-tool]"))control.setAttribute("aria-pressed",String(control.dataset.tool===tool));
      }
      function clearCrop(){crop=null;selection.hidden=true;controls();}
      function checkpoint(){
        const image=ctx.getImageData(0,0,canvas.width,canvas.height);image.wasDirty=dirty;history.push(image);
        let bytes=history.reduce((sum,item)=>sum+item.data.byteLength,0);
        while(history.length>1&&(history.length>6||bytes>64*1024*1024)){bytes-=history.shift().data.byteLength;}
        dirty=true;controls();return image;
      }
      function draw(image){canvas.width=image.width;canvas.height=image.height;ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0);clearCrop();}
      function point(event){const rect=canvas.getBoundingClientRect();return{x:Math.max(0,Math.min(canvas.width,(event.clientX-rect.left)*canvas.width/rect.width)),y:Math.max(0,Math.min(canvas.height,(event.clientY-rect.top)*canvas.height/rect.height))};}
      function markCrop(a,b){crop={x:Math.floor(Math.min(a.x,b.x)),y:Math.floor(Math.min(a.y,b.y)),width:Math.floor(Math.abs(b.x-a.x)),height:Math.floor(Math.abs(b.y-a.y))};if(crop.width<2||crop.height<2){crop=null;selection.hidden=true;return;}selection.hidden=false;Object.assign(selection.style,{left:`${crop.x/canvas.width*100}%`,top:`${crop.y/canvas.height*100}%`,width:`${crop.width/canvas.width*100}%`,height:`${crop.height/canvas.height*100}%`});controls();}
      function brush(a,b){
        const size=Math.max(2,Math.min(canvas.width,canvas.height)*Number(dialog.querySelector("input").value)/100),distance=Math.hypot(b.x-a.x,b.y-a.y),steps=Math.max(1,Math.ceil(distance/Math.max(1,size/5)));
        ctx.save();
        if(tool==="erase"){ctx.globalCompositeOperation="destination-out";ctx.lineWidth=size;ctx.lineCap="round";ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();ctx.beginPath();ctx.arc(b.x,b.y,size/2,0,Math.PI*2);ctx.fill();}
        else for(let i=0;i<=steps;i++){const x=a.x+(b.x-a.x)*i/steps,y=a.y+(b.y-a.y)*i/steps;ctx.save();ctx.beginPath();ctx.arc(x,y,size/2,0,Math.PI*2);ctx.clip();ctx.filter=`blur(${Math.max(8,size/5)}px)`;const pad=size*2,sx=Math.max(0,x-pad),sy=Math.max(0,y-pad),sw=Math.min(canvas.width-sx,pad*2),sh=Math.min(canvas.height-sy,pad*2);ctx.drawImage(strokeImage,sx,sy,sw,sh,sx,sy,sw,sh);ctx.restore();}
        ctx.restore();
      }
      canvas.onpointerdown=event=>{if(busy||!origin||event.button!==0)return;event.preventDefault();canvas.setPointerCapture(event.pointerId);start=last=point(event);if(tool!=="crop"){const before=checkpoint();if(tool==="blur"){strokeImage=document.createElement("canvas");strokeImage.width=before.width;strokeImage.height=before.height;strokeImage.getContext("2d").putImageData(before,0,0);}brush(start,last);}};
      canvas.onpointermove=event=>{if(!start||busy)return;const next=point(event);if(tool==="crop")markCrop(start,next);else brush(last,next);last=next;};
      function endStroke(){start=last=null;strokeImage=null;}
      canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=endStroke;
      dialog.querySelectorAll("[data-tool]").forEach(control=>control.onclick=()=>{tool=control.dataset.tool;endStroke();clearCrop();message(tool==="crop"?"Przeciagnij po zdjeciu, aby wybrac kadr.":tool==="blur"?"Przeciagnij pedzlem po obszarze do rozmycia.":"Gumka usuwa fragment; przy zapisie zastapi go biale tlo.");});
      button("crop").onclick=()=>{if(!crop)return;const rectangle=crop;checkpoint();const image=ctx.getImageData(rectangle.x,rectangle.y,rectangle.width,rectangle.height);canvas.width=image.width;canvas.height=image.height;ctx.putImageData(image,0,0);clearCrop();message(`Kadr: ${canvas.width} x ${canvas.height} px.`);};
      button("undo").onclick=()=>{const image=history.pop();if(!image)return;canvas.width=image.width;canvas.height=image.height;ctx.putImageData(image,0,0);dirty=image.wasDirty;clearCrop();};
      button("reset").onclick=()=>{if(!origin)return;checkpoint();draw(origin);message("Przywrocono zdjecie z chwili otwarcia edytora.");};
      async function exportFile(){const name=photo.name,modified=Math.max(Date.now(),sourceFile.lastModified+1),output=document.createElement("canvas");output.width=canvas.width;output.height=canvas.height;const context=output.getContext("2d");context.fillStyle="#fff";context.fillRect(0,0,output.width,output.height);context.drawImage(canvas,0,0);return new File([await toBlob(output,"image/jpeg")],name,{type:"image/jpeg",lastModified:modified});}
      button("download").onclick=async()=>{try{const file=await exportFile(),url=URL.createObjectURL(file),link=document.createElement("a");link.href=url;link.download=photo.name.replace(/\.[^.]*$/,"")+"-edycja.jpg";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(error){message(error.message,true);}};
      button("save").onclick=async()=>{
        const token=generation,target=photo,original=sourceFile;busy=true;controls();
        try{
          if(!allowed(target)||target.file!==original)throw Error("Zdjecie lub aukcja zostaly zmienione. Otworz edytor ponownie.");
          const file=await exportFile(),source=await persist(file,target,original,token);
          if(token!==generation||!dialog.open)return;
          if(!allowed(target)||target.file!==original)throw Error("Zdjecie jest juz uzywane lub zmienione. Nie nadpisano go.");
          target.editorSource=source;hooks.replace(target,file);checked.add(file);dirty=false;dialog.close();
          hooks.notify("Zapisano edytowana kopie. Plik na dysku pozostaje bez zmian.");
        }catch(error){if(token===generation)message(`${error.message} Mozesz pobrac kopie bez zapisu w sesji.`,true);}
        finally{if(token===generation){busy=false;controls();}}
      };
      function stopWorker(){clearTimeout(workerTimer);worker?.terminate();worker=null;workerReject?.(Error("Anulowano usuwanie tla."));workerReject=null;}
      dialog.querySelectorAll('[data-pe="cancel"]').forEach(control=>control.onclick=()=>dialog.close());
      dialog.addEventListener("close",()=>{generation++;stopWorker();origin?.close();origin=null;history=[];endStroke();canvas.width=canvas.height=1;busy=false;refresh();});
      async function removeBackground(){
        if(busy||!origin)return;const token=generation;busy=true;controls();message("Przygotowuje model lokalny. Pierwsze pobranie: ok. 5 MB modelu i silnik; mozesz anulowac.");
        try{
          const file=await toBlob(canvas);
          if(token!==generation||!dialog.open)return;
          const blob=await new Promise((resolve,reject)=>{
            workerReject=reject;
            const activeWorker=worker=new Worker(workerUrl,{type:"module"});
            const finish=()=>{clearTimeout(workerTimer);workerReject=null;activeWorker.terminate();if(worker===activeWorker)worker=null;};
            workerTimer=setTimeout(()=>{finish();reject(Error("Przekroczono czas usuwania tla. Zdjecie nie zostalo zmienione."));},180000);
            activeWorker.onmessage=({data})=>{
              if(worker!==activeWorker||token!==generation)return;
              if(data.type==="progress")message(data.message||`Pobieranie modelu: ${data.percent===null?"...":data.percent+"%"}`);
              else{finish();if(data.type==="done")resolve(data.blob);else{const error=Error(data.message);error.detail=data.detail||"";reject(error);}}
            };
            activeWorker.onerror=()=>{finish();reject(Error("Nie uruchomiono lokalnego modelu. Sprawdz internet oraz aktualizacje przegladarki."));};
            activeWorker.postMessage({file});
          });
          if(token!==generation||!dialog.open)return;const image=await bitmap(blob);if(token!==generation){image.close();return;}checkpoint();draw(image);image.close();message("Tlo usuniete. Sprawdz krawedzie i zapisz, dopiero wtedy zmienimy zdjecie w sesji.");
        }catch(error){if(token===generation&&dialog.open)message(error.message,true,error.detail);}finally{if(token===generation){busy=false;controls();}}
      }
      async function open(background=false){
        try{await restoreAll(true);}catch(error){hooks.notify(error.message);return;}
        const target=hooks.current();if(!allowed(target)){hooks.notify("Nie mozna edytowac tego zdjecia podczas wystawiania ani po publikacji.");return;}
        photo=target;sourceFile=photo.file;const token=++generation;busy=true;dirty=false;history=[];dialog.showModal();controls();message("Otwieram zdjecie...");
        try{const image=await bitmap(sourceFile);if(token!==generation){image.close();return;}if(image.width*image.height>40000000){image.close();throw Error("Zdjecie przekracza limit edytora 40 MP. Plik nie zostal zmieniony.");}origin=image;draw(image);busy=false;controls();message("Wybierz narzedzie. Zmiany zapisujemy dopiero po Zapisz w sesji.");if(background)await removeBackground();}catch(error){if(token===generation){busy=false;controls();button("save").disabled=true;message(error.message,true);}}
      }
      actions.querySelector("#editPreviewPhoto").onclick=()=>void open();actions.querySelector("#removePhotoBackground").onclick=()=>void open(true);
      refresh();return{refresh,restoreAll};
    }
  };
})();

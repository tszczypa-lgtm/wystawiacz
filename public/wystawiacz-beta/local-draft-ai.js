(()=>{
 async function request(path,method='GET',body,signal){
  const token=await window.getWystawiaczToken();
  const response=await fetch('/api/local-photo-ai/draft/'+path,{method,signal,cache:'no-store',headers:{Authorization:`Bearer ${token}`,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const data=await response.json();if(!response.ok)throw Error(data.message||'Blad proby lokalnej.');return data;
 }
 async function check(signal){const data=await request('status','GET',null,signal);if(!data.enabled||!data.online)throw Error('Uruchom START-KOMPUTER-AI.cmd na komputerze z kartami. Model opisow nie jest polaczony. Nie uzyto OpenAI.');return data;}
 async function setup(){
  const data=await request('status');
  if(!data.enabled){
   if(!confirm('Przesylac komentarze, odczytane numery i ograniczony kontekst wybranych aukcji do Twojego komputera AI? Bez kluczy Allegro i bez automatycznej publikacji.'))throw Error('Nie zmieniono silnika AI.');
  }
  const token=await window.getWystawiaczToken(),headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
  const status=await fetch('/api/local-photo-ai/status',{headers,cache:'no-store'});if(!status.ok)throw Error('Nie odczytano komputera AI.');
  const photo=await status.json();
  if(photo.parallel?.ready&&photo.parallel.parallelism===2){
   const r=await fetch('/api/local-photo-ai/parallelism',{method:'POST',headers,body:JSON.stringify({parallelism:1})});const result=await r.json();if(!r.ok)throw Error(result.message||'Zakoncz aktywne zadania AI przed zmiana silnika.');
  }
  if(!data.enabled)await request('configure','POST',{enabled:true});
 }
 function pause(signal){return new Promise((resolve,reject)=>{const cancel=()=>{clearTimeout(timer);reject(signal.reason);};const timer=setTimeout(()=>{signal.removeEventListener('abort',cancel);resolve();},2500);signal.addEventListener('abort',cancel,{once:true});if(signal.aborted)cancel();});}
 function compactTask(body){
  const task=JSON.parse(JSON.stringify(body)),context=task.payload?.context;
  if(!context)return task;
  context.parameters=(context.parameters||[]).slice(0,40).map(p=>({id:p.id,name:p.name,type:p.type,multiple:p.multiple,dictionary:(p.dictionary||[]).slice(0,80).map(d=>({id:d.id,value:d.value}))}));
  if(context.memory)for(const key of ['sessionExamples','styleExamples'])context.memory[key]=(context.memory[key]||[]).slice(0,2).map(example=>({...example,description:String(example.description||'').slice(0,1200)}));
  const size=()=>new TextEncoder().encode(JSON.stringify(task)).length;
  while(size()>48000&&context.parameters.some(p=>p.dictionary.length)){
   const largest=[...context.parameters].sort((a,b)=>b.dictionary.length-a.dictionary.length)[0];
   largest.dictionary=largest.dictionary.slice(0,Math.floor(largest.dictionary.length/2));
  }
  return task;
 }
 async function run(body,signal){
  const id=crypto.randomUUID(),combined=AbortSignal.any([signal,AbortSignal.timeout(10*60000)]);
  try{
   await request('job?id='+id,'POST',compactTask(body),combined);
   while(true){await pause(combined);const job=await request('job?id='+id,'GET',null,combined);if(job.state==='done')return job.result;if(job.state==='failed')throw Error(job.result?.message||'Model tekstowy nie ukonczyl proby.');}
  }finally{await request('job?id='+id,'DELETE',null,AbortSignal.timeout(10000)).catch(()=>{});}
 }
 function show(result,apply){
  const dialog=document.createElement('dialog');dialog.id='localDraftTrialResult';dialog.style.cssText='max-width:900px;width:90vw;max-height:85vh;overflow:auto;padding:24px;border:1px solid #888;border-radius:16px';
  const title=document.createElement('h2');title.textContent='Pelna propozycja lokalna - do sprawdzenia';dialog.append(title);
  const note=document.createElement('p');note.textContent='Bez OpenAI. Nie zmieniono aukcji. '+(result.sources?.length?'Wykorzystano dolaczone zrodla internetowe.':'Brak dopasowanych zrodel internetowych.')+' Puste pola oznaczaja brak danych, nie potwierdzenie ich wartosci.';dialog.append(note);
  const names={title:'Tytul',partName:'Nazwa czesci',partNumber:'Proponowany OEM',additionalNumbers:'Dodatkowe oznaczenia / Bosch',side:'Strona',conditionNotes:'Stan',pricePLN:'Cena PLN',location:'Magazyn',vehicleId:'Auto z listy',categoryId:'Kategoria',description:'Opis',parameters:'Parametry',warnings:'Ostrzezenia',questions:'Pytania'};
  for(const [key,name] of Object.entries(names)){const heading=document.createElement('h3'),value=document.createElement('pre');heading.textContent=name;value.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere';const item=result.proposal[key];value.textContent=item==null||item===''?'Brak propozycji':typeof item==='string'?item:JSON.stringify(item,null,2);dialog.append(heading,value);}
  const feedback=document.createElement('p');feedback.setAttribute('role','status');
  const use=document.createElement('button');use.textContent='Zastosuj po sprawdzeniu';use.onclick=()=>{try{const message=apply();if(message){feedback.textContent=message;use.disabled=true;}}catch(error){feedback.textContent=error.message;}};
  const close=document.createElement('button');close.textContent='Zamknij bez zmian';close.onclick=()=>dialog.close();dialog.addEventListener('close',()=>dialog.remove());dialog.append(use,close,feedback);document.body.append(dialog);dialog.showModal();
 }
 window.LocalDraftAI={check,run,show,setup,compactTask};
})();

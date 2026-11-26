window.OvokoEditor={
 async open({partIds,request,notify,popup}){
  popup?.close();
  const ids=[...new Set(partIds.map(String).filter(id=>/^[1-9]\d{0,11}$/.test(id)))];
  if(!ids.length){notify("Brak ID opublikowanej czesci Ovoko.");return;}
  if(document.getElementById("ovokoPortalDialog"))return;
  const origin=value=>{
   const url=new URL(value);
   if(url.protocol!=="https:"||url.username||url.password||url.port||!url.hostname.endsWith(".rrr.lt")||url.hostname==="api.rrr.lt")throw Error("Wklej adres swojego panelu https://...rrr.lt z paska przegladarki.");
   return url.origin;
  };
  const dialog=document.createElement("dialog");dialog.id="ovokoPortalDialog";
  Object.assign(dialog.style,{background:"#14223a",color:"#fff",border:"1px solid #46678f",borderRadius:"10px",padding:"18px",width:"min(460px, calc(100vw - 32px))",margin:"auto"});
  dialog.innerHTML='<form style="display:grid;gap:12px"><strong>Edytuj w Ovoko <button type="button" title="Otworzymy karte czesci. W Ovoko edytujesz dane przyciskami z olowkiem. Adres panelu zapamietamy dla tego konta." aria-label="Informacja o edycji Ovoko">i</button></strong><label>Czesc <select data-part aria-label="Czesc Ovoko" style="color:#111;background:#fff"></select></label><label>Adres Twojego panelu Ovoko <input data-panel type="url" required placeholder="https://twoj-panel.rrr.lt" style="display:block;width:100%;color:#111;padding:8px" aria-label="Adres panelu Ovoko"></label><span data-status role="status"></span><div style="display:flex;gap:8px"><button data-open type="submit" disabled>Otworz Ovoko</button><button data-close type="button">Zamknij</button></div></form>';
  document.body.appendChild(dialog);dialog.showModal();
  const select=dialog.querySelector("[data-part]"),panel=dialog.querySelector("[data-panel]"),status=dialog.querySelector("[data-status]"),open=dialog.querySelector("[data-open]");
  for(const id of ids)select.add(new Option(`ID ${id}`,id));
  let key="",generation=0;
  const close=()=>{generation++;dialog.close();dialog.remove();};
  dialog.querySelector("[data-close]").onclick=close;
  dialog.addEventListener("cancel",event=>{event.preventDefault();close();});
  const verify=async()=>{
   const current=++generation;key="";open.disabled=true;status.textContent="Sprawdzam czesc na polaczonym koncie...";
   try{
    const result=await request("/api/ovoko/editor",{partId:select.value});
    if(current!==generation)return;
    if(!/^[a-f0-9]{64}$/.test(result.accountKey)||result.partId!==select.value)throw Error("Nie potwierdzono konta Ovoko.");
    key=`wystawiacz-ovoko-panel:${result.accountKey}`;
    try{panel.value=localStorage.getItem(key)||"";}catch{}
    status.textContent="";open.disabled=false;
   }catch(error){if(current===generation)status.textContent=error.message;}
  };
  select.onchange=()=>void verify();
  dialog.querySelector("form").onsubmit=event=>{
   event.preventDefault();if(!key||open.disabled)return;
   try{
    const base=origin(panel.value.trim());
    const tab=window.open(`${base}/v2/parts/view/${select.value}`,"_blank");
    if(!tab)throw Error("Zezwol na otwieranie okien Ovoko w przegladarce.");
    tab.opener=null;try{localStorage.setItem(key,base);}catch{}close();
   }catch(error){status.textContent=error.message;}
  };
  await verify();
 }
};

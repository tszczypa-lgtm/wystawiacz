window.PublishedOfferEditor={
 async open({offerId,partIds=[],request,onSaved=()=>{},notify=()=>{}}){
  if(document.getElementById('publishedOfferDialog'))return;
  request||=async(path,body)=>{
   const token=await window.getWystawiaczToken();
   const response=await fetch(path,{method:'POST',cache:'no-store',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify(body)});
   const value=await response.json();if(!response.ok)throw Error(value.message||'Nie potwierdzono edycji.');return value;
  };
  const targets=[...(offerId&&/^\d{1,30}$/.test(offerId)?[{id:offerId,portal:'Allegro',path:'/api/allegro/edit-offer'}]:[]),...[...new Set(partIds.map(String))].filter(id=>/^[1-9]\d{0,11}$/.test(id)).slice(0,200).map(id=>({id,portal:'Ovoko',path:'/api/ovoko/editor'}))];
  if(!targets.length){notify('Brak ID opublikowanej oferty.');return;}
  const dialog=document.createElement('dialog');dialog.id='publishedOfferDialog';dialog.setAttribute('aria-label','Edycja w Wystawiaczu');
  Object.assign(dialog.style,{margin:'auto',width:'min(780px, calc(100vw - 24px))',maxHeight:'90dvh',overflow:'auto',background:'#111b2c',color:'#fff',border:'1px solid #46678f',borderRadius:'12px',padding:'16px'});
  dialog.innerHTML='<form><div style="display:flex;justify-content:space-between;gap:8px"><h2>Edycja w Wystawiaczu</h2><button data-close type="button">Zamknij</button></div><small>Ceny i opisy zapisujemy na portalach. Bez zmiany zapasu, statusow, zdjec i przypisania auta.</small><div data-fields></div><p data-message role="status">Pobieram aktualne dane...</p><button data-save type="submit" disabled>Zapisz zmiany na portalach</button></form>';
  document.body.appendChild(dialog);dialog.showModal();
  const fields=dialog.querySelector('[data-fields]'),message=dialog.querySelector('[data-message]'),save=dialog.querySelector('[data-save]'),close=dialog.querySelector('[data-close]');let busy=false;
  for(const button of [save,close])Object.assign(button.style,{border:'1px solid #46678f',borderRadius:'7px',padding:'8px 12px',minHeight:'36px',color:'#fff',background:button===save?'#b74400':'#14223a',cursor:'pointer'});
  close.onclick=()=>{if(!busy){dialog.close();dialog.remove();}};dialog.oncancel=event=>{event.preventDefault();close.onclick();};
  for(const target of targets){
   if(!dialog.isConnected)return;
   const card=document.createElement('fieldset');Object.assign(card.style,{display:'grid',gap:'8px',margin:'12px 0',padding:'12px',border:'1px solid #46678f',borderRadius:'8px'});
   const legend=document.createElement('legend');legend.textContent=`${target.portal} / ${target.id}`;card.appendChild(legend);fields.appendChild(card);target.card=card;
   try{
    const current=await request(target.path,{operation:'read',id:target.id});if(!dialog.isConnected)return;
    if(current.id!==target.id||!current.values||!/^[a-f0-9]{64}$/.test(current.revision))throw Error('Nie potwierdzono odczytu edycji.');
    if(current.values.descriptionFormat==='html'){
     const template=document.createElement('template');template.innerHTML=current.values.description;
     template.content.querySelectorAll('script,style,iframe,object,embed,svg,math').forEach(node=>node.remove());
     template.content.querySelectorAll('br').forEach(node=>node.replaceWith(document.createTextNode('\n')));
     template.content.querySelectorAll('p,li,h1,h2,h3,div').forEach(node=>node.appendChild(document.createTextNode('\n')));
     current.values.description=(template.content.textContent||'').trim();
    }
    target.current=current;target.inputs={};
    for(const [key,label] of [...(target.portal==='Allegro'?[['title','Tytul Allegro']]:[['number','Numer czesci Ovoko']]),['price',`Cena ${target.portal} (${current.values.currency||'waluta niepotwierdzona'})`],...(target.portal==='Ovoko'&&!['PLN','EUR'].includes(current.values.currency)?[['currency','Potwierdz walute ceny']]:[]),['description',`Opis ${target.portal}`]]){
     const wrapper=document.createElement('label'),input=document.createElement(key==='description'?'textarea':key==='currency'?'select':'input');wrapper.textContent=label;wrapper.style.display='grid';
     if(key==='currency')for(const code of ['','PLN','EUR'])input.add(new Option(code||'Wybierz walute',code));
     input.value=current.values[key]||'';input.setAttribute('aria-label',`${label} ${target.id}`);input.maxLength=key==='description'?40000:key==='title'?75:255;
     if(key==='description')input.rows=5;else if(key!=='currency')input.type='text';if(key==='price')input.inputMode='decimal';
     Object.assign(input.style,{background:'#0d1117',color:'#fff',border:'1px solid #46678f',borderRadius:'6px',padding:'9px',minWidth:'0',width:'100%',boxSizing:'border-box'});
     wrapper.appendChild(input);card.appendChild(wrapper);target.inputs[key]=input;
    }
    const status=document.createElement('p');status.setAttribute('role','status');card.appendChild(status);target.status=status;
   }catch(error){const status=document.createElement('p');status.textContent=error.message;status.setAttribute('role','alert');card.appendChild(status);}
   if(target.portal==='Ovoko'&&target!==targets.at(-1))await new Promise(resolve=>setTimeout(resolve,2100));
  }
  message.textContent='';save.disabled=!targets.some(target=>target.current);
  dialog.querySelector('form').onsubmit=async event=>{
   event.preventDefault();if(busy)return;busy=true;save.disabled=true;close.disabled=true;const results=[];
   try{
    for(const target of targets){
     if(!target.current||target.attempted)continue;
     const changes=Object.fromEntries(Object.entries(target.inputs).map(([key,input])=>[key,key==='price'?input.value.trim().replace(',','.'):input.value]).filter(([key,value])=>value!==String(target.current.values[key]||'')));
     if(!Object.keys(changes).length)continue;
     if(changes.currency&&!changes.price)changes.price=target.inputs.price.value.trim().replace(',','.');
     if(changes.price!==undefined&&target.inputs.currency&&!target.inputs.currency.value){target.status.textContent='Potwierdz walute ceny Ovoko.';continue;}
     if(changes.price!==undefined&&(!/^\d{1,7}(\.\d{1,2})?$/.test(changes.price)||Number(changes.price)<=0)||changes.title!==undefined&&!changes.title.trim()){target.status.textContent='Wpisz dodatnia cene i niepusty tytul.';continue;}
     target.attempted=true;target.status.textContent='Zapisuje...';target.card.disabled=true;
     try{
      const result=await request(target.path,{operation:'save',id:target.id,expected:target.current.revision,changes});
      target.status.textContent=result.message||'Sprawdz wynik na portalu.';results.push({...target,changes,result});
     }catch(error){target.status.textContent=`${error.message} Nie ponawiamy automatycznie. Zamknij i otworz edycje ponownie, aby sprawdzic aktualne dane.`;}
     if(target.portal==='Ovoko'&&target!==targets.at(-1))await new Promise(resolve=>setTimeout(resolve,6250));
    }
    if(results.length)onSaved(results);message.textContent=results.length?'Zakonczono zapis. Wyniki kazdego portalu widoczne powyzej.':'Brak nowych zmian do zapisania. Sprawdz komunikaty przy polach.';
   }finally{busy=false;close.disabled=false;save.disabled=targets.every(target=>!target.current||target.attempted);}
  };
 }
};

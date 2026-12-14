(function () {
  let version=0,session=null;
  const locked=new Map();
  const inertSections=new Map();
  const isPublished=product=>Boolean(product?.allegroOfferId||product?.ovokoResult?.done);
  function plain(html,markup=false) {
    const template=document.createElement('template');template.innerHTML=String(html||'');
    template.content.querySelectorAll('script,style,iframe,object,embed,svg,math').forEach(node=>node.remove());
    if(markup){template.content.querySelectorAll('b,strong').forEach(node=>node.replaceWith(document.createTextNode(`**${node.textContent}**`)));template.content.querySelectorAll('li').forEach(node=>node.prepend(document.createTextNode('- ')));}
    template.content.querySelectorAll('br').forEach(node=>node.replaceWith(document.createTextNode('\n')));
    template.content.querySelectorAll('p,li,h1,h2,h3,div').forEach(node=>node.appendChild(document.createTextNode('\n')));
    return (template.content.textContent||'').trim();
  }
  async function request(target,body) {
    const token=await window.getWystawiaczToken();
    const response=await fetch(target.path,{method:'POST',cache:'no-store',signal:AbortSignal.timeout(30000),headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify(body)});
    const data=await response.json();if(!response.ok)throw Error(data.message||'Nie potwierdzono edycji.');return data;
  }
  function message(text) {
    let node=document.getElementById('publishedFormStatus');
    if(!node){node=document.createElement('p');node.id='publishedFormStatus';node.setAttribute('role','status');addButton.after(node);}
    node.textContent=text;node.hidden=!text;
  }
  function reset() {
    version++;session=null;document.body.classList.remove('editing-published-offer');
    for(const [node,disabled] of locked)node.disabled=disabled;locked.clear();
    for(const [node,inert] of inertSections)node.inert=inert;inertSections.clear();
    const editor=document.getElementById('descriptionVisualEditor');if(editor)editor.inert=false;
    addButton.disabled=false;message('');
  }
  function lock(node) {if(node&&!locked.has(node)){locked.set(node,node.disabled);node.disabled=true;}}
  function capture(product) {
    const draft=getFormProduct(product.id);
    const html=buildProductDescriptionForPublish(draft,[]).sections.flatMap(row=>row.items).filter(item=>item.type==='TEXT').map(item=>item.content).join('\n');
    return {title:draft.title,price:draft.price,number:draft.enteredPartNumber,description:plain(html),descriptionMarkup:plain(html,true),ovokoPrice:draft.ovokoListing?.price||'',ovokoCurrency:draft.ovokoListing?.currency,protected:JSON.stringify([draft.stock,draft.stockUnit,draft.photoNames,draft.categoryId,draft.selectedVehicleId,draft.shippingRateId,draft.returnPolicyId,draft.impliedWarrantyId])};
  }
  function canLeave() {
    if(session?.busy){showToast('Poczekaj na odczyt lub zapis oferty.');return false;}
    return !session?.baseline||JSON.stringify(capture(session.product))===JSON.stringify(session.baseline)||confirm('Porzucic niezapisane zmiany oferty na portalach?');
  }
  async function open(product) {
    reset();const current=version;
    const ovokoAvailable=window.ListingOvoko?.connected?.()===true;
    const targets=[...(product.allegroOfferId?[{id:String(product.allegroOfferId),portal:'Allegro',path:'/api/allegro/edit-offer'}]:[]),...(ovokoAvailable?[...new Set(product.ovokoResult?.partIds||[product.ovokoResult?.partId])].filter(Boolean).map(id=>({id:String(id),portal:'Ovoko',path:'/api/ovoko/editor'})):[])];
    if(!targets.length){message('Brak dostepnej oferty do edycji. Sprawdz polaczenie w panelu konta.');return;}
    session={product,targets,busy:true,baseline:null};
    const loading=[titleInput,priceInput,partNumber,descriptionTextInput,document.getElementById('listingOvokoPrice')].filter(Boolean);loading.forEach(lock);
    const editor=document.getElementById('descriptionVisualEditor');if(editor)editor.inert=true;
    document.body.classList.add('editing-published-offer');addButton.textContent='Zapisz zmiany na portalach';addButton.disabled=true;
    message('Pobieram aktualna oferte. Edycja: tytul, ceny i opis'+(ovokoAvailable?' oraz numer Ovoko':'')+'. Zapas, zdjecia i przypisania pozostaja bez zmian.');
    try{
      if(targets.length>201)throw Error('Edycja ponad 200 rekordow Ovoko naraz nie jest obslugiwana.');
      for(const target of targets){
        const data=await request(target,{operation:'read',id:target.id});
        if(version!==current||activeProductId!==product.id)return;
        if(String(data.id)!==target.id||!data.values||!/^[a-f0-9]{64}$/.test(data.revision))throw Error('Nie potwierdzono aktualnej wersji oferty.');
        target.current=data;
        if(target.portal==='Ovoko'&&target!==targets.at(-1))await new Promise(resolve=>setTimeout(resolve,2100));
      }
      if(version!==current||activeProductId!==product.id)return;
      for(const node of loading){node.disabled=locked.get(node);locked.delete(node);}if(editor)editor.inert=false;
      const allegro=targets.find(target=>target.portal==='Allegro'),ovoko=targets.filter(target=>target.portal==='Ovoko');
      if(allegro){titleInput.value=product.title=allegro.current.values.title;priceInput.value=product.price=allegro.current.values.price;}
      const source=allegro||ovoko[0];if(!source)throw Error('Brak ID oferty do edycji.');
      state.descriptionText=source.current.values.descriptionFormat==='html'?plain(source.current.values.description,true):source.current.values.description;
      state.descriptionFullLayout=true;state.vehicleDescriptionBlock=null;descriptionTextInput.value=state.descriptionText;
      product.descriptionText=state.descriptionText;product.descriptionFullLayout=true;
      if(ovoko.length){
        const currency=ovoko[0].current.values.currency||'';
        const sameCurrency=ovoko.every(target=>(target.current.values.currency||'')===currency);
        const samePrice=sameCurrency&&ovoko.every(target=>target.current.values.price===ovoko[0].current.values.price);
        const price=samePrice?ovoko[0].current.values.price:'';
        product.ovokoListing={...product.ovokoListing,price,currency:sameCurrency?currency:'',priceSource:'manual'};
        window.ListingOvoko?.restore(product);
        document.getElementById('listingOvokoPrice').value=price;
        if(!allegro)partNumber.value=product.enteredPartNumber=ovoko[0].current.values.number||'';
        if(!sameCurrency||ovoko.some(target=>!['PLN','EUR'].includes(target.current.values.currency)))lock(document.getElementById('listingOvokoPrice'));
      }
      categoryLocked=true;
      document.querySelectorAll('#stockInput,#stockUnitInput,#invoiceTypeInput,#invoiceVatRateInput,#categoryInput,#categorySearchInput,#categorySearchButton,#browseCategoriesButton,#openVehicleHistoryButton,#openVehiclesButton,#folderInput,#relinkFolderInput,#shippingRateInput,#returnPolicyInput,#impliedWarrantyInput,#warrantyInput,#togglePhotoButton,#mainPhotoButton,#rotatePhotoLeftButton,#rotatePhotoRightButton,.parameter-field input,.parameter-field select').forEach(lock);
      for(const id of ['parametersPanel','shippingRateButtons','vehicleButtons']){const node=document.getElementById(id);if(node){inertSections.set(node,node.inert);node.inert=true;}}
      if(!allegro){lock(titleInput);lock(priceInput);}if(!ovoko.length){lock(partNumber);lock(document.getElementById('listingOvokoPrice'));}
      updateSummary();renderProducts();session.baseline=capture(product);session.busy=false;addButton.disabled=false;
      message('Edycja istniejacej oferty: zapis aktualizuje portale, nie tworzy nowej aukcji. Zdjecia, zapas, kategoria i auto sa bez zmian.');
    }catch(error){if(version===current){session.busy=false;message(`${error.message} Kliknij aukcje ponownie, aby odczytac aktualne dane.`);}}
  }
  async function save(product) {
    if(!session||session.product.id!==product.id||session.busy||!session.baseline)return;
    const current=session,values=capture(product),baseline=current.baseline;
    const ovoko=current.targets.filter(target=>target.portal==='Ovoko');
    if(values.ovokoCurrency!==baseline.ovokoCurrency||values.ovokoPrice!==baseline.ovokoPrice&&ovoko.length&&(!['PLN','EUR'].includes(ovoko[0].current.values.currency)||ovoko.some(target=>target.current.values.currency!==ovoko[0].current.values.currency))){message('Nie potwierdzono jednej waluty ceny. Odczytaj oferte ponownie; kwoty pozostaly bez zmian.');return;}
    if(values.protected!==baseline.protected){message('Zmiany zdjec, zapasu, kategorii, auta lub wysylki nie sa obslugiwane w tej edycji. Przywroc je przed zapisem.');return;}
    if(values.title!==baseline.title&&(!values.title||window.TitleEditor.length(values.title)>75)||values.price!==baseline.price&&(!/^\d{1,7}(\.\d{1,2})?$/.test(values.price)||Number(values.price)<=0)||values.ovokoPrice!==baseline.ovokoPrice&&(!/^\d{1,7}(\.\d{1,2})?$/.test(values.ovokoPrice)||Number(values.ovokoPrice)<=0)){message('Wpisz poprawny tytul i dodatnie ceny. Niczego nie zapisano.');return;}
    current.busy=true;addButton.disabled=true;let wrote=false,uncertain=false,needsRefresh=false;const reports=[];
    try{
      for(const target of current.targets){
        const changes={};
        const changed=(field,key)=>{if(values[key]!==baseline[key])changes[field]=values[key];};
        if(target.portal==='Allegro'){changed('title','title');changed('price','price');}else{changed('number','number');changed('price','ovokoPrice');}
        if(target.portal==='Allegro'){changed('description','descriptionMarkup');if(changes.description!==undefined)changes.descriptionFormat='markdown';}else changed('description','description');
        if(!Object.keys(changes).length)continue;
        if(changes.price!==undefined&&(!/^\d{1,7}(\.\d{1,2})?$/.test(changes.price)||Number(changes.price)<=0)||changes.title!==undefined&&!changes.title.trim())throw Error('Wpisz poprawny tytul i dodatnie ceny.');
        wrote=true;
        try{
          const result=await request(target,{operation:'save',id:target.id,expected:target.current.revision,changes});
          reports.push(`${target.portal}: ${result.message||result.state}`);
          if(result.state!=='done'){uncertain=true;continue;}
          if(result.values&&/^[a-f0-9]{64}$/.test(result.revision))target.current=result;else needsRefresh=true;
          if(target.portal==='Allegro'){if(changes.title!==undefined)product.title=changes.title;if(changes.price!==undefined)product.price=changes.price;}
          else{if(changes.price!==undefined)product.ovokoListing.price=changes.price;if(changes.number!==undefined&&!product.allegroOfferId)product.enteredPartNumber=changes.number;}
          if(changes.description!==undefined){if(target.portal==='Allegro'||!product.allegroOfferId){product.descriptionText=state.descriptionText;product.descriptionFullLayout=true;}else product.ovokoNotes=changes.description;}
        }catch(error){uncertain=true;reports.push(`${target.portal}: ${error.message}`);}
        if(target.portal==='Ovoko'&&target!==current.targets.at(-1))await new Promise(resolve=>setTimeout(resolve,6250));
      }
      renderProducts();document.dispatchEvent(new Event('wystawiacz-session-change'));
      if(!wrote){message('Brak zmian do zapisania.');addButton.disabled=false;}
      else if(uncertain)message(`${reports.join(' ')} Nie ponawiamy automatycznie. Kliknij aukcje ponownie, aby sprawdzic wynik.`);
      else{current.baseline=values;addButton.disabled=needsRefresh;message(`${reports.join(' ')} ${needsRefresh?'Kliknij aukcje ponownie przed kolejna edycja.':'Zapisano zmiany na portalach.'}`);}
    }catch(error){message(error.message);if(!wrote)addButton.disabled=false;}
    finally{current.busy=false;}
  }
  window.PublishedForm={open,save,reset,canLeave,isPublished};
})();

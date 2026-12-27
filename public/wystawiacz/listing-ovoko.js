/* Optional Ovoko channel; the existing Allegro form remains the default. */
window.ListingOvoko = (() => {
  const $ = id => document.getElementById(id);
  const esc = value => { const el=document.createElement("span"); el.textContent=String(value??""); return el.innerHTML.replace(/"/g,"&quot;").replace(/'/g,"&#39;"); };
  let hooks, library=[], loading=false, modelsRun=0, pendingVehicleId="", restoredVehicle=null, listingTarget="allegro", stockMode="shared", categoryTimer, categoryTitle="", categoryRun=0;
  let categorySearchTimer,categorySearchRun=0,categoryMatches=[],categoryIndex=-1;
  let available=false,manualPrice=false,priceLocked=false;
  let categoryProduct=null,categoryBinding=0,categoryState={categoryId:'',categoryName:'',categorySource:'auto',categoryTitle:''};
  const categoryJobs=new WeakMap();
  document.documentElement.classList.add('ovoko-unavailable');
  const availabilityStyle=document.createElement('style');
  availabilityStyle.textContent='.ovoko-unavailable .ovoko-field,.ovoko-unavailable .ovoko-field + .publish-error,.ovoko-unavailable [data-portal="Ovoko"],.ovoko-unavailable .product-ovoko-price,.ovoko-unavailable .ovoko-button,.ovoko-unavailable .publish-both-button,.ovoko-unavailable #publishBothCurrentButton,.ovoko-unavailable #publishOvokoCurrentButton,.ovoko-unavailable #workspaceCarOvokoDetails,.ovoko-unavailable #listingWheelFields{display:none!important}';
  document.head.append(availabilityStyle);
  const sleep = ms => new Promise(resolve=>setTimeout(resolve,ms));
  const carKeys=["brandId","modelId","year","vin","engineCode","capacity","power","mileage","color","place"];
  const wheelKeys=["quantity","width","height","treadDepth","fixingPoints","spacing","centralDiameter"];
  async function request(path,body,method="POST",signal) {
    signal?.throwIfAborted();
    const token=await window.getWystawiaczToken();
    signal?.throwIfAborted();
    if(!token)throw new Error("Zaloguj sie ponownie do Wystawiacza.");
    const response=await fetch(path,{method,...(signal?{signal}:{}),headers:{Authorization:`Bearer ${token}`,...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});
    let data;try{data=await response.json();}catch{throw new Error(`Serwer nie zwrocil JSON (HTTP ${response.status}). Sprawdz wynik przed ponowieniem.`);}
    if(!response.ok){const error=new Error(data.message||`HTTP ${response.status}`);error.code=data.code;throw error;}
    return data;
  }
  const read=async(operation,extra={})=>{
    if(!available)return [];
    return operation==="brands"?(await request("/api/ovoko/test",{useSaved:true})).brands:(await request("/api/ovoko/read",{useSaved:true,operation,...extra})).rows;
  };
  function showError(error){$("workspaceCarsStatus").textContent=error.message;}
  function options(select,rows,placeholder,value=""){
    select.innerHTML=`<option value="">${esc(placeholder)}</option>`+rows.map(row=>`<option value="${esc(row.id)}">${esc(row.name)}${row.years?` (${esc(row.years)})`:""}</option>`).join("");
    select.value=value;
  }
  async function brands(){
    if($("workspaceCarBrandId").options.length>1)return;
    options($("workspaceCarBrandId"),await read("brands"),"Wybierz marke");
  }
  async function models(value=""){
    const run=++modelsRun,brand=$("workspaceCarBrandId").value;
    options($("workspaceCarModelId"),[],"Wybierz model");
    if(!brand)return;
    const rows=await read("models",{brandId:brand});
    if(run===modelsRun)options($("workspaceCarModelId"),rows,"Wybierz model",value);
  }
  function libraryRender(){
    const query=$("workspaceCarsSearch").value.trim().toLocaleLowerCase();
    $("workspaceCarsList").innerHTML=library.filter(row=>`${row.payload.short} ${row.payload.full} ${row.payload.ovoko?.vin||""}`.toLocaleLowerCase().includes(query)).map(row=>`<button class="secondary-button" type="button" data-library-car="${esc(row.id)}">${esc(row.payload.buttonLabel||row.payload.short)}${row.payload.ovoko?` / ${esc(row.payload.ovoko.year)} ${esc(row.payload.ovoko.vin)}`:""}</button>`).join("")||"<small>Brak zapisanych aut w tej czesci listy.</small>";
    $("workspaceCarsList").querySelectorAll("[data-library-car]").forEach(button=>button.onclick=()=>{
      const row=library.find(item=>item.id===button.dataset.libraryCar);
      hooks.useHistory({...row.payload,id:row.id,libraryId:row.libraryId||row.payload.libraryId||"",libraryRevision:row.revision||row.payload.libraryRevision||0});
      $("workspaceCarsDialog").close();
    });
  }
  async function loadLibrary(){
    if(loading)return;loading=true;$("workspaceCarsStatus").textContent="Wczytuje Moje samochody...";
    try{
      const all=new Map();library=[];
      for(let offset=0;;offset+=100){
        const result=await request(`/api/workspace/vehicles?offset=${offset}`,null,"GET");
        if(!Array.isArray(result.vehicles))throw new Error("Nieprawidlowa lista samochodow.");
        for(const row of result.vehicles)all.set(row.id,{...row,libraryId:row.id});
        library=[...all.values()];libraryRender();
        if(result.vehicles.length<100)break;
      }
      for(let offset=0;;offset+=100){
        const result=await request(`/api/workspace/vehicle-history?offset=${offset}`,null,"GET");
        if(!Array.isArray(result.sessions))throw new Error("Nie odczytano historii sesji.");
        for(const session of result.sessions)for(const car of Array.isArray(session.vehicles)?session.vehicles:[]){
          if(!car||typeof car.id!=="string"||typeof car.short!=="string"||typeof car.full!=="string")continue;
          const id=car.libraryId||car.id;if(!all.has(id))all.set(id,{id,payload:car});
        }
        library=[...all.values()];libraryRender();
        if(result.sessions.length<100)break;
      }
      $("workspaceCarsStatus").textContent=`Historia: ${library.length} aut. Kliknij auto, aby uzyc go w tej aukcji.`;
    }catch(error){showError(error);}finally{loading=false;}
  }
  function mount(callbacks){
    hooks=callbacks;
    const price=document.createElement("label");price.className="field ovoko-field";
    price.innerHTML='<span>Cena Ovoko</span><div class="suffix-input"><input id="listingOvokoPrice" type="number" min="0.01" step="0.01" placeholder="0,00"><b>PLN</b></div>';
    $("priceInput").closest(".pricing-final-row").append(price);
    const category=document.createElement("div");category.className="ovoko-field ovoko-category";
    category.innerHTML='<span>Kategoria Ovoko</span><div class="ovoko-category-search"><input id="listingOvokoCategorySearch" type="search" role="combobox" autocomplete="off" maxlength="120" aria-label="Szukaj kategorii Ovoko" aria-autocomplete="list" aria-expanded="false" aria-controls="listingOvokoCategoryResults" placeholder="Auto - wpisz, aby zmienic"><button id="listingOvokoCategoryAuto" type="button" title="Wroc do automatycznego doboru kategorii">Auto</button></div><div id="listingOvokoCategoryResults" role="listbox" aria-label="Podpowiedzi kategorii Ovoko" hidden></div><select id="listingOvokoCategory" aria-label="Kategoria Ovoko" hidden tabindex="-1"><option value="">Automatycznie</option></select>';
    $("categoryInput").after(category);
    const wheels=document.createElement("details");wheels.id="listingWheelFields";wheels.className="workspace-ovoko-panel";wheels.hidden=true;
    wheels.innerHTML='<summary>Opony / felgi - uzupelnienie</summary><div class="workspace-ovoko-grid">'+[["quantity","Sztuk w komplecie (nie zapas)"],["width","Szerokosc opony, np. 205"],["height","Profil opony, np. 55"],["treadDepth","Bieznik mm"],["fixingPoints","Liczba otworow, np. 5"],["spacing","Rozstaw srub, np. 112"],["centralDiameter","Otwor centralny mm"]].map(([key,label])=>`<label>${label}<input id="listingWheel_${key}" type="text" maxlength="32" placeholder="Automatycznie"></label>`).join("")+"</div>";
    category.after(wheels);
    $("listingOvokoCategory").onchange=()=>{
      if(categoryProtected(categoryProduct)){paintCategory();return;}
      categoryRun++;clearTimeout(categoryTimer);if(categoryProduct)categoryJobs.delete(categoryProduct);
      const select=$("listingOvokoCategory");
      categoryState={categoryId:select.value,categoryName:select.value?select.selectedOptions[0]?.textContent||'':'',categorySource:select.value?'manual':'auto',categoryTitle:''};
      storeCategory(categoryProduct,categoryState);paintCategory();
      if(!select.value){categoryTitle='';scheduleCategory();}
      document.dispatchEvent(new Event("wystawiacz-session-change"));
    };
    const search=$("listingOvokoCategorySearch");
    search.onfocus=()=>{search.select();void searchCategories(/^Kategoria \d+$/.test(search.value)?$("listingOvokoCategory").value:search.value);};
    search.oninput=()=>{clearTimeout(categorySearchTimer);categorySearchRun++;categoryMatches=[];categoryIndex=-1;search.removeAttribute("aria-activedescendant");search.setAttribute("aria-expanded","true");$("listingOvokoCategoryResults").hidden=false;$("listingOvokoCategoryResults").textContent="Szukam...";categorySearchTimer=setTimeout(()=>void searchCategories(search.value),250);};
    search.onkeydown=event=>{
      if(event.key==="Escape"){event.preventDefault();closeCategorySearch();return;}
      if(event.key==="Enter"){event.preventDefault();if(categoryIndex>=0&&categoryMatches[categoryIndex])chooseCategory(categoryMatches[categoryIndex]);return;}
      if(["ArrowDown","ArrowUp"].includes(event.key)){
        event.preventDefault();if($("listingOvokoCategoryResults").hidden){void searchCategories(search.value);return;}
        if(!categoryMatches.length)return;
        categoryIndex=Math.max(0,Math.min(categoryMatches.length-1,categoryIndex+(event.key==="ArrowDown"?1:-1)));highlightCategory();
      }
      if(event.key==="Tab")closeCategorySearch();
    };
    $("listingOvokoCategoryAuto").onclick=()=>{categoryRun++;const select=$("listingOvokoCategory");select.value="";select.dataset.manual="";search.value="";search.title="";closeCategorySearch();select.dispatchEvent(new Event("change",{bubbles:true}));};
    document.addEventListener("pointerdown",event=>{if(!category.contains(event.target))closeCategorySearch();});
    $("titleInput").addEventListener("input",scheduleCategory);
    const actions=$("publishCurrentButton").parentElement;
    $("publishCurrentButton").textContent="Wystaw Allegro";
    for(const [id,label,target] of [["publishOvokoCurrentButton","Wystaw Ovoko","ovoko"],["publishBothCurrentButton","Wystaw Allegro i Ovoko","both"]]){
      const button=document.createElement("button");button.id=id;button.type="button";button.className="primary-button ovoko-button";button.textContent=label;button.onclick=()=>hooks.publishCurrent(target);actions.append(button);
    }
    const historyButton=document.createElement("button");historyButton.id="openVehicleHistoryButton";historyButton.type="button";historyButton.className="secondary-button";historyButton.textContent="Historia samochodow";
    $("openVehiclesButton").before(historyButton);
    const archive=document.createElement("dialog");archive.id="workspaceCarsDialog";
    archive.innerHTML=`<div class="models-dialog-heading"><h3>Historia samochodow</h3><button class="secondary-button" type="button" id="workspaceCarsClose">Zamknij</button></div><input id="workspaceCarsSearch" type="search" placeholder="Szukaj auta / VIN" aria-label="Szukaj w historii samochodow"><div id="workspaceCarsList" class="workspace-cars-library"></div><p id="workspaceCarsStatus" role="status"></p>`;
    document.body.append(archive);
    historyButton.onclick=()=>{archive.showModal();loadLibrary();};
    $("workspaceCarsClose").onclick=()=>archive.close();
    $("workspaceCarsSearch").oninput=libraryRender;
    const form=document.createElement("details");form.id="workspaceCarOvokoDetails";form.className="workspace-ovoko-panel";
    form.innerHTML=`<summary>Dane samochodu Ovoko</summary><label><input type="checkbox" id="workspaceCarOvokoEnabled"> Zapisz takze w Ovoko</label><div class="workspace-ovoko-grid"><label>Marka Ovoko<select id="workspaceCarBrandId"><option value="">Wybierz marke</option></select></label><label>Model Ovoko<select id="workspaceCarModelId"><option value="">Wybierz model</option></select></label>${[["year","Rok produkcji","number"],["vin","VIN (opcjonalnie)","text"],["engineCode","Kod silnika","text"],["capacity","Pojemnosc cm3","number"],["power","Moc kW","number"],["mileage","Przebieg km","number"],["color","Kolor","text"],["place","Miejsce w magazynie","text"]].map(([key,label,type])=>`<label>${label}<input id="workspaceCar${key[0].toUpperCase()+key.slice(1)}" type="${type}" ${type==="number"?'min="0" step="1"':'maxlength="100"'}></label>`).join("")}</div>`;
    $("addVehicleButton").before(form);
    form.ontoggle=()=>{if(form.open)brands().catch(showError);};
    $("workspaceCarBrandId").onchange=()=>models().catch(showError);
    $('priceInput').addEventListener('input',syncPrice);
    $('listingOvokoPrice').addEventListener('input',()=>{manualPrice=true;});
    void request('/api/ovoko/status',null,'GET').then(data=>{
      available=data.connected===true;
      document.documentElement.classList.toggle('ovoko-unavailable',!available);
      if(available){syncPrice();scheduleCategory();}
      document.dispatchEvent(new Event('wystawiacz-ovoko-connection'));
    }).catch(()=>{available=false;document.documentElement.classList.add('ovoko-unavailable');});
  }
  function syncPrice(){
    if(!available||manualPrice||priceLocked||document.body.classList.contains('editing-published-offer')||!$('listingOvokoPrice')||restoredVehicle&&Object.hasOwn(restoredVehicle,'currency')&&restoredVehicle.currency!=='PLN')return;
    $('listingOvokoPrice').value=$('priceInput').value;
  }
  function editorReset(){
    pendingVehicleId="";
    if(!$("workspaceCarOvokoEnabled"))return;
    modelsRun++;$("workspaceCarOvokoEnabled").checked=false;
    for(const key of carKeys)$("workspaceCar"+key[0].toUpperCase()+key.slice(1)).value="";
  }
  async function editorRestore(vehicle){
    editorReset();if(!available||!vehicle.ovoko)return;
    $("workspaceCarOvokoEnabled").checked=true;
    $("workspaceCarOvokoDetails").open=true;
    for(const key of carKeys.filter(key=>!["brandId","modelId"].includes(key)))$("workspaceCar"+key[0].toUpperCase()+key.slice(1)).value=vehicle.ovoko[key]||"";
    try{await brands();$("workspaceCarBrandId").value=vehicle.ovoko.brandId;await models(vehicle.ovoko.modelId);}catch(error){showError(error);}
  }
  async function saveVehicle(vehicle,existing){
    let ovoko=available?null:existing?.ovoko||null;
    if(available&&$("workspaceCarOvokoEnabled").checked){
      ovoko=Object.fromEntries(carKeys.map(key=>[key,$("workspaceCar"+key[0].toUpperCase()+key.slice(1)).value.trim()]));
      ovoko.vin=ovoko.vin.toUpperCase();
    }
    const id=existing?.libraryId||pendingVehicleId||(pendingVehicleId=crypto.randomUUID());
    const payload={manufacturer:vehicle.manufacturer,short:vehicle.short,buttonLabel:vehicle.buttonLabel||"",full:vehicle.full,ovoko};
    let result;
    try{result=await request("/api/workspace/vehicles",{id,revision:existing?.libraryRevision||0,payload},"PUT");}
    catch(error){
      const saved=await request(`/api/workspace/vehicles?id=${encodeURIComponent(id)}`,null,"GET").catch(()=>null);
      const same=saved?.vehicle&&["manufacturer","short","buttonLabel","full"].every(key=>saved.vehicle.payload[key]===payload[key])&&carKeys.every(key=>(saved.vehicle.payload.ovoko?.[key]||"")===(payload.ovoko?.[key]||""));
      if(!same)throw error;
      result=saved;
    }
    Object.assign(vehicle,result.vehicle.payload,{libraryId:id,libraryRevision:result.vehicle.revision});
    // Keep the local/persistent identity even if the remote write has an uncertain outcome.
    if(ovoko&&available){try{vehicle.ovokoCarId=(await request("/api/ovoko/workspace-vehicle",{vehicleId:id,create:true})).carId;}catch(error){vehicle.ovokoCarError=error.message;}}
    return vehicle;
  }
  function capture(vehicle){if(!available)return restoredVehicle||undefined;syncPrice();return {...captureRaw(vehicle),priceSource:manualPrice||priceLocked?'manual':'allegro'};}
  function captureRaw(vehicle){
    if(!$("listingOvokoPrice"))return undefined;
    const category={...categoryState};
    if(category.categorySource==='auto'&&category.categoryTitle!==$("titleInput").value.trim()){category.categoryId='';category.categoryName='';}
    return {enabled:listingTarget!=="allegro",target:listingTarget,price:$("listingOvokoPrice").value.trim(),stockMode,...category,vehicleId:vehicle?vehicle.ovoko&&vehicle.libraryId||"":restoredVehicle?.vehicleId||"",vehicleName:vehicle?vehicle.short||"":restoredVehicle?.vehicleName||"",wheel:$("listingWheelFields").hidden?{}:Object.fromEntries(wheelKeys.map(key=>[key,$("listingWheel_"+key).value.trim()])),...(restoredVehicle&&Object.hasOwn(restoredVehicle,"currency")?{currency:typeof restoredVehicle.currency==="string"?restoredVehicle.currency:""}:{})};
  }
  function restore(product){
    if(!$("listingOvokoPrice"))return;
    const data=product?.ovokoListing||{};
    categoryRun++;closeCategorySearch();clearTimeout(categoryTimer);
    categoryProduct=product||null;categoryBinding++;categoryState=categoryFields(data);
    restoredVehicle=product?.ovokoListing||null;
    priceLocked=!!(product?.ovokoResult?.done||product?.ovokoNativeStarted);
    manualPrice=data.priceSource==='manual'||Object.hasOwn(data,'currency')&&data.currency!=='PLN'||!!data.price&&data.priceSource!=='allegro';
    listingTarget=data.target||(data.enabled?"both":"allegro");stockMode=data.stockMode||"shared";
    $("listingOvokoPrice").value=data.price||"";
    $("listingOvokoPrice").closest(".suffix-input").querySelector("b").textContent=Object.hasOwn(data,"currency")?data.currency||"wg konta":"PLN";
    for(const key of wheelKeys)$("listingWheel_"+key).value=data.wheel?.[key]||"";
    paintCategory();categoryTitle="";scheduleCategory();
    syncPrice();
  }
  function refreshVehicle(){
    if(!$("listingOvokoVehicle"))return;
    const selected=hooks?.selected(),name=selected?.libraryId?selected.short:!selected?restoredVehicle?.vehicleName:"";
    $("listingOvokoVehicle").textContent=name?`Samochod: ${name}`:"Wybierz auto z listy sesji. Uzupelnij jego dane Ovoko w oknie samochodow.";
  }
  function categoryFields(data={}){
    data=data||{};
    return {categoryId:data.categoryId||'',categoryName:data.categoryName||'',categorySource:data.categorySource==='auto'?'auto':data.categorySource==='manual'||data.categoryId?'manual':'auto',categoryTitle:data.categoryTitle||''};
  }
  const categoryKey=data=>JSON.stringify(categoryFields(data));
  function categoryProtected(product){return !!(product&&(product.allegroOfferId||product.ovokoResult?.done||product.ovokoNativeStarted||product.publicationQueued||product.publicationPhase||typeof publishingProducts!=='undefined'&&publishingProducts.has(product.id)));}
  function categoryPresent(product){return !product?.id||typeof state==='undefined'||!Array.isArray(state.products)||state.products.includes(product);}
  function categoryActive(product){return product===categoryProduct&&(typeof activeProductId==='undefined'||!product?.id||activeProductId===product.id);}
  function storeCategory(product,fields){
    if(!product)return;
    product.ovokoListing={enabled:false,target:'allegro',price:'',stockMode:'shared',vehicleId:'',vehicleName:'',...product.ovokoListing,...fields};
  }
  function paintCategory(){
    const select=$("listingOvokoCategory"),input=$("listingOvokoCategorySearch");if(!select||!input)return;
    const data=categoryState;
    if(data.categoryId){let option=[...select.options].find(row=>row.value===data.categoryId);if(!option){option=new Option('',data.categoryId);select.add(option);}option.textContent=data.categoryName||`Kategoria ${data.categoryId}`;}
    select.value=data.categoryId;select.dataset.manual=data.categorySource==='manual'?data.categoryId:'';
    select.options[0].textContent=data.categorySource==='auto'&&data.categoryId?`Auto: ${data.categoryName}`:'Automatycznie';
    input.value=select.dataset.manual?select.selectedOptions[0]?.textContent||'':'';
    input.placeholder=data.categorySource==='auto'&&data.categoryId?`Auto: ${data.categoryName}`:'Auto - wpisz, aby zmienic';
    input.title=data.categoryName;refreshWheels();
  }
  async function lookupCategory(title,signal,product){
    const controller=new AbortController();let timer,abort;
    // Race the whole request (including token lookup and body read), not only fetch.
    const stopped=new Promise((_,reject)=>{abort=()=>{controller.abort();reject(new DOMException('Anulowano','AbortError'));};signal?.addEventListener('abort',abort,{once:true});timer=setTimeout(()=>{controller.abort();reject(Error('Przekroczono czas odczytu kategorii.'));},12000);});
    try{
      if(signal?.aborted)abort();
      const result=await Promise.race([request('/api/ovoko/workspace-category',{title},'POST',controller.signal),stopped]);
      if(!result.category)return null;
      const row=result.category;
      if(typeof row.id!=='string'||!/^[1-9]\d{0,11}$/.test(row.id)||typeof row.name!=='string'||!row.name.trim()||row.name.length>1000)throw Error('Nieprawidlowa kategoria serwera.');
      if(product?.betaAIModel==='Moj komputer AI'&&window.LocalListingCategories&&!window.LocalListingCategories.compatibleOvoko(product.betaAIProposal?.partName,row.name))return null;
      return {id:row.id,name:row.name};
    }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
  }
  async function suggestCategory(product,expected={}){
    if(!available)return {applied:false,reason:'unconfigured'};
    if(expected.signal?.aborted)return {applied:false,reason:'aborted'};
    if(categoryProtected(product))return {applied:false,reason:'published'};
    if(!product||!categoryPresent(product))return {applied:false,reason:'stale'};
    const title=expected.expectedTitle??product.title;
    if(typeof title!=='string'||product.title!==title)return {applied:false,reason:'stale'};
    if(title.trim().length<3||title.length>500)return {applied:false,reason:'no-match'};
    if(categoryFields(product.ovokoListing).categorySource==='manual')return {applied:false,reason:'manual'};
    const before=categoryKey(product.ovokoListing),wasActive=categoryActive(product);
    if(wasActive){clearTimeout(categoryTimer);categoryRun++;}
    const binding=categoryBinding,run=categoryRun,job={};categoryJobs.set(product,job);
    const current=()=>available&&!expected.signal?.aborted&&categoryJobs.get(product)===job&&categoryPresent(product)&&!categoryProtected(product)&&product.title===title&&categoryKey(product.ovokoListing)===before&&(!wasActive||categoryActive(product)&&binding===categoryBinding&&run===categoryRun);
    try{
      const category=await lookupCategory(title.trim(),expected.signal,product);
      if(!current())return {applied:false,reason:expected.signal?.aborted?'aborted':categoryFields(product.ovokoListing).categorySource==='manual'?'manual':'stale'};
      if(!category)return {applied:false,reason:'no-match'};
      const fields={categoryId:category.id,categoryName:category.name,categorySource:'auto',categoryTitle:title.trim()};storeCategory(product,fields);
      if(categoryActive(product)){
        categoryState=fields;
        if($("titleInput").value.trim()===title.trim()){categoryRun++;clearTimeout(categoryTimer);categoryTitle=title.trim();paintCategory();}
      }
      document.dispatchEvent(new Event('wystawiacz-session-change'));
      return {applied:true,category};
    }catch{return {applied:false,reason:expected.signal?.aborted?'aborted':current()?'error':'stale'};}
  }
  function scheduleCategory(){
    if(!available||categoryProtected(categoryProduct))return;
    refreshWheels();
    if(!$("listingOvokoCategory")||categoryState.categorySource==='manual')return;
    const title=$("titleInput").value.trim();if(title===categoryTitle)return;categoryTitle=title;clearTimeout(categoryTimer);const run=++categoryRun,binding=categoryBinding,product=categoryProduct,before=categoryKey(categoryState),stored=categoryKey(product?.ovokoListing);
    const current=()=>available&&run===categoryRun&&binding===categoryBinding&&categoryActive(product)&&categoryPresent(product)&&!categoryProtected(product)&&$("titleInput").value.trim()===title&&categoryKey(categoryState)===before&&categoryKey(product?.ovokoListing)===stored;
    if(title.length<3||title.length>500){paintCategory();return;}
    if(categoryState.categoryId&&categoryState.categoryTitle===title){paintCategory();return;}
    $("listingOvokoCategorySearch").placeholder="Dobieram kategorie...";
    categoryTimer=setTimeout(async()=>{
      if(!current())return;
      try{
        const category=await lookupCategory(title,undefined,product);if(!current())return;
        if(!category){$("listingOvokoCategorySearch").placeholder='Nie dopasowano - wpisz kategorie';categoryTitle='';return;}
        categoryState={categoryId:category.id,categoryName:category.name,categorySource:'auto',categoryTitle:title};storeCategory(product,categoryState);paintCategory();
        document.dispatchEvent(new Event('wystawiacz-session-change'));
      }catch{if(current()){$("listingOvokoCategorySearch").placeholder='Nie odczytano - wpisz, aby ponowic';categoryTitle='';}}
    },1100);
  }
  function closeCategorySearch(){
    categorySearchRun++;clearTimeout(categorySearchTimer);
    if(!$("listingOvokoCategoryResults"))return;
    $("listingOvokoCategoryResults").hidden=true;$("listingOvokoCategorySearch").setAttribute("aria-expanded","false");$("listingOvokoCategorySearch").removeAttribute("aria-activedescendant");
    const select=$("listingOvokoCategory");$("listingOvokoCategorySearch").value=select.dataset.manual?select.selectedOptions[0]?.textContent||"":"";
  }
  function highlightCategory(){
    $("listingOvokoCategoryResults").querySelectorAll("[role=option]").forEach((row,index)=>row.setAttribute("aria-selected",String(index===categoryIndex)));
    if(categoryIndex>=0){const id=`listingOvokoMatch${categoryIndex}`;$("listingOvokoCategorySearch").setAttribute("aria-activedescendant",id);$(id)?.scrollIntoView({block:"nearest"});}
  }
  function chooseCategory(row){
    if(!available||categoryProtected(categoryProduct))return;
    categoryRun++;clearTimeout(categoryTimer);const select=$("listingOvokoCategory");
    if(![...select.options].some(option=>option.value===row.id))select.add(new Option(row.name,row.id));
    select.value=row.id;select.dataset.manual=row.id;$("listingOvokoCategorySearch").title=row.path||row.name;
    closeCategorySearch();select.dispatchEvent(new Event("change",{bubbles:true}));
  }
  async function searchCategories(query){
    if(!available){closeCategorySearch();return;}
    const run=++categorySearchRun,binding=categoryBinding,list=$("listingOvokoCategoryResults"),input=$("listingOvokoCategorySearch"),title=$("titleInput").value.trim();
    const current=()=>available&&run===categorySearchRun&&binding===categoryBinding&&title===$("titleInput").value.trim();
    list.hidden=false;list.textContent="Szukam...";input.setAttribute("aria-expanded","true");categoryIndex=-1;categoryMatches=[];
    try{
      const result=await request("/api/ovoko/workspace-category",{title,...(query.trim()?{query:query.trim()}:{})});
      if(!current())return;
      categoryMatches=(result.suggestions||[]).filter(row=>/^\d+$/.test(row.id)&&typeof row.name==="string").slice(0,12);list.replaceChildren();
      if(!categoryMatches.length){list.textContent=query.trim()?"Brak wynikow. Wpisz krotsza nazwe czesci.":"Wpisz nazwe kategorii, np. sterownik, pompa ABS.";return;}
      for(const [index,row] of categoryMatches.entries()){
        const button=document.createElement("button");button.type="button";button.id=`listingOvokoMatch${index}`;button.setAttribute("role","option");button.setAttribute("aria-selected","false");button.tabIndex=-1;
        const name=document.createElement("strong"),path=document.createElement("small");name.textContent=row.name;path.textContent=row.path||row.name;button.append(name,path);button.onpointerdown=event=>event.preventDefault();button.onclick=()=>{if(current())chooseCategory(row);};list.append(button);
      }
    }catch(error){if(run===categorySearchRun){list.textContent=`Nie odczytano kategorii: ${error.message}`;}}
    finally{if(run===categorySearchRun&&!list.hidden&&document.activeElement===input)list.scrollIntoView({block:"nearest"});}
  }
  async function preflight(product){
    const data=product.ovokoListing;if(!data?.enabled)return;
    if(!available)throw new Error("Najpierw skonfiguruj polaczenie portalu w panelu konta.");
    if(Object.hasOwn(data,'currency')&&data.currency!=='PLN')throw new Error("Nowa oferta wymaga ceny w PLN. Zachowano zapisana kwote i walute; nie przeliczamy ich automatycznie.");
    if(product.ovokoNativeSource&&product.ovokoNativeSource.currency!=='PLN')throw new Error("Zapisane zrodlo oferty ma inna lub niepotwierdzona walute. Niczego nie przeliczono.");
    if(!/^\d{1,7}(\.\d{1,2})?$/.test(data.price)||Number(data.price)<=0)throw new Error("Podaj osobna dodatnia cene Ovoko.");
    if(!["shared","separate"].includes(data.stockMode))throw new Error("Wybierz tryb zapasu Ovoko.");
    if(data.vehicleId)await request("/api/ovoko/workspace-vehicle",{vehicleId:data.vehicleId,create:false});
  }
  let nextItem=0;
  async function publish(product,render){
    if(!product.ovokoListing?.enabled||product.ovokoResult?.done)return;
    product.ovokoError="";product.ovokoErrorCode="";product.ovokoPendingActivation=false;product.ovokoStatus="Sprawdzam Ovoko...";render();
    try{
      await preflight(product);
      const data=product.ovokoListing;
      const binding=(await request("/api/ovoko/bulk",{operation:"start",adjustment:{mode:"none",value:"0"}})).binding;
      // The server re-reads the owned Allegro offer; this is plain description text only.
      const notes=String(product.ovokoNotes||product.descriptionText||"").slice(0,40000);
      const base={offerId:String(product.allegroOfferId),vehicleId:data.vehicleId,price:data.price,stockMode:data.stockMode,categoryId:data.categoryId||"",notes,binding,...(Object.values(data.wheel||{}).some(Boolean)?{wheel:data.wheel}:{})};
      let result;
      const activationDeadline=Date.now()+60000;let activationReads=0;
      do{
        result=await request("/api/ovoko/workspace-listing",{...base,operation:"prepare"});
        if(result.activationPending){
          product.allegroPublicationStatus=result.allegroStatus||"ACTIVATING";
          product.ovokoPendingActivation=true;product.publishStatus=result.sourceUnavailable?"ALLEGRO: ODCZYT":"ALLEGRO: AKTYWACJA";product.ovokoStatus=result.sourceUnavailable?"Czekam na dane istniejacej oferty Allegro...":"Czekam na aktywacje Allegro...";render();
          if(++activationReads>=12||Date.now()>=activationDeadline){const error=new Error(result.sourceUnavailable?"Allegro nadal nie udostepnia szczegolow istniejacej oferty. Zachowano ID. Sprawdz oferte i konto w Allegro; nie wystawiaj jej ponownie.":"Allegro jeszcze nie potwierdzilo aktywacji. Oferta ma juz ID; nie tworzymy jej ponownie. Sprawdz Allegro, a potem kliknij tylko Ovoko.");error.code=result.sourceUnavailable?"allegro_offer_unavailable":"allegro_activation_pending";throw error;}
          await sleep(Math.max(1,Math.min(5,result.retryAfter||3))*1000);
        }else{
          product.ovokoPendingActivation=false;if(result.allegroStatus){product.allegroPublicationStatus=result.allegroStatus;if(result.allegroStatus==="ACTIVE")product.publishStatus="WYSTAWIONO";}
          if(result.webPending){product.ovokoStatus="Dopasowuje auto...";render();await sleep((result.retryAfter||5)*1000);}
        }
      }while(result.webPending||result.activationPending);
      if(!result.alreadyCreated){
        const prepared=result.prepared,expectedSource=result.expectedSource;
        do{
          product.ovokoStatus="Wystawiam w Ovoko...";render();
          await sleep(Math.max(0,nextItem-Date.now()));nextItem=Date.now()+6250;
          result=await request("/api/ovoko/workspace-listing",{...base,operation:"item",prepared,expectedSource});
        }while(result.moreUnits);
      }
      product.ovokoResult={done:true,partId:result.partId,partIds:result.partIds||[result.partId]};
      product.ovokoStatus=`Ovoko: wystawiono${result.partId?` / ID ${result.partId}`:""}`;
    }catch(error){product.ovokoPendingActivation=error.code==="allegro_activation_pending";product.ovokoErrorCode=error.code||"ovoko_publish_error";product.ovokoError=error.message;product.ovokoStatus=error.code==="allegro_activation_pending"?"Ovoko: czeka na Allegro":"Ovoko: wymaga sprawdzenia";}
    render();
    document.dispatchEvent(new Event("wystawiacz-session-change"));
  }
  async function publishNative(product,render){
    if(product.ovokoResult?.done)return;
    const wasStarted=product.ovokoNativeStarted===true;
    product.ovokoError="";product.ovokoStatus="Przygotowuje Ovoko...";render();
    try{
      await preflight(product);
      if(!product.ovokoNativeSource){
        const images=await hooks.upload(product),conditionValues=product.parameterValues?.["11323"];
        const values=Array.isArray(conditionValues)?conditionValues:[conditionValues];
        const condition=values.includes("11323_1")?"new":values.some(value=>value&&value!=="11323_2")?"":"used";
        product.ovokoNativeSource={title:product.title,notes:notes(product.description),images,stock:product.stock,condition,number:product.enteredPartNumber||"",price:product.ovokoListing.price,currency:"PLN",stockUnit:product.stockUnit||"UNIT"};
      }
      const data=product.ovokoListing,base={productId:product.id,source:product.ovokoNativeSource,vehicleId:data.vehicleId||"",categoryId:data.categoryId||"",...(Object.values(data.wheel||{}).some(Boolean)?{wheel:data.wheel}:{})};
      let result;
      do{result=await request("/api/ovoko/workspace-native",{...base,operation:"prepare"});if(result.webPending){product.ovokoStatus="Dopasowuje auto...";render();await sleep((result.retryAfter||5)*1000);}}while(result.webPending);
      if(!result.alreadyCreated){
        const ticket=result.ticket;
        do{
          product.ovokoNativeStarted=true;product.ovokoStatus="Wystawiam w Ovoko...";render();
          await sleep(Math.max(0,nextItem-Date.now()));nextItem=Date.now()+6250;
          result=await request("/api/ovoko/workspace-native",{...base,operation:"item",ticket});
        }while(result.moreUnits);
      }
      product.ovokoResult={done:true,native:true,partId:result.partId,partIds:result.partIds||[result.partId]};
      product.ovokoStatus=`Ovoko: wystawiono / ID ${result.partId}`;
    }catch(error){if(error.code==="native_not_sent"&&!wasStarted)delete product.ovokoNativeStarted;product.ovokoError=error.message;product.ovokoStatus="Ovoko: wymaga sprawdzenia";}
    render();document.dispatchEvent(new Event("wystawiacz-session-change"));
  }
  function notes(description){
    const template=document.createElement("template");
    template.innerHTML=(description?.sections||[]).flatMap(section=>section.items||[]).filter(item=>item.type==="TEXT").map(item=>item.content||"").join("\n");
    template.content.querySelectorAll("script,style,iframe,object,embed,svg,math").forEach(node=>node.remove());
    template.content.querySelectorAll("br").forEach(node=>node.replaceWith(document.createTextNode("\n")));
    template.content.querySelectorAll("p,li,h1,h2,h3,h4,div").forEach(node=>node.appendChild(document.createTextNode("\n")));
    return (template.content.textContent||"").trim().slice(0,40000);
  }
  async function editPublished(product,render){
    if(!available)return;
    const dialog=document.createElement("dialog");dialog.className="workspace-ovoko-panel";
    const data=product.ovokoListing;
    dialog.innerHTML=`<h3>Popraw tylko Ovoko</h3><p>Oferta Allegro pozostaje bez zmian. Poprawienie danych nie usuwa rejestru poprzedniej wysylki.</p><label>Cena Ovoko<input data-price type="number" min="0.01" step="0.01"></label><label>Samochod<select data-car></select></label><label>Kategoria Ovoko<select data-category><option value="">Automatycznie</option></select></label><p data-status role="status">Wczytuje dane...</p><button type="button" data-save disabled>Zapisz ustawienia Ovoko</button> <button type="button" data-close>Zamknij</button>`;
    const price=dialog.querySelector("[data-price]"),car=dialog.querySelector("[data-car]"),category=dialog.querySelector("[data-category]"),status=dialog.querySelector("[data-status]"),save=dialog.querySelector("[data-save]");
    price.value=data.price;
    dialog.querySelectorAll("button").forEach(button=>button.classList.add("secondary-button"));
    dialog.querySelector("[data-close]").onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();document.body.append(dialog);dialog.showModal();
    try{
      const result=await request("/api/workspace/vehicles",null,"GET");
      const vehicles=result.vehicles.filter(row=>row.payload.ovoko);
      if(data.vehicleId&&!vehicles.some(row=>row.id===data.vehicleId)){const old=await request(`/api/workspace/vehicles?id=${encodeURIComponent(data.vehicleId)}`,null,"GET");vehicles.push(old.vehicle);}
      options(car,vehicles.map(row=>({id:row.id,name:row.payload.short})),"Wybierz samochod",data.vehicleId);
      try{options(category,(await read("categories")).filter(row=>row.level==="3"),"Automatycznie",data.categoryId);}catch(error){status.textContent=error.message;}
      if(data.categoryId&&!Array.from(category.options).some(row=>row.value===data.categoryId))category.add(new Option(`Kategoria ${data.categoryId}`,data.categoryId));
      category.value=data.categoryId||"";save.disabled=false;status.textContent="Po zapisaniu kliknij Ponow tylko Ovoko przy tej czesci.";
      save.onclick=()=>{
        if(!/^\d{1,7}(\.\d{1,2})?$/.test(price.value)||Number(price.value)<=0){status.textContent="Podaj dodatnia cene.";return;}
        product.ovokoListing={...data,vehicleId:car.value,vehicleName:car.options[car.selectedIndex].textContent,price:price.value,priceSource:'manual',categoryId:category.value,categoryName:category.value?category.selectedOptions[0]?.textContent||'':'',categorySource:category.value?'manual':'auto',categoryTitle:''};
        if(!product.ovokoNativeStarted)delete product.ovokoNativeSource;
        product.ovokoError="";render();document.dispatchEvent(new Event("wystawiacz-session-change"));dialog.close();
      };
    }catch(error){status.textContent=error.message;}
  }
  function refreshWheels(){if($("listingWheelFields"))$("listingWheelFields").hidden=!/opon|felg|\btire|\btyre|\brim/i.test($("titleInput").value+" "+$("listingOvokoCategory").selectedOptions[0]?.textContent);}
  function openEditor(product){if(available&&product)window.OvokoEditor.open({partIds:product.ovokoResult?.partIds||[product.ovokoResult?.partId],request,notify:hooks.toast});}
  return {mount,capture,restore,refreshVehicle,editorReset,editorRestore,saveVehicle,preflight,publish,publishNative,notes,editPublished,scheduleCategory,suggestCategory,openEditor,connected:()=>available,syncPrice};
})();

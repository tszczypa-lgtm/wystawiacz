(function(){
  let hooks,timer,running=false;
  const reads=new Map();
  const escape=value=>String(value??"").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
  const known=value=>["ACTIVE","ACTIVATING","INACTIVE","ENDED"].includes(value)?value:"UNKNOWN";
  function allegro(product){return known(product.allegroPublicationStatus||(product.ovokoPendingActivation?"ACTIVATING":product.allegroResponse?.publication?.status||product.allegroResponse?.offer?.publication?.status||"UNKNOWN"));}
  function waiting(product){return product.ovokoPendingActivation===true&&(!product.ovokoErrorCode||product.ovokoErrorCode==="allegro_activation_pending");}
  function rows(product){
    const state=allegro(product),busy=hooks?.busy(product);
    const validationDetail=["ACTIVATING","INACTIVE"].includes(state)?product.allegroActivationErrors?.join("; "):"";
    const labels={ACTIVE:["Aktywna","ok"],ACTIVATING:["Uruchamianie","wait"],INACTIVE:[product.allegroActivationErrors?.length?"Blad aktywacji":"Nieaktywna","wait"],ENDED:["Zakonczona","muted"],UNKNOWN:["Utworzona","muted"]};
    const a=product.allegroOfferId?(product.allegroStatusReadError?["Brak odczytu","wait"]:validationDetail?["Blad aktywacji","error"]:labels[state]):busy&&product.ovokoListing?.target!=="ovoko"?["Wysylanie","wait"]:product.publishError?["Blad","error"]:["Niewystawiona","muted"];
    const o=product.ovokoResult?.done?["Wystawiona","ok"]:waiting(product)&&state!=="ACTIVE"?["Czeka na Allegro","wait"]:product.ovokoError?["Do sprawdzenia","error"]:busy&&product.ovokoListing?.enabled?[product.ovokoStatus?"W trakcie":"Oczekuje","wait"]:product.ovokoStatus==="Ovoko: gotowe do wyslania"?["Do wyslania","wait"]:["Niewystawiona","muted"];
    return [{portal:"Allegro",label:a[0],tone:a[1],detail:product.allegroStatusReadError||validationDetail||(product.allegroOfferId?`Oferta ID ${product.allegroOfferId}. ${state==="UNKNOWN"?"Utworzenie potwierdzone; aktywnosc jeszcze niesprawdzona.":"Stan potwierdzony przez Allegro."}`:product.publishError||"Nie wyslano do Allegro.")},{portal:"Ovoko",label:o[0],tone:o[1],detail:waiting(product)?"Allegro ma juz ID. Nie tworzymy go ponownie. Ovoko mozna wyslac po aktywacji Allegro.":product.ovokoError||product.ovokoStatus||"Nie wyslano do Ovoko."}];
  }
  function refreshButton(product){return product.allegroOfferId?`<button type="button" class="listing-status-refresh" data-check-listing-status="${escape(product.id)}" aria-label="Sprawdz status Allegro" title="Odczytaj status Allegro. Nie wystawia ponownie." ${running||hooks?.busy(product)?"disabled":""}>&#8635;</button>`:"";}
  function inline(product,portal){const row=rows(product).find(row=>row.portal===portal),label=row.label==="Czeka na Allegro"?"Czeka na Alle":row.label;return `<span class="portal-status listing-inline-status status-${row.tone}" data-portal="${row.portal}" title="${escape(`${row.portal}: ${row.label}. ${row.detail}`)}">${escape(label)}</span>`;}
  function html(product){return `<div class="listing-channel-status">${rows(product).map(row=>`<span class="portal-status status-${row.tone}" title="${escape(row.detail)}">${row.portal}: ${escape(row.label)}</span>`).join("")}${refreshButton(product)}</div>`;}
  function entry(product){const key=String(product.allegroOfferId);if(!reads.has(key))reads.set(key,{attempts:0,at:0});return reads.get(key);}
  function needs(product){return product.allegroOfferId&&(waiting(product)&&!product.ovokoResult?.done||["UNKNOWN","ACTIVATING","INACTIVE"].includes(allegro(product)))&&!product.allegroActivationErrors?.length;}
  async function check(product,manual=false){
    if(running||!product.allegroOfferId||hooks.busy(product))return;
    const record=entry(product);if(!manual&&record.attempts>=6)return;
    const offerId=String(product.allegroOfferId);record.attempts++;record.at=Date.now();running=true;hooks.render();
    try{
      const result=await hooks.request(`/api/publication-status/${offerId}`,{signal:AbortSignal.timeout(25000)});
      if(!hooks.products().includes(product)||String(product.allegroOfferId)!==offerId)return;
      if(result.id!==offerId||known(result.status)!==result.status&&result.status!=="UNKNOWN")throw Error("Nie potwierdzono statusu tej oferty.");
      const wasWaiting=waiting(product);
      product.allegroPublicationStatus=known(result.status);product.allegroActivationErrors=Array.isArray(result.errors)?result.errors.filter(value=>typeof value==="string").slice(0,5):[];
      product.allegroStatusCheckedAt=Date.now();delete product.allegroStatusReadError;
      if(result.status==="ACTIVE"){
        product.publishStatus="WYSTAWIONO";product.ovokoPendingActivation=false;
        if(wasWaiting){product.ovokoError="";product.ovokoErrorCode="";if(!product.ovokoResult?.done)product.ovokoStatus="Ovoko: gotowe do wyslania";}
      }
      document.dispatchEvent(new Event("wystawiacz-session-change"));
    }catch(error){if(hooks.products().includes(product)){product.allegroStatusReadError=`Nie odswiezono statusu: ${error.message}`;if(manual)hooks.notify(product.allegroStatusReadError);}}
    finally{running=false;hooks.render();}
  }
  function schedule(){
    if(timer||!hooks)return;
    timer=setTimeout(async()=>{
      timer=null;
      if(!running&&hooks.connected()&&!document.hidden){
        const next=hooks.products().filter(product=>needs(product)&&!hooks.busy(product)&&entry(product).attempts<6).sort((a,b)=>entry(a).at-entry(b).at)[0];
        if(next)await check(next);
      }
      if(hooks.products().some(product=>needs(product)&&entry(product).attempts<6))schedule();
    },10000);
  }
  window.ListingStatus={html,inline,refreshButton,rows,waiting,check,
    mount(options){hooks=options;document.getElementById("productList").addEventListener("click",event=>{const control=event.target.closest("[data-check-listing-status]");if(!control)return;event.stopPropagation();const product=hooks.products().find(row=>row.id===control.dataset.checkListingStatus);if(product)void check(product,true);},true);schedule();},
    refresh:schedule
  };
})();

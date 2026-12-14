(function () {
  "use strict";
  const options = {VAT:"Faktura VAT",VAT_MARGIN:"VAT marza",WITHOUT_VAT:"Faktura bez VAT",NO_INVOICE:"Brak faktury"};
  function value(invoice) {
    if (invoice == null) return "VAT";
    if (!Object.hasOwn(options, invoice)) throw Error("Wybierz prawidlowa opcje faktury Allegro.");
    return invoice;
  }
  const copy = tax => tax == null ? null : JSON.parse(JSON.stringify(tax));
  const standardTax = rate => ({subject:"GOODS",rates:[{rate,countryCode:"PL"}]});
  function taxPayload(product) {
    if(product.taxSettings==null)return {};
    const tax=product.taxSettings;
    if(typeof tax!=="object"||Array.isArray(tax)||!Array.isArray(tax.rates))throw Error("Sprawdz ustawienia stawki VAT Allegro.");
    return {taxSettings:copy(tax)};
  }
  window.InvoiceOptions = {value, taxPayload, mount(anchor) {
    let storedTax=standardTax("23.00");
    let preferenceKey=null,picked=false,restored=false;
    let preferred={invoice:"VAT",taxSettings:standardTax("23.00")};
    const rates=["23.00","8.00","5.00","0.00"];
    const group=document.createElement("div");group.id="invoiceOptionsGroup";
    Object.assign(group.style,{display:"flex",flexWrap:"nowrap",gap:"8px",alignItems:"end",gridColumn:"1 / -1",minWidth:"0"});
    anchor.closest("label").after(group);
    const label=document.createElement("label"),caption=document.createElement("span"),select=document.createElement("select");
    label.className="field";
    Object.assign(label.style,{flex:"0 1 152px",minWidth:"0",gap:"3px",fontSize:"12px"});
    caption.textContent="Faktura";select.id="invoiceTypeInput";
    select.setAttribute("aria-label","Faktura Allegro");
    select.title="Typ konta firmowego ustawiasz w Allegro. Tutaj wybierasz rodzaj faktury dla tej aukcji.";
    for(const [id,text] of Object.entries(options)){const option=document.createElement("option");option.value=id;option.textContent=text;select.append(option);}
    label.append(caption,select);group.append(label);
    const taxLabel=document.createElement("label"),taxCaption=document.createElement("span"),rate=document.createElement("select");
    taxLabel.className="field";
    Object.assign(taxLabel.style,{flex:"0 1 108px",minWidth:"0",gap:"3px",fontSize:"12px"});
    taxCaption.textContent="VAT PL";rate.id="invoiceVatRateInput";rate.setAttribute("aria-label","Stawka VAT Polska");
    for(const [id,text] of [["23.00","23%"],["8.00","8%"],["5.00","5%"],["0.00","0%"],["","Nie ustawiono"],["custom","Zapisane ustawienia"]]){const option=document.createElement("option");option.value=id;option.textContent=text;rate.append(option);}
    taxLabel.append(taxCaption,rate);group.append(taxLabel);
    for(const input of [select,rate])Object.assign(input.style,{width:"100%",minWidth:"0",height:"30px",minHeight:"0",fontSize:"12px",padding:"4px 7px",borderRadius:"6px"});
    const sync=()=>{rate.disabled=select.value!=="VAT";};
    function writePreference(){try{if(preferenceKey)localStorage.setItem(preferenceKey,JSON.stringify(preferred));}catch{}}
    function remember(){
      if(select.value==='VAT'&&rate.value==='custom')return;
      preferred={invoice:value(select.value),taxSettings:select.value==='VAT'&&rates.includes(rate.value)?standardTax(rate.value):null};
      picked=true;writePreference();
    }
    function apply(invoice,tax){
      select.value=value(invoice);storedTax=copy(tax);
      const pl=storedTax?.rates?.find(row=>row.countryCode==='PL');
      rate.value=storedTax?(storedTax.subject==='GOODS'&&!storedTax.exemption&&rates.includes(pl?.rate)?pl.rate:'custom'):'';
      sync();
    }
    function loadPreference(owner){
      if(!/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(owner||''))return;
      preferenceKey=`wystawiacz-invoice-preference-v1:${owner}`;
      if(picked){writePreference();return;}
      try{
        const raw=localStorage.getItem(preferenceKey),saved=raw&&raw.length<2000?JSON.parse(raw):null;
        if(saved&&Object.hasOwn(options,saved.invoice)&&(saved.taxSettings===null||saved.taxSettings?.subject==='GOODS'&&saved.taxSettings.rates?.length===1&&saved.taxSettings.rates[0].countryCode==='PL'&&rates.includes(saved.taxSettings.rates[0].rate))){
          preferred={invoice:saved.invoice,taxSettings:copy(saved.taxSettings)};
        }
      }catch{}
      if(!restored)apply(preferred.invoice,preferred.taxSettings);
    }
    select.addEventListener("change",()=>{if(select.value!=="VAT"){storedTax=null;rate.value='';}else if(!storedTax){storedTax=standardTax("23.00");rate.value="23.00";}sync();remember();});
    rate.addEventListener("change",()=>{
      if(rate.value==='custom')return;
      if(!rate.value){storedTax=null;remember();return;}
      const foreign=(storedTax?.rates||[]).filter(row=>row.countryCode!=="PL");
      storedTax={subject:"GOODS",rates:[...foreign,{rate:rate.value,countryCode:"PL"}]};
      remember();
    });
    sync();
    const ready=window.BetaOwner?(loadPreference(window.BetaOwner),Promise.resolve()):Promise.resolve().then(()=>window.getWystawiaczToken?.()).then(token=>{
      if(!token)return;
      try{loadPreference(JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).sub);}catch{}
    }).catch(()=>{});
    return {ready,get:()=>value(select.value),getTaxSettings:()=>copy(storedTax),restore:(invoice,tax)=>{restored=true;apply(invoice,tax);},reset:()=>{restored=false;apply(preferred.invoice,preferred.taxSettings);}};
  }};
})();

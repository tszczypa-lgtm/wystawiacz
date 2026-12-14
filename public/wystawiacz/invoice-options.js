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
    const label=document.createElement("label"),caption=document.createElement("span"),select=document.createElement("select");
    label.className="field";label.style.maxWidth="220px";label.style.fontSize=".85em";
    caption.textContent="Faktura Allegro";select.id="invoiceTypeInput";
    select.setAttribute("aria-label","Faktura Allegro");
    select.title="Typ konta firmowego ustawiasz w Allegro. Tutaj wybierasz rodzaj faktury dla tej aukcji.";
    for(const [id,text] of Object.entries(options)){const option=document.createElement("option");option.value=id;option.textContent=text;select.append(option);}
    label.append(caption,select);anchor.closest("label").after(label);
    const taxLabel=document.createElement("label"),taxCaption=document.createElement("span"),rate=document.createElement("select");
    taxLabel.className="field";taxLabel.style.maxWidth="160px";taxLabel.style.fontSize=".85em";
    taxCaption.textContent="VAT PL";rate.id="invoiceVatRateInput";rate.setAttribute("aria-label","Stawka VAT Polska");
    for(const [id,text] of [["23.00","23%"],["8.00","8%"],["5.00","5%"],["0.00","0%"],["","Nie ustawiono"],["custom","Zapisane ustawienia"]]){const option=document.createElement("option");option.value=id;option.textContent=text;rate.append(option);}
    taxLabel.append(taxCaption,rate);label.after(taxLabel);
    const sync=()=>{rate.disabled=select.value!=="VAT";};
    select.addEventListener("change",()=>{if(select.value!=="VAT"){storedTax=null;rate.value='';}else if(!storedTax){storedTax=standardTax("23.00");rate.value="23.00";}sync();});
    rate.addEventListener("change",()=>{
      if(rate.value==='custom')return;
      if(!rate.value){storedTax=null;return;}
      const foreign=(storedTax?.rates||[]).filter(row=>row.countryCode!=="PL");
      storedTax={subject:"GOODS",rates:[...foreign,{rate:rate.value,countryCode:"PL"}]};
    });
    sync();
    return {get:()=>value(select.value),getTaxSettings:()=>copy(storedTax),restore:(invoice,tax)=>{
      select.value=value(invoice);storedTax=copy(tax);
      const pl=storedTax?.rates?.find(row=>row.countryCode==='PL');
      rate.value=storedTax?(storedTax.subject==='GOODS'&&!storedTax.exemption&&["23.00","8.00","5.00","0.00"].includes(pl?.rate)?pl.rate:'custom'):'';
      sync();
    }};
  }};
})();

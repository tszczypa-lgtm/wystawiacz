(function () {
  "use strict";
  const options = {VAT:"Faktura VAT",VAT_MARGIN:"VAT marza",WITHOUT_VAT:"Faktura bez VAT",NO_INVOICE:"Brak faktury"};
  function value(invoice) {
    if (invoice == null) return "VAT";
    if (!Object.hasOwn(options, invoice)) throw Error("Wybierz prawidlowa opcje faktury Allegro.");
    return invoice;
  }
  window.InvoiceOptions = {value, mount(anchor) {
    const label=document.createElement("label"),caption=document.createElement("span"),select=document.createElement("select");
    label.className="field";label.style.maxWidth="220px";label.style.fontSize=".85em";
    caption.textContent="Faktura Allegro";select.id="invoiceTypeInput";
    select.setAttribute("aria-label","Faktura Allegro");
    select.title="Typ konta firmowego ustawiasz w Allegro. Tutaj wybierasz rodzaj faktury dla tej aukcji.";
    for(const [id,text] of Object.entries(options)){const option=document.createElement("option");option.value=id;option.textContent=text;select.append(option);}
    label.append(caption,select);anchor.closest("label").after(label);
    return {get:()=>value(select.value),restore:invoice=>{select.value=value(invoice);}};
  }};
})();

(function(){
  const price=input=>input?.matches?.('input[type="number"]')&&(input.hasAttribute('data-price')||input.hasAttribute('data-price-control')||/price|cena/i.test([input.id,input.className,input.getAttribute('aria-label')||'',input.name].join(' ')));
  const style=document.createElement('style');
  style.textContent='input[data-price-control]{appearance:textfield;-moz-appearance:textfield}input[data-price-control]::-webkit-inner-spin-button,input[data-price-control]::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}';
  document.head.append(style);
  function mark(root=document){for(const input of root.querySelectorAll('input[type="number"]'))if(price(input))input.dataset.priceControl='true';}
  mark();
  new MutationObserver(records=>{for(const record of records)for(const node of record.addedNodes)if(node.nodeType===1){if(price(node))node.dataset.priceControl='true';mark(node);}}).observe(document.body,{childList:true,subtree:true});
  document.addEventListener('wheel',()=>{if(price(document.activeElement))document.activeElement.blur();},{capture:true,passive:true});
})();

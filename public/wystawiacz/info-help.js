window.InfoHelp={scan(root=document){
 for(const node of root.querySelectorAll('[data-help]')){
  const text=node.textContent.trim(),wrap=document.createElement('span'),button=document.createElement('button'),tip=document.createElement('span');
  wrap.className='info-help';button.type='button';button.textContent='i';button.setAttribute('aria-label','Informacja');
  tip.id='help-'+crypto.randomUUID();tip.role='tooltip';tip.textContent=text;tip.hidden=true;
  button.setAttribute('aria-describedby',tip.id);
  const show=()=>{const rect=button.getBoundingClientRect();tip.style.left=Math.max(8,Math.min(innerWidth-296,rect.left))+'px';tip.style.top=Math.max(8,Math.min(innerHeight-190,rect.bottom+6))+'px';tip.hidden=false;};
  const hide=()=>{tip.hidden=true;};
  wrap.onmouseenter=show;wrap.onmouseleave=hide;button.onfocus=show;button.onblur=hide;
  button.onclick=event=>{event.preventDefault();event.stopPropagation();show();};button.onkeydown=event=>{if(event.key==='Escape')hide();};
  wrap.append(button,tip);node.replaceWith(wrap);
 }
}};
window.InfoHelp.scan();

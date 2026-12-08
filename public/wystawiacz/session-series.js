(function(){
  const limit=100;
  function name(id,now=new Date()){return `Sesja ${now.toLocaleString('pl-PL',{hour12:false})} ${id.slice(0,8)}`;}
  function nextName(value){const match=/^(.*?) - czesc (\d+)$/.exec(value.trim()),base=match?match[1]:value.trim(),suffix=` - czesc ${match?Number(match[2])+1:2}`;return base.slice(0,120-suffix.length)+suffix;}
  window.SessionSeries={limit,name,nextName};
})();

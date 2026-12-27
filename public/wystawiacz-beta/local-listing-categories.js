(() => {
  'use strict';
  const fold=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ł/g,'l').toLowerCase();
  const cache=new Map();
  function queries(proposal){
    const name=String(proposal.partName||'').trim();
    if(!name||/^(?:czesc|element|produkt|zszywacz)\b/.test(fold(name)))return [];
    const title=String(proposal.title||'').replace(String(proposal.partNumber||''),'').trim();
    const synonyms=[[/sterownik drzwi/i,'Moduł sterowania drzwiami'],[/sterownik parkowania/i,'Moduł PDC parkowania'],[/silnik podnośnika szyby/i,'Silniczek szyby samochodowej'],[/gniazdo USB/i,'Port USB samochodowy'],[/sterownik poduszek/i,'Sterownik airbag'],[/systemu bezkluczykowego/i,'Moduł keyless samochodowy']];
    const family=synonyms.find(([pattern])=>pattern.test(name))?.[1];
    return [...new Set([name,family,title].filter(Boolean).map(value=>value.slice(0,100)))].slice(0,3);
  }
  const allowedPath=rows=>Array.isArray(rows)&&rows.some(row=>/czesci samochodowe|car audio/.test(fold(row.name)));
  function compatibleOvoko(partName,categoryName){
    const part=fold(partName),category=fold(categoryName);
    if(!part.trim())return false;
    const systems=[/turbin|turbo/,/zaplon/,/silnik/,/skrzyn/,/podusz|airbag|srs/,/drzwi/,/szyb/,/usb/,/aux/,/kamer/,/parkow|pdc|parktronic/,/klimatyz/,/bezklucz|keyless/,/paliw/,/nawig|multimed/,/radar|martwego pola/,/radio|audio/,/fotel/];
    const specified=systems.filter(pattern=>pattern.test(category));
    if(specified.length)return specified.some(pattern=>pattern.test(part))&&!specified.some(pattern=>!pattern.test(part));
    const meaningful=category.replace(/modul|sterownik|jednostka|panel|czujnik|element|zestaw/g,'').replace(/[^a-z]/g,'');
    return !meaningful;
  }
  async function find(proposal,request,signal){
    const attempted=[];
    for(const query of queries(proposal)){
      signal?.throwIfAborted();attempted.push(query);
      const key=fold(query),cached=cache.get(key);
      if(cached)return {categories:cached,queries:attempted};
      const data=await request('/api/matching-categories?name='+encodeURIComponent(query),{signal});
      const candidates=(data.matchingCategories||[]).filter(row=>/^\d+$/.test(row.id)&&typeof row.name==='string');
      const categories=[];
      for(const row of candidates.slice(0,3)){
        const path=Array.isArray(row.path)&&row.path.at(-1)?.id===row.id?row.path:
          (await request('/api/category-path?id='+encodeURIComponent(row.id),{signal})).categories;
        if(allowedPath(path)&&path.at(-1)?.id===row.id)categories.push({id:row.id,name:row.name});
      }
      if(categories.length){if(cache.size>=100)cache.delete(cache.keys().next().value);cache.set(key,categories);return {categories,queries:attempted};}
    }
    return {categories:[],queries:attempted};
  }
  globalThis.LocalListingCategories={find,queries,compatibleOvoko};
})();

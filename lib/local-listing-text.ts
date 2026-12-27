import {sourcePartName,unrelatedListingSource} from './local-catalog';

const fold=(text:string)=>text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ł/g,'l').toLowerCase();
const words=(text:string):string[]=>fold(text).match(/[a-z]{3,}/g)||[];

export function listingPartName(name:string,sourceTitles:string[],literalText:string){
 const trusted=sourceTitles.map(title=>sourcePartName({title})).filter((value):value is string=>Boolean(value));
 const unique=[...new Set(trusted)];
 if(unique.length===1){
  const maker=['Magneti Marelli','Bosch','Continental','Siemens','Denso','Delphi','Valeo'].find(value=>fold(name).includes(fold(value))&&sourceTitles.some(title=>fold(title).includes(fold(value))));
  return [unique[0],maker].filter(Boolean).join(' ');
 }
 const normalized=fold(name);
 if(unrelatedListingSource(name)||/^(?:czesc|element|produkt|modul elektroniczny|opcja|application)\b|sterownik sterownika|obreczenie|\b(?:bo[cč]ni|blinkr|centralita|parkeerhulp|pantalla|glow plug|unit.aux|control unit)\b/.test(normalized))return null;
 const nameWords=words(name.replace(/\S*\d\S*/g,' '));
 if(!nameWords.some(word=>word.length>=4||['bsi','bsm','bcm','abs','ecu','srs','usb','aux'].includes(word)))return null;
 const tokens=words(name).filter(word=>!['modul','sterownik','sterujacy','czujnik','przelacznik','panel'].includes(word));
 if(!tokens.length||!tokens.some(token=>words(literalText+' '+sourceTitles.join(' ')).includes(token)))return null;
 return name.replace(/\bmodul\b/gi,'Moduł').replace(/\bsterujacy\b/gi,'sterujący')
  .replace(/sterownik sterowania drzwi[aą]/gi,'Sterownik drzwi')
  .replace(/(?:moduł|sterownik) sterując[ya] drzwiami/gi,'Sterownik drzwi')
  .replace(/prawym boku/gi,'prawych').replace(/prawym przednim/gi,'przednich prawych')
  .replace(/prawym tylnym/gi,'tylnych prawych').replace(/drzwią tylną prawą/gi,'drzwi tylnych prawych')
  .replace(/kamera przedniego szyby/gi,'Kamera przedniej szyby')
  .replace(/sterownik powietrza airbagu/gi,'Sterownik poduszek powietrznych').trim();
}

export function listingReference(number:string){
 const value=number.toUpperCase().replace(/\s/g,'');
 if(value.length<6||value.length>32||!/[0-9]/.test(value)||/\b(?:MADE|GERMANY|VOLT|CANADA|HW|SW|PBT|EURO)\b/i.test(number))return false;
 if(/^(?:\d{1,2}[./-]){2}\d{2,4}$|^\d{4}[./-]\d{1,2}[./-]\d{1,2}$|^(?:19|20)\d{6}$|^(?:E\d+)?(?:10|67|110)R[.-]?\d|\d(?:VOLTS?|V|KHZ|MHZ|HZ)(?:$|[ =])/i.test(value))return false;
 return /^[A-Z0-9]+(?:[.-][A-Z0-9]+)*$/.test(value);
}

export function listingDescription(name:string,application:string,number:string,condition:string,additional:string[],boldHeading=false){
 const heading=[name,number].filter(Boolean).join(' ');
 return [boldHeading?'**'+heading+'**':heading,application,condition,
  additional.length?'Dodatkowe oznaczenia: '+additional.join(', '):''].filter(Boolean).join('\n\n');
}

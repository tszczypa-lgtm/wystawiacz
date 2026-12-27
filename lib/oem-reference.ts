export type ReferenceHint={role:'candidate'|'supplier'|'engineering'|'non_part'|'unknown';families:string[];format:string;contextMatch:boolean;note:string};
type Profile={id:string;makes:string[];pattern:RegExp;format:string;strength:number;role?:'engineering';raw?:boolean};
const compact=(value:string)=>value.toUpperCase().replace(/[ .\/-]/g,'');
const fold=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/ł/g,'l').replace(/[^a-z0-9]/g,'');
// Non-exclusive research hints, not a catalog or a complete list of valid OEMs.
const profiles:Profile[]=[
 {id:'mercedes-a',makes:['Mercedes','Mercedes-Benz','Smart'],pattern:/^A\d{10}$/,format:'A + 10 cyfr',strength:4},
 {id:'vag',makes:['VW','Volkswagen','Audi','Seat','Cupra','Skoda','Bentley','Lamborghini'],pattern:/^(?=[A-Z0-9]{0,2}[A-Z])[A-Z0-9]{3}\d{6}[A-Z]{0,3}$/,format:'3 znaki + 6 cyfr + pelny sufiks literowy',strength:4},
 {id:'porsche',makes:['Porsche'],pattern:/^\d{9}[A-Z]{1,2}$/,format:'9 cyfr + sufiks literowy',strength:4},
 {id:'psa',makes:['Peugeot','Citroen','DS','Opel','Vauxhall'],pattern:/^(?:(?:96|98)\d{8}|98\d{6}[A-Z]{2})$/,format:'10 cyfr, czesto 96/98; albo 8 cyfr + 2 litery',strength:4},
 {id:'renault',makes:['Renault','Dacia','Nissan'],pattern:/^(?:\d{9}R|(?:77|82)\d{8})$/,format:'9 cyfr + R; lub 10 cyfr zaczynajacych sie m.in. 77/82',strength:4},
 {id:'fiat',makes:['Fiat','Alfa Romeo','Lancia','Jeep','Abarth','Iveco'],pattern:/^(?:46|51|52|55|13)\d{6}$/,format:'czesto 8 cyfr; prefiks nie przesadza o marce',strength:4},
 {id:'ford-jlr-engineering',makes:['Ford','Jaguar','Land Rover','Range Rover'],pattern:/^[A-Z0-9]{4}\d{2}[A-Z]\d{3}[A-Z]{1,4}$/,format:'prefiks 4 znaki + baza np. 12A650/14D618 + sufiks',strength:4,role:'engineering'},
 {id:'jlr-service',makes:['Jaguar','Land Rover','Range Rover'],pattern:/^(?:LR\d{6}|[CT]\d[A-Z]\d{5})$/,format:'m.in. LR + 6 cyfr; C/T + cyfra + litera + 5 cyfr',strength:4},
 {id:'asian-5-5',makes:['Toyota','Lexus','Nissan','Infiniti','Hyundai','Kia','Subaru','Suzuki','Mitsubishi'],pattern:/^\d{4}[A-Z0-9][A-Z0-9]{5}$/,format:'czesto 5 + 5 znakow; uklady wielu marek nakladaja sie',strength:0},
 {id:'subaru',makes:['Subaru'],pattern:/^\d{5}[A-Z]{2}\d{3}$/,format:'m.in. 5 cyfr + 2 litery + 3 cyfry',strength:4},
 {id:'honda',makes:['Honda','Acura'],pattern:/^\d{5}[A-Z0-9]{6}$/,format:'czesto 5-3-3; wszystkie grupy musza pochodzic z odczytu',strength:0},
 {id:'mazda',makes:['Mazda'],pattern:/^(?=[A-Z0-9]{0,3}[A-Z])[A-Z0-9]{4}\d{2}[A-Z0-9]{3}[A-Z]?$/,format:'m.in. 4-2-3, czasem z dodatkowym sufiksem',strength:2},
 {id:'bmw-mini',makes:['BMW','Mini'],pattern:/^\d{4}[A-Z0-9]{7}$/,format:'11 znakow: starsze numery cyfrowe, nowsze tez z literami',strength:0},
 {id:'bmw-mini-short',makes:['BMW','Mini'],pattern:/^(?=.*\d)[A-Z0-9]{7}$/,format:'Mozliwy skrot BMW/Mini: ostatnie 7 z 11 znakow. Pierwszych 4 nie zgaduj; potwierdz w katalogu. Sam uklad nie dowodzi marki.',strength:0},
 {id:'bmw-mini-index',makes:['BMW','Mini'],pattern:/^(?:(?:\d[ .]*){4})?(?:[A-Z0-9][ .]*){7}-\s*\d{2}$/,raw:true,format:'Mozliwy BMW/Mini: 7 lub 11 znakow + -NN (indeks rewizji, nie bazowy numer katalogowy). Zachowaj indeks; ustal role w kontekscie BMW, nie obcinaj koncowek innych marek.',strength:0},
 {id:'numeric-8',makes:['Volvo','Opel','Vauxhall','Chevrolet','GM','Saab'],pattern:/^\d{8}$/,format:'8 cyfr; format bardzo niejednoznaczny',strength:0},
 {id:'man',makes:['MAN'],pattern:/^\d{11}$/,format:'m.in. 11 cyfr; nie odroznia samodzielnie od BMW/serialu',strength:0},
];
export function referenceHint(number:string,makes:string[]=[],lines:string[]=[]):ReferenceHint{
 const value=compact(number),empty={families:[],format:'',contextMatch:false};
 if(!/^[A-Z0-9 .\/-]+$/i.test(number)||!/[0-9]/.test(number)||/^(?:dane|data|placeholder|example)_/i.test(number))return {...empty,role:'non_part',note:'Nieprawidlowy lub zastepczy odczyt.'};
 if(/^(?:PBT|PA6|PA66|PP|ABS)[ +_-]*(?:GF|TD)\d{1,2}$/i.test(number)||/^\d{1,3}\s*V(?:DC|AC)?$/i.test(number))return {...empty,role:'non_part',note:'Material lub napiecie, nie numer czesci.'};
 if(/^(?:\d{1,2}[./-]){2}(?:\d{2}|\d{4})$|^(?:19|20)\d{2}[./-]\d{1,2}[./-]\d{1,2}$/.test(number.trim())||/^(?:HW|SW|SN|S\/N|SERIAL|DIAGNOSTIC|DATE)\b/i.test(number.trim())||/^(?:E\d+\b|\d+\s*R(?:AI)?[- /])/i.test(number.trim())||value.length<6)return {...empty,role:'non_part',note:'Data, wersja, numer seryjny, homologacja lub zbyt krotkie oznaczenie.'};
 if(/^[A-HJ-NPR-Z0-9]{17}$/.test(value)&&/[A-Z]/.test(value))return {...empty,role:'non_part',note:'Oznaczenie o formacie VIN; nie uzywaj jako OEM.'};
 const supplier=/^(?:0(?:261|281|280|265)\d{6}|0261S\d{5})$/.test(value)?'Bosch':/^A2C\d{6,12}$/.test(value)?'Continental/Siemens':/^5WK\d{4,8}[A-Z]?$/.test(value)?'Siemens/VDO':/^\d{6}[- ]\d{4}$/.test(number)&&lines.some(line=>/\bDENSO\b/i.test(line))?'Denso':'';
 if(supplier)return {...empty,role:'supplier',format:supplier,note:'Format oznaczenia dostawcy. Nie zamieniaj automatycznie na OEM auta; zachowaj do wyszukania i opisu.'};
 const matches=profiles.filter(profile=>profile.pattern.test(profile.raw?number.trim().toUpperCase():value));
 const compatible=(profile:Profile)=>profile.makes.some(make=>makes.some(actual=>fold(actual)===fold(make)));
 const format=[...new Set(matches.map(profile=>profile.format))].slice(0,2).join('; ');
 return {role:matches.length?(matches.every(profile=>profile.role==='engineering')?'engineering':'candidate'):'unknown',families:matches.map(profile=>profile.id),format,contextMatch:matches.some(compatible),note:matches.length?'Tylko zgodnosc formatu. Nie potwierdza OEM, marki, nazwy czesci ani zastosowania.':'Nieznany format nadal mozna wyszukiwac. Nie dopisuj prefiksu, sufiksu ani zer.'};
}
export function referencePriority(number:string,makes:string[]=[]){
 const hint=referenceHint(number,makes);
 if(hint.role==='non_part')return -100;
 if(hint.role==='supplier')return -10;
 const ids=new Set(hint.families);
 const strength=Math.max(0,...profiles.filter(profile=>ids.has(profile.id)).map(profile=>profile.strength));
 return strength+(hint.contextMatch?2:0);
}
export const oemReferenceGuide='Wskazowki numerow to nie katalog. Sam format nie dowodzi OEM ani marki. Nieznany format nie oznacza blednego numeru. Nie uzupelniaj prefiksow, sufiksow ani zer. BMW/Mini: na czesci moze byc tylko ostatnie 7 znakow numeru 11-znakowego; nie odrzucaj skrotu i nie zgaduj pierwszych 4. Po myslniku moga byc 2 cyfry indeksu rewizji, odrebnego od bazowego numeru katalogowego. Zachowaj indeks w danych, moze miec znaczenie techniczne. Nie uznawaj dowolnego -NN za indeks BMW i nie obcinaj automatycznie koncowek innych marek. Ford/JLR: numer konstrukcyjny sluzy do wyszukania, nie jest automatycznie numerem serwisowym. Dostawca to nie marka auta. Przy konflikcie potrzebne sa zrodla lub potwierdzenie sprzedawcy.';

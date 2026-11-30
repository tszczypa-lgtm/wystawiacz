type Result={isFinal:boolean;0:{transcript:string}};
export type LocalRecognition={lang:string;continuous:boolean;interimResults:boolean;processLocally:boolean;onresult:((event:{results:ArrayLike<Result>})=>void)|null;onerror:((event:{error:string})=>void)|null;onend:(()=>void)|null;start:()=>void;stop:()=>void;abort:()=>void};
type RecognitionConstructor={new():LocalRecognition;available?:(options:{langs:string[];processLocally:boolean})=>Promise<string>};
export function browserDictation(){
 const host=window as unknown as {SpeechRecognition?:RecognitionConstructor;webkitSpeechRecognition?:RecognitionConstructor};
 const Constructor=host.SpeechRecognition||host.webkitSpeechRecognition;
 if(!Constructor)throw Error("Ta przegladarka nie obsluguje dyktowania. Otworz aplikacje w Chrome na Androidzie lub Safari na iPhonie.");
 const recognition=new Constructor();if("processLocally" in recognition)recognition.processLocally=false;
 recognition.lang="pl-PL";recognition.continuous=true;recognition.interimResults=true;
 return recognition;
}
export async function localDictation(){
 const host=window as unknown as {SpeechRecognition?:RecognitionConstructor;webkitSpeechRecognition?:RecognitionConstructor};
 const Constructor=host.SpeechRecognition||host.webkitSpeechRecognition;
 if(!Constructor)throw Error("Brak lokalnego dyktowania. Wpisz komentarz lub uzyj mikrofonu klawiatury telefonu (jego prywatnosc zalezy od ustawien systemu).");
 const recognition=new Constructor();
 if(!("processLocally" in recognition)||!Constructor.available||await Constructor.available({langs:["pl-PL"],processLocally:true})!=="available")throw Error("Telefon nie udostepnia lokalnego rozpoznawania jezyka polskiego. Wpisz tekst lub uzyj mikrofonu klawiatury telefonu. Nie wlaczono wysylania glosu do chmury.");
 recognition.processLocally=true;recognition.lang="pl-PL";recognition.continuous=true;recognition.interimResults=true;
 return recognition;
}

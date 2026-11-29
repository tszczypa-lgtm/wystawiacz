import type {Metadata} from "next";
import {PhoneInstall} from "./phone-install";
export const metadata:Metadata={title:"Wystawiacz na telefon",manifest:"/mobile.webmanifest",appleWebApp:{capable:true,title:"Wystawiacz",statusBarStyle:"black-translucent"},icons:{apple:"/mobile-icons/180.png"}};
export default function PhonePage(){return <PhoneInstall/>;}

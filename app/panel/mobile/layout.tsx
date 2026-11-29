import type {Metadata,Viewport} from "next";
export const metadata:Metadata={title:"Wystawiacz - telefon",manifest:"/mobile.webmanifest",appleWebApp:{capable:true,title:"Wystawiacz",statusBarStyle:"black-translucent"},icons:{apple:"/mobile-icons/180.png"}};
export const viewport:Viewport={width:"device-width",initialScale:1,viewportFit:"cover",themeColor:"#0d1117"};
export default function MobileLayout({children}:{children:React.ReactNode}){return children;}

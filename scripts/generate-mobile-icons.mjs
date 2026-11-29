import {readFile,mkdir} from 'node:fs/promises';
import {pathToFileURL,fileURLToPath} from 'node:url';
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const svg=await readFile(new URL('../public/favicon.svg',import.meta.url),'utf8'),out=new URL('../public/mobile-icons/',import.meta.url);
await mkdir(out,{recursive:true});const browser=await chromium.launch({headless:true,channel:'chrome'});
try{for(const size of [180,192,512]){const page=await browser.newPage({viewport:{width:size,height:size},deviceScaleFactor:1});await page.setContent(`<body style="margin:0;background:#0d1117;display:grid;place-items:center;height:100vh"><div style="width:68%;height:68%">${svg}</div></body>`);await page.screenshot({path:fileURLToPath(new URL(`${size}.png`,out))});await page.close();}}finally{await browser.close();}

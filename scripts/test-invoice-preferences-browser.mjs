import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {pathToFileURL,fileURLToPath} from 'node:url';
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const source=await readFile(new URL('../public/wystawiacz/invoice-options.js',import.meta.url),'utf8');
const owner='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002';
const browser=await chromium.launch({channel:'chrome',headless:true}),context=await browser.newContext();
const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
await context.route('https://invoice.test/**',route=>route.fulfill({contentType:'text/html',body:`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{font-family:Arial;background:#f7f8fa;margin:16px}.field{display:grid;gap:8px}select{font-size:16px;padding:12px;border:1px solid #ccc;background:white}.price-row{display:grid;grid-template-columns:160px 1fr;gap:12px;background:white;padding:12px;border-radius:12px;max-width:480px}</style><div class="price-row"><label class="field">Profil wysylki<select id="shipping"><option>Ostatni profil</option></select></label></div><script>window.testOwner=new URL(location.href).searchParams.get('owner');window.getWystawiaczToken=async()=>{if(window.tokenGate)await tokenGate;return 'e30.'+btoa(JSON.stringify({sub:testOwner}))+'.fixture';};</script><script>${source}</script><script>window.options=InvoiceOptions.mount(document.querySelector('#shipping'));</script>`}));
async function go(account=owner){await page.goto('https://invoice.test/?owner='+account);await page.evaluate(()=>options.ready);}
try{
 await go();assert.equal(await page.locator('#invoiceVatRateInput').inputValue(),'23.00');
 await page.locator('#invoiceVatRateInput').selectOption('8.00');
 await page.evaluate(()=>options.restore('NO_INVOICE',null));
 await page.evaluate(()=>options.reset());
 assert.equal(await page.locator('#invoiceTypeInput').inputValue(),'VAT');
 assert.equal(await page.locator('#invoiceVatRateInput').inputValue(),'8.00','Opening a saved offer cannot replace the last explicit preference');
 await go();assert.equal(await page.locator('#invoiceVatRateInput').inputValue(),'8.00','Rate persists across reload');
 await page.locator('#invoiceTypeInput').selectOption('VAT_MARGIN');
 await go();assert.equal(await page.locator('#invoiceTypeInput').inputValue(),'VAT_MARGIN');
 assert.equal(await page.locator('#invoiceVatRateInput').isDisabled(),true);
 await go(other);assert.equal(await page.locator('#invoiceTypeInput').inputValue(),'VAT');assert.equal(await page.locator('#invoiceVatRateInput').inputValue(),'23.00','Different accounts have separate defaults');
 await go();assert.equal(await page.locator('#invoiceTypeInput').inputValue(),'VAT_MARGIN');
 await page.locator('#invoiceTypeInput').selectOption('VAT');await page.locator('#invoiceVatRateInput').selectOption('5.00');
 await page.evaluate(()=>options.restore('VAT',{subject:'GOODS',rates:[{rate:'23.00',countryCode:'PL'},{rate:'21.00',countryCode:'CZ'}]}));
 assert.equal(await page.evaluate(()=>options.getTaxSettings().rates.length),2,'Restoring a session keeps all source countries');
 await page.evaluate(()=>options.reset());
 assert.deepEqual(await page.evaluate(()=>options.getTaxSettings()),{subject:'GOODS',rates:[{rate:'5.00',countryCode:'PL'}]},'New offers use the explicit preference, never a foreign rate from an opened session');
 for(const width of [1440,360]){
  await page.setViewportSize({width,height:600});
  const [invoice,rate]=await Promise.all([page.locator('#invoiceTypeInput').boundingBox(),page.locator('#invoiceVatRateInput').boundingBox()]);
  assert.equal(invoice.y,rate.y,'Invoice and rate stay on the same row');
  assert.ok(rate.x>invoice.x&&rate.x+rate.width<=width,'Both fields fit the viewport');
  assert.equal(invoice.height,30);assert.equal(rate.height,30);
 }
 await page.addInitScript(()=>{window.tokenGate=new Promise(resolve=>window.releaseToken=resolve);});
 await page.goto('https://invoice.test/?owner='+owner);
 await page.evaluate(()=>options.restore('VAT',{subject:'GOODS',rates:[{rate:'8.00',countryCode:'PL'}]}));
 await page.evaluate(()=>{releaseToken();return options.ready;});
 assert.equal(await page.locator('#invoiceVatRateInput').inputValue(),'8.00','Late account lookup never replaces restored session data');
 await page.evaluate(()=>options.reset());assert.equal(await page.locator('#invoiceVatRateInput').inputValue(),'5.00');
 await page.reload();await page.locator('#invoiceVatRateInput').selectOption('8.00');
 await page.evaluate(()=>{releaseToken();return options.ready;});
 assert.equal(await page.locator('#invoiceVatRateInput').inputValue(),'8.00','Late preference loading never replaces a newer manual choice');
 await mkdir(new URL('../outputs/invoice-preferences/',import.meta.url),{recursive:true});
 await page.screenshot({path:fileURLToPath(new URL('../outputs/invoice-preferences/compact.png',import.meta.url))});
 assert.deepEqual(errors,[]);
 console.log('PASS compact single-row invoice/VAT at desktop and 360px, account-scoped persistent preferences, reset, immutable restored settings and no foreign default leakage. All data local fixtures.');
}finally{await context.close();await browser.close();}

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || "chrome" });
try {
  const page = await browser.newPage(); const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("https://qr.test/**", route => route.fulfill({ contentType: "text/html", body: '<article class="photos-card"><div class="card-heading">Zdjecia</div><div id="photoGrid"></div></article>' }));
  await page.goto("https://qr.test/");
  for (const file of ["vendor/qrcode-1.4.4.js", "vendor/jsQR-1.4.0.js", "beta-qr.js"]) await page.addScriptTag({ content: await readFile(new URL(`../public/wystawiacz-beta/${file}`, import.meta.url), "utf8") });
  await page.evaluate(async () => {
    window.fixtureState = { localPhotosByName: new Map(), products: [] }; window.fixturePreview = "";
    window.renderPhotos = () => { const grid = document.getElementById("photoGrid"); grid.replaceChildren(); for (const photo of fixtureState.localPhotosByName.values()) { const button = document.createElement("button"); button.dataset.photoName = photo.name; if(photo.url){const image=document.createElement('img');image.src=photo.url;button.append(image);}grid.append(button); } };
    window.fixtureToggles = [];
    window.togglePhoto = name => { fixtureToggles.push(name); fixturePreview = name; renderPhotos(); };
    window.makePhoto = async (name, type) => {
      const canvas = document.createElement("canvas"); canvas.width = 1000; canvas.height = 800;
      const ctx = canvas.getContext("2d"); ctx.fillStyle = "#fafafa"; ctx.fillRect(0, 0, 1000, 800);
      if (type === "qr" || type === "foreign") {
        const qr = document.createElement("canvas"); BetaQR.paint(qr);
        if (type === "foreign") {
          const code = qrcode(0, "H"); code.addData("https://untrusted.test/?x=<script>evil</script>"); code.make(); const n = code.getModuleCount(); qr.width = qr.height = (n + 8) * 8;
          const q = qr.getContext("2d"); q.fillStyle = "white"; q.fillRect(0, 0, qr.width, qr.height); q.fillStyle = "black";
          for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (code.isDark(y, x)) q.fillRect((x + 4) * 8, (y + 4) * 8, 8, 8);
        }
        ctx.translate(500, 400); ctx.rotate(.15); ctx.drawImage(qr, -qr.width / 2, -qr.height / 2);
      } else { ctx.fillStyle = "#334455"; ctx.fillRect(100, 100, 200, 100); }
      const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", .88));
      const file = new File([blob], name, { type: "image/jpeg", lastModified: 1 }); fixtureState.localPhotosByName.set(name, { name, file });
    };
    // Intentionally shuffled camera filenames, including 2 before 10, leading/trailing repeated separators.
    for (const [name, type] of [["IMG_10.jpg", "part"], ["IMG_2.jpg", "part"], ["IMG_1.jpg", "qr"], ["IMG_0.jpg", "part"], ["IMG_11.jpg", "qr"], ["IMG_12.jpg", "part"], ["IMG_13.jpg", "part"], ["IMG_14.jpg", "foreign"], ["IMG_15.jpg", "qr"], ["IMG_16.jpg", "qr"]]) await makePhoto(name, type);
    window.fixturePreview = "IMG_13.jpg";
    window.fixtureAllowed = true;
    window.fixtureCreateMode = "normal";
    window.qrControls = BetaQR.mount({ state: fixtureState, previewName: () => fixturePreview, allowed: () => fixtureAllowed, blocked: () => false, blockReason: () => "Najpierw przywroc zapis bety.", selectPreview:name=>{fixturePreview=name;}, changed() {}, busyChanged() {}, beforeScan() {}, async create(groups) { if(fixtureCreateMode==='pending')await new Promise(resolve=>window.releaseCreate=resolve);if(fixtureCreateMode==='reject')throw Error('Append failed fixture');for (const names of groups) fixtureState.products.push({ id: crypto.randomUUID(), photoNames: names }); } });
    window.prints = 0; window.print = () => { window.prints++; };
  });
  await page.locator("#betaMakeQR").click();
  const decoded = await page.evaluate(() => { const c = document.getElementById("betaQrCanvas"), pixels = c.getContext("2d").getImageData(0, 0, c.width, c.height); return jsQR(pixels.data, c.width, c.height)?.data; });
  assert.equal(decoded, "WYSTAWIACZ:BETA:SEPARATOR:1", "Printed/downloaded code is a real decodable QR");
  await page.locator("#betaPrintQR").click(); assert.equal(await page.evaluate(() => prints), 1);
  await page.locator("#betaCloseQR").click();
  assert.equal(await page.getByRole('button',{name:'QR do wydruku',exact:true}).isVisible(),true);
  assert.equal(await page.getByRole('button',{name:'Podziel na aukcje',exact:true}).isVisible(),true);
  assert.equal(await page.locator(".photos-card .beta-qr-tools #betaManualQR").count(), 1, "Manual QR action is part of the main photo toolbar");
  assert.equal(await page.locator("#betaManualSeparators,#betaManualAfterQR,.beta-manual-boundary-badge").count(),0,"Text boundary controls are removed");
  assert.equal(await page.locator("#betaManualQR").isVisible(), true);
  await page.evaluate(() => { fixtureAllowed = false; });
  await page.locator("#betaManualQR").click();
  assert.match(await page.locator("#betaQrStatus").textContent(), /Najpierw przywroc/);
  assert.deepEqual(await page.evaluate(() => qrControls.snapshot()), []);
  await page.evaluate(() => { fixtureAllowed = true; });
  await page.locator("#betaManualQR").click();
  assert.equal(await page.locator("#betaBoundaryNotice").count(), 0);
  assert.equal(await page.locator("#betaQrStatus").textContent(), "");
  assert.equal(await page.evaluate(() => fixtureState.localPhotosByName.size), 11, "Manual insertion adds a real QR PNG File");
  const inserted = await page.evaluate(() => fixturePreview);
  const actualQR = await page.evaluate(async name => {
    const photo=fixtureState.localPhotosByName.get(name),bitmap=await createImageBitmap(photo.file),canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;
    const ctx=canvas.getContext('2d');ctx.drawImage(bitmap,0,0);bitmap.close();const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
    return {type:photo.file.type,file:photo.file instanceof File,target:photo.betaSeparatorBefore,decoded:jsQR(pixels.data,canvas.width,canvas.height)?.data};
  },inserted);
  assert.deepEqual(actualQR,{type:'image/png',file:true,target:'IMG_13.jpg',decoded:'WYSTAWIACZ:BETA:SEPARATOR:1'});
  assert.equal(await page.locator(`[data-photo-name="${inserted}"] img`).isVisible(),true,"Generated QR is a visible photo, not a text marker");
  const ordered=await page.evaluate(()=>[...fixtureState.localPhotosByName.keys()]);
  assert.equal(ordered[ordered.indexOf('IMG_13.jpg')-1],inserted,"QR sits immediately BEFORE the selected photo");
  assert.equal(await page.locator('[data-photo-name="IMG_13.jpg"] .beta-separator-badge').count(), 0, "Ordinary photo is not mislabeled as QR");
  assert.deepEqual(await page.evaluate(() => fixtureState.products), [], "Insertion does not auto-create auctions");
  await page.evaluate(name => togglePhoto(name),inserted);
  assert.deepEqual(await page.evaluate(()=>fixtureToggles),[],"QR previews never select it for an auction");
  await page.locator("#betaManualQR").click();
  assert.equal(await page.evaluate(()=>fixtureState.localPhotosByName.size),11,"Repeated insertion reuses the existing QR rather than deleting or duplicating it");
  const saved = await page.evaluate(() => JSON.parse(JSON.stringify(qrControls.snapshot())));
  assert.deepEqual(saved, ["IMG_13.jpg"]);
  await page.evaluate(names => { qrControls.restore([]); qrControls.restore(names); renderPhotos(); renderPhotos(); }, saved);
  assert.deepEqual(await page.evaluate(() => qrControls.snapshot()), saved, "Manual QR boundary survives snapshot restore and rerender");
  assert.equal(await page.evaluate(name=>fixtureState.localPhotosByName.has(name),inserted),true,"Restore retains the original generated File");
  assert.equal(await page.evaluate(()=>fixtureState.localPhotosByName.size),11);
  assert.deepEqual(await page.evaluate(() => BetaQR.partition([{ name: "1", kind: "photo" }, { name: "2", kind: "photo" }, { name: "3", kind: "photo" }], new Set(), new Set(["2"]))), [["1", "2"], ["3"]], "After splits between chosen photo and its successor");
  await page.evaluate(()=>fixtureCreateMode='pending');
  await page.locator("#betaSplitAI").click();
  await page.locator("#betaSplitDialog").waitFor({ state: "visible" });
  assert.equal(await page.locator("#betaSplitPreview li").count(), 4, "Preamble, real QR and manual boundary form four nonempty groups");
  await page.locator("#betaConfirmSplit").click();
  await page.waitForFunction(()=>typeof releaseCreate==='function');
  assert.equal(await page.locator('#betaQrStatus').textContent(),'Tworze aukcje na liscie...');
  assert.equal(await page.evaluate(()=>fixtureState.products.length),0,"No premature success while append is pending");
  await page.evaluate(()=>{fixtureCreateMode='normal';releaseCreate();});
  await page.locator('#betaQrStatus').filter({hasText:'Utworzono 4 aukcji'}).waitFor();
  const groups = await page.evaluate(() => fixtureState.products.map(product => product.photoNames));
  assert.deepEqual(groups, [["IMG_0.jpg"], ["IMG_2.jpg", "IMG_10.jpg"], ["IMG_12.jpg"], ["IMG_13.jpg", "IMG_14.jpg"]]);
  assert.equal(await page.evaluate(() => fixtureState.localPhotosByName.size), 11, "All source photos and the generated QR remain intact");
  assert.ok(!groups.flat().includes(inserted),"Generated QR is excluded from product photoNames");
  assert.equal(await page.locator('[data-photo-name="IMG_1.jpg"] .beta-separator-badge').textContent(), "QR SEPARATOR", "Detected QR photos have a distinct badge");
  const existingProducts = await page.evaluate(() => { fixtureState.products[0].betaComment = "Keep comment"; return JSON.stringify(fixtureState.products); });
  await page.evaluate(() => {
    fixtureState.photoOrder = [...fixtureState.localPhotosByName.keys()].reverse();
    renderPhotos(); const saved = [...qrControls.snapshot(),{name:'IMG_12.jpg',side:'after'}]; qrControls.restore(JSON.parse(JSON.stringify(saved))); renderPhotos();
  });
  assert.equal(await page.evaluate(() => JSON.stringify(fixtureState.products)), existingProducts, "Editing/restoring/reordering boundaries never rebuilds existing auctions or comments");
  assert.deepEqual(await page.evaluate(() => qrControls.snapshot()), ["IMG_13.jpg", { name: "IMG_12.jpg", side: "after" }]);
  assert.equal(await page.evaluate(()=>fixtureState.localPhotosByName.size),11,"Saved after boundaries do not generate or remove files");
  await page.evaluate(() => { delete fixtureState.photoOrder; qrControls.restore(['IMG_13.jpg']); renderPhotos(); });
  await page.locator("#betaSplitAI").click();
  await page.getByText(/Brak nowych aukcji/).waitFor();
  assert.equal(await page.evaluate(() => fixtureState.products.length), 4, "Repeated processing does not duplicate or overwrite listings");
  await page.evaluate(() => fixtureState.localPhotosByName.set("IMG_17.jpg", { name: "IMG_17.jpg", file: new File(["corrupt"], "IMG_17.jpg", { type: "image/jpeg" }) }));
  await page.locator("#betaSplitAI").click();
  await page.getByText(/Nie odczytano IMG_17/).waitFor();
  assert.equal(await page.evaluate(() => fixtureState.products.length), 4, "Unreadable image aborts without partial creation");
  await page.evaluate(async () => { fixtureState.localPhotosByName.delete("IMG_17.jpg"); for (let i = 20; i < 55; i++) await makePhoto(`IMG_${i}.jpg`, "part"); });
  await page.locator("#betaSplitAI").click(); await page.locator("#betaCancelSplit").click();
  await page.getByText(/Anulowano skanowanie/).waitFor();
  assert.equal(await page.evaluate(() => fixtureState.products.length), 4);
  await page.evaluate(()=>fixtureCreateMode='reject');
  await page.locator('#betaSplitAI').click();
  await page.locator('#betaSplitDialog').waitFor({state:'visible'});
  await page.locator('#betaConfirmSplit').click();
  await page.locator('#betaQrStatus').filter({hasText:'Nie potwierdzono utworzenia aukcji: Append failed fixture'}).waitFor();
  assert.equal(await page.evaluate(()=>fixtureState.products.length),4,'Rejected asynchronous append never reports successful creation or changes old groups');
  const markerRecovery=await page.evaluate(()=>{
    const marker=[...fixtureState.localPhotosByName.values()].find(photo=>photo.betaSeparatorBefore==='IMG_13.jpg');
    fixtureState.localPhotosByName.delete(marker.name);URL.revokeObjectURL(marker.url);
    const products=JSON.stringify(fixtureState.products);
    qrControls.restore(['IMG_13.jpg','missing-photo.jpg',{name:'IMG_12.jpg',side:'after'}]);
    const generated=[...fixtureState.localPhotosByName.values()].filter(photo=>photo.betaSeparatorBefore==='IMG_13.jpg');
    const replacement=generated[0];qrControls.restore(qrControls.snapshot());renderPhotos();
    const order=[...fixtureState.localPhotosByName.keys()];
    return {count:generated.length,stable:fixtureState.localPhotosByName.get(replacement.name).file===replacement.file,ordered:order[order.indexOf('IMG_13.jpg')-1]===replacement.name,productsUnchanged:JSON.stringify(fixtureState.products)===products,missingGenerated:[...fixtureState.localPhotosByName.values()].some(photo=>photo.betaSeparatorBefore==='missing-photo.jpg'),snapshot:qrControls.snapshot()};
  });
  assert.deepEqual(markerRecovery,{count:1,stable:true,ordered:true,productsUnchanged:true,missingGenerated:false,snapshot:['IMG_13.jpg','missing-photo.jpg',{name:'IMG_12.jpg',side:'after'}]},'Restore fills only missing generated QR for known before targets, preserving old groups and after metadata');
  await page.evaluate(() => {
    const products = JSON.stringify(fixtureState.products);
    const file = new File(["legacy"], "legacy.png", { type: "image/png" });
    fixtureState.localPhotosByName.set("legacy.png", { name: "legacy.png", file, betaSeparatorBefore: "missing.jpg" });
    qrControls.restore([]); renderPhotos();
    if (!fixtureState.localPhotosByName.has("legacy.png") || JSON.stringify(fixtureState.products) !== products) throw Error("Restore discarded legacy data");
  });
  assert.deepEqual(errors, []);
  console.log("QR: real generated PNG decode, visible main toolbar, insertion order, persistence, async append confirmation, legacy after boundaries/files, existing auctions/comments preserved, printed QR roundtrip and cancellation passed. Mocked browser only; no AI/network image uploads.");
} finally { await browser.close(); }

if(!window.BetaRelease)window.ListingOvoko=undefined;
const state = {
  selectedPhotos: [],
  photoRotations: new Map(),
  localPhotosByName: new Map(),
  selectedPhotoNames: [],
  products: [],
  allegroConnected: false,
  categoryId: "",
  appendedPartNumber: "",
  shippingRates: [],
  shippingRatesLoaded: false,
  afterSalesServices: {
    returnPolicies: [],
    impliedWarranties: [],
    warranties: []
  },
  compliance: {
    responsibleProducers: [],
    responsiblePersons: []
  },
  requiredParameters: [],
  parameterValues: {},
  vehicles: [],
  selectedVehicleId: "",
  descriptionText: "",
  descriptionFullLayout: false,
  descriptionVehicleFull: "",
  descriptionManuallyEdited: false
};

window.WorkspaceThumbnails?.mount(name=>state.localPhotosByName.get(name));
const photoGrid = document.querySelector("#photoGrid");
const photoCounter = document.querySelector("#photoCounter");
const folderSummary = document.querySelector("#folderSummary");
const folderDetails = document.querySelector("#folderDetails");
const clearSelectionButton = document.querySelector("#clearSelectionButton");
const photoBrowser = document.querySelector("#photoBrowser");
const photoBrowserEmpty = document.querySelector("#photoBrowserEmpty");
const photoPreviewWrap = document.querySelector(".photo-preview");
const photoPreview = document.querySelector("#photoPreview");
const photoPreviewName = document.querySelector("#photoPreviewName");
const mainPhotoStatus = document.querySelector("#mainPhotoStatus");
const previousPhotoButton = document.querySelector("#previousPhotoButton");
const togglePhotoButton = document.querySelector("#togglePhotoButton");
const mainPhotoButton = document.querySelector("#mainPhotoButton");
const nextPhotoButton = document.querySelector("#nextPhotoButton");
const rotatePhotoLeftButton = document.querySelector("#rotatePhotoLeftButton");
const rotatePhotoRightButton = document.querySelector("#rotatePhotoRightButton");
const relinkFolderInput = document.querySelector("#relinkFolderInput");
const sessionNameInput = document.querySelector("#sessionNameInput");
const sessionStatus = document.querySelector("#sessionStatus");
const saveSessionButton = document.querySelector("#saveSessionButton");
const loadSessionInput = document.querySelector("#loadSessionInput");
const vehicleManufacturerInput = document.querySelector("#vehicleManufacturerInput");
const vehicleManufacturerOptions = document.querySelector("#vehicleManufacturerOptions");
const vehicleShortInput = document.querySelector("#vehicleShortInput");
const vehicleButtonLabelInput = document.querySelector("#vehicleButtonLabelInput");
const vehicleFullInput = document.querySelector("#vehicleFullInput");
const addVehicleButton = document.querySelector("#addVehicleButton");
const vehicleList = document.querySelector("#vehicleList");
const vehicleButtons = document.querySelector("#vehicleButtons");
const partNumber = document.querySelector("#partNumber");
const partNumberHint = document.querySelector("#partNumberHint");
const suggestionPanel = document.querySelector("#suggestionPanel");
const titleInput = document.querySelector("#titleInput");
const summaryCard = document.querySelector("#summaryCard");
const summaryTitle = document.querySelector("#summaryTitle");
const categoryInput = document.querySelector("#categoryInput");
const categorySearchInput = document.querySelector("#categorySearchInput");
const categorySearchButton = document.querySelector("#categorySearchButton");
const browseCategoriesButton = document.querySelector("#browseCategoriesButton");
const categoryBrowser = document.querySelector("#categoryBrowser");
const categoryBackButton = document.querySelector("#categoryBackButton");
const categoryBrowserList = document.querySelector("#categoryBrowserList");
const categoryStatus = document.querySelector("#categoryStatus");
const priceInput = document.querySelector("#priceInput");
const stockInput = document.querySelector("#stockInput");
const stockUnitInput = document.querySelector("#stockUnitInput");
const marketedBeforeGpsrInput = document.querySelector("#marketedBeforeGpsrInput");
const gpsrDetails = document.querySelector("#gpsrDetails");
const responsibleProducerInput = document.querySelector("#responsibleProducerInput");
const responsiblePersonInput = document.querySelector("#responsiblePersonInput");
const safetyInformationInput = document.querySelector("#safetyInformationInput");
const complianceStatus = document.querySelector("#complianceStatus");
const publishCurrentButton = document.querySelector("#publishCurrentButton");
const shippingRateInput = document.querySelector("#shippingRateInput");
const invoiceOptions = window.InvoiceOptions.mount(shippingRateInput);
const returnPolicyInput = document.querySelector("#returnPolicyInput");
const impliedWarrantyInput = document.querySelector("#impliedWarrantyInput");
const warrantyInput = document.querySelector("#warrantyInput");
const addButton = document.querySelector("#addButton");
const previousProductButton = document.querySelector("#previousProductButton");
const nextProductButton = document.querySelector("#nextProductButton");
const activeProductLabel = document.querySelector("#activeProductLabel");
const parametersPanel = document.querySelector("#parametersPanel");
const parametersGrid = document.querySelector("#parametersGrid");
const parametersStatus = document.querySelector("#parametersStatus");
const descriptionPreviewImage = document.querySelector("#descriptionPreviewImage");
const descriptionMissingImage = document.querySelector("#descriptionMissingImage");
const descriptionPreviewText = document.querySelector("#descriptionPreviewText");
const descriptionTextInput = document.querySelector("#descriptionTextInput");
const productList = document.querySelector("#productList");
const emptyState = document.querySelector("#emptyState");
const toast = document.querySelector("#toast");
const locationSettingsButton = document.querySelector("#locationSettingsButton");
const locationModal = document.querySelector("#locationModal");
const closeLocationModalButton = document.querySelector("#closeLocationModalButton");
const saveLocationButton = document.querySelector("#saveLocationButton");
const locationCityInput = document.querySelector("#locationCityInput");
const locationPostCodeInput = document.querySelector("#locationPostCodeInput");
const locationProvinceInput = document.querySelector("#locationProvinceInput");
const connectButton = document.querySelector("#connectButton");
const disconnectButton = document.querySelector("#disconnectButton");
const connectionTitle = document.querySelector("#connectionTitle");
const connectionDescription = document.querySelector("#connectionDescription");
const compatibleServerBuilds = ["2026-06-02.35"];
let allegroLoginWindow;
let allegroLoginTimer;
let categoryLookupTimer;
let categoryParents = [];
let activeProductId = "";
let shippingRateExplicit = false, pendingShippingRateId = "", lastShippingRateId = "";
window.CatalogNumberOptions?.configure(() => ({id: activeProductId, products: state.products, vehicle: getSelectedVehicle(), owner: state.catalogNumberOwner}));
let previewPhotoName = "";
let categoryLocked = false;
let categorySelection = { mode: "auto", query: "" };
let categoryLookupVersion = 0, categoryDetailsVersion = 0;
let allegroManufacturerOptions = [];
const selectedProductIds = new Set();
const afterProductInputs = [...document.querySelectorAll('input[name="afterProduct"]')];
let afterProductMode = "clear";
try { const saved = window.BetaStorage.getItem("wystawiacz-after-product"); if (["keep", "next"].includes(saved)) afterProductMode = saved; } catch {}
for (const input of afterProductInputs) {
  input.checked = input.value === afterProductMode;
  input.addEventListener("change", () => {
    if (!input.checked) return;
    afterProductMode = input.value;
    try { window.BetaStorage.setItem("wystawiacz-after-product", afterProductMode); } catch {}
  });
}
shippingRateInput.addEventListener("change", () => {
  if (state.shippingRates.some(rate => rate.id === shippingRateInput.value)) {
    shippingRateExplicit = true; lastShippingRateId = shippingRateInput.value;
    try { window.BetaStorage.setItem("wystawiacz-last-shipping-rate", shippingRateInput.value); } catch {}
    const product = state.products.find(product => product.id === activeProductId);
    if (product) Object.assign(product, getShippingSelection());
    renderShippingRateButtons();
    document.dispatchEvent(new Event("wystawiacz-session-change"));
  }
});
let batchPublishing = false;

function openPublishedOffer(product) {
  if (!/^\d+$/.test(String(product?.allegroOfferId || ""))) return;
  window.open(`https://allegro.pl/offer/${product.allegroOfferId}/edit`, "_blank", "noopener,noreferrer");
}

function renderBatchToolbar() {
  let toolbar = document.getElementById("batchToolbar");
  if (!toolbar) {
    toolbar = document.createElement("div");
    toolbar.id = "batchToolbar";
    toolbar.className = "batch-toolbar";
    toolbar.innerHTML = '<button type="button" id="selectReadyProducts">Zaznacz gotowe</button><button type="button" id="selectAllProducts">Zaznacz wszystkie</button><button type="button" id="clearProductSelection">Odznacz wszystkie</button><button type="button" id="publishSelectedProducts">Wystaw zaznaczone</button><button type="button" id="removeSelectedProducts">Usun zaznaczone</button><button type="button" id="clearProductList">Wyczysc liste</button><span id="selectedProductCount" role="status"></span><span id="batchProgress" role="status"></span>';
    productList.before(toolbar);
    toolbar.querySelector("#selectReadyProducts").onclick = () => {
      state.products.filter(p => !p.allegroOfferId && p.publishStatus !== "WYSTAWIONO").forEach(p => selectedProductIds.add(p.id));
      renderProducts();
    };
    toolbar.querySelector("#clearProductSelection").onclick = () => { selectedProductIds.clear(); renderProducts(); };
    toolbar.querySelector("#selectAllProducts").onclick = () => { state.products.forEach(product => selectedProductIds.add(product.id)); renderProducts(); };
    toolbar.querySelector("#removeSelectedProducts").onclick = () => removeProductsFromList([...selectedProductIds]);
    toolbar.querySelector("#clearProductList").onclick = () => removeProductsFromList(state.products.map(product => product.id));
    toolbar.querySelector("#publishSelectedProducts").onclick = async () => {
      if (batchPublishing) return;
      const ids = state.products.filter(p => selectedProductIds.has(p.id) && !p.allegroOfferId && p.publishStatus !== "WYSTAWIONO").map(p => p.id);
      if (!ids.length) return;
      batchPublishing = true;
      renderProducts();
      try {
        for (let i = 0; i < ids.length; i++) {
          toolbar.querySelector("#batchProgress").textContent = `Wystawianie ${i + 1} / ${ids.length}`;
          await publishProduct(ids[i]);
          if (state.products.find(p => p.id === ids[i])?.allegroOfferId) selectedProductIds.delete(ids[i]);
        }
        toolbar.querySelector("#batchProgress").textContent = "Zakonczono. Sprawdz statusy pozycji na liscie.";
      } finally { batchPublishing = false; renderProducts(); }
    };
  }
  toolbar.querySelector("#publishSelectedProducts").disabled = batchPublishing || !state.products.some(p => selectedProductIds.has(p.id) && !p.allegroOfferId && p.publishStatus !== "WYSTAWIONO");
  toolbar.querySelector("#selectReadyProducts").disabled = batchPublishing;
  toolbar.querySelector("#clearProductSelection").disabled = batchPublishing;
  const deletingLocked = batchPublishing || publishingProducts.size > 0;
  toolbar.querySelector("#selectAllProducts").disabled = deletingLocked;
  toolbar.querySelector("#removeSelectedProducts").disabled = deletingLocked || !state.products.some(product => selectedProductIds.has(product.id));
  toolbar.querySelector("#clearProductList").disabled = deletingLocked || !state.products.length;
  toolbar.querySelector("#selectedProductCount").textContent = `Zaznaczone: ${state.products.filter(product => selectedProductIds.has(product.id)).length}`;
}

const titleEditor = window.TitleEditor.mount();
const cloudSessions = window.CloudSessions.mount({ snapshot: sessionSnapshot, restore: restoreSessionPayload, status: sessionStatus });
const descriptionEditor = window.DescriptionEditor.mount({ state, input: descriptionTextInput, vehicleInput: vehicleFullInput, selectedVehicle: () => getSelectedVehicle() || (state.descriptionVehicleFull ? { full: state.descriptionVehicleFull } : null), titleInput, partNumberInput: partNumber, notify: showToast });
const catalogLink = window.CatalogLink.mount({
  getContext: () => ({ number: partNumber.value.trim(), categoryId: state.categoryId, productId: activeProductId }),
  request: (path) => apiRequest(path)
});
const titleSuggestions = window.TitleSuggestions.mount({
  getContext: () => ({ number: partNumber.value.trim(), productId: activeProductId }),
  search: (number, signal) => apiRequest(`/api/title-suggestions?number=${encodeURIComponent(number)}`, { signal }),
  choose: (title, mode) => {
    if (mode === "part") {
      state.selectedVehicleId = "";
      state.descriptionManuallyEdited = false;
      renderVehicleButtons();
    }
    titleInput.value = title;
    state.appendedPartNumber = "";
    appendPartNumberToTitle();
    titleInput.dispatchEvent(new Event("input", { bubbles: true }));
    detectProductDetails();
  },
  append: name => {
    const vehicle = getSelectedVehicle();
    let base = getTitleWithoutPartNumber();
    if (vehicle?.short) base = base.replace(new RegExp(`\\s*${escapeRegExp(vehicle.short)}\\s*$`, "i"), "").trim();
    const alreadyPresent = new RegExp(`(?:^|\\s|\\+)${escapeRegExp(name)}(?=$|\\s|\\+)`, "i").test(base);
    if (!alreadyPresent) base = [base, name].filter(Boolean).join(" + ");
    titleInput.value = [base, vehicle?.short].filter(Boolean).join(" ");
    state.appendedPartNumber = "";
    appendPartNumberToTitle();
    titleInput.dispatchEvent(new Event("input", { bubbles: true }));
    detectProductDetails();
  }
});
const ownOffers = window.OwnOffers.mount({ numberInput: partNumber, connected: () => state.allegroConnected, request: apiRequest, apply: applyOwnOffer, notify: showToast });
window.PriceSearch.mount({ number: () => partNumber.value, title: getTitleWithoutPartNumber, notify: showToast });

async function applyOwnOffer(offer, number) {
  const betaTarget = state.products.find(product => product.id === activeProductId);
  const selectedPhotos = [...state.selectedPhotoNames];
  const vehicleId = state.selectedVehicleId;
  const item = offer.productSet?.[0];
  const producer = item?.responsibleProducer;
  const paragraphs = (offer.description?.sections || []).flatMap(s => s.items || []).filter(i => i.type === "TEXT").flatMap(i => {
    const parsed = new DOMParser().parseFromString(i.content || "", "text/html");
    parsed.querySelectorAll("script,style,iframe").forEach(node => node.remove());
    parsed.querySelectorAll("br").forEach(node => node.replaceWith(document.createTextNode("\n")));
    return [...parsed.body.children].map(node => node.textContent);
  });
  if (normalizeText(paragraphs[0] || "") === normalizeText(offer.name || "")) paragraphs.shift();
  const description = paragraphs.join("\n");
  const vehicleBlock = window.DescriptionEditor.findVehicleBlock(description, state.vehicles);
  const matchingVehicle = vehicleBlock?.vehicle;
  const values = {};
  for (const parameter of [...(item?.product?.parameters || []), ...(offer.parameters || [])]) values[parameter.id] = parameter.valuesIds?.length ? parameter.valuesIds : parameter.values || [];
  const product = {
    id: crypto.randomUUID(), title: offer.name || "", enteredPartNumber: number,
    categoryId: offer.category?.id || "", category: offer.category?.id || "",
    parameterValues: values, price: offer.sellingMode?.price?.amount || "",
    stock: offer.stock?.available || 1, stockUnit: offer.stock?.unit || "UNIT",
    invoice: offer.payments?.invoice || "VAT",
    taxSettings: offer.taxSettings || null,
    marketedBeforeGPSRObligation: item?.marketedBeforeGPSRObligation !== false,
    responsibleProducerId: producer?.id || "", responsiblePersonId: item?.responsiblePerson?.id || "",
    safetyInformation: item?.safetyInformation?.type === "TEXT" ? item.safetyInformation.description : "",
    shippingRateId: offer.delivery?.shippingRates?.id || "",
    returnPolicyId: offer.afterSalesServices?.returnPolicy?.id || "",
    impliedWarrantyId: offer.afterSalesServices?.impliedWarranty?.id || "",
    warrantyId: offer.afterSalesServices?.warranty?.id || "",
    photoNames: selectedPhotos, descriptionText: description, catalogLinkRequested: false,
    sourceVehicleTitle: offer.name || "",
    selectedVehicleId: matchingVehicle?.id || "",
    vehicleDescriptionBlock: vehicleBlock ? { start: vehicleBlock.start, end: vehicleBlock.end, text: vehicleBlock.text } : null
  };
  if (activeProductId) saveActiveProductDraft();
  state.products.push(product); editProduct(product.id); state.products.pop();
  activeProductId = ""; addButton.textContent = "Dodaj do listy";
  state.sourceVehicleTitle = offer.name || "";
  renderProducts();
  if (vehicleId) useVehicle(vehicleId);
  if (betaTarget) {
    Object.assign(betaTarget, getFormProduct(betaTarget.id));
    activeProductId = betaTarget.id; addButton.textContent = "Zapisz zmiany";
    renderProducts(); document.dispatchEvent(new Event("wystawiacz-session-change"));
  }
  showToast("Pobrano dane, cene i ustawienia sprzedazy. Twoje zdjecia pozostaly bez zmian. Sprawdz parametry przed publikacja.");
}

const OE_MANUFACTURERS = [
  "Abarth", "AC", "Acura", "Aiways", "Aixam", "Alfa Romeo", "Alpine", "Aro", "Asia", "Aston Martin", "Audi", "Austin",
  "Austin-Healey", "Autobianchi", "Avia", "Baic", "Bentley", "Bertone", "BMW", "Borgward", "Brilliance", "Bugatti",
  "Buick", "BYD", "Cadillac", "Casalini", "Caterham", "Chatenet", "Chery", "Chevrolet", "Chrysler", "Citroen",
  "Cupra", "Dacia", "Daewoo", "Daihatsu", "Datsun", "De Tomaso", "DFSK", "Dodge", "DR", "DS", "Eagle", "Ferrari",
  "Fiat", "Fisker", "Ford", "FSO", "Galloper", "GAZ", "Geely", "Genesis", "GMC", "Great Wall", "Honda", "Hongqi",
  "Hummer", "Hyundai", "Infiniti", "Innocenti", "Isuzu", "Iveco", "JAC", "Jaguar", "Jeep", "Jetour", "Kia", "Lada",
  "Lamborghini", "Lancia", "Land Rover", "LDV", "Leapmotor", "Lexus", "Ligier", "Lincoln", "Lotus", "Lucid",
  "Mahindra", "MAN", "Maserati", "Maybach", "Mazda", "McLaren", "Mercedes-Benz", "Mercury", "MG", "Microcar",
  "Mini", "Mitsubishi", "Morgan", "Moskwicz", "NIO", "Nissan", "Oldsmobile", "Omoda", "Opel", "Peugeot",
  "Piaggio", "Plymouth", "Polestar", "Pontiac", "Porsche", "Proton", "RAM", "Renault", "Rolls-Royce", "Rover",
  "Saab", "Samsung", "Santana", "Saturn", "Scion", "Seat", "Seres", "Shuanghuan", "Skoda", "Skywell", "Smart",
  "SsangYong", "Subaru", "Suzuki", "Syrena", "Tarpan", "Tata", "Tavria", "Tesla", "Toyota", "Trabant", "Triumph",
  "UAZ", "Vauxhall", "Volkswagen", "Volvo", "Warszawa", "Wartburg", "Wiesmann", "Xpeng", "Yugo", "Zastava", "ZAZ",
  "Zeekr",
  "Alpina", "Artega", "BAW", "Belgee", "Bizzarrini", "Bristol", "Cenntro", "ChangAn", "Changhe", "Denza", "Donkervoort",
  "Exeed", "Forthing", "GAC", "Gonow", "Haval", "Hozon", "IM Motors", "Jaecoo", "Karma", "Koenigsegg", "Lifan",
  "Lynk & Co", "Maxus", "Mitsuoka", "Ora", "Pagani", "Perodua", "Qoros", "Ravon", "Rimac", "Roewe", "Saipa",
  "Saleen", "Soueast", "Spyker", "Togg", "VinFast", "Voyah", "Wuling", "Zhidou", "Zotye",
  "DAF", "FUSO", "International", "Kamaz", "Kenworth", "Multicar", "Neoplan", "Scania", "Setra", "Solaris", "Tatra",
  "Temsa", "Van Hool", "Volvo Trucks", "Western Star"
];

renderManufacturerOptions();
checkConnectionStatus();
renderVehicles();

connectButton.addEventListener("click", async () => {
  if (allegroLoginWindow && !allegroLoginWindow.closed) { allegroLoginWindow.focus(); return; }
  // Keep the original workspace and selected File objects alive during OAuth.
  allegroLoginWindow = window.open("about:blank", "wystawiacz-allegro", "width=720,height=800");
  if (!allegroLoginWindow) { showToast("Zezwól na otwarcie okna Allegro i kliknij ponownie Połącz z Allegro."); return; }
  connectButton.disabled = true;
  try {
    const result = await apiRequest("/api/auth/start", { method: "POST" });
    const target = new URL(result.url);
    if (target.origin !== "https://allegro.pl" || target.pathname !== "/auth/oauth/authorize") throw new Error("Nieprawidłowy adres logowania Allegro.");
    allegroLoginWindow.location.replace(target.href);
    allegroLoginTimer = setInterval(() => {
      if (allegroLoginWindow?.closed) {
        clearInterval(allegroLoginTimer);
        connectButton.disabled = state.allegroConnected;
        void checkConnectionStatus();
      }
    }, 1000);
  } catch (error) {
    allegroLoginWindow.close();
    connectButton.disabled = false;
    showToast(error.message);
  }
});

window.addEventListener("message", (event) => {
  if (event.origin !== location.origin || event.source !== allegroLoginWindow || event.data?.type !== "wystawiacz-allegro-complete") return;
  clearInterval(allegroLoginTimer);
  connectButton.disabled = state.allegroConnected;
  if (event.data.ok) {
    void checkConnectionStatus();
    showToast("Konto Allegro połączone.");
  } else showToast(event.data.code === "seller_not_allowed" ? "To konto Allegro nie jest dozwolone dla firmy. Administrator musi zatwierdzic drugie konto lub zmiane; poprzednie polaczenie zostaje." : "Połączenie anulowane lub nieudane. Możesz spróbować ponownie.");
});

disconnectButton.addEventListener("click", async () => {
  try {
    await apiRequest("/api/auth/logout", { method: "POST" });
  } catch (error) { showToast(error.message); return; }
  state.allegroConnected = false;
  ownOffers.refresh(true);
  connectButton.textContent = "Połącz z Allegro";
  connectButton.disabled = false;
  disconnectButton.classList.add("hidden");
  connectionTitle.textContent = "Konto nie jest jeszcze połączone";
  connectionDescription.textContent = "Połącz właściwe konto Allegro. Po zmianie konta pobierzemy jego kategorie, wysyłkę oraz szablony.";
  showToast("Konto odłączone. Możesz połączyć inne Allegro.");
});

async function apiRequest(path, options = {}) {
  const token = await window.getWystawiaczToken();
  let response;
  try { response = await fetch(path.replace(/^\/api\//, "/api/allegro/"), {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}), Authorization: `Bearer ${token}` }
  }); } catch { throw new Error("Przerwane polaczenie z Wystawiaczem (brak odpowiedzi HTTP). Sprawdz internet."); }
  const raw = await response.text();
  let payload;
  try { payload = JSON.parse(raw); } catch { payload = null; }
  if (!response.ok || !payload || typeof payload !== "object") {
    const cloudflareCode = raw.match(/(?:error\s*(?:code)?\s*[:=]?\s*|\b)(1101|1102|1027)\b/i)?.[1];
    const reason = cloudflareCode === "1102" ? "Cloudflare przerwal prace serwera: limit zasobow (1102)."
      : cloudflareCode === "1027" ? "Wyczerpany dzienny limit serwera Cloudflare (1027)."
      : cloudflareCode === "1101" ? "Blad wykonania serwera Cloudflare (1101)."
      : "Serwer Wystawiacza zwrocil nieprawidlowa odpowiedz.";
    const ray = response.headers.get("CF-Ray");
    const reference = ray && /^[a-z0-9-]{1,80}$/i.test(ray) ? ` ID: ${ray}.` : "";
    throw new Error(`${typeof payload?.message === "string" ? payload.message : reason} [HTTP ${response.status}]${reference}`);
  }
  return payload;
}

clearSelectionButton.addEventListener("click", () => {
  state.selectedPhotos = [];
  state.selectedPhotoNames = [];
  renderPhotos();
});

let folderReadVersion=0;
relinkFolderInput.addEventListener("change", async () => {
  const version=++folderReadVersion,files=[...relinkFolderInput.files],images=files.filter(file=>file.type.startsWith("image/")||/\.(heic|heif|jpe?g|png|webp)$/i.test(file.name)),checked=new Map();
  try{
    const digest=async file=>[...new Uint8Array(await crypto.subtle.digest("SHA-256",await file.arrayBuffer()))].map(n=>n.toString(16).padStart(2,"0")).join("");
    for(const file of images){const previous=state.localPhotosByName.get(file.name)?.file;checked.set(file.name,previous);if(previous&&previous!==file&&(previous.size!==file.size||await digest(previous)!==await digest(file)))throw Error("Plik "+file.name+" ma inna zawartosc niz zapisane zdjecie. Zmien nazwe nowego pliku; niczego nie podmieniono.");}
    if(version!==folderReadVersion)return;
    if([...checked].some(([name,file])=>state.localPhotosByName.get(name)?.file!==file))throw Error("Zdjecia zmienily sie podczas odczytu folderu. Wybierz folder ponownie.");
    for(const file of images){const previous=state.localPhotosByName.get(file.name);if(previous?.url)URL.revokeObjectURL(previous.url);state.localPhotosByName.set(file.name,{file,name:file.name,url:URL.createObjectURL(file)});}
    const folder=files[0]?.webkitRelativePath?.split("/")[0]||"wybrany folder";
    window.BetaStorage.setItem("allegroAssistantPhotoFolder",folder);
    sessionStatus.textContent=`Lokalny folder zdjec: ${folder}. Odczytano ${images.length} plikow.`;
    previewPhotoName=state.localPhotosByName.keys().next().value||"";
    await restorePhotoRotations();if(version!==folderReadVersion)return;renderPhotos();renderProducts();
    document.dispatchEvent(new CustomEvent("wystawiacz-folder-loaded",{detail:{files}}));
  }catch(error){sessionStatus.textContent=error.message;showToast(error.message);}
});

saveSessionButton.addEventListener("click", saveSession);
loadSessionInput.addEventListener("change", loadSession);
addVehicleButton.addEventListener("click", addVehicle);
descriptionTextInput.addEventListener("input", () => {
  state.descriptionText = descriptionTextInput.value;
  state.descriptionManuallyEdited = true;
  renderDescriptionPreview();
});

locationSettingsButton.addEventListener("click", () => {
  fillLocationModal();
  locationModal.classList.remove("hidden");
});

closeLocationModalButton.addEventListener("click", () => locationModal.classList.add("hidden"));

saveLocationButton.addEventListener("click", () => {
  const city = locationCityInput.value.trim();
  const postCode = locationPostCodeInput.value.trim();
  const province = normalizeProvince(locationProvinceInput.value);
  if (!city || !postCode || !province) {
    showToast("Uzupełnij miasto, kod pocztowy i województwo.");
    return;
  }
  savePublishLocation({ countryCode: "PL", city, postCode, province });
  locationModal.classList.add("hidden");
  showToast("Lokalizacja zapisana. Wystawianie nie będzie już o nią pytać.");
});
previousPhotoButton.addEventListener("click", () => navigatePhoto(-1));
nextPhotoButton.addEventListener("click", () => navigatePhoto(1));
togglePhotoButton.addEventListener("click", () => togglePhoto(previewPhotoName));
mainPhotoButton.addEventListener("click", setPreviewAsMainPhoto);
rotatePhotoLeftButton.addEventListener("click", () => rotatePreviewPhoto(-1));
rotatePhotoRightButton.addEventListener("click", () => rotatePreviewPhoto(1));
photoPreviewWrap.addEventListener("mousemove", (event) => {
  if (!photoPreview.src) return;
  const rect = photoPreviewWrap.getBoundingClientRect();
  const x = Math.max(0, Math.min(100, ((event.clientX - rect.left) / rect.width) * 100));
  const y = Math.max(0, Math.min(100, ((event.clientY - rect.top) / rect.height) * 100));
  photoPreviewWrap.style.setProperty("--zoom-x", `${x}%`);
  photoPreviewWrap.style.setProperty("--zoom-y", `${y}%`);
  photoPreviewWrap.classList.add("zooming");
});
photoPreviewWrap.addEventListener("mouseleave", () => {
  photoPreviewWrap.classList.remove("zooming");
});
document.addEventListener("keydown", event => {
  if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.key.length !== 1 || !/^[\p{L}\p{N} .\/-]$/u.test(event.key)) return;
  if (!photoPreviewWrap.matches(":hover") || !photoPreview.getAttribute("src") || document.querySelector("dialog[open]")) return;
  const active = document.activeElement;
  if (active === partNumber || active?.tagName === "SELECT") return;
  if (event.key === " ") return;
  event.preventDefault();
  partNumber.focus({ preventScroll: true });
  partNumber.setSelectionRange(partNumber.value.length, partNumber.value.length);
  partNumber.setRangeText(event.key, partNumber.selectionStart, partNumber.selectionEnd, "end");
  partNumber.dispatchEvent(new Event("input", { bubbles: true }));
});
previousProductButton.addEventListener("click", () => navigateProduct(-1));
nextProductButton.addEventListener("click", () => navigateProduct(1));

titleInput.addEventListener("input", () => {
  updatePartNumberHint();
  updateSummary();
  summaryCard.classList.toggle("hidden", !titleInput.value.trim());
  suggestionPanel.classList.toggle("hidden", !titleInput.value.trim());
  scheduleAllegroCategoryLookup();
});
titleInput.addEventListener("blur", appendPartNumberToTitle);
partNumber.addEventListener("input", () => {
  appendPartNumberToTitle();
  detectProductDetails();
  updatePartNumberHint();
});

function updatePartNumberHint() {
  partNumberHint.textContent = partNumber.value.trim() && !titleInput.value.trim()
    ? "Numer wpisany. Teraz wpisz nazwę części w tytule (np. Przełącznik szyb). Numer dopiszemy automatycznie; sam numer nie rozpoznaje produktu."
    : "Numer dopiszemy do tytułu. Sam numer nie rozpoznaje nazwy części ani zdjęć.";
}

categorySearchButton.addEventListener("click", () => {
  categoryLocked = false;
  loadAllegroCategory(categorySearchInput.value.trim() || titleInput.value.trim(), { manual: true });
});

categorySearchInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    categoryLocked = false;
    loadAllegroCategory(categorySearchInput.value.trim() || titleInput.value.trim(), { manual: true });
  }
});

browseCategoriesButton.addEventListener("click", () => {
  categoryBrowser.classList.toggle("hidden");
  if (!categoryBrowser.classList.contains("hidden")) {
    categoryParents = [];
    loadCategoryLevel();
  }
});

categoryBackButton.addEventListener("click", () => {
  categoryParents.pop();
  loadCategoryLevel(categoryParents.at(-1));
});

categoryInput.addEventListener("change", () => {
  clearTimeout(categoryLookupTimer); categoryLookupVersion++;
  const selected = categoryInput.options[categoryInput.selectedIndex];
  state.categoryId = categoryInput.value;
  categoryStatus.textContent = state.categoryId
    ? `Wybrana kategoria Allegro · ID: ${state.categoryId}`
    : "Wybierz kategorię z listy";
  if (selected?.dataset.source === "local") state.categoryId = "";
  if (state.categoryId) {
    categoryLocked = true;
    categorySelection = { mode: "manual", query: "" };
    loadCategoryDetails(state.categoryId);
  }
});

addButton.addEventListener("click", () => addCurrentProductToList());
marketedBeforeGpsrInput.addEventListener("change", () => { gpsrDetails.open = !marketedBeforeGpsrInput.checked; });
publishCurrentButton.addEventListener("click", () => publishCurrentTarget("allegro"));
async function publishCurrentTarget(target) {
  const published=state.products.find(item=>item.id===activeProductId);
  if(window.PublishedForm?.isPublished(published)){await window.PublishedForm.save(published);return;}
  if (publishCurrentButton.disabled) return;
  if(window.BetaRelease&&!activeProductId&&state.products.length>=window.SessionSeries.limit){if(!await window.BetaWorkflow.continueSession(getFormProduct('draft')))return;}
  publishCurrentButton.disabled = true;
  addButton.disabled = true;
  for(const id of ["publishOvokoCurrentButton","publishBothCurrentButton"])if(document.getElementById(id))document.getElementById(id).disabled=true;
  try {
    const product = addCurrentProductToList(false);
    if (product) return publishProduct(product.id,target);
  } finally {
    publishCurrentButton.disabled = false;
    addButton.disabled = false;
    for(const id of ["publishOvokoCurrentButton","publishBothCurrentButton"])if(document.getElementById(id))document.getElementById(id).disabled=false;
  }
}

function addCurrentProductToList(finishEntry = true) {
  if(window.BetaRelease&&!activeProductId&&state.products.length>=window.SessionSeries.limit){void window.BetaWorkflow.continueSession(getFormProduct('draft')).then(opened=>{if(opened)addCurrentProductToList(finishEntry);});return;}
  const published=state.products.find(item=>item.id===activeProductId);
  if(window.PublishedForm?.isPublished(published)){void window.PublishedForm.save(published);return;}
  if(activeProductId&&state.products.find(item=>item.id===activeProductId)?.ovokoNativeStarted){showToast("Rozpoczety szkic Ovoko ma zapisane dane. Sprawdz wynik lub ponow Ovoko.");return;}
  if (activeProductId && publishingProducts.has(activeProductId)) {
    showToast("Ta aukcja jest w trakcie wystawiania. Poczekaj na wynik.");
    return;
  }
  titleEditor.refresh();
  const title = titleInput.value.trim();
  const price = priceInput.value.trim();
  const stock = Number(stockInput.value);

  if (!title || !Number.isInteger(stock) || stock < 1) {
    showToast("Uzupełnij tytuł i liczbę sztuk. Cenę można dopisać później.");
    return;
  }
  if (window.TitleEditor.length(title) > 75) {
    showToast(window.TitleEditor.error(title));
    return;
  }

  const product = {
    id: crypto.randomUUID(),
    title,
    enteredPartNumber: partNumber.value.trim(),
    catalogProduct: catalogLink.get(),
    catalogLinkRequested: catalogLink.requested(),
    allegroPartNumber: title,
    brand: getPreferredManufacturer(),
    category: categoryInput.options[categoryInput.selectedIndex]?.textContent || "",
    categoryId: state.categoryId,
    categoryPath: categoryInput.options[categoryInput.selectedIndex]?.textContent || "",
    parameterValues: { ...state.parameterValues },
    price,
    stock,
    stockUnit: stockUnitInput.value,
    invoice: invoiceOptions.get(),
    taxSettings: invoiceOptions.getTaxSettings(),
    marketedBeforeGPSRObligation: marketedBeforeGpsrInput.checked,
    responsibleProducerId: responsibleProducerInput.value,
    responsiblePersonId: responsiblePersonInput.value,
    safetyInformation: safetyInformationInput.value.trim(),
    ...getShippingSelection(),
    returnPolicyId: returnPolicyInput.value,
    returnPolicyName: returnPolicyInput.options[returnPolicyInput.selectedIndex]?.textContent || "",
    impliedWarrantyId: impliedWarrantyInput.value,
    impliedWarrantyName: impliedWarrantyInput.options[impliedWarrantyInput.selectedIndex]?.textContent || "",
    warrantyId: warrantyInput.value,
    warrantyName: warrantyInput.options[warrantyInput.selectedIndex]?.textContent || "",
    photoNames: [...state.selectedPhotoNames],
    image: findPhotoUrl(state.selectedPhotoNames[0]),
    description: buildDescriptionModel(),
    descriptionText: state.descriptionText,
    descriptionFullLayout: state.descriptionFullLayout === true,
    descriptionVehicleFull: getSelectedVehicle()?.full || state.descriptionVehicleFull || "",
    vehicleDescriptionBlock: state.vehicleDescriptionBlock || null,
    sourceVehicleTitle: state.sourceVehicleTitle || "",
    selectedVehicleId: state.selectedVehicleId,
    vehicleSnapshot: getSelectedVehicle() ? {...getSelectedVehicle()} : null,
    ovokoListing: window.ListingOvoko?.capture(getSelectedVehicle())
  };

  if (product.catalogLinkRequested && !product.catalogProduct) {
    showToast("Wybierz produkt z katalogu albo odznacz Lacz z katalogiem.");
    return;
  }
  product.id = activeProductId || product.id;
  window.CatalogNumberOptions?.capture(product, state.requiredParameters);
  if (activeProductId) {
    const existingIndex = state.products.findIndex((item) => item.id === activeProductId);
    product.id = activeProductId;
    Object.assign(product, {
      ...Object.fromEntries(Object.entries(state.products[existingIndex]||{}).filter(([key])=>/^(beta|mobile)/.test(key))),
      allegroOfferId: state.products[existingIndex]?.allegroOfferId,
      publishStatus: state.products[existingIndex]?.publishStatus,
      allegroResponse: state.products[existingIndex]?.allegroResponse,
      ovokoResult: state.products[existingIndex]?.ovokoResult,
      ovokoNotes: state.products[existingIndex]?.ovokoNotes,
      ovokoStatus: state.products[existingIndex]?.ovokoStatus,
      ovokoError: state.products[existingIndex]?.ovokoError,
      ovokoNativeStarted: state.products[existingIndex]?.ovokoNativeStarted,
      ovokoNativeSource: state.products[existingIndex]?.ovokoNativeSource
    });
    state.products[existingIndex] = product;
    showToast("Zapisano zmiany aukcji.");
  } else {
    state.products.push(product);
    showToast("Produkt dodany do listy.");
  }

  if (finishEntry) finishProductEntry(product.id);
  else { activeProductId = product.id; addButton.textContent = "Zapisz zmiany"; }
  renderProducts();
  return product;
}

function reorderPhotos(names) {
  const ordered=new Map();for(const name of names){const photo=state.localPhotosByName.get(name);if(photo)ordered.set(name,photo);}
  for(const [name,photo] of state.localPhotosByName)if(!ordered.has(name))ordered.set(name,photo);
  state.localPhotosByName=ordered;
  state.photoOrder=[...ordered.keys()];
}
function revealPreviewPhoto() {
  const button=[...photoGrid.querySelectorAll("[data-photo-name]")].find(node=>node.dataset.photoName===previewPhotoName);if(!button)return;
  const grid=photoGrid.getBoundingClientRect(),item=button.getBoundingClientRect();
  if(item.top<grid.top||item.bottom>grid.bottom)photoGrid.scrollTo({top:photoGrid.scrollTop+item.top-grid.top-photoGrid.clientTop,behavior:"instant"});
}
function getPhotoCodeInfo(name, product = state.products.find(item => item.id === activeProductId)) {
  const info=product?.betaPhotoCodes?.[name],file=state.localPhotosByName.get(name)?.file;
  return info&&Array.isArray(info.types)&&info.types.length&&file&&info.size===file.size&&info.lastModified===file.lastModified?info:null;
}

function publicationPhotoNames(product) {
  return (product.photoNames||[]).filter(name=>getPhotoCodeInfo(name,product)?.excluded!==true);
}

function photoCodeBadge(name) {
  const info=getPhotoCodeInfo(name);
  if(!info)return "";
  const label=info.excluded?"Kod na zdjeciu: pomijane w aukcji. Kliknij, aby dolaczyc.":"Kod na zdjeciu: dolaczone do aukcji. Kliknij, aby pominac.";
  return `<button type="button" class="photo-code-badge ${info.excluded?"excluded":""}" data-code-photo="${escapeHtml(name)}" title="${label}" aria-label="${label}" aria-pressed="${info.excluded===true}">!</button>`;
}

function bindPhotoCodeBadges(container) {
  container.querySelectorAll("[data-code-photo]").forEach(button=>button.onclick=event=>{
    event.stopPropagation();
    if(window.PublishedForm?.isPublished(state.products.find(item=>item.id===activeProductId))){showToast("Zdjecia opublikowanej oferty pozostaja bez zmian.");return;}
    if(window.BetaWorkflow&&!window.BetaWorkflow.canEdit()||window.BetaAIBatchRunning||batchPublishing||publishingProducts.size)return;
    const info=getPhotoCodeInfo(button.dataset.codePhoto);
    if(!info)return;
    info.excluded=!info.excluded;
    renderPhotos();document.dispatchEvent(new Event("wystawiacz-session-change"));
    showToast(info.excluded?"Zdjecie zostaje do odczytu, ale nie trafi do oferty.":"Zdjecie ponownie dolaczone do oferty.");
  });
}

const photoTileCache=new Map();
function photoBrowserPhotos() {
  const photos=[...state.localPhotosByName.values()];
  if(!state.products.some(product=>product.mobileCaptureSessionId))return photos;
  const ordered=new Map();
  for(const product of state.products){
    const assigned=new Set(product.photoNames||[]);
    const names=product.mobileCaptureSessionId?[...(product.mobileExpectedPhotos||[]).filter(name=>assigned.has(name)),...(product.photoNames||[])]:product.photoNames||[];
    for(const name of names){const photo=state.localPhotosByName.get(name);if(photo&&!ordered.has(name))ordered.set(name,photo);}
  }
  for(const photo of photos)if(!ordered.has(photo.name))ordered.set(photo.name,photo);
  return [...ordered.values()];
}
function renderPhotos() {
  for (const name of state.selectedPhotoNames) {
    const photo = state.localPhotosByName.get(name);
    if (photo?.file && window.PhotoUpload?.needsConversion(photo.file) && photo.preparingFile !== photo.file) {
      photo.preparingFile = photo.file;
      void window.PhotoUpload.prepare(photo.file).catch(() => {});
    }
  }
  titleSuggestions.refresh();
  const selectedCount = state.selectedPhotoNames.length;
  photoCounter.textContent = `${selectedCount} ${selectedCount === 1 ? "zdjęcie" : "zdjęć"}`;
  const folderPhotos = photoBrowserPhotos();
  photoBrowser.classList.toggle("hidden", folderPhotos.length === 0);
  photoBrowserEmpty.classList.toggle("hidden", folderPhotos.length > 0);
  folderSummary.classList.toggle("hidden", selectedCount === 0);
  folderDetails.textContent = `${selectedCount} plików dodanych do produktu`;
  if (!state.localPhotosByName.has(previewPhotoName) && folderPhotos.length) previewPhotoName = folderPhotos[0].name;
  const preview = state.localPhotosByName.get(previewPhotoName) || folderPhotos[0];
  const publishedPhoto=window.PublishedForm?.isPublished(state.products.find(item=>item.id===activeProductId));
  if(photoPreview.getAttribute('src')!==(preview?.url||''))photoPreview.src = preview?.url || "";
  photoPreviewName.textContent = preview?.name || "";
  let codeStatus=document.getElementById("photoCodeStatus");
  if(!codeStatus){codeStatus=document.createElement("span");codeStatus.id="photoCodeStatus";photoPreviewName.after(codeStatus);}
  codeStatus.innerHTML=preview?photoCodeBadge(preview.name):"";bindPhotoCodeBadges(codeStatus);
  codeStatus.hidden=!codeStatus.childElementCount;
  rotatePhotoLeftButton.disabled = publishedPhoto || !preview || Boolean(preview.rotating);
  rotatePhotoRightButton.disabled = publishedPhoto || !preview || Boolean(preview.rotating);
  mainPhotoStatus.textContent = preview?.name && state.selectedPhotoNames[0] === preview.name ? "ZDJĘCIE GŁÓWNE" : "";
  togglePhotoButton.disabled = publishedPhoto || !preview;
  mainPhotoButton.disabled = publishedPhoto || !preview || !state.selectedPhotoNames.includes(preview?.name) || state.selectedPhotoNames[0] === preview?.name;
  togglePhotoButton.textContent = state.selectedPhotoNames.includes(preview?.name)
    ? "Odznacz zdjęcie"
    : "Zaznacz zdjęcie";
  previousPhotoButton.disabled = folderPhotos.length < 2;
  nextPhotoButton.disabled = folderPhotos.length < 2;
  const tiles = folderPhotos
    .map(({ name, url }) => `
      <div class="photo-code-tile ${getPhotoCodeInfo(name)?.excluded?"code-photo-excluded":""}"><button class="photo-choice ${state.selectedPhotoNames.includes(name) ? "selected" : ""} ${state.selectedPhotoNames[0] === name ? "main-photo" : ""}" type="button" data-photo-name="${escapeHtml(name)}" title="${escapeHtml(name)}">
        <img class="photo-thumb" src="${escapeHtml(window.WorkspaceThumbnails?.url(name)||url)}" data-thumbnail-name="${escapeHtml(name)}" loading="lazy" decoding="async" alt="${escapeHtml(name)}" />
      </button>${photoCodeBadge(name)}</div>
    `)
    ;
  const names=new Set(folderPhotos.map(photo=>photo.name));
  for(const [name,entry]of photoTileCache)if(!names.has(name)){entry.node.remove();photoTileCache.delete(name);}
  for(let i=0;i<tiles.length;i++){
    const name=folderPhotos[i].name,html=tiles[i],old=photoTileCache.get(name);let node=old?.node;
    if(!node||old.html!==html){const template=document.createElement('template');template.innerHTML=html;node=template.content.firstElementChild;if(old?.node.parentNode===photoGrid)old.node.replaceWith(node);photoTileCache.set(name,{html,node});}
    if(photoGrid.children[i]!==node)photoGrid.insertBefore(node,photoGrid.children[i]||null);
  }
  bindPhotoCodeBadges(photoGrid);
  window.WorkspaceThumbnails?.bind(photoGrid);
  photoGrid.querySelectorAll(".photo-choice").forEach((button) => {
    if(button.dataset.eventsBound)return;button.dataset.eventsBound='true';
    button.addEventListener("click", () => {if(window.PublishedForm?.isPublished(state.products.find(item=>item.id===activeProductId))){previewPhotoName=button.dataset.photoName;renderPhotos();return;}togglePhoto(button.dataset.photoName);});
  });
  renderDescriptionPreview();
  if(!window.BetaAIBatchRunning)revealPreviewPhoto();
  window.WorkspacePhotoEditor?.refresh();
}

function updateSummary() {
  titleEditor.refresh();
  summaryTitle.textContent = titleInput.value.trim() || "Brak tytułu";
  renderShippingRateButtons();
  window.PriceSearch.refresh?.();
  ownOffers.refresh();
  renderDescriptionPreview();
  detectProductDetails();
  window.ListingOvoko?.scheduleCategory();
  if (state.requiredParameters.length) {
    applyAutomaticParameterValues();
    syncRenderedParameterValues();
  }
}

const productRenderCache = new Map();
function renderProducts() {
  window.ListingStatus?.refresh();
  renderBatchToolbar();
  emptyState.classList.toggle("hidden", state.products.length > 0);
  const cards = state.products
    .map((product, index) => `
      <article class="product-card ${product.id === activeProductId ? "active" : ""}" data-product-id="${escapeHtml(product.id)}">
        <span class="product-number" aria-label="Aukcja numer ${index + 1}">#${index + 1}</span>
        <label class="product-select"><input type="checkbox" data-select-product-id="${escapeHtml(product.id)}" aria-label="Zaznacz aukcje" ${selectedProductIds.has(product.id) ? "checked" : ""} ${publishingProducts.has(product.id) || batchPublishing ? "disabled" : ""} /></label>
        ${findPhotoUrl(product.photoNames?.[0])
          ? `<img class="product-image" src="${escapeHtml(window.WorkspaceThumbnails?.url(product.photoNames?.[0])||findPhotoUrl(product.photoNames?.[0]))}" data-thumbnail-name="${escapeHtml(product.photoNames[0])}" loading="lazy" decoding="async" alt="" />`
          : `<div class="product-image"></div>`}
        <div>
          <h3>${escapeHtml(product.title)}</h3>
          <p>${escapeHtml(product.brand || "Marka do uzupełnienia")} · Numer wpisany: ${escapeHtml(product.enteredPartNumber)} · ${escapeHtml(product.stock)} ${{ UNIT: "szt.", PAIR: "par", SET: "kpl." }[product.stockUnit] || "szt."} · ${product.photoNames?.length || 0} zdjęć</p>
          <p>Wysyłka: ${escapeHtml(product.shippingRateName || "profil do wybrania")}</p>
          <p>Zwrot: ${escapeHtml(product.returnPolicyName || "brak")} · Reklamacja: ${escapeHtml(product.impliedWarrantyName || "brak")}</p>
          ${product.publishError ? `<p class="publish-error">Błąd Allegro: ${escapeHtml(product.publishError)}</p>` : ""}
          ${product.ovokoListing?.price || product.ovokoListing?.enabled ? `<p class="ovoko-field">Ovoko: ${escapeHtml(product.ovokoListing.price)} ${escapeHtml(Object.hasOwn(product.ovokoListing||{},'currency')?product.ovokoListing.currency||'waluta niepotwierdzona':'PLN')}. ${escapeHtml(product.ovokoStatus || "")}</p>${product.ovokoError && !(window.ListingStatus?.waiting(product)) ? `<p class="publish-error">${escapeHtml(product.ovokoError)}</p>` : ""}` : ""}
        </div>
        <div class="product-price">
          <div class="product-card-tools">
            ${window.ListingStatus?.refreshButton(product)||""}
            ${!product.allegroOfferId&&!product.ovokoNativeStarted&&!product.ovokoResult?.done?`<button class="edit-button" type="button" data-product-id="${escapeHtml(product.id)}" aria-label="Popraw szkic" title="Popraw szkic" ${publishingProducts.has(product.id)?"disabled":""}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5 4 4M4 20l5-1L20 8a2.8 2.8 0 0 0-4-4L5 15z"/></svg></button>`:""}
            <button class="remove-product-button" type="button" data-remove-product-id="${escapeHtml(product.id)}" aria-label="Usuń z listy" title="Usuń tylko z listy Wystawiacza, nie z portali" ${batchPublishing || publishingProducts.has(product.id) ? "disabled" : ""}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg></button>
          </div>
          <label>Allegro PLN
            <input class="product-price-input" type="number" min="0" step="0.01" value="${escapeHtml(product.price)}" data-product-id="${escapeHtml(product.id)}" aria-label="Cena Allegro" ${product.allegroOfferId || product.ovokoNativeStarted || publishingProducts.has(product.id) ? "disabled" : ""} />
            ${window.ListingStatus?.inline(product,"Allegro")||""}
          </label>
          <label class="product-ovoko-price">Ovoko ${escapeHtml(Object.hasOwn(product.ovokoListing||{},"currency")?product.ovokoListing.currency||"":"PLN")}<input class="product-ovoko-price-input" type="number" min="0.01" step="0.01" placeholder="—" value="${escapeHtml(product.ovokoListing?.price||"")}" data-product-id="${escapeHtml(product.id)}" aria-label="Cena Ovoko" ${product.ovokoNativeStarted||product.ovokoResult?.done||publishingProducts.has(product.id)?"disabled":""}>${window.ListingStatus?.inline(product,"Ovoko")||""}</label>
        </div>
        <div class="product-row-actions">
          ${product.allegroOfferId?`<button type="button" data-edit-allegro-id="${escapeHtml(product.id)}">Edytuj Allegro</button>`:!product.ovokoNativeStarted?`<button class="publish-button" type="button" aria-label="Wystaw Allegro" title="Wystaw Allegro" data-publish-product-id="${escapeHtml(product.id)}" ${publishingProducts.has(product.id)?"disabled":""}>Allegro</button>`:""}
          ${!product.allegroOfferId&&!product.ovokoNativeStarted&&!product.ovokoResult?.done?`<button class="publish-both-button" type="button" data-ovoko-target="both" data-ovoko-product-id="${escapeHtml(product.id)}" ${publishingProducts.has(product.id)?"disabled":""}>Na obu</button>`:""}
          ${product.ovokoResult?.done&&product.ovokoResult?.partId?`<button class="ovoko-button" type="button" data-edit-ovoko-id="${escapeHtml(product.id)}">Edytuj Ovoko</button>`:!product.ovokoResult?.done?`<button class="ovoko-button" type="button" aria-label="${product.ovokoNativeStarted?"Ponow Ovoko":"Wystaw Ovoko"}" title="${product.ovokoNativeStarted?"Ponow Ovoko":"Wystaw Ovoko"}" data-ovoko-target="ovoko" data-ovoko-product-id="${escapeHtml(product.id)}" ${publishingProducts.has(product.id)?"disabled":""}>${product.ovokoNativeStarted?"Ponow Ovoko":"Ovoko"}</button>`:""}
          ${!product.ovokoResult?.done&&product.ovokoError&&!product.ovokoPendingActivation&&!product.ovokoNativeStarted?`<button class="ovoko-button" type="button" data-edit-ovoko-product-id="${escapeHtml(product.id)}" ${publishingProducts.has(product.id)?"disabled":""}>Uzupelnij Ovoko</button>`:""}
        </div>
      </article>
    `)
    ;
  const ids=new Set(state.products.map(product=>product.id));
  for(const [id,entry] of productRenderCache)if(!ids.has(id)){entry.node.remove();productRenderCache.delete(id);}
  for(let index=0;index<cards.length;index++){
    const id=state.products[index].id,html=cards[index],old=productRenderCache.get(id);
    let node=old?.node;
    if(!node||old.html!==html){const template=document.createElement('template');template.innerHTML=html;node=template.content.firstElementChild;if(old?.node.parentNode===productList)old.node.replaceWith(node);productRenderCache.set(id,{html,node});}
    if(productList.children[index]!==node)productList.insertBefore(node,productList.children[index]||null);
  }
  const fresh=selector=>[...productList.querySelectorAll(selector)].filter(node=>!node.closest('.product-card')?.dataset.eventsBound);
  fresh(".publish-button").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      publishProduct(button.dataset.publishProductId,"allegro");
    });
  });
  fresh("[data-edit-ovoko-product-id]").forEach(button => {
    button.addEventListener("click", event => {
      event.stopPropagation();
      const product=state.products.find(item=>item.id===button.dataset.editOvokoProductId);
      if(product&&!publishingProducts.has(product.id))window.ListingOvoko?.editPublished(product,renderProducts);
    });
  });
  fresh("[data-ovoko-target]").forEach(button=>button.addEventListener("click",event=>{event.stopPropagation();publishProduct(button.dataset.ovokoProductId,button.dataset.ovokoTarget);}));
  fresh("[data-select-product-id]").forEach(input => {
    input.closest("label").addEventListener("click", event => event.stopPropagation());
    input.addEventListener("change", () => {
      if (input.checked) selectedProductIds.add(input.dataset.selectProductId);
      else selectedProductIds.delete(input.dataset.selectProductId);
      renderBatchToolbar();
    });
  });
  fresh(".edit-button").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      editProduct(button.dataset.productId);
    });
  });
  fresh("[data-edit-allegro-id]").forEach(button=>button.addEventListener("click",event=>{event.stopPropagation();openPublishedOffer(state.products.find(item=>item.id===button.dataset.editAllegroId));}));
  fresh("[data-edit-ovoko-id]").forEach(button=>button.addEventListener("click",event=>{event.stopPropagation();window.ListingOvoko.openEditor(state.products.find(item=>item.id===button.dataset.editOvokoId));}));
  fresh(".remove-product-button").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      removeProduct(button.dataset.removeProductId);
    });
  });
  fresh(".product-price-input").forEach((input) => {
    input.addEventListener("click", (event) => event.stopPropagation());
    input.addEventListener("change", () => {
      const product = state.products.find((item) => item.id === input.dataset.productId);
      if (!product) return;
      if(publishingProducts.has(product.id))return;
      product.price = input.value;
      if(activeProductId===product.id){priceInput.value=input.value;window.ListingOvoko?.syncPrice();updateSummary();}
      if(window.ListingOvoko?.connected?.()&&!product.ovokoNativeStarted&&!product.ovokoResult?.partId&&!product.ovokoResult?.done&&product.ovokoListing?.priceSource==='allegro'&&(!Object.hasOwn(product.ovokoListing,'currency')||product.ovokoListing.currency==='PLN')){
        product.ovokoListing.price=input.value;
        const ovokoInput=input.closest('.product-card')?.querySelector('.product-ovoko-price-input');if(ovokoInput)ovokoInput.value=input.value;
      }
      document.dispatchEvent(new Event("wystawiacz-session-change"));
      showToast("Cena zapisana w sesji.");
    });
  });
  fresh(".product-ovoko-price-input").forEach(input=>{
    input.addEventListener("click",event=>event.stopPropagation());
    input.addEventListener("change",()=>{
      const product=state.products.find(item=>item.id===input.dataset.productId);
      if(!product||product.ovokoNativeStarted||product.ovokoResult?.done||publishingProducts.has(product.id))return;
      if(input.value!==""&&(!input.validity.valid||!Number.isFinite(Number(input.value))||Number(input.value)<=0)){input.value=product.ovokoListing?.price||"";showToast("Wpisz poprawna cene Ovoko, wieksza od zera.");return;}
      product.ovokoListing={...(product.ovokoListing||{}),price:input.value,priceSource:'manual'};
      if(activeProductId===product.id){const field=document.getElementById("listingOvokoPrice");if(field){field.value=input.value;field.dispatchEvent(new Event("input",{bubbles:true}));}}
      document.dispatchEvent(new Event("wystawiacz-session-change"));showToast("Cena Ovoko zapisana w szkicu.");
    });
  });
  fresh(".product-card").forEach((card) => {
    card.addEventListener("click", () => editProduct(card.dataset.productId));
    card.dataset.eventsBound='true';
  });
  updateProductNavigation();
  window.WorkspaceThumbnails?.bind(productList);
  document.dispatchEvent(new Event("wystawiacz-products-rendered"));
}

function removeProduct(id) {
  const index = state.products.findIndex(product => product.id === id);
  if (index < 0) return false;
  if (batchPublishing || publishingProducts.has(id)) {
    showToast("Poczekaj na zakonczenie wystawiania przed usunieciem pozycji.");
    return false;
  }
  const product = state.products[index];
  if (!window.confirm(`Usunąć z listy: ${product.title}?\nTo nie usuwa ani nie kończy aukcji na Allegro.`)) return false;
  state.products.splice(index, 1);
  selectedProductIds.delete(id);
  if (activeProductId === id) resetForm();
  renderProducts();
  document.dispatchEvent(new Event("wystawiacz-session-change"));
  showToast("Usunieto pozycje z listy Wystawiacza.");
  return true;
}

function removeProductsFromList(ids) {
  const removing = new Set(ids);
  const count = state.products.filter(product => removing.has(product.id)).length;
  if (!count) return false;
  if (batchPublishing || publishingProducts.size) { showToast("Poczekaj na zakonczenie wystawiania."); return false; }
  if (!window.confirm(`Usunac z listy Wystawiacza ${count} pozycji?\nTo NIE usuwa ani nie konczy aukcji na Allegro. Zdjecia w folderze pozostana.`)) return false;
  state.products = state.products.filter(product => !removing.has(product.id));
  for (const id of removing) selectedProductIds.delete(id);
  if (removing.has(activeProductId)) resetForm();
  renderProducts();
  document.dispatchEvent(new Event("wystawiacz-session-change"));
  showToast(`Usunieto z listy: ${count}.`);
  return true;
}

function finishProductEntry(productId = activeProductId) {
  if (afterProductMode === "next") {
    const index = state.products.findIndex(product => product.id === productId), next = index >= 0 ? state.products[index + 1] : null;
    if (next) editProduct(next.id);
    else { resetForm(); showToast("To byla ostatnia oferta na liscie. Otworzono czysty formularz."); }
  } else if (afterProductMode === "keep") {
    activeProductId = "";
    state.appendedPartNumber = partNumber.value.trim() || state.appendedPartNumber;
    partNumber.value = "";
    updatePartNumberHint();
    state.selectedPhotos = [];
    state.selectedPhotoNames = [];
    addButton.textContent = "Dodaj do listy";
    renderPhotos();
    updateProductNavigation();
  } else resetForm();
  document.querySelector(".photos-card")?.scrollIntoView({ behavior: "smooth", block: "start" });
  document.dispatchEvent(new Event("wystawiacz-session-change"));
}

function getShippingSelection() {
  const id = state.shippingRatesLoaded ? shippingRateInput.value : pendingShippingRateId || shippingRateInput.value;
  const rate = state.shippingRates.find(rate => rate.id === id);
  const product = state.products.find(product => product.id === activeProductId);
  return { shippingRateId: id, shippingRateName: rate ? fixEncoding(rate.name) : product?.shippingRateId === id ? product.shippingRateName || "" : "", shippingRateExplicit };
}
function preferredShippingRate(current = "", preferCurrent = false) {
  let saved = lastShippingRateId;
  try { saved = window.BetaStorage.getItem("wystawiacz-last-shipping-rate") || saved; } catch {}
  const rates = state.shippingRates;
  const first = preferCurrent ? current : saved, second = preferCurrent ? saved : current;
  return rates.find(rate => rate.id === first) || rates.find(rate => rate.id === second)
    || rates.find(rate => !isAllegroShippingRate(rate)) || rates[0];
}
function restoreShippingPreference(current = "", preferCurrent = false) {
  if (!state.shippingRatesLoaded && !state.shippingRates.length) { pendingShippingRateId = current; return; }
  const choice = preferredShippingRate(current, preferCurrent);
  shippingRateInput.value = choice?.id || "";
  pendingShippingRateId = "";
}

function resetForm() {
  invoiceOptions.reset();
  window.PublishedForm?.reset();
  ownOffers.clear();
  catalogLink.restore(null);
  state.selectedPhotos = [];
  state.selectedPhotoNames = [];
  partNumber.value = "";
  titleInput.value = "";
  titleEditor.refresh();
  categoryInput.innerHTML = '<option value="">Wykryjemy z tytułu</option>';
  categorySearchInput.value = "";
  categoryStatus.textContent = state.allegroConnected ? "Wpisz tytuł, aby pobrać kategorię z Allegro" : "Lokalna podpowiedź";
  state.categoryId = "";
  state.requiredParameters = [];
  state.parameterValues = {};
  state.automaticManufacturerValues = {};
  parametersPanel.classList.add("hidden");
  parametersStatus.textContent = "";
  parametersGrid.innerHTML = "";
  state.appendedPartNumber = "";
  state.selectedVehicleId = "";
  state.quickVehicle = null;
  state.descriptionText = "";
  state.descriptionFullLayout = false;
  state.descriptionVehicleFull = "";
  state.vehicleDescriptionBlock = null;
  state.sourceVehicleTitle = "";
  state.descriptionManuallyEdited = false;
  descriptionTextInput.value = "";
  categoryLocked = false;
  categorySelection = { mode: "auto", query: "" }; categoryLookupVersion++; categoryDetailsVersion++;
  delete categoryInput.dataset.edited;
  priceInput.value = "";
  stockInput.value = "1";
  stockUnitInput.value = "UNIT";
  marketedBeforeGpsrInput.checked = true;
  gpsrDetails.open = false;
  responsibleProducerInput.value = "";
  responsiblePersonInput.value = "";
  safetyInformationInput.value = "";
  shippingRateExplicit = false;
  restoreShippingPreference(shippingRateInput.value);
  renderShippingRateButtons();
  renderAfterSalesInputs();
  suggestionPanel.classList.add("hidden");
  summaryCard.classList.add("hidden");
  activeProductId = "";
  addButton.textContent = "Dodaj do listy";
  updateProductNavigation();
  renderPhotos();
  renderVehicleButtons();
  window.ListingOvoko?.restore(null);
}

function detectProductDetails() {
  const searchText = titleInput.value.toLowerCase();
  const detectedCategory = findMatchingCategory(searchText);

  applyAutomaticParameterValues(getPreferredManufacturer());
  if (!state.categoryId && !categoryLocked && (!categoryInput.dataset.edited || !categoryInput.value)) {
    setLocalCategorySuggestion(detectedCategory);
    state.categoryId = "";
    categoryStatus.textContent = state.allegroConnected
      ? "Lokalna podpowiedź. Czekamy na odpowiedź Allegro..."
      : "Lokalna podpowiedź. Połącz konto, aby pobrać prawdziwą kategorię Allegro.";
  }
}

function scheduleAllegroCategoryLookup() {
  clearTimeout(categoryLookupTimer);
  categoryLookupVersion++;
  if (categoryLocked || window.BetaAIFilling || !state.allegroConnected || titleInput.value.trim().length < 3) return;
  categoryLookupTimer = setTimeout(() => loadAllegroCategory(titleInput.value.trim()), 800);
}

async function loadAllegroCategory(phrase, options = {}) {
  const title = phrase || titleInput.value.trim();
  if (!state.allegroConnected || title.length < 3 || categoryLocked && state.categoryId && !options.manual) return;
  clearTimeout(categoryLookupTimer);
  const version = ++categoryLookupVersion, productId = activeProductId;
  const current = () => version === categoryLookupVersion && productId === activeProductId;

  categoryStatus.textContent = "Pobieramy kategorię z Allegro...";
  try {
    const result = await apiRequest(`/api/matching-categories?name=${encodeURIComponent(title)}`);
    if (!current()) return;
    const matchingCategories = result.matchingCategories || [];
    if (!matchingCategories.length) {
      state.categoryId = "";
      categoryStatus.textContent = "Allegro nie zwróciło pasującej kategorii. Możesz wpisać ją ręcznie.";
      return;
    }
    categoryInput.innerHTML = matchingCategories
      .map((category, index) => `<option value="${escapeHtml(category.id)}">${index === 0 ? "Sugestia: " : ""}${escapeHtml(fixEncoding(category.name))}</option>`)
      .join("");
    state.categoryId = matchingCategories[0].id;
    categoryInput.value = state.categoryId;
    categoryLocked = options.manual === true;
    categorySelection = { mode: categoryLocked ? "manual" : "auto", query: title };
    categoryStatus.textContent = `${matchingCategories.length} kategorii z Allegro · wybierz właściwą z listy`;
    enrichCategoryOptionsWithPaths(matchingCategories);
    await loadCategoryDetails(state.categoryId);
  } catch (error) {
    if (!current()) return;
    state.categoryId = "";
    categoryStatus.textContent = `Nie udało się pobrać kategorii z Allegro: ${error.message}`;
  }
}

async function enrichCategoryOptionsWithPaths(categories) {
  await Promise.all(categories.map(async (category, index) => {
    try {
      const result = await apiRequest(`/api/category-path?id=${encodeURIComponent(category.id)}`);
      const path = (result.categories || []).map((item) => fixEncoding(item.name)).join(" > ");
      const option = [...categoryInput.options].find((item) => item.value === category.id);
      if (option && path) option.textContent = `${index === 0 ? "Sugestia: " : ""}${path}`;
    } catch {}
  }));
}

async function loadCategoryLevel(parentId = "") {
  if (!state.allegroConnected) {
    categoryStatus.textContent = "Najpierw połącz konto Allegro.";
    return;
  }

  categoryBrowserList.innerHTML = "Pobieramy kategorie...";
  try {
    const suffix = parentId ? `?parentId=${encodeURIComponent(parentId)}` : "";
    const result = await apiRequest(`/api/categories${suffix}`);
    categoryBackButton.classList.toggle("hidden", categoryParents.length === 0);
    categoryBrowserList.innerHTML = result.categories
      .map((category) => `
        <button class="category-option" type="button"
          data-category-id="${escapeHtml(category.id)}"
          data-category-name="${escapeHtml(fixEncoding(category.name))}"
          data-category-leaf="${category.leaf}">
          ${escapeHtml(fixEncoding(category.name))}${category.leaf ? "" : " ›"}
        </button>
      `)
      .join("");
    categoryBrowserList.querySelectorAll(".category-option").forEach((button) => {
      button.addEventListener("click", () => {
        if (button.dataset.categoryLeaf === "true") {
          selectCategory(button.dataset.categoryId, button.dataset.categoryName);
          categoryBrowser.classList.add("hidden");
          return;
        }
        categoryParents.push(button.dataset.categoryId);
        loadCategoryLevel(button.dataset.categoryId);
      });
    });
  } catch (error) {
    categoryBrowserList.textContent = error.message;
  }
}

function selectCategory(id, name) {
  clearTimeout(categoryLookupTimer); categoryLookupVersion++;
  categoryInput.innerHTML = `<option value="${escapeHtml(id)}">${escapeHtml(name)}</option>`;
  categoryInput.value = id;
  state.categoryId = id;
  categoryLocked = true;
  categorySelection = { mode: "manual", query: "" };
  categoryStatus.textContent = `Wybrana kategoria Allegro · ID: ${id}`;
  loadCategoryDetails(id);
}

async function loadCategoryDetails(id) {
  if (!id || !state.allegroConnected) return;
  const version = ++categoryDetailsVersion, productId = activeProductId;
  const current = () => version === categoryDetailsVersion && productId === activeProductId && state.categoryId === id;
  let path = "";
  try {
    const pathResult = await apiRequest(`/api/category-path?id=${encodeURIComponent(id)}`);
    if (!current()) return;
    path = (pathResult.categories || []).map((category) => fixEncoding(category.name)).join(" > ");
    const option = categoryInput.options[categoryInput.selectedIndex];
    if (option && path) option.textContent = path;
    categoryStatus.textContent = `${path || "Wybrana kategoria"} · ID: ${id}`;
  } catch (error) {
    if (!current()) return;
    categoryStatus.textContent = `Wybrana kategoria · ID: ${id}. Nie udało się pobrać ścieżki: ${error.message}`;
  }

  parametersPanel.classList.remove("hidden");
  parametersStatus.textContent = "Pobieramy parametry obowiązkowe...";
  parametersGrid.innerHTML = "";
  try {
    const parameterResult = await apiRequest(`/api/category-parameters/${encodeURIComponent(id)}`);
    if (!current()) return;
    state.requiredParameters = (parameterResult.parameters || []).filter((parameter) => {
      const name = normalizeText(parameter.name);
      return parameter.required
        || parameter.requiredForProduct
        || parameter.requiredIf
        || isManufacturerParameter(name)
        || isCatalogNumberParameter(name)
        || isConditionParameter(name)
        || isCarTypeParameter(name)
        || isInstallationSideParameter(name)
        || name.includes("liczba sztuk")
        || name.includes("liczba elementow");
    });
    const includedIds = new Set(state.requiredParameters.map((parameter) => parameter.id));
    for (let index = 0; index < state.requiredParameters.length; index++) {
      const parameter = state.requiredParameters[index];
      const dependencyIds = [parameter.options?.dependsOnParameterId, ...[parameter.requiredIf, parameter.displayedIf].flatMap((condition) => [...(condition?.parametersWithValue || []), ...(condition?.parametersWithoutValue || [])].map((item) => item.id))];
      dependencyIds.filter(Boolean).forEach((id) => {
        const dependency = (parameterResult.parameters || []).find((item) => item.id === id);
        if (dependency && !includedIds.has(id)) {
          includedIds.add(id);
          state.requiredParameters.push(dependency);
        }
      });
    }
    addManufacturerOptionsFromParameters();
    applyAutomaticParameterValues(getPreferredManufacturer());
    renderRequiredParameters();
    if (!state.requiredParameters.length) {
      parametersPanel.classList.remove("hidden");
      parametersStatus.textContent = "Allegro nie zwróciło obowiązkowych parametrów dla tej kategorii.";
    }
  } catch (error) {
    if (!current()) return;
    state.requiredParameters = [];
    parametersPanel.classList.remove("hidden");
    parametersStatus.textContent = `Nie udało się pobrać parametrów: ${error.message}`;
    parametersGrid.innerHTML = "";
  }
}

function renderRequiredParameters() {
  parametersPanel.classList.remove("hidden");
  parametersStatus.textContent = state.requiredParameters.length
    ? `${state.requiredParameters.length} pól obowiązkowych i automatycznie uzupełnianych`
    : "";
  parametersGrid.innerHTML = state.requiredParameters.map((parameter) => {
    const value = state.parameterValues[parameter.id] ?? "";
    const dependency = parameter.requiredIf ? " · warunkowo wymagany" : parameter.options?.dependsOnParameterId ? " · zależny" : "";
    const normalizedName = normalizeText(parameter.name);
    const detectedBrand = getPreferredManufacturer();
    const selectedValues = Array.isArray(value) ? value : value ? [value] : [];
    const manufacturerHint = isManufacturerParameter(normalizedName) && detectedBrand && !selectedValues.length
      ? `<small>Nie znaleziono marki OE „${escapeHtml(detectedBrand)}” w słowniku Allegro. Wybierz ręcznie.</small>`
      : "";
    const installationSide = isInstallationSideParameter(normalizedName) ? detectInstallationSideFromTitle() : null;
    const installationHint = isInstallationSideParameter(normalizedName)
      ? `<small>${installationSide
          ? `Wykryto z tytułu: ${escapeHtml(installationSide.label)}${selectedValues.length ? "" : ". Brak zgodnej opcji w słowniku Allegro."}`
          : "Nie wykryto strony zabudowy w tytule."}</small>`
      : "";
    if (parameter.type === "dictionary" && parameter.dictionary?.length) {
      const isMultiple = parameter.restrictions?.multipleChoices === true;
      const useCompactSingleSelect = isMultiple && isCarTypeParameter(normalizedName);
      return `
        <label class="parameter-field">
          <span>${escapeHtml(fixEncoding(parameter.name))}${dependency}</span>
          <select data-parameter-id="${escapeHtml(parameter.id)}" ${isMultiple && !useCompactSingleSelect ? "multiple" : ""} ${useCompactSingleSelect ? 'data-compact-multiple="true"' : ""}>
            <option value="">Wybierz</option>
            ${parameter.dictionary.map((item) => `<option value="${escapeHtml(item.id)}" ${selectedValues.includes(item.id) ? "selected" : ""}>${escapeHtml(fixEncoding(item.value))}</option>`).join("")}
          </select>
          ${manufacturerHint}
          ${installationHint}
        </label>`;
    }
    return `
      <label class="parameter-field">
        <span>${escapeHtml(fixEncoding(parameter.name))}${dependency}</span>
        <input data-parameter-id="${escapeHtml(parameter.id)}" type="text" value="${escapeHtml(value)}" />
      </label>`;
  }).join("");
  parametersGrid.querySelectorAll("[data-parameter-id]").forEach((input) => {
    input.addEventListener("change", () => {
      delete state.automaticManufacturerValues?.[input.dataset.parameterId];
      state.parameterValues[input.dataset.parameterId] = input.multiple
        ? [...input.selectedOptions].map((option) => option.value).filter(Boolean)
        : input.dataset.compactMultiple === "true" ? (input.value ? [input.value] : []) : input.value;
    });
  });
}

function syncRenderedParameterValues() {
  parametersGrid.querySelectorAll("[data-parameter-id]").forEach((input) => {
    const value = state.parameterValues[input.dataset.parameterId] || "";
    if (input.multiple) {
      const selectedValues = Array.isArray(value) ? value : value ? [value] : [];
      [...input.options].forEach((option) => { option.selected = selectedValues.includes(option.value); });
    } else if (input.dataset.compactMultiple === "true") {
      const selectedValues = Array.isArray(value) ? value : value ? [value] : [];
      input.value = selectedValues[0] || "";
    } else if (input.value !== value) {
      input.value = value;
    }
  });
}

function applyAutomaticParameterValues(detectedBrand = getPreferredManufacturer()) {
  state.automaticManufacturerValues ||= {};
  state.requiredParameters.forEach((parameter) => {
    const normalizedName = normalizeText(parameter.name);
    if (isManufacturerParameter(normalizedName) && detectedBrand && (!state.parameterValues[parameter.id] || state.parameterValues[parameter.id] === state.automaticManufacturerValues[parameter.id])) {
      const manufacturerValue = findDictionaryValueId(parameter, detectedBrand)
        || (parameter.type === "dictionary" ? "" : detectedBrand);
      state.parameterValues[parameter.id] = manufacturerValue;
      state.automaticManufacturerValues[parameter.id] = manufacturerValue;
    }
    if (isCatalogNumberParameter(normalizedName)) {
      const value = isOriginalCatalogNumberParameter(normalizedName)
        ? partNumber.value.trim()
        : window.CatalogNumberOptions ? window.CatalogNumberOptions.value(partNumber.value, titleInput.value) : titleInput.value.trim();
      if (value !== null) state.parameterValues[parameter.id] = value;
    }
    if (isConditionParameter(normalizedName) && !state.parameterValues[parameter.id]) {
      state.parameterValues[parameter.id] = findDictionaryValueId(parameter, "Używany") || "Używany";
    }
    if (isCarTypeParameter(normalizedName)) {
      const carTypeValue = findDictionaryValueId(parameter, "Samochody osobowe")
        || findDictionaryValueId(parameter, "Samochód osobowy")
        || findDictionaryValueId(parameter, "Osobowe")
        || (parameter.type === "dictionary" ? "" : "Samochody osobowe");
      state.parameterValues[parameter.id] = parameter.restrictions?.multipleChoices && carTypeValue
        ? [carTypeValue]
        : carTypeValue;
    }
    if (isInstallationSideParameter(normalizedName)) {
      const installationSide = detectInstallationSideFromTitle();
      if (installationSide) {
        const sideValue = findInstallationSideValue(parameter, installationSide);
        state.parameterValues[parameter.id] = sideValue
          || (parameter.type === "dictionary" ? (parameter.restrictions?.multipleChoices ? [] : "") : installationSide.label);
      }
    }
  });
}

function detectBrandFromTitle() {
  return findMatchingBrand(titleInput.value.toLowerCase())?.brand || "";
}

function getSelectedVehicle() {
  return state.quickVehicle?.id===state.selectedVehicleId ? state.quickVehicle : state.vehicles.find((item) => item.id === state.selectedVehicleId) || null;
}

function getPreferredManufacturer() {
  return getSelectedVehicle()?.manufacturer || detectBrandFromTitle();
}

function findDictionaryValueId(parameter, expectedValue) {
  const expected = normalizeText(expectedValue);
  const values = parameter.dictionary || [];
  return values.find((item) => normalizeText(item.value) === expected)?.id
    || values.find((item) => {
      const value = normalizeText(item.value);
      return value === `${expected} oe`
        || value === `oe ${expected}`
        || value === `${expected} oryginalne`
        || value === `oryginalne ${expected}`;
    })?.id
    || "";
}

function isManufacturerParameter(name) {
  return name.includes("producent") || name === "marka";
}

function isCatalogNumberParameter(name) {
  return name.includes("numer katalogowy") || name.includes("numer czesci");
}

document.addEventListener("catalog-number-options-change", () => {
  state.requiredParameters.forEach((parameter) => {
    const name = normalizeText(parameter.name);
    if (!isCatalogNumberParameter(name) || isOriginalCatalogNumberParameter(name)) return;
    const value = window.CatalogNumberOptions.value(partNumber.value, titleInput.value);
    if (value !== null) state.parameterValues[parameter.id] = value;
  });
  syncRenderedParameterValues();
});

function isOriginalCatalogNumberParameter(name) {
  return name.includes("oryginalu") || name.includes("oryginalny") || name.includes("oe");
}

function isConditionParameter(name) {
  return name === "stan" || name.includes("stan produktu");
}

function isPreGsprParameter(name) {
  return (name.includes("13.12.2024") || name.includes("13 grudnia 2024"))
    && (name.includes("obrot") || name.includes("rynku") || name.includes("ue") || name.includes("unii europejskiej"));
}

function findPositiveParameterValue(parameter) {
  if (parameter.type === "dictionary") {
    return findDictionaryValueId(parameter, "Tak")
      || findDictionaryValueId(parameter, "Yes")
      || parameter.dictionary?.[0]?.id
      || "";
  }
  return "true";
}

function isCarTypeParameter(name) {
  return name.includes("typ samochodu")
    || name.includes("rodzaj samochodu")
    || name.includes("typ pojazdu")
    || name.includes("rodzaj pojazdu")
    || name === "przeznaczenie";
}

function isInstallationSideParameter(name) {
  return name.includes("strona")
    || name.includes("zabudow")
    || name.includes("montaz")
    || name.includes("umiejscow");
}

function detectInstallationSideFromTitle() {
  const title = ` ${normalizeText(titleInput.value)} `;
  const left = /\b(lewy|lewa|lewe|lewej|lewostronny|lewostronna)\b/.test(title);
  const right = /\b(prawy|prawa|prawe|prawej|prawostronny|prawostronna)\b/.test(title);
  const front = /\b(przod|przedni|przednia|przednie|przodu)\b/.test(title);
  const rear = /\b(tyl|tylny|tylna|tylne|tylu)\b/.test(title);

  if ((left && right) || (front && rear)) return null;
  if (front && left) return { label: "Przód lewa", parts: ["Przód", "Lewa"], variants: ["Przód - lewa strona", "Przód lewy", "Lewy przód", "Przednia lewa", "Lewy przedni", "Z przodu po lewej"] };
  if (front && right) return { label: "Przód prawa", parts: ["Przód", "Prawa"], variants: ["Przód - prawa strona", "Przód prawy", "Prawy przód", "Przednia prawa", "Prawy przedni", "Z przodu po prawej"] };
  if (rear && left) return { label: "Tył lewa", parts: ["Tył", "Lewa"], variants: ["Tył - lewa strona", "Tył lewy", "Lewy tył", "Tylna lewa", "Lewy tylny", "Z tyłu po lewej"] };
  if (rear && right) return { label: "Tył prawa", parts: ["Tył", "Prawa"], variants: ["Tył - prawa strona", "Tył prawy", "Prawy tył", "Tylna prawa", "Prawy tylny", "Z tyłu po prawej"] };
  if (left) return { label: "Lewa", parts: ["Lewa"], variants: ["Lewa", "Lewy", "Lewa strona"] };
  if (right) return { label: "Prawa", parts: ["Prawa"], variants: ["Prawa", "Prawy", "Prawa strona"] };
  if (front) return { label: "Przód", parts: ["Przód"], variants: ["Przód", "Przednia", "Z przodu"] };
  if (rear) return { label: "Tył", parts: ["Tył"], variants: ["Tył", "Tylna", "Z tyłu"] };
  return null;
}

function findInstallationSideValue(parameter, installationSide) {
  const targetParts = installationSide.parts.map(classifyInstallationSidePart);
  if (parameter.restrictions?.multipleChoices) {
    const ids = targetParts
      .map((part) => parameter.dictionary?.find((item) => classifyInstallationSideOption(item.value).includes(part))?.id)
      .filter(Boolean);
    if (ids.length) return [...new Set(ids)];
  }
  const semanticMatch = parameter.dictionary?.find((item) => {
    const optionParts = classifyInstallationSideOption(item.value);
    return targetParts.length === optionParts.length && targetParts.every((part) => optionParts.includes(part));
  });
  if (semanticMatch) return semanticMatch.id;
  for (const variant of installationSide.variants) {
    const id = findDictionaryValueId(parameter, variant);
    if (id) return id;
  }
  return "";
}

function classifyInstallationSidePart(value) {
  const normalized = normalizeText(value);
  if (/\b(lewy|lewa|lewe|lewostronny|lewostronna|lewej)\b/.test(normalized)) return "left";
  if (/\b(prawy|prawa|prawe|prawostronny|prawostronna|prawej)\b/.test(normalized)) return "right";
  if (/\b(przod|przedni|przednia|przednie|przodu)\b/.test(normalized)) return "front";
  if (/\b(tyl|tylny|tylna|tylne|tylu)\b/.test(normalized)) return "rear";
  return normalized;
}

function classifyInstallationSideOption(value) {
  const normalized = normalizeText(value);
  return ["left", "right", "front", "rear"].filter((part) => {
    if (part === "left") return /\b(lewy|lewa|lewe|lewostronny|lewostronna|lewej)\b/.test(normalized);
    if (part === "right") return /\b(prawy|prawa|prawe|prawostronny|prawostronna|prawej)\b/.test(normalized);
    if (part === "front") return /\b(przod|przedni|przednia|przednie|przodu)\b/.test(normalized);
    return /\b(tyl|tylny|tylna|tylne|tylu)\b/.test(normalized);
  });
}

function installationSidePartVariants(part) {
  const normalized = normalizeText(part);
  if (normalized === "lewa") return ["Lewa", "Lewy", "Lewe", "Lewa strona", "Po lewej"];
  if (normalized === "prawa") return ["Prawa", "Prawy", "Prawe", "Prawa strona", "Po prawej"];
  if (normalized === "przod") return ["Przód", "Przedni", "Przednia", "Przednie", "Z przodu"];
  if (normalized === "tyl") return ["Tył", "Tylny", "Tylna", "Tylne", "Z tyłu"];
  return [part];
}

function findDictionaryValueByVariants(parameter, variants) {
  for (const variant of variants) {
    const id = findDictionaryValueId(parameter, variant);
    if (id) return id;
  }
  return "";
}

function normalizeText(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ł/g, "l");
}

function setLocalCategorySuggestion(category) {
  if (!category || state.allegroConnected) return;
  categoryInput.innerHTML = `<option value="" data-source="local">Lokalna sugestia: ${escapeHtml(category)}</option>`;
  state.categoryId = "";
}

function appendPartNumberToTitle() {
  const number = partNumber.value.trim();
  let title = titleInput.value.trim();
  if (!number || !title) return;
  if (state.appendedPartNumber) {
    title = title.replace(new RegExp(`\\s*${escapeRegExp(state.appendedPartNumber)}\\s*$`, "i"), "");
  }
  const titleWithoutRepeatedNumber = title.replace(new RegExp(`\\s*${escapeRegExp(number)}\\s*$`, "i"), "");
  titleInput.value = `${titleWithoutRepeatedNumber} ${number}`;
  state.appendedPartNumber = number;
  suggestionPanel.classList.remove("hidden");
  summaryCard.classList.remove("hidden");
  updateSummary();
  scheduleAllegroCategoryLookup();
}

function fixEncoding(value) {
  if (!/[ÃÅÄ]/.test(value)) return value;
  try {
    return decodeURIComponent(escape(value));
  } catch {
    return value;
  }
}

async function checkConnectionStatus() {
  try {
    const result = await apiRequest("/api/health");
    if (!compatibleServerBuilds.includes(result.build)) {
      connectionDescription.textContent = "Wersja serwera nie pasuje do Wystawiacza. Odśwież stronę lub zgłoś problem administratorowi.";
      return;
    }
    if (!result.connected) return;
    state.allegroConnected = true;
    ownOffers.refresh(true);
    connectionTitle.textContent = "Konto Allegro połączone";
    connectionDescription.textContent = `Konto Allegro połączone${result.sellerId ? ` · ID sprzedawcy: ${result.sellerId}` : ""}. Kategorie i szablony pobieramy bezpośrednio z Allegro.`;
    connectButton.textContent = "Połączono";
    connectButton.disabled = true;
    disconnectButton.classList.remove("hidden");
    await refreshConnectedAccountInfo();
    await loadShippingRates();
    await loadAfterSalesServices();
    await loadComplianceData();
  } catch (error) {
    connectionDescription.textContent = error.message;
  }
}

async function refreshConnectedAccountInfo() {
  try {
    const account = await apiRequest("/api/me");
    state.catalogNumberOwner = String(account.id || "");
    connectionTitle.textContent = typeof account.login === "string" && account.login
      ? `Połączono z Allegro: ${account.login}`
      : "Konto Allegro połączone";
    const companyName = account.company?.name;
    const accountLabel = companyName
      ? `${account.login} · firma: ${companyName}`
      : `${account.login} · konto prywatne`;
    connectionDescription.textContent = `Połączone konto: ${accountLabel}. ID sprzedawcy: ${account.id}. Kategorie i szablony pobieramy bezpośrednio z Allegro.`;
  } catch {
    connectionTitle.textContent = "Konto Allegro połączone";
    connectionDescription.textContent = "Konto Allegro połączone, ale nie udało się pobrać loginu sprzedawcy.";
  }
}

async function loadShippingRates() {
  try {
    const result = await apiRequest("/api/shipping-rates");
    const selected = pendingShippingRateId || shippingRateInput.value;
    state.shippingRates = result.shippingRates || [];
    state.shippingRatesLoaded = true;
    shippingRateInput.innerHTML = state.shippingRates.length
      ? state.shippingRates.map((rate) => `<option value="${escapeHtml(rate.id)}">${escapeHtml(fixEncoding(rate.name))}</option>`).join("")
      : '<option value="">Brak profili wysyłki</option>';
    restoreShippingPreference(selected, shippingRateExplicit || Boolean(state.products.find(product => product.id === activeProductId)?.allegroOfferId));
  } catch (error) {
    shippingRateInput.innerHTML = `<option value="">Nie udało się pobrać profili</option>`;
    showToast(`Profile wysyłki: ${error.message}`);
  }
  renderShippingRateButtons();
}

function isAllegroShippingRate(rate) {
  return Boolean(rate.features?.isFulfillment || rate.features?.managedByAllegro || /one\s*fulfill?ment/i.test(rate.name || ""));
}

function renderShippingRateButtons() {
  const container = document.getElementById("shippingRateButtons");
  if (!container) return;
  container.replaceChildren();
  for (const [kind, label] of [["own", "Twoje profile"], ["allegro", "Profile Allegro"]]) {
    const group = document.createElement("div"); group.className = "shipping-rate-group"; group.dataset.shippingGroup = kind;
    const heading = document.createElement("strong"); heading.textContent = label; group.append(heading);
    const rates = state.shippingRates.filter(rate => isAllegroShippingRate(rate) === (kind === "allegro"));
    if (!rates.length) { const empty = document.createElement("small"); empty.textContent = state.shippingRates.length ? "Brak profili w tej grupie." : shippingRateInput.options[0]?.textContent || "Brak profili."; group.append(empty); }
    for (const rate of rates) {
      const button = document.createElement("button"); button.type = "button"; button.className = "secondary-button"; button.textContent = fixEncoding(rate.name); button.dataset.shippingRateId = rate.id;
      button.setAttribute("aria-pressed", String(shippingRateInput.value === rate.id));
      button.onclick = () => { shippingRateInput.value = rate.id; shippingRateInput.dispatchEvent(new Event("change", { bubbles: true })); renderShippingRateButtons(); };
      group.append(button);
    }
    container.append(group);
  }
}

async function loadAfterSalesServices() {
  try {
    const [returnPolicies, impliedWarranties, warranties] = await Promise.all([
      apiRequest("/api/return-policies"),
      apiRequest("/api/implied-warranties"),
      apiRequest("/api/warranties")
    ]);
    state.afterSalesServices.returnPolicies = returnPolicies.returnPolicies || returnPolicies.items || [];
    state.afterSalesServices.impliedWarranties = impliedWarranties.impliedWarranties || impliedWarranties.items || [];
    state.afterSalesServices.warranties = warranties.warranties || warranties.items || [];
    renderAfterSalesInputs();
    const returnName = state.afterSalesServices.returnPolicies[0]?.name || "brak";
    const impliedName = state.afterSalesServices.impliedWarranties[0]?.name || "brak";
    if (!state.afterSalesServices.returnPolicies.length || !state.afterSalesServices.impliedWarranties.length) {
      showToast("Na tym połączonym koncie Allegro API zwraca 0 szablonów zwrotu/reklamacji.");
      return;
    }
    showToast(`Szablony Allegro: zwrot ${returnName}, reklamacja ${impliedName}.`);
  } catch (error) {
    renderAfterSalesInputs();
    showToast(`Szablony zwrotu/reklamacji: ${error.message}`);
  }
}

async function loadComplianceData() {
  try {
    const [producers, persons] = await Promise.all([
      apiRequest("/api/responsible-producers"),
      apiRequest("/api/responsible-persons")
    ]);
    state.compliance.responsibleProducers = producers.responsibleProducers || producers.items || [];
    state.compliance.responsiblePersons = persons.responsiblePersons || persons.items || [];
    renderComplianceInputs();
  } catch (error) {
    state.compliance.responsibleProducers = [];
    state.compliance.responsiblePersons = [];
    renderComplianceInputs();
    complianceStatus.textContent = `Nie udalo sie pobrac danych GPSR: ${error.message}`;
    showToast(`GPSR/producent odpowiedzialny: ${error.message}`);
  }
}

function renderComplianceInputs(product = null) {
  const producerId = product ? product.responsibleProducerId || "" : responsibleProducerInput.value;
  const personId = product ? product.responsiblePersonId || "" : responsiblePersonInput.value;
  responsibleProducerInput.innerHTML = '<option value="">Wybierz producenta z konta Allegro</option>' + state.compliance.responsibleProducers.map((item) => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name || item.producerData?.tradeName || item.id)}</option>`).join("");
  responsiblePersonInput.innerHTML = '<option value="">Nie dotyczy</option>' + state.compliance.responsiblePersons.map((item) => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name || item.id)}</option>`).join("");
  responsibleProducerInput.value = producerId;
  responsiblePersonInput.value = personId;
  complianceStatus.textContent = state.compliance.responsibleProducers.length ? "" : "Dodaj dane producenta na swoim koncie Allegro, potem odswiez aplikacje. Najpierw zapisz sesje, aby nie stracic pracy.";
}

function renderAfterSalesInputs(product = null) {
  renderAfterSalesSelect(returnPolicyInput, state.afterSalesServices.returnPolicies, "Brak szablonu zwrotu");
  renderAfterSalesSelect(impliedWarrantyInput, state.afterSalesServices.impliedWarranties, "Brak szablonu reklamacji");
  renderAfterSalesSelect(warrantyInput, state.afterSalesServices.warranties, "Brak gwarancji", true);
  if (product?.returnPolicyId) returnPolicyInput.value = product.returnPolicyId;
  if (product?.impliedWarrantyId) impliedWarrantyInput.value = product.impliedWarrantyId;
  if (product?.warrantyId) warrantyInput.value = product.warrantyId;
}

function renderAfterSalesSelect(input, items, emptyLabel, allowEmpty = false) {
  const options = [];
  if (allowEmpty || !items.length) options.push(`<option value="">${escapeHtml(emptyLabel)}</option>`);
  options.push(...items.map((item) => `<option value="${escapeHtml(item.id)}">${escapeHtml(fixEncoding(item.name || item.id))}</option>`));
  input.innerHTML = options.join("");
}

function sessionSnapshot() {
  if (activeProductId) saveActiveProductDraft();
  if(!sessionNameInput.value.trim())sessionNameInput.value=window.SessionSeries?.name(window.BetaActiveSession?.id||window.BetaStorage.getItem('shared-manual-session-id')||crypto.randomUUID())||`Sesja ${new Date().toLocaleString('pl-PL')}`;
  const sessionName = sessionNameInput.value.trim();
  const folderLabel = window.BetaStorage.getItem("allegroAssistantPhotoFolder") || "";
  return {
    format: "wystawiacz-beta-session",
    version: 1,
    name: sessionName,
    photoFolderLabel: folderLabel,
    photoRotations: [...state.photoRotations],
    savedAt: new Date().toISOString(),
    vehicles: state.vehicles,
    products: state.products.map(({ image, ...product }) => product),
    draft: (() => { const { image, ...draft } = getFormProduct(activeProductId || "draft"); return draft; })(),
    activeProductId
  };
}

function saveSession() {
  const payload = sessionSnapshot();
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `${toFileName(payload.name)}.wystawiacz-beta.json`;
  link.click();
  URL.revokeObjectURL(link.href);
  showToast("Sesja zapisana do pliku.");
}

async function loadSession() {
  const file = loadSessionInput.files[0];
  if (!file) return;
  try {
    if (file.size > 5 * 1024 * 1024) throw new Error("Sesja przekracza 5 MB.");
    const payload = window.SessionSafety.validate(JSON.parse(await file.text()));
    if (payload.format !== "wystawiacz-beta-session" || !Array.isArray(payload.products)) {
      throw new Error("To nie jest plik sesji programu.");
    }
    await restoreSessionPayload(payload);
    cloudSessions.newSession();
    showToast(`Otworzono sesję: ${payload.name || file.name}`);
  } catch (error) {
    showToast(error.message);
  } finally {
    loadSessionInput.value = "";
  }
}

async function restoreSessionPayload(raw) {
    if (publishingProducts.size || batchPublishing) throw new Error("Poczekaj na zakonczenie publikacji przed otwarciem innej sesji.");
    const payload = window.SessionSafety.validate(raw);
    resetForm();
    selectedProductIds.clear();
    state.products = payload.products;
    state.photoRotations = new Map((Array.isArray(payload.photoRotations) ? payload.photoRotations : [])
      .filter((entry) => Array.isArray(entry) && typeof entry[0] === "string" && Number.isInteger(entry[1]) && entry[1] >= 0 && entry[1] < 4));
    await restorePhotoRotations();
    state.vehicles = Array.isArray(payload.vehicles) ? payload.vehicles.map(normalizeVehicle) : [];
    state.products.forEach((product) => {
      if (!product.id) product.id = crypto.randomUUID();
      recoverInterruptedPublication(product);
    });
    sessionNameInput.value = payload.name || "Sesja";
    renderProducts();
    renderVehicles();
    const folderLabel = window.BetaStorage.getItem("allegroAssistantPhotoFolder");
    sessionStatus.textContent = folderLabel
      ? `Sesja otwarta. Lokalny folder zdjęć: ${folderLabel}. W razie potrzeby wskaż go ponownie.`
      : "Sesja otwarta. Wskaż folder zdjęć na tym komputerze, aby połączyć miniatury po nazwach.";
    if (payload.draft && typeof payload.draft.title === "string") {
      const draft = { ...payload.draft, id: crypto.randomUUID(), stock: payload.draft.stock || 1, photoNames: payload.draft.photoNames || [] };
      delete draft.allegroOfferId;
      for(const key of ["ovokoResult","ovokoStatus","ovokoError","ovokoNotes","ovokoNativeStarted","ovokoNativeSource"])delete draft[key];
      window.SessionSafety.validate({ format: payload.format, products: [draft] });
      state.products.push(draft); editProduct(draft.id); state.products.pop();
      activeProductId = state.products.some(p => p.id === payload.activeProductId && !p.allegroOfferId) ? payload.activeProductId : "";
      addButton.textContent = activeProductId ? "Zapisz zmiany" : "Dodaj do listy";
      renderProducts();
    }
}

function toFileName(value) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9ąćęłńóśźż]+/gi, "-")
    .replace(/^-+|-+$/g, "") || "sesja-produktow";
}

function findMatchingBrand(searchText) {
  const matches = [
    { terms: ["volkswagen", "vw", "golf", "passat", "polo", "tiguan", "touran"], brand: "Volkswagen" },
    { terms: ["audi"], brand: "Audi" },
    { terms: ["skoda", "škoda", "octavia", "fabia", "superb"], brand: "Skoda" },
    { terms: ["seat", "leon", "ibiza", "ateca"], brand: "Seat" },
    { terms: ["cupra", "formentor"], brand: "Cupra" },
    { terms: ["bmw"], brand: "BMW" },
    { terms: ["mini", "cooper"], brand: "Mini" },
    { terms: ["mercedes", "mercedes-benz"], brand: "Mercedes-Benz" },
    { terms: ["opel", "astra", "insignia", "corsa"], brand: "Opel" },
    { terms: ["vauxhall"], brand: "Vauxhall" },
    { terms: ["ford", "focus", "mondeo", "fiesta"], brand: "Ford" },
    { terms: ["renault", "megane", "clio", "laguna"], brand: "Renault" },
    { terms: ["dacia", "duster", "logan", "sandero"], brand: "Dacia" },
    { terms: ["peugeot"], brand: "Peugeot" },
    { terms: ["ds"], brand: "DS" },
    { terms: ["citroen", "citroën"], brand: "Citroen" },
    { terms: ["fiat", "abarth"], brand: "Fiat" },
    { terms: ["alfa romeo", "alfa"], brand: "Alfa Romeo" },
    { terms: ["lancia"], brand: "Lancia" },
    { terms: ["jeep"], brand: "Jeep" },
    { terms: ["chrysler"], brand: "Chrysler" },
    { terms: ["dodge"], brand: "Dodge" },
    { terms: ["toyota", "yaris", "corolla", "avensis", "auris"], brand: "Toyota" },
    { terms: ["lexus"], brand: "Lexus" },
    { terms: ["volvo"], brand: "Volvo" },
    { terms: ["nissan"], brand: "Nissan" },
    { terms: ["infiniti"], brand: "Infiniti" },
    { terms: ["hyundai"], brand: "Hyundai" },
    { terms: ["kia"], brand: "Kia" },
    { terms: ["honda", "civic", "accord", "cr-v", "crv"], brand: "Honda" },
    { terms: ["mazda"], brand: "Mazda" },
    { terms: ["mitsubishi"], brand: "Mitsubishi" },
    { terms: ["subaru"], brand: "Subaru" },
    { terms: ["suzuki"], brand: "Suzuki" },
    { terms: ["daihatsu"], brand: "Daihatsu" },
    { terms: ["isuzu"], brand: "Isuzu" },
    { terms: ["ssangyong", "ssang yong"], brand: "SsangYong" },
    { terms: ["chevrolet"], brand: "Chevrolet" },
    { terms: ["daewoo"], brand: "Daewoo" },
    { terms: ["smart"], brand: "Smart" },
    { terms: ["porsche"], brand: "Porsche" },
    { terms: ["jaguar"], brand: "Jaguar" },
    { terms: ["land rover", "range rover", "discovery", "freelander"], brand: "Land Rover" },
    { terms: ["tesla"], brand: "Tesla" },
    { terms: ["saab"], brand: "Saab" },
    { terms: ["iveco"], brand: "Iveco" },
    { terms: ["maserati"], brand: "Maserati" },
    { terms: ["ferrari"], brand: "Ferrari" },
    { terms: ["bentley"], brand: "Bentley" },
    { terms: ["aston martin"], brand: "Aston Martin" }
  ];

  const normalizedText = normalizeText(searchText);
  return matches.find(({ terms }) => terms.some((term) => hasTerm(normalizedText, normalizeText(term)))) || null;
}

function normalizeManufacturerName(value) {
  const trimmed = value.trim();
  return findMatchingBrand(trimmed)?.brand || trimmed;
}

function renderManufacturerOptions(extraNames = []) {
  if (!vehicleManufacturerOptions) return;
  allegroManufacturerOptions = [
    ...allegroManufacturerOptions,
    ...extraNames.map((name) => fixEncoding(String(name || "").trim())).filter(Boolean)
  ];
  const names = [...new Set([...OE_MANUFACTURERS, ...allegroManufacturerOptions])]
    .filter(Boolean)
    .sort((first, second) => first.localeCompare(second, "pl"));
  vehicleManufacturerOptions.innerHTML = names
    .map((name) => `<option value="${escapeHtml(name)}"></option>`)
    .join("");
}

function addManufacturerOptionsFromParameters() {
  const names = [];
  state.requiredParameters.forEach((parameter) => {
    if (!isManufacturerParameter(normalizeText(parameter.name))) return;
    (parameter.dictionary || []).forEach((item) => {
      if (item.value) names.push(item.value);
    });
  });
  renderManufacturerOptions(names);
}

function findMatchingCategory(searchText) {
  const matches = [
    { terms: ["lampa tylna", "lampy tylne"], value: "Lampy tylne" },
    { terms: ["lampa przednia", "reflektor", "halogen"], value: "Lampy przednie" },
    { terms: ["kierunkowskaz"], value: "Kierunkowskazy" },
    { terms: ["przełącznik szyb", "włącznik szyb", "przycisk szyb", "panel szyb"], value: "Przełączniki szyb" },
    { terms: ["lusterko", "wkład lusterka"], value: "Lusterka zewnętrzne" },
    { terms: ["zderzak"], value: "Zderzaki" },
    { terms: ["błotnik"], value: "Błotniki" },
    { terms: ["maska", "pokrywa silnika"], value: "Maski" },
    { terms: ["drzwi"], value: "Drzwi" },
    { terms: ["klamka"], value: "Klamki" },
    { terms: ["zamek drzwi", "zamek klapy"], value: "Zamki" },
    { terms: ["alternator"], value: "Alternatory" },
    { terms: ["rozrusznik"], value: "Rozruszniki" },
    { terms: ["sprężarka klimatyzacji", "kompresor klimatyzacji"], value: "Sprężarki klimatyzacji" },
    { terms: ["wentylator chłodnicy"], value: "Wentylatory chłodnicy" },
    { terms: ["chłodnica"], value: "Chłodnice" },
    { terms: ["pompa paliwa"], value: "Pompy paliwa" },
    { terms: ["pompa wody"], value: "Pompy wody" },
    { terms: ["pompa abs", "sterownik abs"], value: "Pompy ABS" },
    { terms: ["zacisk hamulcowy"], value: "Zaciski hamulcowe" },
    { terms: ["tarcza hamulcowa"], value: "Tarcze hamulcowe" },
    { terms: ["wahacz"], value: "Wahacze" },
    { terms: ["amortyzator"], value: "Amortyzatory" },
    { terms: ["maglownica", "przekładnia kierownicza"], value: "Przekładnie kierownicze" },
    { terms: ["turbo", "turbosprężarka"], value: "Turbosprężarki" },
    { terms: ["wtrysk", "wtryskiwacz"], value: "Wtryskiwacze" },
    { terms: ["przepustnica"], value: "Przepustnice" },
    { terms: ["egr", "zawór egr"], value: "Zawory EGR" },
    { terms: ["czujnik parkowania", "pdc"], value: "Czujniki parkowania" },
    { terms: ["czujnik"], value: "Czujniki" },
    { terms: ["sterownik silnika", "komputer silnika", "ecu"], value: "Sterowniki silnika" },
    { terms: ["radio", "nawigacja"], value: "Radia i nawigacje" },
    { terms: ["licznik", "zegar"], value: "Liczniki" },
    { terms: ["poduszka powietrzna", "airbag"], value: "Poduszki powietrzne" },
    { terms: ["kierownica"], value: "Kierownice" },
    { terms: ["skrzynia biegów"], value: "Skrzynie biegów" },
    { terms: ["silnik"], value: "Silniki kompletne" }
  ];

  return matches.find(({ terms }) => terms.some((term) => hasTerm(searchText, term)))?.value || "";
}

function hasTerm(searchText, term) {
  return ` ${searchText} `.includes(` ${term} `) || searchText.includes(term);
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function togglePhoto(name) {
  if (!name) return;
  previewPhotoName = name;
  if (state.selectedPhotoNames.includes(name)) {
    state.selectedPhotoNames = state.selectedPhotoNames.filter((photoName) => photoName !== name);
  } else {
    state.selectedPhotoNames.push(name);
  }
  renderPhotos();
}

function navigatePhoto(direction) {
  const names = photoBrowserPhotos().map(photo=>photo.name);
  if (!names.length) return;
  const currentIndex = Math.max(names.indexOf(previewPhotoName), 0);
  previewPhotoName = names[(currentIndex + direction + names.length) % names.length];
  renderPhotos();
}

async function rotatePreviewPhoto(direction) {
  const name = previewPhotoName;
  const photo = state.localPhotosByName.get(name);
  if (!photo || photo.rotating) return;
  const turns = ((state.photoRotations.get(name) || 0) + direction + 4) % 4;
  try {
    photo.rotating = true;
    renderPhotos();
    await applyPhotoRotation(photo, turns);
    state.photoRotations.set(name, turns);
  } catch (error) {
    showToast(error.message || "Nie udalo sie obrocic zdjecia.");
  } finally {
    photo.rotating = false;
    renderPhotos();
    renderProducts();
  }
}

async function restorePhotoRotations() {
  for (const photo of state.localPhotosByName.values()) {
    try {
      await applyPhotoRotation(photo, state.photoRotations.get(photo.name) || 0);
    } catch (error) {
      showToast(`Nie udalo sie przywrocic obrotu: ${photo.name}. ${error.message}`);
    }
  }
}

async function applyPhotoRotation(photo, turns) {
  photo.originalFile ||= photo.file;
  let file = photo.originalFile;
  if (turns) {
    // Always render from the original to avoid accumulating JPEG compression.
    const sourceUrl = URL.createObjectURL(photo.originalFile);
    try {
      const img = new Image();
      img.src = sourceUrl;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = turns % 2 ? img.naturalHeight : img.naturalWidth;
      canvas.height = turns % 2 ? img.naturalWidth : img.naturalHeight;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Nie mozna przygotowac obrotu zdjecia.");
      context.translate(canvas.width / 2, canvas.height / 2);
      context.rotate(turns * Math.PI / 2);
      context.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
      const type = photo.originalFile.type === "image/png" ? "image/png" : "image/jpeg";
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, type, 0.95));
      if (!blob) throw new Error("Nie udalo sie zapisac obroconego zdjecia.");
      file = new File([blob], photo.name, { type, lastModified: photo.originalFile.lastModified });
    } finally {
      URL.revokeObjectURL(sourceUrl);
    }
  }
  const url = URL.createObjectURL(file);
  URL.revokeObjectURL(photo.url);
  const codeReadings=state.products.map(product=>getPhotoCodeInfo(photo.name,product)).filter(Boolean);
  photo.file = file;
  photo.url = url;
  for(const info of codeReadings){info.size=file.size;info.lastModified=file.lastModified;}
}

function setPreviewAsMainPhoto() {
  if (!previewPhotoName || !state.selectedPhotoNames.includes(previewPhotoName)) return;
  state.selectedPhotoNames = [
    previewPhotoName,
    ...state.selectedPhotoNames.filter((name) => name !== previewPhotoName)
  ];
  renderPhotos();
  showToast("Zmieniono zdjęcie główne.");
}

function renderDescriptionPreview() {
  const mainPhotoUrl = findPhotoUrl(state.selectedPhotoNames[0]);
  descriptionPreviewImage.src = mainPhotoUrl || "";
  descriptionPreviewImage.classList.toggle("hidden", !mainPhotoUrl);
  descriptionMissingImage.classList.toggle("hidden", Boolean(mainPhotoUrl));
  updateAutomaticDescriptionText();
  if (descriptionTextInput.value !== state.descriptionText) descriptionTextInput.value = state.descriptionText;
  descriptionEditor.refresh();
}

function buildDescriptionModel() {
  const lines = window.DescriptionEditor.descriptionHtml(state.descriptionText, titleInput.value.trim(), getSelectedVehicle() || { full: state.descriptionVehicleFull || "" }, state.descriptionFullLayout, partNumber.value);
  return {
    sections: [
      {
        items: [
          { type: "IMAGE", photoName: state.selectedPhotoNames[0] || "" },
          {
            type: "TEXT",
            content: lines
          }
        ]
      }
    ]
  };
}

function buildAllegroDescription(imageUrls) {
  const mainImageUrl = imageUrls[0] || "";
  const text = window.DescriptionEditor.descriptionHtml(state.descriptionText, titleInput.value.trim(), getSelectedVehicle() || { full: state.descriptionVehicleFull || "" }, state.descriptionFullLayout, partNumber.value);
  return {
    sections: [
      {
        items: [
          ...(mainImageUrl ? [{ type: "IMAGE", url: mainImageUrl }] : []),
          { type: "TEXT", content: text }
        ]
      }
    ]
  };
}

function updateAutomaticDescriptionText() {
  if (state.descriptionManuallyEdited) return;
  const vehicle = state.vehicles.find((item) => item.id === state.selectedVehicleId);
  if (typeof descriptionEditor !== "undefined") { descriptionEditor.automatic(vehicle); return; }
  state.descriptionText = [
    "Czesc uzywana. Stan do sprawdzenia.",
    vehicle?.full ? `Pasuje do: ${vehicle.full}` : ""
  ].filter(Boolean).join("\n\n");
}

let editingVehicleId = null;
function resetVehicleEditor() {
  window.ListingOvoko?.editorReset();
  editingVehicleId = null;
  vehicleManufacturerInput.value = "";
  vehicleShortInput.value = "";
  vehicleButtonLabelInput.value = "";
  vehicleFullInput.value = "";
  addVehicleButton.textContent = "Dodaj auto";
  document.getElementById("cancelVehicleEditButton").classList.add("hidden");
}

async function addVehicle() {
  if (addVehicleButton.disabled) return;
  const manufacturer = normalizeManufacturerName(vehicleManufacturerInput.value);
  const short = vehicleShortInput.value.trim();
  const buttonLabel = vehicleButtonLabelInput.value.trim();
  const full = vehicleFullInput.value.trim();
  if (!manufacturer || !short || !full) {
    showToast("Wpisz producenta OE, skrót oraz pełny opis auta.");
    return;
  }
  const existing = state.vehicles.find((item) => item.id === editingVehicleId);
  if (editingVehicleId && !existing) {
    resetVehicleEditor();
    showToast("To auto nie jest juz na liscie. Dodaj je ponownie.");
    return;
  }
  const vehicle = { id: existing?.id || crypto.randomUUID(), manufacturer, short, full, buttonLabel };
  addVehicleButton.disabled = true;
  try {
    if (window.ListingOvoko) await window.ListingOvoko.saveVehicle(vehicle, existing);
  } catch (error) {
    showToast(error.message);
    addVehicleButton.disabled = false;
    return;
  }
  addVehicleButton.disabled = false;
  if (existing) {
    const selected = state.selectedVehicleId === existing.id;
    if (selected) {
      titleInput.value = titleInput.value.replace(new RegExp(`\\s*${escapeRegExp(existing.short)}\\s*`, "i"), " ").trim();
      state.selectedVehicleId = "";
    }
    Object.assign(existing, vehicle);
    if (selected) useVehicle(existing.id);
  } else state.vehicles.push(vehicle);
  resetVehicleEditor();
  renderVehicles();
  showToast(vehicle.ovokoCarError || (vehicle.ovokoCarId ? `Auto zapisane. Ovoko ID: ${vehicle.ovokoCarId}.` : existing ? "Zapisano zmiany auta." : "Auto zapisane w sesji i w Moich samochodach."));
}

function renderVehicles() {
  vehicleList.innerHTML = state.vehicles.length
    ? state.vehicles.map((vehicle) => `
      <span class="vehicle-chip" title="${escapeHtml([vehicle.manufacturer, vehicle.full].filter(Boolean).join(" - "))}">
        <span class="vehicle-row-actions">
          <button type="button" data-edit-vehicle-id="${escapeHtml(vehicle.id)}">Edytuj</button>
          <button type="button" data-remove-vehicle-id="${escapeHtml(vehicle.id)}" aria-label="Usuń auto">Usuń</button>
        </span>
        <strong>${escapeHtml(vehicle.manufacturer || "OE")}</strong> ${escapeHtml(vehicle.short)}
        <small>Przycisk: ${escapeHtml(vehicle.buttonLabel || vehicle.short)}</small>
        <span class="vehicle-description">${escapeHtml(vehicle.full)}</span>
      </span>`).join("")
    : "<small>Lista aut jest pusta.</small>";
  vehicleList.querySelectorAll("[data-remove-vehicle-id]").forEach((button) => {
    button.addEventListener("click", () => {
      if (editingVehicleId === button.dataset.removeVehicleId) resetVehicleEditor();
      state.vehicles = state.vehicles.filter((vehicle) => vehicle.id !== button.dataset.removeVehicleId);
      if (state.selectedVehicleId === button.dataset.removeVehicleId) state.selectedVehicleId = "";
      renderVehicles();
    });
  });
  vehicleList.querySelectorAll("[data-edit-vehicle-id]").forEach((button) => {
    button.addEventListener("click", () => {
      const vehicle = state.vehicles.find((item) => item.id === button.dataset.editVehicleId);
      if (!vehicle) return;
      editingVehicleId = vehicle.id;
      vehicleManufacturerInput.value = vehicle.manufacturer;
      vehicleShortInput.value = vehicle.short;
      vehicleButtonLabelInput.value = vehicle.buttonLabel || "";
      vehicleFullInput.value = vehicle.full;
      window.ListingOvoko?.editorRestore(vehicle);
      addVehicleButton.textContent = "Zapisz zmiany";
      document.getElementById("cancelVehicleEditButton").classList.remove("hidden");
      vehicleShortInput.focus();
    });
  });
  renderVehicleButtons();
}

function renderVehicleButtons() {
  vehicleButtons.innerHTML = state.vehicles.length
    ? state.vehicles.map((vehicle) => `
      <button class="vehicle-use-button ${vehicle.id === state.selectedVehicleId ? "active" : ""}" type="button" data-use-vehicle-id="${escapeHtml(vehicle.id)}" title="${escapeHtml([vehicle.manufacturer, vehicle.full].filter(Boolean).join(" - "))}">
        ${escapeHtml(vehicle.buttonLabel || vehicle.short)}
      </button>`).join("")
    : "<small>Najpierw dodaj auta do listy sesji.</small>";
  vehicleButtons.querySelectorAll("[data-use-vehicle-id]").forEach((button) => {
    button.addEventListener("click", () => useVehicle(button.dataset.useVehicleId));
  });
}

function useVehicle(id, quickVehicle = null) {
  const vehicle = quickVehicle || state.vehicles.find((item) => item.id === id);
  if (!vehicle) return;
  const previousVehicle = getSelectedVehicle();
  let title = titleInput.value.trim();
  if (state.sourceVehicleTitle && !previousVehicle) title = window.TitleSuggestions.partName(title);
  if (previousVehicle?.short) title = title.replace(new RegExp(`\\s*${escapeRegExp(previousVehicle.short)}\\s*`, "i"), " ").trim();
  const part = partNumber.value.trim();
  if (part) title = title.replace(new RegExp(`\\s*${escapeRegExp(part)}\\s*$`, "i"), "").trim();
  titleInput.value = `${title}${title ? " " : ""}${vehicle.short}${part ? ` ${part}` : ""}`.trim();
  state.selectedVehicleId = id;
  state.quickVehicle = quickVehicle;
  window.ListingOvoko?.refreshVehicle();
  state.appendedPartNumber = part;
  const replacedBlock = descriptionEditor.replaceVehicle(vehicle);
  if (!replacedBlock && state.sourceVehicleTitle && state.descriptionManuallyEdited) showToast("Model w tytule zmieniony. W skopiowanym opisie zaznacz stare dane auta i kliknij Wstaw dane auta tutaj; nie zgadujemy, ktore akapity usunac.");
  updateSummary();
  renderVehicleButtons();
  scheduleAllegroCategoryLookup();
}

function normalizeVehicle(vehicle) {
  const short = vehicle?.short || "";
  const full = vehicle?.full || "";
  const manufacturer = normalizeManufacturerName(vehicle?.manufacturer || findMatchingBrand(`${short} ${full}`)?.brand || "");
  return {
    id: vehicle?.id || crypto.randomUUID(),
    manufacturer,
    short,
    buttonLabel: typeof vehicle?.buttonLabel === "string" ? vehicle.buttonLabel.slice(0, 40) : "",
    full,
    libraryId: typeof vehicle?.libraryId === "string" ? vehicle.libraryId : "",
    libraryRevision: Number.isSafeInteger(vehicle?.libraryRevision) ? vehicle.libraryRevision : 0,
    ovoko: vehicle?.ovoko || null
  };
}

function getTitleWithoutPartNumber() {
  const part = partNumber.value.trim();
  return part ? titleInput.value.trim().replace(new RegExp(`\\s*${escapeRegExp(part)}\\s*$`, "i"), "") : titleInput.value.trim();
}

function openSearch(baseUrl, query) {
  if (!query) {
    showToast("Brakuje tekstu do wyszukania.");
    return;
  }
  window.open(`${baseUrl}${encodeURIComponent(query)}`, "_blank", "noopener,noreferrer");
}

const publishingProducts = new Set();
const publicationQueue=[];
let publicationPumping=false;
function publishProduct(id,target){
  if(publishingProducts.has(id))return Promise.resolve();
  if(activeProductId===id)saveActiveProductDraft();
  const product=state.products.find(item=>item.id===id);
  if(!product)return Promise.resolve();
  if(product.publicationInterrupted&&!product.allegroOfferId&&!confirm('Poprzednia publikacja zostala przerwana. Oferta mogla juz powstac. Sprawdz Allegro i Ovoko przed ponowieniem. Czy sprawdziles wynik i chcesz ponowic?'))return Promise.resolve();
  if(window.ListingOvoko?.connected&&!window.ListingOvoko.connected()){
    if(target==='ovoko'||target==='both'){showToast('Najpierw skonfiguruj polaczenie Ovoko w panelu konta.');return Promise.resolve();}
    target='allegro';
  }
  applyDefaultAfterSalesToProduct(product);
  const nativeOnly=(target||product.ovokoListing?.target)==='ovoko'&&!product.allegroOfferId;
  const location=!nativeOnly&&!product.allegroOfferId?getPublishLocation():null;
  if(!nativeOnly&&!product.allegroOfferId&&!location)return Promise.resolve();
  delete product.publicationInterrupted;
  publishingProducts.add(id);product.publicationQueued=true;product.publicationPhase='queued';product.publishError='';
  if(!product.allegroOfferId)product.publishStatus='W kolejce do wystawienia...';
  const completion=new Promise(resolve=>publicationQueue.push({id,target,location,resolve}));
  renderProducts();document.dispatchEvent(new Event('wystawiacz-session-change'));
  if(activeProductId===id&&!batchPublishing){const index=state.products.findIndex(item=>item.id===id),next=state.products[index+1];if(next)editProduct(next.id);else finishProductEntry(id);}
  queueMicrotask(()=>void pumpPublications());
  return completion;
}
async function pumpPublications(){
  if(publicationPumping)return;
  publicationPumping=true;
  try{while(publicationQueue.length){const job=publicationQueue.shift(),product=state.products.find(item=>item.id===job.id);
    try{
      if(product)product.publicationPhase='running';
      if(await (window.BetaWorkflow?.savePublication?window.BetaWorkflow.savePublication(job.id):window.BetaWorkflow?.save())===false)throw Error('Nie potwierdzono lokalnego zapisu sesji. Oferta nie zostala wyslana; ponow po zapisaniu sesji.');
      publishingProducts.delete(job.id);if(product)product.publicationQueued=false;
      await performPublishProduct(job.id,job.target,job.location);
    }catch(error){if(product){product.publishError=error.message;product.publishStatus='BŁĄD';}showToast(error.message);}
    finally{publishingProducts.delete(job.id);if(product){delete product.publicationPhase;delete product.publicationQueued;}renderProducts();document.dispatchEvent(new Event('wystawiacz-session-change'));job.resolve();}
  }}finally{publicationPumping=false;}
}
window.addEventListener('beforeunload',event=>{if(publicationPumping||publicationQueue.length||publishingProducts.size){event.preventDefault();event.returnValue='';}});
function recoverInterruptedPublication(product){
  if(!product.publicationPhase&&!product.publicationQueued)return;
  product.publicationInterrupted=true;
  product.publishStatus='DO SPRAWDZENIA';
  product.publishError='Zapis zawiera niedokonczona publikacje. Moze nadal trwac w innej karcie lub na drugim komputerze. Sprawdz wynik w Allegro i Ovoko przed ponowieniem. Niczego nie wyslano automatycznie po otwarciu sesji.';
  delete product.publicationPhase;delete product.publicationQueued;
}
function finishPublishedProduct(product, target) {
  if (activeProductId !== product.id || batchPublishing) return;
  const channel = target || product.ovokoListing?.target || (product.ovokoListing?.enabled ? "both" : "allegro");
  const complete = channel === "ovoko" ? product.ovokoResult?.done : channel === "both" ? product.allegroOfferId && product.ovokoResult?.done : product.allegroOfferId;
  if (complete) finishProductEntry(product.id);
}
async function performPublishProduct(id, target, queuedLocation) {
  if (publishingProducts.has(id)) return;
  if (activeProductId === id) saveActiveProductDraft();
  const product = state.products.find((item) => item.id === id);
  if (!product) return;
  if(product.ovokoNativeStarted&&target&&target!=="ovoko"){showToast("Ta pozycja jest juz wysylana tylko do Ovoko. Nie tworzymy drugiej publikacji.");return;}
  const ovokoAvailable = window.ListingOvoko?.connected?.() !== false;
  if(target&&ovokoAvailable){
    const mode=product.allegroOfferId&&target==="ovoko"?"both":target;
    product.ovokoListing={price:"",stockMode:"shared",categoryId:"",vehicleId:"",vehicleName:"",...product.ovokoListing,enabled:mode!=="allegro",target:mode};
    if(activeProductId===id)window.ListingOvoko?.restore(product);
  }
  if(ovokoAvailable&&!product.allegroOfferId&&product.ovokoListing?.target==="ovoko"){
    if(!product.title||!Number.isInteger(product.stock)||product.stock<1){showToast("Uzupelnij tytul i sztuki.");return;}
    if(!product.ovokoNativeSource&&(!product.photoNames?.length||product.photoNames.some(name=>!state.localPhotosByName.has(name)))){showToast("Wskaz zdjecia czesci.");return;}
    publishingProducts.add(id);
    try{await window.ListingOvoko.publishNative(product,renderProducts);}finally{publishingProducts.delete(id);renderProducts();finishPublishedProduct(product,target);}
    return;
  }
  if (product.allegroOfferId || product.publishStatus === "WYSTAWIONO") {
    if (ovokoAvailable && product.allegroOfferId && product.ovokoListing?.enabled && !product.ovokoResult?.done) {
      publishingProducts.add(id);
      try { await window.ListingOvoko.publish(product, renderProducts); }
      finally { publishingProducts.delete(id); renderProducts(); finishPublishedProduct(product,target); document.dispatchEvent(new Event("wystawiacz-session-change")); }
      return;
    }
    showToast("Ta aukcja jest juz wystawiona. Nie wysylamy jej ponownie.");
    return;
  }
  const validationError = validateProductBeforePublish(product);
  if (validationError) {
    product.publishStatus = "BŁĄD";
    product.publishError = validationError;
    renderProducts();
    showToast(validationError);
    return;
  }
  const location = queuedLocation || getPublishLocation();
  if (!location) return;

  publishingProducts.add(id);
  product.publishError = "";
  let stage = "Sprawdzanie parametrow";
  product.publishStatus = "Sprawdzanie parametrow...";
  renderProducts();
  try {
    const parameterDefinitions = await loadCategoryParameterDefinitions(product.categoryId);
    window.CatalogNumberOptions?.capture(product, parameterDefinitions);
    if (product.catalogProduct) {
      if (window.CatalogLink.numberKey(product.enteredPartNumber) !== product.catalogProduct.number) throw new Error("Numer czesci zmienil sie. Wybierz ponownie produkt z katalogu.");
      const detail = await apiRequest(`/api/catalog-products/${encodeURIComponent(product.catalogProduct.id)}`);
      if (detail.category?.id !== product.categoryId) throw new Error("Produkt katalogowy ma inna kategorie niz aukcja. Wybierz ponownie produkt.");
      product.catalogProduct = { ...product.catalogProduct, parameters: detail.parameters || [] };
    }
    const validationValues = { ...product.parameterValues };
    for (const parameter of product.catalogProduct?.parameters || []) {
      const values = parameter.valuesIds?.length ? parameter.valuesIds : parameter.values;
      if (values?.length && (parameter.options?.identifiesProduct !== false || !validationValues[parameter.id])) validationValues[parameter.id] = values;
    }
    const parameterError = validateListingParameters({ ...product, parameterValues: validationValues }, parameterDefinitions);
    if (parameterError) throw new Error(parameterError);
    stage = "Sprawdzanie Ovoko";
    if(ovokoAvailable)await window.ListingOvoko?.preflight(product);
    stage = "Wysylanie zdjec";
    product.publishStatus = "Wysyłanie zdjęć...";
    renderProducts();
    const imageUrls = await uploadProductImages(product);
    product.publishStatus = "Tworzenie oferty...";
    renderProducts();
    const offer = buildAllegroOfferPayload(product, imageUrls, parameterDefinitions, location);
    if (ovokoAvailable && product.ovokoListing?.enabled) product.ovokoNotes = window.ListingOvoko.notes(offer.description);
    stage = "Tworzenie oferty";
    const result = await apiRequest("/api/product-offers", {
      method: "POST",
      body: JSON.stringify({ productId: product.id, offerBase64: toBase64Utf8(JSON.stringify(offer)) })
    });
    product.allegroOfferId = result.id || result.offer?.id || "";
    product.allegroPublicationStatus = result.publication?.status || result.offer?.publication?.status || "UNKNOWN";
    product.publishStatus = "WYSTAWIONO";
    product.allegroResponse = result;
    document.dispatchEvent(new Event("wystawiacz-session-change"));
    if (ovokoAvailable && product.ovokoListing?.enabled) await window.ListingOvoko.publish(product, renderProducts);
    showToast(ovokoAvailable&&product.ovokoListing?.enabled&&!product.ovokoResult?.done?`Allegro: ID ${product.allegroOfferId}. ${product.ovokoStatus||"Ovoko wymaga sprawdzenia."}`:`Wystawiono aukcje${product.allegroOfferId ? ` ID: ${product.allegroOfferId}` : ""}${ovokoAvailable&&product.ovokoResult?.done?" takze w Ovoko":""}.`);
  } catch (error) {
    if(stage==='Tworzenie oferty'&&!product.allegroOfferId)product.publicationInterrupted=true;
    product.publishStatus = "BŁĄD";
    product.publishError = `${stage}: ${error.message}${stage === "Tworzenie oferty" ? " Przed ponowna proba sprawdz Moje oferty w Allegro: przy przerwanym polaczeniu oferta mogla powstac." : ""}`;
    showToast(product.publishError);
  } finally {
    publishingProducts.delete(id);
    renderProducts();
    finishPublishedProduct(product,target);
    document.dispatchEvent(new Event("wystawiacz-session-change"));
  }
}

function applyDefaultAfterSalesToProduct(product) {
  if (!product.shippingRateExplicit && !product.allegroOfferId) {
    const rate = preferredShippingRate(product.shippingRateId);
    if (rate) { product.shippingRateId = rate.id; product.shippingRateName = fixEncoding(rate.name); }
  }
  if (!product.returnPolicyId && returnPolicyInput.value) {
    product.returnPolicyId = returnPolicyInput.value;
    product.returnPolicyName = returnPolicyInput.options[returnPolicyInput.selectedIndex]?.textContent || "";
  }
  if (!product.impliedWarrantyId && impliedWarrantyInput.value) {
    product.impliedWarrantyId = impliedWarrantyInput.value;
    product.impliedWarrantyName = impliedWarrantyInput.options[impliedWarrantyInput.selectedIndex]?.textContent || "";
  }
  if (!product.warrantyId && warrantyInput.value) {
    product.warrantyId = warrantyInput.value;
    product.warrantyName = warrantyInput.options[warrantyInput.selectedIndex]?.textContent || "";
  }
}

function validateProductBeforePublish(product) {
  if (product.catalogLinkRequested && !product.catalogProduct) return "Wybierz produkt z katalogu albo odznacz Lacz z katalogiem.";
  if (product.descriptionText?.includes("{{CZESC}}") && !window.DescriptionEditor.partTitle(product.title, product.vehicleSnapshot || state.vehicles.find(v => v.id === product.selectedVehicleId), product.enteredPartNumber)) return "Nie rozpoznano nazwy czesci bez auta. Wybierz auto z listy lub zastap blok w opisie wlasnym tekstem.";
  if (!state.allegroConnected) return "Najpierw połącz konto Allegro na świeżej wersji programu.";
  if (!product.title) return "Brakuje tytułu.";
  const titleError = window.TitleEditor.error(product.title);
  if (titleError) return titleError;
  if (!product.categoryId) return "Brakuje kategorii Allegro.";
  if (!Number(product.price)) return "Brakuje ceny.";
  if (!product.shippingRateId) return "Brakuje profilu wysyłki Allegro.";
  if (!product.returnPolicyId) return "Wybierz warunki zwrotu Allegro.";
  if (!product.impliedWarrantyId) return "Wybierz warunki reklamacji Allegro.";
  if (!publicationPhotoNames(product).length) return "Brakuje zdjec do publikacji. Wszystkie zdjecia moga byc oznaczone jako pomijane z powodu kodu; dolacz przynajmniej jedno.";
  const missingPhoto = product.photoNames.find((name) => !state.localPhotosByName.has(name));
  if (missingPhoto) return `Nie widzę pliku zdjęcia: ${missingPhoto}. Wskaż folder zdjęć ponownie.`;
  return "";
}

function getPublishLocation() {
  const saved = JSON.parse(window.BetaStorage.getItem("allegroAssistantPublishLocation") || "null");
  if (saved?.city && saved?.postCode && saved?.province) {
    const normalizedSaved = { ...saved, province: normalizeProvince(saved.province) };
    window.BetaStorage.setItem("allegroAssistantPublishLocation", JSON.stringify(normalizedSaved));
    return normalizedSaved;
  }
  fillLocationModal();
  locationModal.classList.remove("hidden");
  showToast("Najpierw ustaw lokalizację ofert. Zapiszesz ją raz.");
  return null;
}

function fillLocationModal() {
  const saved = JSON.parse(window.BetaStorage.getItem("allegroAssistantPublishLocation") || "null") || {};
  locationCityInput.value = saved.city || "";
  locationPostCodeInput.value = saved.postCode || "";
  locationProvinceInput.value = normalizeProvince(saved.province || "KUJAWSKO_POMORSKIE");
}

function savePublishLocation(location) {
  const normalized = {
    countryCode: "PL",
    city: location.city.trim(),
    postCode: location.postCode.trim(),
    province: normalizeProvince(location.province)
  };
  window.BetaStorage.setItem("allegroAssistantPublishLocation", JSON.stringify(normalized));
  return normalized;
}

async function uploadProductImages(product) {
  await window.WorkspacePhotoEditor?.restoreAll(true);
  const photoNames=publicationPhotoNames(product);
  if(!photoNames.length)throw new Error("Nie ma zdjec do publikacji. Dolacz co najmniej jedno zdjecie bez wykluczenia.");
  const urls = [];
  for (const photoName of photoNames) {
    const photo = state.localPhotosByName.get(photoName);
    if (!photo?.file) throw new Error(`Brakuje lokalnego pliku zdjęcia: ${photoName}`);
    if (photo.rotating) throw new Error("Poczekaj na zakonczenie obracania zdjecia.");
    let result;
    const upload = async file => apiRequest("/api/upload-image", {
      method: "POST",
      headers: { "Content-Type": file.type || "image/jpeg" }, body: file
    });
    try {
      const file = window.PhotoUpload ? await window.PhotoUpload.prepare(photo.file) : photo.file;
      if (file.size > 20 * 1024 * 1024) throw new Error(`Zdjecie ${photoName} przekracza 20 MB.`);
      try { result = await upload(file); }
      catch (error) {
        if (!window.PhotoUpload || file !== photo.file || !/HTTP 400/.test(error.message)) throw error;
        // Only retry the image upload, never offer creation; strip problematic metadata.
        result = await upload(await window.PhotoUpload.prepare(photo.file, true));
      }
    } catch (error) { throw new Error(`Zdjecie ${urls.length + 1}/${photoNames.length} (${photoName}): ${error.message}`); }
    const url = result.location || result.url || result.imageUrl;
    if (!url) throw new Error("Allegro nie zwróciło adresu przesłanego zdjęcia.");
    urls.push(url);
  }
  return urls;
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = () => reject(reader.error || new Error("Nie udało się odczytać zdjęcia."));
    reader.readAsDataURL(file);
  });
}

async function loadCategoryParameterDefinitions(categoryId) {
  const result = await apiRequest(`/api/category-parameters/${encodeURIComponent(categoryId)}`);
  return result.parameters || [];
}

function buildAllegroOfferPayload(product, imageUrls, parameterDefinitions, location) {
  const { productParameters, offerParameters } = splitOfferParameters(product.parameterValues || {}, parameterDefinitions);
  const quantity = Math.max(Number(product.stock) || 1, 1);
  const afterSalesServices = buildAfterSalesServices(product);
  const productSetElement = {
    product: product.catalogProduct ? {
      id: product.catalogProduct.id,
      images: [],
      parameters: productParameters.filter((parameter) => product.catalogProduct.parameters?.some((item) => item.id === parameter.id && item.options?.identifiesProduct === false))
    } : {
      name: product.title,
      category: { id: product.categoryId },
      images: imageUrls,
      parameters: productParameters
    },
    marketedBeforeGPSRObligation: product.marketedBeforeGPSRObligation !== false
  };
  const safetyText = String(product.safetyInformation || "").trim();
  if (safetyText) productSetElement.safetyInformation = { type: "TEXT", description: safetyText };
  const responsibleProducer = findResponsibleProducerForProduct(product);
  if (responsibleProducer) productSetElement.responsibleProducer = responsibleProducer;
  if (product.responsiblePersonId) productSetElement.responsiblePerson = { id: product.responsiblePersonId };
  return {
    name: product.title,
    category: { id: product.categoryId },
    productSet: [productSetElement],
    parameters: offerParameters,
    images: imageUrls,
    description: buildProductDescriptionForPublish(product, imageUrls),
    sellingMode: {
      format: "BUY_NOW",
      price: {
        amount: normalizePriceAmount(product.price),
        currency: "PLN"
      }
    },
    stock: {
      available: quantity,
      unit: ["UNIT", "PAIR", "SET"].includes(product.stockUnit) ? product.stockUnit : "UNIT"
    },
    delivery: {
      shippingRates: {
        id: product.shippingRateId
      }
    },
    afterSalesServices,
    location,
    payments: {
      invoice: window.InvoiceOptions.value(product.invoice)
    },
    ...window.InvoiceOptions.taxPayload(product),
    publication: {
      status: "ACTIVE"
    }
  };
}

function findResponsibleProducerForProduct(product) {
  const match = state.compliance.responsibleProducers.find((producer) => producer.id === product.responsibleProducerId);
  return match?.id ? { type: "ID", id: match.id } : null;
}

function validateListingParameters(product, definitions) {
  const missing = definitions.filter((parameter) => {
    if (isPreGsprParameter(normalizeText(parameter.name))) return false;
    const condition = parameter.requiredIf;
    return condition && ((condition.parametersWithValue?.length || 0) + (condition.parametersWithoutValue?.length || 0))
      ? parameterConditionMatches(condition, product.parameterValues || {})
      : parameter.required || parameter.requiredForProduct;
  }).filter((parameter) => {
    const value = product.parameterValues?.[parameter.id];
    return value == null || String(value).trim() === "" || (Array.isArray(value) && !value.length);
  });
  if (missing.length) return `Uzupelnij parametry Allegro: ${missing.map((parameter) => parameter.name).join(", ")}.`;
  for (const parameter of definitions) {
    if (isPreGsprParameter(normalizeText(parameter.name))) continue;
    const value = product.parameterValues?.[parameter.id];
    if (value == null || value === "") continue;
    const values = Array.isArray(value) ? value : [value];
    if (parameter.type === "dictionary" && values.some((id) => !(parameter.dictionary || []).some((item) => item.id === id))) return `Wybierz poprawna wartosc parametru: ${parameter.name}.`;
    if (parameter.type === "dictionary" && parameter.options?.dependsOnParameterId) {
      const parent = product.parameterValues?.[parameter.options.dependsOnParameterId];
      const parentValues = Array.isArray(parent) ? parent : [parent];
      if (values.some((id) => {
        const item = parameter.dictionary.find((item) => item.id === id);
        return item?.dependsOnValueIds?.length && !item.dependsOnValueIds.some((id) => parentValues.includes(id));
      })) return `Wartosc parametru ${parameter.name} nie pasuje do wybranych parametrow nadrzednych.`;
    }
    if (parameter.type === "string" && values.some((value) => (parameter.restrictions?.minLength != null && String(value).length < parameter.restrictions.minLength) || (parameter.restrictions?.maxLength != null && String(value).length > parameter.restrictions.maxLength))) return `Sprawdz dlugosc parametru: ${parameter.name}.`;
    if (["integer", "float"].includes(parameter.type) && values.some((value) => {
      const number = Number(String(value).replace(",", "."));
      return !Number.isFinite(number) || (parameter.type === "integer" && !Number.isInteger(number)) || (parameter.restrictions?.min != null && number < parameter.restrictions.min) || (parameter.restrictions?.max != null && number > parameter.restrictions.max);
    })) return `Wpisz poprawna liczbe w parametrze: ${parameter.name}.`;
  }
  if (!Number.isInteger(Number(product.stock)) || Number(product.stock) < 1) return "Liczba dostepnych jednostek musi byc dodatnia liczba calkowita.";
  if (product.stockUnit && !["UNIT", "PAIR", "SET"].includes(product.stockUnit)) return "Wybierz jednostke: sztuki, pary albo komplety.";
  const beforeGPSR = product.marketedBeforeGPSRObligation !== false;
  if (beforeGPSR) {
    const condition = definitions.find((parameter) => isConditionParameter(normalizeText(parameter.name)));
    const selected = product.parameterValues?.[condition?.id];
    const selectedIds = Array.isArray(selected) ? selected : [selected];
    const allowedConditions = ["uzywany", "bieznikowany", "na czesci", "regenerowany", "uszkodzony", "odnowiony przez producenta", "odnowiony przez sprzedawce", "do renowacji", "po renowacji", "nie wymaga renowacji", "po demontazu"];
    if (!(condition?.dictionary || []).some((item) => selectedIds.includes(item.id) && allowedConditions.includes(normalizeText(item.value)))) return "Opcja przed 13.12.2024 wymaga odpowiedniego stanu, np. Uzywany. Dla nowej czesci odznacz ptaszek.";
  }
  if ((!beforeGPSR || product.responsibleProducerId) && !findResponsibleProducerForProduct(product)) return "Wybierz producenta odpowiedzialnego (GPSR) z danych tego konta Allegro.";
  if (product.responsiblePersonId && !state.compliance.responsiblePersons.some((person) => person.id === product.responsiblePersonId)) return "Wybierz osobe odpowiedzialna z danych tego konta Allegro.";
  const safety = String(product.safetyInformation || "").trim();
  if ((!beforeGPSR && !safety) || safety.length > 5000) return "Uzupelnij informacje o bezpieczenstwie produktu (1-5000 znakow).";
  if (/<\/?[a-z][^>]*>/i.test(safety)) return "Informacje o bezpieczenstwie wpisz jako tekst, bez HTML.";
  return "";
}

function parameterConditionMatches(condition, values) {
  if (!condition) return false;
  const withValue = condition.parametersWithValue || [];
  const withoutValue = condition.parametersWithoutValue || [];
  if (!withValue.length && !withoutValue.length) return false;
  return withValue.every((item) => {
    const selected = Array.isArray(values[item.id]) ? values[item.id] : [values[item.id]];
    return (item.oneOfValueIds || []).some((id) => selected.includes(id));
  }) && withoutValue.every((item) => values[item.id] == null || String(values[item.id]).trim() === "");
}

function buildAfterSalesServices(product) {
  const services = {
    returnPolicy: { id: product.returnPolicyId },
    impliedWarranty: { id: product.impliedWarrantyId }
  };
  if (product.warrantyId) {
    services.warranty = { id: product.warrantyId };
  }
  return services;
}

function buildProductDescriptionForPublish(product, imageUrls) {
  const mainImageUrl = imageUrls[0] || "";
  const vehicle = product.vehicleSnapshot || state.vehicles.find(item => item.id === product.selectedVehicleId) || { full: product.descriptionVehicleFull || "" };
  const text = window.DescriptionEditor.descriptionHtml(product.descriptionText || "Czesc uzywana. Stan do sprawdzenia.", product.title, vehicle, product.descriptionFullLayout === true, product.enteredPartNumber);
  return {
    sections: [
      {
        items: [
          ...(mainImageUrl ? [{ type: "IMAGE", url: mainImageUrl }] : []),
          { type: "TEXT", content: text }
        ]
      }
    ]
  };
}

function buildDescriptionParagraphs(text) {
  if (window.DescriptionEditor) return window.DescriptionEditor.paragraphs(text, escapeHtml);
  return String(text || "")
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => `<p>${escapeHtml(line)}</p>`)
    .join("");
}

function splitOfferParameters(parameterValues, parameterDefinitions) {
  const productParameters = [];
  const offerParameters = [];
  parameterDefinitions.forEach((parameter) => {
    // Do not carry old automatic pre-GPSR declarations into new offers.
    if (isPreGsprParameter(normalizeText(parameter.name))) return;
    const value = parameterValues[parameter.id];
    if (value === undefined || value === "" || (Array.isArray(value) && !value.length)) return;
    const converted = convertParameterValue(parameter, value);
    if (!converted) return;
    const describesProduct = parameter.options?.describesProduct === true || parameter.requiredForProduct === true;
    if (describesProduct && !isConditionParameter(normalizeText(parameter.name))) productParameters.push(converted);
    else offerParameters.push(converted);
  });
  return { productParameters, offerParameters };
}

function convertParameterValue(parameter, value) {
  if (parameter.type === "dictionary") {
    const valuesIds = Array.isArray(value) ? value.filter(Boolean) : [value].filter(Boolean);
    return valuesIds.length ? { id: parameter.id, valuesIds } : null;
  }
  const values = Array.isArray(value) ? value.filter(Boolean).map(String) : [String(value)];
  return values.length ? { id: parameter.id, values } : null;
}

function normalizePriceAmount(value) {
  return Number(String(value).replace(",", ".")).toFixed(2);
}

function normalizeProvince(value) {
  const text = normalizeText(value || "kujawsko-pomorskie");
  const provinces = [
    ["DOLNOSLASKIE", "dolnoslaskie dolny slask"],
    ["KUJAWSKO_POMORSKIE", "kujawsko pomorskie kujawy pomorskie"],
    ["LUBELSKIE", "lubelskie"],
    ["LUBUSKIE", "lubuskie"],
    ["LODZKIE", "lodzkie lodz"],
    ["MALOPOLSKIE", "malopolskie malopolska"],
    ["MAZOWIECKIE", "mazowieckie mazowsze warszawa"],
    ["OPOLSKIE", "opolskie"],
    ["PODKARPACKIE", "podkarpackie"],
    ["PODLASKIE", "podlaskie"],
    ["POMORSKIE", "pomorskie"],
    ["SLASKIE", "slaskie slask"],
    ["SWIETOKRZYSKIE", "swietokrzyskie"],
    ["WARMINSKO_MAZURSKIE", "warminsko mazurskie warmia mazury"],
    ["WIELKOPOLSKIE", "wielkopolskie wielkopolska poznan"],
    ["ZACHODNIOPOMORSKIE", "zachodniopomorskie zachodnio pomorskie"]
  ];
  const matched = provinces.find(([code, words]) => normalizeText(code).includes(text) || words.includes(text) || text.includes(normalizeText(code)));
  return matched?.[0] || String(value || "KUJAWSKO_POMORSKIE").trim().toUpperCase().replace(/[\s-]+/g, "_");
}

function toBase64Utf8(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary);
}

function findPhotoUrl(name) {
  return state.localPhotosByName.get(name)?.url || "";
}

function editProduct(id) {
  const product = state.products.find((item) => item.id === id);
  if (!product) return;
  if (publishingProducts.has(id)) return;
  if(product.ovokoNativeStarted&&!product.ovokoResult?.done){showToast("Rozpoczety szkic Ovoko: sprawdz wynik lub ponow tylko Ovoko.");return;}
  if(window.PublishedForm&&!window.PublishedForm.canLeave())return;
  window.PublishedForm?.reset();
  ownOffers.clear();
  clearTimeout(categoryLookupTimer); categoryLookupVersion++; categoryDetailsVersion++;
  activeProductId = id;
  partNumber.value = product.enteredPartNumber || "";
  titleInput.value = product.title || "";
  categoryInput.innerHTML = `<option value="${escapeHtml(product.categoryId || "")}">${escapeHtml(product.category || "Wybierz kategorię")}</option>`;
  categoryInput.value = product.categoryId || "";
  state.categoryId = product.categoryId || "";
  catalogLink.restore(product.catalogProduct, product.catalogLinkRequested ?? Boolean(product.catalogProduct));
  categorySelection = product.categorySelection?.mode === "auto" ? { mode: "auto", query: product.categorySelection.query || "" } : { mode: state.categoryId ? "manual" : "auto", query: "" };
  categoryLocked = Boolean(state.categoryId) && categorySelection.mode === "manual";
  state.parameterValues = { ...(product.parameterValues || {}) };
  categoryStatus.textContent = product.categoryId ? `Wybrana kategoria Allegro · ID: ${product.categoryId}` : "Wybierz kategorię Allegro";
  priceInput.value = product.price || "";
  stockInput.value = product.stock || "1";
  stockUnitInput.value = product.stockUnit || "UNIT";
  invoiceOptions.restore(product.invoice, product.taxSettings);
  marketedBeforeGpsrInput.checked = product.marketedBeforeGPSRObligation !== false;
  gpsrDetails.open = !marketedBeforeGpsrInput.checked;
  renderComplianceInputs(product);
  safetyInformationInput.value = product.safetyInformation || "";
  state.selectedPhotoNames = [...(product.photoNames || [])];
  previewPhotoName = state.selectedPhotoNames[0] || previewPhotoName;
  shippingRateExplicit = product.shippingRateExplicit === true;
  restoreShippingPreference(product.shippingRateId || "", shippingRateExplicit || Boolean(product.allegroOfferId));
  renderShippingRateButtons();
  renderAfterSalesInputs(product);
  state.appendedPartNumber = product.enteredPartNumber || "";
  state.selectedVehicleId = product.selectedVehicleId || "";
  state.quickVehicle=product.vehicleSnapshot||null;
  window.ListingOvoko?.restore(product);
  state.descriptionText = product.descriptionText || "Czesc uzywana. Stan do sprawdzenia.";
  state.descriptionFullLayout = product.descriptionFullLayout === true;
  state.descriptionVehicleFull = product.descriptionVehicleFull || "";
  state.vehicleDescriptionBlock = product.vehicleDescriptionBlock || null;
  state.sourceVehicleTitle = product.sourceVehicleTitle || "";
  state.descriptionManuallyEdited = Boolean(product.descriptionText);
  descriptionTextInput.value = state.descriptionText;
  suggestionPanel.classList.remove("hidden");
  summaryCard.classList.remove("hidden");
  addButton.textContent = "Zapisz zmiany";
  updateSummary();
  if (state.categoryId) loadCategoryDetails(state.categoryId);
  renderPhotos();
  renderProducts();
  const activeCard = [...productList.querySelectorAll(".product-card")].find(card => card.dataset.productId === id);
  if(window.PublishedForm?.isPublished(product))void window.PublishedForm.open(product);
  if (activeCard) {
    const listBounds = productList.getBoundingClientRect(), cardBounds = activeCard.getBoundingClientRect();
    const top = listBounds.top + productList.clientTop, bottom = top + productList.clientHeight;
    if (cardBounds.top < top || cardBounds.bottom > bottom) {
      productList.scrollTo({ top: productList.scrollTop + cardBounds.top - top, behavior: "instant" });
    }
  }
  if (!window.BetaAIBatchRunning) (window.BetaMode === "standard" ? summaryCard : document.querySelector(".photos-card"))?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function navigateProduct(direction) {
  if (!state.products.length) return;
  const currentId = activeProductId;
  if (activeProductId) saveActiveProductDraft();
  const currentIndex = state.products.findIndex((product) => product.id === currentId);
  const startIndex = currentIndex >= 0 ? currentIndex : direction > 0 ? -1 : 0;
  const nextIndex = (startIndex + direction + state.products.length) % state.products.length;
  editProduct(state.products[nextIndex].id);
}

function saveActiveProductDraft() {
  const product = state.products.find((item) => item.id === activeProductId);
  if (!product) return;
  if(window.PublishedForm?.isPublished(product))return;
  if(product.ovokoNativeStarted||publishingProducts.has(product.id))return;
  const draft = getFormProduct(product.id);
  window.CatalogNumberOptions?.capture(draft, state.requiredParameters);
  Object.assign(product, draft);
  renderProducts();
}

function getFormProduct(id) {
  const product = { id };
  product.title = titleInput.value.trim();
  product.enteredPartNumber = partNumber.value.trim();
  product.catalogProduct = catalogLink.get();
  product.catalogLinkRequested = catalogLink.requested();
  product.allegroPartNumber = product.title;
  product.brand = getPreferredManufacturer();
  product.category = categoryInput.options[categoryInput.selectedIndex]?.textContent || "";
  product.categoryId = state.categoryId;
  product.categorySelection = { ...categorySelection };
  product.categoryPath = product.category;
  product.parameterValues = { ...state.parameterValues };
  product.price = priceInput.value.trim();
  product.stock = Number(stockInput.value);
  product.stockUnit = stockUnitInput.value;
  product.invoice = invoiceOptions.get();
  product.taxSettings = invoiceOptions.getTaxSettings();
  product.marketedBeforeGPSRObligation = marketedBeforeGpsrInput.checked;
  product.responsibleProducerId = responsibleProducerInput.value;
  product.responsiblePersonId = responsiblePersonInput.value;
  product.safetyInformation = safetyInformationInput.value.trim();
  Object.assign(product, getShippingSelection());
  product.returnPolicyId = returnPolicyInput.value;
  product.returnPolicyName = returnPolicyInput.options[returnPolicyInput.selectedIndex]?.textContent || "";
  product.impliedWarrantyId = impliedWarrantyInput.value;
  product.impliedWarrantyName = impliedWarrantyInput.options[impliedWarrantyInput.selectedIndex]?.textContent || "";
  product.warrantyId = warrantyInput.value;
  product.warrantyName = warrantyInput.options[warrantyInput.selectedIndex]?.textContent || "";
  product.photoNames = [...state.selectedPhotoNames];
  product.image = findPhotoUrl(product.photoNames[0]);
  product.description = buildDescriptionModel();
  product.descriptionText = state.descriptionText;
  product.descriptionFullLayout = state.descriptionFullLayout === true;
  product.descriptionVehicleFull = getSelectedVehicle()?.full || state.descriptionVehicleFull || "";
  product.vehicleDescriptionBlock = state.vehicleDescriptionBlock || null;
  product.sourceVehicleTitle = state.sourceVehicleTitle || "";
  product.selectedVehicleId = state.selectedVehicleId;
  product.vehicleSnapshot = getSelectedVehicle() ? {...getSelectedVehicle()} : null;
  product.ovokoListing = window.ListingOvoko?.capture(getSelectedVehicle()) ?? state.products.find(item => item.id === id)?.ovokoListing;
  return product;
}

function updateProductNavigation() {
  const activeIndex = state.products.findIndex((product) => product.id === activeProductId);
  const hasProducts = state.products.length > 0;
  previousProductButton.disabled = !hasProducts;
  nextProductButton.disabled = !hasProducts;
  activeProductLabel.textContent = activeIndex >= 0
    ? `Aukcja ${activeIndex + 1} z ${state.products.length}`
    : `Nowa aukcja · zapisanych: ${state.products.length}`;
}

function formatPrice(price) {
  return Number(price).toFixed(2).replace(".", ",");
}

function escapeHtml(value) {
  const div = document.createElement("div");
  div.textContent = value;
  return div.innerHTML;
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(showToast.timeout);
  showToast.timeout = setTimeout(() => toast.classList.remove("visible"), 3200);
}

function photoHasPublishedReference(photo) {
  return state.products.some(product => product.photoNames?.includes(photo.name) && (product.allegroOfferId || product.ovokoNativeStarted || product.ovokoResult?.done));
}
window.ListingStatus?.mount({products:()=>state.products,render:()=>renderProducts(),request:apiRequest,connected:()=>state.allegroConnected,busy:product=>publishingProducts.has(product.id)||batchPublishing,notify:showToast});
window.WorkspacePhotoEditor = window.PhotoEditor?.mount({
  current: () => state.localPhotosByName.get(previewPhotoName),
  photos: () => state.localPhotosByName.values(),
  owner: () => window.BetaOwner || state.catalogNumberOwner,
  canRestore: photo => !photo.rotating && !photoHasPublishedReference(photo),
  canEdit: photo => !batchPublishing && !publishingProducts.size && !window.BetaAIBatchRunning && (!window.BetaWorkflow || window.BetaWorkflow.canEdit()) && !photoHasPublishedReference(photo),
  notify: showToast,
  replace(photo, file) {
    if (photoHasPublishedReference(photo)) throw Error("Zdjecia opublikowanej oferty pozostaja bez zmian.");
    photo.originalDiskFile ||= photo.originalFile || photo.file;
    const url = URL.createObjectURL(file);
    URL.revokeObjectURL(photo.url);
    photo.file = photo.originalFile = file; photo.url = url;
    state.photoRotations.set(photo.name, 0);
    for (const product of state.products) if (product.betaPhotoCodes) delete product.betaPhotoCodes[photo.name];
    renderPhotos(); renderProducts();
    document.dispatchEvent(new Event("wystawiacz-session-change"));
  }
});
window.ListingOvoko?.mount({selected:getSelectedVehicle,toast:showToast,upload:product=>uploadProductImages(product),publishCurrent:publishCurrentTarget,useHistory(vehicle){useVehicle(vehicle.id,vehicle);}});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = fileURLToPath(new URL("../", import.meta.url)), native = createRequire(import.meta.url), cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file).exports;
  const module = { exports: {} }; cache.set(file, module);
  const source = ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  new Function("require", "module", "exports", source)(name => name.startsWith(".") ? load(path.resolve(path.dirname(file), name + ".ts")) : native(name), module, module.exports);
  return module.exports;
}
const { handleBetaApi } = load(path.join(root, "lib/beta-api.ts"));
const { labelResult } = load(path.join(root, "lib/label-ocr.ts"));
const parsedLabel=value=>labelResult({status:"completed",output:[{type:"message",content:[{type:"output_text",text:JSON.stringify(value)}]}]});
const grounded=parsedLabel({lines:["0 261 201 110","S118731201 A 1663000880","DV4T-15K866-BJ"],numbers:[
 {number:"0 261 201 110",lineIndex:0,kind:"supplier",legibility:"clear"},
 {number:"0261201110",lineIndex:0,kind:"supplier",legibility:"clear"},
 {number:"A1669000518",lineIndex:0,kind:"oem",legibility:"clear"},
 {number:"S118731201 A 1663000880",lineIndex:1,kind:"unknown",legibility:"clear"},
 {number:"DV4T15K866BJ",lineIndex:2,kind:"oem",legibility:"clear"}
],warnings:[]});
assert.deepEqual(grounded.numbers.map(item=>item.number),["0 261 201 110"],"Reject ungrounded/joined numbers and merge whitespace variants without changing visible formatting");
assert.deepEqual(parsedLabel({lines:[],numbers:[],warnings:[],codes:["qr","barcode","qr"]}).codes,["qr","barcode"],"Code detection is independent of legible part numbers");
assert.throws(()=>parsedLabel({lines:[],numbers:[],warnings:[],codes:["guessed-number"]}),/schema/);
const report61=['dane_1','dane_2','dane_3','PBT-GF30','12V','0261 S16 707','169102698R'];
assert.deepEqual(parsedLabel({lines:report61,numbers:report61.map((number,lineIndex)=>({number,lineIndex,kind:lineIndex===5?'supplier':'oem',legibility:'clear'})),warnings:[]}).numbers.map(item=>item.number),['0261 S16 707','169102698R'],'Keep Bosch and vehicle references; reject model placeholders, plastic grade and voltage');
const originalFetch = globalThis.fetch;
let admin = true, suspended = false, entitled = false, user = 1, calls = [], invalid = false, providerError = null, queued = false, customProposal = null, responseStatus='completed',incompleteReason='unknown',backgroundError=null;
const proposal = () => ({partName:"Pompa ABS",partNumber:"1234567",side:null,conditionNotes:null,pricePLN:invalid?"-10":"200",location:"B3",description:null,vehicleId:null,categoryId:null,parameters:[],evidence:["partName","partNumber","pricePLN","location"].map(field=>({field,source:"comment",detail:"Komentarz sprzedawcy",url:null})),warnings:["Sprawdz numer czesci"],questions:[]});
const owner = () => `00000000-0000-0000-0000-${String(user).padStart(12, "0")}`;
const env = { SUPABASE_SERVICE_ROLE_KEY: "db-key", BETA_AI_ENABLED: "true", OPENAI_API_KEY: "fixture-secret" };
const sentContext=body=>JSON.parse(body.input.find(item=>item.role==="user").content);
const sentInstructions=body=>body.input.filter(item=>item.role==="developer").map(item=>item.content).join("\n");
const request = (path, method = "GET", body, origin = true) => new Request(`https://beta.test/api/beta${path}`, { method, headers: { Authorization: "Bearer fixture", ...(origin ? { Origin: "https://beta.test" } : {}), ...(typeof body === "string" ? { "Content-Type": "application/json" } : {}) }, body });
globalThis.fetch = async (input, options = {}) => {
  const url = new URL(input);
  if (url.pathname === "/auth/v1/user") return Response.json({ id: owner(), email_confirmed_at: new Date().toISOString() });
  if (url.pathname.includes("customer_accounts")) return Response.json([{ owner_id: owner(), suspended, company: {}, access_mode: entitled ? "free" : "standard" }]);
  if (url.pathname.includes("account_admins")) return Response.json(admin ? [{ owner_id: owner() }] : []);
  assert.equal(url.origin, "https://api.openai.com"); calls.push({ url, options });
  assert.equal(new Headers(options.headers).get("Authorization"), "Bearer fixture-secret");
  if (providerError) {
    if (providerError.timeout) throw new DOMException("fixture-secret", "TimeoutError");
    return providerError.html ? new Response("<html>fixture-secret</html>", { status: providerError.status }) : Response.json({ error: { code: providerError.code, message: "fixture-secret: private comment" } }, { status: providerError.status, headers: { "x-request-id": "req_fixture_123" } });
  }
  if (url.pathname.endsWith("/transcriptions")) return Response.json({ text: "Pompa ABS, numer 1234567, cena 200 zl." });
  if(options.method==="POST"){
    const inputBody = JSON.parse(options.body);
    if(inputBody.text?.format?.name==='main_part_number'){
      assert.equal(inputBody.store,false);assert.equal(inputBody.tools[0].type,'web_search');assert.equal(inputBody.model,'gpt-4.1-mini');
      assert.equal(typeof inputBody.input,'string');assert.equal(inputBody.input.includes('data:image/'),false,'Number selection sends text only');
      return Response.json({status:'completed',output:[{type:'web_search_call',action:{sources:[{url:'https://example.com/catalog'}]}},{type:'message',content:[{type:'output_text',text:JSON.stringify({index:0,reason:'OE producenta auta',needsReview:false,oem:true,sourceUrl:'https://example.com/catalog',matchText:'OEM 9801916680',partName:'Modul nadwozia'})}]}]});
    }
    if (inputBody.text?.format?.name === "part_label") {
      assert.equal(inputBody.store, false); assert.equal(inputBody.input[0].content[1].detail, "high");
      assert.equal(inputBody.tools, undefined, "OCR only reads the label, never web instructions");
      return Response.json({status:"completed",output:[{type:"message",content:[{type:"output_text",text:JSON.stringify({lines:["DV4T-15K866-BJ","A1669000518"],numbers:[{number:"DV4T-15K866-BJ",lineIndex:0,kind:"oem",legibility:"clear"},{number:"A1669000518",lineIndex:1,kind:"unknown",legibility:"uncertain"}],warnings:["Sprawdz koncowke."]})}]}]});
    }
    assert.equal(inputBody.model,sentContext(inputBody).review?env.BETA_AI_REVIEW_MODEL||"gpt-6.2-astra":env.BETA_AI_MODEL||"gpt-6.2-sol");assert.equal(inputBody.reasoning.effort,sentContext(inputBody).review?'medium':'low');assert.equal(inputBody.max_output_tokens,16384);
    assert.equal(inputBody.background,true);assert.equal(inputBody.store,true);assert.equal(inputBody.text.format.strict,true);
    assert.equal(inputBody.input[0].role,"developer","Stable instructions precede changing auction data");
    assert.equal(inputBody.instructions,undefined);
    const context=sentContext(inputBody);
    assert.deepEqual(inputBody.tools,context.useWeb?[{type:"web_search",search_context_size:"medium"}]:undefined);
    if(queued)return Response.json({id:"resp_fixture",status:"in_progress"});
  }else{assert.equal(options.method,"GET");assert.equal(url.pathname,"/v1/responses/resp_fixture");assert.equal(options.body,undefined);}
  return Response.json({id:'resp_fixture',status:responseStatus,error:backgroundError,incomplete_details:{reason:incompleteReason},usage:{output_tokens:8192,output_tokens_details:{reasoning_tokens:8100}},output:[{type:"web_search_call",action:{sources:[{url:"https://example.com/part"}]}},{type:"message",content:[{type:"output_text",text:JSON.stringify(customProposal||proposal()),annotations:[]}]}]});
};
try {
  assert.equal((await handleBetaApi(new Request("https://beta.test/api/beta/status"), env)).status, 401);
  admin = false; assert.equal((await handleBetaApi(request("/status"), env)).status, 403); admin = true;
  const releasedRequest = (path, method = "GET", body, origin = true) => {
    const original = request(path, method, body, origin);
    return new Request(original.url.replace('/api/beta/', '/api/listing-tools/'), original);
  };
  admin = false;
  const releasedEnv = { ...env, BILLING_ENFORCED: "true" };
  assert.equal((await handleBetaApi(new Request('https://beta.test/api/listing-tools/status'), releasedEnv)).status, 401);
  assert.equal((await handleBetaApi(request('/status?release=1'), releasedEnv)).status, 403, 'A query flag never opens admin Beta');
  let releasedStatus = await (await handleBetaApi(releasedRequest('/status'), releasedEnv)).json();
  assert.equal(releasedStatus.allowed, true, 'An expired account can still open its isolated drafts');
  assert.equal(releasedStatus.aiEnabled, false);
  assert.equal(releasedStatus.publishing, false);
  assert.equal((await handleBetaApi(releasedRequest('/suggest', 'POST', JSON.stringify({comment:'Pompa'})), releasedEnv)).status, 403);
  entitled = true;
  releasedStatus = await (await handleBetaApi(releasedRequest('/status'), releasedEnv)).json();
  assert.equal(releasedStatus.owner, owner());
  assert.equal(releasedStatus.aiEnabled, true);
  assert.equal(releasedStatus.publishing, true);
  assert.equal((await handleBetaApi(releasedRequest('/status'), {...releasedEnv, BETA_ENABLED:'false'})).status, 200);
  assert.equal((await handleBetaApi(releasedRequest('/status'), {...releasedEnv, LISTING_TOOLS_ENABLED:'false'})).status, 403);
  suspended = true;
  assert.equal((await handleBetaApi(releasedRequest('/status'), releasedEnv)).status, 403);
  suspended = false;
  assert.equal((await handleBetaApi(releasedRequest('/suggest','POST',JSON.stringify({comment:'Pompa'}),false), releasedEnv)).status, 403);
  entitled = false; admin = true;
  suspended = true; assert.equal((await handleBetaApi(request("/status"), env)).status, 403); suspended = false;
  assert.equal((await handleBetaApi(request("/status"), { ...env, BETA_ENABLED: "false" })).status, 403);
  const status = await (await handleBetaApi(request("/status"), env)).json();
  assert.equal(status.model,"gpt-6.2-sol");assert.equal(status.ocrModel,"gpt-4.1-mini");assert.equal(status.reviewModel,"gpt-6.2-astra");assert.equal(status.ocrReviewModel,"gpt-4.1");
  assert.equal((await(await handleBetaApi(request('/status'),{...env,BETA_AI_MODEL:'gpt-6.2-astra'})).json()).model,'gpt-6.2-astra','Status shows the actual server override, not a misleading cheaper default');
  assert.equal(status.owner, owner()); assert.equal(status.publishing, false); assert.equal(status.aiEnabled, true); assert.ok(!JSON.stringify(status).includes("fixture-secret"));
  assert.equal((await handleBetaApi(request("/suggest", "POST", JSON.stringify({ comment: "test" }), false), env)).status, 403);
  assert.equal((await handleBetaApi(request("/suggest", "POST", JSON.stringify({ comment: "test" })), { ...env, BETA_AI_ENABLED: "false" })).status, 503);
  assert.equal(calls.length, 0, "Disabled AI and unauthorized requests never reach provider");
  const response = await handleBetaApi(request("/suggest", "POST", JSON.stringify({ comment: "Pompa ABS 1234567, cena 200 zl, B3" })), env);
  assert.equal(response.status, 200); assert.equal((await response.json()).proposal.pricePLN, "200");
  invalid = true; user++; const invalidPrice=await handleBetaApi(request("/suggest", "POST", JSON.stringify({ comment: "Pompa" })), env);assert.equal(invalidPrice.status,200);assert.equal((await invalidPrice.json()).proposal.pricePLN,null);invalid = false;
  for(const [fixture,stage] of [[{...proposal(),evidence:null},'schema'],[null,'incomplete']]){
    user++;customProposal=fixture;responseStatus=stage==='incomplete'?'incomplete':'completed';
    const invalidResult=await handleBetaApi(request('/suggest','POST',JSON.stringify({comment:'Pompa 1234567'})),env);
    assert.equal(invalidResult.status,502);const diagnostic=await invalidResult.json();assert.equal(diagnostic.errorCode,'invalid_ai_result');assert.equal(diagnostic.validationStage,stage);assert.match(diagnostic.message,new RegExp(stage));assert.equal(JSON.stringify(diagnostic).includes('fixture-secret'),false);
  }
  customProposal=null;responseStatus='completed';
  for(const reason of ['max_output_tokens','content_filter','fixture-secret']){
    user++;responseStatus='incomplete';incompleteReason=reason;
    const response=await handleBetaApi(request('/suggest','POST',JSON.stringify({comment:'Pompa 1234567'})),env),data=await response.json();
    assert.equal(response.status,502);assert.equal(data.errorCode,'invalid_ai_result');assert.equal(data.incompleteReason,reason==='fixture-secret'?'unknown':reason);assert.equal(data.outputTokens,8192);assert.equal(data.reasoningTokens,8100);assert.equal(data.proposal,undefined,'Never apply even parseable output from an incomplete response');assert.equal(JSON.stringify(data).includes('fixture-secret'),false);
  }
  responseStatus='completed';incompleteReason='unknown';
  for(const [code,status,stopQueue] of [['credit_balance_exhausted',429,true],['insufficient_quota',429,true],['rate_limit_exceeded',429,false],['server_error',502,false]]){
    user++;responseStatus='failed';backgroundError={code,message:'fixture-secret private input'};
    const response=await handleBetaApi(request('/suggest','POST',JSON.stringify({comment:'Pompa 1234567'})),env),data=await response.json();
    assert.equal(response.status,status);assert.equal(data.errorCode,code);assert.equal(data.stopQueue,stopQueue);assert.equal(data.terminal,true);assert.equal(data.providerState,'failed');assert.equal(data.responseId,'resp_fixture');assert.equal(data.model,'gpt-6.2-sol');assert.equal(JSON.stringify(data).includes('fixture-secret'),false);assert.equal(data.message.includes('incomplete'),false,'Background failure is not mislabelled as incomplete');
  }
  responseStatus='cancelled';backgroundError=null;user++;
  const cancelled=await handleBetaApi(request('/suggest','POST',JSON.stringify({comment:'Pompa'})),env);assert.equal(cancelled.status,409);assert.equal((await cancelled.json()).errorCode,'provider_cancelled');
  responseStatus='completed';
  user++; assert.equal((await handleBetaApi(request("/suggest", "POST", JSON.stringify({ comment: "" })), env)).status, 400);
  assert.equal((await handleBetaApi(request("/suggest", "POST", JSON.stringify({ comment: "x".repeat(20000) })), env)).status, 400);
  assert.equal((await handleBetaApi(request("/suggest", "POST", JSON.stringify({ comment: "x".repeat(270000) })), env)).status, 413);
  user++;
  const form = new FormData(); form.set("audio", new Blob(["mock recording"], { type: "audio/webm" }), "voice.webm");
  assert.equal((await handleBetaApi(request("/transcribe", "POST", form), env)).status, 200);
  const audioCall = calls.at(-1); assert.equal(audioCall.options.body.get("language"), "pl");
  user++;
  for (let i = 0; i < 6; i++) assert.equal((await handleBetaApi(request("/suggest", "POST", JSON.stringify({ comment: "Pompa" })), env)).status, 200);
  assert.equal((await handleBetaApi(request("/suggest", "POST", JSON.stringify({ comment: "Pompa" })), env)).status, 429);
  const diagnosticCases = [
    { status: 401, code: "invalid_api_key", expected: /OPENAI_API_KEY/ },
    { status: 429, code: "insufficient_quota", expected: /budzetu API/ },
    { status: 429, code: "rate_limit_exceeded", expected: /limit zapytan/ },
    { status: 403, code: "insufficient_permissions", expected: /uprawnien/ },
    { status: 404, code: "model_not_found", expected: /model nie istnieje/ },
    { status: 400, code: "invalid_json_schema", expected: /format zapytania/ },
    { status: 503, code: "fixture-secret", expected: /chwilowo niedostepne/ },
    { status: 502, html: true, expected: /chwilowo niedostepne/ }
  ];
  for (const failure of diagnosticCases) {
    user++; providerError = failure;
    const response = await handleBetaApi(request("/suggest", "POST", JSON.stringify({ comment: "Pompa" })), env);
    const data = await response.json();
    assert.equal(response.status, failure.status === 429 ? 429 : 502);
    assert.match(data.message, failure.expected);
    assert.equal(data.providerStatus, failure.status);
    assert.ok(!JSON.stringify(data).includes("fixture-secret") && !JSON.stringify(data).includes("private comment"), "Diagnostics never expose raw messages or keys");
  }
  user++; providerError = { status: 401, code: "invalid_api_key" };
  const audioFailure = await (await handleBetaApi(request("/transcribe", "POST", form), env)).json();
  assert.match(audioFailure.message, /transkrypcja; HTTP 401/);
  user++; providerError = { timeout: true };
  const timeout = await handleBetaApi(request("/suggest", "POST", JSON.stringify({ comment: "Pompa" })), env);
  assert.equal(timeout.status, 504); assert.equal((await timeout.json()).errorCode, "provider_timeout");
  providerError = null;
  user++;queued=true;
  const payload={comment:"Pompa ABS 1234567",context:{vehicles:[{id:"car1",full:"Volkswagen Golf VII WVWZZZ1KZAW000001",privateSecret:"do-not-send"}],categories:[{id:"123",name:"Pompy"}],parameters:[{id:"p1",name:"Strona",type:"dictionary",dictionary:[{id:"left",value:"lewa"}]}]}};
  const task=await(await handleBetaApi(request("/suggest","POST",JSON.stringify(payload)),env)).json();
  assert.equal(task.pending,true);assert.ok(task.job);const count=calls.length;
  assert.ok(!JSON.stringify(JSON.parse(calls.at(-1).options.body).input).includes("do-not-send"));
  assert.ok(!JSON.stringify(JSON.parse(calls.at(-1).options.body).input).includes("WVWZZZ1KZAW000001"));
  const polled=await handleBetaApi(request("/suggest","POST",JSON.stringify({...payload,job:task.job})),{...env,BETA_AI_MODEL:"gpt-6.2-astra"});
  assert.equal(polled.status,200);assert.equal(calls.length,count+1);assert.equal(calls.at(-1).options.method,"GET");
  assert.equal((await polled.json()).model,"gpt-6.2-sol","Model configuration changes never start another paid job or invalidate existing polling");
  const reviewTask=await(await handleBetaApi(request('/suggest','POST',JSON.stringify({...payload,review:true})),env)).json();
  assert.equal(reviewTask.model,'gpt-6.2-astra');
  const reviewPoll=await handleBetaApi(request('/suggest','POST',JSON.stringify({...payload,review:true,job:reviewTask.job})),env);
  assert.equal(reviewPoll.status,200);assert.equal(calls.at(-1).options.method,'GET','Review polling reuses its paid response');
  assert.equal((await handleBetaApi(request('/suggest','POST',JSON.stringify({...payload,job:reviewTask.job})),env)).status,409,'Review tickets cannot be replayed as a different analysis stage');
  for(const changed of [{...payload,job:task.job+"x"},{...payload,comment:"zmiana",job:task.job}])assert.equal((await handleBetaApi(request("/suggest","POST",JSON.stringify(changed)),env)).status,409);
  user++;assert.equal((await handleBetaApi(request("/suggest","POST",JSON.stringify({...payload,job:task.job})),env)).status,409);
  queued=false;customProposal={...proposal(),vehicleId:"car1",categoryId:"123",parameters:[{id:"p1",values:[],valueIds:["left"]},{id:"p1",values:[],valueIds:["fake"]},{id:"unknown",values:["x"],valueIds:[]}],description:"Verified web description",evidence:[...proposal().evidence,{field:"vehicleId",source:"vehicle",detail:"Selected car",url:null},{field:"categoryId",source:"comment",detail:"Pump",url:null},{field:"parameter:p1",source:"comment",detail:"Left",url:null},{field:"description",source:"web",detail:"Injected URL",url:"https://not-returned.example/part"}]};
  user++;const grounded=await(await handleBetaApi(request("/suggest","POST",JSON.stringify(payload)),env)).json();
  assert.equal(grounded.proposal.description,null,"Unreturned web citations cannot ground a field");
  assert.equal(grounded.proposal.vehicleId,"car1");assert.deepEqual(grounded.proposal.parameters,[{id:"p1",values:[],valueIds:["left"]}]);
  customProposal.vehicleId="other-account-car";user++;const invalidVehicle=await handleBetaApi(request("/suggest","POST",JSON.stringify(payload)),env);assert.equal(invalidVehicle.status,200);const withoutVehicle=await invalidVehicle.json();assert.equal(withoutVehicle.proposal.vehicleId,null);assert.equal(withoutVehicle.proposal.partName,"Pompa ABS");
  customProposal=null;user++;assert.equal((await handleBetaApi(request("/suggest","POST","null"),env)).status,400);
  user++;assert.equal((await handleBetaApi(request("/suggest","POST",JSON.stringify({comment:"Pompa",useWeb:false})),env)).status,200);
  const date=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Warsaw",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  const remembered={...payload,comment:"Dzisiaj wystawiamy uzywane. Pompa 1234567",context:{...payload.context,categoryId:"123",memory:{date,today:"Czesci uzywane",permanent:"Krotki opis",styleExamples:[{id:"11",categoryId:"123",title:"Stary numer 999",description:"Krotki opis poprzedniej czesci"}]},fixedRules:{catalogMode:"number",catalogSuffix:"TEST",lockedParameterIds:["p1"]}}};
  customProposal={...proposal(),conditionNotes:"Uzywana",evidence:[...proposal().evidence,{field:"conditionNotes",source:"memory",detail:"Dzisiejsze ustalenie",url:null},{field:"parameter:p1",source:"memory",detail:"Rule",url:null}],parameters:[{id:"p1",values:[],valueIds:["left"]}],memorySuggestions:[{scope:"today",text:"Dzisiaj wystawiamy uzywane.",quote:"Dzisiaj wystawiamy uzywane."},{scope:"permanent",text:"Invented rule",quote:"This quote is not in the comment"}]};
  user++;const withMemory=await(await handleBetaApi(request("/suggest","POST",JSON.stringify(remembered)),env)).json();
  assert.equal(withMemory.proposal.conditionNotes,"Uzywana");assert.deepEqual(withMemory.proposal.parameters,[],"Model cannot change protected catalog parameters");
  assert.equal(withMemory.proposal.memorySuggestions.length,1,"Only exact user quotes can propose memory updates");
  const sent=sentContext(JSON.parse(calls.at(-1).options.body));
  assert.equal(sent.context.memory.today,"Czesci uzywane");assert.equal(sent.context.fixedRules.catalogSuffix,"TEST");
  assert.match(sentInstructions(JSON.parse(calls.at(-1).options.body)),/tytule ORAZ opisie/);
  customProposal.title="Pompa ABS LEWA Z DEMONTAZU 1234567";customProposal.evidence.push({field:"title",source:"comment",detail:"Pompa i strona z komentarza, uklad wg zasad",url:null});user++;
  const titled=await(await handleBetaApi(request("/suggest","POST",JSON.stringify(remembered)),env)).json();assert.equal(titled.proposal.title,customProposal.title);
  assert.ok(JSON.parse(calls.at(-1).options.body).text.format.schema.required.includes("title"));
  customProposal.title="x".repeat(76);user++;const longTitle=await handleBetaApi(request("/suggest","POST",JSON.stringify(remembered)),env);assert.equal(longTitle.status,200);const withoutTitle=await longTitle.json();assert.equal(withoutTitle.proposal.title,null);assert.equal(withoutTitle.proposal.partName,"Pompa ABS");customProposal.title=null;
  assert.match(sentInstructions(JSON.parse(calls.at(-1).options.body)),/WYLACZNIE wzorce tonu/);
  remembered.context.memory.date="2000-01-01";user++;
  await handleBetaApi(request("/suggest","POST",JSON.stringify(remembered)),env);
  assert.equal(sentContext(JSON.parse(calls.at(-1).options.body)).context.memory.today,"","Expired daily instructions never reach model");
  customProposal.description="Old part facts copied from style";customProposal.evidence.push({field:"description",source:"style",detail:"Old listing",url:null});user++;
  const copied=await(await handleBetaApi(request("/suggest","POST",JSON.stringify(remembered)),env)).json();
  assert.equal(copied.proposal.description,null,"Style examples alone cannot establish facts in a new description");
  remembered.context.categoryId="456";user++;await handleBetaApi(request("/suggest","POST",JSON.stringify(remembered)),env);
  assert.deepEqual(sentContext(JSON.parse(calls.at(-1).options.body)).context.memory.styleExamples,[],"Server rejects samples of a different category");
  customProposal=null;
  remembered.context.memory.permanent="To sa uzywane czesci. Nie pisz uzywany w tytule i opisie. Gdy auto nie pasuje do listy, nie wstawiaj jego danych.";
  user++; await handleBetaApi(request("/suggest","POST",JSON.stringify(remembered)),env);
  const editorialRequest=JSON.parse(calls.at(-1).options.body);
  assert.ok(sentInstructions(editorialRequest).includes(remembered.context.memory.permanent),"Approved editorial rules reach the instruction layer, not just untrusted part data");
  assert.match(sentInstructions(editorialRequest),/stan nadal moze trafic do parametru Stan/);
  assert.match(sentInstructions(editorialRequest),/vehicleId=null/);
  remembered.context.memory.currentOrdinal=5;
  remembered.context.memory.sessionExamples=[1,2,3,4,5].map(ordinal=>({ordinal,categoryId:"123",title:`Przyklad ${ordinal}`,description:"**{{CZESC}}**\n\n{{AUTO}}",pricePLN:"999",secret:"omit"}));
  user++;await handleBetaApi(request("/suggest","POST",JSON.stringify(remembered)),env);
  const sessionRequest=JSON.parse(calls.at(-1).options.body),sessionMemory=sentContext(sessionRequest).context.memory;
  assert.deepEqual(sessionMemory.sessionExamples.map(example=>example.ordinal),[1,2,3,4],"First four remain available even before category matching; current auction excluded");
  assert.equal(sessionMemory.currentOrdinal,5);
  assert.ok(!JSON.stringify(sessionMemory).includes("secret"));
  assert.equal(sessionMemory.sessionExamples[0].pricePLN,undefined);
  assert.match(sentInstructions(sessionRequest),/zamiast prosic o ich wklejenie/);
  remembered.context.memory.sessionExamples=Array.from({length:9},(_,i)=>({ordinal:i+1}));user++;
  assert.equal((await handleBetaApi(request("/suggest","POST",JSON.stringify(remembered)),env)).status,400);
  const photoInput={comment:"Modul nadwozia",context:{labelNumbers:[{number:"98 019 166 80",kind:"unknown"}]}};
  customProposal={...proposal(),partNumber:"9801916680",evidence:[{field:"partNumber",source:"web",detail:"OEM 9801916680 - modul nadwozia",url:"https://example.com/part"}]};
  user++;const researched=await(await handleBetaApi(request("/suggest","POST",JSON.stringify(photoInput)),env)).json();
  assert.equal(researched.proposal.partNumber,"98 019 166 80","A visible OEM candidate is selected by main analysis without losing its original formatting");
  assert.deepEqual(researched.verifiedLabelNumber,{number:'98 019 166 80',sourceUrl:'https://example.com/part'});
  for(const detail of ['Supplier 9801916680','OEM 9801916680999','OEM 1111111111']){
    user++;customProposal.evidence=[{field:'partNumber',source:'web',detail,url:'https://example.com/part'}];
    const unproven=await(await handleBetaApi(request('/suggest','POST',JSON.stringify(photoInput)),env)).json();
    assert.equal(unproven.proposal.partNumber,null);assert.equal(unproven.verifiedLabelNumber,undefined,'Generic web evidence cannot promote an arbitrary OEM');
  }
  customProposal.evidence=[{field:"partNumber",source:"current",detail:"Domysl",url:null}];
  user++;const unverifiedPhoto=await(await handleBetaApi(request("/suggest","POST",JSON.stringify(photoInput)),env)).json();
  assert.equal(unverifiedPhoto.proposal.partNumber,null,"An unknown OCR candidate cannot be promoted without a confirmed source");
  customProposal={...proposal(),partNumber:"A1669000518",evidence:[{field:"partNumber",source:"web",detail:"Obcy numer",url:"https://example.com/part"}]};
  user++;assert.equal((await(await handleBetaApi(request("/suggest","POST",JSON.stringify(photoInput)),env)).json()).proposal.partNumber,null,"Research cannot substitute an unseen number for the label candidates");
  customProposal=null;
  user++;
  const image = "data:image/png;base64," + Buffer.from("\x89PNG\r\n\x1a\nfixture", "binary").toString("base64");
  const label = await handleBetaApi(request("/ocr", "POST", JSON.stringify({image})), env);
  assert.equal(label.status, 200);
  const labelData = await label.json();
  assert.equal(labelData.numbers[0].number, "DV4T-15K866-BJ", "OCR preserves hyphens and suffix");
  assert.equal(labelData.numbers[1].legibility, "uncertain");
  assert.equal(labelData.model,"gpt-4.1-mini");
  user++;const reviewedLabel=await(await handleBetaApi(request('/ocr','POST',JSON.stringify({image,review:true})),env)).json();
  assert.equal(reviewedLabel.model,'gpt-4.1');assert.equal(reviewedLabel.tier,'review');
  user++;const reviewedFields=await(await handleBetaApi(request('/suggest','POST',JSON.stringify({comment:'Pompa ABS 1234567',review:true})),env)).json();
  assert.equal(reviewedFields.model,'gpt-6.2-astra');
  const beforeInvalid = calls.length;
  for (const bad of ["https://private.test/image", "data:image/png;base64,"+Buffer.from("not an image").toString("base64")]) {
    user++; assert.equal((await handleBetaApi(request("/ocr", "POST", JSON.stringify({image:bad})),env)).status,400);
  }
  assert.equal(calls.length, beforeInvalid, "Malformed images and arbitrary URLs never reach provider");
  user++; assert.equal((await handleBetaApi(request("/ocr", "POST", JSON.stringify({image}), false),env)).status,403);
  user++; admin=false; assert.equal((await handleBetaApi(request("/ocr", "POST", JSON.stringify({image})),env)).status,403);
  entitled=false; assert.equal((await handleBetaApi(releasedRequest("/ocr", "POST", JSON.stringify({image})),releasedEnv)).status,403);
  entitled=true; assert.equal((await handleBetaApi(releasedRequest("/ocr", "POST", JSON.stringify({image})),releasedEnv)).status,200);
  admin=true;
  const candidates=[{number:'98 019 166 80',kind:'unknown',legibility:'clear',lines:['98 019 166 80']}];
  user++;const chosen=await(await handleBetaApi(request('/select-number','POST',JSON.stringify({candidates})),env)).json();
  assert.equal(chosen.number,'98 019 166 80','Independent selection returns an exact OCR candidate');
  user++;assert.equal((await handleBetaApi(request('/select-number','POST',JSON.stringify({candidates}),false),env)).status,403);
  user++;assert.equal((await handleBetaApi(request('/select-number','POST',JSON.stringify({candidates:[] })),env)).status,400);
  assert.ok(calls.every(call => call.url.hostname === "api.openai.com"), "AI has no Allegro or workspace mutation capability");
  console.log("Beta API: admin-only access, kill switches, CSRF, size/rate limits, schema validation, audio and no listing mutations passed. Provider calls mocked.");
} finally { globalThis.fetch = originalFetch; }

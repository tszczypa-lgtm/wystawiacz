(function () {
  const params = new URLSearchParams(location.hash.slice(1));
  const owner = params.get("owner") || "locked";
  window.BetaRelease = params.get("release") === "1";
  window.BetaEntryMode = window.BetaRelease && ["ai", "phone"].includes(params.get("mode")) ? params.get("mode") : "";
  window.BetaDatabasePrefix = window.BetaRelease ? "wystawiacz-tools" : "wystawiacz-beta";
  const valid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(owner);
  const prefix = `${window.BetaDatabasePrefix}-v1:${valid ? owner : "locked"}:`;
  window.BetaStorage = {
    getItem(key) { return localStorage.getItem(prefix + key); },
    setItem(key, value) { if (!valid) throw new Error("Otworz bete przez panel."); localStorage.setItem(prefix + key, value); },
    removeItem(key) { localStorage.removeItem(prefix + key); }
  };
  window.BetaOwner = valid ? owner : "";
  if(window.BetaRelease)try{
    const ref=JSON.parse(window.BetaStorage.getItem("active-session-ref")||"null");
    const isId=value=>/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(value||"");
    if(ref&&isId(ref.id)&&(!ref.captureId||isId(ref.captureId))&&(!ref.workspaceId||isId(ref.workspaceId)))window.BetaActiveSession=ref;
  }catch{}
  const network = window.fetch.bind(window);
  window.fetch = async function (input, options = {}) {
    const request = new Request(input instanceof Request ? input.clone() : new URL(input, location.href), options);
    const url = new URL(request.url);
    if (url.origin === location.origin) {
      if (window.BetaRelease && url.pathname.startsWith("/api/beta/")) {
        url.pathname = url.pathname.replace("/api/beta/", "/api/listing-tools/");
        if (!(input instanceof Request)) return network(url, options);
        // Keep a buffered body: forwarding Request.body creates an HTTP/2-only streaming POST.
        return network(url, { method: request.method, headers: request.headers, signal: request.signal, credentials: request.credentials, mode: request.mode, cache: request.cache, redirect: request.redirect, body: ["GET", "HEAD"].includes(request.method) ? undefined : await request.arrayBuffer() });
      }
      if (url.pathname === "/api/workspace/preferences") {
        if (!valid) return Response.json({ message: "Otworz bete przez panel." }, { status: 403 });
        if (request.method === "GET") return Response.json({ descriptionTemplate: window.BetaStorage.getItem("templates") });
        if (request.method === "PUT") {
          const data = await request.json();
          if (typeof data.descriptionTemplate !== "string" || data.descriptionTemplate.length > 20000) return Response.json({ message: "Szablon przekracza limit." }, { status: 400 });
          window.BetaStorage.setItem("templates", data.descriptionTemplate);
          return Response.json({ ok: true });
        }
      }
      const carLibrary=window.BetaRelease&&(request.method==="GET"&&["/api/workspace/vehicles","/api/workspace/vehicle-history"].includes(url.pathname)||request.method==="PUT"&&url.pathname==="/api/workspace/vehicles");
      const sharedSessions=window.BetaRelease&&(url.pathname==="/api/workspace/tool-session"&&["GET","PUT"].includes(request.method)||request.method==="GET"&&["/api/workspace/session","/api/workspace/versions","/api/workspace/unified-sessions"].includes(url.pathname)||url.pathname==="/api/workspace/sessions"&&request.method==="GET"&&url.searchParams.get("kind")==="tools");
      if (url.pathname.startsWith("/api/workspace/")&&!carLibrary&&!sharedSessions || (!window.BetaRelease && (url.pathname.startsWith("/api/allegro/")||url.pathname.startsWith("/api/ovoko/")) && request.method !== "GET")) {
        return Response.json({ message: "Beta: publikacja, zmiany Allegro i zapis w stabilnych sesjach sa zablokowane." }, { status: 403 });
      }
    }
    return network(input, options);
  };
})();

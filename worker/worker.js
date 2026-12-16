/* Backoffice-funktion för Lunch-TV (Cloudflare Worker).
   Tar emot ändringar från admin.html och sparar dem som en commit i GitHub-repot.
   Inställningar (Settings → Variables and Secrets i Cloudflare):
     GITHUB_TOKEN  (Secret)  token med behörighet Contents: Read and write på just det här repot
     PIN           (Secret)  koden personalen skriver in i admin.html
     REPO          (Text)    t.ex. "anvandarnamn/lunch-tv"
     BRANCH        (Text)    t.ex. "main"  (valfri, standard main)
     ALLOWED_ORIGIN (Text)   adressen där TV-sidan ligger, t.ex. "https://anvandarnamn.github.io" (utan snedstreck sist)
*/

const FILER = ["allergener.json", "frukost.json", "hockey.json", "slutsald.json", "brunch.json", "lunch.json", "oppettider.json", "ean.json", "bilder.json", "utseende.json", "egnaallergener.json", "menu.json"];   // enda filerna som får ändras
const LÄS = [...FILER];                         // filer som får läsas
const WORKFLOW = "uppdatera-lunchmeny.yml";   // schemat som hämtar menyn från ICA
const MAX_BYTES = 60000;
const ALLERGENER = ["gluten", "laktos", "nötter", "ägg", "fisk", "skaldjur", "blötdjur", "selleri", "senap", "soja", "sesam", "jordnötter", "lupin", "sulfit"];
const DAGAR = ["måndag", "tisdag", "onsdag", "torsdag", "fredag"];
const TID = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATUM = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

const json = (obj, status, cors) => new Response(JSON.stringify(obj), { status: status || 200, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...cors } });
const kort = (s, n = 200) => typeof s === "string" && s.length <= n;

function lika(a, b){                       // jämför PIN utan att läcka hur många tecken som stämde
  const A = new TextEncoder().encode(String(a)), B = new TextEncoder().encode(String(b));
  let d = A.length ^ B.length;
  for(let i = 0; i < Math.max(A.length, B.length); i++) d |= (A[i] || 0) ^ (B[i] || 0);
  return d === 0;
}

/* ---- Validering: nekar allt som skulle få TV-sidan att sluta fungera ---- */
function allergLista(v, fel, var_){
  if(v === null) return;
  if(!Array.isArray(v)) return fel.push(var_ + ": måste vara en lista eller null");
  v.forEach(x => { if(!ALLERGENER.includes(x)) fel.push(var_ + ": okänd allergen " + JSON.stringify(x)); });
}
function eanOk(k){                                          // EAN-13 eller EAN-8 med rätt kontrollsiffra
  if(!/^(\d{8}|\d{13})$/.test(k)) return false;
  let sum = 0;
  for(let i = k.length - 2, vikt = 3; i >= 0; i--, vikt = 4 - vikt) sum += Number(k[i]) * vikt;
  return (10 - sum % 10) % 10 === Number(k[k.length - 1]);
}
function validera(fil, d){
  const fel = [];
  if(typeof d !== "object" || d === null || Array.isArray(d)) return ["Filen måste vara ett objekt"];
  if(fil === "allergener.json"){
    if(!Number.isInteger(d.vecka)) fel.push("vecka saknas");
    if(typeof d.dagar !== "object" || d.dagar === null) fel.push("dagar saknas");
    else for(const [dag, rätter] of Object.entries(d.dagar)){
      if(!DAGAR.includes(dag)) fel.push("okänd dag " + dag);
      else if(typeof rätter !== "object" || rätter === null) fel.push(dag + ": fel format");
      else for(const [namn, lista] of Object.entries(rätter)){ if(!kort(namn, 300)) fel.push("för långt rättnamn"); allergLista(lista, fel, dag + " / " + namn); }
    }
    allergLista(d.vegetariskt === undefined ? null : d.vegetariskt, fel, "vegetariskt");
  }
  if(fil === "frukost.json" || fil === "brunch.json"){
    if(!d.tid || !TID.test(d.tid.start || "") || !TID.test(d.tid.slut || "")) fel.push("frukosttid måste vara HH:MM");
    if(!Array.isArray(d.dagar) || d.dagar.some(x => ![...DAGAR, "lördag", "söndag"].includes(x))) fel.push("dagar är felaktiga");
    if(!kort(d.rubrik || "", 60)) fel.push("rubrik för lång");
    if(!Array.isArray(d.rader) || d.rader.length > 25) fel.push("rader saknas eller för många");
    else d.rader.forEach((r, i) => {
      if(r && r.visa !== undefined && (typeof r.visa !== "object" || r.visa === null || (r.visa.från && !DATUM.test(r.visa.från)) || (r.visa.till && !DATUM.test(r.visa.till)) || (r.visa.från && r.visa.till && r.visa.till < r.visa.från))) fel.push("rad " + (i + 1) + ": visningsdatum felaktiga");
      if(r && r.dölj !== undefined && (!Array.isArray(r.dölj) || r.dölj.length > 60 || r.dölj.some(x => !x || !DATUM.test(x.datum || "") || (x.till !== undefined && (!DATUM.test(x.till) || x.till < x.datum))))) fel.push("rad " + (i + 1) + ": dolda datum felaktiga");
      if(!r || !kort(r.namn || "", 80) || !r.namn) fel.push("rad " + (i + 1) + ": namn saknas");
      if(!kort(r.pris || "", 20)) fel.push("rad " + (i + 1) + ": pris");
      if(r.beskrivning !== undefined && !kort(r.beskrivning, 200)) fel.push("rad " + (i + 1) + ": beskrivning för lång");
      if(r.allergener !== undefined) allergLista(r.allergener, fel, "rad " + (i + 1));
    });
  }
  if(fil === "ean.json"){
    if(d.standardLunch !== undefined && d.standardLunch !== "" && !eanOk(String(d.standardLunch))) fel.push("standardkoden är inte en giltig EAN");
    if(typeof d.rätter !== "object" || d.rätter === null || Array.isArray(d.rätter) || Object.keys(d.rätter).length > 300) fel.push("rätter saknas eller för många");
    else for(const [namn, k] of Object.entries(d.rätter)){
      if(!kort(namn, 300)) fel.push("för långt rättnamn");
      if(typeof k !== "string" || !eanOk(k)) fel.push("\"" + namn.slice(0, 40) + "\": ogiltig EAN (fel längd eller kontrollsiffra)");
    }
  }
  if(fil === "lunch.json"){
    if(d.tid !== null && (!d.tid || !TID.test(d.tid.start || "") || !TID.test(d.tid.slut || ""))) fel.push("lunchtid måste vara HH:MM eller null");
    if(!Array.isArray(d.dagar) || d.dagar.some(x => ![...DAGAR, "lördag", "söndag"].includes(x))) fel.push("dagar är felaktiga");
    if(d.dolda !== undefined){
      if(!Array.isArray(d.dolda) || d.dolda.length > 300) fel.push("dolda rätter: felaktig lista eller för många");
      else d.dolda.forEach((e, i) => {
        if(!e || !kort(e.namn || "", 300) || !e.namn) fel.push("avstängd rätt " + (i + 1) + ": namn saknas");
        if(!e || !DATUM.test(e.datum || "")) fel.push("avstängd rätt " + (i + 1) + ": datum");
        if(e && e.till !== undefined && (!DATUM.test(e.till) || e.till < e.datum)) fel.push("avstängd rätt " + (i + 1) + ": 'till' måste vara ett datum efter början");
      });
    }
    if(d.extra !== undefined){
      if(!Array.isArray(d.extra) || d.extra.length > 100) fel.push("extra rätter: felaktig lista eller för många");
      else d.extra.forEach((e, i) => {
        if(!e || (e.alltid !== true && !DATUM.test(e.datum || ""))) fel.push("extra rätt " + (i + 1) + ": ogiltigt datum");
        if(e && e.pris !== undefined && !kort(e.pris, 20)) fel.push("extra rätt " + (i + 1) + ": för långt pris");
        if(e && e.etikett !== undefined && !kort(e.etikett, 40)) fel.push("extra rätt " + (i + 1) + ": för lång etikett");
        if(!e || !kort(e.namn, 120) || !e.namn.trim()) fel.push("extra rätt " + (i + 1) + ": namn saknas eller är för långt");
        if(e && e.beskrivning !== undefined && !kort(e.beskrivning, 300)) fel.push("extra rätt " + (i + 1) + ": för lång beskrivning");
        if(e && e.allergener !== undefined && e.allergener !== null && (!Array.isArray(e.allergener) || e.allergener.length > 20 || e.allergener.some(x => !kort(x, 30)))) fel.push("extra rätt " + (i + 1) + ": felaktiga allergener");
      });
    }
  }
  if(fil === "oppettider.json"){
    if(typeof d.rodaDagarStangt !== "boolean") fel.push("rodaDagarStangt måste vara sant/falskt");
    if(!Array.isArray(d.undantag) || d.undantag.length > 300) fel.push("undantag saknas eller för många");
    else d.undantag.forEach((e, i) => {
      if(!e || !DATUM.test(e.datum || "")) fel.push("undantag " + (i + 1) + ": datum");
      if(e && e.till !== undefined && (!DATUM.test(e.till) || e.till < e.datum)) fel.push("undantag " + (i + 1) + ": 'till' måste vara ett datum efter början");
      if(!e || !["stängt", "öppet"].includes(e.status)) fel.push("undantag " + (i + 1) + ": status");
      if(e && e.text !== undefined && !kort(e.text, 80)) fel.push("undantag " + (i + 1) + ": text för lång");
    });
    if(d.tider !== undefined){
      if(!Array.isArray(d.tider) || d.tider.length > 300) fel.push("tider är felaktiga eller för många");
      else d.tider.forEach((e, i) => {
        const n = "ändrad tid " + (i + 1) + ": ";
        if(!e || !DATUM.test(e.datum || "")) fel.push(n + "datum");
        if(e && e.till !== undefined && (!DATUM.test(e.till) || e.till < e.datum)) fel.push(n + "'till' måste vara ett datum efter början");
        if(!e || !["frukost", "brunch", "lunch"].includes(e.tjanst)) fel.push(n + "tjänst måste vara frukost, brunch eller lunch");
        if(!e || !["öppet", "stängt"].includes(e.status)) fel.push(n + "status");
        else if(e.status === "öppet" && (!TID.test(e.start || "") || !TID.test(e.slut || "") || e.slut <= e.start)) fel.push(n + "start och slut måste vara klockslag (slut efter start)");
      });
    }
  }
  if(fil === "menu.json"){
    if(!Number.isInteger(d.vecka) || d.vecka < 1 || d.vecka > 53) fel.push("vecka måste vara 1–53");
    if(d.lunchtid !== null && d.lunchtid !== undefined && (!TID.test((d.lunchtid || {}).start || "") || !TID.test((d.lunchtid || {}).slut || ""))) fel.push("lunchtid måste vara HH:MM");
    if(d.priser !== undefined && (!Array.isArray(d.priser) || d.priser.length > 20 || d.priser.some(x => !kort(x, 80)))) fel.push("priser är felaktiga");
    if(d.vegetariskt !== null && d.vegetariskt !== undefined && !kort(d.vegetariskt, 400)) fel.push("vegetariskt för långt");
    if(typeof d.dagar !== "object" || d.dagar === null || Array.isArray(d.dagar)) fel.push("dagar saknas");
    else for(const [dag, rätter] of Object.entries(d.dagar)){
      if(!DAGAR.includes(dag)) fel.push("okänd dag " + dag);
      else if(!Array.isArray(rätter) || rätter.length > 20 || rätter.some(x => !kort(typeof x === "string" ? x : (x && x.namn) || "", 600))) fel.push(dag + ": felaktiga rätter");
    }
  }
  if(fil === "utseende.json"){
    const TEMAN = ["klassisk", "industri", "jul", "asiatisk", "nyar"];
    if(!TEMAN.includes(d.tema)) fel.push("tema måste vara klassisk, industri, jul, asiatisk eller nyar");
    if(d.perioder !== undefined){
      if(!Array.isArray(d.perioder) || d.perioder.length > 40) fel.push("perioder är felaktiga");
      else d.perioder.forEach((p, i) => {
        if(!p || typeof p !== "object" || !TEMAN.includes(p.tema)) fel.push("period " + (i + 1) + ": ogiltigt tema");
        else if((p.från && !DATUM.test(p.från)) || (p.till && !DATUM.test(p.till))) fel.push("period " + (i + 1) + ": datum måste vara ÅÅÅÅ-MM-DD");
        else if(p.från && p.till && p.till < p.från) fel.push("period " + (i + 1) + ": slutdatum före startdatum");
      });
    }
  }
  if(fil === "bilder.json"){
    if(typeof d.rätter !== "object" || d.rätter === null || Array.isArray(d.rätter) || Object.keys(d.rätter).length > 500) fel.push("rätter saknas eller för många");
    else for(const [namn, id] of Object.entries(d.rätter)) if(!kort(namn, 300) || !kort(id, 40)) fel.push("felaktig bild för " + namn.slice(0, 40));
  }
  if(fil === "egnaallergener.json"){
    if(!Array.isArray(d.lista) || d.lista.length > 40) fel.push("lista saknas eller för lång");
    else d.lista.forEach((e, i) => { if(!e || typeof e.id !== "string" || !/^egen-[a-z0-9åäö-]{1,40}$/.test(e.id) || !kort(e.namn || "", 40) || !e.namn) fel.push("egen allergen " + (i + 1) + ": id måste börja med egen- och namn saknas"); });
  }
  if(fil === "slutsald.json"){
    if(!DATUM.test(d.datum || "")) fel.push("datum måste vara ÅÅÅÅ-MM-DD");
    if(!Array.isArray(d.rätter) || d.rätter.length > 60 || d.rätter.some(x => !kort(x, 300))) fel.push("rätter är felaktiga");
  }
  if(fil === "hockey.json"){
    if(!d.tid || !TID.test(d.tid.start || "")) fel.push("uppladdningens starttid måste vara HH:MM");
    if(!TID.test(d.matchstart || "")) fel.push("matchstart måste vara HH:MM");
    if(!Array.isArray(d.datum) || d.datum.length > 120 || d.datum.some(x => !DATUM.test(x))) fel.push("datum måste vara ÅÅÅÅ-MM-DD");
    if(!kort(d.rubrik || "", 80) || !kort(d.underrubrik || "", 200) || !kort(d.banner || "", 80)) fel.push("för lång text");
    if(!Array.isArray(d.rader) || d.rader.length > 10) fel.push("rader saknas eller för många");
    else d.rader.forEach((r, i) => { if(!r || !r.namn || !kort(r.namn, 60) || !kort(r.pris || "", 20) || !kort(r.not || "", 60)) fel.push("hockeyrad " + (i + 1)); });
    if(d.paket && (!kort(d.paket.namn || "", 60) || !kort(d.paket.pris || "", 20))) fel.push("paketpris");
  }
  return fel;
}

/* ---- GitHub ---- */
const b64 = s => { const b = new TextEncoder().encode(s); let t = ""; b.forEach(c => t += String.fromCharCode(c)); return btoa(t); };
const unb64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\n/g, "")), c => c.charCodeAt(0)));
function gh(env, path, init){
  return fetch(`https://api.github.com/repos/${env.REPO}/contents/${path}`, { ...init, headers: { authorization: "Bearer " + env.GITHUB_TOKEN, accept: "application/vnd.github+json", "user-agent": "lunch-tv-backoffice", "x-github-api-version": "2022-11-28", ...(init && init.headers) } });
}

function ghActions(env, path, init){
  return fetch(`https://api.github.com/repos/${env.REPO}/actions/${path}`, { ...init, headers: { authorization: "Bearer " + env.GITHUB_TOKEN, accept: "application/vnd.github+json", "user-agent": "lunch-tv-backoffice", "x-github-api-version": "2022-11-28", ...(init && init.headers) } });
}

/* ---- Hämtning av veckans meny från ICA (samma tolkning som hamta_meny.py och "Klistra in menyn manuellt" i admin) ---- */
const ICA_URL = "https://www.ica.se/butiker/kvantum/goteborg/ica-focus-1004247/tjanster/lunch/";
const ENT = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ", aring: "å", auml: "ä", ouml: "ö", Aring: "Å", Auml: "Ä", Ouml: "Ö", eacute: "é", Eacute: "É", ccedil: "ç", ndash: "–", mdash: "—" };
function tillRader(sida){
  sida = sida.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, "").replace(/<br\s*\/?>|<\/(p|li|h[1-6]|div|section|tr|ul|ol)>/gi, "\n").replace(/<[^>]+>/g, "");
  sida = sida.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&([a-zA-Z]+);/g, (m, n) => ENT[n] !== undefined ? ENT[n] : m).replace(/\u00a0/g, " ");
  return sida.split("\n").map(r => r.replace(/\s+/g, " ").trim()).filter(Boolean);
}
function tolkaMeny(rader){
  const m0 = { vecka: null, lunchtid: null, priser: [], vegetariskt: null, dagar: Object.fromEntries(DAGAR.map(d => [d, []])) };
  let aktuell = null;
  for(const rad of rader){
    const låg = rad.toLowerCase().replace(/:+$/, "");
    let m = /^vecka (\d{1,2})$/.exec(låg);
    if(m && m0.vecka === null){ m0.vecka = +m[1]; continue; }
    m = /lunchen serveras från klockan (\d{1,2})[.:](\d{2}) till (\d{1,2})[.:](\d{2})/.exec(låg);
    if(m){ m0.lunchtid = { start: String(+m[1]).padStart(2, "0") + ":" + m[2], slut: String(+m[3]).padStart(2, "0") + ":" + m[4] }; continue; }
    if(/^(dagens lunch|salladsbaren)\s+\d+\s*:-/.test(låg)){ m0.priser.push(rad); continue; }
    if(låg.startsWith("veckans vegetariska")){ m0.vegetariskt = rad.includes(":") ? rad.split(":").slice(1).join(":").trim() : rad; continue; }
    if(DAGAR.includes(låg)){ aktuell = låg; continue; }
    if(låg === "lördag" || låg === "söndag"){ aktuell = null; continue; }
    if(aktuell && !låg.startsWith("brunch") && !låg.startsWith("serveras")) m0.dagar[aktuell].push(rad);
  }
  return m0;
}
function rättNamn(rad){
  for(const re of [/^(.*?)\s+serveras\s+/i, /^(.*?)\s+[–-]\s+/i, /^(.*?)\s+med\s+/i]){ const m = re.exec(rad); if(m) return m[1].trim(); }
  return rad.trim();
}
async function läsFil(env, gren, fil){
  const r = await gh(env, fil + "?ref=" + encodeURIComponent(gren));
  if(r.status === 404) return { data: null, sha: undefined };
  if(!r.ok) throw new Error("GitHub svarade " + r.status);
  const j = await r.json();
  return { data: JSON.parse(unb64(j.content)), sha: j.sha };
}
async function skrivFil(env, gren, fil, data, meddelande){
  for(let försök = 0; försök < 3; försök++){
    const cur = await gh(env, fil + "?ref=" + encodeURIComponent(gren));
    const sha = cur.ok ? (await cur.json()).sha : undefined;
    const put = await gh(env, fil, { method: "PUT", body: JSON.stringify({ message: meddelande, content: b64(JSON.stringify(data, null, 2) + "\n"), branch: gren, ...(sha ? { sha } : {}) }) });
    if(put.ok) return;
    if(put.status !== 409 && put.status !== 422) throw new Error("GitHub svarade " + put.status);
  }
  throw new Error("Någon annan sparade samtidigt. Försök igen.");
}
async function hämtaIca(env, gren){
  let sida = null, senaste = "";
  for(let i = 1; i <= 3 && sida === null; i++){
    try {
      const r = await fetch(ICA_URL, { headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36", accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8", "accept-language": "sv-SE,sv;q=0.9,en;q=0.5" } });
      if(r.ok) sida = await r.text(); else senaste = "ICA svarade HTTP " + r.status;
    } catch(e){ senaste = "Kunde inte nå ICA: " + e.message; }
    if(sida === null && i < 3) await new Promise(r => setTimeout(r, 1500 * i));
  }
  if(sida === null) throw new Error(senaste);
  const meny = tolkaMeny(tillRader(sida));
  if(!Object.values(meny.dagar).some(x => x.length) || meny.vecka === null) throw new Error("Hittade ingen meny på ICA:s sida (de kan ha ändrat den). Använd \"Klistra in menyn manuellt\".");
  const fel = validera("menu.json", meny);
  if(fel.length) throw new Error("Menyn från ICA såg konstig ut: " + fel.slice(0, 3).join("; "));
  const gammal = (await läsFil(env, gren, "menu.json")).data;
  const ändrad = !gammal || JSON.stringify(gammal) !== JSON.stringify(meny);
  if(ändrad) await skrivFil(env, gren, "menu.json", meny, "Uppdatera lunchmeny (backoffice)");
  const all = (await läsFil(env, gren, "allergener.json")).data;                   // ny vecka: tom allergenmall (aldrig gissade allergener)
  if(!all || all.vecka !== meny.vecka){
    const mall = { _info: "Fyll i allergener för varje rätt (görs i backoffice). null = fråga personalen.", vecka: meny.vecka,
      dagar: Object.fromEntries(Object.entries(meny.dagar).map(([d, rs]) => [d, Object.fromEntries(rs.map(r => [rättNamn(r), null]))])), vegetariskt: null };
    await skrivFil(env, gren, "allergener.json", mall, "Ny allergenmall för vecka " + meny.vecka);
  }
  return { ändrad, vecka: meny.vecka };
}

export default {
  async scheduled(event, env, ctx){                 // valfritt: Cloudflare → Triggers → Cron, t.ex. 30 5 * * 1-5. Hämtar menyn varje vardagsmorgon.
    ctx.waitUntil(hämtaIca(env, env.BRANCH || "main").catch(() => {}));
  },
  async fetch(req, env){
    const origin = req.headers.get("origin") || "";
    const ok = !env.ALLOWED_ORIGIN || origin === env.ALLOWED_ORIGIN;
    const cors = ok && origin ? { "access-control-allow-origin": origin, "vary": "origin", "access-control-allow-headers": "content-type, x-pin", "access-control-allow-methods": "GET, POST, OPTIONS" } : { "vary": "origin" };
    if(req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if(!ok) return json({ fel: "Otillåten avsändare" }, 403, cors);
    if(!env.GITHUB_TOKEN || !env.PIN || !env.REPO) return json({ fel: "Funktionen är inte färdiginställd (GITHUB_TOKEN, PIN, REPO)" }, 500, cors);

    if(!lika(req.headers.get("x-pin") || "", env.PIN)){
      await new Promise(r => setTimeout(r, 800));                    // bromsar gissning av koden
      return json({ fel: "Fel kod" }, 401, cors);
    }
    const url = new URL(req.url), gren = env.BRANCH || "main";

    try {
      if(req.method === "GET" && url.pathname === "/api/ping") return json({ ok: true }, 200, cors);

      if(req.method === "GET" && url.pathname === "/api/get"){
        const fil = url.searchParams.get("fil");
        if(!LÄS.includes(fil)) return json({ fel: "Okänd fil" }, 400, cors);
        const r = await gh(env, fil + "?ref=" + encodeURIComponent(gren));
        if(r.status === 404) return json({ data: null }, 200, cors);
        if(!r.ok) return json({ fel: "GitHub svarade " + r.status }, 502, cors);
        const j = await r.json();
        return json({ data: JSON.parse(unb64(j.content)) }, 200, cors);
      }

      // Starta hämtningen av veckans meny från ICA (kör GitHub-schemat, som hämtar, sparar och publicerar)
      if(req.method === "POST" && url.pathname === "/api/hamta"){
        const r = await ghActions(env, `workflows/${WORKFLOW}/dispatches`, { method: "POST", body: JSON.stringify({ ref: gren }) });
        if(r.status === 204) return json({ ok: true }, 200, cors);
        if(r.status === 403 || r.status === 404) return json({ fel: "Nyckeln saknar behörighet att starta hämtningen. Lägg till 'Actions: Read and write' på GitHub-nyckeln (se BACKOFFICE.md)." }, 502, cors);
        return json({ fel: "GitHub svarade " + r.status }, 502, cors);
      }
      if(req.method === "POST" && url.pathname === "/api/hamtaica"){
        try { return json({ ok: true, ...(await hämtaIca(env, gren)) }, 200, cors); }
        catch(e){ return json({ fel: e.message }, 502, cors); }
      }
      if(req.method === "GET" && url.pathname === "/api/hamtalogg"){          // loggen från senaste misslyckade körningen av GitHub-schemat
        const rr = await ghActions(env, `workflows/${WORKFLOW}/runs?branch=${encodeURIComponent(gren)}&per_page=5&status=failure`);
        if(!rr.ok) return json({ fel: "GitHub svarade " + rr.status }, 502, cors);
        const run = ((await rr.json()).workflow_runs || [])[0];
        if(!run) return json({ rader: [], steg: [] }, 200, cors);
        const jr = await ghActions(env, `runs/${run.id}/jobs`);
        const jobb = jr.ok ? ((await jr.json()).jobs || [])[0] : null;
        if(!jobb) return json({ rader: [], steg: [] }, 200, cors);
        const steg = (jobb.steps || []).filter(s => s.conclusion === "failure").map(s => s.name);
        const lr = await ghActions(env, `jobs/${jobb.id}/logs`);
        const rader = lr.ok ? (await lr.text()).split("\n").map(r => r.replace(/^\S+Z\s/, "").trim()).filter(Boolean).slice(-25) : [];
        return json({ rader, steg }, 200, cors);
      }
      if(req.method === "GET" && url.pathname === "/api/hamtastatus"){
        const r = await ghActions(env, `workflows/${WORKFLOW}/runs?branch=${encodeURIComponent(gren)}&per_page=5`);
        if(!r.ok) return json({ fel: "GitHub svarade " + r.status }, 502, cors);
        const j = await r.json();
        return json({ runs: (j.workflow_runs || []).map(x => ({ id: x.id, event: x.event, status: x.status, conclusion: x.conclusion, skapad: x.created_at })) }, 200, cors);
      }

      if(req.method === "POST" && url.pathname === "/api/save"){
        const txt = await req.text();
        if(txt.length > MAX_BYTES) return json({ fel: "För stor fil" }, 413, cors);
        const { fil, data } = JSON.parse(txt);
        if(!FILER.includes(fil)) return json({ fel: "Okänd fil" }, 400, cors);
        const fel = validera(fil, data);
        if(fel.length) return json({ fel: "Ändringen sparades inte: " + fel.slice(0, 5).join("; ") }, 422, cors);
        const innehåll = JSON.stringify(data, null, 2) + "\n";
        for(let försök = 0; försök < 3; försök++){                    // nytt försök om någon annan hunnit committa
          const cur = await gh(env, fil + "?ref=" + encodeURIComponent(gren));
          const sha = cur.ok ? (await cur.json()).sha : undefined;
          const put = await gh(env, fil, { method: "PUT", body: JSON.stringify({ message: "Backoffice: uppdatera " + fil, content: b64(innehåll), branch: gren, ...(sha ? { sha } : {}) }) });
          if(put.ok) return json({ ok: true }, 200, cors);
          if(put.status !== 409 && put.status !== 422) return json({ fel: "GitHub svarade " + put.status }, 502, cors);
        }
        return json({ fel: "Någon annan sparade samtidigt. Försök igen." }, 409, cors);
      }
      return json({ fel: "Hittades inte" }, 404, cors);
    } catch(e){
      return json({ fel: "Något gick fel: " + e.message }, 500, cors);
    }
  }
};

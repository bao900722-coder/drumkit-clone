// checks/measure-pages.mjs — page-contract measurements on the deployed site.
// verify_live runs it after the browsers with SHIPSITE_URL set. Plain fetch,
// no browser. One MEASURE line per question; exit 0 only when all hold.
const BASE = (process.env.SHIPSITE_URL || "http://localhost:5955").replace(/\/+$/, "");
const ROUTES = ["/", "/about/", "/contact/", "/privacy/", "/terms/", "/cookies/"];
let bad = 0;
const say = (name, ok, value, detail = "") => {
  if (!ok) bad++;
  console.log("MEASURE " + JSON.stringify({ name, ok, value, unit: "", detail: String(detail).slice(0, 120) }));
};

const html = {};
for (const r of ROUTES) {
  try {
    const res = await fetch(BASE + r, { redirect: "follow" });
    const okStatus = res.status === 200;
    const body = okStatus ? await res.text() : "";
    html[r] = body;
    say(`route${r === "/" ? "-home" : r.replace(/\/$/, "")}-200`, okStatus && /<html|<body/i.test(body), res.status, okStatus ? "html" : "not html");
  } catch (e) {
    html[r] = "";
    say(`route${r}-200`, false, 0, String(e).slice(0, 80));
  }
}

for (const r of ROUTES) {
  const doc = html[r];
  const canon = doc.match(/<link[^>]+rel="canonical"[^>]+href="([^"]+)"/i);
  say(`canonical${r === "/" ? "-home" : r.replace(/\/$/, "")}`, !!canon && /^https?:\/\//.test(canon[1]), canon?.[1] ?? "absent");
  const ogOk = /<meta[^>]+property="og:image"[^>]+content="https?:\/\/[^"]+\.(png|jpe?g|webp)"/i.test(doc);
  say(`ogimage${r === "/" ? "-home" : r.replace(/\/$/, "")}`, ogOk, ogOk ? "present" : "absent");
  say(`lang${r === "/" ? "-home" : r.replace(/\/$/, "")}`, /<html[^>]+lang="en"/i.test(doc), "en");
}

try {
  const res = await fetch(BASE + "/robots.txt");
  const txt = res.status === 200 ? await res.text() : "";
  say("robots-sitemap", res.status === 200 && /sitemap:/i.test(txt), res.status, txt.split("\n").find((l) => /sitemap/i.test(l)) ?? "");
} catch (e) { say("robots-sitemap", false, 0, String(e).slice(0, 80)); }

try {
  const res = await fetch(BASE + "/sitemap.xml");
  const xml = res.status === 200 ? await res.text() : "";
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => (m[1].replace(/^https?:\/\/[^/]+/i, "").replace(/\/+$/, "") || "/"));
  const missing = ROUTES.filter((r) => !locs.includes(r.replace(/\/+$/, "") || "/"));
  say("sitemap-routes", res.status === 200 && missing.length === 0, res.status, missing.length ? `missing ${missing.join(",")}` : `all ${ROUTES.length} listed`);
} catch (e) { say("sitemap-routes", false, 0, String(e).slice(0, 80)); }

function schemaNodes(doc) {
  const nodes = [];
  for (const m of doc.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const parsed = JSON.parse(m[1]);
      nodes.push(...(Array.isArray(parsed?.["@graph"]) ? parsed["@graph"] : [parsed]));
    } catch { /* skip */ }
  }
  return nodes;
}
for (const [r, name] of [["/privacy/", /privacy/i], ["/cookies/", /cookie/i]]) {
  const node = schemaNodes(html[r]).find((s) => s?.["@type"] === "WebPage");
  const ok = !!node && name.test(String(node.name ?? "")) && !!node.dateModified;
  say(`legal-schema${r.replace(/\/$/, "")}`, ok, ok ? "WebPage" : "missing", node ? `${node.name} ${node.dateModified ?? "no dateModified"}` : "no WebPage node");
}

if (BASE.startsWith("https://")) {
  try {
    const res = await fetch(BASE + "/");
    const h = res.headers;
    say("hsts", !!h.get("strict-transport-security"), h.get("strict-transport-security") ?? "absent");
    say("nosniff", h.get("x-content-type-options") === "nosniff", h.get("x-content-type-options") ?? "absent");
  } catch (e) { say("hsts", false, 0, String(e).slice(0, 80)); }
}

process.exit(bad ? 1 : 0);

// Fetches the Resto U' Cap Sud menu from the official CROUS Bordeaux feed
// (the same feed that fills https://www.crous-bordeaux.fr/restaurant/resto-u-cap-sud/)
// and writes it as data/menu.json for the static site.
//
// Usage: node scripts/fetch-menu.mjs [outputFile]   (default site/data/menu.json)
// Env:   RESTO_ID (default r396 = Cap Sud), FEED_BASE, MENU_XML, RESTO_XML (local files, for tests)

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";

const RESTO_ID = process.env.RESTO_ID || "r396";
const FEED_BASE = process.env.FEED_BASE || "http://webservices-v2.crous-mobile.fr:8080/feed/bordeaux/externe";
const OUT = process.argv[2] || "site/data/menu.json";
const SOURCE_PAGE = "https://www.crous-bordeaux.fr/restaurant/resto-u-cap-sud/";

async function load(localPath, url) {
  if (localPath) return readFile(localPath, "utf8");
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": "crous-menu-pwa (GitHub Actions)" }, signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return await res.text();
    } catch (err) {
      lastError = err;
      await new Promise((r) => setTimeout(r, attempt * 3000));
    }
  }
  throw lastError;
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", eacute: "é", egrave: "è", agrave: "à", ccedil: "ç", ecirc: "ê", ocirc: "ô", euro: "€", oelig: "œ" };
function decode(s) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}
function text(html) {
  return decode(html.replace(/<br\s*\/?>|<\/(h\d|p|li|div)>/gi, "\n").replace(/<[^>]+>/g, "")).replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").trim();
}
function cdata(s) {
  const m = s.match(/<!\[CDATA\[([\s\S]*?)\]\]>/);
  return m ? m[1] : s;
}
function block(xml, id) {
  const re = new RegExp(`<resto id="${id}"[^>]*>([\\s\\S]*?)</resto>`);
  const m = xml.match(re);
  return m ? { attrs: m[0].slice(0, m[0].indexOf(">") + 1), body: m[1] } : null;
}
function attr(tag, name) {
  const m = tag.match(new RegExp(`${name}="([^"]*)"`));
  return m ? decode(m[1]) : "";
}

const MEAL_NAMES = { matin: "Petit-déjeuner", midi: "Déjeuner", soir: "Dîner" };

// One <menu> CDATA holds: <h2>meal</h2> then pairs of <h4>section</h4><ul><li>item</li></ul>.
// An <h4> without a list is a notice (e.g. "Structure fermée du ... au ...").
function parseMenuHtml(html) {
  const meals = [];
  for (const part of html.split(/<h2>/i).slice(1)) {
    const end = part.indexOf("</h2>");
    const key = text(part.slice(0, end)).toLowerCase();
    const rest = part.slice(end + 5);
    const sections = [];
    const notices = [];
    const re = /<h4>([\s\S]*?)<\/h4>\s*(<ul[^>]*>([\s\S]*?)<\/ul>)?/gi;
    let m;
    while ((m = re.exec(rest))) {
      const title = text(m[1]);
      if (!m[2]) {
        if (title) notices.push(title);
        continue;
      }
      const items = [...m[3].matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)].map((x) => text(x[1])).filter(Boolean);
      if (title || items.length) sections.push({ title, items });
    }
    const closed = sections.length > 0 && sections.every((s) => s.items.every((i) => /^ferm[ée]/i.test(i)));
    meals.push({ key, name: MEAL_NAMES[key] || key.charAt(0).toUpperCase() + key.slice(1), notices, closed, sections: closed ? [] : sections });
  }
  return meals;
}

function parseInfos(html) {
  const infos = [];
  const re = /<h2>([\s\S]*?)<\/h2>\s*<p>([\s\S]*?)(?=<h2>|<\/p>\s*$|$)/gi;
  let m;
  while ((m = re.exec(html))) {
    const lines = text(m[2]).split("\n").map((l) => l.replace(/\|\s*$/, "").trim()).filter(Boolean);
    if (lines.length) infos.push({ title: text(m[1]), lines });
  }
  return infos;
}

const menuXml = await load(process.env.MENU_XML, `${FEED_BASE}/menu.xml`);
const restoXml = await load(process.env.RESTO_XML, `${FEED_BASE}/resto.xml`);

const info = block(restoXml, RESTO_ID);
if (!info) throw new Error(`Restaurant ${RESTO_ID} not found in resto.xml`);
const menus = block(menuXml, RESTO_ID);
if (!menuXml.includes("<root")) throw new Error("menu.xml looks invalid");

const days = [];
if (menus) {
  for (const m of menus.body.matchAll(/<menu date="(\d{4}-\d{2}-\d{2})">([\s\S]*?)<\/menu>/g)) {
    days.push({ date: m[1], meals: parseMenuHtml(cdata(m[2])) });
  }
}
days.sort((a, b) => a.date.localeCompare(b.date));

const contact = text(cdata(info.body.match(/<contact>([\s\S]*?)<\/contact>/)?.[1] || ""));
const contactLines = contact.split("\n").slice(1);
const data = {
  resto: {
    id: RESTO_ID,
    name: attr(info.attrs, "title"),
    zone: attr(info.attrs, "zone"),
    // 7 groups (Mon..Sun) of 3 flags (matin, midi, soir)
    opening: attr(info.attrs, "opening").split(","),
    closing: attr(info.attrs, "closing") === "1",
    lat: Number(attr(info.attrs, "lat")),
    lon: Number(attr(info.attrs, "lon")),
    address: contactLines.find((l) => !/t[ée]l[ée]phone/i.test(l)) || "",
    phone: (contactLines.find((l) => /t[ée]l[ée]phone/i.test(l)) || "").replace(/^.*?:\s*/, ""),
    infos: parseInfos(cdata(info.body.match(/<infos>([\s\S]*?)<\/infos>/)?.[1] || "")),
    source: SOURCE_PAGE,
  },
  days,
};

// Keep the file unchanged when only the fetch time would differ, so commits happen only on real changes.
let previous = null;
try {
  previous = JSON.parse(await readFile(OUT, "utf8"));
} catch {}
const same = previous && JSON.stringify({ resto: previous.resto, days: previous.days }) === JSON.stringify(data);
const output = { updated: same ? previous.updated : new Date().toISOString(), ...data };

await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify(output, null, 2) + "\n");
console.log(`${same ? "Unchanged" : "Updated"}: ${data.resto.name}, ${days.length} day(s) -> ${OUT}`);

"use strict";

const DOW = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const DOW_SHORT = ["dim", "lun", "mar", "mer", "jeu", "ven", "sam"];
const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const MEAL_ORDER = { matin: 0, midi: 1, soir: 2 };
const MEAL_WORD = { matin: "ce matin", midi: "ce midi", soir: "ce soir" };

const $ = (s) => document.querySelector(s);
const state = { data: null, dates: [], selected: null, meal: null };

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const fromIso = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const todayIso = () => iso(new Date());
const addDays = (s, n) => { const d = fromIso(s); d.setDate(d.getDate() + n); return iso(d); };
const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function niceTitle(t) {
  let s = t.replace(/(\S)\(/g, "$1 (").replace(/\s+/g, " ").trim();
  if (s === s.toUpperCase()) s = cap(s.toLowerCase());
  return s.replace(/\bentrees\b/i, (m) => (m[0] === "E" ? "Entrées" : "entrées"));
}

function category(title) {
  const t = title.toLowerCase();
  if (/entr[ée]e/.test(t)) return ["entree", 0];
  if (/dessert|p[âa]tisserie|fromage|laitage|fruit/.test(t)) return ["dessert", 4];
  if (/accomp|garniture|l[ée]gume/.test(t)) return ["accomp", 2];
  if (/plat|cuisine|grill|traditi|v[ée]g|pizza|p[âa]tes|wok|monde|march[ée]|chef|principal|viande|poisson/.test(t)) return ["plat", 1];
  return ["other", 3];
}

function dayInfo(date) {
  return state.data?.days.find((d) => d.date === date) || null;
}

function usefulMeals(day) {
  if (!day) return [];
  return day.meals
    .filter((m) => m.sections.length || m.notices.length || m.closed)
    .sort((a, b) => (MEAL_ORDER[a.key] ?? 9) - (MEAL_ORDER[b.key] ?? 9));
}

function hasMenu(day) {
  return usefulMeals(day).some((m) => m.sections.length);
}

// Restaurant opening flags per weekday: 7 groups (Mon..Sun) of "matin midi soir".
function openingFlags(date) {
  const op = state.data?.resto.opening || [];
  const idx = (fromIso(date).getDay() + 6) % 7;
  return op[idx] || "";
}

function dayStatus(date) {
  const day = dayInfo(date);
  const meals = usefulMeals(day);
  const closedNotice = meals.some((m) => m.notices.some((n) => /ferm/i.test(n)));
  if (meals.length && (meals.every((m) => m.closed || !m.sections.length) && (closedNotice || meals.some((m) => m.closed)))) {
    return { label: "Fermé", cls: "closed" };
  }
  if (hasMenu(day)) {
    const served = meals.filter((m) => m.sections.length).map((m) => MEAL_WORD[m.key] || m.name.toLowerCase());
    return { label: `Ouvert ${served.join(" et ")}`, cls: "" };
  }
  const flags = openingFlags(date);
  if (flags && !flags.includes("1")) return { label: "Fermé", cls: "closed" };
  return null;
}

function relativeTitle(date) {
  const t = todayIso();
  if (date === t) return "Aujourd'hui";
  if (date === addDays(t, 1)) return "Demain";
  if (date === addDays(t, -1)) return "Hier";
  return cap(DOW[fromIso(date).getDay()]);
}

function longDate(date) {
  const d = fromIso(date);
  return `${cap(DOW[d.getDay()])} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

function buildDates() {
  const t = todayIso();
  const set = new Set(state.data.days.map((d) => d.date).filter((d) => d >= t));
  set.add(t);
  state.dates = [...set].sort().slice(0, 21);
}

function pickDefault() {
  const t = todayIso();
  if (dayInfo(t) && usefulMeals(dayInfo(t)).length) return t;
  return state.dates.find((d) => d > t && hasMenu(dayInfo(d))) || t;
}

function renderDays() {
  const t = todayIso();
  const track = $("#days");
  track.innerHTML = state.dates.map((date) => {
    const d = fromIso(date);
    const cls = ["day", hasMenu(dayInfo(date)) ? "has-menu" : "", date === t ? "is-today" : ""].join(" ");
    return `<button class="${cls}" role="tab" data-date="${date}" aria-selected="${date === state.selected}" aria-label="${longDate(date)}">
      <span class="dow">${date === t ? "auj." : DOW_SHORT[d.getDay()]}</span><span class="num">${d.getDate()}</span><span class="dot"></span></button>`;
  }).join("");
  const sel = track.querySelector('[aria-selected="true"]');
  if (sel) sel.scrollIntoView({ inline: "center", block: "nearest", behavior: "instant" in sel ? "instant" : "auto" });
}

function renderHeader() {
  const date = state.selected;
  $("#day-title").textContent = relativeTitle(date);
  const rel = relativeTitle(date);
  $("#day-date").textContent = rel === cap(DOW[fromIso(date).getDay()]) ? longDate(date).replace(/^\S+ /, "") : longDate(date);
  const st = dayStatus(date);
  const pill = $("#day-status");
  pill.hidden = !st;
  if (st) { pill.textContent = st.label; pill.className = `status ${st.cls}`; }
}

function itemHtml(raw) {
  const text = raw.trim();
  if (/:\s*$/.test(text)) return `<li class="subhead">${esc(text.replace(/\s*:\s*$/, ""))}</li>`;
  if (/non communiqu|^-+$/i.test(text)) return `<li class="muted">${esc(cap(text))}</li>`;
  let label = text;
  let price = "";
  const pm = label.match(/\s*\(?\s*(\d+\s?(?:€\s?\d{0,2}|[.,]\d{2}\s?€))\s*\)?\s*$/);
  if (pm) {
    // "1€50", "2,90€" -> "1,50 €"
    const [euros, cents = ""] = pm[1].replace(/\s/g, "").replace("€", ".").replace(",", ".").split(".").filter((x, i) => i === 0 || x !== "");
    price = `${euros}${cents ? "," + cents.padEnd(2, "0") : ""} €`;
    label = label.slice(0, pm.index).trim();
  }
  let html = esc(cap(label)).replace(/\b(BIO|Bio|bio)\b/g, '<span class="bio">bio</span>');
  return `<li><span>${html}</span>${price ? `<span class="price">${esc(price)}</span>` : ""}</li>`;
}

const ICON_PLATE = `<svg viewBox="0 0 56 56" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="28" cy="30" r="15"/><circle cx="28" cy="30" r="9" opacity=".5"/><path d="M8 12v10a3 3 0 0 0 3 3v19M8 12v8M14 12v10a3 3 0 0 1-3 3M48 12c-3 2-4 6-4 11h4v21" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const ICON_INFO = `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="10" cy="10" r="8"/><path d="M10 9v5M10 6.2v.1" stroke-linecap="round"/></svg>`;

function emptyState(title, text, withNext = true) {
  const next = withNext ? state.dates.find((d) => d > state.selected && hasMenu(dayInfo(d))) : null;
  const none = withNext && !next && !state.dates.some((d) => d > state.selected && hasMenu(dayInfo(d)));
  return `<section class="card empty">${ICON_PLATE}<h2>${esc(title)}</h2><p>${esc(text)}</p>${
    next ? `<button class="next" data-goto="${next}">Voir le menu de ${relativeTitle(next) === "Demain" ? "demain" : longDate(next).toLowerCase()}</button>` : ""
  }${none ? `<p class="hint">Aucun menu à venir n'est encore publié.</p>` : ""}</section>`;
}

function renderMeals(meals) {
  const box = $("#meals");
  if (meals.length < 2) { box.hidden = true; box.innerHTML = ""; return; }
  box.hidden = false;
  box.innerHTML = meals.map((m) => `<button class="meal-tab" role="tab" data-meal="${esc(m.key)}" aria-selected="${m.key === state.meal}">${esc(m.name)}</button>`).join("");
}

function renderMenu() {
  const main = $("#menu");
  const date = state.selected;
  const day = dayInfo(date);
  const meals = usefulMeals(day);
  if (!meals.some((m) => m.key === state.meal)) state.meal = (meals.find((m) => m.key === "midi" && m.sections.length) || meals.find((m) => m.sections.length) || meals[0])?.key || null;
  renderMeals(meals);

  let html = "";
  const meal = meals.find((m) => m.key === state.meal);
  const dow = DOW[fromIso(date).getDay()];
  if (!meal) {
    const flags = openingFlags(date);
    if (flags && !flags.includes("1")) html = emptyState(`Fermé le ${dow}`, "Le restaurant n'ouvre pas ce jour-là.");
    else if (!state.data.days.length) html = emptyState("Aucun menu publié", "Le CROUS n'a encore mis en ligne aucun menu à venir pour Cap Sud. Revenez un peu plus tard.", false);
    else html = emptyState("Menu pas encore publié", "Le CROUS n'a pas encore mis en ligne le menu de ce jour.");
  } else {
    html += meal.notices.map((n) => `<section class="card notice">${ICON_INFO}<span>${esc(n)}</span></section>`).join("");
    if (meal.closed) {
      html += emptyState(`Fermé ${MEAL_WORD[meal.key] || ""}`.trim(), "Pas de service pour ce repas.");
    } else if (!meal.sections.length) {
      if (!meal.notices.length) html += emptyState("Menu pas encore publié", "Le CROUS n'a pas encore mis en ligne le menu de ce jour.");
      else {
        const next = state.dates.find((d) => d > date && hasMenu(dayInfo(d)));
        if (next) html += `<button class="next standalone" data-goto="${next}">Voir le prochain menu · ${longDate(next).toLowerCase()}</button>`;
      }
    } else {
      const sections = meal.sections
        .map((s, i) => ({ ...s, i, cat: category(s.title) }))
        .sort((a, b) => a.cat[1] - b.cat[1] || a.i - b.i);
      html += sections.map((s) => `<section class="card cat-${s.cat[0]}"><h2>${esc(niceTitle(s.title || "Au menu"))}</h2><ul>${s.items.map(itemHtml).join("")}</ul></section>`).join("");
    }
  }
  main.innerHTML = html;
  main.classList.remove("enter");
  void main.offsetWidth;
  main.classList.add("enter");
}

function renderInfos() {
  const r = state.data.resto;
  $("#resto-name").textContent = r.name || "Resto U' Cap Sud";
  $("#resto-zone").textContent = r.zone || "";
  if (r.source) $("#source").href = r.source;
  const blocks = (r.infos || []).map((i) => `<div><h3>${esc(i.title)}</h3><p>${i.lines.map(esc).join("<br>")}</p></div>`);
  if (r.address) {
    const q = r.lat && r.lon ? `${r.lat},${r.lon}` : r.address;
    blocks.unshift(`<div><h3>Adresse</h3><p><a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}" target="_blank" rel="noopener">${esc(r.address)}</a></p></div>`);
  }
  if (r.phone) blocks.push(`<div><h3>Téléphone</h3><p><a href="tel:${esc(r.phone.replace(/\s/g, ""))}">${esc(r.phone)}</a></p></div>`);
  $("#infos-body").innerHTML = blocks.join("");
  $("#infos").hidden = !blocks.length;
}

function renderUpdated() {
  const u = state.data?.updated;
  if (!u) return;
  const mins = Math.round((Date.now() - new Date(u).getTime()) / 60000);
  let rel;
  if (mins < 1) rel = "à l'instant";
  else if (mins < 60) rel = `il y a ${mins} min`;
  else if (mins < 60 * 24) rel = `il y a ${Math.round(mins / 60)} h`;
  else rel = `le ${new Date(u).toLocaleDateString("fr-FR", { day: "numeric", month: "long" })}`;
  $("#updated").textContent = `Menu mis à jour ${rel}${navigator.onLine ? "" : " · hors ligne"}`;
}

function select(date, { keepMeal = false } = {}) {
  if (!date) return;
  state.selected = date;
  if (!keepMeal) state.meal = null;
  renderHeader();
  renderDays();
  renderMenu();
  // Bring the start of the menu back into view when the user was scrolled down.
  const y = $(".top").getBoundingClientRect().bottom + window.scrollY;
  if (window.scrollY > y) window.scrollTo({ top: y, behavior: "smooth" });
}

function shift(delta) {
  const i = state.dates.indexOf(state.selected);
  const next = state.dates[i + delta];
  if (next) select(next);
}

let toastTimer;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 2600);
}

async function load({ quiet = false } = {}) {
  try {
    const res = await fetch(`data/menu.json?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) throw new Error(res.status);
    return await res.json();
  } catch {
    // Offline: the service worker serves the last copy when it has one.
    try {
      const res = await fetch("data/menu.json");
      if (res.ok) { if (!quiet) toast("Hors ligne : dernier menu enregistré"); return await res.json(); }
    } catch {}
    return null;
  }
}

function apply(data) {
  const prevSelected = state.selected;
  state.data = data;
  buildDates();
  renderInfos();
  renderUpdated();
  const keep = prevSelected && state.dates.includes(prevSelected) && prevSelected >= todayIso();
  select(keep ? prevSelected : pickDefault(), { keepMeal: keep });
}

async function init() {
  const data = await load();
  if (!data) {
    $("#menu").innerHTML = `<section class="card empty">${ICON_PLATE}<h2>Menu indisponible</h2><p>Impossible de charger le menu. Vérifiez votre connexion puis réessayez.</p><button class="next" onclick="location.reload()">Réessayer</button></section>`;
    return;
  }
  apply(data);
}

// Events
$("#days").addEventListener("click", (e) => {
  const b = e.target.closest("[data-date]");
  if (b) select(b.dataset.date);
});
$("#meals").addEventListener("click", (e) => {
  const b = e.target.closest("[data-meal]");
  if (!b) return;
  state.meal = b.dataset.meal;
  renderMenu();
});
$("#menu").addEventListener("click", (e) => {
  const b = e.target.closest("[data-goto]");
  if (b) select(b.dataset.goto);
});

let touch = null;
$("#menu").addEventListener("touchstart", (e) => { const t = e.touches[0]; touch = { x: t.clientX, y: t.clientY }; }, { passive: true });
$("#menu").addEventListener("touchend", (e) => {
  if (!touch) return;
  const t = e.changedTouches[0];
  const dx = t.clientX - touch.x, dy = t.clientY - touch.y;
  touch = null;
  if (Math.abs(dx) > 60 && Math.abs(dy) < 50) shift(dx < 0 ? 1 : -1);
}, { passive: true });
document.addEventListener("keydown", (e) => {
  if (e.key === "ArrowRight") shift(1);
  if (e.key === "ArrowLeft") shift(-1);
});

// Refresh when the app comes back to the foreground (phones keep PWAs alive for days).
let lastLoad = Date.now();
document.addEventListener("visibilitychange", async () => {
  if (document.visibilityState !== "visible" || !state.data) return;
  if (Date.now() - lastLoad < 5 * 60 * 1000 && state.dates.includes(todayIso())) { renderUpdated(); return; }
  lastLoad = Date.now();
  const data = await load({ quiet: true });
  if (data) apply(data);
});
window.addEventListener("online", renderUpdated);
window.addEventListener("offline", renderUpdated);

if ("serviceWorker" in navigator && location.protocol === "https:") {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

init();

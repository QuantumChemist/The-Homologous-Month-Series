// Constants, state, DOM references and date helpers

// Navi, die Fee: für Wartehinweis, Anflug und Mauszeiger
const naviSvg = (size = 26, className = "") => `
  <svg class="navi-svg ${className}" viewBox="0 0 26 26" width="${size}" height="${size}" aria-hidden="true">
    <ellipse class="navi-wing-l" cx="7" cy="10" rx="5.5" ry="3" fill="rgba(220,248,255,0.85)" />
    <ellipse class="navi-wing-r" cx="19" cy="10" rx="5.5" ry="3" fill="rgba(220,248,255,0.85)" />
    <ellipse cx="8" cy="16" rx="4" ry="2.2" fill="rgba(200,240,255,0.75)" />
    <ellipse cx="18" cy="16" rx="4" ry="2.2" fill="rgba(200,240,255,0.75)" />
    <circle cx="13" cy="13" r="5" fill="#7ce8ff" />
    <circle cx="13" cy="13" r="3" fill="#ffffff" />
  </svg>`;
const MONTHS = ["Monober","Diober","Triober","Tetrober","Pentober","Hexober","September","October","November","December","Undecember","Duodecember","Tredecember"];
const WD = ["D7","D1","D2","D3","D4","D5","D6"];

const CLIENT_ID = "498225518385-2t52eks1pbgh8u1ksqi6h6alc1t7irq0.apps.googleusercontent.com";
const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.app.created";
const FALLBACK_CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar";
const DRIVE_SCOPE = `https://www.googleapis.com/auth/drive.appdata ${CALENDAR_SCOPE} openid email`;
const DRIVE_FILE = "hms-periods.json";
const APP_CALENDAR_SUMMARY = "The Homologous Month Series";
const REMEMBER_SIGNIN_KEY = "hms-remember-signin";
const LOGIN_HINT_KEY = "hms-login-hint";
const WRAPPED_STOPWORDS = new Set([
    "the","and","for","with","that","this","was","are","you","your","from","have","just","not","but","all","too",
    "und","der","die","das","ein","eine","einer","eines","ist","sind","ich","du","wir","ihr","sie","den","dem",
    "des","mit","auf","aus","nicht","noch","auch","wie","dass","hab","habe","hat","zum","zur","von","bei","im",
    "in","an","am","zu","so","mal","oder","mehr","wenig","heute","gestern","morgen"
]);

let accessToken = null;
let driveFileId = null;
let tokenClient = null;
let authPromptMode = "consent";
let grantedScopes = new Set();
let wrappedSlides = [];
let wrappedIndex = 0;

const syncStatus = q("syncStatus");
const loginBtn = q("loginBtn");
const logoutBtn = q("logoutBtn");
const rememberMe = q("rememberMe");

const state = { year: new Date().getFullYear(), monthIndex: 0, entries: [], profile: { birthdayOrd: null, cycleLength: 28, calendarId: null, nextPeriodEventId: null }, editingEntry: null };

const el = {
    prev: q("prev"), next: q("next"), monthLabel: q("monthLabel"), cal: q("calendar"), calLegend: q("calLegend"),
    yearInput: q("yearInput"), jump: q("jump"), todayBtn: q("todayBtn"), overviewBtn: q("overviewBtn"), yearOverview: q("yearOverview"), sm: q("sm"), em: q("em"),
    sd: q("sd"), ed: q("ed"), notes: q("notes"), save: q("save"), cancelEdit: q("cancelEdit"), cycleLength: q("cycleLength"), nextPeriodText: q("nextPeriodText"), entries: q("entries"), clearYear: q("clearYear"), clearAll: q("clearAll"),
    bdm: q("bdm"), bdd: q("bdd"), saveBirthday: q("saveBirthday"), clearBirthday: q("clearBirthday"),
    wrappedDock: q("wrappedDock"),
    wrappedBtn: q("wrappedBtn"), wrappedModal: q("wrappedModal"), wrappedTitle: q("wrappedTitle"), wrappedBody: q("wrappedBody"),
    wrappedClose: q("wrappedClose"), wrappedPrev: q("wrappedPrev"), wrappedNext: q("wrappedNext"), wrappedStep: q("wrappedStep")
};

let lastStatus = ["Not signed in"];
function setStatus(msg, vars) {
    lastStatus = [msg, vars];
    syncStatus.textContent = t(msg, vars);
}

function resetEditState() {
    state.editingEntry = null;
    el.save.dataset.key = "Save";
    el.save.textContent = t("Save");
    el.cancelEdit.hidden = true;
}

function applyYearChange(newYear) {
    state.year = newYear;
    setYearInput(state.year);
    monthOptions();
    syncBirthdayInputsFromState();
}

function getEntriesForYear(year = state.year) {
    return state.entries
    .filter((e) => e.year === year)
    .sort((a, b) => a.start - b.start);
}


function initCycleLengthOptions() {
    el.cycleLength.innerHTML = Array.from({ length: 46 }, (_, i) => {
    const v = 15 + i;
    return `<option value="${v}">${v}</option>`;
    }).join("");
}

function q(id){ return document.getElementById(id); }

function isLeap(y){ return (y%4===0 && y%100!==0) || (y%400===0); }
function maxOrdinal(y){ return isLeap(y) ? 366 : 365; }
function toOrdinal(m, d){ return m*28 + d; } // m:0..12, d:1..28 => 1..364
function fromOrdinal(o){
    if(o<=364){ const m=Math.floor((o-1)/28), d=((o-1)%28)+1; return {m,d,inter:false}; }
    return {inter:true, d:o-364}; // 1 or 2
}
function todayOrdinalInYear(y) {
    const t = new Date();
    if (t.getFullYear() !== y) return null;
    const utcToday = Date.UTC(y, t.getMonth(), t.getDate());
    const utcJan1 = Date.UTC(y, 0, 1);
    return Math.round((utcToday - utcJan1) / 86400000) + 1;
}

function maxDayForMonth(monthIndex, year, allowLeap = false) {
    return monthIndex === 13 ? ((allowLeap || isLeap(year)) ? 2 : 1) : 28;
}

function selectionToOrdinal(monthIndex, day, year) {
    return monthIndex === 13 ? 364 + day : toOrdinal(monthIndex, day);
}

function setDayLimit(monthSelect, dayInput, allowLeap = false) {
    const monthIndex = Number(monthSelect.value);
    const max = maxDayForMonth(monthIndex, state.year, allowLeap);
    const current = Number(dayInput.value) || 1;
    dayInput.innerHTML = Array.from({ length: max }, (_, i) => {
    const day = i + 1;
    return `<option value="${day}">${day}</option>`;
    }).join("");
    dayInput.value = String(Math.min(Math.max(current, 1), max));
}

function fitMonthLabel() {
    let size = 16;
    el.monthLabel.style.fontSize = size + "px";
    while (el.monthLabel.scrollWidth > el.monthLabel.clientWidth && size > 9) {
    size -= 0.5;
    el.monthLabel.style.fontSize = size + "px";
    }
}

function fitYearInputWidth() {
    const digits = Math.max(4, el.yearInput.value.trim().length || 1);
    el.yearInput.style.width = `${digits + 2}ch`;
}

function setYearInput(year) {
    el.yearInput.value = String(year);
    fitYearInputWidth();
}

function astroEvent(year, ord) {
    const shift = isLeap(year) ? 1 : 0;
    const items = [];
    const fixedEvents = {
        [79 + shift]:  { icon: "🌱", label: "Equinox" },
        [172 + shift]: { icon: "☀",  label: "Solstice" },
        [265 + shift]: { icon: "🍂", label: "Equinox" },
        [355 + shift]: { icon: "❄",  label: "Solstice" },
        [365 + shift]: { icon: "✨", label: "Sylvester" }
    };
    if (fixedEvents[ord]) items.push(fixedEvents[ord]);

    const bday = state.profile?.birthdayOrd;
    if (bday === ord || (bday === 366 && !isLeap(year) && ord === 365)) {
        items.push({ icon: "🎂", label: "Birthday" });
    }
    if (!items.length) return null;
    return {
        icons: items.map(x => x.icon).join(""),
        items
    };
}

function formatDateDE(date) {
    const d = String(date.getDate()).padStart(2, "0");
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const y = date.getFullYear();
    return `${d}.${m}.${y}`;
}

function formatDateISO(date) {
    const d = String(date.getDate()).padStart(2, "0");
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const y = date.getFullYear();
    return `${y}-${m}-${d}`;
}

function formatHmsDateFromDate(date) {
    const year = date.getFullYear();
    const utcDate = Date.UTC(year, date.getMonth(), date.getDate());
    const utcJan1 = Date.UTC(year, 0, 1);
    const ord = Math.round((utcDate - utcJan1) / 86400000) + 1;
    const mapped = fromOrdinal(Math.min(Math.max(ord, 1), maxOrdinal(year)));
    return mapped.inter ? `${t("Intercalary")} ${mapped.d}` : `${MONTHS[mapped.m]} ${mapped.d}`;
}

function getLatestPeriodStart() {
    const validEntries = state.entries
    .filter((e) => Number.isInteger(e?.year) && Number.isInteger(e?.start))
    .sort((a, b) => (a.year - b.year) || (a.start - b.start));
    if (!validEntries.length) return null;
    return validEntries[validEntries.length - 1];
}
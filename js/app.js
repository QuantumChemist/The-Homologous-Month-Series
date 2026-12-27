// App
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
    prev: q("prev"), next: q("next"), monthLabel: q("monthLabel"), cal: q("calendar"),
    yearInput: q("yearInput"), jump: q("jump"), todayBtn: q("todayBtn"), overviewBtn: q("overviewBtn"), yearOverview: q("yearOverview"), sm: q("sm"), em: q("em"),
    sd: q("sd"), ed: q("ed"), notes: q("notes"), save: q("save"), cancelEdit: q("cancelEdit"), cycleLength: q("cycleLength"), nextPeriodText: q("nextPeriodText"), entries: q("entries"), clearYear: q("clearYear"), clearAll: q("clearAll"),
    bdm: q("bdm"), bdd: q("bdd"), saveBirthday: q("saveBirthday"), clearBirthday: q("clearBirthday"),
    wrappedDock: q("wrappedDock"),
    wrappedBtn: q("wrappedBtn"), wrappedModal: q("wrappedModal"), wrappedTitle: q("wrappedTitle"), wrappedBody: q("wrappedBody"),
    wrappedClose: q("wrappedClose"), wrappedPrev: q("wrappedPrev"), wrappedNext: q("wrappedNext"), wrappedStep: q("wrappedStep")
};

function setStatus(msg) {
    syncStatus.textContent = msg;
}

function resetEditState() {
    state.editingEntry = null;
    el.save.textContent = "Save";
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

function setRememberSignin(enabled) {
    localStorage.setItem(REMEMBER_SIGNIN_KEY, enabled ? "1" : "0");
    rememberMe.checked = enabled;
}

function wantsRememberSignin() {
    return localStorage.getItem(REMEMBER_SIGNIN_KEY) === "1";
}

function getLoginHint() {
    return localStorage.getItem(LOGIN_HINT_KEY) || "";
}

function setLoginHint(email) {
    const normalized = (email || "").trim();
    if (normalized) {
    localStorage.setItem(LOGIN_HINT_KEY, normalized);
    } else {
    localStorage.removeItem(LOGIN_HINT_KEY);
    }
}

async function persistLoginHintFromGoogle() {
    if (!accessToken) return;
    try {
    const res = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
        headers: { Authorization: `Bearer ${accessToken}` }
    });
    if (!res.ok) return;
    const info = await res.json();
    if (info && info.email) setLoginHint(info.email);
    } catch (err) {
    console.warn("Could not persist login hint", err);
    }
}

async function driveFetch(url, options = {}) {
    const res = await fetch(url, {
    ...options,
    headers: {
        Authorization: `Bearer ${accessToken}`,
        ...(options.headers || {})
    }
    });
    if (!res.ok) throw new Error(`Drive API error: ${res.status}`);
    return res;
}

async function calendarFetch(url, options = {}) {
    const res = await fetch(url, {
    ...options,
    headers: {
        Authorization: `Bearer ${accessToken}`,
        ...(options.headers || {})
    }
    });
    if (!res.ok) {
    let detail = "";
    try {
        const data = await res.json();
        detail = data?.error?.message || "";
    } catch (_err) {
        detail = "";
    }
    const suffix = detail ? ` — ${detail}` : "";
    throw new Error(`Calendar API error: ${res.status}${suffix}`);
    }
    return res;
}

function normalizeDriveData(raw) {
    const rawEntries = Array.isArray(raw)
    ? raw
    : (raw && typeof raw === "object" && Array.isArray(raw.entries) ? raw.entries : []);

    const entries = rawEntries
    .filter((e) => e && typeof e === "object")
    .map((e) => {
        const year = Number.isInteger(e.year) ? e.year : null;
        const start = Number.isInteger(e.start) ? e.start : null;
        const end = Number.isInteger(e.end) ? e.end : null;
        const notes = typeof e.notes === "string" ? e.notes : "";
        if (!Number.isInteger(year) || year < 1 || !Number.isInteger(start) || !Number.isInteger(end)) {
        return null;
        }

        let normalizedStart = start;
        let normalizedEnd = end;
        if (normalizedStart > normalizedEnd) {
        [normalizedStart, normalizedEnd] = [normalizedEnd, normalizedStart];
        }

        const max = maxOrdinal(year);
        if (normalizedStart < 1 || normalizedEnd < 1 || normalizedStart > max || normalizedEnd > max) {
        return null;
        }

        return { year, start: normalizedStart, end: normalizedEnd, notes };
    })
    .filter(Boolean);

    const rawBirthday = raw && typeof raw === "object" ? raw.profile?.birthdayOrd : null;
    const birthdayOrd = Number.isInteger(rawBirthday) && rawBirthday >= 1 && rawBirthday <= 366 ? rawBirthday : null;
    const rawCycleLength = raw && typeof raw === "object" ? raw.profile?.cycleLength : null;
    const cycleLength = Number.isInteger(rawCycleLength) && rawCycleLength >= 15 && rawCycleLength <= 60 ? rawCycleLength : 28;
    const rawCalendarId = raw && typeof raw === "object" ? raw.profile?.calendarId : null;
    const calendarId = typeof rawCalendarId === "string" && rawCalendarId.trim() ? rawCalendarId : null;
    const rawNextPeriodEventId = raw && typeof raw === "object" ? raw.profile?.nextPeriodEventId : null;
    const nextPeriodEventId = typeof rawNextPeriodEventId === "string" && rawNextPeriodEventId.trim() ? rawNextPeriodEventId : null;

    return { entries, profile: { birthdayOrd, cycleLength, calendarId, nextPeriodEventId } };
}

function serializeDriveData() {
    return {
    entries: state.entries,
    profile: {
        birthdayOrd: Number.isInteger(state.profile?.birthdayOrd) ? state.profile.birthdayOrd : null,
        cycleLength: Number.isInteger(state.profile?.cycleLength) ? state.profile.cycleLength : 28,
        calendarId: state.profile?.calendarId || null,
        nextPeriodEventId: state.profile?.nextPeriodEventId || null
    }
    };
}

async function loadFromDrive() {
    setStatus("Syncing with Google Drive...");
    const qParams = encodeURIComponent(`name='${DRIVE_FILE}' and trashed=false and 'appDataFolder' in parents`);
    const listRes = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?q=${qParams}&spaces=appDataFolder&fields=files(id,name)`
    );
    const { files } = await listRes.json();

    if (files && files.length > 0) {
    driveFileId = files[0].id;
    const fileRes = await driveFetch(
        `https://www.googleapis.com/drive/v3/files/${driveFileId}?alt=media`
    );
    const rawData = await fileRes.json();
    const normalized = normalizeDriveData(rawData);
    state.entries = normalized.entries;
    state.profile = normalized.profile;
    } else {
    state.entries = [];
    state.profile = { birthdayOrd: null, cycleLength: 28, calendarId: null, nextPeriodEventId: null };
    await persistToDrive();
    }

    syncBirthdayInputsFromState();
    el.cycleLength.value = String(state.profile.cycleLength || 28);
    renderCalendar();
    renderEntries();
    setStatus("Synced with Google Drive ✓");
}

async function persistToDrive(options = {}) {
    const { skipCalendarSync = false } = options;
    if (!accessToken) {
    alert("Please sign in with Google first to save entries.");
    return;
    }
    setStatus("Saving to Drive & Calendar...");
    const body = JSON.stringify(serializeDriveData());

    if (driveFileId) {
    await driveFetch(
        `https://www.googleapis.com/upload/drive/v3/files/${driveFileId}?uploadType=media`,
        {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body
        }
    );
    } else {
    const boundary = "hms_boundary_13";
    const metadata = JSON.stringify({ name: DRIVE_FILE, parents: ["appDataFolder"] });
    const multipartBody =
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
        `--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`;

    const createRes = await driveFetch(
        "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart",
        {
        method: "POST",
        headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
        body: multipartBody
        }
    );
    const created = await createRes.json();
    driveFileId = created.id;
    }

    setStatus("Synced: Drive & Calendar ✓");
    if (!skipCalendarSync) {
    try {
        await syncNextPeriodCalendarEvent();
    } catch (err) {
        console.warn("Calendar sync skipped:", err);
        const message = String(err?.message || "");
        if (message.includes("missing_calendar_scope")) {
        setStatus("Synced with Google Drive ✓ · Calendar reminders need re-login consent.");
        } else {
        setStatus("Synced with Google Drive ✓ · Calendar reminder sync failed.");
        }
    }
    }
}

function initGoogleAuth() {
    if (!window.google || !google.accounts) return;
    tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: CLIENT_ID,
    scope: DRIVE_SCOPE,
    callback: async (resp) => {
        if (resp.error) {
        if (authPromptMode === "") {
            setStatus("Not signed in");
            return;
        }
        setStatus(`Sign-in failed: ${resp.error}`);
        return;
        }
        accessToken = resp.access_token;
        grantedScopes = new Set(String(resp.scope || "").split(/\s+/).filter(Boolean));
        loginBtn.style.display = "none";
        logoutBtn.style.display = "inline-block";
        try {
        await persistLoginHintFromGoogle();
        await loadFromDrive();
        } catch (err) {
        console.error("Drive sync failed:", err);
        setStatus(`Sync error: ${err.message || err}`);
        syncBirthdayInputsFromState();
        renderCalendar();
        renderEntries();
        }
    }
    });
}

function requestGoogleToken(promptMode) {
    authPromptMode = promptMode;
    if (!tokenClient) initGoogleAuth();
    if (!tokenClient) {
    setStatus("Google Auth not ready");
    return;
    }
    const request = { prompt: promptMode };
    if (promptMode === "") {
    const hint = getLoginHint();
    if (hint) request.login_hint = hint;
    }
    tokenClient.requestAccessToken(request);
}

function hasCalendarScope() {
    if (!grantedScopes.size) return false;
    return grantedScopes.has(CALENDAR_SCOPE) || grantedScopes.has(FALLBACK_CALENDAR_SCOPE);
}

function trySilentRestore(attempt = 0) {
    if (window.google && google.accounts && google.accounts.oauth2) {
    requestGoogleToken("");
    return;
    }
    if (attempt < 20) {
    setTimeout(() => trySilentRestore(attempt + 1), 150);
    }
}

rememberMe.onchange = () => {
    setRememberSignin(rememberMe.checked);
};

loginBtn.onclick = () => {
    setRememberSignin(rememberMe.checked);
    requestGoogleToken("select_account consent");
};

logoutBtn.onclick = () => {
    if (accessToken) google.accounts.oauth2.revoke(accessToken);
    accessToken = null;
    grantedScopes = new Set();
    driveFileId = null;
    state.entries = [];
    state.profile = { birthdayOrd: null, cycleLength: 28, calendarId: null, nextPeriodEventId: null };
    setRememberSignin(false);
    setLoginHint("");
    syncBirthdayInputsFromState();
    el.cycleLength.value = "28";
    resetEditState();
    loginBtn.style.display = "inline-block";
    logoutBtn.style.display = "none";
    setStatus("Signed out");
    setDayLimit(el.sm, el.sd);
    setDayLimit(el.em, el.ed);
    setDayLimit(el.bdm, el.bdd, true);
    renderCalendar();
    renderEntries();
};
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
    const labels = [];
    const fixedEvents = {
    [79 + shift]: "🌱 Equinox",
    [172 + shift]: "☀ Solstice",
    [265 + shift]: "🍂 Equinox",
    [355 + shift]: "❄ Solstice",
    [365 + shift]: "✨ Sylvester"
    };
    if (fixedEvents[ord]) labels.push(fixedEvents[ord]);

    const bday = state.profile?.birthdayOrd;
    if (bday === ord || (bday === 366 && !isLeap(year) && ord === 365)) {
    labels.push("🎂 Birthday");
    }
    return labels.join(" · ");
}

function monthOptions(){
    const monthOpts = MONTHS.map((m,i)=>`<option value="${i}">${m}</option>`).join("");
    const intercalaryOpt = `<option value="13">Intercalary day</option>`;
    const opts = monthOpts + intercalaryOpt;

    const bindMonthSelect = (monthSelect, daySelect, defaultValue = 0) => {
    const previous = Number(monthSelect.value);
    monthSelect.innerHTML = opts;
    const hasPrevious = Number.isInteger(previous) && [...monthSelect.options].some(o => Number(o.value) === previous);
    monthSelect.value = hasPrevious ? String(previous) : String(defaultValue);
    setDayLimit(monthSelect, daySelect, monthSelect === el.bdm);
    };

    bindMonthSelect(el.sm, el.sd, 0);
    bindMonthSelect(el.em, el.ed, 0);
    bindMonthSelect(el.bdm, el.bdd, 0);
}

function syncBirthdayInputsFromState() {
    const rawOrd = state.profile?.birthdayOrd;
    const targetOrd = rawOrd === 366 && !isLeap(state.year) ? 365 : rawOrd;
    if (Number.isInteger(rawOrd) && rawOrd >= 1 && rawOrd <= 366) {
    const mapped = fromOrdinal(targetOrd);
    el.bdm.value = String(mapped.inter ? 13 : mapped.m);
    setDayLimit(el.bdm, el.bdd, true);
    el.bdd.value = String(rawOrd === 366 ? 2 : mapped.d);
    return;
    }
    const todayOrd = todayOrdinalInYear(state.year);
    const fallback = todayOrd ? fromOrdinal(Math.min(todayOrd, maxOrdinal(state.year))) : { m: 0, d: 1, inter: false };
    el.bdm.value = String(fallback.inter ? 13 : fallback.m);
    setDayLimit(el.bdm, el.bdd, true);
    el.bdd.value = String(fallback.d);
}

function resetPeriodFormToToday() {
    const todayOrd = todayOrdinalInYear(state.year);
    if (!todayOrd) return;

    const startInfo = fromOrdinal(todayOrd);
    el.sm.value = String(startInfo.inter ? 13 : startInfo.m);
    setDayLimit(el.sm, el.sd);
    el.sd.value = String(startInfo.d);

    const endOrd = Math.min(todayOrd + 4, maxOrdinal(state.year));
    const endInfo = fromOrdinal(endOrd);
    el.em.value = String(endInfo.inter ? 13 : endInfo.m);
    setDayLimit(el.em, el.ed);
    el.ed.value = String(endInfo.d);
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
    return mapped.inter ? `Intercalary ${mapped.d}` : `${MONTHS[mapped.m]} ${mapped.d}`;
}

function getLatestPeriodStart() {
    const validEntries = state.entries
    .filter((e) => Number.isInteger(e?.year) && Number.isInteger(e?.start))
    .sort((a, b) => (a.year - b.year) || (a.start - b.start));
    if (!validEntries.length) return null;
    return validEntries[validEntries.length - 1];
}

async function ensureAppCalendar() {
    if (state.profile?.calendarId) {
    const storedId = state.profile.calendarId;
    try {
        await calendarFetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(storedId)}`);
        return storedId;
    } catch (err) {
        const msg = String(err?.message || "");
        if (!msg.includes("404")) throw err;
        state.profile.calendarId = null;
        state.profile.nextPeriodEventId = null;
        await persistToDrive({ skipCalendarSync: true });
    }
    }

    const createRes = await calendarFetch("https://www.googleapis.com/calendar/v3/calendars", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
        summary: APP_CALENDAR_SUMMARY,
        description: "Auto-managed by The Homologous Month Series app."
    })
    });
    const created = await createRes.json();
    const id = created?.id || null;
    if (!id) throw new Error("Calendar API error: missing calendar id");
    state.profile.calendarId = id;
    await persistToDrive({ skipCalendarSync: true });
    return id;
}

async function syncNextPeriodCalendarEvent() {
    if (!accessToken) return;
    if (!hasCalendarScope()) {
    throw new Error("missing_calendar_scope");
    }
    const latest = getLatestPeriodStart();
    if (!latest) {
    if (state.profile?.calendarId && state.profile?.nextPeriodEventId) {
        const calendarId = encodeURIComponent(state.profile.calendarId);
        const eventId = encodeURIComponent(state.profile.nextPeriodEventId);
        try {
        await calendarFetch(`https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events/${eventId}`, {
            method: "DELETE"
        });
        } catch (err) {
        if (!String(err?.message || "").includes("404")) throw err;
        }
        state.profile.nextPeriodEventId = null;
        await persistToDrive({ skipCalendarSync: true });
    }
    return;
    }

    let calendarId = await ensureAppCalendar();
    const cycle = Number.isInteger(state.profile?.cycleLength) ? state.profile.cycleLength : 28;
    const base = new Date(latest.year, 0, latest.start);
    const nextStart = new Date(base);
    nextStart.setDate(nextStart.getDate() + cycle);
    const nextEnd = new Date(nextStart);
    nextEnd.setDate(nextEnd.getDate() + 1);
    const hmsLabel = formatHmsDateFromDate(nextStart);
    const nextDateDE = formatDateDE(nextStart);

    const eventPayload = {
    summary: `🩸 Next period (est. — ${hmsLabel})`,
    description: `Heads up, cutie! Your next period is estimated to start around ${nextDateDE}. Time to stock up on cozy snacks, hot tea & extra self-care — you got this! UwU 💖✨`,
    start: { date: formatDateISO(nextStart) },
    end: { date: formatDateISO(nextEnd) },
    reminders: {
        useDefault: false,
        overrides: [{ method: "popup", minutes: 6480 }, { method: "popup", minutes: 3600 }]
    }
    };

    const encodedCalendarId = encodeURIComponent(calendarId);
    const existingEventId = state.profile?.nextPeriodEventId;
    if (existingEventId) {
    const encodedEventId = encodeURIComponent(existingEventId);
    try {
        await calendarFetch(
        `https://www.googleapis.com/calendar/v3/calendars/${encodedCalendarId}/events/${encodedEventId}`,
        {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(eventPayload)
        }
        );
        return;
    } catch (err) {
        const msg = String(err?.message || "");
        if (!msg.includes("404")) throw err;
        state.profile.nextPeriodEventId = null;
        await persistToDrive({ skipCalendarSync: true });
    }
    }

    try {
    const createRes = await calendarFetch(
        `https://www.googleapis.com/calendar/v3/calendars/${encodedCalendarId}/events`,
        {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(eventPayload)
        }
    );
    const created = await createRes.json();
    if (!created?.id) throw new Error("Calendar API error: missing event id");
    state.profile.nextPeriodEventId = created.id;
    await persistToDrive({ skipCalendarSync: true });
    } catch (err) {
    const msg = String(err?.message || "");
    if (!msg.includes("404")) throw err;
    state.profile.calendarId = null;
    await persistToDrive({ skipCalendarSync: true });
    calendarId = await ensureAppCalendar();
    const retryRes = await calendarFetch(
        `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`,
        {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(eventPayload)
        }
    );
    const retryCreated = await retryRes.json();
    if (!retryCreated?.id) throw new Error("Calendar API error: missing event id");
    state.profile.nextPeriodEventId = retryCreated.id;
    await persistToDrive({ skipCalendarSync: true });
    }
}

function renderNextPeriodEstimate() {
    const latest = getLatestPeriodStart();
    if (!latest) {
    el.nextPeriodText.textContent = "Next period (est.): —";
    return;
    }

    const cycle = Number.isInteger(state.profile?.cycleLength) ? state.profile.cycleLength : 28;
    const base = new Date(latest.year, 0, latest.start);
    const next = new Date(base);
    next.setDate(next.getDate() + cycle);
    el.nextPeriodText.textContent = `Next period (est.): ${formatDateDE(next)}`;
}

function periodSetForView(){
    const set = new Set();
    for(const e of state.entries){
    if(e.year !== state.year) continue;
    for(let o=e.start; o<=e.end; o++) set.add(o);
    }
    return set;
}

function renderYearOverview(periodSet, todayOrd) {
    if (el.yearOverview.hidden) return;
    const rows = [];
    for (let m = 0; m < MONTHS.length; m++) {
    const cells = [];
    for (let d = 1; d <= 28; d++) {
        const ord = toOrdinal(m, d);
        const wd = new Date(state.year, 0, ord).getDay();
        const cls = ["yo-day"];
        if (wd === 0 || wd === 6) cls.push("weekend");
        if (periodSet.has(ord)) cls.push("period");
        if (todayOrd === ord) cls.push("today");
        cells.push(`<div class="${cls.join(" ")}" title="${MONTHS[m]} ${d} (Day ${ord})"></div>`);
    }
    rows.push(`<div class="yo-row"><div class="yo-label">${MONTHS[m]}</div><div class="yo-days">${cells.join("")}</div></div>`);
    }

    const interCount = isLeap(state.year) ? 2 : 1;
    const interCells = [];
    for (let i = 1; i <= interCount; i++) {
    const ord = 364 + i;
    const wd = new Date(state.year, 0, ord).getDay();
    const cls = ["yo-day"];
    if (wd === 0 || wd === 6) cls.push("weekend");
    if (periodSet.has(ord)) cls.push("period");
    if (todayOrd === ord) cls.push("today");
    interCells.push(`<div class="${cls.join(" ")}" title="Intercalary ${i} (Day ${ord})"></div>`);
    }
    rows.push(`<div class="yo-row"><div class="yo-label">Intercalary</div><div class="yo-days intercalary">${interCells.join("")}</div></div>`);

    el.yearOverview.innerHTML = rows.join("");
}

function renderCalendar(){
    // deferred, because the sky constants are declared further down on first load
    queueMicrotask(updateSkyByTimeOfDay);
    const per = periodSetForView();
    const today = todayOrdinalInYear(state.year);
    renderYearOverview(per, today);
    const isIntercalary = state.monthIndex === 13;
    if (el.wrappedBtn.parentElement !== el.wrappedDock) {
    el.wrappedBtn.classList.remove("wrapped-cta-day");
    el.wrappedDock.appendChild(el.wrappedBtn);
    }
    const firstOrd = isIntercalary ? 365 : state.monthIndex * 28 + 1;
    const startWeekday = new Date(state.year, 0, firstOrd).getDay();
    const dowCount = isIntercalary ? (isLeap(state.year) ? 2 : 1) : 7;
    const dowHeaders = Array.from({ length: 7 }, (_, i) => {
    if (i >= dowCount) return `<div class="dow"></div>`;
    const wdIndex = (startWeekday + i) % 7;
    const weekendClass = (wdIndex === 0 || wdIndex === 6) ? " weekend-col" : "";
    return `<div class="dow${weekendClass}">${WD[wdIndex]}</div>`;
    }).join("");

    el.monthLabel.textContent = isIntercalary ? "Intercalary Days" : MONTHS[state.monthIndex];
    fitMonthLabel();

    if(isIntercalary){
    const maxI = isLeap(state.year) ? 2 : 1;
    const wrappedEnabled = !el.wrappedBtn.hidden;
    let html = `<div class="grid">${dowHeaders}</div><div class="row mt-8">`;
    for(let i=1;i<=maxI;i++){
        const ord = 364 + i;
        const cls = ["day"];
        const wdIndex = (startWeekday + (i - 1)) % 7;
        if (wdIndex === 0 || wdIndex === 6) cls.push("weekend");
        if(per.has(ord)) cls.push("period");
        if(today===ord) cls.push("today");
        const weekday = WD[wdIndex];
        const astro = astroEvent(state.year, ord);
        html += `<div class="${cls.join(" ")}" style="width:140px"><div>Intercalary ${i} (${weekday})</div><small>Day ${ord}</small>${astro ? `<div class="astro">${astro}</div>` : ""}</div>`;
    }
    html += `<div id="wrappedInlineSlot" class="day wrapped-inline-slot${wrappedEnabled ? "" : " inactive"}">${wrappedEnabled ? "" : "<span>Wrapped</span>"}</div>`;
    html += `</div>`;
    el.cal.innerHTML = html;
    if (wrappedEnabled) {
        const slot = q("wrappedInlineSlot");
        if (slot) {
        el.wrappedBtn.classList.add("wrapped-cta-day");
        slot.appendChild(el.wrappedBtn);
        }
    }
    return;
    }

    let html = `<div class="grid">${dowHeaders}`;
    for(let d=1; d<=28; d++){
    const ord = toOrdinal(state.monthIndex, d);
    const wdIndex = (startWeekday + (d - 1)) % 7;
    const cls = ["day"];
    if (wdIndex === 0 || wdIndex === 6) cls.push("weekend");
    if(per.has(ord)) cls.push("period");
    if(today===ord) cls.push("today");
    const astro = astroEvent(state.year, ord);
    html += `<div class="${cls.join(" ")}"><div>${d}</div><small>Day ${ord}</small>${astro ? `<div class="astro">${astro}</div>` : ""}</div>`;
    }
    html += `</div>`;
    el.cal.innerHTML = html;
}

function renderEntries(){
    const yearEntries = getEntriesForYear();
    if(!yearEntries.length){ el.entries.innerHTML = `<div class="muted">No entries yet.</div>`; renderNextPeriodEstimate(); return; }
    el.entries.innerHTML = yearEntries.map((e,idx)=>{
    const s = fromOrdinal(e.start), t = fromOrdinal(e.end);
    const a = s.inter ? `Intercalary ${s.d}` : `${MONTHS[s.m]} ${s.d}`;
    const b = t.inter ? `Intercalary ${t.d}` : `${MONTHS[t.m]} ${t.d}`;
    return `<div class="entry"><strong>${a} → ${b}</strong><div class="muted">Day ${e.start}–${e.end}</div>${e.notes?`<div>${escapeHtml(e.notes)}</div>`:""}<div style="margin-top:6px"><button data-edit="${idx}">Edit</button> <button data-del="${idx}">Delete</button></div></div>`;
    }).join("");
    el.entries.querySelectorAll("[data-edit]").forEach(b => b.onclick = () => {
    const victim = yearEntries[Number(b.dataset.edit)];
    if (!victim) return;
    const startInfo = fromOrdinal(victim.start);
    const endInfo = fromOrdinal(victim.end);
    el.sm.value = String(startInfo.inter ? 13 : startInfo.m);
    setDayLimit(el.sm, el.sd);
    el.sd.value = String(startInfo.d);
    el.em.value = String(endInfo.inter ? 13 : endInfo.m);
    setDayLimit(el.em, el.ed);
    el.ed.value = String(endInfo.d);
    el.notes.value = victim.notes || "";
    state.editingEntry = victim;
    el.save.textContent = "Update";
    el.cancelEdit.hidden = false;
    });
    el.entries.querySelectorAll("[data-del]").forEach(b => b.onclick = async () => {
    const victim = yearEntries[Number(b.dataset.del)];
    if (!victim) return;
    state.entries = state.entries.filter(e => !(e.year === victim.year && e.start === victim.start && e.end === victim.end && e.notes === victim.notes));
    if (state.editingEntry === victim) {
        resetEditState();
    }
    await persistToDrive(); renderCalendar(); renderEntries();
    });
    renderNextPeriodEstimate();
}

function escapeHtml(s){ return s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;"); }

function isIntercalaryToday() {
    const now = new Date();
    const ord = todayOrdinalInYear(now.getFullYear());
    if (!ord) return false;
    return ord === 365 || ord === 366;
}

function updateWrappedButtonVisibility() {
    el.wrappedBtn.hidden = !isIntercalaryToday();
}

function getPeriodDaySet(year) {
    const set = new Set();
    for (const e of state.entries) {
    if (e.year !== year) continue;
    const start = Math.max(1, e.start);
    const end = Math.min(maxOrdinal(year), e.end);
    for (let ord = start; ord <= end; ord++) set.add(ord);
    }
    return set;
}

function longestStreak(sortedDays) {
    if (!sortedDays.length) return 0;
    let best = 1;
    let curr = 1;
    for (let i = 1; i < sortedDays.length; i++) {
    if (sortedDays[i] === sortedDays[i - 1] + 1) {
        curr += 1;
    } else {
        curr = 1;
    }
    if (curr > best) best = curr;
    }
    return best;
}

function monthLabelFromOrdinal(year, ord) {
    const mapped = fromOrdinal(Math.min(Math.max(ord, 1), maxOrdinal(year)));
    return mapped.inter ? `Intercalary ${mapped.d}` : `${MONTHS[mapped.m]} ${mapped.d}`;
}

function buildWrappedSlides(year) {
    const yearEntries = getEntriesForYear(year);
    const periodDays = getPeriodDaySet(year);
    const sortedDays = Array.from(periodDays).sort((a, b) => a - b);
    const dayCount = sortedDays.length;
    const streak = longestStreak(sortedDays);
    const coveragePct = maxOrdinal(year) ? Math.round((dayCount / maxOrdinal(year)) * 100) : 0;

    const monthCounts = Array.from({ length: 13 }, () => 0);
    const weekdayCounts = Array.from({ length: 7 }, () => 0);
    for (const ord of sortedDays) {
    const mapped = fromOrdinal(ord);
    if (!mapped.inter) monthCounts[mapped.m] += 1;
    weekdayCounts[new Date(year, 0, ord).getDay()] += 1;
    }

    let busiestMonth = "—";
    let busiestMonthDays = 0;
    monthCounts.forEach((value, idx) => {
    if (value > busiestMonthDays) {
        busiestMonthDays = value;
        busiestMonth = MONTHS[idx];
    }
    });

    let powerWeekday = "—";
    let powerWeekdayCount = 0;
    weekdayCounts.forEach((value, idx) => {
    if (value > powerWeekdayCount) {
        powerWeekdayCount = value;
        powerWeekday = WD[idx];
    }
    });

    const topMonths = monthCounts
    .map((count, idx) => ({ month: MONTHS[idx], count }))
    .filter((x) => x.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);

    const cycleStarts = yearEntries.map((e) => e.start).sort((a, b) => a - b);
    const cycleDiffs = [];
    for (let i = 1; i < cycleStarts.length; i++) cycleDiffs.push(cycleStarts[i] - cycleStarts[i - 1]);
    const avgCycle = cycleDiffs.length ? (cycleDiffs.reduce((a, b) => a + b, 0) / cycleDiffs.length) : null;
    const minCycle = cycleDiffs.length ? Math.min(...cycleDiffs) : null;
    const maxCycle = cycleDiffs.length ? Math.max(...cycleDiffs) : null;

    const noteEntries = yearEntries.filter((e) => (e.notes || "").trim());
    const noteText = noteEntries.map((e) => e.notes).join(" \n ");
    const rawWords = noteText.toLowerCase().match(/\p{L}[\p{L}\p{N}-]{2,}/gu) || [];
    const words = rawWords.filter((w) => !WRAPPED_STOPWORDS.has(w));
    const wordCounts = new Map();
    for (const w of words) wordCounts.set(w, (wordCounts.get(w) || 0) + 1);
    const topWords = Array.from(wordCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8);
    const topWord = topWords[0] ? `${topWords[0][0]} (${topWords[0][1]}×)` : "—";

    const noteMonthChars = new Map();
    for (const entry of noteEntries) {
    const mapped = fromOrdinal(entry.start);
    const key = mapped.inter ? `Intercalary ${mapped.d}` : MONTHS[mapped.m];
    noteMonthChars.set(key, (noteMonthChars.get(key) || 0) + entry.notes.length);
    }
    let reflectiveMonth = "—";
    let reflectiveChars = 0;
    for (const [month, chars] of noteMonthChars.entries()) {
    if (chars > reflectiveChars) {
        reflectiveChars = chars;
        reflectiveMonth = month;
    }
    }
    const longestNote = noteEntries.reduce((best, entry) => {
    if (!best || entry.notes.length > best.notes.length) return entry;
    return best;
    }, null);

    const latest = getLatestPeriodStart();
    let nextText = "—";
    if (latest) {
    const cycle = Number.isInteger(state.profile?.cycleLength) ? state.profile.cycleLength : 28;
    const base = new Date(latest.year, 0, latest.start);
    const next = new Date(base);
    next.setDate(next.getDate() + cycle);
    nextText = `${monthLabelFromOrdinal(next.getFullYear(), Math.round((Date.UTC(next.getFullYear(), next.getMonth(), next.getDate()) - Date.UTC(next.getFullYear(), 0, 1)) / 86400000) + 1)} · ${formatDateDE(next)}`;
    }

    const renderTpl = (id, fields = {}, setup) => {
        const box = document.createElement("div");
        box.appendChild(document.getElementById(id).content.cloneNode(true));
        for (const [key, val] of Object.entries(fields)) {
        const target = box.querySelector(`[data-w="${key}"]`);
        if (target) target.textContent = val;
        }
        if (setup) setup(box);
        return box.innerHTML;
    };

    return [
        {
        title: `Slide 1 · Your ${year} in numbers`,
        html: renderTpl("tpl-wrapped-1", {
            dayCount,
            streak: `${streak} days`,
            busiestMonth,
            busiestMonthDays: `${busiestMonthDays} logged day(s)`,
            powerWeekday,
            powerWeekdayCount: `${powerWeekdayCount} logged day(s)`
        })
        },
        {
        title: "Slide 2 · Year in Pixels pattern",
        html: renderTpl("tpl-wrapped-2", {
            coverageText: `Coverage: ${coveragePct}% of the homologous year had a logged period day.`,
            powerWeekday
        }, (box) => {
            const container = box.querySelector('[data-w="barsContainer"]');
            if (!topMonths.length) {
            container.innerHTML = `<div class="muted">No period days logged yet.</div>`;
            return;
            }
            topMonths.forEach((m) => {
            const pct = dayCount ? Math.round((m.count / dayCount) * 100) : 0;
            const bar = document.getElementById("tpl-wrapped-bar").content.cloneNode(true);
            bar.querySelector('[data-w="month"]').textContent = m.month;
            bar.querySelector('[data-w="fill"]').style.width = `${pct}%`;
            bar.querySelector('[data-w="label"]').textContent = `${m.count} of ${dayCount} days`;
            container.appendChild(bar);
            });
        })
        },
        {
        title: "Slide 3 · Cycle recap",
        html: renderTpl("tpl-wrapped-3", {
            trackedCycles: yearEntries.length,
            measuredGaps: cycleDiffs.length,
            avgCycle: avgCycle == null ? "—" : `${avgCycle.toFixed(1)} d`,
            minMaxCycle: minCycle == null ? "—" : `${minCycle} d / ${maxCycle} d`
        })
        },
        {
        title: "Slide 4 · Words of your year",
        html: renderTpl("tpl-wrapped-4", {
            topWord,
            reflectiveMonth,
            reflectiveChars: `${reflectiveChars} chars`,
            longestNoteLen: longestNote ? `${longestNote.notes.length} chars` : "—",
            notesLogged: noteEntries.length
        }, (box) => {
            const cloud = box.querySelector('[data-w="wordCloud"]');
            if (!topWords.length) {
            cloud.innerHTML = `<span class="muted">No note words yet.</span>`;
            } else {
            topWords.forEach(([word, count]) => {
                const chip = document.createElement("span");
                chip.className = "wrapped-chip";
                chip.textContent = `${word} · ${count}`;
                cloud.appendChild(chip);
            });
            }
            if (longestNote) {
            const wrap = box.querySelector('[data-w="notePreviewWrap"]');
            wrap.hidden = false;
            const snippet = longestNote.notes.slice(0, 110) + (longestNote.notes.length > 110 ? "…" : "");
            box.querySelector('[data-w="notePreview"]').textContent = `“${snippet}”`;
            }
        })
        },
        {
        title: "Slide 5 · Shareable summary card",
        html: renderTpl("tpl-wrapped-5", {
            summaryTitle: `Homologous Month Series Wrapped ${year}`,
            dayCount,
            streak: `${streak} days`,
            busiestMonth,
            avgCycleText: avgCycle == null ? "—" : `${avgCycle.toFixed(1)} days`,
            nextText
        })
        }
    ];
}

function renderWrappedSlide() {
    if (!wrappedSlides.length) return;
    const slide = wrappedSlides[wrappedIndex];
    el.wrappedTitle.textContent = `Homologous Month Series Wrapped · ${state.year}`;
    el.wrappedBody.innerHTML = `${slide.html}`;
    el.wrappedStep.textContent = `${wrappedIndex + 1} / ${wrappedSlides.length} · ${slide.title}`;
    el.wrappedPrev.disabled = wrappedIndex === 0;
    el.wrappedNext.disabled = wrappedIndex === wrappedSlides.length - 1;
}

function openWrapped() {
    if (!isIntercalaryToday()) {
    alert("Wrapped unlocks on Intercalary Day (or both Intercalary days in leap years).");
    return;
    }
    wrappedSlides = buildWrappedSlides(state.year);
    wrappedIndex = 0;
    renderWrappedSlide();
    el.wrappedModal.hidden = false;
}

function closeWrapped() {
    el.wrappedModal.hidden = true;
}

//   el.prev.onclick = ()=>{ state.monthIndex = (state.monthIndex+13)%14; renderCalendar(); };
//   el.next.onclick = ()=>{ state.monthIndex = (state.monthIndex+1)%14; renderCalendar(); };
el.prev.onclick = () => {
    if (state.monthIndex === 0) {
    applyYearChange(Math.max(1, state.year - 1));
    state.monthIndex = 13;
    renderEntries();
    } else {
    state.monthIndex -= 1;
    }
    renderCalendar();
};

el.next.onclick = () => {
    if (state.monthIndex === 13) {
    applyYearChange(state.year + 1);
    state.monthIndex = 0;
    renderEntries();
    } else {
    state.monthIndex += 1;
    }
    renderCalendar();
};
el.jump.onclick = ()=>{
    const y = Number(el.yearInput.value);
    if(!Number.isInteger(y) || y<1) return;
    applyYearChange(y);
    renderCalendar();
    renderEntries();
};

el.todayBtn.onclick = () => {
    const now = new Date();
    applyYearChange(now.getFullYear());
    const ord = todayOrdinalInYear(state.year);
    if (ord) {
    const info = fromOrdinal(ord);
    state.monthIndex = info.inter ? 13 : info.m;
    }
    renderCalendar();
    renderEntries();
};


el.overviewBtn.onclick = () => {
    el.yearOverview.hidden = !el.yearOverview.hidden;
    if (!el.yearOverview.hidden) {
    renderYearOverview(periodSetForView(), todayOrdinalInYear(state.year));
    }
};
el.wrappedBtn.onclick = openWrapped;
el.wrappedClose.onclick = closeWrapped;
el.wrappedPrev.onclick = () => {
    if (wrappedIndex <= 0) return;
    wrappedIndex -= 1;
    renderWrappedSlide();
};
el.wrappedNext.onclick = () => {
    if (wrappedIndex >= wrappedSlides.length - 1) return;
    wrappedIndex += 1;
    renderWrappedSlide();
};
el.wrappedModal.onclick = (event) => {
    if (event.target === el.wrappedModal) closeWrapped();
};


el.sm.onchange = () => setDayLimit(el.sm, el.sd);
el.em.onchange = () => setDayLimit(el.em, el.ed);
el.bdm.onchange = () => setDayLimit(el.bdm, el.bdd, true);
el.cycleLength.addEventListener("change", async () => {
    const cycle = Math.min(60, Math.max(15, Number(el.cycleLength.value) || 28));
    state.profile.cycleLength = cycle;
    el.cycleLength.value = String(cycle);
    renderNextPeriodEstimate();
    if (accessToken) await persistToDrive();
});
el.yearInput.addEventListener("input", fitYearInputWidth);
el.yearInput.addEventListener("change", fitYearInputWidth);
window.addEventListener("resize", fitMonthLabel);
el.cancelEdit.onclick = () => {
    resetEditState();
    el.notes.value = "";
    resetPeriodFormToToday();
};

el.save.onclick = async () => {
    const m1 = Number(el.sm.value), d1 = Number(el.sd.value), m2 = Number(el.em.value), d2 = Number(el.ed.value);
    const maxD1 = maxDayForMonth(m1, state.year);
    const maxD2 = maxDayForMonth(m2, state.year);
    if (d1 < 1 || d1 > maxD1 || d2 < 1 || d2 > maxD2) {
    return alert(`Day range invalid for selected month (max ${Math.max(maxD1, maxD2)}).`);
    }
    let start = selectionToOrdinal(m1, d1, state.year), end = selectionToOrdinal(m2, d2, state.year);
    if (start > end) [start, end] = [end, start];
    if (end > maxOrdinal(state.year)) return alert("Range exceeds this year's day count.");
    const updated = { year: state.year, start, end, notes: el.notes.value.trim() };
    const wasEditing = Boolean(state.editingEntry);
    if (state.editingEntry) {
    const idx = state.entries.indexOf(state.editingEntry);
    if (idx >= 0) state.entries[idx] = updated;
    else state.entries.push(updated);
    } else {
    state.entries.push(updated);
    }
    resetEditState();
    await persistToDrive(); renderCalendar(); renderEntries(); el.notes.value = "";
    if (wasEditing) resetPeriodFormToToday();
};


el.saveBirthday.onclick = async () => {
    const m = Number(el.bdm.value);
    const d = Number(el.bdd.value);
    const maxD = maxDayForMonth(m, state.year, true);
    if (d < 1 || d > maxD) return alert(`Birthday day must be 1..${maxD}.`);
    state.profile.birthdayOrd = selectionToOrdinal(m, d, state.year);
    await persistToDrive();
    renderCalendar();
};

el.clearBirthday.onclick = async () => {
    state.profile.birthdayOrd = null;
    await persistToDrive();
    syncBirthdayInputsFromState();
    renderCalendar();
};

el.clearYear.onclick = async () => {
    if (!confirm(`Delete all entries for ${state.year}?`)) return;
    state.entries = state.entries.filter(e => e.year !== state.year);
    resetEditState();
    await persistToDrive();
    renderCalendar();
    renderEntries();
};

el.clearAll.onclick = async () => {
    if (!confirm("Delete all entries for all years?")) return;
    state.entries = [];
    resetEditState();
    await persistToDrive(); renderCalendar(); renderEntries();
};

const todayOrd = todayOrdinalInYear(state.year);
if (todayOrd) {
    const todayInfo = fromOrdinal(todayOrd);
    state.monthIndex = todayInfo.inter ? 13 : todayInfo.m;
}

monthOptions();
initCycleLengthOptions();
syncBirthdayInputsFromState();

if (todayOrd) {
    resetPeriodFormToToday();
}

setRememberSignin(wantsRememberSignin());

setYearInput(state.year);
updateWrappedButtonVisibility();
renderCalendar();
renderEntries();

if (wantsRememberSignin()) {
    trySilentRestore();
}

// Keep the "today" marker correct if the page stays open past midnight
let shownDate = new Date();

function refreshIfDayChanged() {
    const now = new Date();
    if (now.toDateString() === shownDate.toDateString()) return;

    // Only follow to the new day if the user was still looking at the old "today"
    const oldYear = shownDate.getFullYear();
    let wasViewingToday = false;
    if (state.year === oldYear) {
        const oldOrd = Math.round((Date.UTC(oldYear, shownDate.getMonth(), shownDate.getDate()) - Date.UTC(oldYear, 0, 1)) / 86400000) + 1;
        const info = fromOrdinal(oldOrd);
        wasViewingToday = state.monthIndex === (info.inter ? 13 : info.m);
    }
    shownDate = now;

    if (wasViewingToday) {
        if (now.getFullYear() !== state.year) applyYearChange(now.getFullYear());
        const info = fromOrdinal(todayOrdinalInYear(state.year));
        state.monthIndex = info.inter ? 13 : info.m;
    }

    updateWrappedButtonVisibility();
    renderCalendar();
    renderEntries();
}

setInterval(refreshIfDayChanged, 15 * 1000);
document.addEventListener("visibilitychange", () => {
    if (!document.hidden) refreshIfDayChanged();
});
window.addEventListener("focus", refreshIfDayChanged);
window.addEventListener("pageshow", refreshIfDayChanged);

// Ausreißer (sehr weit nördlich, südlich oder am Äquator)
const SPECIAL_LAT = {
  "Atlantic/Reykjavik": 64.15,
  "Europe/Oslo": 59.91,
  "Europe/Stockholm": 59.33,
  "Europe/Helsinki": 60.17,
  "Europe/Tallinn": 59.44,
  "Europe/Riga": 56.95,
  "Europe/Vilnius": 54.69,
  "Europe/Moscow": 55.76,
  "Europe/Madrid": 40.42,
  "Europe/Lisbon": 38.72,
  "Europe/Rome": 41.90,
  "Europe/Athens": 37.98,
  "America/Anchorage": 61.22,
  "America/Vancouver": 49.28,
  "America/Toronto": 43.65,
  "America/Mexico_City": 19.43,
  "America/Bogota": 4.71,
  "America/Lima": -12.05,
  "America/Sao_Paulo": -23.55,
  "America/Santiago": -33.45,
  "America/Argentina/Buenos_Aires": -34.60,
  "Asia/Singapore": 1.35,
  "Asia/Jakarta": -6.21,
  "Asia/Bangkok": 13.76,
  "Asia/Manila": 14.60,
  "Asia/Hong_Kong": 22.32,
  "Asia/Taipei": 25.03,
  "Asia/Dubai": 25.20,
  "Asia/Kolkata": 22.57,
  "Africa/Cairo": 30.04,
  "Africa/Johannesburg": -26.20,
  "Pacific/Auckland": -36.85,
  "Pacific/Honolulu": 21.31
};

function getCoordsFromTimezone(date) {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
  const lon = (-date.getTimezoneOffset() / 60) * 15;

  if (SPECIAL_LAT[tz] !== undefined) {
    return [SPECIAL_LAT[tz], lon];
  }

  const region = tz.split("/")[0];
  const regionLat = {
    Europe: 50.5,
    America: 39.0,
    Asia: 35.0,
    Australia: -33.0,
    Pacific: -18.0,
    Africa: 6.0,
    Indian: -20.0,
    Antarctica: -75.0
  };

  return [regionLat[region] ?? 45.0, lon];
}

function getSunTimes(date, lat, lon) {
  const rad = Math.PI / 180;
  const start = new Date(date.getFullYear(), 0, 0);
  const dayOfYear = Math.floor((date - start) / 86400000);
  const gamma = (2 * Math.PI / 365) * (dayOfYear - 1 + (date.getHours() - 12) / 24);

  const eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(gamma) - 0.032077 * Math.sin(gamma)
    - 0.014615 * Math.cos(2 * gamma) - 0.040849 * Math.sin(2 * gamma));
  const decl = 0.006918 - 0.399912 * Math.cos(gamma) + 0.070257 * Math.sin(gamma)
    - 0.006758 * Math.cos(2 * gamma) + 0.000907 * Math.sin(2 * gamma)
    - 0.002697 * Math.cos(3 * gamma) + 0.00148 * Math.sin(3 * gamma);

  const cosHa = Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(decl)) - Math.tan(lat * rad) * Math.tan(decl);
  if (cosHa > 1) return { sunrise: 12, sunset: 12 };
  if (cosHa < -1) return { sunrise: 0, sunset: 24 };

  const haDeg = Math.acos(cosHa) / rad;
  const tzOffset = -date.getTimezoneOffset() / 60;
  const solarNoon = (720 - 4 * lon - eqTime + tzOffset * 60) / 60;

  return {
    sunrise: solarNoon - haDeg / 15,
    sunset: solarNoon + haDeg / 15
  };
}

// Current month: today. Any other month: its middle (day 14), with the current clock time
function skyDate() {
  const now = new Date();
  const todayOrd = todayOrdinalInYear(state.year);
  if (todayOrd) {
    const info = fromOrdinal(todayOrd);
    if (state.monthIndex === (info.inter ? 13 : info.m)) return now;
  }
  const ord = state.monthIndex === 13 ? 365 : state.monthIndex * 28 + 14;
  return new Date(state.year, 0, ord, now.getHours(), now.getMinutes());
}

// Same rule as for the stars, also used by the music (works in zen mode too)
window.isNight = () => {
  const d = skyDate();
  const hour = d.getHours() + d.getMinutes() / 60;
  const { sunrise, sunset } = getSunTimes(d, ...getCoordsFromTimezone(d));
  return hour >= sunset + 0.75 || hour < sunrise - 0.75;
};

function updateSkyByTimeOfDay() {
  if (document.body.classList.contains("zen-sky")) return;

  const now = skyDate();
  const nowHour = now.getHours() + now.getMinutes() / 60;
  const [lat, lon] = getCoordsFromTimezone(now);
  const { sunrise, sunset } = getSunTimes(now, lat, lon);
  const root = document.documentElement.style;

  // Sterne & Triforce erscheinen ca. 45 Min. nach Sonnenuntergang bis 45 Min. vor Sonnenaufgang
  const showStars = window.isNight();
  root.setProperty("--stars-opacity", showStars ? "0.9" : "0");

  // Jahreszeit berechnen (0 = tiefster Winter, 1 = Hochsommer; Südhalbkugel umgekehrt)
  const startOfYear = new Date(now.getFullYear(), 0, 0);
  const dayOfYear = Math.floor((now - startOfYear) / 86400000);
  const hemiSign = lat >= 0 ? 1 : -1;
  const summerFactor = 0.5 + 0.5 * hemiSign * Math.cos(((dayOfYear - 172) / 365) * 2 * Math.PI);

  const isDaytime = nowHour >= sunrise + 1.25 && nowHour < sunset - 0.5;
  // Zwischen 00:00 und 05:00 Uhr: Wolken faden innerhalb von 60s auf einen hauchzarten Schleier weg
  const isClearMidnight = nowHour >= 0 && nowHour < 5;

  // Wolken-Deckkraft: Nur tagsüber im Sommer lichter; nachts & im Winter exakt wie bisher
  let backClouds = "1";
  let frontClouds = "0.72";
  if (isClearMidnight) {
    backClouds = "0.05";
    frontClouds = "0.2";
  } else if (isDaytime) {
    backClouds = (1 - 0.62 * summerFactor).toFixed(2);
    frontClouds = (0.72 - 0.34 * summerFactor).toFixed(2);
  }
  root.setProperty("--clouds-back-opacity", backClouds);
  root.setProperty("--clouds-front-opacity", frontClouds);

  if (nowHour >= sunrise - 0.75 && nowHour < sunrise + 1.25) {
    // Morgenrot rund um Sonnenaufgang
    root.setProperty("--sky-bg", summerFactor > 0.5 ? "#4668a8" : "#363c54");
    root.setProperty("--sky-tint-top", "rgba(74, 86, 134, 0.18)");
    root.setProperty("--sky-tint-bottom", "rgba(116, 84, 118, 0.28)");
    root.setProperty("--sky-filter", "brightness(1.16) saturate(1.12)");
  } else if (isDaytime) {
    // Tag: Im Sommer klares, leuchtendes N64-Himmelblau; im Winter sanfter Dunst
    root.setProperty("--sky-bg", summerFactor > 0.5 ? "#3b78d8" : "#363c54");
    root.setProperty("--sky-tint-top", summerFactor > 0.5 ? "rgba(56, 132, 232, 0.22)" : "rgba(76, 114, 178, 0.14)");
    root.setProperty("--sky-tint-bottom", summerFactor > 0.5 ? "rgba(110, 178, 248, 0.28)" : "rgba(56, 84, 138, 0.22)");
    root.setProperty("--sky-filter", summerFactor > 0.5 ? "brightness(1.34) saturate(1.18)" : "brightness(1.26) saturate(1.08)");
  } else if (nowHour >= sunset - 0.5 && nowHour < sunset + 0.75) {
    // Abenddämmerung ab kurz vor Sonnenuntergang
    root.setProperty("--sky-bg", "#363c54");
    root.setProperty("--sky-tint-top", "rgba(42, 48, 72, 0.32)");
    root.setProperty("--sky-tint-bottom", "rgba(28, 33, 54, 0.52)");
    root.setProperty("--sky-filter", "brightness(1) saturate(1)");
  } else {
    // Tiefe Nacht
    root.setProperty("--sky-bg", "#363c54");
    root.setProperty("--sky-tint-top", "rgba(14, 19, 38, 0.58)");
    root.setProperty("--sky-tint-bottom", "rgba(8, 12, 26, 0.75)");
    root.setProperty("--sky-filter", "brightness(0.68) saturate(0.9)");
  }
}

updateSkyByTimeOfDay();
setInterval(updateSkyByTimeOfDay, 15 * 1000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) updateSkyByTimeOfDay();
});
window.addEventListener("focus", updateSkyByTimeOfDay);

function randomizeTriforcePath() {
  const root = document.documentElement.style;
  const rand = (min, max) => (min + Math.random() * (max - min)).toFixed(1);

  root.setProperty("--tf-start-x", `${rand(86, 96)}vw`);
  root.setProperty("--tf-start-y", `${rand(52, 76)}vh`);
  root.setProperty("--tf-peak-x",  `${rand(40, 56)}vw`);
  root.setProperty("--tf-peak-y",  `${rand(5, 22)}vh`);
  root.setProperty("--tf-end-x",   `${rand(1, 8)}vw`);
  root.setProperty("--tf-end-y",   `${rand(50, 74)}vh`);
}

randomizeTriforcePath();
// Genau nach jeder 30-Minuten-Runde (wenn es links unsichtbar ist) neue Bahn würfeln
setInterval(randomizeTriforcePath, 1800 * 1000);

let zenInterval = null;

function toggleZenSky() {
  const active = document.body.classList.toggle("zen-sky");
  const root = document.documentElement.style;

  if (active) {
    // Startet immer entgegengesetzt zum aktuellen Zustand -> kein Sprung!
    const currentBack = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--clouds-back-opacity")) || 0;
    const startCloudy = currentBack <= 0.5;
    const zenStart = Date.now();

    // With music: clouds gather in the first half of the loop and clear in the second
    const breathe = () => {
      const m = window.bgmLoop?.();
      const half = m ? m.length / 2 : 75;
      const n = Math.floor((m ? m.elapsed : (Date.now() - zenStart) / 1000) / half);
      const cloudy = m ? n % 2 === 0 : (n % 2 === 0) === startCloudy;

      root.setProperty("--cloud-fade", (m ? half : 60) + "s");
      root.setProperty("--clouds-back-opacity", cloudy ? "1" : "0.05");
      root.setProperty("--clouds-front-opacity", cloudy ? "0.72" : "0.2");
    };
    breathe();
    zenInterval = setInterval(breathe, 1000);
  } else {
    clearInterval(zenInterval);
    zenInterval = null;
    root.removeProperty("--cloud-fade");
    updateSkyByTimeOfDay();
  }
}

// Aktivieren/Beenden per Taste "Z" (außer man tippt gerade in ein Eingabefeld)
document.addEventListener("keydown", (e) => {
  if (e.key.toLowerCase() === "z" && !["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) {
    toggleZenSky();
  }
});

// Auf dem Handy: Doppeltipp irgendwo auf den freien Himmel startet/beendet Zen-Modus
document.addEventListener("dblclick", (e) => {
  if (!e.target.closest(".card, button, input, select, textarea, .wrapped-dialog")) {
    toggleZenSky();
  }
});

if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js");
}

// Keep the screen on only while music plays: all day, and at night for 15 minutes after the last touch
// Bedtime settings, shared with the sleep fade in bgm.js
window.SLEEP = {
  ms: 15 * 60 * 1000,
  isBedtime: () => { const h = new Date().getHours(); return h >= 22 || h < 6; },
};
let wakeLock = null, wakePending = false, lastWakeTouch = Date.now();

async function updateWakeLock() {
  if (!("wakeLock" in navigator) || wakePending) return;
  const isDay = !window.SLEEP.isBedtime();
  const want = !document.hidden && !!window.bgmLoop?.() && (isDay || Date.now() - lastWakeTouch < window.SLEEP.ms);
  wakePending = true;
  try {
    if (want && (!wakeLock || wakeLock.released)) {
      wakeLock = await navigator.wakeLock.request("screen");
    } else if (!want && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch (err) {
    console.warn("Wake Lock:", err);
  }
  wakePending = false;
}

function wakeTouched() {
  lastWakeTouch = Date.now();
  updateWakeLock();
}

document.addEventListener("pointerdown", wakeTouched);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) wakeTouched();
});
setInterval(updateWakeLock, 2 * 1000); // picks up music on/off quickly
updateWakeLock();

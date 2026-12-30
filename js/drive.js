// Google sign-in, Drive storage and Calendar sync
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
    alert(t("Please sign in with Google first to save entries."));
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

// Wartehinweis hinter dem Google-Fenster und während die Daten laden
let loginWaitTimer = null;

function showLoginWait() {
    let box = q("loginWait");
    if (!box) {
    box = document.createElement("div");
    box.id = "loginWait";
    box.setAttribute("role", "status");
    box.onclick = hideLoginWait; // Antippen schließt, falls etwas hängt
    box.appendChild(document.createElement("p"));
    // Navi fliegt ihre 8 rechts neben dem Text (CSS: .login-fairy)
    box.insertAdjacentHTML("beforeend", `
        <svg class="login-fairy" viewBox="0 0 26 26" width="44" height="44" aria-hidden="true">
        <ellipse class="navi-wing-l" cx="7" cy="10" rx="5.5" ry="3" fill="rgba(220,248,255,0.85)" />
        <ellipse class="navi-wing-r" cx="19" cy="10" rx="5.5" ry="3" fill="rgba(220,248,255,0.85)" />
        <ellipse cx="8" cy="16" rx="4" ry="2.2" fill="rgba(200,240,255,0.75)" />
        <ellipse cx="18" cy="16" rx="4" ry="2.2" fill="rgba(200,240,255,0.75)" />
        <circle cx="13" cy="13" r="5" fill="#7ce8ff" />
        <circle cx="13" cy="13" r="3" fill="#ffffff" />
        </svg>`);
    document.body.appendChild(box);
    }
    box.firstChild.textContent = t("Hang on a sec, gurlie...");
    box.hidden = false;
    clearTimeout(loginWaitTimer);
    loginWaitTimer = setTimeout(hideLoginWait, 20000);
}

function hideLoginWait() {
    clearTimeout(loginWaitTimer);
    const box = q("loginWait");
    if (!box || box.hidden) return;
    // Position merken, damit navi.js die Fee von hier weiterfliegen lassen kann
    const fairy = box.querySelector(".login-fairy").getBoundingClientRect();
    box.hidden = true;
    document.dispatchEvent(new CustomEvent("loginwaitend", { detail: fairy }));
}

function initGoogleAuth() {
    if (!window.google || !google.accounts) return;
    tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: CLIENT_ID,
    scope: DRIVE_SCOPE,
    error_callback: hideLoginWait, // Fenster geschlossen oder blockiert
    callback: async (resp) => {
        if (resp.error) {
        hideLoginWait();
        if (authPromptMode === "") {
            setStatus("Not signed in");
            return;
        }
        setStatus("Sign-in failed: {error}", { error: resp.error });
        return;
        }
        accessToken = resp.access_token;
        grantedScopes = new Set(String(resp.scope || "").split(/\s+/).filter(Boolean));
        loginBtn.style.display = "none";
        logoutBtn.style.display = "inline-block";
        try {
        // parallel, damit die Daten nicht auf die E-Mail-Abfrage warten
        await Promise.all([persistLoginHintFromGoogle(), loadFromDrive()]);
        } catch (err) {
        console.error("Drive sync failed:", err);
        setStatus("Sync error: {error}", { error: err.message || err });
        syncBirthdayInputsFromState();
        renderCalendar();
        renderEntries();
        } finally {
        hideLoginWait();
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
    showLoginWait();
    tokenClient.requestAccessToken(request);
}

function hasCalendarScope() {
    if (!grantedScopes.size) return false;
    return grantedScopes.has(CALENDAR_SCOPE) || grantedScopes.has(FALLBACK_CALENDAR_SCOPE);
}

function trySilentRestore(attempt = 0) {
    if (attempt === 0) showLoginWait();
    if (window.google && google.accounts && google.accounts.oauth2) {
    requestGoogleToken("");
    return;
    }
    if (attempt < 20) {
    setTimeout(() => trySilentRestore(attempt + 1), 150);
    } else {
    hideLoginWait();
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
    summary: t("🩸 Next period (est. — {date})", { date: hmsLabel }),
    description: t("Heads up, cutie! Your next period is estimated to start around {date}. Time to stock up on cozy snacks, hot tea & extra self-care — you got this! UwU 💖✨", { date: nextDateDE }),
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

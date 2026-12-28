// Event handlers and startup (load after the files above)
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
    return alert(t("Day range invalid for selected month (max {n}).", { n: Math.max(maxD1, maxD2) }));
    }
    let start = selectionToOrdinal(m1, d1, state.year), end = selectionToOrdinal(m2, d2, state.year);
    if (start > end) [start, end] = [end, start];
    if (end > maxOrdinal(state.year)) return alert(t("Range exceeds this year's day count."));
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
    if (d < 1 || d > maxD) return alert(t("Birthday day must be 1..{n}.", { n: maxD }));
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
    if (!confirm(t("Delete all entries for {year}?", { year: state.year }))) return;
    state.entries = state.entries.filter(e => e.year !== state.year);
    resetEditState();
    await persistToDrive();
    renderCalendar();
    renderEntries();
};

el.clearAll.onclick = async () => {
    if (!confirm(t("Delete all entries for all years?"))) return;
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

if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js");
}

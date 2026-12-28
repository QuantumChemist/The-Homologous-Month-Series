// Rendering: calendar, entries, year overview and Wrapped
function monthOptions(){
    const monthOpts = MONTHS.map((m,i)=>`<option value="${i}">${m}</option>`).join("");
    const intercalaryOpt = `<option value="13">${t("Intercalary day")}</option>`;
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

// beim Sprachwechsel nur die Beschriftung tauschen, die Auswahl bleibt
function monthOptionLabels() {
    for (const select of [el.sm, el.em, el.bdm]) {
        const option = select.querySelector('option[value="13"]');
        if (option) option.textContent = t("Intercalary day");
    }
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

function renderNextPeriodEstimate() {
    const latest = getLatestPeriodStart();
    if (!latest) {
    el.nextPeriodText.textContent = t("Next period (est.): {date}", { date: "—" });
    return;
    }

    const cycle = Number.isInteger(state.profile?.cycleLength) ? state.profile.cycleLength : 28;
    const base = new Date(latest.year, 0, latest.start);
    const next = new Date(base);
    next.setDate(next.getDate() + cycle);
    el.nextPeriodText.textContent = t("Next period (est.): {date}", { date: formatDateDE(next) });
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
        cells.push(`<div class="${cls.join(" ")}" title="${MONTHS[m]} ${d} (${t("Day")} ${ord})"></div>`);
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
    interCells.push(`<div class="${cls.join(" ")}" title="${t("Intercalary")} ${i} (${t("Day")} ${ord})"></div>`);
    }
    rows.push(`<div class="yo-row"><div class="yo-label">${t("Intercalary")}</div><div class="yo-days intercalary">${interCells.join("")}</div></div>`);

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

    el.monthLabel.textContent = isIntercalary ? t("Intercalary Days") : MONTHS[state.monthIndex];
    fitMonthLabel();

    const legendEntries = [];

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
            if (astro) {
                astro.items.forEach(item => legendEntries.push({ icon: item.icon, label: t(item.label), dayLabel: `${t("Day")} ${ord}` }));
            }
            html += `<div class="${cls.join(" ")}" style="width:140px"><div>${t("Intercalary")} ${i} (${weekday})</div><small>${t("Day")} ${ord}</small>${astro ? `<span class="day-astro-badge" title="${astro.items.map(x => t(x.label)).join(", ")}">${astro.icons}</span>` : ""}</div>`;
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
        renderCalendarLegend(legendEntries);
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
        if (astro) {
            astro.items.forEach(item => legendEntries.push({ icon: item.icon, label: t(item.label), dayLabel: `${d} (${t("Day")} ${ord})` }));
        }
        html += `<div class="${cls.join(" ")}"><div>${d}</div><small>${t("Day")} ${ord}</small>${astro ? `<span class="day-astro-badge" title="${astro.items.map(x => t(x.label)).join(", ")}">${astro.icons}</span>` : ""}</div>`;
    }
    html += `</div>`;
    el.cal.innerHTML = html;
    renderCalendarLegend(legendEntries);
}

function renderCalendarLegend(entries) {
    if (!el.calLegend) return;
    if (!entries.length) {
        el.calLegend.hidden = true;
        el.calLegend.innerHTML = "";
        return;
    }
    el.calLegend.hidden = false;
    el.calLegend.innerHTML = entries
        .map(ev => `<span class="cal-legend-item"><span>${ev.icon}</span><span>${ev.label} (${ev.dayLabel})</span></span>`)
        .join("");
}

function renderEntries(){
    const yearEntries = getEntriesForYear();
    if(!yearEntries.length){ el.entries.innerHTML = `<div class="muted">${t("No entries yet.")}</div>`; renderNextPeriodEstimate(); return; }
    el.entries.innerHTML = yearEntries.map((e,idx)=>{
    const s = fromOrdinal(e.start), last = fromOrdinal(e.end);
    const a = s.inter ? `${t("Intercalary")} ${s.d}` : `${MONTHS[s.m]} ${s.d}`;
    const b = last.inter ? `${t("Intercalary")} ${last.d}` : `${MONTHS[last.m]} ${last.d}`;
    return `<div class="entry"><strong>${a} → ${b}</strong><div class="muted">${t("Day")} ${e.start}–${e.end}</div>${e.notes?`<div>${escapeHtml(e.notes)}</div>`:""}<div style="margin-top:6px"><button data-edit="${idx}">${t("Edit")}</button> <button data-del="${idx}">${t("Delete")}</button></div></div>`;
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
    el.save.dataset.key = "Update";
    el.save.textContent = t("Update");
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
    return mapped.inter ? `${t("Intercalary")} ${mapped.d}` : `${MONTHS[mapped.m]} ${mapped.d}`;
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
    const key = mapped.inter ? `${t("Intercalary")} ${mapped.d}` : MONTHS[mapped.m];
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
        title: t("Slide 1 · Your {year} in numbers", { year }),
        html: renderTpl("tpl-wrapped-1", {
            dayCount,
            streak: t("{n} days", { n: streak }),
            busiestMonth,
            busiestMonthDays: t("{n} logged day(s)", { n: busiestMonthDays }),
            powerWeekday,
            powerWeekdayCount: t("{n} logged day(s)", { n: powerWeekdayCount })
        })
        },
        {
        title: t("Slide 2 · Year in Pixels pattern"),
        html: renderTpl("tpl-wrapped-2", {
            coverageText: t("Coverage: {n}% of the homologous year had a logged period day.", { n: coveragePct }),
            powerWeekday
        }, (box) => {
            const container = box.querySelector('[data-w="barsContainer"]');
            if (!topMonths.length) {
            container.innerHTML = `<div class="muted">${t("No period days logged yet.")}</div>`;
            return;
            }
            topMonths.forEach((m) => {
            const pct = dayCount ? Math.round((m.count / dayCount) * 100) : 0;
            const bar = document.getElementById("tpl-wrapped-bar").content.cloneNode(true);
            bar.querySelector('[data-w="month"]').textContent = m.month;
            bar.querySelector('[data-w="fill"]').style.width = `${pct}%`;
            bar.querySelector('[data-w="label"]').textContent = t("{a} of {b} days", { a: m.count, b: dayCount });
            container.appendChild(bar);
            });
        })
        },
        {
        title: t("Slide 3 · Cycle recap"),
        html: renderTpl("tpl-wrapped-3", {
            trackedCycles: yearEntries.length,
            measuredGaps: cycleDiffs.length,
            avgCycle: avgCycle == null ? "—" : t("{n} d", { n: avgCycle.toFixed(1) }),
            minMaxCycle: minCycle == null ? "—" : t("{a} d / {b} d", { a: minCycle, b: maxCycle })
        })
        },
        {
        title: t("Slide 4 · Words of your year"),
        html: renderTpl("tpl-wrapped-4", {
            topWord,
            reflectiveMonth,
            reflectiveChars: t("{n} chars", { n: reflectiveChars }),
            longestNoteLen: longestNote ? t("{n} chars", { n: longestNote.notes.length }) : "—",
            notesLogged: noteEntries.length
        }, (box) => {
            const cloud = box.querySelector('[data-w="wordCloud"]');
            if (!topWords.length) {
            cloud.innerHTML = `<span class="muted">${t("No note words yet.")}</span>`;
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
        title: t("Slide 5 · Shareable summary card"),
        html: renderTpl("tpl-wrapped-5", {
            summaryTitle: `${t("Homologous Month Series Wrapped")} ${year}`,
            dayCount,
            streak: t("{n} days", { n: streak }),
            busiestMonth,
            avgCycleText: avgCycle == null ? "—" : t("{n} days", { n: avgCycle.toFixed(1) }),
            nextText
        })
        }
    ];
}

function renderWrappedSlide() {
    if (!wrappedSlides.length) return;
    const slide = wrappedSlides[wrappedIndex];
    el.wrappedTitle.textContent = `${t("Homologous Month Series Wrapped")} · ${state.year}`;
    el.wrappedBody.innerHTML = `${slide.html}`;
    el.wrappedStep.textContent = `${wrappedIndex + 1} / ${wrappedSlides.length} · ${slide.title}`;
    el.wrappedPrev.disabled = wrappedIndex === 0;
    el.wrappedNext.disabled = wrappedIndex === wrappedSlides.length - 1;
}

function openWrapped() {
    if (!isIntercalaryToday()) {
    alert(t("Wrapped unlocks on Intercalary Day (or both Intercalary days in leap years)."));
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

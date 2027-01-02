// Demo of all features with random sample data. Drive and Calendar are not touched.
function demo() {

  const panel = document.createElement("div");
  panel.id = "demoPanel";
  panel.style.cssText = "position:fixed;left:12px;bottom:12px;z-index:990;max-width:340px;padding:12px;" +
    "background:#0b1020ee;color:#fff;border:2px solid #f8b818;border-radius:8px;font:14px sans-serif";
  const text = document.createElement("div");
  text.textContent = "Demo ready. About 4 minutes, sound on.";
  const startBtn = document.createElement("button");
  startBtn.textContent = "▶ Start demo";
  const stopBtn = document.createElement("button");
  stopBtn.textContent = "↻ Reload";
  panel.append(text, startBtn, stopBtn);
  document.body.appendChild(panel);

  let stopped = false, running = false;
  stopBtn.onclick = () => { if (running) stopped = true; else window.parent.location.reload(); };

  const wait = async (ms) => {
    for (let t = 0; t < ms; t += 100) {
      if (stopped) throw new Error("stop");
      await new Promise((r) => setTimeout(r, 100));
    }
  };
  const say = async (msg, ms = 2500) => { text.textContent = msg; console.log("Demo:", msg); await wait(ms); };
  const top = () => window.scrollTo({ top: 0, behavior: "smooth" });

  // Navi flies to the element
  async function point(node) {
    node.scrollIntoView({ block: "center", behavior: "smooth" });
    await wait(500);
    const r = node.getBoundingClientRect();
    node.dispatchEvent(new PointerEvent("pointermove", {
      bubbles: true, pointerType: "mouse", clientX: r.left + r.width / 2, clientY: r.top + r.height / 2,
    }));
    await wait(450);
  }
  async function press(id, ms = 900) {
    const node = document.getElementById(id);
    await point(node);
    node.click();
    await wait(ms);
  }
  const choose = (id, value) => {
    const node = document.getElementById(id);
    node.value = value;
    node.onchange?.();
  };
  const goMonth = (index) => { state.monthIndex = index; renderCalendar(); };

  startBtn.onclick = async () => {
    const wait1 = document.getElementById("loginWait");
    if (wait1 && !wait1.hidden) { text.textContent = "Let the sign-in finish first, then click again."; return; }

    // Remember everything the demo changes
    const saved = {
      entries: state.entries, profile: state.profile, year: state.year, month: state.monthIndex,
      token: accessToken, lang, cycle: el.cycleLength.value, music: !!window.bgmLoop?.(),
      musicCfg: localStorage.getItem("hms-music"),
      mode: document.getElementById("mixMode").value,
      skyDate: window.skyDate, isInter: window.isIntercalaryToday, volume: window.SLEEP.volume,
    };
    running = true; stopped = false; startBtn.hidden = true; stopBtn.textContent = "■ Stop";

    // Music has to start inside the click (autoplay blocking)
    let hour = 12;
    window.skyDate = () => {
      const ord = state.monthIndex === 13 ? 365 : state.monthIndex * 28 + 14;
      return new Date(state.year, 0, ord, Math.floor(hour), Math.round((hour % 1) * 60));
    };
    const bgm = document.getElementById("bgmBtn");
    if (!saved.music) bgm.click();

    const sky = (h) => { hour = h; updateSkyByTimeOfDay(); };
    const anim = (name) => document.getAnimations().filter((a) => a.animationName === name);

    try {
      // Without a token nothing can be saved
      accessToken = null;
      if (lang !== "en") document.getElementById("langBtn").click();
      const y = new Date().getFullYear();
      const rnd = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));
      const notes = ["hot water bottle and tea", "cramps, lots of tea", "all relaxed", "very tired, early to bed",
        "headache, water and rest", "chocolate was needed", "cozy blanket day", "short walk helped", "moody but fine",
        "warm shower did wonders", "slept in, no regrets", "ginger tea to the rescue", "quiet evening with a book"];
      const count = rnd(3, 11), length = rnd(2, 8);
      // With many entries the cycle has to be shorter so that all of them fit into the year
      const cycle = rnd(24, Math.min(34, Math.floor(340 / (count - 1)) - 3));
      state.entries = [];
      for (let i = 0, start = rnd(1, 14); i < count; i++, start += cycle + rnd(-3, 3)) {
        const days = Math.max(2, length + rnd(-1, 1));
        state.entries.push({ year: y, start, end: start + days - 1, notes: "Demo: " + notes[rnd(0, notes.length - 1)] });
      }
      state.profile = { birthdayOrd: rnd(1, 364), cycleLength: cycle, calendarId: null, nextPeriodEventId: null };
      el.cycleLength.value = String(cycle);
      applyYearChange(y);
      goMonth(0);
      renderEntries();
      top();

      await say(`This run: periods of about ${length} days, cycle of ${cycle} days`, 3500);

      await say("🎵 N64 music, synthesized live in the browser", 6000);

      await say("13 months of 28 days each: back and forth", 1200);
      for (let i = 0; i < 3; i++) await press("next");
      for (let i = 0; i < 2; i++) await press("prev");

      await say("Period days, birthday 🎂 and next period (sample data)", 800);
      goMonth(fromOrdinal(state.entries[1].start).m); await wait(2500);
      await point(document.getElementById("nextPeriodText")); await wait(2500);
      const tip = document.querySelector(".info-tip");
      await point(tip); tip.focus(); await wait(3500); tip.blur();

      await say("Edit an entry and cancel", 800);
      const edit = document.querySelector("#entries [data-edit]");
      await point(edit); edit.click(); await wait(2000);
      await press("cancelEdit");

      await say("Languages: German and English", 800);
      await press("langBtn", 2500); await press("langBtn", 1500);

      await say("Year in Pixels", 500);
      await press("overviewBtn", 4000); await press("overviewBtn");

      await say("Jump to a year: leap year 2028 with two intercalary days", 500);
      const yearInput = document.getElementById("yearInput");
      await point(yearInput); setYearInput(2028);
      await press("jump"); goMonth(13); top(); await wait(3000);
      await press("todayBtn"); goMonth(5);

      await say("Wrapped (normally only on intercalary days)", 500);
      window.isIntercalaryToday = () => true;
      updateWrappedButtonVisibility(); goMonth(13);
      await press("wrappedBtn", 2500);
      for (let i = 0; i < 4; i++) await press("wrappedNext", 2500);
      await press("wrappedClose");
      window.isIntercalaryToday = saved.isInter;
      updateWrappedButtonVisibility();

      await say("Sky and music change with the month, clock fixed at 17:30", 500);
      top(); goMonth(6); sky(17.5); await wait(4000);
      for (let i = 7; i <= 13; i++) {
        await press("next", 100); top();
        await say(`${document.getElementById("monthLabel").textContent} · 17:30`, 4000);
      }
      await press("next", 100); top();
      await say("Monober: winter night, stars and night version with flute", 7000);
      applyYearChange(y); renderEntries();
      goMonth(5); await say("Back to summer: bright sky, day version", 7000);

      await say("A day in fast forward", 500);
      for (const [h, label] of [[5, "Dawn"], [12, "Day"], [20.5, "Dusk"], [23, "Night"], [2, "After midnight: clear sky"]]) {
        sky(h);
        await say(`${label} (${String(Math.floor(h)).padStart(2, "0")}:${h % 1 ? "30" : "00"})`, 4000);
      }

      await say("Starry sky with Orion and Triforce (sped up)", 300);
      goMonth(0); sky(23); top();
      // Nearly hide the cards for a moment so the sky is visible
      const cards = document.querySelector(".wrap");
      cards.style.transition = "opacity 1.5s";
      cards.style.opacity = "0.08";
      anim("n64-stars-loop").forEach((a) => { a.currentTime = 0; a.playbackRate = 8; });
      anim("n64-triforce-moonpath").forEach((a) => { a.currentTime = 450000; a.playbackRate = 40; });
      await wait(15000);
      cards.style.opacity = "";
      anim("n64-stars-loop").concat(anim("n64-triforce-moonpath")).forEach((a) => { a.playbackRate = 1; });

      await say("Music settings: flute during the day too", 500);
      goMonth(5); sky(12);
      await press("mixBtn", 1500);
      choose("mixMode", "always"); await wait(9000);
      choose("mixMode", saved.mode);
      await press("mixBtn");

      // A month change makes the music switch between day and night right away
      const sei = () => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "z", bubbles: true }));
      for (const [month, h, label] of [[5, 12, "day"], [0, 23, "night"]]) {
        sky(h); goMonth(month); top();
        await say(`Sei mode (key Z) by ${label}: clouds breathe with the music`, 3000);
        sei();
        await wait(15000);
        sei();
      }

      await say("Sign-in waiting screen (without a real sign-in)", 300);
      showLoginWait(); await wait(3500); hideLoginWait();

      await say("Sleep timer at night in fast forward: fading out, then off", 500);
      const from = Date.now();
      window.SLEEP.volume = () => Math.max(0, 1 - (Date.now() - from) / 12000);
      await wait(15000);

      await say("Also: Google sync, calendar reminder, headphone button, screen stays on. Done ✨", 6000);
    } catch (err) {
      if (err.message !== "stop") console.error(err);
    } finally {
      if (document.body.classList.contains("sei-sky")) toggleSeiSky();
      document.querySelector(".wrap").style.opacity = "";
      hideLoginWait();
      closeWrapped();
      document.getElementById("mixer").hidden = true;
      if (!el.yearOverview.hidden) el.yearOverview.hidden = true;
      window.skyDate = saved.skyDate;
      window.isIntercalaryToday = saved.isInter;
      window.SLEEP.volume = saved.volume;
      ["n64-stars-loop", "n64-triforce-moonpath"].forEach((n) => anim(n).forEach((a) => { a.playbackRate = 1; }));
      if (lang !== saved.lang) document.getElementById("langBtn").click();
      choose("mixMode", saved.mode);
      if (saved.musicCfg === null) localStorage.removeItem("hms-music");
      else localStorage.setItem("hms-music", saved.musicCfg);
      if (!!window.bgmLoop?.() !== saved.music) bgm.click();
      accessToken = saved.token;
      state.entries = saved.entries;
      state.profile = saved.profile;
      applyYearChange(saved.year);
      state.monthIndex = saved.month;
      resetEditState();
      el.notes.value = "";
      el.cycleLength.value = saved.cycle;
      updateWrappedButtonVisibility();
      renderCalendar();
      renderEntries();
      running = false; startBtn.hidden = false; startBtn.textContent = "▶ Play again"; stopBtn.textContent = "↻ Reload";
      text.textContent = "Demo finished. Every run uses new random entries.";
    }
  };
}

const frame = document.getElementById("app");
frame.onload = () => {
  const script = frame.contentDocument.createElement("script");
  script.textContent = `(${demo})()`;
  frame.contentDocument.body.appendChild(script);
};
frame.src = "../index.html";

// Keep the greeting "Hang on a sec, gurlie..." but only for 5 seconds (the app waits up to 20)
let greetedAt = 0;
const greeting = setInterval(() => {
  const box = frame.contentDocument?.getElementById("loginWait");
  if (!box || box.hidden) return;
  greetedAt ||= Date.now();
  if (Date.now() - greetedAt >= 5000) {
    clearInterval(greeting);
    frame.contentWindow.hideLoginWait();
  }
}, 200);
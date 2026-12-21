// UI Sound Effects
(() => {
    let uiCtx = null;

    function playUiSound(type) {
      // Optional: Wenn Sounds nur bei aktiver Musik ("🎵 On") laufen sollen,
      // entferne die beiden Schrägstriche in der nächsten Zeile:
      // if (document.getElementById("bgmBtn")?.textContent !== "🎵 On") return;

      if (!uiCtx) {
        uiCtx = new (window.AudioContext || window.webkitAudioContext)();
      }
      if (uiCtx.state === "suspended") uiCtx.resume();

      const now = uiCtx.currentTime;
      const playTone = (freq, start, dur, vol = 0.08, wave = "sine") => {
        const osc = uiCtx.createOscillator();
        const gain = uiCtx.createGain();
        osc.type = wave;
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(vol, start + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
        osc.connect(gain).connect(uiCtx.destination);
        osc.start(start);
        osc.stop(start + dur + 0.02);
      };

      if (type === "confirm") {
        // Save / Update / Save birthday: Warmes N64-Bestätigungs-Chime (G5 -> C6)
        playTone(783.99, now, 0.09, 0.07, "triangle");
        playTone(1046.50, now + 0.055, 0.16, 0.08, "sine");
      } else if (type === "cancel") {
        // Delete / Clear / Cancel: Sanftes Zurück-Geräusch (E5 -> A4)
        playTone(659.25, now, 0.08, 0.06, "triangle");
        playTone(440.00, now + 0.05, 0.14, 0.06, "sine");
      } else {
        // Reguläre Buttons (◀, ▶, Today, Go, Year in Pixels): Dezenter Cursor-Pling
        playTone(987.77, now, 0.055, 0.045, "sine");
      }
    }

    document.addEventListener("click", (e) => {
      const btn = e.target.closest("button");
      if (!btn || btn.id === "bgmBtn" || btn.classList.contains("info-tip")) return;

      const id = btn.id || "";
      const isDel = btn.hasAttribute("data-del");

      if (["save", "saveBirthday"].includes(id)) {
        playUiSound("confirm");
      } else if (isDel || ["cancelEdit", "clearYear", "clearAll", "clearBirthday", "wrappedClose"].includes(id)) {
        playUiSound("cancel");
      } else {
        playUiSound("nav");
      }
    });
})();
(() => {
  const btn = document.getElementById("bgmBtn");
  if (!btn) return;
  let bc = null;

  // Glockenspiel: Grundton + metallische Obertöne, harter Anschlag, schnelles Ausklingen
  function bell(freq, t, vol) {
    [[1, 1, 1.4], [2.76, 0.35, 0.5], [5.4, 0.15, 0.25]].forEach(([ratio, amp, dec]) => {
      const o = bc.createOscillator(), g = bc.createGain();
      o.type = "sine";
      o.frequency.value = freq * ratio;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol * amp, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
      o.connect(g).connect(bc.destination);
      o.start(t);
      o.stop(t + dec + 0.05);
    });
  }

  // Capture-Phase: läuft vor dem Musik-Handler, der Text zeigt also noch den Zustand vor dem Klick
  btn.addEventListener("click", () => {
    const label = btn.textContent;
    if (label.includes("...")) return; // lädt gerade, Klick ignorieren
    if (!bc) bc = new (window.AudioContext || window.webkitAudioContext)();
    if (bc.state === "suspended") bc.resume();
    const t = bc.currentTime + 0.02;
    // an = aufsteigend (C6 E6 G6 C7), aus = absteigend
    const up = [1046.5, 1318.5, 1568, 2093];
    const notes = label.includes("Off") ? up : up.slice().reverse();
    notes.forEach((f, i) => bell(f, t + i * 0.085, 0.09));
  }, true);
})();
// Navi-Fee: zeigt kurz auf den Musik-Button (braucht nur #bgmBtn, am Ende von <body> laden)
(() => {
  const btn = document.getElementById("bgmBtn");
  if (!btn) return;

  // from: Position der Fee aus dem Wartehinweis, sonst Anflug von rechts oben
  function flyToButton(from) {
    // Falls die Userin den Button schon selbst geklickt hat, nichts tun
    if (btn.textContent !== "🎵 Off") return;

    const rect = btn.getBoundingClientRect();
    if (!rect.width) return;

    const navi = document.createElement("div");
    navi.id = "naviFairy";
    navi.innerHTML = `
      <svg viewBox="0 0 26 26" width="26" height="26" aria-hidden="true">
        <ellipse class="navi-wing-l" cx="7" cy="10" rx="5.5" ry="3" fill="rgba(220,248,255,0.85)" />
        <ellipse class="navi-wing-r" cx="19" cy="10" rx="5.5" ry="3" fill="rgba(220,248,255,0.85)" />
        <ellipse cx="8" cy="16" rx="4" ry="2.2" fill="rgba(200,240,255,0.75)" />
        <ellipse cx="18" cy="16" rx="4" ry="2.2" fill="rgba(200,240,255,0.75)" />
        <circle cx="13" cy="13" r="5" fill="#7ce8ff" />
        <circle cx="13" cy="13" r="3" fill="#ffffff" />
      </svg>`;
    document.body.appendChild(navi);

    const startX = rect.left + rect.width / 2 + 70;
    const startY = Math.max(8, rect.top - 28);
    const targetX = rect.left + rect.width / 2 - 13;
    const targetY = rect.top + rect.height / 2 - 13;

    if (from) {
      // Nahtlos übernehmen: gleiche Stelle, gleiche Größe, sofort sichtbar
      navi.style.transition = "none";
      navi.style.opacity = "1";
      navi.style.transform = `translate(${from.left + from.width / 2 - 13}px, ${from.top + from.height / 2 - 13}px) scale(${from.width / 26})`;
      navi.getBoundingClientRect(); // Startzustand anwenden, bevor geflogen wird
      navi.style.transition = "";
    } else {
      navi.style.transform = `translate(${startX}px, ${startY}px)`;
    }
    requestAnimationFrame(() => {
      navi.style.opacity = "1";
      navi.style.transform = `translate(${targetX}px, ${targetY}px) scale(1)`;
    });

    // Kurzes Antippen des Buttons als visueller Hinweis, danach schwebt Navi weg
    setTimeout(() => {
      btn.classList.add("bgm-navi-hint");
      setTimeout(() => btn.classList.remove("bgm-navi-hint"), 280);

      setTimeout(() => {
        // Mit Maus: vom Button zum Zeiger gleiten. Sonst wie bisher davonschweben
        if (window.naviGlideFrom?.(targetX + 13, targetY + 13)) return navi.remove();
        navi.style.transform = `translate(${targetX - 35}px, ${Math.max(4, targetY - 26)}px)`;
        navi.style.opacity = "0";
        setTimeout(() => navi.remove(), 450);
      }, 350);
    }, 900);
  }

  let done = false;
  const once = (from) => {
    if (done) return;
    done = true;
    flyToButton(from);
  };

  document.addEventListener("loginwaitend", (e) => once(e.detail), { once: true });

  // Ohne Wartehinweis (nicht angemeldet) wie bisher nach einer Sekunde
  setTimeout(() => {
    const box = document.getElementById("loginWait");
    if (!box || box.hidden) once();
  }, 1000);
})();

// Navi als Mauszeiger (nur mit echter Maus, auf dem Handy passiert nichts).
// Der helle Punkt sitzt genau auf dem Klickpunkt, Navi schwebt leicht hinterher.
(() => {
  const root = document.documentElement;
  // Über Textfeldern: Textstrich, Navi sitzt klein links oben davon
  const TEXT = "textarea, input:not([type=checkbox]):not([type=radio]):not([type=range])";
  let navi, dot, x = 0, y = 0, nx = 0, ny = 0, raf = 0, last = 0, tau = 45, off = 0;

  function create() {
    navi = document.createElement("div");
    navi.id = "naviCursor";
    navi.innerHTML = `
      <svg viewBox="0 0 26 26" width="26" height="26" aria-hidden="true">
        <ellipse class="navi-wing-l" cx="7" cy="10" rx="5.5" ry="3" fill="rgba(220,248,255,0.85)" />
        <ellipse class="navi-wing-r" cx="19" cy="10" rx="5.5" ry="3" fill="rgba(220,248,255,0.85)" />
        <ellipse cx="8" cy="16" rx="4" ry="2.2" fill="rgba(200,240,255,0.75)" />
        <ellipse cx="18" cy="16" rx="4" ry="2.2" fill="rgba(200,240,255,0.75)" />
        <circle cx="13" cy="13" r="5" fill="#7ce8ff" />
        <circle cx="13" cy="13" r="3" fill="#ffffff" />
      </svg>`;
    dot = document.createElement("div");
    dot.id = "naviDot";
    document.body.append(navi, dot);
  }

  const place = (el, px, py) => { el.style.transform = `translate(${px}px, ${py}px)`; };

  function follow(time) {
    const k = 1 - Math.exp(-Math.max(0, time - last) / tau);
    last = time;
    const tx = x + off, ty = y + off;
    nx += (tx - nx) * k;
    ny += (ty - ny) * k;
    place(navi, nx - 13, ny - 13);
    const rest = Math.abs(tx - nx) + Math.abs(ty - ny);
    if (rest < 6) tau = 45; // Gleiten beendet
    // Angekommen: Schleife anhalten
    raf = rest > 0.3 ? requestAnimationFrame(follow) : 0;
  }

  const hide = () => root.classList.remove("navi-visible");

  // Übernahme vom Anflug: startet dort und gleitet gemächlich zur Maus
  window.naviGlideFrom = (fromX, fromY) => {
    if (!navi || !root.classList.contains("navi-visible")) return false;
    nx = fromX;
    ny = fromY;
    tau = 220;
    place(navi, nx - 13, ny - 13);
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(follow); }
    return true;
  };

  function track(e) {
    if (e.pointerType !== "mouse") return;
    if (!navi) { create(); nx = e.clientX; ny = e.clientY; }
    x = e.clientX;
    y = e.clientY;
    const overText = !!e.target.closest?.(TEXT);
    if (overText !== root.classList.contains("navi-text")) {
      root.classList.toggle("navi-text", overText);
      off = overText ? -14 : 0;
      tau = 120; // sanft hin- und zurückgleiten
    }
    root.classList.add("navi-cursor");
    root.classList.add("navi-visible");
    root.classList.toggle("navi-link", !!e.target.closest?.("a[href]"));
    place(dot, x - 2, y - 2);
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(follow); }
  }
  document.addEventListener("pointermove", track);
  // kommt auch ohne Bewegung, z.B. wenn der Wartehinweis unter der Maus verschwindet
  document.addEventListener("pointerover", track);
  document.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "mouse") { root.classList.remove("navi-cursor"); hide(); }
  });
  document.addEventListener("pointerout", (e) => { if (!e.relatedTarget) hide(); });
})();
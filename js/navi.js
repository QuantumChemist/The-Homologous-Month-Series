// Navi-Fee: zeigt kurz auf den Musik-Button (braucht nur #bgmBtn, am Ende von <body> laden)
(() => {
  const btn = document.getElementById("bgmBtn");
  if (!btn) return;

  setTimeout(() => {
    // Falls die Userin den Button innerhalb der ersten Sekunde schon selbst geklickt hat, nichts tun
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

    navi.style.transform = `translate(${startX}px, ${startY}px)`;
    requestAnimationFrame(() => {
      navi.style.opacity = "1";
      navi.style.transform = `translate(${targetX}px, ${targetY}px)`;
    });

    // Kurzes Antippen des Buttons als visueller Hinweis, danach schwebt Navi weg
    setTimeout(() => {
      btn.classList.add("bgm-navi-hint");
      setTimeout(() => btn.classList.remove("bgm-navi-hint"), 280);

      setTimeout(() => {
        navi.style.transform = `translate(${targetX - 35}px, ${Math.max(4, targetY - 26)}px)`;
        navi.style.opacity = "0";
        setTimeout(() => navi.remove(), 450);
      }, 350);
    }, 900);
  }, 1000);
})();
// Screen wake lock and bedtime settings
// Keep the screen on only while music plays: all day, and at night for 15 minutes after the last touch
// Bedtime settings, shared with the sleep fade in bgm.js
window.SLEEP = {
  ms: 15 * 60 * 1000,
  isBedtime: () => { const h = new Date().getHours(); return h >= 22 || h < 6; },
};

// Einschlaf-Timer ab dem letzten Antippen, Ergebnis: Lautstärke von 1 (normal) bis 0 (aus)
// 6-22 Uhr: 1,5 h normal, dann 15 min leiser und aus. 22-6 Uhr: sofort 15 min leiser und aus.
window.SLEEP.volume = (now, lastTouch) => {
  const date = new Date(now);
  const hour = date.getHours();
  const night = hour >= 22 || hour < 6;
  let since = lastTouch;
  if (night) {
    // um 22 Uhr fangen die 15 Minuten erst an
    if (hour < 6) date.setDate(date.getDate() - 1);
    since = Math.max(lastTouch, date.setHours(22, 0, 0, 0));
  }
  const hold = night ? 0 : 90 * 60 * 1000;
  return Math.min(1, Math.max(0, (hold + window.SLEEP.ms - (now - since)) / window.SLEEP.ms));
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

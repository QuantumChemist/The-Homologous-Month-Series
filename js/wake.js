// Screen wake lock and bedtime settings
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

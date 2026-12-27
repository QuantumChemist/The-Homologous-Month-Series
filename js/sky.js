// Sky, day/night, triforce and zen mode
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

// The first update comes from renderCalendar() during startup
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

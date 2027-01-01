// https://onlinesequencer.net/5792501#
// Hintergrundmusik (file_select.mid) + Navi-Fee.
(() => {
  const btn = document.getElementById("bgmBtn");
  if (!btn) return;
  btn.onclick = null;

  function parseMidi(buffer) {
    const view = new DataView(buffer);
    let pos = 0;
    const readStr = (len) => {
      let s = "";
      for (let i = 0; i < len; i++) s += String.fromCharCode(view.getUint8(pos++));
      return s;
    };
    const readVarLen = () => {
      let val = 0, b;
      do { b = view.getUint8(pos++); val = (val << 7) | (b & 0x7f); } while (b & 0x80);
      return val;
    };

    if (readStr(4) !== "MThd") throw new Error("Ungültige MIDI-Datei");
    const hdrLen = view.getUint32(pos); pos += 4;
    pos += 2;
    const numTracks = view.getUint16(pos); pos += 2;
    const ticksPerBeat = view.getUint16(pos); pos += 2;
    if (hdrLen > 6) pos += hdrLen - 6;

    const tempos = [{ tick: 0, usPerBeat: 500000 }];
    const rawNotes = [];

    for (let t = 0; t < numTracks; t++) {
      if (readStr(4) !== "MTrk") break;
      const trackLen = view.getUint32(pos); pos += 4;
      const end = pos + trackLen;
      let tick = 0, runningStatus = 0;
      const chProgram = new Array(16).fill(0);
      const chVol = new Array(16).fill(100), chExp = new Array(16).fill(127), chPan = new Array(16).fill(64);
      const openNotes = new Map();

      while (pos < end) {
        tick += readVarLen();
        let status = view.getUint8(pos);
        if (status < 0x80) {
          status = runningStatus;
        } else {
          pos++;
          if (status < 0xf0) runningStatus = status;
        }

        if (status === 0xff) {
          const metaType = view.getUint8(pos++);
          const len = readVarLen();
          if (metaType === 0x51 && len === 3) {
            const us = (view.getUint8(pos) << 16) | (view.getUint8(pos + 1) << 8) | view.getUint8(pos + 2);
            tempos.push({ tick, usPerBeat: us });
          }
          pos += len;
        } else if (status === 0xf0 || status === 0xf7) {
          pos += readVarLen();
        } else {
          const type = status & 0xf0;
          const ch = status & 0x0f;
          if (type === 0xc0) {
            chProgram[ch] = view.getUint8(pos++);
          } else if (type === 0xb0) {
            const cc = view.getUint8(pos++), cv = view.getUint8(pos++);
            if (cc === 7) chVol[ch] = cv; else if (cc === 11) chExp[ch] = cv; else if (cc === 10) chPan[ch] = cv;
          } else if (type === 0xd0) {
            pos += 1;
          } else if (type === 0x90 || type === 0x80) {
            const note = view.getUint8(pos++);
            const vel = view.getUint8(pos++);
            const key = `${ch}_${note}`;
            if (type === 0x90 && vel > 0) {
              if (!openNotes.has(key)) openNotes.set(key, []);
              openNotes.get(key).push({ startTick: tick, note, vel, program: chProgram[ch], ch, pan: chPan[ch], g: Math.min(1.3, chVol[ch] * chExp[ch] / 12700) });
            } else if (openNotes.has(key) && openNotes.get(key).length) {
              const n = openNotes.get(key).shift();
              rawNotes.push({ ...n, endTick: Math.max(tick, n.startTick + 1) });
            }
          } else {
            pos += 2;
          }
        }
      }
    }

    tempos.sort((a, b) => a.tick - b.tick);
    const tickToSec = (targetTick) => {
      let sec = 0, lastTick = 0, us = 500000;
      for (const tp of tempos) {
        if (tp.tick >= targetTick) break;
        sec += ((tp.tick - lastTick) / ticksPerBeat) * (us / 1e6);
        lastTick = tp.tick;
        us = tp.usPerBeat;
      }
      return sec + ((targetTick - lastTick) / ticksPerBeat) * (us / 1e6);
    };

    const events = rawNotes
      .map((n) => ({
        time: tickToSec(n.startTick),
        dur: Math.max(0.12, tickToSec(n.endTick) - tickToSec(n.startTick)),
        freq: 440 * Math.pow(2, (n.note - 69) / 12),
        vel: Math.max(0.3, n.vel / 127),
        ch: n.ch, pan: n.pan, g: n.g,
        program: n.program,
        note: n.note
      }))
      .sort((a, b) => a.time - b.time);

    const totalDuration = events.length ? Math.max(...events.map((e) => e.time + e.dur)) : 0;
    return { events, totalDuration };
  }

  const MIDI_URL = "assets/audio/file_select.mid"; 
  let ctx = null, master = null, reverb = null, reverbIn = null, noiseBuf = null;
  const rnd = (a, b) => a + Math.random() * (b - a);
  function trackNode() {}

  function setupAudio(c) {
    ctx = c;
    master = ctx.createGain();
    master.gain.value = 0.7;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 7500;
    const hpm = ctx.createBiquadFilter(); hpm.type = "highpass"; hpm.frequency.value = 70; // schont kleine Handy-Lautsprecher
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20; comp.knee.value = 24; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.3;
    const sh = ctx.createBiquadFilter(); sh.type = "highshelf"; sh.frequency.value = 3500; sh.gain.value = -4;
    master.connect(sh).connect(lp).connect(hpm).connect(comp).connect(ctx.destination);

    const rate = ctx.sampleRate, len = Math.floor(rate * 1.6), pre = Math.floor(rate * 0.022);
    const impulse = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const dd = impulse.getChannelData(ch);
      let y = 0;
      for (let i = pre; i < len; i++) {
        const t = (i - pre) / len;
        y += (0.06 + 0.7 * Math.exp(-t * 7)) * ((Math.random() * 2 - 1) - y);
        dd[i] = y * Math.exp(-t * 5);
      }
      [0.026, 0.037, 0.051, 0.067].forEach((s, k) => {
        dd[Math.floor(rate * (s + ch * 0.004))] += (Math.random() < 0.5 ? -1 : 1) * 0.5 / (k + 1);
      });
    }
    reverbIn = ctx.createGain();
    const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 180;
    reverb = ctx.createConvolver(); reverb.buffer = impulse;
    const wet = ctx.createGain(); wet.gain.value = 0.34;
    reverbIn.connect(hp).connect(reverb).connect(wet).connect(master);

    noiseBuf = ctx.createBuffer(1, rate, rate);
    const nd = noiseBuf.getChannelData(0);
    for (let i = 0; i < rate; i++) nd[i] = Math.random() * 2 - 1;
  }

  function voiceOut(pan, send) {
    const out = ctx.createGain();
    let dest = master;
    if (ctx.createStereoPanner) { dest = ctx.createStereoPanner(); dest.pan.value = pan; dest.connect(master); }
    out.connect(dest);
    const s = ctx.createGain(); s.gain.value = send;
    out.connect(s).connect(reverbIn);
    return out;
  }

  function osc(type, freq, detune, when, stop, dest) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, when);
    o.detune.value = detune;
    o.connect(dest); o.start(when); o.stop(stop);
    return o;
  }

  function vibCurve(o, base, when, dur, depth, rate, delay, glide) {
    const n = Math.max(8, Math.ceil(dur * rate * 8)), ph = rnd(0, 6.28), c = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const t = dur * i / (n - 1), a = depth * Math.min(1, Math.max(0, (t - delay) / 0.5));
      c[i] = base + a * Math.sin(ph + 6.2832 * rate * t) + glide * Math.exp(-t / 0.04);
    }
    o.detune.setValueCurveAtTime(c, when, dur);
  }

  function noise(when, dur, out, type, freq, peak) {
    const src = ctx.createBufferSource(); src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(peak, when + Math.min(0.01, dur / 2));
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    src.loop = true;
    src.connect(f).connect(g).connect(out);
    src.start(when, rnd(0, 0.5));
    src.stop(when + dur + 0.02);
  }

  function playDrum(note, vel, when, out) {
    if (note === 35 || note === 36) {
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.5 * vel, when);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 0.3);
      g.connect(out);
      osc("sine", 120, 0, when, when + 0.35, g).frequency.exponentialRampToValueAtTime(45, when + 0.15);
    } else if (note === 38 || note === 40) {
      noise(when, 0.18, out, "highpass", 1500, 0.3 * vel);
    } else {
      noise(when, 0.06, out, "highpass", 6000, 0.15 * vel);
    }
  }

  function playNote(ev, when) {
    const { freq, dur, program, note, ch } = ev;
    when += rnd(0, 0.015);
    const vel = Math.min(1, ev.vel * rnd(0.92, 1.08) * Math.max(0.5, ev.g));
    const p = Math.max(-0.8, Math.min(0.8, ((ev.pan - 64) / 64) * 0.7 + (note - 66) / 160));
    const isLow = note < 60;

    if (ch === 9) return playDrum(note, vel, when, voiceOut(0, 0.2));

    if ((program >= 40 && program <= 55) || isLow) {
      const d = Math.max(dur, isLow ? 0.65 : 0.55);
      const atk = Math.min(isLow ? 0.14 : 0.28, d * 0.4);
      const end = when + d + (isLow ? 0.65 : 0.5);
      const out = voiceOut(p * (isLow ? 0.4 : 1), isLow ? 0.28 : 0.45);
      const f = ctx.createBiquadFilter();
      f.type = "lowpass";
      f.Q.value = isLow ? 1.1 : 0.7;
      const base = (isLow ? 340 : 1400) * (0.7 + 0.5 * vel);
      f.frequency.setValueAtTime(base * 0.45, when);
      f.frequency.exponentialRampToValueAtTime(base, when + atk * 1.4);
      f.frequency.exponentialRampToValueAtTime(base * 0.65, end);
      const peak = (isLow ? 0.24 : 0.12) * vel;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, when);
      env.gain.exponentialRampToValueAtTime(peak, when + atk);
      env.gain.setValueAtTime(peak * 0.9, when + d);
      env.gain.exponentialRampToValueAtTime(0.0001, end);
      f.connect(env).connect(out);
      const waves = isLow ? ["triangle", "triangle"] : ["sawtooth", "triangle"];
      [-5, 5].forEach((c, i) => {
        const o = osc(waves[i], freq, 0, when, end + 0.05, f);
        vibCurve(o, c + rnd(-2, 2), when, end + 0.05 - when, isLow ? 4 : 7, rnd(4.6, 5.3), 0.22, 0);
      });
      if (isLow) {
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(0.0001, when);
        sg.gain.exponentialRampToValueAtTime(0.22 * vel, when + atk * 1.2);
        sg.gain.setValueAtTime(0.2 * vel, when + d);
        sg.gain.exponentialRampToValueAtTime(0.0001, end);
        sg.connect(out);
        osc("sine", freq, 0, when, end + 0.05, sg);
      }
      return;
    }

    if (program >= 72 && program <= 79) {
      const d = Math.max(dur, 0.35), end = when + d + 0.3;
      const out = voiceOut(p, 0.4), env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, when);
      env.gain.exponentialRampToValueAtTime(0.12 * vel, when + 0.1);
      env.gain.setValueAtTime(0.12 * vel, when + d);
      env.gain.exponentialRampToValueAtTime(0.0001, end);
      env.connect(out);
      const h = ctx.createGain(); h.gain.value = 0.15; h.connect(env);
      const o1 = osc("sine", freq, -25, when, end + 0.05, env);
      vibCurve(o1, 0, when, end + 0.05 - when, 6, rnd(4.9, 5.5), 0.25, -25);
      osc("sine", freq * 2, 0, when, end + 0.05, h);
      noise(when, d, env, "bandpass", freq * 2, 0.25);
      return;
    }

    const tau = 2.4 * Math.pow(2, -(note - 48) / 16);
    const ring = Math.max(0.7, Math.min(3.2, tau * 1.6));
    const out = voiceOut(p, 0.55);
    const B = note > 72 ? 0.0007 : 0.0003, W = [1, 0.55, 0.32, 0.22];
    W.forEach((w, i) => {
      const n = i + 1, fr = freq * n * Math.sqrt(1 + B * n * n);
      if (fr > 9000) return;
      const t = ring / (1 + 0.7 * i);
      const pk = Math.max(0.001, (0.2 * vel * w / 3) * (i > 1 ? 0.4 + vel : 1));
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, when);
      env.gain.exponentialRampToValueAtTime(pk, when + 0.008);
      env.gain.exponentialRampToValueAtTime(0.0001, when + t);
      env.connect(out);
      osc("sine", fr, 0, when, when + t + 0.05, env);
      if (i === 0) osc("sine", fr, 3, when, when + t + 0.05, env);
    });
    noise(when, 0.03, out, "bandpass", Math.min(freq * 3, 6000), 0.012 * vel);
  }


  // Das Stück wird in 10-Sekunden-Stücken vorab berechnet (OfflineAudioContext, niedrige Rate).
  // Sobald das erste Stück fertig ist, startet die Musik; der Rest wird nebenbei berechnet.
  const RATE = 22050, CH = 10;
  const OV = 2.5; // Überblendung Ende -> Anfang des Loops (Sekunden)
  const SWITCH_FADE = 0.15; // Aus- bzw. Einblenden beim Tag/Nacht-Wechsel
  const NIGHT_VOLUME = 0.7; // Nachtfassung insgesamt leiser (1 = wie am Tag)
  const DAY_NIGHT_FADE = 2; // Tag <-> Nacht: so lange laufen beide und tauschen die Lautstärke
  const SWITCH_TAIL = 0.25; // so lange klingt die alte Fassung in die neue hinein

  let song = null;
  const variants = {}; // eine berechnete Fassung je Einstellung

  // Einstellungen aus dem 🎚️-Panel, pro Gerät gemerkt
  const DEFAULTS = { mode: "night", track: 0, flute: 1.1, back: 0.5, slow: 1.25 };
  let cfg = { ...DEFAULTS };
  try { cfg = { ...DEFAULTS, ...JSON.parse(localStorage.getItem("hms-music")) }; } catch (_) {}

  const fluteOn = (night) => cfg.mode === "always" || (night && cfg.mode === "night");
  const variantKey = (night) => JSON.stringify(
    [night, night ? cfg.slow : 1, fluteOn(night) ? [cfg.track, cfg.flute, cfg.back] : 0]);

  function playFlute(ev, when, level) {
    const d = Math.max(ev.dur, 0.45), end = when + d + 0.35, peak = 0.13 * level;
    const out = voiceOut(0, 0.6), env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, when);
    env.gain.exponentialRampToValueAtTime(peak, when + 0.09);
    env.gain.setValueAtTime(peak, when + d);
    env.gain.exponentialRampToValueAtTime(0.0001, end);
    env.connect(out);
    const o = osc("sine", ev.freq, 0, when, end + 0.05, env);
    vibCurve(o, 0, when, end + 0.05 - when, 9, 5, 0.3, -20);
    const h = ctx.createGain(); h.gain.value = 0.12; h.connect(env);
    osc("sine", ev.freq * 2, 0, when, end + 0.05, h);
    noise(when, d, env, "bandpass", ev.freq * 2, 0.12);
  }

  async function renderChunk(events, k, mix) {
    const start = k * CH, evs = events.filter((e) => e.time >= start && e.time < start + CH);
    let len = CH + 3.5;
    for (const e of evs) len = Math.max(len, e.time - start + Math.max(e.dur + 0.8, 3.3) + 1.8);
    const oc = new OfflineAudioContext(2, Math.ceil(len * RATE), RATE);
    setupAudio(oc);
    for (const e of evs) {
      const when = e.time - start + 0.03;
      if (!mix) playNote(e, when);
      else if (e.ch === mix.track) playFlute(e, when, mix.flute);
      else playNote({ ...e, vel: e.vel * mix.back, g: mix.back }, when);
    }
    return oc.startRendering();
  }

  // from: Position (in Sekunden des Originals), ab der zuerst gerechnet wird
  // Ein Stück rechnen. Der Browser meldet sich dabei manchmal nie zurück,
  // deshalb gilt ein Auftrag nach 20 Sekunden als verloren und darf neu starten.
  //watchdog für fehlende Stücke, die nach 20 Sekunden neu berechnet werden müssen 
  //wenn music chunks stuck sind, werden sie nach 20 Sekunden neu berechnet
  const CHUNK_TIMEOUT_MS = 20000;
  function renderInto(v, k) {
    v.pending[k] = Date.now();
    const job = renderChunk(v.events, k, v.mix).then((buffer) => { v.chunks[k] = buffer; });
    const giveUp = new Promise((r) => setTimeout(r, CHUNK_TIMEOUT_MS));
    return Promise.race([job, giveUp]);
  }

  // Sicherheitsnetz aus der Abspielschleife: fehlt ein fälliges Stück, gezielt nachrechnen
  function repair(v, k) {
    if (Date.now() - (v.pending[k] || 0) < CHUNK_TIMEOUT_MS) return;
    console.warn("Musik: Stück", k, "fehlt, rechne neu");
    renderInto(v, k).catch(console.error);
  }

  function getVariant(night, from = 0) {
    const key = variantKey(night);
    if (variants[key]) return variants[key];
    const f = night ? cfg.slow : 1;
    const mix = fluteOn(night) ? { ...cfg } : null;
    const events = song.events.map((e) => ({ ...e, time: e.time * f, dur: e.dur * f }));
    const total = song.totalDuration * f;
    const v = { key, night, f, total, period: total - OV, chunks: [], failed: false,
      events, mix, pending: {} };
    v.done = (async () => {
      const n = Math.ceil(total / CH), first = Math.floor((from * f) / CH) % n;
      for (let i = 0; i < n && !v.dead; i++) {
        const k = (first + i) % n;
        for (let attempt = 0; attempt < 3 && !v.chunks[k]; attempt++) await renderInto(v, k);
        await new Promise((r) => setTimeout(r, 0)); // Oberfläche atmen lassen
      }
    })().catch((err) => { console.error(err); v.failed = true; delete variants[key]; });
    return (variants[key] = v);
  }

  let rctx = null, outGain = null, sources = [], timer = null, cyc = null, cur = null;
  let on = false, busy = false, loopStart = 0;
  // urgent: Wechsel durch Bedienung (sofort). Sonst erst am nächsten Loop-Anfang.
  let urgent = false, lastView = "", passStart = 0;
  const START_TIMEOUT_MS = 8000; // Audio aufwecken, MIDI laden
  const RENDER_TIMEOUT_MS = 20000; // erstes Stück rechnen (auf langsamen Geräten > 8 s)
  const viewKey = () => state.year + "-" + state.monthIndex;
  const ready = (v, k) => v.chunks[k] && v.chunks[Math.min(k + 1, Math.ceil(v.total / CH) - 1)];

  function withTimeout(promise, ms) {
    let id;
    const limit = new Promise((_, reject) => { id = setTimeout(() => reject(new Error("Timeout beim Musikstart")), ms); });
    return Promise.race([promise, limit]).finally(() => clearTimeout(id));
  }

  const wantsNight = () => !!window.isNight?.();

  window.bgmLoop = () => on
    ? { length: cur.period, elapsed: Math.max(0, rctx.currentTime - loopStart) }
    : null;

  function play(buffer, gain, when, offset = 0) {
    const s = rctx.createBufferSource();
    s.buffer = buffer;
    s.connect(gain);
    s.start(when, offset);
    sources.push(s);
    s.onended = () => { sources = sources.filter((x) => x !== s); };
  }

  // Lautstärke eines Durchlaufs: Ende ausblenden, während der nächste einblendet
  function newPassGain(base, fadeIn) {
    const g = rctx.createGain();
    g.connect(outGain);
    g.level = cur.night ? NIGHT_VOLUME : 1;
    if (fadeIn) {
      g.gain.setValueAtTime(0, base);
      g.gain.linearRampToValueAtTime(g.level, base + OV);
    } else {
      g.gain.value = g.level;
    }
    return g;
  }

  function fadeOutPass(base) {
    cyc.gain.gain.setValueAtTime(cyc.gain.level, base + cur.total - OV);
    cyc.gain.gain.linearRampToValueAtTime(0, base + cur.total);
  }

  function pump() {
    if (!on) return;
    for (;;) {
      // Natürlicher Tag/Nacht-Wechsel: neue Fassung beginnt mit dem Harfen-Intro
      if (cyc.k === 0 && cyc.n > 0 && !urgent && cyc.base <= rctx.currentTime + 2) {
        const next = variants[variantKey(wantsNight())];
        if (next && next !== cur && ready(next, 0)) {
          cur = next;
          loopStart = cyc.base - cyc.n * cur.period;
          passStart = cyc.base;
        }
      }
      if (!cur.chunks[cyc.k]) {
        if (cyc.base + cyc.k * CH < rctx.currentTime - 3) repair(cur, cyc.k);
        break;
      }
      let t = cyc.base + cyc.k * CH - 0.03;
      if (t < rctx.currentTime) { cyc.base += rctx.currentTime - t + 0.02; t = cyc.base + cyc.k * CH - 0.03; }
      if (t > rctx.currentTime + 2) break;
      if (cyc.k === 0) cyc.gain = newPassGain(cyc.base, cyc.n > 0);
      play(cur.chunks[cyc.k], cyc.gain, t);
      if (++cyc.k >= Math.ceil(cur.total / CH)) {
        fadeOutPass(cyc.base);
        cyc.base += cur.period;
        cyc.k = 0;
        cyc.n++;
      }
    }
  }

  // Bei laufender Musik an derselben Stelle im Stück in die andere Fassung überblenden
  function switchIfNeeded() {
    if (!on) return;
    if (viewKey() !== lastView) { lastView = viewKey(); urgent = true; }
    if (variantKey(wantsNight()) === cur.key) { urgent = false; return; }
    if (!urgent) { getVariant(wantsNight()); return; } // nur vorbereiten, pump() tauscht
    // Nicht auf das ganze Stück warten: nur die Stelle, an der wir gerade sind, muss fertig sein
    const next = getVariant(wantsNight(), (Math.max(0, rctx.currentTime - loopStart) % cur.period) / cur.f);
    // Nacheinander statt übereinander: die neue Fassung setzt dort ein, wo die alte aufhört
    const now = rctx.currentTime + 0.1;
    if (now < passStart) return; // ein Loop-Wechsel setzt gerade ein
    const cross = next.night !== cur.night; // Tag <-> Nacht: überblenden statt nacheinander
    const at = cross ? now : now + SWITCH_FADE; // ab hier spielt die neue Fassung
    const fadeIn = cross ? DAY_NIGHT_FADE : SWITCH_FADE;
    const tail = cross ? DAY_NIGHT_FADE : SWITCH_TAIL;
    const elapsed = Math.max(0, at - loopStart);
    const passes = Math.floor(elapsed / cur.period);
    const pos = ((elapsed % cur.period) / cur.f) * next.f;
    const k = Math.floor(pos / CH);
    const last = Math.ceil(next.total / CH) - 1;
    if (!next.chunks[k] || !next.chunks[Math.min(k + 1, last)]) return; // gleich nochmal
    const oldGain = outGain, oldSources = sources;
    // Laufende Blenden eines früheren Wechsels sauber abbrechen
    const level = oldGain.gain.value;
    oldGain.gain.cancelScheduledValues(rctx.currentTime);
    oldGain.gain.setValueAtTime(level, rctx.currentTime);
    oldGain.gain.linearRampToValueAtTime(0, at + tail);
    setTimeout(() => oldSources.forEach((s) => { try { s.stop(); } catch (_) {} }), (at - now + tail + 0.4) * 1000);

    sources = [];
    outGain = rctx.createGain();
    outGain.connect(sleepGain);
    outGain.gain.setValueAtTime(0, at);
    outGain.gain.linearRampToValueAtTime(1, at + fadeIn);

    cur = next;
    loopStart = at - pos - passes * cur.period; // Wolken bleiben im Takt
    cyc = { base: at - pos, k: k + 1, n: passes, gain: newPassGain(at, false) };
    play(cur.chunks[k], cyc.gain, at, pos - k * CH + 0.03);
    if (cyc.k >= Math.ceil(cur.total / CH)) {
      fadeOutPass(cyc.base);
      cyc.base += cur.period;
      cyc.k = 0;
      cyc.n++;
    }
    urgent = false;
    pump();
  }

  // Einschlaf-Timer ab dem letzten Antippen:
  // 6-22 Uhr: 1,5 h normal, dann 15 min leiser und aus. 22-6 Uhr: sofort 15 min leiser und aus.
  let sleepGain = null, lastTouch = Date.now();

  const DAY_HOLD = 90 * 60 * 1000;

  // Beginn der laufenden Nacht, damit um 22 Uhr die 15 Minuten erst anfangen
  function nightStart() {
    const d = new Date();
    if (d.getHours() < 6) d.setDate(d.getDate() - 1);
    return d.setHours(22, 0, 0, 0);
  }

  function sleepFade() {
    if (!on || busy) return;
    const night = window.SLEEP.isBedtime();
    const idle = Date.now() - (night ? Math.max(lastTouch, nightStart()) : lastTouch);
    const left = Math.min(1, Math.max(0, ((night ? 0 : DAY_HOLD) + window.SLEEP.ms - idle) / window.SLEEP.ms));
    // quadratisch, weil sich das gleichmäßiger leiser anhört
    sleepGain.gain.setTargetAtTime(left * left, rctx.currentTime, 0.5);
    if (left === 0) btn.onclick(); // Musik ganz aus
  }

  document.addEventListener("pointerdown", () => {
    lastTouch = Date.now();
    sleepFade();
  });
  setInterval(sleepFade, 1000);

  // 🎚️-Panel
  const $ = (id) => document.getElementById(id);
  const fields = { mode: $("mixMode"), track: $("mixTrack"), flute: $("mixFlute"), back: $("mixBack"), slow: $("mixSlow") };
  if ($("mixBtn")) {
    const show = () => { for (const k in fields) fields[k].value = cfg[k]; };
    const apply = () => {
      try { localStorage.setItem("hms-music", JSON.stringify(cfg)); } catch (_) {}
      // Veraltete Fassungen verwerfen; die laufende spielt weiter, bis die neue bereit ist
      const keep = [variantKey(false), variantKey(true), cur?.key];
      for (const key in variants) if (!keep.includes(key)) { variants[key].dead = true; delete variants[key]; }
      urgent = true;
      switchIfNeeded();
    };
    $("mixBtn").onclick = () => {
      $("mixer").hidden = !$("mixer").hidden;
      $("mixBtn").setAttribute("aria-expanded", String(!$("mixer").hidden));
    };
    for (const k in fields) fields[k].onchange = () => {
      cfg[k] = k === "mode" ? fields[k].value : Number(fields[k].value);
      apply();
    };
    $("mixReset").onclick = () => { cfg = { ...DEFAULTS }; show(); apply(); };
    show();
  }

  // Kopfhörertaste und Sperrbildschirm (Media Session API). Web Audio allein bekommt die Medientasten
  // nicht, dafür läuft nebenbei ein <audio> mit einem unhörbar leisen Ton in Schleife mit.
  // Ganz stumm reicht nicht: Firefox blendet unhörbare Medien aus.
  const media = "mediaSession" in navigator ? navigator.mediaSession : null;
  let keeper = null;

  function quietWav(seconds) {
    const rate = 8000, bytes = rate * seconds * 2;
    const d = new DataView(new ArrayBuffer(44 + bytes));
    const text = (at, t) => [...t].forEach((c, i) => d.setUint8(at + i, c.charCodeAt(0)));
    text(0, "RIFF"); d.setUint32(4, 36 + bytes, true); text(8, "WAVEfmt ");
    d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
    d.setUint32(24, rate, true); d.setUint32(28, rate * 2, true);
    d.setUint16(32, 2, true); d.setUint16(34, 16, true);
    text(36, "data"); d.setUint32(40, bytes, true);
    // 20 Hz bei ca. -60 dB
    for (let i = 0; i < bytes / 2; i++) d.setInt16(44 + i * 2, Math.round(33 * Math.sin(2 * Math.PI * 20 * i / rate)), true);
    return URL.createObjectURL(new Blob([d], { type: "audio/wav" }));
  }

  function keeperPlay() {
    if (!media) return;
    if (!keeper) {
      keeper = new Audio(quietWav(10)); // unter 5 s zeigt Chrome keine Steuerung
      keeper.loop = true;
      // Pausiert das System (Anruf, andere App), geht auch die Musik aus
      keeper.onpause = () => { if (on && keeper.paused) stop(); };
      media.metadata = new MediaMetadata({
        title: "File Select",
        artist: "The Homologous Month Series",
        artwork: [{ src: "assets/icons/icon-512.png", sizes: "512x512", type: "image/png" }],
      });
      const handle = (action, fn) => { try { media.setActionHandler(action, fn); } catch (_) {} };
      handle("play", () => { if (!on) btn.onclick(); });
      handle("pause", () => { if (on) btn.onclick(); });
      handle("stop", () => { if (on) btn.onclick(); });
    }
    keeper.play().catch((err) => console.warn(err));
    media.playbackState = "playing";
  }

  function keeperPause() {
    if (!keeper) return;
    keeper.pause();
    media.playbackState = "paused";
  }

  async function start() {
    btn.textContent = "🎵 ...";
    keeperPlay(); // gleich beim Tippen, noch vor dem ersten await
    if (!rctx) rctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: "playback" });
    await withTimeout(rctx.resume(), START_TIMEOUT_MS);
    if (!sleepGain) {
      sleepGain = rctx.createGain();
      sleepGain.connect(rctx.destination);
    }
    lastTouch = Date.now();
    sleepGain.gain.cancelScheduledValues(rctx.currentTime);
    sleepGain.gain.setValueAtTime(1, rctx.currentTime);
    if (!song) {
      const load = fetch(MIDI_URL).then((r) => r.arrayBuffer());
      song = parseMidi(await withTimeout(load, START_TIMEOUT_MS));
    }
    // Start immer bei Chunk 0: eine Fassung ohne ihn (mitten im Stück begonnen) neu rechnen
    const old = variants[variantKey(wantsNight())];
    if (old && !old.chunks[0]) { old.dead = true; delete variants[old.key]; }
    const v = getVariant(wantsNight(), 0);
    const deadline = Date.now() + RENDER_TIMEOUT_MS;
    while (!v.chunks[0]) {
      if (v.failed || Date.now() > deadline) {
        v.dead = true;
        delete variants[v.key]; // beim nächsten Klick frisch rechnen
        throw new Error(v.failed ? "Rendern fehlgeschlagen" : "Timeout beim Rendern");
      }
      await new Promise((r) => setTimeout(r, 50));
    }
    cur = v;
    outGain = rctx.createGain();
    outGain.connect(sleepGain);
    cyc = { base: rctx.currentTime + 0.1, k: 0, n: 0, gain: null };
    loopStart = passStart = cyc.base;
    urgent = false;
    lastView = viewKey();
    on = true;
    pump();
    // Die andere Fassung schon mal nebenbei rechnen (ab Chunk 0)
    v.done.then(() => getVariant(!v.night));
    timer = setInterval(() => { switchIfNeeded(); pump(); }, 250);
    btn.textContent = "🎵 On";
  }

  function stop() {
    on = false;
    clearInterval(timer);
    if (outGain) outGain.gain.setTargetAtTime(0, rctx.currentTime, 0.03);
    keeperPause();
    const old = sources; sources = [];
    setTimeout(() => old.forEach((s) => { try { s.stop(); } catch (_) {} }), 250);
    btn.textContent = "🎵 Off";
  }

  btn.onclick = async () => {
    if (busy) return;
    busy = true;
    try {
      if (on) stop();
      else await start();
    } catch (err) {
      console.error(err);
      stop();
    } finally {
      busy = false;
    }
  };
})();
// Pictures, voices and music for the Christmas hunt. Everything is optional: a missing file falls back to emoji art,
// the device's own speech voice, or silence. Files are made once by tools/make_xmas_media.py (Google image, voice and
// music models) and served as static files; nothing calls Google while a lesson runs.
import { MEDIA } from './xmas-media.js?v=873e22a5';
import { lineKey, tidy } from './xmas-lines.js?v=873e22a5';

export const img = k => MEDIA.img[k] || null;
export const hasVoice = t => !!MEDIA.voice[lineKey(t)];

// ---------- speech: a queue of lines, each a recording if there is one, else the device's voice ----------
let queue = [], playing = null, onDuck = () => {};
export function setDuck(fn) { onDuck = fn; }
/** Is something being said right now? */
export const busy = () => !!playing || queue.length > 0 || (typeof speechSynthesis !== 'undefined' && speechSynthesis.speaking);
export function stopSpeaking() {
  queue = []; if (playing) { try { playing.pause(); } catch { } playing = null; }
  try { speechSynthesis.cancel(); } catch { } onDuck(false);
}
/** Say lines in order (cancels anything already being said). voice: 'device' fallback is used only when allowed. */
export function speak(lines, { fallback = true, rate = 0.95 } = {}) {
  stopSpeaking(); queue = (Array.isArray(lines) ? lines : [lines]).map(tidy).filter(Boolean); next(fallback, rate);
}
function next(fallback, rate) {
  const t = queue.shift(); if (!t) { playing = null; onDuck(false); return; }
  onDuck(true);
  const url = MEDIA.voice[lineKey(t)];
  if (url) {
    const a = new Audio(url); playing = a;
    a.onended = a.onerror = () => { if (playing === a) next(fallback, rate); };
    a.play().catch(() => next(fallback, rate));
    return;
  }
  if (!fallback || typeof speechSynthesis === 'undefined') return next(fallback, rate);
  try {
    const u = new SpeechSynthesisUtterance(t), v = speechSynthesis.getVoices().find(x => /^en-GB/.test(x.lang)) || speechSynthesis.getVoices().find(x => /^en/.test(x.lang));
    if (v) u.voice = v; u.lang = v ? v.lang : 'en-GB'; u.rate = rate;
    u.onend = u.onerror = () => next(fallback, rate); playing = null; speechSynthesis.speak(u);
  } catch { next(fallback, rate); }
}

// ---------- music on the projector: loops that cross-fade, quieter while someone speaks ----------
const tracks = {};
let cur = null, vol = 0.45, ducked = false, on = true;
try { const v = parseFloat(localStorage.getItem('ecl-music-vol')); if (!isNaN(v)) vol = v; on = localStorage.getItem('ecl-music-on') !== '0'; } catch { }
export const hasMusic = () => Object.keys(MEDIA.music).length > 0;
export const musicVol = () => vol, musicOn = () => on;
const level = () => (on ? vol * (ducked ? 0.3 : 1) : 0);
function fade(a, to, ms = 900) {
  const from = a.volume, t0 = performance.now();
  const step = () => { const k = Math.min(1, (performance.now() - t0) / ms); a.volume = Math.max(0, Math.min(1, from + (to - from) * k)); if (k < 1) requestAnimationFrame(step); else if (to === 0) a.pause(); };
  requestAnimationFrame(step);
}
/** Play a track ('play', 'hurry', 'podium'); loop unless it is the podium. null stops the music. */
export function music(name) {
  if (name === cur) return;
  if (cur && tracks[cur]) fade(tracks[cur], 0);
  cur = name;
  if (!name || !MEDIA.music[name]) return;
  const a = tracks[name] ||= Object.assign(new Audio(MEDIA.music[name]), { loop: name !== 'podium', preload: 'auto' });
  a.volume = 0; if (name === 'podium') a.currentTime = 0;
  a.play().then(() => fade(a, level())).catch(() => { });
}
export function setMusic({ volume, enabled } = {}) {
  if (volume != null) vol = volume; if (enabled != null) on = enabled;
  try { localStorage.setItem('ecl-music-vol', String(vol)); localStorage.setItem('ecl-music-on', on ? '1' : '0'); } catch { }
  if (cur && tracks[cur]) tracks[cur].volume = level();
}
setDuck(d => { ducked = d; if (cur && tracks[cur]) fade(tracks[cur], level(), 300); });

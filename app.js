/* PZD LED — Zengge LEDnetWF (0xA3 Symphony) kontrol uygulaması · PeyZeDex */
'use strict';
(() => {
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const store = {
  get(k, d) { try { const v = localStorage.getItem('pzd2_' + k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } },
  set(k, v) { try { localStorage.setItem('pzd2_' + k, JSON.stringify(v)); } catch (_) {} }
};
const hex2 = a => [...a].map(b => b.toString(16).padStart(2, '0')).join(' ');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 9);

/* ================= RENK ARAÇLARI ================= */
function hsv2rgb(h, s, v) { s /= 100; v /= 100; const f = n => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); }; return [f(5), f(3), f(1)].map(x => Math.round(x * 255)); }
function rgb2hsv([r, g, b]) { r = clamp(r, 0, 1); g = clamp(g, 0, 1); b = clamp(b, 0, 1); const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0;
  if (d) { if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h *= 60; } return [(h + 360) % 360, mx ? d / mx * 100 : 0, mx * 100]; }
const hex2rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const hex2c = h => hex2rgb(h).map(x => x / 255);
const c2hex = c => '#' + c.map(x => Math.round(clamp(x, 0, 1) * 255).toString(16).padStart(2, '0')).join('');
const hsvC = (h, s = 1, v = 1) => hsv2rgb(((h % 360) + 360) % 360, s * 100, v * 100).map(x => x / 255);
const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
const ease = t => 0.5 - 0.5 * Math.cos(Math.PI * clamp(t, 0, 1));
const scale = (c, k) => c.map(x => x * k);
function pal(cols, x) { const n = cols.length; if (n === 1) return cols[0]; x = ((x % n) + n) % n; const i = Math.floor(x); return mix(cols[i], cols[(i + 1) % n], ease(x - i)); }
const nz = (() => { const r = Array.from({ length: 256 }, () => Math.random()); return x => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return r[i & 255] * (1 - u) + r[(i + 1) & 255] * u; }; })();
const BLACK = [0, 0, 0];

/* ================= PROTOKOL ================= */
const ck = a => { let s = 0; for (const b of a) s = (s + b) & 255; return [...a, s]; };
const PR = {
  power: on => ck([0x3b, on ? 0x23 : 0x24, 0, 0, 0, 0, 0, 0, 0, 0x32, 0, 0]),
  hsv: (h, s, v) => { const hh = Math.round(((h % 360) + 360) % 360) % 360, hs = hh * 128 + clamp(Math.round(s), 0, 100); return ck([0x3b, 0xa1, hs >> 8, hs & 255, clamp(Math.round(v), 0, 100), 0, 0, 0, 0, 0, 0, 0]); },
  bright: b => ck([0x3b, 0x01, 0, 0, b, 0, b, 0, 0, 0, 0, 0]),
  effect: (id, spd, bri) => ck([0x42, id, clamp(spd, 1, 100), clamp(bri, 1, 100)]),
  fixed: (id, fg, bg, spd, dir) => ck([0x41, id, ...fg, ...bg, clamp(spd, 0, 100), dir ? 1 : 0, 0, 0xf0]),
  mic: (on, eff, fg, bg, sens, bri) => ck([0x73, on ? 1 : 0, 0x27, eff, ...fg, ...bg, clamp(sens, 0, 100), clamp(bri, 1, 100)]),
  paint: (rgb, N, mode, spd, dir) => { const L = 3 * N + 9, a = new Array(L - 1); let i = 0;
    a[i++] = 0x59; a[i++] = L >> 8; a[i++] = L & 255; for (let k = 0; k < rgb.length; k++) a[i++] = rgb[k];
    a[i++] = N >> 8; a[i++] = N & 255; a[i++] = mode; a[i++] = clamp(spd, 1, 100); a[i++] = dir ? 1 : 0; return ck(a); },
  q81: () => [0x81, 0x8a, 0x8b, 0x96],
  q63: () => ck([0x63, 0x12, 0x21, 0xf0]),
  cfg: (p, s, ic, ord, mP, mS) => ck([0x62, p >> 8, p & 255, s >> 8, s & 255, ic, ord, mP, mS, 0xf0]),
};
/* taşıma katmanı (v0) — gerekirse parçalara böl */
function packetize(pl, fam, seq, max) {
  const total = pl.length, firstCap = max - 8;
  if (total <= firstCap) return [Uint8Array.from([0x00, seq, 0x80, 0x00, total >> 8, total & 255, (total + 1) & 255, fam, ...pl])];
  const out = [Uint8Array.from([0x40, seq, 0, 0, total >> 8, total & 255, (firstCap + 1) & 255, fam, ...pl.slice(0, firstCap)])];
  const step = max - 5, offs = []; for (let o = firstCap; o < total; o += step) offs.push(o);
  offs.forEach((o, i) => { const chunk = pl.slice(o, o + step), idx = i + 1, frag = idx === offs.length ? (idx | 0x8000) : idx;
    out.push(Uint8Array.from([0x40, seq, frag >> 8, frag & 255, chunk.length, ...chunk])); });
  return out;
}

/* ================= LOG / TOAST / MODAL ================= */
function log(t) { const l = $('#log'); if (!l) return; l.textContent = (new Date().toLocaleTimeString('tr-TR') + '  ' + t + '\n' + l.textContent).slice(0, 6000); }
function toast(msg, kind = '') { const el = document.createElement('div'); el.className = 'toast ' + kind; el.textContent = msg; $('#toasts').appendChild(el); setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .3s'; }, 2600); setTimeout(() => el.remove(), 3000); }
function modal({ title, body = '', ok = 'Tamam', cancel = 'Vazgeç', input = null, html = null }) {
  return new Promise(res => {
    const bg = document.createElement('div'); bg.className = 'modal-bg';
    bg.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><h3>${esc(title)}</h3>${body ? `<p>${esc(body)}</p>` : ''}${html || ''}${input !== null ? `<input class="inp" id="mdIn" value="${esc(input)}" maxlength="30">` : ''}<div class="row">${cancel ? `<button class="btn ghost" data-r="0">${esc(cancel)}</button>` : ''}<button class="btn primary" data-r="1">${esc(ok)}</button></div></div>`;
    document.body.appendChild(bg);
    const inp = bg.querySelector('#mdIn'); if (inp) { setTimeout(() => inp.focus(), 50); inp.addEventListener('keydown', e => { if (e.key === 'Enter') bg.querySelector('[data-r="1"]').click(); }); }
    bg.addEventListener('click', e => { const r = e.target.closest('[data-r]'); if (!r && e.target !== bg) return;
      const okd = r && r.dataset.r === '1'; const val = okd ? (inp ? inp.value.trim() : bg.querySelector('.modal')) : null; res(okd ? val || true : null); bg.remove(); });
  });
}
const hap = () => { if (opt.hap && navigator.vibrate) try { navigator.vibrate(8); } catch (_) {} };

/* ================= AYARLAR / DURUM ================= */
const opt = { acc: store.get('opAcc', true), hap: store.get('opHap', true), auto: store.get('opAuto', true) };
const S = {
  on: true, bri: store.get('bri', 100), h: store.get('h', 0), s: store.get('s', 100),
  mode: 'none', label: 'Hazır', desc: 'Bağlantı bekleniyor',
};

/* ================= CİHAZ KATMANI ================= */
const DEVS = [];
const MIN_GAP = 22;
class Dev {
  constructor(bt) { this.bt = bt; this.name = bt.name || 'LED'; this.chr = null; this.seq = 0; this.q = []; this.stream = null; this.lastKey = ''; this.busy = false;
    this.maxSeg = 180; this.product = null; this.ver = null; this.strip = null; this.N = store.get('N_' + this.name, 60); this.inc = true; this.rx = []; this.lastSend = 0; this.state = 'idle';
    const m = this.name.match(/LEDnetWF(\w{2})(\w{4})/i); if (m) { this.product = parseInt(m[2], 16); this.ver = parseInt(m[1], 16); } }
  get ok() { return !!this.chr; }
  async connect() {
    this.state = 'connecting'; renderDevs();
    const gatt = await this.bt.gatt.connect();
    const svc = await gatt.getPrimaryService(0xffff);
    this.chr = await svc.getCharacteristic(0xff01);
    try { const n = await svc.getCharacteristic(0xff02); await n.startNotifications(); n.addEventListener('characteristicvaluechanged', e => this.onRx(new Uint8Array(e.target.value.buffer))); } catch (e) { log('bildirim: ' + e.message); }
    this.state = 'ok'; this.cmd(PR.q81(), 0x0a); this.cmd(PR.q63(), 0x0a);
    renderDevs(); updConn();
  }
  cmd(pl, fam = 0x0b) { if (this.chr) this.q.push({ pl, fam }); }
  streamSet(pl, key, fam = 0x0b) { if (!this.chr) return; if (key && key === this.lastKey && !this.stream) return; this.stream = { pl, key, fam }; }
  async write(b) { if (this.chr.writeValueWithoutResponse) await this.chr.writeValueWithoutResponse(b); else await this.chr.writeValue(b); }
  async pump() {
    if (this.busy || !this.chr) return;
    const now = performance.now(); if (now - this.lastSend < MIN_GAP) return;
    let it = this.q.shift(), isS = false; if (!it && this.stream) { it = this.stream; this.stream = null; isS = true; }
    if (!it) return;
    this.busy = true;
    try {
      this.seq = (this.seq + 1) & 255;
      const pk = packetize(it.pl, it.fam, this.seq, this.maxSeg);
      for (let i = 0; i < pk.length; i++) { if (i) await sleep(10); await this.write(pk[i]); }
      this.lastKey = isS ? it.key : '';
    } catch (e) {
      if (it.pl.length + 8 > 20 && this.maxSeg > 20) { this.maxSeg = 20; log('Paket boyutu 20 bayta düşürüldü (' + e.message + ')'); if (!isS) this.q.unshift(it); }
      else log('yazma hatası: ' + e.message);
    }
    this.busy = false; this.lastSend = performance.now();
  }
  onRx(d) {
    log('← ' + this.name.slice(-6) + ' ' + hex2(d));
    let bytes = [...d];
    if (d.includes(0x7b)) { try { const t = new TextDecoder().decode(d); const m = t.match(/"payload"\s*:\s*"([0-9a-fA-F]+)"/); if (m) bytes = m[1].match(/../g).map(x => parseInt(x, 16)); } catch (_) {} }
    this.rx = this.rx.concat(bytes).slice(-400);
    const b = this.rx, sum = (i, j) => { let s = 0; for (let k = i; k < j; k++) s = (s + b[k]) & 255; return s; };
    for (let i = 0; i + 14 <= b.length; i++) if (b[i] === 0x81 && sum(i, i + 13) === b[i + 13] && b[i + 1] > 0) {
      this.product = b[i + 1]; this.ver = b[i + 10]; this.powerOn = b[i + 2] === 0x23; S.on = this.powerOn; updPower();
      log(`Durum: ürün 0x${this.product.toString(16).toUpperCase()} · ${this.powerOn ? 'AÇIK' : 'KAPALI'} · mod 0x${b[i + 3].toString(16)} · sürüm ${this.ver}`);
      this.rx = []; renderDevs(); return;
    }
    for (let i = 1; i + 10 <= b.length; i++) if (b[i] === 0x63 && (b[i - 1] === 0 || b[i - 1] === 1) && sum(i - 1, i + 9) === b[i + 9]) {
      const st = { rgbw: b[i - 1] === 1, pts: (b[i + 1] << 8) | b[i + 2], seg: (b[i + 3] << 8) | b[i + 4], ic: b[i + 5], ord: b[i + 6], mP: b[i + 7], mS: b[i + 8] };
      if (st.pts > 0 && st.pts <= 2048) { this.strip = st; this.N = clamp(st.pts * Math.max(1, st.seg), 1, 2048); store.set('N_' + this.name, this.N); log(`Şerit: ${st.pts}×${st.seg} = ${this.N} LED · IC ${st.ic} · sıra ${st.ord}`); fillStripForm(this); }
      this.rx = []; renderDevs(); return;
    }
  }
}
const live = () => DEVS.filter(d => d.ok && d.inc);
const anyConn = () => live().length > 0;
const out = {
  cmd(pl, fam) { live().forEach(d => d.cmd(typeof pl === 'function' ? pl(d) : pl, fam)); },
  stream(pl, key) { live().forEach(d => d.streamSet(typeof pl === 'function' ? pl(d) : pl, key)); },
};
setInterval(() => { for (const d of DEVS) d.pump(); }, 6);
const refN = () => (live()[0] || DEVS[0] || { N: store.get('Nlast', 60) }).N;

async function addDevice(bt) {
  let d = DEVS.find(x => x.bt.id === bt.id); if (!d) { d = new Dev(bt); DEVS.push(d); }
  if (!d._lis) { d._lis = true; bt.addEventListener('gattserverdisconnected', async () => {
    d.chr = null; d.state = 'lost'; renderDevs(); updConn();
    if (!DEVS.includes(d)) return;
    for (let i = 0; i < 4 && !d.chr; i++) { await sleep(1000 + i * 800); try { await d.connect(); toast(d.name.slice(-6) + ' yeniden bağlandı', 'ok'); } catch (_) {} }
    if (!d.chr && DEVS.includes(d)) { d.state = 'idle'; renderDevs(); updConn(); toast('Bağlantı koptu', 'bad'); }
  }); }
  await d.connect();
  const known = store.get('known', []); if (!known.includes(bt.name)) store.set('known', [...known, bt.name].slice(-6));
  store.set('Nlast', d.N);
  toast((bt.name || 'LED') + ' bağlandı', 'ok');
  if (S.mode === 'none') { S.mode = 'idle'; setNow('Bağlı', d.name); }
}
async function connectNew() {
  if (!navigator.bluetooth) { modal({ title: 'Web Bluetooth yok', body: "Bu tarayıcı Bluetooth desteklemiyor. Android'de Chrome, bilgisayarda Chrome ya da Edge ile aç (iPhone'da Bluefy tarayıcısı).", cancel: null }); return; }
  try {
    const bt = await navigator.bluetooth.requestDevice({ filters: [{ namePrefix: 'LEDnet' }, { namePrefix: 'IOTB' }, { namePrefix: 'IOTWF' }], optionalServices: [0xffff, 0xfe00] });
    await addDevice(bt);
  } catch (e) { if (e.name !== 'NotFoundError') toast('Bağlanamadı: ' + e.message, 'bad'); }
}
async function autoConnect() {
  if (!opt.auto || !navigator.bluetooth || !navigator.bluetooth.getDevices) return;
  try {
    const list = (await navigator.bluetooth.getDevices()).filter(b => /^(LEDnet|IOTB|IOTWF)/i.test(b.name || ''));
    for (const bt of list) {
      try { await addDevice(bt); } catch (_) {
        if (bt.watchAdvertisements) { try { const ac = new AbortController(); bt.addEventListener('advertisementreceived', async () => { ac.abort(); try { await addDevice(bt); } catch (_) {} }, { once: true }); await bt.watchAdvertisements({ signal: ac.signal }); } catch (_) {} }
      }
    }
  } catch (_) {}
}

/* ================= ÇIKIŞ / AKTİVİTE YÖNETİMİ ================= */
let anim = null;          // aktif animasyon {tick(now,dt), stop()}
let wake = null;
async function keepAwake() { try { if (!wake && navigator.wakeLock) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => wake = null); } } catch (_) {} }
function relAwake() { if (anim || audio.on || timers.active()) return; try { wake && wake.release(); } catch (_) {} wake = null; }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && (anim || audio.on)) keepAwake(); });
function stopAnim() { musicOut = null; if (anim) { const a = anim; anim = null; a.stop && a.stop(); } relAwake(); }
function startAnim(a) { stopAnim(); stopAuto(); anim = a; keepAwake(); }
let lastT = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(100, now - lastT); lastT = now;
  audio.on && audio.tick(now);
  if (anim) anim.tick(now, dt);
}
requestAnimationFrame(frame);

/* tek renk çıkışı (stream) */
function sendSolid(c, keyPrefix = 's') {
  const [h, s, v] = rgb2hsv(c), V = Math.round(v * S.bri / 100);
  out.stream(PR.hsv(h, s, V), keyPrefix + Math.round(h) + ':' + Math.round(s) + ':' + V);
  preview.solid(scale(c, Math.max(.15, S.bri / 100)));
}
/* piksel çıkışı: fn(N) → [[r,g,b]...] (0..1) */
function sendPixels(fn0, key, mode = 1, spd = 100, dir = 1, asCmd = false) {
  const cache = {}, memo = {}, fn = N => memo[N] || (memo[N] = fn0(N));
  const build = d => { const N = d.N; if (!cache[N]) { const arr = fn(N), k = S.bri / 100, rgb = new Array(N * 3);
      for (let i = 0; i < N; i++) { const c = arr[i] || BLACK; rgb[i * 3] = Math.round(clamp(c[0], 0, 1) * k * 255); rgb[i * 3 + 1] = Math.round(clamp(c[1], 0, 1) * k * 255); rgb[i * 3 + 2] = Math.round(clamp(c[2], 0, 1) * k * 255); }
      cache[N] = PR.paint(rgb, N, mode, spd, dir); } return cache[N]; };
  if (asCmd) out.cmd(build); else out.stream(build, key);
  preview.pixels(fn(Math.min(refN(), 300)));
}

/* ================= ÖNİZLEME (şerit + küre) ================= */
const preview = {
  arr: [[1, 0, 0]], devLabel: null, lastAcc: 0,
  solid(c) { this.arr = [c]; this.devLabel = null; this.draw(); this.accent(c); },
  pixels(a) { this.arr = a; this.devLabel = null; this.draw(); let r = 0, g = 0, b = 0; a.forEach(c => { r += c[0]; g += c[1]; b += c[2]; }); const n = a.length || 1; this.accent([r / n, g / n, b / n]); },
  device(label) { this.devLabel = label; this.arr = null; this.draw(); },
  draw() {
    $$('.stripcv').forEach(cv => {
      const w = cv.clientWidth || 300, h = cv.height; if (cv.width !== w) cv.width = w;
      const x = cv.getContext('2d'); x.clearRect(0, 0, w, h);
      if (!S.on) { x.fillStyle = '#111'; x.fillRect(0, 0, w, h); return; }
      if (this.devLabel) { const t = performance.now() / 1000, g = x.createLinearGradient(0, 0, w, 0); for (let i = 0; i <= 6; i++) g.addColorStop(i / 6, `hsl(${(i * 60 + t * 40) % 360} 90% 55%)`); x.fillStyle = g; x.globalAlpha = .55; x.fillRect(0, 0, w, h); x.globalAlpha = 1; return; }
      const a = this.arr || [BLACK], n = a.length, pw = w / n;
      for (let i = 0; i < n; i++) { const c = a[i]; x.fillStyle = `rgb(${c.map(v => Math.round(clamp(v, 0, 1) * 255)).join(',')})`; x.fillRect(Math.floor(i * pw), 0, Math.ceil(pw) - (pw > 4 ? 1 : 0), h); }
    });
    if (this.devLabel) $('#orb').style.setProperty('--glow', 'rgba(255,255,255,.18)');
  },
  accent(c) {
    const now = performance.now(); if (now - this.lastAcc < 120) return; this.lastAcc = now;
    const css = c2hex(c); $('#orb').style.setProperty('--glow', css);
    if (!opt.acc) return;
    let [h, s, v] = rgb2hsv(c); if (v < 8) return;
    const [r, g, b] = hsv2rgb(h, Math.min(s, 90), Math.max(v, 92));
    const L = (0.299 * r + 0.587 * g + 0.114 * b);
    const root = document.documentElement.style;
    root.setProperty('--acc', `rgb(${r},${g},${b})`); root.setProperty('--acc-soft', `rgba(${r},${g},${b},.15)`); root.setProperty('--acc-tx', L > 165 ? '#111' : '#fff');
    paintSliders();
  }
};
function setNow(t, d) { S.label = t; S.desc = d || ''; $('#nowT').textContent = t; $('#nowD').textContent = d || ''; }

/* ================= GÜÇ / PARLAKLIK ================= */
function setPower(on) {
  S.on = on; out.cmd(PR.power(on)); updPower(); hap();
  if (!on) { stopAnim(); stopAuto(); }
  preview.draw();
}
function updPower() { ['#pwrBig', '#pwrLive', '#topPwr'].forEach(s => $(s).classList.toggle('on', S.on)); }
let briT = 0;
function setBri(v, from) {
  S.bri = clamp(v, 1, 100); store.set('bri', S.bri);
  $('#bri').value = $('#bri2').value = S.bri; $('#briVal').textContent = $('#briVal2').textContent = S.bri; paintSliders();
  clearTimeout(briT); briT = setTimeout(applyBri, 40);
}
function applyBri() {
  switch (S.mode) {
    case 'color': sendSolid(hsvC(S.h, S.s / 100)); break;
    case 'effect': out.stream(PR.effect(ef.cur, +$('#efSpd').value, S.bri), 'e' + ef.cur + ':' + S.bri); break;
    case 'fixed': out.stream(PR.bright(S.bri), 'b' + S.bri); break;
    case 'pattern': applyPattern(); break;
    case 'devmic': dmSend(); break;
    default: break; // animasyonlar zaten S.bri kullanır
  }
}

/* ================= NAVİGASYON ================= */
const PAGES = [
  { id: 'kontrol', t: 'Kontrol', i: 'color', m: 1 }, { id: 'efekt', t: 'Efektler', i: 'spark', m: 1 }, { id: 'piksel', t: 'Piksel', i: 'px', m: 1 },
  { id: 'muzik', t: 'Müzik', i: 'music', m: 1 }, { id: 'sahne', t: 'Sahneler', i: 'scene', m: 1 }, { id: 'oto', t: 'Otomasyon', i: 'clock' }, { id: 'ayar', t: 'Ayarlar', i: 'gear' },
];
const navBtn = (p, cls = '') => `<button data-nav="${p.id}" class="${cls}"><svg class="ic"><use href="#i-${p.i}"/></svg><span class="navlbl">${p.t}</span><span class="navlbl-long">${p.t}</span></button>`;
$('#sideNav').innerHTML = PAGES.map(p => navBtn(p)).join('');
$('#tabbar').innerHTML = PAGES.filter(p => p.m).map(p => `<button data-nav="${p.id}"><svg class="ic"><use href="#i-${p.i}"/></svg>${p.t}</button>`).join('');
function go(id) {
  $$('.page').forEach(p => p.classList.toggle('show', p.dataset.page === id));
  $$('[data-nav]').forEach(b => b.classList.toggle('sel', b.dataset.nav === id));
  $('#mAuto').classList.toggle('on', id === 'oto'); $('#mSet').classList.toggle('on', id === 'ayar');
  $('#pageTitle').textContent = PAGES.find(p => p.id === id).t; store.set('page', id);
  window.scrollTo({ top: 0 }); setTimeout(() => { preview.draw(); vizSize(); }, 30);
}
document.addEventListener('click', e => { const b = e.target.closest('[data-nav]'); if (b) { hap(); go(b.dataset.nav); } });
$('#mAuto').onclick = () => go('oto'); $('#mSet').onclick = () => go('ayar');

/* ================= SLIDER GÖRÜNÜMÜ ================= */
function paintSliders() { $$('input[type=range]').forEach(r => { const p = (r.value - r.min) / (r.max - r.min) * 100; r.style.setProperty('--p', p + '%'); }); }
document.addEventListener('input', e => { if (e.target.type === 'range') { const r = e.target; r.style.setProperty('--p', ((r.value - r.min) / (r.max - r.min) * 100) + '%'); } });
function bindOut(id, fmt = v => v) { const r = $('#' + id), o = $('#' + id + 'V'); if (!r || !o) return; const f = () => o.textContent = fmt(r.value); r.addEventListener('input', f); f(); }

/* ================= RENK SAYFASI ================= */
const W = $('#wheel'), wc = W.getContext('2d');
(function drawWheel() { const R = W.width / 2, img = wc.createImageData(W.width, W.height);
  for (let y = 0; y < W.height; y++) for (let x = 0; x < W.width; x++) { const dx = x - R, dy = y - R, d = Math.hypot(dx, dy), i = (y * W.width + x) * 4;
    if (d > R) { img.data[i + 3] = 0; continue; } const h = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360, [r, g, b] = hsv2rgb(h, d / R * 100, 100);
    img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = d > R - 1.5 ? (R - d) / 1.5 * 255 : 255; }
  wc.putImageData(img, 0, 0); })();
function placeKnob() { const a = S.h * Math.PI / 180, r = S.s / 100 * 50; const k = $('#knob'); k.style.left = (50 + Math.cos(a) * r) + '%'; k.style.top = (50 + Math.sin(a) * r) + '%'; k.style.background = c2hex(hsvC(S.h, S.s / 100)); }
function syncColorUI() { $('#sat').value = Math.round(S.s); $('#satVal').textContent = Math.round(S.s); const hx = c2hex(hsvC(S.h, S.s / 100)); $('#pick').value = hx; $('#hexIn').value = hx.toUpperCase(); placeKnob(); paintSliders(); }
function setColor(h, s, silent) {
  S.h = (h + 360) % 360; S.s = clamp(s, 0, 100); store.set('h', S.h); store.set('s', S.s);
  if (!silent) { stopAnim(); stopAuto(); S.mode = 'color'; if (!S.on) { S.on = true; out.cmd(PR.power(true)); updPower(); } sendSolid(hsvC(S.h, S.s / 100)); setNow('Sabit renk', c2hex(hsvC(S.h, S.s / 100)).toUpperCase()); }
  syncColorUI(); markSwatches();
}
let wDown = false;
const wheelPick = e => { const rc = W.getBoundingClientRect(), x = (e.clientX - rc.left) / rc.width * 2 - 1, y = (e.clientY - rc.top) / rc.height * 2 - 1; setColor(Math.atan2(y, x) * 180 / Math.PI, Math.min(1, Math.hypot(x, y)) * 100); };
W.addEventListener('pointerdown', e => { wDown = true; W.setPointerCapture(e.pointerId); wheelPick(e); });
W.addEventListener('pointermove', e => { if (wDown) wheelPick(e); });
W.addEventListener('pointerup', () => { wDown = false; hap(); });
$('#sat').addEventListener('input', e => setColor(S.h, +e.target.value));
$('#pick').addEventListener('input', e => { const [h, s] = rgb2hsv(hex2c(e.target.value)); setColor(h, s); });
$('#hexIn').addEventListener('change', e => { const v = e.target.value.trim(); if (/^#?[0-9a-f]{6}$/i.test(v)) { const [h, s] = rgb2hsv(hex2c(v[0] === '#' ? v : '#' + v)); setColor(h, s); } else toast('Geçersiz renk kodu', 'bad'); });
const SW = [[0, 100], [12, 100], [28, 100], [45, 100], [58, 100], [90, 100], [125, 100], [160, 100], [185, 100], [205, 100], [232, 100], [262, 100], [285, 100], [305, 100], [325, 100], [345, 100]];
function mkSw(el, fn, withW = false) { el.innerHTML = SW.map(([h, s]) => `<button data-h="${h}" data-s="${s}" style="background:${c2hex(hsvC(h, s / 100))}" aria-label="Renk ${h}"></button>`).join('') + (withW ? `<button data-h="0" data-s="0" style="background:#fff" aria-label="Beyaz"></button>` : '');
  el.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; hap(); el.querySelectorAll('button').forEach(x => x.classList.toggle('sel', x === b)); fn(+b.dataset.h, +b.dataset.s); }); }
mkSw($('#swMain'), (h, s) => setColor(h, s));
mkSw($('#swLive'), (h, s) => setColor(h, s), true);
function markSwatches() { ['#swMain', '#swLive'].forEach(s => $$(s + ' button').forEach(b => b.classList.toggle('sel', Math.abs(+b.dataset.h - S.h) < 1 && Math.abs(+b.dataset.s - S.s) < 1))); }
const WHITES = [['Sıcak', '#ffb46b'], ['Doğal', '#ffe0bf'], ['Soğuk', '#f4f6ff']];
$('#whites').innerHTML = WHITES.map(([n, c]) => `<button data-c="${c}" style="background:${c}">${n}</button>`).join('');
$('#whites').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const [h, s] = rgb2hsv(hex2c(b.dataset.c)); setColor(h, s); });

/* ================= EFEKTLER ================= */
const ef = { type: 'dyn', cur: store.get('efCur', 1), favs: new Set(store.get('favs', [])), timer: null };
function renderEf() {
  const n = ef.type === 'dyn' ? 100 : 10, active = S.mode === 'effect' || S.mode === 'fixed';
  $('#efGrid').innerHTML = Array.from({ length: n }, (_, i) => i + 1).map(i => `<button data-i="${i}" class="${active && i === ef.cur ? 'sel' : ''}">${i}${ef.type === 'dyn' && ef.favs.has(i) ? '<span class="st">★</span>' : ''}</button>`).join('');
  $('#efFavBtn').classList.toggle('on', ef.type === 'dyn' && ef.favs.has(ef.cur));
}
$('#efType').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; ef.type = b.dataset.v; $$('#efType button').forEach(x => x.classList.toggle('sel', x === b)); $('#fixOpts').style.display = ef.type === 'fix' ? 'block' : 'none'; ef.cur = 1; renderEf(); });
function playEf(i) {
  stopAnim();
  ef.cur = i; store.set('efCur', i); if (!S.on) { S.on = true; out.cmd(PR.power(true)); updPower(); }
  if (ef.type === 'dyn') { S.mode = 'effect'; out.cmd(PR.effect(i, +$('#efSpd').value, S.bri)); setNow('Efekt ' + i, 'Kontrolcü efekti'); }
  else { S.mode = 'fixed'; out.cmd(PR.fixed(i, hex2rgb($('#fxFg').value), hex2rgb($('#fxBg').value), +$('#efSpd').value, $('#fxDir').checked)); setNow('Sabit desen ' + i, 'Ön/arka renkli'); }
  $('#efNow').textContent = (ef.type === 'dyn' ? 'Efekt ' : 'Sabit desen ') + i; preview.device('Efekt ' + i); renderEf();
}
$('#efGrid').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; hap(); stopAuto(); playEf(+b.dataset.i); });
$('#efSpd').addEventListener('input', e => { if (S.mode === 'effect') out.stream(PR.effect(ef.cur, +e.target.value, S.bri), 'e' + ef.cur + ':' + e.target.value); else if (S.mode === 'fixed') out.stream(PR.fixed(ef.cur, hex2rgb($('#fxFg').value), hex2rgb($('#fxBg').value), +e.target.value, $('#fxDir').checked), 'f' + e.target.value); });
['#fxFg', '#fxBg', '#fxDir'].forEach(s => $(s).addEventListener('input', () => { if (S.mode === 'fixed') out.stream(PR.fixed(ef.cur, hex2rgb($('#fxFg').value), hex2rgb($('#fxBg').value), +$('#efSpd').value, $('#fxDir').checked), 'f' + Date.now()); }));
const efMax = () => ef.type === 'dyn' ? 100 : 10;
function stopAuto() { if (ef.timer) { clearInterval(ef.timer); ef.timer = null; } $('#autoBtn').innerHTML = '<svg class="ic sm"><use href="#i-play"/></svg>Başlat'; $('#autoBtn').classList.remove('on'); }
function startAuto() {
  stopAnim(); if (ef.type !== 'dyn') $('#efType button').click();
  const step = () => { let list = $('#autoFav').checked && ef.favs.size ? [...ef.favs].sort((a, b) => a - b) : Array.from({ length: 100 }, (_, i) => i + 1);
    let nx; if ($('#autoRnd').checked) { do { nx = list[Math.floor(Math.random() * list.length)]; } while (list.length > 1 && nx === ef.cur); } else { const i = list.indexOf(ef.cur); nx = list[(i + 1) % list.length]; } playEf(nx); };
  step(); ef.timer = setInterval(step, +$('#autoT').value * 1000);
  $('#autoBtn').innerHTML = '<svg class="ic sm"><use href="#i-stop"/></svg>Durdur'; $('#autoBtn').classList.add('on');
}
$('#autoT').addEventListener('change', () => { if (ef.timer) { stopAuto(); startAuto(); } });
bindOut('efSpd'); bindOut('autoT', v => v + ' sn');

/* ================= PİKSEL: CANLI EFEKTLER ================= */
const pxHue = () => store.get('pxHue', 0);
const PXFX = [
  { n: 'Kayan gökkuşağı', d: 'Tüm şeritte akan spektrum', pv: 'linear-gradient(90deg,red,#ff0,lime,cyan,blue,#f0f,red)', f: (t, N) => Array.from({ length: N }, (_, i) => hsvC(i / N * 360 + t * 70)) },
  { n: 'Kuyruklu yıldız', d: 'Parlak baş, sönen kuyruk', pv: 'linear-gradient(90deg,#000,#000 40%,var(--c) 90%,#fff)', f: (t, N) => { const p = (t * N * 0.45) % N, c = hsvC(pxHue()); return Array.from({ length: N }, (_, i) => { let d = p - i; if (d < 0) d += N; return d < 1 ? [1, 1, 1] : scale(c, Math.exp(-d / (N * 0.12))); }); } },
  { n: 'KITT tarayıcı', d: 'İleri geri kayan ışık', pv: 'linear-gradient(90deg,#000,#300,#f00,#300,#000)', f: (t, N) => { const p = (Math.sin(t * 2.2) + 1) / 2 * (N - 1), c = hsvC(pxHue()); return Array.from({ length: N }, (_, i) => scale(c, Math.max(0, 1 - Math.abs(i - p) / Math.max(2, N * 0.07)) ** 1.6)); } },
  { n: 'Polis · yarım çakar', d: 'Sol kırmızı, sağ mavi üçlü flaş', pv: 'linear-gradient(90deg,#f00 50%,#03f 50%)', f: (t, N) => { const T = (t * 1000 / 1.6) % 1200, ph = T < 600 ? 0 : 1, k = T % 600, on = k < 300 && (k % 100) < 55; return Array.from({ length: N }, (_, i) => { const left = i < N / 2; return on && ((ph === 0 && left) || (ph === 1 && !left)) ? (left ? [1, 0, 0] : [0, .08, 1]) : BLACK; }); } },
  { n: 'Polis · yürüyen', d: 'Kırmızı-mavi bloklar kayar + flaş', pv: 'repeating-linear-gradient(90deg,#f00 0 14px,#03f 14px 28px)', f: (t, N) => { const off = Math.floor(t * 18), blk = Math.max(2, Math.round(N / 10)), strobe = (t * 6 % 1) < .5; return Array.from({ length: N }, (_, i) => { const b = Math.floor((i + off) / blk) % 2; return strobe ? (b ? [0, .08, 1] : [1, 0, 0]) : scale(b ? [0, .08, 1] : [1, 0, 0], .15); }); } },
  { n: 'Yıldızlar', d: 'Rastgele parıldayan noktalar', pv: 'radial-gradient(circle at 20% 50%,#fff 2px,transparent 3px),radial-gradient(circle at 70% 50%,#9cf 2px,transparent 3px),#012', st: true, f: (t, N, st) => { if (!st.v || st.v.length !== N) { st.v = new Float32Array(N); st.h = new Float32Array(N); } const base = [0.01, 0.015, 0.06];
      return Array.from({ length: N }, (_, i) => { st.v[i] *= 0.9; if (Math.random() < 0.015) { st.v[i] = 1; st.h[i] = Math.random() < .7 ? -1 : Math.random() * 360; } const c = st.h[i] < 0 ? [1, 1, 1] : hsvC(st.h[i], .5); return mix(base, c, st.v[i]); }); } },
  { n: 'Ateş', d: 'Gerçekçi alev simülasyonu', pv: 'linear-gradient(90deg,#300,#f20,#f90,#ff6)', st: true, f: (t, N, st) => { if (!st.heat || st.heat.length !== N) st.heat = new Float32Array(N); const H = st.heat;
      for (let i = 0; i < N; i++) H[i] = Math.max(0, H[i] - Math.random() * 0.06); for (let i = N - 1; i >= 2; i--) H[i] = (H[i - 1] + H[i - 2] * 2) / 3; if (Math.random() < .6) { const y = Math.floor(Math.random() * Math.min(7, N)); H[y] = Math.min(1, H[y] + .5 + Math.random() * .4); }
      return Array.from({ length: N }, (_, i) => { const h = H[i]; return h < .33 ? [h * 3, 0, 0] : h < .66 ? [1, (h - .33) * 3, 0] : [1, 1, (h - .66) * 3]; }); } },
  { n: 'Renk dolumu', d: 'Şerit renk renk dolar', pv: 'linear-gradient(90deg,#f00 50%,#0f0 50%)', f: (t, N) => { const cyc = t * 0.4, k = Math.floor(cyc), p = (cyc - k) * N, a = hsvC(k * 67), b = hsvC((k - 1) * 67); return Array.from({ length: N }, (_, i) => i < p ? a : b); } },
  { n: 'Okyanus dalgası', d: 'Mavi-turkuaz dalgalar', pv: 'linear-gradient(90deg,#036,#0cf,#036,#0cf)', f: (t, N) => Array.from({ length: N }, (_, i) => { const w = (Math.sin(i / N * 12 - t * 2) + Math.sin(i / N * 5 + t * 1.3)) / 4 + .5; return mix([0, .05, .4], [0, .9, 1], w); }) },
  { n: 'Tiyatro', d: 'Klasik yürüyen noktalar', pv: 'repeating-linear-gradient(90deg,#ff0 0 6px,#000 6px 18px)', f: (t, N) => { const o = Math.floor(t * 10) % 3; return Array.from({ length: N }, (_, i) => (i + o) % 3 === 0 ? hsvC(i / N * 360 + t * 30) : BLACK); } },
  { n: 'Ortadan nabız', d: 'Merkezden yayılan halkalar', pv: 'radial-gradient(circle,#f0f,#000 60%)', f: (t, N) => { const c = hsvC(pxHue()), r = (t * 0.8 % 1) * N / 2; return Array.from({ length: N }, (_, i) => { const d = Math.abs(i - N / 2); return scale(c, Math.max(0, 1 - Math.abs(d - r) / Math.max(2, N * 0.06))); }); } },
  { n: 'Meteor yağmuru', d: 'Rastgele kayan meteorlar', pv: 'linear-gradient(90deg,#000,#36f,#fff,#000,#f6c,#fff)', st: true, f: (t, N, st) => { st.m = st.m || []; if (Math.random() < .04) st.m.push({ p: 0, v: .3 + Math.random() * .6, h: Math.random() * 360 }); st.m.forEach(m => m.p += m.v); st.m = st.m.filter(m => m.p < N + 12);
      const a = Array.from({ length: N }, () => [0, 0, 0]); st.m.forEach(m => { for (let k = 0; k < 10; k++) { const i = Math.floor(m.p - k); if (i >= 0 && i < N) { const c = k === 0 ? [1, 1, 1] : scale(hsvC(m.h), Math.exp(-k / 3)); a[i] = a[i].map((x, j) => Math.min(1, x + c[j])); } } }); return a; } },
  { n: 'Yarı yarıya geçiş', d: 'İki renk ortada buluşur', pv: 'linear-gradient(90deg,#f05,#50f)', f: (t, N) => { const a = hsvC(pxHue() + t * 20), b = hsvC(pxHue() + 180 + t * 20); return Array.from({ length: N }, (_, i) => mix(a, b, ease(i / (N - 1 || 1)))); } },
  { n: 'Gökkuşağı nefes', d: 'Spektrum yavaşça nefes alır', pv: 'linear-gradient(90deg,#600,#660,#060,#066,#006)', f: (t, N) => { const k = .15 + .85 * ease((Math.sin(t * 1.5) + 1) / 2); return Array.from({ length: N }, (_, i) => scale(hsvC(i / N * 360), k)); } },
];
const px = { cur: null, st: {}, t: 0, last: 0, n: 0 };
$('#pxTiles').innerHTML = PXFX.map((f, i) => `<button class="tile" data-i="${i}"><span class="pv" style="background:${f.pv.replace('var(--c)', c2hex(hsvC(pxHue())))}"></span><b>${f.n}</b><small>${f.d}</small></button>`).join('');
$('#pxTiles').addEventListener('click', e => { const b = e.target.closest('.tile'); if (b) { hap(); startPx(+b.dataset.i); } });
function startPx(i) {
  const fx = PXFX[i]; px.cur = i; px.st = {}; px.t = 0; px.last = 0;
  if (!S.on) { S.on = true; out.cmd(PR.power(true)); updPower(); }
  startAnim({ tick(now, dt) { px.t += dt / 1000 * (+$('#pxSpd').value / 50) * tempoK(); const fps = +$('#pxFps').value; if (now - px.last < 1000 / fps) return; px.last = now; px.n++;
      const cache = {}; sendPixels(N => cache[N] || (cache[N] = fx.f(px.t, N, px.st[N] || (px.st[N] = {}))), 'px' + px.n); },
    stop() { px.cur = null; markPx(); } });
  S.mode = 'pixel'; setNow(fx.n, 'Piksel efekti'); markPx();
}
function markPx() { $$('#pxTiles .tile').forEach(t => t.classList.toggle('sel', +t.dataset.i === px.cur)); }
mkSw($('#swPx'), h => { store.set('pxHue', h); $$('#pxTiles .tile').forEach((t, i) => { if (PXFX[i].pv.includes('var(--c)')) t.querySelector('.pv').style.background = PXFX[i].pv.replace('var(--c)', c2hex(hsvC(h))); }); });
$('#pxTab').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; $$('#pxTab button').forEach(x => x.classList.toggle('sel', x === b)); $('#pxLiveBox').style.display = b.dataset.v === 'live' ? '' : 'none'; $('#pxPatBox').style.display = b.dataset.v === 'pat' ? '' : 'none'; });
bindOut('pxSpd'); bindOut('pxFps');

/* ================= PİKSEL: DESEN STÜDYOSU ================= */
const pat = store.get('pat', { stops: ['#ff0000', '#0033ff'], style: 'grad', rep: 2, gap: 3, mode: 2, spd: 60, dir: 0 });
const PAT_PRE = [
  ['Gökkuşağı', { stops: ['#ff0000', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#ff00ff'], style: 'grad', rep: 1 }],
  ['Polis', { stops: ['#ff0000', '#0022ff'], style: 'block', rep: 3 }],
  ['Türk bayrağı', { stops: ['#ff0000', '#ffffff'], style: 'block', rep: 4 }],
  ['Gün batımı', { stops: ['#ff6a00', '#ff0050', '#8a00ff'], style: 'grad', rep: 1 }],
  ['Okyanus', { stops: ['#001aff', '#00e1ff', '#00ff9d'], style: 'grad', rep: 2 }],
  ['Yılbaşı', { stops: ['#ff0000', '#00ff22', '#ffffff'], style: 'dots', rep: 1, gap: 3 }],
  ['Neon', { stops: ['#ff00aa', '#00eaff'], style: 'grad', rep: 3 }],
  ['Ateş', { stops: ['#ff0000', '#ff5a00', '#ffb000'], style: 'grad', rep: 2 }],
  ['Takım (sarı-lacivert)', { stops: ['#ffd400', '#001a80'], style: 'block', rep: 3 }],
  ['Takım (sarı-kırmızı)', { stops: ['#ffcc00', '#ff0000'], style: 'block', rep: 3 }],
  ['Takım (siyah-beyaz)', { stops: ['#ffffff', '#000000'], style: 'block', rep: 3 }],
];
$('#patPresets').innerHTML = PAT_PRE.map(([n], i) => `<button class="chip" data-i="${i}">${esc(n)}</button>`).join('');
$('#patPresets').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; Object.assign(pat, PAT_PRE[+b.dataset.i][1]); syncPatUI(); patChanged(true); });
function stopsEditor(el, arr, onCh, max = 6) {
  const draw = () => { el.innerHTML = arr.map((c, i) => `<div class="stop"><input type="color" value="${c}" data-i="${i}" aria-label="Renk ${i + 1}">${arr.length > 1 ? `<button data-del="${i}" aria-label="Sil"><svg class="ic sm"><use href="#i-x"/></svg></button>` : ''}</div>`).join('') + (arr.length < max ? `<button class="addstop" data-add aria-label="Renk ekle"><svg class="ic"><use href="#i-plus"/></svg></button>` : ''); };
  el.addEventListener('input', e => { const i = e.target.dataset.i; if (i !== undefined) { arr[+i] = e.target.value; onCh(); } });
  el.addEventListener('click', e => { const d = e.target.closest('[data-del]'), a = e.target.closest('[data-add]');
    if (d) { arr.splice(+d.dataset.del, 1); draw(); onCh(); } if (a) { arr.push(c2hex(hsvC(Math.random() * 360))); draw(); onCh(); } });
  draw(); return draw;
}
let drawStops = stopsEditor($('#stops'), pat.stops, () => patChanged());
function patColors(N) {
  const cs = pat.stops.map(hex2c), n = cs.length;
  return Array.from({ length: N }, (_, i) => {
    const pos = (i / N * pat.rep) % 1;
    if (pat.style === 'grad') return pal(cs, pos * n);
    if (pat.style === 'block') return cs[Math.floor(pos * n) % n];
    return i % pat.gap === 0 ? cs[Math.floor(i / pat.gap) % n] : BLACK;
  });
}
function applyPattern(asCmd = true) { stopAnim(); S.mode = 'pattern'; if (!S.on) { S.on = true; out.cmd(PR.power(true)); updPower(); } sendPixels(patColors, 'pat' + Date.now(), pat.mode, pat.spd, pat.dir ? 0 : 1, asCmd); setNow('Piksel deseni', ['', 'Sabit', 'Akan', 'Strobe', 'Zıplama', 'Nefes'][pat.mode]); }
let patT = 0;
function patChanged(force) { store.set('pat', pat); preview.pixels(patColors(Math.min(refN(), 300))); if (force || ($('#patLive').checked && S.mode === 'pattern')) { clearTimeout(patT); patT = setTimeout(() => applyPattern(), 150); } }
function syncPatUI() {
  const old = $('#stops'), nw = document.createElement('div'); nw.className = 'stops'; nw.id = 'stops'; old.replaceWith(nw); drawStops = stopsEditor(nw, pat.stops, () => patChanged());
  $$('#patStyle button').forEach(b => b.classList.toggle('sel', b.dataset.v === pat.style)); $$('#patMode button').forEach(b => b.classList.toggle('sel', +b.dataset.v === pat.mode));
  $('#patRep').value = pat.rep; $('#patGap').value = pat.gap; $('#patSpd').value = pat.spd; $('#patDir').checked = !!pat.dir;
  ['patRep', 'patGap', 'patSpd'].forEach(id => $('#' + id + 'V').textContent = $('#' + id).value); paintSliders();
}
const segBind = (sel, fn) => $(sel).addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; $$(sel + ' button').forEach(x => x.classList.toggle('sel', x === b)); fn(b.dataset.v); });
segBind('#patStyle', v => { pat.style = v; patChanged(); }); segBind('#patMode', v => { pat.mode = +v; patChanged(); });
['patRep', 'patGap', 'patSpd'].forEach(id => { bindOut(id); $('#' + id).addEventListener('input', e => { pat[{ patRep: 'rep', patGap: 'gap', patSpd: 'spd' }[id]] = +e.target.value; patChanged(); }); });
$('#patDir').addEventListener('change', e => { pat.dir = e.target.checked ? 1 : 0; patChanged(); });

/* ================= SES MOTORU ================= */
const audio = {
  on: false, src: 'mic', ctx: null, an: null, stream: null, buf: null, fbuf: null,
  lvl: 0, bass: 0, avg: 0, thr: 0, beat: false, lastBeat: 0, onsets: [], bpm: 0, bpmConf: 0, period: 0, nextBeat: 0, predicted: false,
  slow: 0, breakT: 0, lastDrop: 0, dropUntil: 0, spec: new Float32Array(24), prevBass: 0,
  async start(src) {
    this.src = src;
    try {
      if (src === 'sys') {
        if (!navigator.mediaDevices.getDisplayMedia) throw new Error('Bu cihazda sistem sesi yakalanamıyor');
        this.stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, systemAudio: 'include' });
        this.stream.getVideoTracks().forEach(t => t.stop());
        if (!this.stream.getAudioTracks().length) { this.stream = null; throw new Error('Ses paylaşılmadı — "Sesi de paylaş" kutusunu işaretle'); }
        this.stream.getAudioTracks()[0].addEventListener('ended', () => this.stop());
      } else this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.an = this.ctx.createAnalyser(); this.an.fftSize = 2048; this.an.smoothingTimeConstant = 0;
      this.ctx.createMediaStreamSource(this.stream).connect(this.an);
      this.buf = new Uint8Array(this.an.frequencyBinCount);
      Object.assign(this, { on: true, avg: 0, onsets: [], bpm: 0, slow: 0, breakT: 0 }); keepAwake(); updMusUI(); return true;
    } catch (e) { toast(e.message || 'Mikrofon izni gerekli', 'bad'); return false; }
  },
  stop() { this.on = false; try { this.stream && this.stream.getTracks().forEach(t => t.stop()); } catch (_) {} try { this.ctx && this.ctx.close(); } catch (_) {} this.stream = this.ctx = null; musicOut = null; updMusUI(); relAwake(); },
  band(lo, hi) { const hz = this.ctx.sampleRate / this.an.fftSize, a = Math.max(1, Math.floor(lo / hz)), b = Math.min(this.buf.length - 1, Math.ceil(hi / hz)); let s = 0; for (let i = a; i <= b; i++) s += this.buf[i] * this.buf[i]; return Math.sqrt(s / (b - a + 1)) / 255; },
  tick(now) {
    this.an.getByteFrequencyData(this.buf);
    const sens = +$('#mSens').value;
    const e = this.band(40, 160); this.bass = e;
    let tot = 0; for (let i = 2; i < 300; i++) tot += this.buf[i]; this.lvl = Math.min(1, tot / (298 * 255) * (1 + sens / 30));
    // spektrum (log ölçek 24 bant)
    const hz = this.ctx.sampleRate / this.an.fftSize;
    for (let k = 0; k < 24; k++) { const lo = 40 * Math.pow(400, k / 24), hi = 40 * Math.pow(400, (k + 1) / 24); const v = this.band(lo, Math.max(hi, lo + hz)); this.spec[k] = this.spec[k] * .6 + v * .4; }
    // vuruş
    this.avg = this.avg === 0 ? e : this.avg * 0.985 + e * 0.015;
    this.thr = Math.max(this.avg * (1.9 - sens / 100 * 0.85), 0.08);
    const flux = e - this.prevBass; this.prevBass = e;
    this.beat = e > this.thr && flux > 0 && now - this.lastBeat > 110;
    if (this.beat) { this.lastBeat = now; this.onsets.push(now); this.onsets = this.onsets.filter(t => now - t < 8000); }
    // BPM (saniyede bir)
    if (!this._bt || now - this._bt > 1000) { this._bt = now; this.estBpm(); }
    this.predicted = false;
    if (this.bpm && this.bpmConf > .25) { if (this.beat && Math.abs(now - this.nextBeat) < this.period * .35) this.nextBeat = now + this.period; if (now >= this.nextBeat) { this.predicted = true; this.nextBeat += this.period; if (now - this.nextBeat > this.period) this.nextBeat = now + this.period; } }
    // drop
    this.slow = this.slow ? this.slow * 0.997 + e * 0.003 : e;
    const shortE = (this._se = (this._se || e) * 0.8 + e * 0.2);
    if (shortE < this.slow * 0.6) this.breakT += 16; else if (shortE > this.slow * 0.9) this.breakT = Math.max(0, this.breakT - 4);
    if ($('#mDrop').checked && this.breakT > 1800 && shortE > this.slow * 1.5 && now - this.lastDrop > 8000) { this.lastDrop = now; this.dropUntil = now + 1400; this.breakT = 0; toast('💥 Drop!'); }
    drawViz(); updBeatUI(now);
    if (musicOut) musicOut(now);
  },
  estBpm() {
    const o = this.onsets; if (o.length < 6) { this.bpm = 0; this.bpmConf = 0; return; }
    const hist = new Float32Array(181);
    for (let i = 0; i < o.length; i++) for (let j = i + 1; j < o.length && o[j] - o[i] < 2100; j++) {
      let b = 60000 / (o[j] - o[i]); while (b < 70) b *= 2; while (b > 180) b /= 2;
      for (let k = -2; k <= 2; k++) { const x = Math.round(b) + k; if (x >= 70 && x <= 180) hist[x] += Math.exp(-k * k / 2); }
    }
    let best = 0, bi = 0, sum = 0; for (let x = 70; x <= 180; x++) { sum += hist[x]; if (hist[x] > best) { best = hist[x]; bi = x; } }
    const conf = sum ? best / sum * 10 : 0;
    this.bpm = this.bpm ? Math.round(this.bpm * .6 + bi * .4) : bi; this.bpmConf = Math.min(1, conf); this.period = 60000 / this.bpm;
    if (!this.nextBeat || this.nextBeat < performance.now() - 2000) this.nextBeat = this.lastBeat + this.period;
  }
};
const tempoK = () => (audio.on && $('#mLock').checked && audio.bpm) ? audio.bpm / 120 : 1;
function updBeatUI(now) {
  const hit = audio.beat || audio.predicted || now - audio.lastBeat < 90; $('#beatDot').classList.toggle('hit', hit);
  $('#bpmV').textContent = audio.bpm ? audio.bpm : '—';
  $('#mLvl').style.width = Math.min(100, audio.bass * 100) + '%'; $('#mThr').style.left = Math.min(100, audio.thr * 100) + '%';
}
let vizCtx = null;
function vizSize() { const v = $('#viz'); if (!v) return; const w = v.clientWidth; if (w && v.width !== w * 2) { v.width = w * 2; v.height = 240; } vizCtx = v.getContext('2d'); }
window.addEventListener('resize', () => { vizSize(); preview.draw(); });
function drawViz() {
  if (!vizCtx || !$('[data-page=muzik]').classList.contains('show')) return;
  const v = $('#viz'), x = vizCtx, w = v.width, h = v.height; x.clearRect(0, 0, w, h);
  const n = 24, bw = w / n; const acc = getComputedStyle(document.documentElement).getPropertyValue('--acc');
  for (let i = 0; i < n; i++) { const val = Math.min(1, audio.spec[i] * 1.6), bh = val * (h - 10); x.fillStyle = acc; x.globalAlpha = .35 + val * .65; x.beginPath(); x.roundRect ? x.roundRect(i * bw + 3, h - bh, bw - 6, bh, 6) : x.rect(i * bw + 3, h - bh, bw - 6, bh); x.fill(); }
  x.globalAlpha = 1;
}

/* ================= MÜZİK MODLARI ================= */
let musicOut = null; const mus = { env: 0, hue: 0, strobe: 0, specHue: 0, ripples: [], mode: store.get('musMode', 'beat') };
const musColor = () => mus.hue < 0 ? [1, 1, 1] : hsvC(mus.hue);
const MUSM = [
  { id: 'beat', n: 'Vuruş flaşı', d: 'Basta tam yanar, yumuşak söner', px: false },
  { id: 'level', n: 'Ses seviyesi', d: 'Parlaklık sesi takip eder', px: false },
  { id: 'strobe', n: 'Strobe', d: 'Vuruşta keskin aç-kapa', px: false },
  { id: 'spec', n: 'Frekans → renk', d: 'Bas kırmızı, tiz mavi', px: false },
  { id: 'tempo', n: 'Tempo nabzı', d: 'BPM\'e kilitli düzenli atım', px: false },
  { id: 'vuc', n: 'VU metre · ortadan', d: 'Merkezden iki yana dolar', px: true },
  { id: 'vul', n: 'VU metre · soldan', d: 'Yeşil-sarı-kırmızı çubuk', px: true },
  { id: 'specx', n: 'Spektrum şeridi', d: 'Frekanslar şeride yayılır', px: true },
  { id: 'ripple', n: 'Vuruş dalgası', d: 'Her vuruşta ortadan dalga', px: true },
  { id: 'police', n: 'Polis + müzik', d: 'Vuruşta kırmızı/mavi yarım flaş', px: true },
];
$('#musModes').innerHTML = MUSM.map(m => `<button class="tile" data-m="${m.id}"><b>${m.n}</b><small>${m.d}${m.px ? ' · piksel' : ''}</small></button>`).join('');
$('#musModes').addEventListener('click', e => { const b = e.target.closest('.tile'); if (!b) return; hap(); mus.mode = b.dataset.m; store.set('musMode', mus.mode); markMus(); if (audio.on) startMusicOut(); });
function markMus() { $$('#musModes .tile').forEach(t => t.classList.toggle('sel', t.dataset.m === mus.mode)); }
mkSw($('#swMus'), (h, s) => { mus.hue = s === 0 ? -1 : h; }, true);
function startMusicOut() {
  stopAnim(); stopAuto(); S.mode = 'music'; if (!S.on) { S.on = true; out.cmd(PR.power(true)); updPower(); }
  const m = MUSM.find(x => x.id === mus.mode); setNow(m.n, 'Müzik modu'); let lastPx = 0, n = 0;
  musicOut = now => {
    const dec = +$('#mDec').value, floor = +$('#mFloor').value / 100, rain = $('#mRain').checked;
    const hit = audio.beat || (mus.mode === 'tempo' && audio.predicted); if (audio.beat) mus.latch = true;
    if (hit && rain) mus.hue = mus.hue < 0 ? 0 : (mus.hue + 47) % 360;
    // drop overlay
    if (now < audio.dropUntil) { const on = Math.floor(now / 55) % 2 === 0; sendSolid(on ? (Math.floor(now / 220) % 2 ? [1, 1, 1] : hsvC(now / 4)) : BLACK, 'd' + Math.floor(now / 55)); return; }
    const decay = 0.97 - dec / 100 * 0.27;
    const solid = lvl => sendSolid(scale(musColor(), floor + (1 - floor) * clamp(lvl, 0, 1)), 'm');
    switch (mus.mode) {
      case 'beat': if (audio.beat) mus.env = 1; mus.env *= decay; return solid(mus.env);
      case 'level': mus.env = audio.lvl > mus.env ? audio.lvl : mus.env * (0.96 - dec / 100 * 0.2); return solid(mus.env);
      case 'strobe': if (audio.beat) mus.strobe = now; return solid(now - mus.strobe < 40 + (100 - dec) ? 1 : 0);
      case 'tempo': if (audio.predicted || (!audio.bpm && audio.beat)) mus.env = 1; mus.env *= decay; return solid(mus.env);
      case 'spec': { const lo = audio.band(40, 250), mi = audio.band(250, 2000), hi = audio.band(2000, 8000), s = lo + mi + hi + 1e-6; mus.specHue += ((mi * 120 + hi * 230) / s - mus.specHue) * .15;
        const f = Math.min(1, (lo + mi + hi) / 1.2 * (1 + +$('#mSens').value / 40)); mus.env = f > mus.env ? f : mus.env * (0.95 - dec / 100 * .2);
        return sendSolid(scale(hsvC(mus.specHue), floor + (1 - floor) * mus.env), 'm'); }
    }
    // piksel modları
    if (now - lastPx < 1000 / +$('#pxFps').value) return; lastPx = now; n++;
    mus.env = audio.lvl > mus.env ? audio.lvl : mus.env * (0.93 - dec / 100 * 0.2);
    const bt = mus.latch; mus.latch = false;
    if (bt) mus.ripples.push({ t: now, h: mus.hue < 0 ? Math.random() * 360 : mus.hue }); mus.ripples = mus.ripples.filter(r => now - r.t < 1500);
    if (bt) { mus.pside = !mus.pside; mus.penv = 1; } else mus.penv = (mus.penv || 0) * Math.pow(decay, 4);
    const L = mus.env, col = musColor();
    const fns = {
      vuc: N => Array.from({ length: N }, (_, i) => { const d = Math.abs(i - (N - 1) / 2) / (N / 2); return d < L ? mix(col, [1, 1, 1], d > L - .06 ? .6 : 0) : scale(col, floor); }),
      vul: N => Array.from({ length: N }, (_, i) => { const p = i / N; if (p > L) return scale([0, .2, 0], floor * 3); return p < .6 ? [0, 1, 0] : p < .85 ? [1, .8, 0] : [1, 0, 0]; }),
      specx: N => Array.from({ length: N }, (_, i) => { const k = Math.min(23, Math.floor(i / N * 24)), v = Math.min(1, audio.spec[k] * 1.8); return scale(hsvC(i / N * 300), floor + (1 - floor) * v * v); }),
      ripple: N => { const a = Array.from({ length: N }, () => scale(col, floor * .5)); mus.ripples.forEach(r => { const age = (now - r.t) / 1500, rad = age * N / 2, c = hsvC(r.h); for (let i = 0; i < N; i++) { const d = Math.abs(Math.abs(i - N / 2) - rad), k = Math.max(0, 1 - d / Math.max(2, N * .05)) * (1 - age); if (k > 0) a[i] = a[i].map((x, j) => Math.min(1, x + c[j] * k)); } }); return a; },
      police: N => { return Array.from({ length: N }, (_, i) => { const left = i < N / 2; return (left === !!mus.pside) ? scale(left ? [1, 0, 0] : [0, .08, 1], mus.penv) : BLACK; }); },
    };
    sendPixels(fns[mus.mode], 'mp' + n);
  };
}
async function musToggle() {
  if (audio.on) { audio.stop(); return; }
  const src = $('#musSrc .sel').dataset.v; if (src === 'dev') return;
  if (await audio.start(src)) startMusicOut();
}
function updMusUI() { const b = $('#musBtn'); b.innerHTML = audio.on ? '<svg class="ic sm"><use href="#i-stop"/></svg>Dinlemeyi durdur' : '<svg class="ic sm"><use href="#i-mic"/></svg>Dinlemeye başla'; b.classList.toggle('primary', !audio.on); b.classList.toggle('on', audio.on); if (!audio.on) { $('#bpmV').textContent = '—'; $('#beatDot').classList.remove('hit'); } }
const canSys = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) && !/Android|iPhone|iPad/i.test(navigator.userAgent);
if (!canSys) $('#srcSysBtn').style.display = 'none';
segBind('#musSrc', v => { const dev = v === 'dev'; ['#musAppBox', '#musSetBox', '#musFxBox'].forEach(s => $(s).style.display = dev ? 'none' : ''); $('#musDevBox').style.display = dev ? '' : 'none';
  $('#srcHint').textContent = { mic: 'Telefonun / bilgisayarın mikrofonu dinler', sys: "Bilgisayarda çalan sesi (Spotify, YouTube) doğrudan dinler", dev: 'Kontrolcünün dahili mikrofonu' }[v]; if (audio.on && (dev || v !== audio.src)) audio.stop(); setTimeout(vizSize, 20); });
['mSens', 'mDec', 'mFloor'].forEach(id => bindOut(id));
/* cihaz mikrofonu */
function dmSend(on = true) { out.cmd(PR.mic(on, $('#dmAll').checked ? 255 : +$('#dmEf').value, hex2rgb($('#dmFg').value), hex2rgb($('#dmBg').value), +$('#dmSens').value, S.bri)); }
let dmT = 0; ['#dmEf', '#dmSens', '#dmAll', '#dmFg', '#dmBg'].forEach(s => $(s).addEventListener('input', () => { if (S.mode === 'devmic') { clearTimeout(dmT); dmT = setTimeout(dmSend, 120); } }));
bindOut('dmEf'); bindOut('dmSens');

/* ================= SAHNELER ================= */
const C = { R: [1, 0, 0], B: [0, .08, 1], W: [1, 1, 1], A: [1, .42, 0], O: BLACK, P: [.6, 0, 1], M: [1, 0, .55], Cy: [0, .85, 1], Or: [1, .3, 0] };
const beacon = p => Math.pow(Math.max(0, Math.cos(2 * Math.PI * p)), 6);
const rep = (a, n) => Array.from({ length: n }, () => a).flat();
const curC = () => hsvC(S.h, S.s / 100);
const SCENES = [
  { cat: 'Ambiyans', items: [
    { n: 'Gökkuşağı', d: 'Tam renk dönüşü', pv: 'linear-gradient(90deg,red,orange,yellow,lime,cyan,blue,magenta,red)', f: t => hsvC(t * 36) },
    { n: 'Renk akışı', d: 'Sıcak → soğuk', pv: 'linear-gradient(90deg,#f00,#f60,#f0a,#90f,#06f,#0df)', f: t => pal([C.R, C.Or, C.M, C.P, C.B, C.Cy], t * .35) },
    { n: 'Nefes', d: 'Seçili renk', pv: 'linear-gradient(90deg,#000,var(--acc),#000)', f: t => scale(curC(), .04 + .96 * ease((Math.sin(t * 1.2) + 1) / 2)) },
    { n: 'Okyanus', d: 'Mavi dalgalar', pv: 'linear-gradient(90deg,#013,#06c,#0cc,#03a)', f: t => scale(pal([[0, .1, .6], [0, .5, .9], [0, .85, .8], [0, .2, 1]], t * .25), .55 + .45 * nz(t * .8)) },
    { n: 'Aurora', d: 'Kuzey ışıkları', pv: 'linear-gradient(90deg,#0f6,#0cc,#80f,#0f6)', f: t => scale(pal([[0, 1, .35], [0, .8, .8], [.5, 0, 1], [.1, 1, .5]], t * .2), .5 + .5 * nz(t * .6 + 40)) },
    { n: 'Gün batımı', d: 'Turuncu-pembe-mor', pv: 'linear-gradient(90deg,#f70,#f05,#a0f,#f40)', f: t => pal([[1, .45, 0], [1, .05, .3], [.6, 0, .9], [1, .2, .05]], t * .15) },
    { n: 'Orman', d: 'Yeşil tonlar', pv: 'linear-gradient(90deg,#060,#6c0,#0a6)', f: t => scale(pal([[0, .7, .05], [.4, .9, 0], [0, .7, .4]], t * .2), .6 + .4 * nz(t * .7 + 9)) },
    { n: 'Lav', d: 'Akan kırmızı', pv: 'linear-gradient(90deg,#600,#f20,#f80,#900)', f: t => scale(pal([[1, 0, 0], [1, .25, 0], [.7, 0, 0]], t * .12 + nz(t * .3)), .45 + .55 * nz(t * .5 + 3)) },
    { n: 'Mum', d: 'Titreyen alev', pv: 'linear-gradient(90deg,#a40,#f90,#c50)', f: t => scale([1, .38 + .08 * nz(t * 3), .02], .42 + .4 * nz(t * 4) + .18 * nz(t * 11 + 5)) },
    { n: 'Şömine', d: 'Canlı ateş', pv: 'linear-gradient(90deg,#f00,#f50,#fa0,#f20)', f: t => scale(hsvC(4 + 22 * nz(t * 2.5 + 7)), .35 + .65 * nz(t * 6)) },
    { n: 'Neon', d: 'Pembe ↔ camgöbeği', pv: 'linear-gradient(90deg,#f0a,#0ef,#f0a)', f: t => mix([1, 0, .6], [0, .9, 1], ease((Math.sin(t * .9) + 1) / 2)) },
    { n: 'Pastel rüya', d: 'Yumuşak tonlar', pv: 'linear-gradient(90deg,#fbd,#bdf,#dfb,#fdb)', f: t => hsvC(t * 18, .35) },
    { n: 'Kalp atışı', d: 'Lub-dub', pv: 'linear-gradient(90deg,#000,#f00,#300,#f00,#000)', f: t => { const p = (t * 1.15) % 1, k = Math.exp(-p * 22) + (p > .22 ? .7 * Math.exp(-(p - .22) * 22) : 0); return scale(curC(), .05 + .95 * clamp(k, 0, 1)); } },
    { n: 'Fırtına', d: 'Gece + şimşek', pv: 'linear-gradient(90deg,#002,#015,#fff,#014)', sharp: true, f: (t, st) => { if (st.next === undefined) st.next = t + 1 + Math.random() * 3; if (t > st.next) { st.fl = t; st.n = 2 + Math.floor(Math.random() * 3); st.next = t + 1.5 + Math.random() * 5; }
      const base = scale([.02, .06, .35], .6 + .4 * nz(t * .4)); if (st.fl !== undefined) { const e = t - st.fl, k = Math.floor(e / .09); if (k < st.n && (e % .09) < .05) return C.W; if (e < .6) return mix(base, [.6, .6, 1], Math.max(0, .5 - e)); } return base; } },
  ] },
  { cat: 'Parti', items: [
    { n: 'Disko', d: 'Keskin renk değişimi', pv: 'linear-gradient(90deg,#f00 25%,#0f0 25% 50%,#00f 50% 75%,#f0f 75%)', sharp: true, f: t => hsvC((Math.floor(t * 2) * 137) % 360) },
    { n: 'Renk flaşı', d: 'Rastgele kısa flaşlar', pv: 'linear-gradient(90deg,#000,#f0f,#000,#0ff,#000)', seq: () => { const s = []; for (let i = 0; i < 16; i++) s.push([hsvC(Math.random() * 360), 70], [C.O, 110]); return s; } },
    { n: 'Strobe', d: 'Beyaz stroboskop', pv: 'repeating-linear-gradient(90deg,#fff 0 6px,#000 6px 12px)', seq: () => [[C.W, 40], [C.O, 70]] },
    { n: 'Yumuşak parti', d: 'Hızlı akıcı renkler', pv: 'linear-gradient(90deg,#f06,#60f,#0cf,#fc0)', f: t => pal([[1, 0, .4], [.4, 0, 1], [0, .8, 1], [1, .8, 0]], t * 1.2) },
  ] },
  { cat: 'Çakar / ikaz', items: [
    { n: 'Polis 1 · Üçlü çakar', d: '3 kırmızı + 3 mavi', pv: 'linear-gradient(90deg,#f00 50%,#03f 50%)', seq: () => [...rep([[C.R, 55], [C.O, 45]], 3), [C.O, 110], ...rep([[C.B, 55], [C.O, 45]], 3), [C.O, 110]] },
    { n: 'Polis 2 · Wig-wag + beyaz', d: 'Değişim + beyaz patlama', pv: 'linear-gradient(90deg,#f00 33%,#03f 33% 66%,#fff 66%)', seq: () => [...rep([[C.R, 170], [C.B, 170]], 4), ...rep([[C.W, 45], [C.O, 55]], 3), [C.O, 100]] },
    { n: 'Polis 3 · Döner lamba', d: 'Dönen kırmızı-mavi', pv: 'radial-gradient(circle at 30%,#f00,transparent 40%),radial-gradient(circle at 70%,#03f,transparent 40%),#000', sharp: true, f: t => { const p = t * 1.6; return [beacon(p), .08 * beacon(p + .5), beacon(p + .5)]; } },
    { n: 'Ambulans', d: 'Kırmızı-beyaz', pv: 'linear-gradient(90deg,#f00 50%,#fff 50%)', seq: () => [...rep([[C.R, 70], [C.O, 45]], 2), [C.O, 60], ...rep([[C.W, 70], [C.O, 45]], 2), [C.O, 60]] },
    { n: 'İtfaiye', d: 'Dönen kırmızı + flaş', pv: 'linear-gradient(90deg,#300,#f00,#300)', sharp: true, f: t => { const p = t * 1.4, c = Math.floor(p) % 4; if (c === 3) { const e = p % 1; return (e < .12 || (e > .22 && e < .34)) ? C.R : C.O; } return scale(C.R, beacon(p)); } },
    { n: 'Sarı ikaz', d: 'Turuncu çift flaş', pv: 'linear-gradient(90deg,#000,#f70,#000,#f70,#000)', seq: () => [[C.A, 90], [C.O, 90], [C.A, 90], [C.O, 650]] },
    { n: 'SOS', d: '··· ––– ···', pv: 'linear-gradient(90deg,#f00 10%,#000 10% 20%,#f00 20% 50%,#000 50%)', seq: () => { const d = 170, s = [], dot = () => s.push([C.R, d], [C.O, d]), dash = () => s.push([C.R, d * 3], [C.O, d]); dot(); dot(); dot(); s.push([C.O, d * 2]); dash(); dash(); dash(); s.push([C.O, d * 2]); dot(); dot(); dot(); s.push([C.O, d * 6]); return s; } },
  ] },
];
let customs = store.get('customs', []);
function customToScene(c) {
  const cs = c.colors.map(hex2c), D = c.dur;
  const pv = 'linear-gradient(90deg,' + c.colors.join(',') + ')';
  if (c.type === 'flow') return { n: c.name, d: 'Akış · özel', pv, f: t => pal(cs, t / D), cid: c.id };
  if (c.type === 'cut') return { n: c.name, d: 'Keskin · özel', pv, sharp: true, f: t => cs[Math.floor(t / D) % cs.length], cid: c.id };
  if (c.type === 'breathe') return { n: c.name, d: 'Nefes · özel', pv, f: t => { const k = Math.floor(t / D) % cs.length, p = (t / D) % 1; return scale(cs[k], .03 + .97 * Math.sin(Math.PI * p) ** 2); }, cid: c.id };
  return { n: c.name, d: 'Flaş · özel', pv, seq: () => cs.flatMap(x => [[x, Math.max(40, D * 120)], [C.O, Math.max(40, D * 180)]]), cid: c.id };
}
const allScenes = () => [...SCENES.flatMap(c => c.items), ...customs.map(customToScene)];
function renderScenes() {
  const groups = [...SCENES, ...(customs.length ? [{ cat: 'Benim sahnelerim', items: customs.map(customToScene) }] : [])];
  const all = allScenes();
  $('#scWrap').innerHTML = groups.map(g => `<div class="card"><div class="card-h"><div class="grow"><h3>${esc(g.cat)}</h3></div></div><div class="tiles">${g.items.map(it => { const i = all.findIndex(x => x.n === it.n && x.cid === it.cid);
    return `<button class="tile ${sc.cur && sc.cur.n === it.n ? 'sel' : ''}" data-i="${i}"><span class="pv" style="background:${it.pv}"></span><b>${esc(it.n)}</b><small>${esc(it.d)}</small>${it.cid ? `<span class="del" data-del="${it.cid}" role="button" aria-label="Sil"><svg class="ic sm"><use href="#i-trash"/></svg></span>` : ''}</button>`; }).join('')}</div></div>`).join('');
}
const sc = { cur: null, t: 0, st: {}, out: [0, 0, 0], seq: null, si: -1, se: 0, cnt: 0, xf: 0, rnd: null };
$('#scWrap').addEventListener('click', e => {
  const d = e.target.closest('[data-del]'); if (d) { e.stopPropagation(); customs = customs.filter(c => c.id !== d.dataset.del); store.set('customs', customs); renderScenes(); toast('Sahne silindi'); return; }
  const b = e.target.closest('.tile'); if (b) { hap(); startScene(allScenes()[+b.dataset.i]); }
});
function startScene(it, keepRnd) {
  if (!it) return; if (!keepRnd) stopRnd();
  if (!S.on) { S.on = true; out.cmd(PR.power(true)); updPower(); }
  Object.assign(sc, { cur: it, t: 0, st: {}, seq: it.seq ? it.seq() : null, si: -1, se: performance.now(), cnt: 0, xf: it.seq || it.sharp ? 0 : performance.now() + 700 });
  startAnim({ tick(now, dt) { const spd = +$('#scSpd').value / 50 * tempoK(); sc.t += dt / 1000 * spd; let key = null;
      if (sc.seq) { while (now >= sc.se) { sc.si = (sc.si + 1) % sc.seq.length; if (sc.si === 0) sc.seq = it.seq(); sc.se += Math.max(40, sc.seq[sc.si][1] / spd); sc.cnt++; if (now - sc.se > 500) sc.se = now; } sc.out = sc.seq[sc.si][0]; key = 'q' + sc.cnt; }
      else { const tgt = it.f(sc.t, sc.st), tau = now < sc.xf ? 260 : (it.sharp ? 0 : +$('#scSm').value * 7), k = tau ? 1 - Math.exp(-dt / tau) : 1; sc.out = mix(sc.out, tgt, k); }
      if (key) { const [h, s, v] = rgb2hsv(sc.out), V = Math.round(v * S.bri / 100); out.stream(PR.hsv(h, s, V), key); preview.solid(sc.out); } else sendSolid(sc.out, 'sc'); },
    stop() { sc.cur = null; renderScenes(); $('#scNow').textContent = 'Sahne seçilmedi'; } });
  S.mode = 'scene'; $('#scNow').textContent = it.n; setNow(it.n, 'Sahne'); renderScenes();
}
function stopRnd() { if (sc.rnd) { clearInterval(sc.rnd); sc.rnd = null; } $('#scRndBtn').classList.remove('on'); }
function scRandom() { if (sc.rnd) { stopRnd(); return; } const pool = allScenes().filter(x => !x.seq && !/Polis|Ambulans|İtfaiye|ikaz|SOS/.test(x.n));
  const pick = () => { let it; do { it = pool[Math.floor(Math.random() * pool.length)]; } while (pool.length > 1 && sc.cur && it.n === sc.cur.n); startScene(it, true); };
  pick(); sc.rnd = setInterval(pick, 30000); $('#scRndBtn').classList.add('on'); toast('Her 30 sn yeni sahne'); }
bindOut('scSpd'); bindOut('scSm');
/* özel sahne */
const cs = { colors: ['#ff0000', '#ff8800', '#ff00aa'], type: 'flow' };
stopsEditor($('#csStops'), cs.colors, () => {}, 8);
segBind('#csType', v => cs.type = v);
bindOut('csDur', v => (v / 10).toFixed(1) + ' sn');
const csObj = () => ({ id: uid(), name: ($('#csName').value.trim() || 'Sahnem ' + (customs.length + 1)).slice(0, 24), colors: [...cs.colors], type: cs.type, dur: +$('#csDur').value / 10 });

/* ================= PRESETLER ================= */
let presets = store.get('presets', []);
function snapshot() {
  const base = { bri: S.bri };
  switch (S.mode) {
    case 'color': return { ...base, k: 'color', h: S.h, s: S.s, d: c2hex(hsvC(S.h, S.s / 100)) };
    case 'effect': return { ...base, k: 'effect', id: ef.cur, spd: +$('#efSpd').value, d: 'Efekt ' + ef.cur };
    case 'fixed': return { ...base, k: 'fixed', id: ef.cur, spd: +$('#efSpd').value, fg: $('#fxFg').value, bg: $('#fxBg').value, dir: $('#fxDir').checked, d: 'Sabit desen ' + ef.cur };
    case 'scene': return sc.cur ? { ...base, k: 'scene', n: sc.cur.n, spd: +$('#scSpd').value, d: 'Sahne · ' + sc.cur.n } : null;
    case 'pixel': return px.cur != null ? { ...base, k: 'pixel', i: px.cur, spd: +$('#pxSpd').value, d: 'Piksel · ' + PXFX[px.cur].n } : null;
    case 'pattern': return { ...base, k: 'pattern', pat: JSON.parse(JSON.stringify(pat)), d: 'Desen · ' + pat.stops.length + ' renk' };
    case 'devmic': return { ...base, k: 'devmic', d: 'Cihaz mikrofonu' };
    default: return null;
  }
}
function applyPreset(p) {
  setBri(p.bri || S.bri);
  if (p.k === 'color') setColor(p.h, p.s);
  else if (p.k === 'effect' || p.k === 'fixed') { const want = p.k === 'effect' ? 'dyn' : 'fix'; if (ef.type !== want) $(`#efType [data-v=${want}]`).click(); $('#efSpd').value = p.spd; if (p.k === 'fixed') { $('#fxFg').value = p.fg; $('#fxBg').value = p.bg; $('#fxDir').checked = p.dir; } playEf(p.id); }
  else if (p.k === 'scene') { $('#scSpd').value = p.spd; startScene(allScenes().find(x => x.n === p.n)); }
  else if (p.k === 'pixel') { $('#pxSpd').value = p.spd; startPx(p.i); }
  else if (p.k === 'pattern') { Object.assign(pat, p.pat); syncPatUI(); applyPattern(); }
  else if (p.k === 'devmic') { S.mode = 'devmic'; dmSend(); }
  paintSliders(); toast('Preset: ' + p.name);
}
function renderPresets() {
  const html = presets.length ? presets.map(p => `<div class="li"><span style="width:12px;height:36px;border-radius:6px;background:${p.k === 'color' ? p.d : 'var(--acc)'}"></span><div class="grow"><div class="t">${esc(p.name)}</div><div class="d">${esc(p.d || '')} · %${p.bri}</div></div><button class="btn soft" data-pp="${p.id}" style="min-height:38px">Uygula</button><button class="icon-btn" data-pd="${p.id}" aria-label="Sil" style="width:38px;height:38px"><svg class="ic sm"><use href="#i-trash"/></svg></button></div>`).join('') : '<div class="empty">Henüz preset yok. Bir renk, efekt ya da sahne aç, sonra Kaydet\'e bas.</div>';
  $('#presetList').innerHTML = html; $('#presetList2').innerHTML = html;
}
document.addEventListener('click', e => { const a = e.target.closest('[data-pp]'), d = e.target.closest('[data-pd]'); if (a) applyPreset(presets.find(p => p.id === a.dataset.pp)); if (d) { presets = presets.filter(p => p.id !== d.dataset.pd); store.set('presets', presets); renderPresets(); renderSch(); } });
async function savePreset(snap) {
  snap = snap || snapshot(); if (!snap) { toast('Önce bir renk, efekt ya da sahne başlat', 'bad'); return; }
  const name = await modal({ title: 'Preset kaydet', body: snap.d, input: '', ok: 'Kaydet' }); if (!name) return;
  presets.push({ id: uid(), name: typeof name === 'string' ? name : 'Preset', ...snap }); store.set('presets', presets); renderPresets(); renderSch(); toast('Kaydedildi', 'ok');
}

/* ================= OTOMASYON ================= */
const timers = {
  slp: null, slpEnd: 0, slpBri: 0,
  active() { return !!this.slp || store.get('srOn', false) || schedules.length > 0; },
};
function setSleep(m) {
  timers.slp = null; if (!m) { $('#slpInfo').textContent = 'Kapalı'; $$('#slpChips .chip').forEach(c => c.classList.remove('sel')); relAwake(); return; }
  timers.slpEnd = Date.now() + m * 60000; timers.slpBri = S.bri; timers.slp = true; keepAwake(); toast(`${m} dk sonra kapanacak`);
}
let schedules = store.get('sch', []);
function renderSch() {
  const days = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
  $('#schList').innerHTML = schedules.length ? schedules.map(s => { const act = s.a === 'on' ? 'Aç' : s.a === 'off' ? 'Kapat' : s.a === 'sunrise' ? 'Gün doğumu' : 'Preset · ' + ((presets.find(p => p.id === s.a.slice(2)) || {}).name || 'silinmiş');
    return `<div class="li"><svg class="ic"><use href="#i-cal"/></svg><div class="grow"><div class="t">${s.t} · ${esc(act)}</div><div class="d">${s.d.length === 7 ? 'Her gün' : s.d.map(i => days[i]).join(', ')}</div></div><label class="tg" style="min-height:0"><input type="checkbox" data-sx="${s.id}" ${s.on ? 'checked' : ''}><i></i></label><button class="icon-btn" data-sd="${s.id}" aria-label="Sil" style="width:38px;height:38px"><svg class="ic sm"><use href="#i-trash"/></svg></button></div>`; }).join('') : '<div class="empty">Program yok</div>';
}
$('#schList').addEventListener('change', e => { const x = e.target.dataset.sx; if (x) { const s = schedules.find(q => q.id === x); s.on = e.target.checked; store.set('sch', schedules); } });
$('#schList').addEventListener('click', e => { const d = e.target.closest('[data-sd]'); if (d) { schedules = schedules.filter(s => s.id !== d.dataset.sd); store.set('sch', schedules); renderSch(); } });
async function schAdd() {
  const days = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
  const html = `<div class="stack"><label class="fld">Saat<input type="time" id="sT" value="22:00"></label>
    <label class="fld">İşlem<select id="sA"><option value="on">Aç</option><option value="off">Kapat</option><option value="sunrise">Gün doğumu başlat</option>${presets.map(p => `<option value="p:${p.id}">Preset · ${esc(p.name)}</option>`).join('')}</select></label>
    <div class="chips" id="sD">${days.map((d, i) => `<button class="chip sel" data-d="${i}" type="button">${d}</button>`).join('')}</div></div>`;
  const p = modal({ title: 'Yeni program', html, ok: 'Ekle' });
  setTimeout(() => { const sd = document.querySelector('#sD'); sd && sd.addEventListener('click', e => { const b = e.target.closest('.chip'); if (b) { e.stopPropagation(); b.classList.toggle('sel'); } }); }, 0);
  const m = await p; if (!m || m === true) return;
  const d = [...m.querySelectorAll('#sD .sel')].map(b => +b.dataset.d); if (!d.length) { toast('En az bir gün seç', 'bad'); return; }
  schedules.push({ id: uid(), t: m.querySelector('#sT').value, a: m.querySelector('#sA').value, d, on: true, last: '' }); store.set('sch', schedules); renderSch(); keepAwake(); toast('Program eklendi', 'ok');
}
/* gün doğumu */
function sunrise(durMs) {
  if (!S.on) { S.on = true; out.cmd(PR.power(true)); updPower(); }
  const t0 = performance.now(), keepBri = S.bri;
  const path = [[1, .02, 0], [1, .18, 0], [1, .38, .05], [1, .62, .28], [1, .84, .62]];
  startAnim({ tick(now) { const p = clamp((now - t0) / durMs, 0, 1), c = pal(path, p * (path.length - 1) * .999), v = .02 + .98 * Math.pow(p, 1.6);
      const [h, s] = rgb2hsv(c), V = Math.max(1, Math.round(v * keepBri)); out.stream(PR.hsv(h, s, V), 'sr' + Math.round(h) + ':' + Math.round(s) + ':' + V); preview.solid(scale(c, Math.max(.2, v)));
      $('#srInfo').textContent = p < 1 ? `Doğuyor · %${Math.round(p * 100)}` : 'Tamamlandı'; if (p >= 1) { S.mode = 'color'; const [hh, ss] = rgb2hsv(path[4]); S.h = hh; S.s = ss; anim = null; relAwake(); } } });
  S.mode = 'sunrise'; setNow('Gün doğumu', Math.round(durMs / 60000) + ' dk');
}
function srInfo() { $('#srInfo').textContent = $('#srOn').checked ? `${$('#srTime').value} için ayarlı · ${$('#srDur').value} dk` : 'Kapalı'; }
['#srTime', '#srDur', '#srOn'].forEach(s => $(s).addEventListener('change', () => { store.set('srOn', $('#srOn').checked); store.set('srTime', $('#srTime').value); store.set('srDur', $('#srDur').value); srInfo(); if ($('#srOn').checked) keepAwake(); }));
$('#srOn').checked = store.get('srOn', false); $('#srTime').value = store.get('srTime', '07:30'); $('#srDur').value = store.get('srDur', '20'); srInfo();
/* saat döngüsü */
let lastMin = '';
setInterval(() => {
  const d = new Date(), hm = d.toTimeString().slice(0, 5), wd = (d.getDay() + 6) % 7;
  if (timers.slp) { const r = timers.slpEnd - Date.now();
    if (r <= 0) { timers.slp = null; stopAnim(); stopAuto(); audio.on && audio.stop(); setPower(false); setBri(timers.slpBri); $('#slpInfo').textContent = 'Kapatıldı'; $$('#slpChips .chip').forEach(c => c.classList.remove('sel')); }
    else { $('#slpInfo').textContent = `Kapanmaya ${Math.floor(r / 60000)} dk ${Math.floor(r / 1000) % 60} sn`; if ($('#slpFade').checked && r < 60000) { const nb = Math.max(1, Math.round(timers.slpBri * r / 60000)); if (nb !== S.bri) setBri(nb); } } }
  if (hm === lastMin) return; lastMin = hm;
  if ($('#srOn').checked) { const [H, M] = $('#srTime').value.split(':').map(Number), start = new Date(d); start.setHours(H, M - +$('#srDur').value, 0, 0); if (hm === start.toTimeString().slice(0, 5)) { toast('☀️ Gün doğumu başladı'); sunrise(+$('#srDur').value * 60000); } }
  schedules.forEach(s => { if (!s.on || s.t !== hm || !s.d.includes(wd)) return;
    if (s.a === 'on') setPower(true); else if (s.a === 'off') { stopAnim(); setPower(false); } else if (s.a === 'sunrise') sunrise(+$('#srDur').value * 60000);
    else { const p = presets.find(x => x.id === s.a.slice(2)); p && applyPreset(p); } toast('⏰ Program: ' + s.t); });
}, 1000);

/* ================= SESLİ KOMUT ================= */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const COLORS_TR = { 'kırmızı': [0, 100], 'turuncu': [25, 100], 'sarı': [52, 100], 'yeşil': [120, 100], 'turkuaz': [175, 100], 'camgöbeği': [185, 100], 'mavi': [230, 100], 'lacivert': [240, 100], 'mor': [275, 100], 'pembe': [320, 100], 'eflatun': [300, 100], 'beyaz': [0, 0] };
function voiceCmd(raw) {
  const t = raw.toLocaleLowerCase('tr-TR'); $('#vcInfo').textContent = '“' + raw + '”';
  const num = (t.match(/(\d{1,3})/) || [])[1];
  if (/kapat|söndür/.test(t)) { stopAnim(); audio.on && audio.stop(); return setPower(false); }
  if (/parlaklık|parlak|kıs|azalt|artır/.test(t)) { if (num) return setBri(+num); if (/daha parlak|artır|aç/.test(t)) return setBri(S.bri + 20); if (/kıs|azalt|karart/.test(t)) return setBri(S.bri - 20); }
  if (/efekt/.test(t) && num) { go('efekt'); if (ef.type !== 'dyn') $('#efType [data-v=dyn]').click(); return playEf(clamp(+num, 1, 100)); }
  if (/müzik|ses modu|dans/.test(t)) { go('muzik'); return musToggle(); }
  if (/polis/.test(t)) { const n = /üç|3/.test(t) ? 2 : /iki|2/.test(t) ? 1 : 0; return startScene(allScenes().filter(x => /^Polis/.test(x.n))[n]); }
  if (/ambulans/.test(t)) return startScene(allScenes().find(x => x.n === 'Ambulans'));
  const scn = allScenes().find(x => t.includes(x.n.toLocaleLowerCase('tr-TR').split(' ·')[0])); if (scn) return startScene(scn);
  const pfx = PXFX.find(x => t.includes(x.n.toLocaleLowerCase('tr-TR'))); if (pfx) return startPx(PXFX.indexOf(pfx));
  for (const k in COLORS_TR) if (t.includes(k)) return setColor(...COLORS_TR[k]);
  if (/aç|yak/.test(t)) return setPower(true);
  const pr = presets.find(p => t.includes(p.name.toLocaleLowerCase('tr-TR'))); if (pr) return applyPreset(pr);
  toast('Anlaşılamadı: ' + raw, 'bad');
}
function voice() {
  if (!SR) { modal({ title: 'Sesli komut desteklenmiyor', body: "Chrome (Android/PC) ya da Edge kullan.", cancel: null }); return; }
  const r = new SR(); r.lang = 'tr-TR'; r.interimResults = false; r.maxAlternatives = 1;
  $('#vcBtn').classList.add('on'); $('#vcInfo').textContent = 'Dinliyorum…';
  r.onresult = e => voiceCmd(e.results[0][0].transcript);
  r.onerror = e => { $('#vcInfo').textContent = 'Hata: ' + e.error; };
  r.onend = () => $('#vcBtn').classList.remove('on');
  r.start();
}

/* ================= ŞERİT AYARLARI ================= */
const IC_A3 = { 1: 'WS2812B', 2: 'SM16703', 3: 'SM16704', 4: 'WS2811', 5: 'UCS1903', 6: 'SK6812', 7: 'SK6812RGBW', 8: 'INK1003', 9: 'UCS2904B', 10: 'JY1903', 11: 'WS2812E', 38: 'WS2815F' };
const ORD = ['RGB', 'RBG', 'GRB', 'GBR', 'BRG', 'BGR'];
$('#stIc').innerHTML = Object.entries(IC_A3).map(([v, n]) => `<option value="${v}">${n}</option>`).join('');
$('#stOrd').innerHTML = ORD.map((n, i) => `<option value="${i}">${i} · ${n}</option>`).join('');
function fillStripForm(d) {
  const s = d.strip; if (!s) { $('#stripInfo').textContent = `${d.N} LED (varsayılan — okunamadı)`; $('#stPts').value = d.N; return; }
  $('#stPts').value = s.pts; $('#stSeg').value = Math.max(1, s.seg); $('#stIc').value = s.ic; $('#stOrd').value = s.ord;
  $('#stripInfo').textContent = `${d.N} LED · ${IC_A3[s.ic] || 'IC ' + s.ic} · sıra ${s.ord}${s.rgbw ? ' · RGBW' : ''}`;
}
async function stWrite() {
  const d = live()[0]; if (!d) return toast('Önce bağlan', 'bad');
  const p = clamp(+$('#stPts').value | 0, 1, 2048), sg = clamp(+$('#stSeg').value | 0, 1, 64), ic = +$('#stIc').value, ord = +$('#stOrd').value;
  if (p * sg > 2048) return toast('Toplam LED en fazla 2048', 'bad');
  const ok = await modal({ title: 'Şerit ayarını cihaza yaz?', body: `${p} × ${sg} = ${p * sg} LED · ${IC_A3[ic]} · ${ORD[ord]}. Yanlış çip tipi seçersen şerit tuhaf renkler gösterebilir; doğrusunu seçip tekrar yazarak düzeltirsin.`, ok: 'Yaz' });
  if (!ok) return;
  const old = d.strip || { mP: 30, mS: 10 }; const fit = p <= 150 && sg <= 64 && p * sg <= 960;
  const mP = fit ? p : (old.mP || 30), mS = fit ? sg : (old.mS || 10);
  live().forEach(x => { x.cmd(PR.cfg(p, sg, ic, ord, mP, mS)); x.N = p * sg; store.set('N_' + x.name, x.N); setTimeout(() => x.cmd(PR.q63(), 0x0a), 800); });
  toast('Ayar gönderildi', 'ok');
}
function stTest() { stopAnim(); S.mode = 'test'; sendPixels(N => Array.from({ length: N }, (_, i) => i === 0 ? [1, 0, 0] : i === 1 ? [0, 1, 0] : i === 2 ? [0, 0, 1] : BLACK), 't', 1, 100, 1, true); setNow('Renk sırası testi', '1: kırmızı · 2: yeşil · 3: mavi'); }

/* ================= CİHAZ LİSTESİ / BAĞLANTI UI ================= */
function renderDevs() {
  const pname = d => d.product ? '0x' + d.product.toString(16).toUpperCase() : '?';
  $('#devList').innerHTML = DEVS.length ? DEVS.map((d, i) => `<div class="li"><span class="dot ${d.ok ? 'ok' : d.state === 'connecting' || d.state === 'lost' ? 'warn' : ''}"></span><div class="grow"><div class="t">${esc(d.name)}</div><div class="d">Ürün ${pname(d)} · ${d.N} LED · ${d.ok ? 'bağlı' : d.state === 'lost' ? 'yeniden bağlanıyor…' : d.state === 'connecting' ? 'bağlanıyor…' : 'bağlı değil'}</div></div>
    <label class="tg" style="min-height:0" title="Senkrona dahil"><input type="checkbox" data-inc="${i}" ${d.inc ? 'checked' : ''}><i></i></label>
    ${d.ok ? `<button class="btn" data-dc="${i}" style="min-height:38px">Ayır</button>` : `<button class="btn soft" data-rc="${i}" style="min-height:38px">Bağlan</button>`}</div>`).join('') : '<div class="empty">Cihaz yok — "Cihaz ekle"ye bas</div>';
  const d = live()[0];
  $('#sideDev').innerHTML = d ? `<div class="row"><span class="dot ok"></span><div class="grow"><b style="font-size:13px">${esc(d.name.replace('LEDnetWF', 'LED '))}</b><div class="hint">${d.N} LED · ${live().length > 1 ? live().length + ' cihaz senkron' : 'bağlı'}</div></div></div>`
    : `<div class="hint" style="margin-bottom:8px">Bağlı cihaz yok</div><button class="btn primary block" data-act="connect"><svg class="ic sm"><use href="#i-bt"/></svg>Bağlan</button>`;
  $('#devInfo').textContent = d ? `${d.name} · ürün ${pname(d)} · sürüm ${d.ver ?? '?'} · paket ${d.maxSeg} B` : '—';
  if (d && !d._ff) { d._ff = true; fillStripForm(d); }
}
$('#devList').addEventListener('change', e => { const i = e.target.dataset.inc; if (i !== undefined) { DEVS[+i].inc = e.target.checked; updConn(); } });
$('#devList').addEventListener('click', async e => { const dc = e.target.closest('[data-dc]'), rc = e.target.closest('[data-rc]');
  if (dc) { const d = DEVS[+dc.dataset.dc]; d.state = 'idle'; const bt = d.bt; d.chr = null; try { bt.gatt.disconnect(); } catch (_) {} DEVS.splice(DEVS.indexOf(d), 1); renderDevs(); updConn(); }
  if (rc) { try { await DEVS[+rc.dataset.rc].connect(); } catch (er) { toast('Bağlanamadı: ' + er.message, 'bad'); DEVS[+rc.dataset.rc].state = 'idle'; renderDevs(); } } });
function updConn() {
  const n = live().length; $('#topDot').className = 'dot ' + (n ? 'ok' : DEVS.some(d => d.state === 'lost') ? 'warn' : '');
  $('#topStatus').textContent = n ? (n > 1 ? `${n} cihaz senkron` : live()[0].name.replace('LEDnetWF', 'LED ')) + ` · ${live()[0].N} LED` : 'Bağlı değil';
  $('#connectCard').style.display = n ? 'none' : ''; if (n) store.set('Nlast', live()[0].N);
  if (!n && S.mode !== 'none') setNow('Bağlı değil', 'Bağlan butonuna bas');
}

/* ================= EYLEM YÖNLENDİRİCİ ================= */
const ACTS = {
  connect: connectNew, savePreset: () => savePreset(),
  efPrev: () => playEf(ef.cur <= 1 ? efMax() : ef.cur - 1), efNext: () => playEf(ef.cur >= efMax() ? 1 : ef.cur + 1),
  efFav: () => { if (ef.type !== 'dyn') return; ef.favs.has(ef.cur) ? ef.favs.delete(ef.cur) : ef.favs.add(ef.cur); store.set('favs', [...ef.favs]); renderEf(); },
  auto: () => ef.timer ? stopAuto() : startAuto(),
  pxStop: () => { stopAnim(); S.mode = 'idle'; }, patApply: () => applyPattern(), patSave: () => savePreset({ bri: S.bri, k: 'pattern', pat: JSON.parse(JSON.stringify(pat)), d: 'Desen · ' + pat.stops.length + ' renk' }),
  musToggle, dmOn: () => { stopAnim(); audio.on && audio.stop(); S.mode = 'devmic'; if (!S.on) { S.on = true; out.cmd(PR.power(true)); updPower(); } dmSend(true); setNow('Cihaz mikrofonu', 'Kontrolcü dinliyor'); preview.device('Cihaz mikrofonu'); toast('Cihaz mikrofonu açıldı', 'ok'); },
  dmOff: () => { dmSend(false); S.mode = 'idle'; toast('Cihaz mikrofonu kapandı'); },
  scStop: () => { stopRnd(); stopAnim(); S.mode = 'idle'; }, scRandom,
  csPreview: () => startScene(customToScene(csObj())), csSave: () => { const c = csObj(); customs.push(c); store.set('customs', customs); renderScenes(); startScene(customToScene(c)); toast('Sahne kaydedildi', 'ok'); },
  srTest: () => sunrise(30000), schAdd, voice,
  stRead: () => { live().forEach(d => d.cmd(PR.q63(), 0x0a)); toast('Okunuyor…'); }, stWrite, stTest,
  query: () => { live().forEach(d => { d.cmd(PR.q81(), 0x0a); d.cmd(PR.q63(), 0x0a); }); toast('Sorgulandı'); },
  raw: () => { const b = ($('#rawIn').value.match(/[0-9a-f]{2}/gi) || []).map(x => parseInt(x, 16)); if (!b.length) return; out.cmd(ck(b)); log('→ ' + hex2(ck(b))); },
  install: async () => { if (deferredInstall) { deferredInstall.prompt(); deferredInstall = null; } else modal({ title: 'Ana ekrana ekle', body: "Chrome menüsünden (⋮) 'Ana ekrana ekle' ya da 'Uygulamayı yükle'yi seç.", cancel: null }); },
};
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && ACTS[b.dataset.act]) { hap(); ACTS[b.dataset.act](); } });
['#pwrBig', '#pwrLive', '#topPwr'].forEach(s => $(s).addEventListener('click', () => setPower(!S.on)));
['#bri', '#bri2'].forEach(s => $(s).addEventListener('input', e => setBri(+e.target.value)));
$('#slpChips').addEventListener('click', e => { const c = e.target.closest('.chip'); if (!c) return; $$('#slpChips .chip').forEach(x => x.classList.toggle('sel', x === c && +c.dataset.m > 0)); setSleep(+c.dataset.m); });
['opAcc', 'opHap', 'opAuto'].forEach(k => { const el = $('#' + k); el.checked = opt[k.slice(2).toLowerCase()]; el.addEventListener('change', () => { opt[k.slice(2).toLowerCase()] = el.checked; store.set(k, el.checked); if (k === 'opAcc' && !el.checked) { const r = document.documentElement.style; ['--acc', '--acc-soft', '--acc-tx'].forEach(p => r.removeProperty(p)); paintSliders(); } }); });
/* klavye */
document.addEventListener('keydown', e => { if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
  if (e.code === 'Space') { e.preventDefault(); setPower(!S.on); } else if (e.key === 'ArrowUp') { e.preventDefault(); setBri(S.bri + 5); } else if (e.key === 'ArrowDown') { e.preventDefault(); setBri(S.bri - 5); }
  else if (/^[1-7]$/.test(e.key)) go(PAGES[+e.key - 1].id); });

/* ================= PWA ================= */
let deferredInstall = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

/* ================= BAŞLAT ================= */
$('#btSupport').textContent = navigator.bluetooth ? '' : "⚠️ Bu tarayıcıda Bluetooth yok. Android'de Chrome, PC'de Chrome/Edge kullan.";
setBri(S.bri); syncColorUI(); markSwatches(); renderEf(); renderScenes(); renderPresets(); renderSch(); renderDevs(); updConn(); updPower(); syncPatUI(); markMus();
go(PAGES.some(p => p.id === store.get('page')) ? store.get('page') : 'kontrol'); paintSliders(); preview.solid(hsvC(S.h, S.s / 100));
if (store.get('sch', []).length || store.get('srOn', false)) keepAwake();
autoConnect();
window.PZD = { DEVS, PR, packetize, out, S }; // hata ayıklama
})();

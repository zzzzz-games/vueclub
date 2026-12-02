/* VueClub - client: pixel-art rendering, input, multiplayer (Supabase Realtime broadcast), YouTube sync */
(function () {
'use strict';
var SUPA_URL = 'https://yascqopdkfglhslbnbmw.supabase.co';
var SUPA_KEY = 'sb_publishable_m2IiCyaE3hcW77y4ZNZOew_OwkZESAI';
var ROOM = 'vueclub-beta-v1'; try { var rq = new URLSearchParams(location.search).get('room'); if (rq && /^[a-z0-9]{3,12}$/.test(rq)) ROOM = 'vueclub-t-' + rq; } catch (e) {}
var K = 0.5; // internal pixels per world unit (pixel-art look)
var $ = function (id) { return document.getElementById(id); };
var cv = $('cv'), ctx = cv.getContext('2d'), cv2 = $('cv2'), c2 = cv2.getContext('2d');
var qs = new URLSearchParams(location.search);
var coarse = matchMedia('(pointer:coarse)').matches;
var fx = coarse ? 0 : 1;
var myId = Math.random().toString(36).slice(2, 10);
var me = { x: SPAWN.x, y: SPAWN.y, face: -Math.PI / 2, dance: 0, sit: -1, dj: false, drink: '', name: '', color: COLORS[0], q: false, qt: 0, coins: START_COINS };
var coins = parseInt(localStorage.getItem('vc_coins'), 10); if (isNaN(coins)) coins = START_COINS; me.coins = coins;
var remotes = {}, blocked = {}, reportBy = {};
try { blocked = JSON.parse(localStorage.getItem('vc_blocked') || '{}'); } catch (e) {}
var started = false, vw = 0, vh = 0, zoom = 1, cam = { x: SPAWN.x, y: SPAWN.y }, camR = { x: 0, y: 0 };
var keys = {}, joy = { x: 0, y: 0 }, bubble = null, emoteMe = null;
var fogBurst = 0, flash = 0, bartender = { shake: 0 };
var danceAcc = 0, presAcc = 0;

/* ---------- menu ---------- */
var swWrap = $('swatches'), pickedColor = localStorage.getItem('vc_color') || COLORS[0];
COLORS.forEach(function (c) {
  var d = document.createElement('div'); d.className = 'sw' + (c === pickedColor ? ' on' : ''); d.style.background = c;
  d.onclick = function () { pickedColor = c; [].forEach.call(swWrap.children, function (x) { x.classList.remove('on'); }); d.classList.add('on'); };
  swWrap.appendChild(d);
});
$('nick').value = localStorage.getItem('vc_nick') || '';
function cleanName(s) { return (s || '').replace(/[<>&"']/g, '').trim().slice(0, 14); }
$('enter').onclick = function () {
  var n = cleanName($('nick').value);
  if (n.length < 2) { $('menuStatus').textContent = 'Choisis un pseudo (2 lettres minimum).'; return; }
  me.name = n; me.color = pickedColor;
  localStorage.setItem('vc_nick', n); localStorage.setItem('vc_color', pickedColor);
  $('menu').classList.add('hidden');
  startGame();
};

/* ---------- bouncer + visible queue ---------- */
var quiz = null, qi = 0, bBusy = false, lastSlot = -1;
function queueList() {
  var l = [{ id: myId, qt: me.qt }];
  Object.keys(remotes).forEach(function (id) { var r = remotes[id]; if (r.q) l.push({ id: id, qt: r.q }); });
  l.sort(function (a, b) { return a.qt - b.qt || (a.id < b.id ? -1 : 1); });
  return l;
}
function slotPos(s) { return { x: BOUNCER.x - 40 + (s % 3) * 40, y: BOUNCER.y + 60 + Math.min(4, Math.floor(s / 3)) * 36 }; }
function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
function enterQueue() { me.q = true; me.qt = Date.now(); quiz = null; bBusy = false; $('bouncer').classList.remove('hidden'); sendPos(true); }
function bouncerTick() {
  if (!me.q) return;
  var l = queueList(), slot = 0; for (var i = 0; i < l.length; i++) if (l[i].id === myId) slot = i;
  var p = slotPos(slot); me.x = p.x; me.y = p.y; me.face = -Math.PI / 2;
  if (slot > 0) { quiz = null; bBusy = false; $('bq').textContent = 'File d\'attente : ' + slot + ' personne' + (slot > 1 ? 's' : '') + ' devant toi. Le videur s\'occupe d\'eux.'; $('ba').innerHTML = ''; return; }
  if (!window.QUIZ_ON) { if (!bBusy) { bBusy = true; $('bq').textContent = 'Bonsoir. Entre, bonne soirée.'; $('ba').innerHTML = ''; setTimeout(passDoor, 1100); } return; }
  if (!quiz && !bBusy) { quiz = shuffle(QUIZ.slice()).slice(0, 2); qi = 0; askQ(); }
}
function askQ() {
  var q = quiz[qi], box = $('ba'), nOk = q.n || 1; $('bq').textContent = '(' + (qi + 1) + '/' + quiz.length + ') ' + q.q; box.innerHTML = '';
  shuffle(q.a.map(function (t, i) { return { t: t, ok: i < nOk }; })).forEach(function (a) {
    var b = document.createElement('button'); b.textContent = a.t;
    b.onclick = function () {
      if (bBusy) return; bBusy = true; box.innerHTML = '';
      if (a.ok) {
        if (qi + 1 >= quiz.length) { $('bq').textContent = 'Parfait. Entre, et amuse-toi bien.'; setTimeout(passDoor, 800); }
        else { $('bq').textContent = 'Pas mal.'; setTimeout(function () { qi++; bBusy = false; askQ(); }, 600); }
      } else {
        $('bq').textContent = 'Hmm, non. ' + (q.h || 'Réessaie.');
        setTimeout(function () { bBusy = false; askQ(); }, 2000);
      }
    };
    box.appendChild(b);
  });
}
function passDoor() { me.q = false; me.qt = 0; quiz = null; bBusy = false; $('bouncer').classList.add('hidden'); me.x = SPAWN.x + (Math.random() - 0.5) * 200; me.y = SPAWN.y; me.face = -Math.PI / 2; cam.x = me.x; cam.y = me.y; sendPos(true); feed('🎉 Tu es dans le club !'); }

/* ---------- canvas ---------- */
var staticCv = null, sprites = {}, vig = null;
function resize() {
  var d = Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 2);
  vw = innerWidth; vh = innerHeight; cv2.width = vw * d; cv2.height = vh * d; cv2._d = d;
  zoom = Math.max(0.55, Math.min(vw / 900, vh / 650));
  cv.width = Math.ceil(vw * K / zoom); cv.height = Math.ceil(vh * K / zoom);
  makeVignette();
}
addEventListener('resize', resize);
function makeVignette() {
  vig = document.createElement('canvas'); vig.width = 256; vig.height = 256;
  var g = vig.getContext('2d'), r = g.createRadialGradient(128, 128, 60, 128, 128, 190);
  r.addColorStop(0, 'rgba(0,0,0,0)'); r.addColorStop(1, 'rgba(0,0,10,0.7)'); g.fillStyle = r; g.fillRect(0, 0, 256, 256);
}
function spriteGlow(col) {
  var c = document.createElement('canvas'); c.width = c.height = 64; var g = c.getContext('2d');
  var r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, col); r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64); return c;
}
function neonRect(g, x, y, w, h, col, lw) { g.save(); g.strokeStyle = col; g.lineWidth = lw || 3; g.strokeRect(x, y, w, h); g.restore(); }
function neonText(g, txt, x, y, col, size) {
  g.save(); g.font = 'bold ' + size + 'px "Courier New",monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = col; g.globalAlpha = 0.35; g.fillText(txt, x + 2, y + 2); g.fillText(txt, x - 2, y); g.globalAlpha = 1; g.fillStyle = col; g.fillText(txt, x, y); g.restore();
}
function buildStatic() {
  staticCv = document.createElement('canvas'); staticCv.width = Math.round(W * K); staticCv.height = Math.round(H * K);
  var g = staticCv.getContext('2d'); g.imageSmoothingEnabled = false; g.scale(K, K);
  g.fillStyle = '#0d0d0d'; g.fillRect(0, 0, W, H);
  for (var x = 0; x < W; x += 100) for (var y = 0; y < H; y += 100) { g.fillStyle = ((x + y) / 100) % 2 ? '#151515' : '#111111'; g.fillRect(x, y, 100, 100); }
  g.fillStyle = 'rgba(120,20,10,0.04)'; g.fillRect(0, 0, W, H);
  function zone(r, col, tile) {
    g.fillStyle = col; g.fillRect(r.x, r.y, r.w, r.h);
    if (tile) { g.fillStyle = 'rgba(255,255,255,0.05)'; for (var i = r.x; i < r.x + r.w; i += tile) g.fillRect(i, r.y, 2, r.h); for (var j = r.y; j < r.y + r.h; j += tile) g.fillRect(r.x, j, r.w, 2); }
  }
  zone({ x: 40, y: 40, w: 680, h: 300 }, '#181310', 60);
  zone({ x: 40, y: 380, w: 680, h: 300 }, '#141414', 0);
  zone(STAGE, '#0e0e0e', 40);
  zone(DANCE, '#080808', 0);
  zone(VIP, '#231a10', 0);
  g.fillStyle = 'rgba(217,164,65,0.05)'; for (var vx = VIP.x; vx < VIP.x + VIP.w; vx += 40) g.fillRect(vx, VIP.y, 20, VIP.h);
  for (var tx = 1920; tx < 2560; tx += 40) for (var ty = 1200; ty < 1760; ty += 40) { g.fillStyle = ((tx + ty) / 40) % 2 ? '#c6d4e2' : '#aebfd2'; g.fillRect(tx, ty, 40, 40); }
  g.fillStyle = 'rgba(10,5,25,0.45)'; g.fillRect(1920, 1200, 640, 560);
  zone({ x: 60, y: 1150, w: 640, h: 560 }, '#161616', 0); neonRect(g, 60, 1150, 640, 560, '#1e8aa8', 4);
  neonRect(g, STAGE.x, STAGE.y, STAGE.w, STAGE.h, '#ffd400', 6);
  neonRect(g, DANCE.x, DANCE.y, DANCE.w, DANCE.h, '#ff3ea5', 6);
  neonRect(g, VIP.x, VIP.y, VIP.w, VIP.h, '#7bd62a', 4);
  // outdoor: sidewalk + street + facade
  g.fillStyle = '#1a1c1b'; g.fillRect(0, 1860, W, 300);
  for (var sx0 = 0; sx0 < W; sx0 += 120) for (var sy0 = 1860; sy0 < 2160; sy0 += 120) { g.fillStyle = ((sx0 + sy0) / 120) % 2 ? '#1e201f' : '#181a19'; g.fillRect(sx0, sy0, 120, 120); }
  g.fillStyle = '#0a0b0b'; g.fillRect(0, 2160, W, 240); g.fillStyle = '#c9b037'; for (var rx = 40; rx < W - 40; rx += 160) g.fillRect(rx, 2268, 80, 8);
  g.fillStyle = '#2a2d2c'; g.fillRect(0, 2150, W, 12);
  WALLS.forEach(function (w) { g.fillStyle = '#2a2a2a'; g.fillRect(w[0], w[1], w[2], w[3]); g.fillStyle = '#3b3b3b'; g.fillRect(w[0], w[1], w[2], Math.min(8, w[3])); });
  [[0, 0, W, 40], [0, 1760, W, 100], [0, 0, 40, 1800], [W - 40, 0, 40, 1800]].forEach(function (w) { neonRect(g, w[0] + 4, w[1] + 4, w[2] - 8, w[3] - 8, '#4a2a24', 4); });
  g.fillStyle = '#26302d'; g.fillRect(1200, 1760, 200, 100); g.fillStyle = '#0a0f0d'; g.fillRect(1200, 1800, 200, 60); // lintel over door
  for (var bk = 0; bk < 2600; bk += 80) { g.fillStyle = 'rgba(255,255,255,0.035)'; g.fillRect(bk, 1830, 40, 30); g.fillRect(bk + 40, 1800, 40, 30); }
  neonText(g, 'VUclub', 640, 1810, '#ff3ea5', 58); neonText(g, 'VUclub', 1960, 1810, '#ff3ea5', 58);
  neonText(g, 'ENTREE', 1300, 1780, '#ffd400', 26); neonRect(g, 1196, 1760, 208, 100, '#ffd400', 4);
  neonText(g, 'DJ - HOUSE - TECHNO', 640, 1846, '#ffd400', 16); neonText(g, 'OUVERT TOUTE LA NUIT', 1960, 1846, '#c9ced1', 16);
  [[300, 1990], [900, 1990], [1700, 1990], [2300, 1990]].forEach(function (l) { g.fillStyle = '#141616'; g.fillRect(l[0] - 4, l[1] - 70, 8, 70); g.fillStyle = '#c98f5a'; g.fillRect(l[0] - 12, l[1] - 80, 24, 12); });
  // bar
  g.fillStyle = '#3a1d10'; g.fillRect(BAR.x, BAR.y, BAR.w, BAR.h); g.fillStyle = '#7a4a28'; g.fillRect(BAR.x, BAR.y + BAR.h - 12, BAR.w, 12);
  neonRect(g, BAR.x, BAR.y, BAR.w, BAR.h, '#ffd400', 4);
  g.fillStyle = '#2a1018'; g.fillRect(40, 44, 676, 40);
  var bc = ['#ff3ea5', '#c9ced1', '#7bd62a', '#8a5a2a', '#ffd400'];
  for (var b = 0; b < 30; b++) { g.fillStyle = bc[b % 5]; g.fillRect(70 + b * 21, 52, 10, 24); g.fillRect(68 + b * 21, 46, 14, 6); }
  neonText(g, 'BAR', 380, 150, '#ffd400', 44);
  for (var s = 0; s < 8; s++) { g.fillStyle = '#1c1c1c'; g.fillRect(96 + s * 80, 400, 28, 28); neonRect(g, 96 + s * 80, 400, 28, 28, '#ff3ea5', 3); }
  g.fillStyle = '#14100c'; g.fillRect(1190, 175, 220, 40); neonRect(g, 1190, 175, 220, 40, '#ffd400', 4);
  g.fillStyle = '#444'; g.fillRect(1226, 181, 28, 28); g.fillRect(1346, 181, 28, 28);
  g.fillStyle = '#ffd400'; g.fillRect(1285, 182, 30, 26); g.fillStyle = '#c9ced1'; for (var k = 0; k < 4; k++) g.fillRect(1292 + k * 7, 186, 4, 18);
  [[1020, 80], [1520, 80]].forEach(function (p) { g.fillStyle = '#0a0a0a'; g.fillRect(p[0], p[1], 60, 120); neonRect(g, p[0], p[1], 60, 120, '#7d8286', 4); g.fillStyle = '#2a2a2a'; g.fillRect(p[0] + 14, p[1] + 16, 32, 32); g.fillRect(p[0] + 18, p[1] + 66, 24, 24); });
  neonText(g, 'DJ', 1300, 70, '#ffd400', 34);
  g.fillStyle = '#222'; g.fillRect(1620, 330, 40, 40); neonRect(g, 1620, 330, 40, 40, '#bbb', 3);
  SOFAS.forEach(function (s) {
    g.fillStyle = s.col; g.fillRect(s.x, s.y, s.w, s.h); g.fillStyle = 'rgba(0,0,0,0.35)';
    if (s.ang === 0) { for (var i = 1; i < 3; i++) g.fillRect(s.x + s.w * i / 3 - 2, s.y + 4, 4, s.h - 8); } else { for (var j = 1; j < 3; j++) g.fillRect(s.x + 4, s.y + s.h * j / 3 - 2, s.w - 8, 4); }
    neonRect(g, s.x, s.y, s.w, s.h, 'rgba(255,255,255,0.45)', 3);
  });
  TABLES.forEach(function (t) { if (t[2]) { g.fillStyle = '#1b1b1b'; g.beginPath(); g.arc(t[0], t[1], t[2], 0, 7); g.fill(); g.strokeStyle = '#c9ced1'; g.lineWidth = 5; g.stroke(); } });
  [[2260, 300, 100, 100], [2010, 200, 90, 70]].forEach(function (r) { g.fillStyle = '#3a2250'; g.fillRect(r[0], r[1], r[2], r[3]); neonRect(g, r[0], r[1], r[2], r[3], '#7bd62a', 4); g.fillStyle = '#7bd62a'; g.fillRect(r[0] + r[2] / 2 - 8, r[1] + r[3] / 2 - 8, 16, 16); });
  [[200, 1380, 120, 120], [500, 1560, 100, 100], [1100, 1500, 60, 60], [1440, 1500, 60, 60]].forEach(function (r) { g.fillStyle = '#1b1b1b'; g.fillRect(r[0], r[1], r[2], r[3]); neonRect(g, r[0], r[1], r[2], r[3], '#ff3ea5', 4); });
  PLANTS.forEach(function (p) { g.fillStyle = '#4a2a14'; g.fillRect(p[0] - 18, p[1] - 18, 36, 36); g.fillStyle = '#1c8a4a'; for (var a = 0; a < 7; a++) { g.fillRect(p[0] + Math.cos(a) * 14 - 8, p[1] + Math.sin(a) * 14 - 8, 16, 16); } g.fillStyle = '#2cc46a'; g.fillRect(p[0] - 8, p[1] - 8, 16, 16); });
  g.fillStyle = '#121212'; g.fillRect(1920, 1200, 200, 40);
  neonText(g, 'WC', 2020, 1222, '#e8e2d4', 30);
  neonText(g, 'HOMMES', 2020, 1350, '#c9ced1', 14); neonText(g, 'FEMMES', 2020, 1650, '#c98f5a', 14);
  neonRect(g, 1876, 1426, 48, 148, '#ff3ea5', 5); neonText(g, 'WC', 1900, 1416, '#e8e2d4', 24);
  neonRect(g, 2116, 1296, 48, 108, '#c9ced1', 4); neonText(g, 'H', 2140, 1290, '#c9ced1', 20);
  neonRect(g, 2116, 1596, 48, 108, '#c98f5a', 4); neonText(g, 'F', 2140, 1590, '#c98f5a', 20);
  neonText(g, 'WC →', 1630, 1595, '#e8e2d4', 28);
  neonText(g, 'WC →', 430, 1120, '#e8e2d4', 28);
  for (var st = 0; st < 3; st++) { var sx = 2230 + st * 80; g.fillStyle = '#8aa'; g.fillRect(sx, 1200, 70, 90); g.fillStyle = '#fff'; g.fillRect(sx + 20, 1215, 30, 25); g.fillStyle = '#667'; g.fillRect(sx + 40, 1270, 20, 8); }
  for (var st2 = 0; st2 < 3; st2++) { var sx2 = 2230 + st2 * 80; g.fillStyle = '#a8a'; g.fillRect(sx2, 1660, 70, 90); g.fillStyle = '#fff'; g.fillRect(sx2 + 20, 1710, 30, 25); }
  [1440, 1530].forEach(function (y0, i) { for (var s3 = 0; s3 < 4; s3++) { g.fillStyle = '#e8f4ff'; g.fillRect(2210 + s3 * 65, y0 + 6, 40, 20); g.fillStyle = '#7ab'; g.fillRect(2226 + s3 * 65, y0 + 2, 8, 6); } g.fillStyle = 'rgba(120,200,255,0.8)'; g.fillRect(2200, i ? y0 + 30 : y0 - 6, 260, 6); });
  neonText(g, 'WC HOMMES', 2340, 1360, '#c9ced1', 18); neonText(g, 'WC FEMMES', 2340, 1590, '#c98f5a', 18);
  g.fillStyle = '#1b1030'; g.fillRect(1750, 1650, 70, 90); neonRect(g, 1750, 1650, 70, 90, '#7bd62a', 4); g.fillStyle = '#7bd62a'; g.font = 'bold 14px monospace'; g.textAlign = 'center'; g.fillText('PHOTO', 1785, 1696);
  /* mur de flyers (originaux, style graffiti jaune/vert/turquoise) */
  g.fillStyle = '#1a1a1a'; g.fillRect(1000, 1700, 140, 52); g.strokeStyle = '#444'; g.lineWidth = 2; g.strokeRect(1000, 1700, 140, 52);
  [['#ffd400', '#111', 'VU'], ['#7bd62a', '#111', 'NIGHT'], ['#12c8b8', '#111', 'LIVE']].forEach(function (f, i) { g.save(); g.translate(1018 + i * 42, 1726); g.rotate((i - 1) * 0.09); g.fillStyle = f[0]; g.fillRect(-17, -20, 34, 40); g.fillStyle = f[1]; g.font = 'italic bold 11px Arial'; g.textAlign = 'center'; g.fillText(f[2], 0, 4); g.restore(); });
  neonText(g, 'FLYERS', 1070, 1694, '#ffd400', 13);
  /* coin dealer fictif */
  g.fillStyle = '#161018'; g.fillRect(1540, 1700, 140, 52); g.strokeStyle = '#7bd62a'; g.lineWidth = 2; g.strokeRect(1540, 1700, 140, 52);
  [['#12c8b8', 1556], ['#a24bff', 1584], ['#ffd400', 1612]].forEach(function (f) { g.fillStyle = f[0]; g.fillRect(f[1], 1736, 14, 10); g.fillRect(f[1] + 3, 1728, 8, 8); });
  neonText(g, 'DEALER (FICTIF)', 1610, 1694, '#7bd62a', 12);
  /* tags graffiti sur la facade */
  g.save(); g.font = 'italic 900 44px Arial'; g.textAlign = 'center'; g.lineJoin = 'round'; [['VU', 300, 1840, '#ffd400', -0.06], ['club', 520, 1830, '#12c8b8', 0.05], ['VU', 2000, 1835, '#7bd62a', 0.04]].forEach(function (t) { g.save(); g.translate(t[1], t[2]); g.rotate(t[4]); g.lineWidth = 8; g.strokeStyle = '#111'; g.strokeText(t[0], 0, 0); g.fillStyle = t[3]; g.fillText(t[0], 0, 0); g.restore(); }); g.restore();
  g.fillStyle = '#7bd62a'; g.fillRect(1160, 1880, 280, 5); [1160, 1440].forEach(function (x) { g.fillRect(x - 6, 1870, 12, 24); });
  neonText(g, 'DANCEFLOOR', 1300, 1075, '#ff3ea5', 26); neonText(g, 'VIP', 2240, 560, '#7bd62a', 26); neonText(g, 'LOUNGE', 380, 1680, '#c9ced1', 24);
  COLUMNS.forEach(function (c) { var cx = c[0], cy = c[1], cs = c[2]; g.fillStyle = '#2e2e2e'; g.fillRect(cx, cy, cs, cs); g.fillStyle = 'rgba(255,255,255,0.05)'; for (var ci = cx + 20; ci < cx + cs; ci += 20) g.fillRect(ci, cy, 2, cs); for (var cj = cy + 20; cj < cy + cs; cj += 20) g.fillRect(cx, cj, cs, 2); g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(cx + cs - 10, cy, 10, cs); g.fillStyle = 'rgba(217,130,43,0.4)'; g.fillRect(cx, cy + 6, 3, cs - 12); });
  g.fillStyle = '#1d1d1d'; g.fillRect(1000, 44, 600, 14); g.strokeStyle = '#3a3a3a'; g.lineWidth = 2;
  for (var tx2 = 1000; tx2 < 1580; tx2 += 40) { g.beginPath(); g.moveTo(tx2, 44); g.lineTo(tx2 + 40, 58); g.moveTo(tx2 + 40, 44); g.lineTo(tx2, 58); g.stroke(); }
  g.fillStyle = '#050505'; g.fillRect(1090, 62, 420, 96); g.strokeStyle = '#3b3b3b'; g.lineWidth = 6; g.strokeRect(1090, 62, 420, 96); g.fillStyle = 'rgba(168,42,31,0.18)'; g.fillRect(1100, 72, 400, 76); neonText(g, 'ECRAN', 1300, 110, '#5a1d16', 22);
  try { gritPass(g); } catch (e) {}
  sprites.teal = spriteGlow('rgba(18,200,184,0.9)'); sprites.blue = spriteGlow('rgba(255,62,165,0.75)'); sprites.amber = spriteGlow('rgba(255,200,0,0.85)'); sprites.yel = spriteGlow('rgba(123,214,42,0.85)'); sprites.fog = spriteGlow('rgba(170,165,160,0.5)');
}

/* ---------- collision ---------- */

/* ---------- passe visuelle (v29): texture GTA 2 vue de dessus (gravier, fissures, taches, briques, ombres de murs) + graffitis couleurs Jet Set Radio. Tout est dessine par le code (originaux), generateur pseudo-aleatoire fixe. ---------- */
function gritPass(g) {
  var s = 1234567; function R() { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }
  /* gravier / grain sur tout le sol */
  for (var n = 0; n < 42000; n++) { var x = R() * W, y = R() * H, a = 0.05 + R() * 0.1, d = R() < 0.5; g.fillStyle = d ? 'rgba(0,0,0,' + (a * 2).toFixed(2) + ')' : 'rgba(255,255,255,' + a.toFixed(2) + ')'; var sz = 1 + R() * 2.4; g.fillRect(x, y, sz, sz); }
  /* dalles beton: joints sombres + dalles plus claires par endroits */
  for (var tx = 0; tx < W; tx += 200) for (var ty = 0; ty < 1760; ty += 200) { if (R() < 0.22) { g.fillStyle = 'rgba(255,255,255,0.035)'; g.fillRect(tx, ty, 200, 200); } g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(tx, ty, 200, 2); g.fillRect(tx, ty, 2, 200); }
  /* fissures */
  g.lineWidth = 1.4; for (var c = 0; c < 90; c++) { var cx = 60 + R() * (W - 120), cy = 60 + R() * 1680; g.strokeStyle = 'rgba(0,0,0,0.55)'; g.beginPath(); g.moveTo(cx, cy); for (var k = 0; k < 7; k++) { cx += (R() - 0.5) * 46; cy += (R() - 0.2) * 38; g.lineTo(cx, cy); } g.stroke(); }
  /* taches: huile, biere, boue */
  for (var t = 0; t < 70; t++) { var px = 60 + R() * (W - 120), py = 60 + R() * 1680, r = 10 + R() * 46; var gr = g.createRadialGradient(px, py, 1, px, py, r); gr.addColorStop(0, 'rgba(0,0,0,0.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.beginPath(); g.ellipse(px, py, r, r * (0.5 + R() * 0.5), R() * 3, 0, 6.3); g.fill(); }
  /* murs: briques + ombre portee sur le sol (vue de dessus) */
  WALLS.forEach(function (w) {
    var x = w[0], y = w[1], ww = w[2], hh = w[3];
    g.fillStyle = 'rgba(0,0,0,0.32)'; g.fillRect(x - 10, y + hh, ww + 20, 12); g.fillRect(x + ww, y, 10, hh);
    g.fillStyle = 'rgba(120,70,50,0.22)'; g.fillRect(x, y, ww, hh);
    g.fillStyle = 'rgba(0,0,0,0.45)'; for (var yy = y + 10; yy < y + hh; yy += 10) g.fillRect(x, yy, ww, 1.5);
    for (var yy2 = y, row = 0; yy2 < y + hh; yy2 += 10, row++) for (var xx = x + (row % 2 ? 10 : 0); xx < x + ww; xx += 20) g.fillRect(xx, yy2, 1.5, Math.min(10, y + hh - yy2));
  });
  /* graffitis JSR: etiquettes grasses, contours noirs, coulures, eclaboussures */
  var COL = ['#ffd400', '#7bd62a', '#12c8b8', '#ff3ea5', '#a24bff'];
  function tag(txt, x, y, rot, col, size) {
    g.save(); g.translate(x, y); g.rotate(rot); g.font = 'italic 900 ' + size + 'px Arial Black, Arial'; g.textAlign = 'center'; g.lineJoin = 'round';
    g.lineWidth = size * 0.2; g.strokeStyle = '#050505'; g.strokeText(txt, 0, 0); g.lineWidth = size * 0.07; g.strokeStyle = '#fff'; g.globalAlpha = 0.85; g.strokeText(txt, -2, -2); g.globalAlpha = 1; g.fillStyle = col; g.fillText(txt, 0, 0);
    g.fillStyle = col; for (var d = 0; d < 4; d++) { var dx = (d - 1.5) * size * 0.34, dl = 8 + R() * 26; g.fillRect(dx, 6, 3, dl); g.beginPath(); g.arc(dx + 1.5, 6 + dl, 3, 0, 6.3); g.fill(); }
    g.restore();
  }
  function splat(x, y, col, r) { g.fillStyle = col; g.globalAlpha = 0.8; g.beginPath(); g.arc(x, y, r, 0, 6.3); g.fill(); for (var q = 0; q < 9; q++) { var a = R() * 6.3, dd = r * (1.1 + R() * 1.4); g.beginPath(); g.arc(x + Math.cos(a) * dd, y + Math.sin(a) * dd, 1.5 + R() * 3.5, 0, 6.3); g.fill(); } g.globalAlpha = 1; }
  /* mur du fond (haut), couloir bar, flancs, facade */
  tag('VU', 140, 36, -0.04, COL[0], 34); tag('NIGHT', 420, 34, 0.03, COL[3], 30); tag('club', 820, 34, -0.03, COL[2], 32); tag('LIVE', 1700, 34, 0.04, COL[1], 32); tag('FUNK', 2300, 34, -0.03, COL[4], 30);
  tag('VU', 26, 560, -1.45, COL[2], 34); tag('BASS', 28, 1000, -1.55, COL[0], 32); tag('JET', 2574, 700, 1.5, COL[1], 34); tag('SET', 2576, 1100, 1.55, COL[3], 30);
  tag('DJ', 1960, 640, 0.02, COL[0], 28); tag('VU', 2200, 1190, 0.03, COL[3], 26);
  tag('RAVE', 240, 1790, -0.05, COL[1], 40); tag('VUclub', 1050, 1795, 0.03, COL[4], 38); tag('FRESH', 1750, 1800, -0.04, COL[2], 38); tag('GROOVE', 2350, 1795, 0.04, COL[0], 36);
  /* spray au sol, pochoirs */
  for (var p = 0; p < 26; p++) splat(80 + R() * (W - 160), 100 + R() * 1640, COL[(R() * 5) | 0], 8 + R() * 16);
  tag('VU', 820, 1110, -0.1, COL[3], 44); tag('VU', 1780, 1100, 0.1, COL[2], 44); tag('GO', 300, 1100, 0.05, COL[1], 36);
  /* fleches / marquage au sol facon jeu video */
  g.fillStyle = 'rgba(255,212,0,0.28)'; for (var ar = 0; ar < 5; ar++) { var ax = 1210 + ar * 38; g.beginPath(); g.moveTo(ax, 1700); g.lineTo(ax + 22, 1722); g.lineTo(ax, 1744); g.lineTo(ax + 8, 1722); g.fill(); }
  /* ambiance: teinte sombre froide + vignette de salle */
  g.fillStyle = 'rgba(8,6,28,0.22)'; g.fillRect(0, 0, W, 1800);
}

function hit(px, py, r) {
  for (var i = 0; i < WALLS.length; i++) { var w = WALLS[i], cx = Math.max(w[0], Math.min(px, w[0] + w[2])), cy = Math.max(w[1], Math.min(py, w[1] + w[3])); var dx = px - cx, dy = py - cy; if (dx * dx + dy * dy < r * r) return true; }
  return false;
}
function tables(px, py, r) { for (var i = 0; i < TABLES.length; i++) { var t = TABLES[i]; if (t[2]) { var dx = px - t[0], dy = py - t[1]; if (dx * dx + dy * dy < (t[2] + r) * (t[2] + r)) return true; } } return false; }
function blockedAt(px, py) { return hit(px, py, 13) || tables(px, py, 13) || px < 55 || py < 55 || px > W - 55 || py > H - 55; }

/* ---------- input ---------- */
var typing = function () { var a = document.activeElement; return a && a.tagName === 'INPUT'; };
addEventListener('keydown', function (e) {
  if (!started) return;
  if (typing()) { if (e.key === 'Escape') document.activeElement.blur(); return; }
  var k = e.key.toLowerCase(); keys[k] = true;
  if (k === 'e') interact(); else if (k === 'g') cycleDance(); else if (k === 'h') toggle('emoPanel');
  else if (e.key === 'Enter') { openChat(true); e.preventDefault(); }
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].indexOf(k) >= 0) e.preventDefault();
});
addEventListener('keyup', function (e) { keys[e.key.toLowerCase()] = false; });
addEventListener('blur', function () { keys = {}; });
/* floating invisible touch control: touch point = origin, drag = direction + speed. One finger, multi-touch safe. */
var sv = { x: 0, y: 0 }, touchId = null, tox = 0, toy = 0;
cv.addEventListener('pointerdown', function (e) {
  if (e.pointerType === 'mouse' || touchId !== null || !started) return;
  if (e.clientY < vh * 0.3) return;
  touchId = e.pointerId; tox = e.clientX; toy = e.clientY; joy.x = joy.y = 0;
  try { cv.setPointerCapture(touchId); } catch (x) {}
});
cv.addEventListener('pointermove', function (e) {
  if (e.pointerId !== touchId) return;
  var dx = e.clientX - tox, dy = e.clientY - toy, d = Math.hypot(dx, dy), R = 70;
  if (d > R * 1.6) { var k = (d - R * 1.6) / d; tox += dx * k; toy += dy * k; dx = e.clientX - tox; dy = e.clientY - toy; d = Math.hypot(dx, dy); }
  if (d < 8) { joy.x = joy.y = 0; return; }
  var f = Math.min(1, (d - 8) / (R - 8)); joy.x = dx / d * f; joy.y = dy / d * f;
});
function touchEnd(e) { if (e.pointerId === touchId) { touchId = null; joy.x = joy.y = 0; } }
cv.addEventListener('pointerup', touchEnd); cv.addEventListener('pointercancel', touchEnd);
addEventListener('blur', function () { touchId = null; joy.x = joy.y = 0; });

/* ---------- UI panels ---------- */
function toggle(id) { WM.toggle(id); }
var emoP = $('emoPanel');
EMOTES.forEach(function (e) { var b = document.createElement('button'); b.textContent = e; b.onclick = function () { doEmote(e); emoP.classList.add('hidden'); }; emoP.appendChild(b); });
var drP = $('drinkPanel');
function renderDrinks() { drP.innerHTML = ''; DRINKS.forEach(function (d) { var b = document.createElement('button'); b.textContent = d.e + ' ' + d.n + ' · ' + d.p + '⚡'; b.onclick = function () { order(d); }; drP.appendChild(b); }); }
renderDrinks();
$('emoBtn').onclick = function () { toggle('emoPanel'); };
$('danceBtn').onclick = cycleDance;
$('helpBtn').onclick = function () { WM.toggle('help'); };
$('helpClose').onclick = function () { WM.close('help'); };
$('actBtn').onclick = interact;
$('musicBtn').onclick = function () { WM.toggle('musicPanel'); };
$('chatBtn').onclick = function () { openChat(!WM.isOpen('chatPanel')); };
$('scrBtn').onclick = function () { if (me.dj || me.q) return; me.x = 1300; me.y = 262; me.face = -Math.PI / 2; me.sit = -1; sendPos(true); };
$('fxBtn').onclick = function () { fx = fx ? 0 : 1; $('fxBtn').style.opacity = fx ? 1 : 0.5; };
function openChat(open) { if (open) { WM.open('chatPanel'); setTimeout(function () { $('chatIn').focus(); }, 30); } else { WM.close('chatPanel'); $('chatIn').blur(); } }
function cycleDance() {
  if (me.q) return; me.dance = (me.dance + 1) % (ND + 1); if (me.dance && me.sit >= 0) me.sit = -1;
  $('danceBtn').textContent = me.dance ? '💃 Danse ' + me.dance + '/' + ND : '💃 Danser'; sendPos(true);
}
function doEmote(e) { emoteMe = { e: e, until: now() + 3500 }; net('em', { i: myId, e: e }); }
function now() { return performance.now(); }
function setCoins(v) { me.coins = Math.max(0, Math.round(v)); localStorage.setItem('vc_coins', me.coins); $('coins').textContent = '⚡ ' + me.coins; }

/* ---------- interactions ---------- */
function rectDist(px, py, r) { var cx = Math.max(r[0], Math.min(px, r[0] + r[2])), cy = Math.max(r[1], Math.min(py, r[1] + r[3])); return Math.hypot(px - cx, py - cy); }
function findInter() {
  if (me.q) return null;
  if (me.sit >= 0) return { id: 'stand', label: 'Se lever (E)' };
  var best = null, bd = 1e9;
  INTER.forEach(function (it) { var d = rectDist(me.x, me.y, it.rect); if (d < it.range && d < bd) { best = it; bd = d; } });
  if (best) return best;
  for (var i = 0; i < SEATS.length; i++) { var s = SEATS[i]; if (Math.hypot(me.x - s.x, me.y - s.y) < 46) return { id: 'seat', seat: i, label: 'S\'asseoir (E)' }; }
  return null;
}
function interact() {
  var it = findInter(); if (!it) return;
  if (it.id === 'stand') { me.sit = -1; me.y += 28 * (Math.sin(me.face) > 0 ? 1 : -1); sendPos(true); return; }
  if (it.id === 'seat') { var s = SEATS[it.seat]; me.sit = it.seat; me.x = s.x; me.y = s.y; me.face = s.face; me.dance = 0; $('danceBtn').textContent = '💃 Danser'; sendPos(true); return; }
  if (it.id === 'bar') { toggle('drinkPanel'); return; }
  if (it.id === 'flyers') { WM.open('flyerPanel'); return; }
  if (it.id === 'dealer') { WM.open('dealPanel'); return; }
  if (it.id === 'dj') { toggleDJ(); return; }
  if (it.id === 'photo') { flash = 1; doEmote('📸'); feed('📸 Clic ! Belle photo.'); return; }
  if (it.id === 'fog') { fogBurst = 1; net('fog', { i: myId }); return; }
  if (it.id === 'sink') { doEmote('💦'); return; }
}
function order(d) {
  if (me.coins < d.p) { feed('Pas assez de ⚡ pour ' + d.n + '. Danse sur la piste pour en gagner.'); return; }
  WM.close('drinkPanel'); setCoins(me.coins - d.p);
  bartender.shake = 1.6; me.drink = d.e; sendPos(true); net('drink', { i: myId, e: d.e });
  feed('🍹 Le barman te sert : ' + d.n + ' (-' + d.p + '⚡)');
  setTimeout(function () { if (me.drink === d.e) { me.drink = ''; sendPos(true); } }, 25000);
}

/* ---------- chat ---------- */
var BAD = /(\bn[i1]gg|\bfdp\b|\bntm\b|\bpute\b|\bsalope\b|\bencul|\bpd\b|\bconnard|\bnazi|\bsuicide|\bviol\b)/i;
function filt(t) { return BAD.test(t) ? t.replace(/\S/g, '*') : t; }
function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
var lastChat = 0;
$('chatForm').onsubmit = function (e) {
  e.preventDefault();
  var t = $('chatIn').value.trim().slice(0, 140); if (!t) return;
  if (Date.now() - lastChat < 1200) { logChat('', 'Doucement, un message à la fois.', true); return; }
  lastChat = Date.now(); $('chatIn').value = '';
  t = filt(t); bubble = { t: t, until: now() + 6000 };
  logChat(me.name, t, false, true); net('chat', { i: myId, n: me.name, t: t });
  if (coarse) $('chatIn').blur();
};
function logChat(n, t, sys, self) {
  var d = document.createElement('div'); if (sys) d.className = 'sys';
  d.innerHTML = sys ? esc(t) : '<b>' + esc(n) + '</b> ' + esc(t);
  var L = $('chatLog'); L.appendChild(d); while (L.children.length > 80) L.removeChild(L.firstChild); L.scrollTop = L.scrollHeight;
  if ($('chatPanel').classList.contains('hidden') && !sys && !self) feed(n + ' : ' + t);
}

function feed(t) { var d = document.createElement('div'); d.textContent = t; var f = $('feed'); f.appendChild(d); while (f.children.length > 5) f.removeChild(f.firstChild); setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 9000); }


/* ---------- danse tactile: tap = danse suivante (immediat), double tap = enchainement signature, appui long = groove continu ---------- */
(function () {
  var dn = null, lastTap = 0, holdT = 0;
  function setDance(n) { if (me.q || me.dj) return; me.dance = n; if (me.sit >= 0) me.sit = -1; $('danceBtn').textContent = n ? '\uD83D\uDC83 Danse ' + n + '/' + ND : '\uD83D\uDC83 Danser'; sendPos(true); }
  function onPlayer(e) { var wx = (e.clientX - vw / 2) / zoom + camR.x, wy = (e.clientY - vh / 2) / zoom + camR.y, hit = false; Object.keys(remotes).forEach(function (id) { var r = remotes[id]; if (Math.hypot(r.x - wx, r.y - wy) < 34) hit = true; }); return hit; }
  cv.addEventListener('pointerdown', function (e) {
    if (!started || me.q || dn) return;
    dn = { id: e.pointerId, t: performance.now(), x: e.clientX, y: e.clientY, moved: false, held: false, panel: !!window.__panelWasOpen, onP: onPlayer(e) };
    clearTimeout(holdT); holdT = setTimeout(function () { if (dn && !dn.moved && !dn.panel && !dn.onP) { dn.held = true; if (me.dance !== 1) setDance(1); } }, 450);
  });
  cv.addEventListener('pointermove', function (e) { if (dn && e.pointerId === dn.id && Math.hypot(e.clientX - dn.x, e.clientY - dn.y) > 12) dn.moved = true; });
  function up(e) {
    if (!dn || e.pointerId !== dn.id) return; var d = dn; dn = null; clearTimeout(holdT);
    if (e.type === 'pointercancel' || d.moved || d.held || d.panel || d.onP || me.q || performance.now() - d.t > 300) return;
    var t = performance.now();
    if (t - lastTap < 350) { lastTap = 0; setDance(12); return; }
    lastTap = t; var n; do { n = 1 + Math.floor(Math.random() * 11); } while (n === me.dance); setDance(n);
  }
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
})();
/* ---------- moderation ---------- */
var sel = null;
cv.addEventListener('pointerdown', function (e) {
  if (!started) return;
  var wx = (e.clientX - vw / 2) / zoom + camR.x, wy = (e.clientY - vh / 2) / zoom + camR.y, best = null, bd = 34;
  Object.keys(remotes).forEach(function (id) { var r = remotes[id], d = Math.hypot(r.x - wx, r.y - wy); if (d < bd) { bd = d; best = id; } });
  var m = $('pmenu');
  if (!best) { m.classList.add('hidden'); return; }
  sel = best; var r = remotes[best];
  var xb = m.querySelector('.xbtn'); m.innerHTML = '<b>' + esc(r.n) + '</b>'; if (xb) m.insertBefore(xb, m.firstChild); m.style.left = Math.min(e.clientX, vw - 150) + 'px'; m.style.top = Math.min(e.clientY, vh - 130) + 'px';
  [['🚫 Bloquer', blockSel], ['⚠️ Signaler', reportSel], ['Annuler', function () { m.classList.add('hidden'); }]].forEach(function (a) { var b = document.createElement('button'); b.className = 'small'; b.textContent = a[0]; b.onclick = a[1]; m.appendChild(b); });
  m.classList.remove('hidden');
});
function blockSel() { if (!sel) return; blocked[sel] = remotes[sel] ? remotes[sel].n : '?'; try { localStorage.setItem('vc_blocked', JSON.stringify(blocked)); } catch (e) {} WM.close('pmenu'); feed('🚫 ' + blocked[sel] + ' est bloqué.'); delete remotes[sel]; }
function reportSel() { if (!sel) return; net('rep', { i: myId, t: sel, n: remotes[sel] ? remotes[sel].n : '' }); WM.close('pmenu'); feed('⚠️ Signalement envoyé. Merci.'); }
function onReport(p) {
  if (!p || !p.t) return; reportBy[p.t] = reportBy[p.t] || {}; reportBy[p.t][p.i] = 1;
  if (Object.keys(reportBy[p.t]).length >= 3 && !blocked[p.t] && p.t !== myId) { blocked[p.t] = p.n || '?'; delete remotes[p.t]; feed('🛡️ ' + (p.n || 'Un joueur') + ' est masqué (signalé plusieurs fois).'); }
}

/* ---------- network (light packets, interpolated) ---------- */
var sb = null, ch = null, online = false, djId = null, lastSent = 0, lastFull = 0, lastSig = '', joinTries = 0;
function setNet(ok) { online = ok; var n = $('net'); n.className = 'net ' + (ok ? 'ok' : 'bad'); n.title = ok ? 'Connecté' : 'Reconnexion…'; }
var M = { rx: 0, tx: 0, frames: 0, slow: 0, rejoin: 0, last: { rx: 0, tx: 0, frames: 0, t: 0 }, fps: 0, rxs: 0, txs: 0, worst: 0 };
function net(ev, p) { M.tx++; if (ev === 'p') { var zc = zch[zoneOf(me.x, me.y)]; if (zc && zc.ok) { try { zc.c.send({ type: 'broadcast', event: 'p', payload: p }); } catch (e) {} } return; } if (ch && online) { try { ch.send({ type: 'broadcast', event: ev, payload: p }); } catch (e) {} } }

/* ---------- interest management: positions par zones (grille 3x3), abonnement aux zones proches ---------- */
var ZN = 3, ZR = 420, ZHY = 160, zch = {};
function zoneOf(x, y) { var cx = Math.max(0, Math.min(ZN - 1, Math.floor(x / (W / ZN)))), cy = Math.max(0, Math.min(ZN - 1, Math.floor(y / (H / ZN)))); return cx + '' + cy; }
function zoneDist(k, x, y) { var cx = +k[0], cy = +k[1], w = W / ZN, h = H / ZN, dx = Math.max(cx * w - x, 0, x - (cx + 1) * w), dy = Math.max(cy * h - y, 0, y - (cy + 1) * h); return Math.sqrt(dx * dx + dy * dy); }
function zoneSub(k) {
  var o = { ok: false, c: null }; zch[k] = o;
  o.c = sb.channel(ROOM + '-z' + k, { config: { broadcast: { self: false } } });
  o.c.on('broadcast', { event: 'p' }, function (m) { M.rx++; try { var p = m && m.payload; if (!p || typeof p !== 'object') return; if (!allow('p', typeof p.i === 'string' ? p.i.slice(0, 40) : '?')) return; onPos(p, k); } catch (e) { netErr++; } });
  o.c.subscribe(function (st) { if (st === 'SUBSCRIBED') { o.ok = true; if (k === zoneOf(me.x, me.y)) sendPos(true); } else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT' || st === 'CLOSED') { o.ok = false; } });
}
function zoneDrop(k) { var o = zch[k]; delete zch[k]; if (o && o.c) { try { sb.removeChannel(o.c); } catch (e) {} } Object.keys(remotes).forEach(function (id) { if (remotes[id].z === k) delete remotes[id]; }); }
function zoneSync() {
  if (!sb || !online) return; var x = me.x, y = me.y, mine = zoneOf(x, y);
  for (var cx = 0; cx < ZN; cx++) for (var cy = 0; cy < ZN; cy++) { var k = cx + '' + cy; if (!zch[k] && (k === mine || zoneDist(k, x, y) <= ZR)) zoneSub(k); }
  Object.keys(zch).forEach(function (k) { if (k !== mine && zoneDist(k, x, y) > ZR + ZHY) zoneDrop(k); });
}
function zoneReset() { Object.keys(zch).forEach(function (k) { var o = zch[k]; delete zch[k]; if (o && o.c) { try { sb.removeChannel(o.c); } catch (e) {} } }); }
setInterval(zoneSync, 500);
var known = {}, rejoinT = 0;
var RATE = { dk: [2, 4], p: [40, 40], chat: [1.5, 4], em: [1, 3], drink: [1, 3], fog: [0.3, 1], rep: [0.2, 2], adm: [5, 20], m: [4, 6], ask: [2, 4], np: [8, 30] }, buckets = {}, netErr = 0, netDrop = 0;
function allow(ev, id) { // seau a jetons par emetteur et par evenement (anti-flood)
  var r = RATE[ev]; if (!r) return false; var k = ev + '|' + id, t = Date.now(), b = buckets[k];
  if (!b) { b = buckets[k] = { n: r[1], t: t }; if (Object.keys(buckets).length > 600) buckets = {}; }
  b.n = Math.min(r[1], b.n + (t - b.t) / 1000 * r[0]); b.t = t;
  if (b.n < 1) { netDrop++; return false; } b.n -= 1; return true;
}
function on(ev, f) { ch.on('broadcast', { event: ev }, function (m) { M.rx++; try { var p = m && m.payload; if (p !== undefined && p !== null && typeof p !== 'object') return; if (!allow(ev, (p && typeof p.i === 'string' ? p.i.slice(0, 40) : '?'))) return; f(m); } catch (e) { netErr++; } }); }
function join() {
  if (!window.supabase) { setNet(false); setTimeout(join, 2000); return; }
  if (!sb) sb = window.supabase.createClient(SUPA_URL, SUPA_KEY, { realtime: { params: { eventsPerSecond: 20 } } });
  if (ch) { try { sb.removeChannel(ch); } catch (e) {} }
  ch = sb.channel(ROOM, { config: { broadcast: { self: false }, presence: { key: myId } } });
  zoneReset();
  on('chat', function (m) { var p = m.payload; if (!p || blocked[p.i]) return; var t = filt(String(p.t || '').slice(0, 140)); var r = remotes[p.i]; if (r) r.bubble = { t: t, until: now() + 6000 }; logChat(String(p.n || '?').slice(0, 14), t); });
  on('em', function (m) { var p = m.payload, r = p && remotes[p.i]; if (r && EMOTES.concat(['📸', '💦']).indexOf(p.e) >= 0) r.emote = { e: p.e, until: now() + 3500 }; });
  on('drink', function () { bartender.shake = 1.4; });
  on('fog', function () { fogBurst = 1; });
  on('rep', function (m) { onReport(m.payload); });
  on('m', function (m) { onMusic(m.payload); });
  on('adm', function (m) { onAdmin(m.payload); });
  on('dk', function (m) { onDeckB(m.payload); });
  on('ask', function () { if (me.dj) { sendMusic(); if (DECKS) sendDeckB(); } });
  ch.on('presence', { event: 'sync' }, function () {
    var st = ch.presenceState(), ids = Object.keys(st), d = null;
    var best = -1; ids.forEach(function (k) { (st[k] || []).forEach(function (x) { if (x.dj) { var v = +x.dj || 1; if (v >= best) { best = v; d = k; } } }); });
    if (me.dj && d && d !== myId) { me.dj = false; me.x = DJFREE.x; me.y = DJFREE.y; djStop(); track(); feed('Un autre DJ a pris les platines.'); } // conflit: le dernier arrive gagne
    $('count').textContent = ids.length + (ids.length > 1 ? ' en ligne' : ' en ligne');
    if (djId && djId !== d && djId !== myId) djStop('Le DJ a quitté les platines.');
    if (d !== djId) djSeenAt = now(); djId = d; var nm = '';
    if (d) { var pr = (st[d] || [])[0]; nm = pr && pr.n ? pr.n : 'DJ'; }
    $('djName').textContent = d ? '🎧 DJ ' + nm : 'Aucun DJ'; refreshMusicUI(); autoApply();
    Object.keys(remotes).forEach(function (id) { if (ids.indexOf(id) < 0) delete remotes[id]; });
  });
  ch.on('presence', { event: 'join' }, function (e) {
    if (e.key === myId) return;
    var nm = e.newPresences && e.newPresences[0] ? String(e.newPresences[0].n || '?').slice(0, 14) : '?', t = now(), k = e.key, kn = known[k];
    if (!kn || t - kn.seen > 120000) logChat('', '→ ' + nm + ' est entré', true); // pas de spam si reconnexion rapide
    known[k] = { seen: t, n: nm };
    setTimeout(function () { sendPos(true); }, 300);
  });
  ch.on('presence', { event: 'leave' }, function (e) {
    var k = e.key; if (k === myId) return;
    delete remotes[k];
    var nm = e.leftPresences && e.leftPresences[0] ? String(e.leftPresences[0].n || '?').slice(0, 14) : '?';
    setTimeout(function () { // delai de grace: une coupure 5G de quelques secondes n'est pas un depart
      var st = ch && ch.presenceState ? ch.presenceState() : {};
      if (!st[k]) { logChat('', '← ' + nm + ' est parti', true); if (known[k]) known[k].seen = now() - 119000; }
    }, 8000);
  });
  ch.subscribe(function (status) {
    if (status === 'SUBSCRIBED') { joinTries = 0; setNet(true); track(); sendPos(true); setTimeout(function () { net('ask', {}); }, 800); }
    else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') { setNet(false); if (!rejoinT) { joinTries++; M.rejoin++; var dl = Math.min(15000, 1500 * Math.pow(1.6, joinTries - 1)); rejoinT = setTimeout(function () { rejoinT = 0; join(); }, dl * (0.7 + Math.random() * 0.6)); } }
  });
}
var ghostT = setInterval(function () { var t = now(); Object.keys(remotes).forEach(function (id) { if (t - (remotes[id].last || 0) > 12000) delete remotes[id]; }); var sv = djStale(); if (sv !== lastStale) { lastStale = sv; refreshMusicUI(); } }, 2000); // joueurs fantomes: plus aucun paquet depuis 12 s
var djSince = 0;
function track() { try { ch.track({ n: me.name, dj: me.dj ? djSince : 0 }); } catch (e) {} }
var djSeenAt = 0, lastStale = false;
function djStale() { if (!djId || djId === myId) return false; var r = remotes[djId]; return now() - (r ? r.last : djSeenAt) > 10000; } // DJ silencieux depuis plus de 10 s: les platines peuvent etre reprises
function onPos(p, zk) {
  if (!p || typeof p.i !== 'string' || !p.i || p.i.length > 40 || p.i === myId || blocked[p.i]) return;
  var px = +p.x, py = +p.y; if (!isFinite(px) || !isFinite(py) || px < -50 || px > W + 50 || py < -50 || py > H + 50) return;
  var r = remotes[p.i], full = p.n !== undefined;
  if (!r) { if (!full || Object.keys(remotes).length >= 120 || !allow('np', 'g')) return; r = remotes[p.i] = { x: +p.x, y: +p.y, face: +p.f || 0, buf: [], n: '?', c: COLORS[0], q: 0 }; }
  var t = now(); r.last = t; r.tf = +p.f || 0; if (zk) r.z = zk;
  if (full) { r.n = String(p.n).slice(0, 14); r.c = COLORS.indexOf(p.c) >= 0 ? p.c : COLORS[0]; r.dance = Math.max(0, Math.min(12, p.d | 0)); r.sit = p.s ? 1 : 0; r.dj = !!p.j; r.drink = String(p.r || '').slice(0, 4); r.q = +p.q || 0; }
  r.buf.push([t, +p.x, +p.y]); if (r.buf.length > 14) r.buf.shift();
  if (r.sit || (r.q && !full)) { /* seated or queued: keep buffer, still interpolated */ }
}
var POS_MS = 330; // ~3 positions/s en mouvement (avant: 10/s)
function sendPos(force) {
  var t = now(), sig = Math.round(me.x) + ',' + Math.round(me.y);
  var meta = me.dance + ',' + me.sit + ',' + me.dj + ',' + me.drink + ',' + me.qt, moving = sig !== lastSig;
  var metaChanged = meta !== sendPos.meta, fullDue = force || metaChanged || t - lastFull > 3000;
  if (!force && !fullDue && ((moving && t - lastSent < POS_MS) || (!moving && t - lastSent < 3000))) return;
  if (!force && !moving && !fullDue) return;
  lastSent = t; lastSig = sig;
  if (fullDue) { lastFull = t; sendPos.meta = meta; net('p', { i: myId, n: me.name, x: Math.round(me.x), y: Math.round(me.y), c: me.color, f: +me.face.toFixed(2), d: me.dance, s: me.sit >= 0 ? 1 : 0, j: me.dj ? 1 : 0, r: me.drink, q: me.q ? me.qt : 0 }); }
  else net('p', { i: myId, x: Math.round(me.x), y: Math.round(me.y), f: +me.face.toFixed(2) });
}

/* ---------- music (YouTube IFrame API, synced via DJ broadcasts) ---------- */
var yt = null, ytReady = false, cur = null, queue = [], playing = false, muted = false, pendingState = null;
var tag = document.createElement('script'); tag.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(tag);
window.onYouTubeIframeAPIReady = function () {
  yt = new YT.Player('ytp', { width: 256, height: 200, playerVars: { playsinline: 1, controls: 0, disablekb: 1, rel: 0, origin: location.origin },
    events: { onReady: function () { ytReady = true; yt.setVolume(+$('vol').value); if (pendingState) { onMusic(pendingState); pendingState = null; } },
      onStateChange: function (e) { if (e.data === 0 && autoOn && CLUB.auto.on && !djId && !me.dj) { setTimeout(function () { if (autoOn && CLUB.auto.on && !djId && Date.now() - CLUB.auto.t0 > 5000) { CLUB.auto.t0 = Date.now(); try { yt.seekTo(0, true); yt.playVideo(); } catch (x) {} } }, 3000); } if (e.data === 0 && me.dj) djNext(); if (e.data === 1 && cur && !cur.title) { try { cur.title = yt.getVideoData().title; refreshMusicUI(); if (me.dj) sendMusic(); } catch (x) {} } },
      onError: function () { ytError(); } } });
};
window.__yt = function () { return yt; };
function ytError() {
  $('ytErr').textContent = 'Ce lien YouTube ne peut pas être lu (privé, supprimé ou intégration bloquée).';
  if (me.dj) { feed('⚠️ Vidéo indisponible, on passe à la suivante.'); djNext(); }
}
function parseYT(u) { u = (u || '').trim(); var m = u.match(/(?:youtu\.be\/|v=|\/embed\/|\/shorts\/|\/live\/)([A-Za-z0-9_-]{11})/) || (/^[A-Za-z0-9_-]{11}$/.test(u) ? [0, u] : null); return m ? m[1] : null; }
function titleFor(vid, cb) { fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + vid)).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (j) { cb(String(j.title || '')); }).catch(function () { cb(''); }); }
function refreshMusicUI() {
  $('djCtl').classList.toggle('hidden', !me.dj);
  $('djBtn').textContent = me.dj ? 'Quitter les platines' : 'Devenir DJ';
  $('djBtn').disabled = !me.dj && !!djId && !djStale();
  $('title').textContent = cur ? '🎵 ' + (cur.title || 'Musique en cours') : (djId ? 'Le DJ n\'a pas lancé de musique' : 'Aucune musique');
  $('queue').innerHTML = queue.length ? 'À suivre : ' + queue.map(function (q) { return esc(q.title || q.vid); }).join(' · ') : '';
}
function toggleDJ() {
  if (me.dj) { djStop(); me.dj = false; me.x = DJFREE.x; me.y = DJFREE.y; track(); sendPos(true); refreshMusicUI(); feed('Tu as quitté les platines.'); return; }
  if (djId && djId !== myId && !djStale()) { feed('🎧 Un DJ est déjà aux platines.'); WM.open('musicPanel'); return; }
  djSince = Date.now(); me.dj = true; me.sit = -1; me.dance = 0; me.x = DJPOS.x; me.y = DJPOS.y; me.face = Math.PI / 2; track(); sendPos(true);
  WM.open('musicPanel'); refreshMusicUI(); feed('🎧 Tu es aux platines. Ajoute un lien YouTube.');
}
$('djBtn').onclick = function () { if (me.dj) toggleDJ(); else if (djId && !djStale()) feed('🎧 Un DJ est déjà aux platines.'); else toggleDJ(); };
function djStop(msg) { cur = null; queue = []; playing = false; if (ytReady) { try { yt.stopVideo(); } catch (e) {} } if (me.dj) sendMusic(); if (msg) feed(msg); refreshMusicUI(); }
function djPlay(item) { cur = item; playing = true; $('ytErr').textContent = ''; if (ytReady) { try { yt.loadVideoById({ videoId: cur.vid, startSeconds: 0 }); } catch (e) {} } sendMusic(); refreshMusicUI(); }
function djNext() { if (queue.length) djPlay(queue.shift()); else { cur = null; playing = false; try { yt.stopVideo(); } catch (e) {} sendMusic(); refreshMusicUI(); } }
$('ytForm').onsubmit = function (e) {
  e.preventDefault(); if (!me.dj) return; var vid = parseYT($('ytIn').value); $('ytIn').value = '';
  if (!vid) { $('ytErr').textContent = 'Lien YouTube invalide.'; return; }
  $('ytErr').textContent = '';
  titleFor(vid, function (title) { var it = { vid: vid, title: title }; if (!cur) djPlay(it); else { queue.push(it); sendMusic(); refreshMusicUI(); } });
};
$('pp').onclick = function () { if (!me.dj || !cur) return; playing = !playing; try { playing ? yt.playVideo() : yt.pauseVideo(); } catch (e) {} sendMusic(); };
$('nx').onclick = function () { if (me.dj) djNext(); };
$('vol').oninput = function () { if (ytReady) try { yt.setVolume(+$('vol').value); } catch (e) {} };
$('mute').onclick = function () { muted = !muted; if (ytReady) try { muted ? yt.mute() : yt.unMute(); } catch (e) {} $('mute').textContent = muted ? 'Son' : 'Muet'; };
function sendMusic() {
  var pos = 0; try { pos = yt && ytReady && cur ? yt.getCurrentTime() : 0; } catch (e) {}
  net('m', { i: myId, v: cur ? cur.vid : null, t: cur ? cur.title : '', pos: pos, pl: playing ? 1 : 0, q: queue.slice(0, 8) });
}
function onMusic(p) {
  if (me.dj || !p || !djId || p.i !== djId) return; // seul le DJ affiche dans la presence peut piloter la musique
  if (!ytReady) { pendingState = p; return; }
  var vid = typeof p.v === 'string' && /^[A-Za-z0-9_-]{11}$/.test(p.v) ? p.v : null;
  queue = Array.isArray(p.q) ? p.q.slice(0, 8).map(function (q) { return { vid: String(q.vid || '').slice(0, 11), title: String(q.title || '').slice(0, 100) }; }) : [];
  if (!vid) { cur = null; playing = false; try { yt.stopVideo(); } catch (e) {} refreshMusicUI(); return; }
  var pos = (+p.pos || 0) + 0.15, newVid = !cur || cur.vid !== vid;
  cur = { vid: vid, title: String(p.t || '').slice(0, 120) }; playing = !!p.pl;
  try {
    if (newVid) { yt.loadVideoById({ videoId: vid, startSeconds: pos }); if (!playing) yt.pauseVideo(); }
    else { var d = Math.abs(yt.getCurrentTime() - pos); if (playing && d > 2.5) yt.seekTo(pos, true); var st = yt.getPlayerState(); if (playing && st !== 1 && st !== 3) yt.playVideo(); if (!playing && st === 1) yt.pauseVideo(); }
  } catch (e) {}
  if (muted) try { yt.mute(); } catch (e) {}
  refreshMusicUI();
}


/* ---------- DECKS (experimental, ?decks=1): deuxieme lecteur YouTube + crossfader. Desactive par defaut. Non verifiable en headless (YouTube ne joue pas): a tester sur telephone. ---------- */
var DECKS = false; try { DECKS = new URLSearchParams(location.search).get('decks') === '1'; } catch (e) {}
var ytB = null, ytBReady = false, curB = null, playingB = false, XF = 0, pendingB = null;
function near2() { try { var dx = me.x - STAGE.x - 300, dy = me.y - STAGE.y - 100, d = Math.hypot(dx, dy); return Math.max(0.35, Math.min(1, 1.2 - d / 1500)); } catch (e) { return 1; } }
function sendDeckB() { if (!me.dj) return; var pos = 0; try { pos = ytBReady && curB ? ytB.getCurrentTime() : 0; } catch (e) {} net('dk', { i: myId, v: curB ? curB.vid : null, t: curB ? curB.title : '', pos: pos, pl: playingB ? 1 : 0, xf: XF }); }
function onDeckB(p) {
  if (!DECKS || me.dj || !p || !djId || p.i !== djId) return;
  var xf = +p.xf; if (isFinite(xf)) XF = Math.max(0, Math.min(1, xf));
  if (!ytBReady) { pendingB = p; return; }
  var vid = typeof p.v === 'string' && /^[A-Za-z0-9_-]{11}$/.test(p.v) ? p.v : null;
  if (!vid) { curB = null; playingB = false; try { ytB.stopVideo(); } catch (e) {} return; }
  var pos = (+p.pos || 0) + 0.15, nv = !curB || curB.vid !== vid; curB = { vid: vid, title: String(p.t || '').slice(0, 120) }; playingB = !!p.pl;
  try { if (nv) { ytB.loadVideoById({ videoId: vid, startSeconds: pos }); if (!playingB) ytB.pauseVideo(); } else { var d = Math.abs(ytB.getCurrentTime() - pos), st = ytB.getPlayerState(); if (playingB && d > 2.5) ytB.seekTo(pos, true); if (playingB && st !== 1 && st !== 3) ytB.playVideo(); if (!playingB && st === 1) ytB.pauseVideo(); } } catch (e) {}
  var tt = $('titleB'); if (tt) tt.textContent = curB.title ? '🎵 B: ' + curB.title : '';
}
if (DECKS) {
  var panel = $('musicPanel'), box = document.createElement('div'); box.id = 'deckB';
  box.innerHTML = '<div class="row"><b>Deck B</b><span id="titleB"></span></div><div id="ytwrapB"><div id="ytp2"></div></div>' +
    '<div id="djCtlB" class="hidden"><form id="ytFormB"><input id="ytInB" placeholder="Lien YouTube (deck B)" autocomplete="off"><button>Charger</button></form><div class="row"><button type="button" id="ppB">⏯ B</button></div>' +
    '<div class="row"><span>A</span><input id="xf" type="range" min="0" max="100" value="0"><span>B</span></div></div>';
  var after = $('queue'); after.parentNode.insertBefore(box, after);
  var tmr = setInterval(function () {
    if (!(window.YT && YT.Player && ytReady)) return; clearInterval(tmr);
    ytB = new YT.Player('ytp2', { width: 256, height: 144, playerVars: { playsinline: 1, controls: 0, disablekb: 1, rel: 0, origin: location.origin }, events: { onReady: function () { ytBReady = true; if (pendingB) { onDeckB(pendingB); pendingB = null; } }, onError: function () { feed('⚠️ Deck B: vidéo indisponible.'); } } });
  }, 500);
  $('ytFormB').onsubmit = function (e) { e.preventDefault(); if (!me.dj || !ytBReady) return; var v = parseYT($('ytInB').value); if (!v) { feed('Lien YouTube invalide.'); return; } $('ytInB').value = ''; curB = { vid: v, title: '' }; playingB = true; titleFor(v, function (t) { if (curB && curB.vid === v) { curB.title = t; $('titleB').textContent = t ? '🎵 B: ' + t : ''; sendDeckB(); } }); try { ytB.loadVideoById(v); } catch (x) {} sendDeckB(); };
  $('ppB').onclick = function () { if (!me.dj || !ytBReady || !curB) return; try { if (playingB) { ytB.pauseVideo(); playingB = false; } else { ytB.playVideo(); playingB = true; } } catch (x) {} sendDeckB(); };
  $('xf').oninput = function () { XF = (+$('xf').value) / 100; sendDeckB(); };
  setInterval(function () { $('djCtlB').classList.toggle('hidden', !me.dj); if (me.dj && curB && playingB) sendDeckB(); }, 5000);
  setInterval(function () { $('djCtlB').classList.toggle('hidden', !me.dj); }, 1000);
}
/* ---------- regie (Diffuseur): commandes signees ECDSA, verifiees par chaque client. Sans cle valide: tout est refuse (fail-closed). ---------- */
var CLUB = { scene: 'auto', screen: '', video: '', vt0: 0, auto: { on: false, v: '', t0: 0 } }, admSeen = {}, admLastTs = {}, admBusy = Promise.resolve();
var CLUB_SCENES = ['auto', 'blackout', 'red', 'amber', 'strobe', 'max'];
function onAdmin(p) {
  if (!p || typeof p.c !== 'string' || typeof p.s !== 'string' || typeof p.n !== 'string' || typeof p.sig !== 'string' || p.s.length > 1200 || p.n.length > 40 || p.sig.length > 200) return;
  var ts = +p.ts; if (!isFinite(ts) || Math.abs(Date.now() - ts) > 120000) return; // fenetre +-2 min
  if (typeof ZZAuth === 'undefined' || typeof ZZ_KEYS === 'undefined' || !ZZ_KEYS.pubs || !ZZ_KEYS.pubs.length) return;
  var id = p.n; if (admSeen[id]) return; M.admRx = (M.admRx | 0) + 1;
  admBusy = admBusy.then(function () { return ZZAuth.verify(ZZ_KEYS, 'zz-club:' + p.c + ':' + p.s + ':' + ts + ':' + p.n, p.sig); }).then(function (ok) {
    if (!ok) { M.admRej = (M.admRej | 0) + 1; return; } if (admSeen[id]) return;
    if (ts <= (admLastTs[p.c] || 0)) return; // ordre croissant par commande (anti rejeu)
    admSeen[id] = 1; admLastTs[p.c] = ts; var ks = Object.keys(admSeen); if (ks.length > 300) delete admSeen[ks[0]];
    var a; try { a = JSON.parse(p.s); } catch (e) { return; } if (!a || typeof a !== 'object') return;
    applyAdmin(p.c, a);
  }).catch(function () {});
}
function applyAdmin(c, a) {
  if (c === 'state' || c === 'scene') { if (CLUB_SCENES.indexOf(a.scene) >= 0) CLUB.scene = a.scene; }
  if (c === 'state' || c === 'screen') { if (typeof a.screen === 'string') CLUB.screen = a.screen.slice(0, 40); }
  if (c === 'state' || c === 'video') { var vv = typeof a.v === 'string' ? a.v : (typeof a.video === 'string' ? a.video : null); if (vv === '' && CLUB.localTest && c === 'state') vv = null; else if (vv !== null) CLUB.localTest = 0;
    if (vv !== null && (vv === '' || /^[A-Za-z0-9_-]{11}$/.test(vv)) && vv !== CLUB.video) { CLUB.video = vv; if (vv) feed('📺 Une vidéo est lancée sur l\'écran géant.'); var t0 = +(a.t0 || a.vt0); CLUB.vt0 = isFinite(t0) && t0 > 0 ? Math.min(t0, Date.now()) : Date.now(); svApply(); } }
  if (c === 'state' || c === 'autodj') { var au = c === 'state' ? a.auto : a; if (au && typeof au === 'object') { var on = !!au.on, av = typeof au.v === 'string' && /^[A-Za-z0-9_-]{11}$/.test(au.v) ? au.v : '', at0 = +au.t0; if (!isFinite(at0) || at0 <= 0) at0 = Date.now(); at0 = Math.min(at0, Date.now()); if (on !== CLUB.auto.on || av !== CLUB.auto.v) { CLUB.auto = { on: on, v: av, t0: at0 }; autoApply(); } } }
  if (c === 'state' || c === 'stream') { var sv0 = c === 'state' ? a.stream : a; if (sv0 && typeof sv0 === 'object') { var son = !!sv0.on; if (son !== CLUB.stream) { CLUB.stream = son; if (son) feed('📡 Le direct est affiché sur l\'écran géant.'); svApply(); } } }
  if (c === 'state' || c === 'marquee') { var mt = typeof a.m === 'string' ? a.m : (typeof a.marquee === 'string' ? a.marquee : null); if (mt !== null && mt.slice(0, 140) !== CLUB.marquee) { CLUB.marquee = mt.slice(0, 140) || 'VUECLUB'; try { svMarquee(); } catch (e) {} } }
  if (c === 'state' || c === 'prices') {
    if (Array.isArray(a.prices)) { var ch2 = false; a.prices.slice(0, DRINKS.length).forEach(function (v, i) { v = +v; if (isFinite(v) && v >= 0 && v <= 999 && DRINKS[i].p !== Math.round(v)) { DRINKS[i].p = Math.round(v); ch2 = true; } }); if (ch2) renderDrinks(); }
  }
  if (c === 'state' || c === 'banner') { if (typeof a.banner === 'string' && a.banner && a.banner !== CLUB.banner) { CLUB.banner = a.banner.slice(0, 100); feed('📢 ' + CLUB.banner); logChat('', '📢 ' + CLUB.banner, true); } }
  if (c === 'djoff' && me.dj) toggleDJ();
}

/* ---------- metriques in-app (touche 5 fois le compteur de joueurs, ou ?debug=1). Objectifs (SLO): >=30 fps, 0 erreur, 0 rejet, <=2 reconnexions/10 min ---------- */
(function () {
  var box = document.createElement('div'); box.id = 'metrics'; box.className = 'hidden';
  box.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:60;background:rgba(0,0,0,.78);color:#e8dcc8;font:11px/1.4 monospace;padding:6px 8px;border-radius:6px;pointer-events:none;white-space:pre';
  document.body.appendChild(box); var shown = false, taps = [];
  function show(v) { shown = v; box.classList.toggle('hidden', !v); }
  try { if (new URLSearchParams(location.search).get('debug') === '1') show(true); } catch (e) {}
  $('count').addEventListener('click', function () { var t = Date.now(); taps = taps.filter(function (x) { return t - x < 3000; }); taps.push(t); if (taps.length >= 5) { taps = []; show(!shown); } });
  setInterval(function () {
    var t = performance.now(), l = M.last; if (!l.t) { l.t = t; l.rx = M.rx; l.tx = M.tx; l.frames = M.frames; return; }
    var dt = (t - l.t) / 1000; M.fps = Math.round((M.frames - l.frames) / dt); M.rxs = Math.round((M.rx - l.rx) / dt); M.txs = Math.round((M.tx - l.tx) / dt);
    l.t = t; l.rx = M.rx; l.tx = M.tx; l.frames = M.frames;
    if (!shown) return;
    var ok = M.fps >= 30 && netErr === 0 && online;
    box.textContent = (ok ? 'OK ' : 'ALERTE ') + 'BETA 22 ' + 21 + '\nfps ' + M.fps + ' (images >50ms: ' + M.slow + ', pire ' + Math.round(M.worst) + 'ms)\nrecu ' + M.rxs + '/s  envoye ' + M.txs + '/s\nrejetes ' + netDrop + '  erreurs ' + netErr + '  reconnexions ' + M.rejoin + '\nzones ' + Object.keys(zch).join(',') + '\njoueurs distants ' + Object.keys(remotes).length + '  reseau ' + (online ? 'ok' : 'coupe') + (performance.memory ? '\nmemoire ' + Math.round(performance.memory.usedJSHeapSize / 1048576) + ' Mo' : '');
  }, 1000);
})();
setInterval(function () { if (me.dj && cur && playing) sendMusic(); }, 5000);


/* ---------- moteur audio: ambiance rue/interieur + boucle house synthetique (secours quand aucun DJ ne joue), synchronisee sur l'horloge ---------- */
var AMBIANCE_ON = false; // false = silence total tant qu'aucun DJ ne joue (synthe + ambiance rue/basses coupes)
var stuck = 0, AMB = null, BPM = 124, nextBeat = 0, audioOk = false;
function ambStart() {
  var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  try {
    if (!AMB) {
      var ac = new AC(), n = ac.sampleRate * 2, buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0), last = 0;
      for (var i = 0; i < n; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
      var src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
      var lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; var gn = ac.createGain(); gn.gain.value = 0;
      src.connect(lp); lp.connect(gn); gn.connect(ac.destination); src.start();
      var mlp = ac.createBiquadFilter(); mlp.type = 'lowpass'; mlp.frequency.value = 600; mlp.Q.value = 0.707;
      var mg = ac.createGain(); mg.gain.value = 0; mlp.connect(mg); mg.connect(ac.destination);
      var nb = ac.createBuffer(1, ac.sampleRate, ac.sampleRate), nd = nb.getChannelData(0); for (var j = 0; j < nd.length; j++) nd[j] = Math.random() * 2 - 1;
      AMB = { ac: ac, lp: lp, gn: gn, mlp: mlp, mg: mg, nb: nb, off: 0 }; window.__amb = AMB;
      setInterval(sched, 100);
    }
    if (AMB.ac.state !== 'running') AMB.ac.resume();
  } catch (e) {}
}
function unlockAudio() {
  ambStart();
  if (AMB && AMB.ac.state === 'running' && !audioOk) { audioOk = true; var b = $('sndBtn'); if (b) b.classList.add('hidden'); }
  if (ytReady && playing) { try { if (!muted) yt.unMute(); yt.playVideo(); } catch (e) {} stuck = 0; $('sndBtn').classList.add('hidden'); }
}
['pointerup', 'click', 'touchend', 'keydown'].forEach(function (ev) { addEventListener(ev, unlockAudio, true); });
function kick(t) { var o = AMB.ac.createOscillator(), g = AMB.ac.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12); g.gain.setValueAtTime(1, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.28); o.connect(g); g.connect(AMB.mlp); o.start(t); o.stop(t + 0.3); }
function hat(t, len, v) { var s = AMB.ac.createBufferSource(), f = AMB.ac.createBiquadFilter(), g = AMB.ac.createGain(); s.buffer = AMB.nb; f.type = 'highpass'; f.frequency.value = 7000; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); s.connect(f); f.connect(g); g.connect(AMB.mlp); s.start(t); s.stop(t + len + 0.02); }
function bassN(t, f0) { var o = AMB.ac.createOscillator(), fl = AMB.ac.createBiquadFilter(), g = AMB.ac.createGain(); o.type = 'sawtooth'; o.frequency.value = f0; fl.type = 'lowpass'; fl.frequency.setValueAtTime(700, t); fl.frequency.exponentialRampToValueAtTime(120, t + 0.2); g.gain.setValueAtTime(0.32, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.24); o.connect(fl); fl.connect(g); g.connect(AMB.mlp); o.start(t); o.stop(t + 0.26); }
var BASSN = [55, 55, 65.4, 55, 73.4, 55, 65.4, 49];
function sched() {
  if (!AMB || AMB.ac.state !== 'running') return;
  var ac = AMB.ac, spb = 60 / BPM, nowE = Date.now() / 1000, off = ac.currentTime - nowE;
  if (!AMBIANCE_ON || playing || muted) { nextBeat = 0; return; }
  if (!nextBeat || nextBeat < nowE - 0.2) nextBeat = Math.ceil(nowE / (spb / 2)) * (spb / 2);
  while (nextBeat < nowE + 0.35) {
    var idx = Math.round(nextBeat / (spb / 2)), t = nextBeat + off, step = ((idx % 16) + 16) % 16;
    if (t > ac.currentTime) { if (step % 2 === 0) kick(t); else { hat(t, 0.09, 0.22); bassN(t, BASSN[((idx >> 1) % 8 + 8) % 8]); } if (step % 4 === 0) hat(t, 0.03, 0.08); }
    nextBeat += spb / 2;
  }
}
function ambTick() {
  if (!AMB) { return; } var ac = AMB.ac, t = ac.currentTime, out = me.y > 1800, dd = Math.hypot(me.x - DJPOS.x, me.y - DJPOS.y);
  var near = Math.max(0.35, Math.min(1, 1 - (dd - 300) / 2600));
  AMB.lp.frequency.setTargetAtTime(out ? 1400 : 380, t, 0.4); AMB.gn.gain.setTargetAtTime(!AMBIANCE_ON || muted ? 0 : (out ? 0.05 : 0.025), t, 0.4);
  var v = !AMBIANCE_ON || playing || muted ? 0 : (out ? 0.1 : 0.55 * near), fc = out ? 500 : 500 + 9000 * near * near;
  AMB.mg.gain.setTargetAtTime(v, t, 0.3); AMB.mlp.frequency.setTargetAtTime(fc, t, 0.3);
  // detecte un lecteur YouTube bloque par l'autoplay mobile: bouton visible, un toucher = lecture avec son
  var sb = $('sndBtn');
  if (ytReady && playing && cur) { var st = -2; try { st = yt.getPlayerState(); } catch (e) {} if (st === 1 || st === 3) { stuck = 0; if (audioOk) sb.classList.add('hidden'); } else if (++stuck > 8) { sb.textContent = '\uD83D\uDD0A Toucher pour activer la musique'; sb.classList.remove('hidden'); } }
  else { stuck = 0; sb.classList.add('hidden'); }
  if (ytReady && playing) { try { yt.setVolume(Math.round(+$('vol').value * (out ? 0.4 : near) * (DECKS ? Math.cos(XF * Math.PI / 2) : 1))); } catch (e) {} }
}
setInterval(ambTick, 300);
setInterval(function () { if (DECKS && ytB && ytBReady && curB && playingB) { try { var v = Math.round(+$('vol').value * (near2()) * Math.sin(XF * Math.PI / 2)); ytB.setVolume(v); } catch (e) {} } }, 300);

/* ---------- drawing ---------- */
var SKIN = ['#f1c9a5', '#d9a273', '#a86c45', '#6b4128'], HAIR = ['#1a1a1a', '#5a3318', '#e6c35c', '#c0392b', '#8e44ad', '#2c3e50'];
function hashI(s, n) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h) % n; }
var ND = 12, DST = {};
function dparams(d, ph, tm, o) {
  var s = Math.sin(ph), a = Math.abs(s), P = { by: 0, sx: 0, aL: 0, aR: 0, lL: 0, lR: 0, sc: 1, tilt: 0, spin: 0, rip: 0 };
  switch (d) {
    case 1: P.by = s * 2.5; P.aL = P.aR = s; P.lL = P.lR = 1; break;
    case 2: P.spin = 5.5; P.aL = P.aR = 1; P.lL = P.lR = 1; break;
    case 3: P.sx = Math.sin(ph * 0.8) * 5; P.aL = Math.sin(ph * 1.6); P.aR = -P.aL; P.lL = P.lR = 1; break;
    case 4: P.by = -a * 5; P.sc = 1 + a * 0.08; P.aL = P.aR = 1 + s; P.lL = P.lR = 1; P.rip = 1; break;
    case 5: P.by = -a * 7; P.sc = 1 + (1 - a) * 0.07; P.aL = P.aR = 0.5; P.lL = P.lR = 0.3; P.rip = 1; break;
    case 6: P.tilt = Math.sin(ph * 2) * 0.3; P.by = Math.abs(Math.sin(ph * 2)) * 3; P.aL = P.aR = 0.2; P.rip = 1; break;
    case 7: P.sx = Math.sin(ph * 0.5) * 8; P.tilt = Math.sin(ph * 0.5) * 0.12; P.by = Math.sin(ph * 2) * 1.5; P.aL = 1 + s; P.aR = -0.3; P.lL = 1.2; P.lR = 0.2; break;
    case 8: var k = Math.floor(tm * 0.5 + o) % 3;
      if (k === 0) { P.aL = P.aR = 1.2; P.lL = P.lR = 1.6; } else if (k === 1) { P.aL = 1; P.lL = 1.7; P.sx = 4; P.tilt = 0.12; } else { P.by = 4; P.sc = 0.92; P.aL = P.aR = 1.5; P.lL = P.lR = 0.2; } break;
    case 9: P.sx = Math.sin(ph * 0.4) * 3; P.by = Math.sin(ph * 0.8) * 1.2; P.aL = P.aR = 0.6 * Math.sin(ph * 0.4); P.lL = P.lR = 0.6; break;
    case 10: P.by = Math.sin(ph * 2) * 3; P.sx = s * 3; P.tilt = s * 0.1; P.aL = Math.sin(ph * 2); P.aR = Math.cos(ph * 2); P.lL = P.lR = 1; break;
    case 11: P.by = -Math.pow(Math.max(0, s), 6) * 8; P.sx = Math.sin(ph * 0.5) * 2; P.aL = Math.sin(ph * 0.5) * 1.5; P.aR = -P.aL; P.lL = P.lR = 1; P.rip = 1; break;
    case 12: var seq = [2, 5, 7, 10, 11, 6, 8, 4], sg = seq[Math.floor(tm / 1.6 + o) % seq.length]; P = dparams(sg, ph, tm, o); P.rip = 1; break;
  }
  return P;
}
function drawAvatar(g, p, id, t) {
  var x = p.x, y = p.y, sit = !!p.sitting, d = p.dance | 0, ang = p.face + Math.PI / 2;
  if (p.dj) d = 4;
  var tm = performance.now() / 1000, S = DST[id] || (DST[id] = { by: 0, sx: 0, aL: 0, aR: 0, lL: 0, lR: 0, sc: 1, tilt: 0, spin: 0, sa: 0, t: tm, off: hashI(id, 10) * 0.12 });
  var dt = Math.min(0.05, tm - S.t); S.t = tm;
  var ph = tm * (playing ? 13 : 7) + S.off * 5, T = sit ? dparams(0, 0, tm, 0) : dparams(d, ph, tm, S.off), kk = 1 - Math.exp(-dt * 16);
  ['by', 'sx', 'aL', 'aR', 'lL', 'lR', 'sc', 'tilt', 'spin'].forEach(function (n) { S[n] += (T[n] - S[n]) * kk; });
  S.sa += S.spin * dt; if (T.spin === 0) { var nr = Math.round(S.sa / (2 * Math.PI)) * 2 * Math.PI; S.sa += (nr - S.sa) * kk; }
  x += S.sx; var by = S.by, sc = S.sc, spin = S.sa + S.tilt, ph1 = ph + 1;
  if (!sit && T.rip && fx) { var rr = (ph / (2 * Math.PI)) % 1; g.save(); g.strokeStyle = 'rgba(217,130,43,' + (0.5 * (1 - rr)).toFixed(2) + ')'; g.lineWidth = 2; g.beginPath(); g.ellipse(p.x, p.y + 8, 12 + rr * 30, 5 + rr * 12, 0, 0, 6.283); g.stroke(); g.restore(); }
  g.save(); g.translate(x, y);
  g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(-13, 2, 26, 9);
  g.translate(0, by); g.scale(sc, sc); g.rotate(ang + spin);
  var col = p.c || '#fff', skin = SKIN[hashI(id, 4)];
  var hxL = 17 + 6 * S.aL, hxR = 17 + 6 * S.aR, hyL = -S.lL * (6 + 4 * Math.sin(ph1)), hyR = -S.lR * (6 + 4 * Math.sin(ph1 + 0.7));
  g.fillStyle = skin; g.fillRect(-hxL - 4, hyL - 4, 8, 8); g.fillRect(hxR - 4, hyR - 4, 8, 8);
  g.fillStyle = col; g.fillRect(-15, sit ? -8 : -9, 30, sit ? 16 : 18);
  g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(-15, sit ? -8 : -9, 30, 4);
  g.fillStyle = skin; g.fillRect(-9, -9, 18, 18);
  g.fillStyle = HAIR[hashI(id + 'h', 6)]; g.fillRect(-10, -2, 20, 11);
  g.fillStyle = '#111'; g.fillRect(-5, -7, 3, 3); g.fillRect(2, -7, 3, 3);
  if (p.dj) { g.fillStyle = '#c9ced1'; g.fillRect(-12, -4, 4, 10); g.fillRect(8, -4, 4, 10); g.fillRect(-10, -12, 20, 3); }
  g.restore();
  if (p.drink) { g.font = '18px Arial'; g.textAlign = 'center'; g.fillText(p.drink, x + 20, y - 2); }
}
function drawLabel(g, p, t) {
  g.font = 'bold 12px Arial'; g.textAlign = 'center'; var nm = p.n || '?';
  g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,0.85)'; g.strokeText(nm, p.x, p.y - 26); g.fillStyle = p.self ? '#7dffb0' : '#fff'; g.fillText(nm, p.x, p.y - 26);
  var yy = p.y - 40;
  if (p.bubble && p.bubble.until > t) {
    var txt = p.bubble.t.length > 44 ? p.bubble.t.slice(0, 44) + '…' : p.bubble.t; g.font = '12px Arial'; var w = Math.min(190, g.measureText(txt).width + 14);
    g.fillStyle = 'rgba(255,255,255,0.95)'; g.beginPath(); if (g.roundRect) g.roundRect(p.x - w / 2, yy - 20, w, 20, 6); else g.rect(p.x - w / 2, yy - 20, w, 20); g.fill();
    g.beginPath(); g.moveTo(p.x - 4, yy); g.lineTo(p.x + 4, yy); g.lineTo(p.x, yy + 6); g.fill();
    g.fillStyle = '#111'; g.fillText(txt, p.x, yy - 6, w - 8); yy -= 26;
  }
  if (p.emote && p.emote.until > t) { var k = (p.emote.until - t) / 3500; g.font = '26px Arial'; g.globalAlpha = Math.min(1, k * 2); g.fillText(p.emote.e, p.x, yy - 6 - (1 - k) * 16); g.globalAlpha = 1; }
}

/* ---------- bandeau defilant + ecran video EN HAUT (beta): YouTube muet, synchronise sur l'heure de lancement de la regie ---------- */
var WM = VCWindowManager.create({}); var LAYERS = VCWindowManager.LAYERS;
try { if (/[?&]wm=1/.test(location.search) || localStorage.getItem('vc_wmdebug') === '1') WM.setDebug(true); } catch (e) {}
var SV = { p: null, ready: false, top: null, mq: null, box: null, msg: null, tall: false, apiTries: 0 };
CLUB.marquee = 'VUclub'; CLUB.stream = false;
function svLayout() {
  if (!SV.top) return; var h = SV.top.offsetHeight; var t = $('top'), f = $('feed');
  if (t) t.style.top = (h + 8) + 'px'; if (f) f.style.top = (h + 54) + 'px';
}
function svInit() {
  if (SV.top) return;
  var c = document.createElement('div'); c.id = 'topvid';
  c.style.cssText = 'position:fixed;left:0;right:0;top:0;z-index:30;background:#111;color:#fff;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif';
  var st = document.createElement('style'); st.textContent = '#mqin{display:inline-block;white-space:nowrap;padding-left:100%;animation:mq 16s linear infinite}@keyframes mq{to{transform:translateX(-100%)}}';
  document.head.appendChild(st);
  var mq = document.createElement('div'); mq.style.cssText = 'height:28px;line-height:28px;overflow:hidden;font-weight:800;font-size:15px;letter-spacing:1px;background:#111;border-bottom:1px solid #333'; mq.innerHTML = '<span id="mqin"></span>';
  var box = document.createElement('div'); box.style.cssText = 'position:relative;width:100%;height:46px;overflow:hidden;background:#000';
  var vin = document.createElement('div'); vin.id = 'svin'; vin.style.cssText = 'position:absolute;left:50%;top:50%;width:640px;height:360px;transform-origin:50% 50%;display:none;pointer-events:none'; var pl = document.createElement('div'); pl.id = 'svp'; vin.appendChild(pl); box.appendChild(vin);
  var msg = document.createElement('div'); msg.style.cssText = 'position:absolute;left:0;right:0;top:0;bottom:0;display:flex;align-items:center;justify-content:center;text-align:center;font-size:12px;color:#bbb;padding:0 10px;pointer-events:none'; box.appendChild(msg);
  box.onclick = function () { if (!CLUB.video && !CLUB.stream) return; SV.tall = !SV.tall; if (SV.tall) { WM.relayout('stream agrandi'); } svSize(); WM.relayout('stream'); };
  c.appendChild(mq); c.appendChild(box); document.body.appendChild(c);
  var vs = document.createElement('div'); vs.id = 'svs'; vs.style.cssText = 'position:absolute;left:50%;top:50%;width:640px;height:360px;transform-origin:50% 50%;display:none;background:#000'; box.appendChild(vs);
  var tp = document.createElement('canvas'); tp.width = 640; tp.height = 360; tp.style.cssText = 'position:absolute;left:50%;top:50%;width:640px;height:360px;transform-origin:50% 50%;display:none;pointer-events:none'; box.appendChild(tp); SV.tp = tp;
  SV.top = c; SV.mq = mq; SV.box = box; SV.msg = msg; SV.vin = vin; SV.vs = vs; svMarquee(); svSize();
  WM.register('stream', { el: c, layer: LAYERS.DOCKED, policy: 'PUSH_OR_SHIFT', permanent: true, min: { w: 240, h: 74 }, max: { w: 1920, h: 520 },
    rectFn: function () { var r = c.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; },
    onAdapt: function (w, d) { if (d.mode === 'collapse') { SV.tall = false; } svSize(); }, onResize: function () { svSize(); }, onReset: function () { SV.tall = false; svSize(); } });
  WM.open('stream', 'init');
}
function svMarquee() { var e = $('mqin'); if (!e) return; var t = (CLUB.marquee || 'VUclub') + '   ✦   '; e.textContent = t + t + t; e.style.animationDuration = Math.max(10, Math.round(t.length * 0.9)) + 's'; }
function svSize() {
  if (!SV.box) return; var w = innerWidth, hh, has = !!(CLUB.video || CLUB.stream);
  if (!has) { hh = 96; SV.vin.style.display = 'none'; SV.vs.style.display = 'none'; SV.tp.style.display = 'none'; }
  else {
    hh = SV.tall ? Math.min(Math.round(w * 9 / 16), Math.round(innerHeight * 0.45)) : Math.min(Math.round(innerHeight * 0.22), 170);
    hh = Math.max(46, hh); var sc = Math.max(w / 640, hh / 360), tr = 'translate(-50%,-50%) scale(' + sc.toFixed(3) + ')';
    var isTp = CLUB.video === 'testpattern' && !CLUB.stream; SV.tp.style.display = isTp ? 'block' : 'none'; if (isTp) { SV.tp.style.transform = tr; SV.vin.style.display = 'none'; SV.vs.style.display = 'none'; }
    else if (CLUB.stream) { SV.vin.style.display = 'none'; SV.vs.style.display = 'block'; SV.vs.style.transform = tr; SV.vs.style.pointerEvents = SV.tall ? 'auto' : 'none'; }
    else { SV.vs.style.display = 'none'; SV.vin.style.display = 'block'; SV.vin.style.transform = tr; }
  }
  SV.box.style.height = hh + 'px'; svLayout(); SV.dims = { w: w, h: hh, ratio: +(w / hh).toFixed(2), dpr: window.devicePixelRatio || 1, src: CLUB.stream ? 'direct' : CLUB.video ? 'youtube' : 'aucun' };
}
function svState(s, why) { var w = WM.wins.stream; if (!w) return; if (s === 'DOCKED' && w.collapsed) s = 'COLLAPSED'; WM.setState('stream', s, why); }
function svTpDraw() {
  var c = SV.tp.getContext('2d'), t = Date.now() / 1000, cols = ['#ffd400', '#7bd62a', '#12c8b8', '#ff3ea5', '#a24bff', '#2f6bff', '#fff'];
  for (var i = 0; i < 7; i++) { c.fillStyle = cols[i]; c.fillRect(i * 640 / 7, 0, 640 / 7 + 1, 250); }
  c.fillStyle = '#111'; c.fillRect(0, 250, 640, 110);
  c.fillStyle = '#fff'; c.font = '900 54px Arial'; c.textAlign = 'center'; c.fillText('VUclub · TEST', 320, 316);
  c.fillStyle = '#111'; c.fillRect(((t * 140) % 700) - 30, 100, 60, 60); c.fillStyle = '#fff'; c.font = 'bold 30px monospace'; c.fillText(new Date().toLocaleTimeString('fr-FR'), 320, 60);
  c.strokeStyle = '#111'; c.lineWidth = 4; c.beginPath(); for (var x = 0; x <= 640; x += 8) { var y = 205 + Math.sin(x / 30 + t * 6) * 24 * (0.5 + 0.5 * Math.sin(t * 2)); if (x) c.lineTo(x, y); else c.moveTo(x, y); } c.stroke();
}
function svTpStart() { if (SV.tpT) return; svTpDraw(); SV.tpT = setInterval(function () { if (CLUB.video !== 'testpattern') { clearInterval(SV.tpT); SV.tpT = 0; return; } svTpDraw(); }, 100); }
function svStream() {
  if (!SV.vs) return;
  var f = SV.vs.firstChild;
  if (CLUB.stream && !f) { f = document.createElement('iframe'); f.src = 'https://zzzzz-games.github.io/live/direct/'; f.setAttribute('allow', 'autoplay; fullscreen'); f.setAttribute('referrerpolicy', 'no-referrer'); f.style.cssText = 'width:640px;height:360px;border:0;background:#000'; f.onload = function () { if (CLUB.stream) { svStatus(''); svState('DOCKED', 'direct charge'); } }; f.onerror = function () { svState('ERROR', 'direct: erreur de chargement'); svStatus('Le direct ne se charge pas.'); }; SV.vs.appendChild(f); svStatus('Connexion au direct…'); svState('RECONNECTING', 'chargement du direct'); }
  if (!CLUB.stream && f) { try { f.src = 'about:blank'; } catch (e) {} SV.vs.removeChild(f); svState('DOCKED', 'direct arrete (iframe liberee)'); }
}
function svStatus(t) { if (SV.msg) { SV.msg.textContent = t || ''; SV.idleOn = false; } }
var TEST_VID = 'testpattern';
function svIdle() {
  if (!SV.msg) return; if (CLUB.video || CLUB.stream) { svStatus(''); SV.idleOn = false; return; }
  if (SV.idleOn) { var rx = SV.msg.querySelector('small'); if (rx) rx.textContent = 'Commandes reçues de la régie : ' + (M.admRx | 0) + (M.admRej ? ' (' + M.admRej + ' refusée(s))' : ''); return; }
  SV.idleOn = true;
  SV.msg.innerHTML = '<div style="line-height:1.35"><b style="font-size:13px;color:#fff">📺 Écran vide : aucune vidéo lancée</b><br>Pour en lancer une : ouvre la régie, colle un lien YouTube puis « Lancer ».<br><small></small><br><button id="svTest" type="button" style="pointer-events:auto;margin-top:2px;background:#ffd400;color:#111;border:0;border-radius:8px;font-weight:800;padding:5px 12px;font-size:12px">▶ Tester l’écran</button></div>';
  var b = SV.msg.querySelector('#svTest'); if (b) b.onclick = function (e) { e.stopPropagation(); CLUB.localTest = Date.now(); CLUB.video = TEST_VID; CLUB.vt0 = Date.now(); SV.idleOn = false; svApply(); feed('📺 Test local : vidéo d\'essai (visible seulement chez toi).'); setTimeout(function () { if (CLUB.localTest) { CLUB.localTest = 0; CLUB.video = ''; svApply(); } }, 40000); };
}
function svApply() {
  svInit(); svSize(); svIdle(); svStream();
  if (CLUB.stream) { if (SV.ready) { try { SV.p.stopVideo(); } catch (e) {} } return; }
  if (CLUB.video === 'testpattern') { if (SV.ready) { try { SV.p.stopVideo(); } catch (e) {} } svStatus(''); svState('DOCKED', 'mire de test'); svTpStart(); return; }
  if (!CLUB.video) { if (SV.ready) { try { SV.p.stopVideo(); } catch (e) {} } return; }
  if (!window.YT || !YT.Player) { svStatus('Chargement de YouTube…'); if (++SV.apiTries > 8) { svStatus('YouTube ne se charge pas (bloqueur de pub ou réseau ?). Désactive le bouclier Brave pour ce site.'); } svState('RECONNECTING', 'API YouTube indisponible'); setTimeout(svApply, 1000); return; }
  if (!SV.p) {
    SV.p = new YT.Player('svp', { width: 640, height: 360, playerVars: { autoplay: 1, mute: 1, controls: 0, disablekb: 1, rel: 0, playsinline: 1, modestbranding: 1, origin: location.origin },
      events: { onReady: function () { SV.ready = true; try { SV.p.mute(); } catch (e) {} svApply(); }, onStateChange: function (e) { if (e.data === 1) { svStatus(''); svState('DOCKED', 'lecture en cours'); } if (e.data === 0 && CLUB.video) { CLUB.vt0 = Date.now(); try { SV.p.seekTo(0, true); SV.p.playVideo(); } catch (x) {} } },
        onError: function (e) { svState('ERROR', 'YouTube code ' + (e && e.data)); svStatus('Vidéo non lisible (code YouTube ' + (e && e.data) + ' : ' + ({ 100: 'introuvable ou privée', 101: 'lecture intégrée interdite par le propriétaire', 150: 'lecture intégrée interdite ou contrôle anti-robot', 2: 'identifiant invalide', 5: 'erreur du lecteur' }[e && e.data] || 'inconnue') + '). Essaie un autre lien.'); feed('📺 Vidéo non lisible ici.'); } } });
    return;
  }
  if (!SV.ready) return; svStatus('Chargement de la vidéo…');
  try { SV.p.loadVideoById({ videoId: CLUB.video, startSeconds: Math.max(0, (Date.now() - CLUB.vt0) / 1000) }); SV.p.mute(); } catch (e) {}
}
function svPlace() { if (!SV.top) { svInit(); svIdle(); } }
['resize', 'orientationchange', 'fullscreenchange'].forEach(function (ev) { window.addEventListener(ev, function () { try { WM.onResize(ev); } catch (e) {} }); }); try { if (window.visualViewport) visualViewport.addEventListener('resize', function () { WM.onResize('vv'); }); } catch (e) {}
setInterval(function () { try { if (!CLUB.video && !CLUB.stream) svIdle(); } catch (e) {} }, 2000);

/* ---------- auto-DJ (beta, desactive par defaut): la regie envoie la piste en cours, les clients la jouent seulement si aucun DJ humain n'est aux platines ---------- */
var autoOn = false;
function autoApply() {
  var A = CLUB.auto, want = A.on && A.v && !djId && !me.dj;
  if (!want) { if (autoOn) { autoOn = false; if (!djId) { cur = null; playing = false; if (ytReady) { try { yt.stopVideo(); } catch (e) {} } refreshMusicUI(); } } return; }
  if (!ytReady) { setTimeout(autoApply, 1000); return; }
  var off = Math.max(0, (Date.now() - A.t0) / 1000), same = autoOn && cur && cur.vid === A.v;
  autoOn = true; cur = { vid: A.v, title: 'Auto-DJ' }; playing = true; queue = [];
  try { if (!same) yt.loadVideoById({ videoId: A.v, startSeconds: off }); else { if (Math.abs(yt.getCurrentTime() - off) > 3) yt.seekTo(off, true); var st = yt.getPlayerState(); if (st !== 1 && st !== 3) yt.playVideo(); } } catch (e) {}
  if (muted) try { yt.mute(); } catch (e) {}
  refreshMusicUI();
}
setInterval(function () { try { if (CLUB.auto.on) autoApply(); } catch (e) {} }, 15000);
var beat = 0;
function draw(t, dt) {
  try { svPlace(); } catch (e) {}
  var ts = t / 1000, inten = CLUB.scene === 'blackout' ? 0.04 : CLUB.scene === 'max' ? 1.15 : (cur && playing) ? 1 : 0.45, bp = (ts * 124 / 60) % 1; beat = Math.pow(1 - bp, 3) * inten;
  camR.x = Math.round(cam.x / 2) * 2; camR.y = Math.round(cam.y / 2) * 2;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = false; ctx.fillStyle = '#030303'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.setTransform(K, 0, 0, K, cv.width / 2 - camR.x * K, cv.height / 2 - camR.y * K);
  var hw = cv.width / 2 / K, hh = cv.height / 2 / K, vx0 = camR.x - hw, vy0 = camR.y - hh, vx1 = camR.x + hw, vy1 = camR.y + hh;
  ctx.drawImage(staticCv, 0, 0, W, H);
  var T = 80;
  for (var c = 0; c < 10; c++) for (var r = 0; r < 8; r++) {
    var tx = DANCE.x + c * T, ty = DANCE.y + 10 + r * T; if (tx > vx1 || tx + T < vx0 || ty > vy1 || ty + T < vy0) continue;
    var hue = [50, 95, 175, 325, 270][(c + r * 2 + Math.floor(ts * 2)) % 5], a = (0.08 + 0.24 * (0.5 + 0.5 * Math.sin(ts * 3.2 - (c + r) * 0.7)) + beat * 0.22) * inten;
    ctx.fillStyle = 'hsla(' + hue + ',90%,48%,' + Math.min(0.7, a).toFixed(2) + ')'; ctx.fillRect(tx + 4, ty + 4, T - 8, T - 8);
  }
  drawNPCs(ts, dt);
  var list = [];
  Object.keys(remotes).forEach(function (id) { var r = remotes[id]; r.sitting = r.sit === 1; r.self = false; list.push([id, r]); });
  me.sitting = me.sit >= 0; me.self = true; me.bubble = bubble; me.emote = emoteMe; me.n = me.name; me.c = me.color; list.push([myId, me]);
  list.sort(function (a, b) { return a[1].y - b[1].y; });
  list.forEach(function (it) { var p = it[1]; if (p.x < vx0 - 60 || p.x > vx1 + 60 || p.y < vy0 - 80 || p.y > vy1 + 60) return; drawAvatar(ctx, p, it[0], ts); });
  ctx.globalCompositeOperation = 'lighter';
  var nl = fx ? 6 : 3;
  for (var i = 0; i < nl; i++) { var a2 = ts * 0.5 + i * (Math.PI * 2 / nl), rx = 280 + 80 * Math.sin(ts * 0.3 + i), px = BALL.x + Math.cos(a2) * rx, py = BALL.y + Math.sin(a2) * rx * 0.75; ctx.globalAlpha = 0.5 * inten + beat * 0.2; ctx.drawImage([sprites.teal, sprites.blue, sprites.amber][i % 3], px - 90, py - 90, 180, 180); }
  ctx.globalAlpha = 0.5 * inten + 0.1; ctx.drawImage(sprites.teal, DANCE.x + 100, DANCE.y + 50, 600, 580);
  var cols = ['#ffd400', '#ff3ea5', '#12c8b8', '#7bd62a'], n = fx ? 5 : 3; ctx.lineWidth = 3;
  for (var l = 0; l < n; l++) { var ox = 1060 + l * (480 / (n - 1)), ang = Math.PI / 2 + Math.sin(ts * (0.7 + l * 0.13) + l) * 0.9, ex = ox + Math.cos(ang) * 900, ey = 120 + Math.sin(ang) * 900; ctx.strokeStyle = cols[l % 4]; ctx.globalAlpha = (0.4 + 0.25 * beat) * inten + 0.1; ctx.beginPath(); ctx.moveTo(ox, 120); ctx.lineTo(ex, ey); ctx.stroke(); }
  ctx.globalAlpha = 0.6; ctx.drawImage(sprites.amber, STAGE.x + 150, STAGE.y - 20, 300, 340); ctx.globalAlpha = 0.3 + beat * 0.3; ctx.drawImage(sprites.amber, STAGE.x + 300, STAGE.y + 30, 300, 300);
  ctx.globalAlpha = 0.25; ctx.drawImage(sprites.yel, VIP.x + 120, VIP.y + 80, 400, 400);
  ctx.globalAlpha = 0.15; ctx.drawImage(sprites.teal, 100, 400, 500, 300);
  ctx.globalAlpha = 0.3; [300, 900, 1700, 2300].forEach(function (lx) { ctx.drawImage(sprites.amber, lx - 150, 1840, 300, 300); }); ctx.drawImage(sprites.teal, 1150, 1760, 300, 160);
  var sc2 = ts % 12; if (fx && cur && playing && sc2 < 1.5 && Math.floor(sc2 * 6) % 2 === 0) { ctx.globalAlpha = 0.14; ctx.fillStyle = '#fff'; ctx.fillRect(DANCE.x, DANCE.y, DANCE.w, DANCE.h); }
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  // mirror ball (pixel)
  ctx.save(); ctx.translate(BALL.x, BALL.y); ctx.fillStyle = '#9aa'; ctx.fillRect(-20, -20, 40, 40); ctx.fillStyle = '#cdd'; for (var m = -2; m <= 1; m++) for (var m2 = -2; m2 <= 1; m2++) if ((m + m2) % 2 === 0) ctx.fillRect(m * 10, m2 * 10, 10, 10);
  ctx.fillStyle = '#fff'; ctx.fillRect(-12 + Math.round(Math.sin(ts * 3) * 6), -12, 8, 8); ctx.restore();
  if (!CLUB.video) { ctx.globalAlpha = 1; ctx.fillStyle = '#060404'; ctx.fillRect(1090, 44, 420, 110); ctx.strokeStyle = '#d9a441'; ctx.lineWidth = 4; ctx.strokeRect(1092, 46, 416, 106); ctx.textAlign = 'center'; ctx.fillStyle = '#e8c27a'; ctx.font = 'bold 22px Arial'; ctx.fillText('ÉCRAN GÉANT', 1300, 84, 380); ctx.font = '15px Arial'; ctx.fillStyle = '#b79a6a'; ctx.fillText(CLUB.screen || 'Aucune vidéo pour le moment', 1300, 112, 380); ctx.fillText(CLUB.screen ? '' : 'La régie peut en lancer une', 1300, 134, 380); ctx.textAlign = 'start'; }
  else if (CLUB.screen) { ctx.globalAlpha = 1; ctx.fillStyle = '#050505'; ctx.fillRect(1100, 72, 400, 76); ctx.fillStyle = '#e8c27a'; ctx.font = 'bold 26px Arial'; ctx.textAlign = 'center'; ctx.fillText(CLUB.screen, 1300, 120, 380); ctx.textAlign = 'start'; }
  try { drawWaves(ts); } catch (e) {}
  var nf = fx ? 12 : 6; for (var f = 0; f < nf; f++) { var fxp = ((ts * (8 + f * 3) + f * 420) % (W + 600)) - 300, fyp = 200 + ((f * 337) % (H - 400)) + Math.sin(ts * 0.2 + f) * 60; ctx.globalAlpha = 0.09 + (fogBurst > 0 && f % 2 ? fogBurst * 0.15 : 0); ctx.drawImage(sprites.fog, fxp - 260, fyp - 200, 520, 400); }
  if (fogBurst > 0) { ctx.globalAlpha = Math.min(0.5, fogBurst * 0.5); ctx.drawImage(sprites.fog, 1100, 150, 700, 600); fogBurst -= dt * 0.15; }
  ctx.globalAlpha = 1;
  // overlay: labels, flash, vignette at full resolution
  var d = cv2._d; c2.setTransform(d, 0, 0, d, 0, 0); c2.clearRect(0, 0, vw, vh);
  c2.setTransform(d * zoom, 0, 0, d * zoom, d * (vw / 2 - camR.x * zoom), d * (vh / 2 - camR.y * zoom));
  list.forEach(function (it) { var p = it[1]; if (p.x < vx0 - 60 || p.x > vx1 + 60 || p.y < vy0 - 80 || p.y > vy1 + 60) return; drawLabel(c2, p, t); });
  c2.font = 'bold 11px Arial'; c2.textAlign = 'center'; c2.fillStyle = '#c98f5a'; c2.fillText('Barman', bartender.x || 380, 276);
  c2.fillStyle = '#d9a441'; c2.fillText('Videur', BOUNCER.x, BOUNCER.y - 24);
  c2.setTransform(d, 0, 0, d, 0, 0);
  if (flash > 0) { c2.fillStyle = 'rgba(255,255,255,' + Math.min(1, flash * 0.8) + ')'; c2.fillRect(0, 0, vw, vh); flash -= dt * 2.5; }
  if (CLUB.scene === 'blackout') { c2.fillStyle = 'rgba(0,0,0,0.5)'; c2.fillRect(0, 0, vw, vh); }
  else if (CLUB.scene === 'red') { c2.fillStyle = 'rgba(150,20,10,0.22)'; c2.fillRect(0, 0, vw, vh); }
  else if (CLUB.scene === 'amber') { c2.fillStyle = 'rgba(200,120,30,0.18)'; c2.fillRect(0, 0, vw, vh); }
  else if (CLUB.scene === 'strobe' && fx && Math.floor(ts * 5) % 2 === 0) { c2.fillStyle = 'rgba(255,255,255,0.16)'; c2.fillRect(0, 0, vw, vh); } // max 2,5 flashs/s (sous le seuil photosensible de 3/s)
  try { drawDeal(c2, ts); } catch (e) {}
  c2.drawImage(vig, 0, 0, vw, vh);
}
/* ---------- visuels reactifs a la musique (bleu/violet) autour de l'ecran et des platines.
   Pas de vraie analyse audio possible: le son vient d'un lecteur YouTube/iframe d'un autre site (le navigateur interdit de l'analyser).
   Le niveau est donc synthetique, cale sur le tempo 124 BPM de la salle et actif seulement quand de la musique, une video ou le direct tourne. ---------- */
function audioLevel(ts) { var on = (cur && playing) || CLUB.video || CLUB.stream || CLUB.auto.on; return on ? Math.min(1, 0.3 + beat * 0.6 + 0.12 * Math.sin(ts * 2.1)) : 0.06; }
function waveLine(g, x0, y0, w, amp, ts, ph, col, lw) {
  g.beginPath(); for (var i = 0; i <= 48; i++) { var u = i / 48, e = Math.sin(u * Math.PI), y = y0 + e * amp * (Math.sin(u * 14 + ts * 6 + ph) * 0.6 + Math.sin(u * 31 - ts * 9 + ph * 2) * 0.4); if (i) g.lineTo(x0 + u * w, y); else g.moveTo(x0, y); }
  g.strokeStyle = col; g.lineWidth = lw; g.stroke();
}
function drawWaves(ts) {
  var L = audioLevel(ts), g = ctx; g.save(); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
  var spots = [[1090, 160, 420], [1190, 262, 220], [1090, 40, 420]];
  spots.forEach(function (s, k) {
    var amp = (k === 2 ? 9 : 16) * L + 1;
    g.globalAlpha = 0.18; waveLine(g, s[0], s[1], s[2], amp, ts, k, '#2f6bff', 9); g.globalAlpha = 0.22; waveLine(g, s[0], s[1], s[2], amp * 0.8, ts, k + 2, '#a24bff', 6);
    g.globalAlpha = 0.8; waveLine(g, s[0], s[1], s[2], amp, ts, k, '#5fa8ff', 2); g.globalAlpha = 0.7; waveLine(g, s[0], s[1], s[2], amp * 0.8, ts, k + 2, '#c08bff', 1.5);
  });
  g.restore();
}
/* ---------- dealer FICTIF: objets inventes, effets visuels locaux seulement (filtre d'ecran), aucune vraie substance ---------- */
var DEALS = [
  { id: 'fiole', e: '🧪', n: 'Fiole Néon', p: 15, col: [30, 120, 255], d: 'Filtre bleu pulsant' },
  { id: 'brume', e: '🌀', n: 'Brume Violette', p: 20, col: [150, 60, 255], d: 'Filtre violet et halos' },
  { id: 'sucre', e: '🍬', n: 'Sucre Cosmique', p: 25, col: [255, 212, 0], d: 'Filtre jaune-vert tagué' }
];
var dealFx = null;
(function () {
  var p = $('dealPanel'); if (!p) return; var h = document.createElement('div'); h.innerHTML = '<b>🕶️ Dealer (fictif)</b><p class="note">Objets inventés pour le jeu : un effet d\'écran de 45 s, rien d\'autre. Aucun vrai produit.</p>'; p.appendChild(h);
  DEALS.forEach(function (d) { var b = document.createElement('button'); b.textContent = d.e + ' ' + d.n + ' · ' + d.p + '⚡ · ' + d.d; b.onclick = function () { if (me.coins < d.p) { feed('Pas assez de ⚡ pour ' + d.n + '.'); return; } WM.close('dealPanel'); setCoins(me.coins - d.p); dealFx = { d: d, until: Date.now() + 45000 }; feed(d.e + ' ' + d.n + ' : effet visuel pendant 45 s (objet fictif).'); }; p.appendChild(b); });
})();
function drawDeal(c, ts) {
  if (!dealFx) return; var left = dealFx.until - Date.now(); if (left <= 0) { dealFx = null; return; }
  var k = Math.min(1, left / 3000), pu = 0.5 + 0.5 * Math.sin(ts * 1.6), cl = dealFx.d.col, a = (0.14 + 0.1 * pu) * k;
  c.fillStyle = 'rgba(' + cl[0] + ',' + cl[1] + ',' + cl[2] + ',' + a.toFixed(3) + ')'; c.fillRect(0, 0, vw, vh);
  var gr = c.createRadialGradient(vw / 2, vh / 2, vh * 0.1, vw / 2, vh / 2, vh * 0.75); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(' + cl[0] + ',' + cl[1] + ',' + cl[2] + ',' + (0.35 * k).toFixed(3) + ')'); c.fillStyle = gr; c.fillRect(0, 0, vw, vh);
}
function drawNPCs(ts, dt) {
  var bx = 380 + Math.sin(ts * 0.4) * 140, by = 300; bartender.x = bx;
  var sh = bartender.shake > 0 ? Math.sin(ts * 28) * 6 * Math.min(1, bartender.shake) : 0; if (bartender.shake > 0) bartender.shake -= dt;
  drawAvatar(ctx, { x: bx + sh * 0.3, y: by, face: Math.PI / 2, c: '#2a2a2a', dance: bartender.shake > 0 ? 3 : 0 }, 'barman', ts);
  if (bartender.shake > 0) { ctx.font = '18px Arial'; ctx.textAlign = 'center'; ctx.fillText('🍸', bx + 22 + sh, by - 4); }
  drawAvatar(ctx, { x: 1610, y: 1716, face: Math.PI / 2, c: '#2b2b2b', dance: 0 }, 'dealer', ts);
  if (!djId) drawAvatar(ctx, { x: DJPOS.x, y: DJPOS.y, face: Math.PI / 2, c: '#c9ced1', dance: 4, dj: true }, 'robotdj', ts);
  drawAvatar(ctx, { x: BOUNCER.x, y: BOUNCER.y, face: Math.PI / 2, c: '#0a0a0a', dance: 0 }, 'bouncer', ts);
  ctx.fillStyle = '#000'; ctx.fillRect(BOUNCER.x - 6, BOUNCER.y + 2, 12, 4);
}

/* ---------- loop ---------- */
var last = 0;
function loop(t) {
  requestAnimationFrame(loop); M.frames++; var tn = performance.now(); if (loop.pt) { var df = tn - loop.pt; if (df > 50) M.slow++; if (df > M.worst) M.worst = df; } loop.pt = tn; if (!started) return;
  var dt = Math.min(0.05, (t - (last || t)) / 1000); last = t;
  var ax = 0, ay = 0;
  if (!typing() && !me.q) {
    if (keys['q'] || keys['a'] || keys['arrowleft']) ax -= 1; if (keys['d'] || keys['arrowright']) ax += 1;
    if (keys['z'] || keys['w'] || keys['arrowup']) ay -= 1; if (keys['s'] || keys['arrowdown']) ay += 1;
    if (joy.x || joy.y) { ax += joy.x; ay += joy.y; }
  }
  var tgt = Math.hypot(ax, ay); if (tgt > 1) { ax /= tgt; ay /= tgt; }
  var sk = 1 - Math.exp(-dt * (tgt > 0.05 ? 12 : 9)); sv.x += (ax - sv.x) * sk; sv.y += (ay - sv.y) * sk; ax = sv.x; ay = sv.y;
  var m = Math.hypot(ax, ay);
  if (m > 0.12) {
    if (me.sit >= 0) me.sit = -1;
    if (m > 1) { ax /= m; ay /= m; } var sp = 215 * dt, nx = me.x + ax * sp, ny = me.y + ay * sp;
    if (me.dj) { nx = Math.max(1100, Math.min(1500, me.x + ax * sp * 0.4)); if (!blockedAt(nx, me.y)) me.x = nx; }
    else { if (!blockedAt(nx, me.y)) me.x = nx; if (!blockedAt(me.x, ny)) me.y = ny; }
    me.face = Math.atan2(ay, ax); if (me.dance) { me.dance = 0; $('danceBtn').textContent = '💃 Danser'; }
  }
  bouncerTick();
  // earn coins: dancing on the dance floor
  if (me.dance && !me.q && me.x > DANCE.x && me.x < DANCE.x + DANCE.w && me.y > DANCE.y && me.y < DANCE.y + DANCE.h) { danceAcc += dt; if (danceAcc >= 5) { danceAcc = 0; setCoins(me.coins + 3); feed('+3 ⚡ (tu danses sur la piste)'); } }
  if (!me.q) { presAcc += dt; if (presAcc >= 60) { presAcc = 0; setCoins(me.coins + 5); feed('+5 ⚡ (présence dans le club)'); } }
  sendPos(false);
  var tn = now(), rt = tn - POS_MS - 50; // delai d'interpolation = un intervalle d'envoi + marge
  Object.keys(remotes).forEach(function (id) {
    var r = remotes[id]; if (tn - r.last > 9000) { delete remotes[id]; return; }
    var b = r.buf, ox = r.x, oy = r.y;
    if (b.length) {
      if (rt <= b[0][0]) { r.x = b[0][1]; r.y = b[0][2]; }
      else if (rt >= b[b.length - 1][0]) { r.x = b[b.length - 1][1]; r.y = b[b.length - 1][2]; }
      else for (var i = b.length - 1; i > 0; i--) if (b[i - 1][0] <= rt) { var a = b[i - 1], c = b[i], k = (rt - a[0]) / Math.max(1, c[0] - a[0]); if (Math.hypot(c[1] - a[1], c[2] - a[2]) > 500) { r.x = c[1]; r.y = c[2]; } else { r.x = a[1] + (c[1] - a[1]) * k; r.y = a[2] + (c[2] - a[2]) * k; } break; }
    }
    var mx = r.x - ox, my = r.y - oy; if (Math.hypot(mx, my) > 0.4) r.face = Math.atan2(my, mx); else r.face = r.tf;
  });
  var k2 = 1 - Math.pow(0.002, dt); cam.x += (me.x - cam.x) * k2; cam.y += (me.y - (me.q ? 230 : 0) - cam.y) * k2;
  var hw = vw / 2 / zoom, hh = vh / 2 / zoom; cam.x = Math.max(hw, Math.min(W - hw, cam.x)); cam.y = Math.max(hh - 110, Math.min(H - hh, cam.y));
  var it = findInter(), pr = $('prompt'), ab = $('actBtn');
  if (it) { pr.textContent = coarse ? it.label.replace(' (E)', '') : it.label; pr.classList.remove('hidden'); ab.classList.remove('hidden'); pr.style.bottom = Math.round(innerHeight - $('btns').getBoundingClientRect().top + 8) + 'px'; } else { pr.classList.add('hidden'); ab.classList.add('hidden'); }
  draw(t, dt);
}

function startGame() {
  buildStatic(); resize(); started = true; $('hud').classList.remove('hidden'); $('fxBtn').style.opacity = fx ? 1 : 0.5; setCoins(me.coins);
  me.x = BOUNCER.x; me.y = BOUNCER.y + 60; cam.x = me.x; cam.y = me.y - 120;
  join(); logChat('', 'Bienvenue dans VUclub, ' + me.name + '. Clique un joueur pour le bloquer ou le signaler.', true);
  document.addEventListener('visibilitychange', function () { if (!document.hidden && !online) join(); });
  addEventListener('online', function () { if (!rejoinT) join(); });
  if (qs.get('skip') === '1') { passDoor(); } else enterQueue();
}
resize(); requestAnimationFrame(loop);
window.__vc = { sv: function () { svApply(); }, svsize: function () { return SV.dims; }, club: CLUB, me: me, remotes: remotes, metrics: function () { return JSON.parse(JSON.stringify(M)); }, stat: function () { return { netErr: netErr, netDrop: netDrop, djId: djId, stale: djStale(), decks: DECKS, xf: XF, curB: curB ? curB.vid : null, ytBReady: ytBReady }; } };
/* ---------- gestionnaire central des fenetres (wm.js): calques, politiques, un seul ouvert, X, Echap (element le plus haut seulement), clic hors fenetre ---------- */
(function () {
  var IDS = ['emoPanel', 'drinkPanel', 'chatPanel', 'musicPanel', 'help', 'pmenu', 'flyerPanel', 'dealPanel'];
  ['top', 'btns'].forEach(function (id) { WM.register('hud-' + id, { el: $(id), layer: LAYERS.HUD_BASE, permanent: true }); WM.open('hud-' + id, 'init'); });
  IDS.forEach(function (id) {
    var p = $(id), x = document.createElement('button');
    WM.register(id, { el: p, layer: LAYERS.MODAL, policy: 'EXCLUSIVE', place: id === 'pmenu' ? 'clamp' : 'dock-bottom', hcenter: id === 'musicPanel' || id === 'help', minH: id === 'pmenu' ? 62 : 120, onClose: function () { if (id === 'chatPanel') { try { $('chatIn').blur(); } catch (e) {} } } });
    x.className = 'xbtn'; x.type = 'button'; x.setAttribute('aria-label', 'Fermer'); x.textContent = '\u2715';
    x.addEventListener('click', function (e) { e.stopPropagation(); WM.close(id, 'bouton X'); });
    p.insertBefore(x, p.firstChild);
    /* filet de securite: une mutation directe de la classe 'hidden' est adoptee par le gestionnaire (ouverture/fermeture normalisee) */
    new MutationObserver(function () {
      var vis = !p.classList.contains('hidden');
      if (vis && !WM.isOpen(id)) WM.open(id, 'adopte (mutation directe)'); else if (!vis && WM.isOpen(id)) WM.close(id, 'adopte (mutation directe)');
    }).observe(p, { attributes: true, attributeFilter: ['class'] });
  });
  addEventListener('keydown', function (e) { if (e.key === 'Escape' && WM.closeTop()) e.preventDefault(); });
  document.addEventListener('pointerdown', function (e) {
    window.__panelWasOpen = WM.openIds().some(function (i) { return WM.wins[i].layer >= LAYERS.MODAL; }); if (!window.__panelWasOpen) return; var t = e.target;
    if (t.closest && (t.closest('.panel') || t.closest('#btns') || t.closest('#top') || t.closest('#topvid'))) return;
    WM.closeTop();
  }, true);
  window.__closeAll = function () { WM.closeAll('closeAll'); };
  window.__vc.wm = WM;
  WM.onResize('init');
})();


/* ---------- mise a jour automatique: compare la version de la page servie (sans cache) a celle chargee ---------- */
(function () {
  var BUILD = 30, busy = false;
  function toast() {
    var d = document.createElement('div'); d.style.cssText = 'position:fixed;left:50%;top:60px;transform:translateX(-50%);z-index:50;background:#2a0f0a;border:1px solid #d9822b;color:#fff;padding:10px 16px;border-radius:12px;font:14px system-ui';
    d.textContent = 'Nouvelle version, mise \u00e0 jour\u2026'; document.body.appendChild(d);
  }
  function check() {
    if (busy) return;
    try {
      fetch('index.html?_=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.text(); }).then(function (t) {
        var m = /game\.js\?v=(\d+)/.exec(t); if (m && +m[1] > BUILD) { busy = true; toast(); setTimeout(function () { location.replace(location.pathname + '?r=' + m[1] + location.hash); }, 1500); }
      }).catch(function () {});
    } catch (e) {}
  }
  setTimeout(check, 3000); setInterval(check, 60000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
})();
})();

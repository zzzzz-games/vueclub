/* VueClub - client: pixel-art rendering, input, multiplayer (Supabase Realtime broadcast), YouTube sync */
(function () {
'use strict';
var SUPA_URL = 'https://yascqopdkfglhslbnbmw.supabase.co';
var SUPA_KEY = 'sb_publishable_m2IiCyaE3hcW77y4ZNZOew_OwkZESAI';
var ROOM = 'vueclub-main-v1';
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
  g.fillStyle = '#0c0e0d'; g.fillRect(0, 0, W, H);
  for (var x = 0; x < W; x += 100) for (var y = 0; y < H; y += 100) { g.fillStyle = ((x + y) / 100) % 2 ? '#111412' : '#0e100f'; g.fillRect(x, y, 100, 100); }
  g.fillStyle = 'rgba(0,90,64,0.05)'; g.fillRect(0, 0, W, H);
  function zone(r, col, tile) {
    g.fillStyle = col; g.fillRect(r.x, r.y, r.w, r.h);
    if (tile) { g.fillStyle = 'rgba(255,255,255,0.05)'; for (var i = r.x; i < r.x + r.w; i += tile) g.fillRect(i, r.y, 2, r.h); for (var j = r.y; j < r.y + r.h; j += tile) g.fillRect(r.x, j, r.w, 2); }
  }
  zone({ x: 40, y: 40, w: 680, h: 300 }, '#181310', 60);
  zone({ x: 40, y: 380, w: 680, h: 300 }, '#121410', 0);
  zone(STAGE, '#0c0f0e', 40);
  zone(DANCE, '#050706', 0);
  zone(VIP, '#231a10', 0);
  g.fillStyle = 'rgba(255,215,120,0.07)'; for (var vx = VIP.x; vx < VIP.x + VIP.w; vx += 40) g.fillRect(vx, VIP.y, 20, VIP.h);
  for (var tx = 1920; tx < 2560; tx += 40) for (var ty = 1200; ty < 1760; ty += 40) { g.fillStyle = ((tx + ty) / 40) % 2 ? '#c6d4e2' : '#aebfd2'; g.fillRect(tx, ty, 40, 40); }
  g.fillStyle = 'rgba(10,5,25,0.45)'; g.fillRect(1920, 1200, 640, 560);
  zone({ x: 60, y: 1150, w: 640, h: 560 }, '#0f1a16', 0); neonRect(g, 60, 1150, 640, 560, '#1e8aa8', 4);
  neonRect(g, STAGE.x, STAGE.y, STAGE.w, STAGE.h, '#ff8a2a', 6);
  neonRect(g, DANCE.x, DANCE.y, DANCE.w, DANCE.h, '#00e5a0', 6);
  neonRect(g, VIP.x, VIP.y, VIP.w, VIP.h, '#ffd32a', 4);
  WALLS.forEach(function (w) { g.fillStyle = '#1b1e1d'; g.fillRect(w[0], w[1], w[2], w[3]); g.fillStyle = '#2e3432'; g.fillRect(w[0], w[1], w[2], Math.min(8, w[3])); });
  [[0, 0, W, 40], [0, H - 40, W, 40], [0, 0, 40, H], [W - 40, 0, 40, H]].forEach(function (w) { neonRect(g, w[0] + 4, w[1] + 4, w[2] - 8, w[3] - 8, '#0f6a55', 4); });
  // bar
  g.fillStyle = '#3a1d10'; g.fillRect(BAR.x, BAR.y, BAR.w, BAR.h); g.fillStyle = '#7a4a28'; g.fillRect(BAR.x, BAR.y + BAR.h - 12, BAR.w, 12);
  neonRect(g, BAR.x, BAR.y, BAR.w, BAR.h, '#ff8a2a', 4);
  g.fillStyle = '#2a1018'; g.fillRect(40, 44, 676, 40);
  var bc = ['#00e5a0', '#3fa9ff', '#ffd32a', '#2dff7a', '#ff8a2a'];
  for (var b = 0; b < 30; b++) { g.fillStyle = bc[b % 5]; g.fillRect(70 + b * 21, 52, 10, 24); g.fillRect(68 + b * 21, 46, 14, 6); }
  neonText(g, 'BAR', 380, 150, '#ff8a2a', 44);
  for (var s = 0; s < 8; s++) { g.fillStyle = '#1e2a26'; g.fillRect(96 + s * 80, 400, 28, 28); neonRect(g, 96 + s * 80, 400, 28, 28, '#00e5a0', 3); }
  g.fillStyle = '#14100c'; g.fillRect(1190, 175, 220, 40); neonRect(g, 1190, 175, 220, 40, '#ff8a2a', 4);
  g.fillStyle = '#444'; g.fillRect(1226, 181, 28, 28); g.fillRect(1346, 181, 28, 28);
  g.fillStyle = '#ff8a2a'; g.fillRect(1285, 182, 30, 26); g.fillStyle = '#00d0ff'; for (var k = 0; k < 4; k++) g.fillRect(1292 + k * 7, 186, 4, 18);
  [[1020, 80], [1520, 80]].forEach(function (p) { g.fillStyle = '#0b0d0c'; g.fillRect(p[0], p[1], 60, 120); neonRect(g, p[0], p[1], 60, 120, '#2f7bff', 4); g.fillStyle = '#2a2a2a'; g.fillRect(p[0] + 14, p[1] + 16, 32, 32); g.fillRect(p[0] + 18, p[1] + 66, 24, 24); });
  neonText(g, 'DJ', 1300, 70, '#ff8a2a', 34);
  g.fillStyle = '#222'; g.fillRect(1620, 330, 40, 40); neonRect(g, 1620, 330, 40, 40, '#bbb', 3);
  SOFAS.forEach(function (s) {
    g.fillStyle = s.col; g.fillRect(s.x, s.y, s.w, s.h); g.fillStyle = 'rgba(0,0,0,0.35)';
    if (s.ang === 0) { for (var i = 1; i < 3; i++) g.fillRect(s.x + s.w * i / 3 - 2, s.y + 4, 4, s.h - 8); } else { for (var j = 1; j < 3; j++) g.fillRect(s.x + 4, s.y + s.h * j / 3 - 2, s.w - 8, 4); }
    neonRect(g, s.x, s.y, s.w, s.h, 'rgba(255,255,255,0.45)', 3);
  });
  TABLES.forEach(function (t) { if (t[2]) { g.fillStyle = '#1a2420'; g.beginPath(); g.arc(t[0], t[1], t[2], 0, 7); g.fill(); g.strokeStyle = '#3fa9ff'; g.lineWidth = 5; g.stroke(); } });
  [[2260, 300, 100, 100], [2010, 200, 90, 70]].forEach(function (r) { g.fillStyle = '#3a2250'; g.fillRect(r[0], r[1], r[2], r[3]); neonRect(g, r[0], r[1], r[2], r[3], '#ffd32a', 4); g.fillStyle = '#ffd32a'; g.fillRect(r[0] + r[2] / 2 - 8, r[1] + r[3] / 2 - 8, 16, 16); });
  [[200, 1380, 120, 120], [500, 1560, 100, 100], [1100, 1500, 60, 60], [1440, 1500, 60, 60]].forEach(function (r) { g.fillStyle = '#1a2420'; g.fillRect(r[0], r[1], r[2], r[3]); neonRect(g, r[0], r[1], r[2], r[3], '#00e5a0', 4); });
  PLANTS.forEach(function (p) { g.fillStyle = '#4a2a14'; g.fillRect(p[0] - 18, p[1] - 18, 36, 36); g.fillStyle = '#1c8a4a'; for (var a = 0; a < 7; a++) { g.fillRect(p[0] + Math.cos(a) * 14 - 8, p[1] + Math.sin(a) * 14 - 8, 16, 16); } g.fillStyle = '#2cc46a'; g.fillRect(p[0] - 8, p[1] - 8, 16, 16); });
  g.fillStyle = '#10161a'; g.fillRect(1920, 1200, 200, 40);
  neonText(g, 'WC', 2020, 1222, '#00e5ff', 30);
  neonText(g, 'HOMMES', 2020, 1350, '#4aa8ff', 14); neonText(g, 'FEMMES', 2020, 1650, '#ffb36b', 14);
  neonRect(g, 1876, 1426, 48, 148, '#00e5a0', 5); neonText(g, 'WC', 1900, 1416, '#00e5ff', 24);
  neonRect(g, 2116, 1296, 48, 108, '#4aa8ff', 4); neonText(g, 'H', 2140, 1290, '#4aa8ff', 20);
  neonRect(g, 2116, 1596, 48, 108, '#ffb36b', 4); neonText(g, 'F', 2140, 1590, '#ffb36b', 20);
  neonText(g, 'WC →', 1630, 1595, '#00e5ff', 28);
  neonText(g, 'WC →', 430, 1120, '#00e5ff', 28);
  for (var st = 0; st < 3; st++) { var sx = 2230 + st * 80; g.fillStyle = '#8aa'; g.fillRect(sx, 1200, 70, 90); g.fillStyle = '#fff'; g.fillRect(sx + 20, 1215, 30, 25); g.fillStyle = '#667'; g.fillRect(sx + 40, 1270, 20, 8); }
  for (var st2 = 0; st2 < 3; st2++) { var sx2 = 2230 + st2 * 80; g.fillStyle = '#a8a'; g.fillRect(sx2, 1660, 70, 90); g.fillStyle = '#fff'; g.fillRect(sx2 + 20, 1710, 30, 25); }
  [1440, 1530].forEach(function (y0, i) { for (var s3 = 0; s3 < 4; s3++) { g.fillStyle = '#e8f4ff'; g.fillRect(2210 + s3 * 65, y0 + 6, 40, 20); g.fillStyle = '#7ab'; g.fillRect(2226 + s3 * 65, y0 + 2, 8, 6); } g.fillStyle = 'rgba(120,200,255,0.8)'; g.fillRect(2200, i ? y0 + 30 : y0 - 6, 260, 6); });
  neonText(g, 'WC HOMMES', 2340, 1360, '#4aa8ff', 18); neonText(g, 'WC FEMMES', 2340, 1590, '#ffb36b', 18);
  g.fillStyle = '#1b1030'; g.fillRect(1750, 1650, 70, 90); neonRect(g, 1750, 1650, 70, 90, '#ffd32a', 4); g.fillStyle = '#ffd32a'; g.font = 'bold 14px monospace'; g.textAlign = 'center'; g.fillText('PHOTO', 1785, 1696);
  neonText(g, 'VUECLUB', 1300, 1740, '#00e5a0', 54);
  g.fillStyle = '#ffd32a'; g.fillRect(1180, 1588, 240, 6); [1180, 1420].forEach(function (x) { g.fillRect(x - 6, 1580, 12, 22); });
  neonText(g, 'DANCEFLOOR', 1300, 1075, '#00e5a0', 26); neonText(g, 'VIP', 2240, 560, '#ffd32a', 26); neonText(g, 'LOUNGE', 380, 1680, '#00d0ff', 24);
  COLUMNS.forEach(function (c) { var cx = c[0], cy = c[1], cs = c[2]; g.fillStyle = '#202422'; g.fillRect(cx, cy, cs, cs); g.fillStyle = 'rgba(255,255,255,0.05)'; for (var ci = cx + 20; ci < cx + cs; ci += 20) g.fillRect(ci, cy, 2, cs); for (var cj = cy + 20; cj < cy + cs; cj += 20) g.fillRect(cx, cj, cs, 2); g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(cx + cs - 10, cy, 10, cs); g.fillStyle = 'rgba(0,229,160,0.45)'; g.fillRect(cx, cy + 6, 3, cs - 12); });
  g.fillStyle = '#181c1e'; g.fillRect(1000, 44, 600, 14); g.strokeStyle = '#2e3436'; g.lineWidth = 2;
  for (var tx2 = 1000; tx2 < 1580; tx2 += 40) { g.beginPath(); g.moveTo(tx2, 44); g.lineTo(tx2 + 40, 58); g.moveTo(tx2 + 40, 44); g.lineTo(tx2, 58); g.stroke(); }
  [1150, 1300, 1450].forEach(function (sx) { g.fillStyle = '#05070a'; g.fillRect(sx - 4, 58, 8, 26); g.fillStyle = '#0d1114'; g.fillRect(sx - 34, 84, 68, 44); g.fillStyle = '#161b1e'; g.fillRect(sx - 30, 88, 60, 36); g.fillStyle = '#2f7bff'; g.fillRect(sx - 30, 96, 60, 3); g.fillRect(sx - 30, 110, 60, 3); });
  sprites.teal = spriteGlow('rgba(0,229,160,0.9)'); sprites.blue = spriteGlow('rgba(47,123,255,0.9)'); sprites.amber = spriteGlow('rgba(255,138,42,0.9)'); sprites.yel = spriteGlow('rgba(255,211,42,0.9)'); sprites.fog = spriteGlow('rgba(190,220,205,0.5)');
}

/* ---------- collision ---------- */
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
function toggle(id) { ['emoPanel', 'drinkPanel', 'pmenu'].forEach(function (p) { if (p !== id) $(p).classList.add('hidden'); }); $(id).classList.toggle('hidden'); }
var emoP = $('emoPanel');
EMOTES.forEach(function (e) { var b = document.createElement('button'); b.textContent = e; b.onclick = function () { doEmote(e); emoP.classList.add('hidden'); }; emoP.appendChild(b); });
var drP = $('drinkPanel');
DRINKS.forEach(function (d) { var b = document.createElement('button'); b.textContent = d.e + ' ' + d.n + ' · ' + d.p + '⚡'; b.onclick = function () { order(d); }; drP.appendChild(b); });
$('emoBtn').onclick = function () { toggle('emoPanel'); };
$('danceBtn').onclick = cycleDance;
$('helpBtn').onclick = function () { $('help').classList.toggle('hidden'); };
$('helpClose').onclick = function () { $('help').classList.add('hidden'); };
$('actBtn').onclick = interact;
$('musicBtn').onclick = function () { $('musicPanel').classList.toggle('hidden'); };
$('chatBtn').onclick = function () { openChat($('chatPanel').classList.contains('hidden')); };
$('fxBtn').onclick = function () { fx = fx ? 0 : 1; $('fxBtn').style.opacity = fx ? 1 : 0.5; };
function openChat(open) { var p = $('chatPanel'); if (open) { p.classList.remove('hidden'); setTimeout(function () { $('chatIn').focus(); }, 30); } else { p.classList.add('hidden'); $('chatIn').blur(); } }
function cycleDance() {
  if (me.q) return; me.dance = (me.dance + 1) % 5; if (me.dance && me.sit >= 0) me.sit = -1;
  $('danceBtn').textContent = me.dance ? '💃 Danse ' + me.dance + '/4' : '💃 Danser'; sendPos(true);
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
  if (it.id === 'dj') { toggleDJ(); return; }
  if (it.id === 'photo') { flash = 1; doEmote('📸'); feed('📸 Clic ! Belle photo.'); return; }
  if (it.id === 'fog') { fogBurst = 1; net('fog', { i: myId }); return; }
  if (it.id === 'sink') { doEmote('💦'); return; }
}
function order(d) {
  if (me.coins < d.p) { feed('Pas assez de ⚡ pour ' + d.n + '. Danse sur la piste pour en gagner.'); return; }
  $('drinkPanel').classList.add('hidden'); setCoins(me.coins - d.p);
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

/* ---------- moderation ---------- */
var sel = null;
cv.addEventListener('pointerdown', function (e) {
  if (!started) return;
  var wx = (e.clientX - vw / 2) / zoom + camR.x, wy = (e.clientY - vh / 2) / zoom + camR.y, best = null, bd = 34;
  Object.keys(remotes).forEach(function (id) { var r = remotes[id], d = Math.hypot(r.x - wx, r.y - wy); if (d < bd) { bd = d; best = id; } });
  var m = $('pmenu');
  if (!best) { m.classList.add('hidden'); return; }
  sel = best; var r = remotes[best];
  m.innerHTML = '<b>' + esc(r.n) + '</b>'; m.style.left = Math.min(e.clientX, vw - 150) + 'px'; m.style.top = Math.min(e.clientY, vh - 130) + 'px';
  [['🚫 Bloquer', blockSel], ['⚠️ Signaler', reportSel], ['Annuler', function () { m.classList.add('hidden'); }]].forEach(function (a) { var b = document.createElement('button'); b.className = 'small'; b.textContent = a[0]; b.onclick = a[1]; m.appendChild(b); });
  m.classList.remove('hidden');
});
function blockSel() { if (!sel) return; blocked[sel] = remotes[sel] ? remotes[sel].n : '?'; try { localStorage.setItem('vc_blocked', JSON.stringify(blocked)); } catch (e) {} $('pmenu').classList.add('hidden'); feed('🚫 ' + blocked[sel] + ' est bloqué.'); delete remotes[sel]; }
function reportSel() { if (!sel) return; net('rep', { i: myId, t: sel, n: remotes[sel] ? remotes[sel].n : '' }); $('pmenu').classList.add('hidden'); feed('⚠️ Signalement envoyé. Merci.'); }
function onReport(p) {
  if (!p || !p.t) return; reportBy[p.t] = reportBy[p.t] || {}; reportBy[p.t][p.i] = 1;
  if (Object.keys(reportBy[p.t]).length >= 3 && !blocked[p.t] && p.t !== myId) { blocked[p.t] = p.n || '?'; delete remotes[p.t]; feed('🛡️ ' + (p.n || 'Un joueur') + ' est masqué (signalé plusieurs fois).'); }
}

/* ---------- network (light packets, interpolated) ---------- */
var sb = null, ch = null, online = false, djId = null, lastSent = 0, lastFull = 0, lastSig = '', joinTries = 0;
function setNet(ok) { online = ok; var n = $('net'); n.className = 'net ' + (ok ? 'ok' : 'bad'); n.title = ok ? 'Connecté' : 'Reconnexion…'; }
function net(ev, p) { if (ch && online) { try { ch.send({ type: 'broadcast', event: ev, payload: p }); } catch (e) {} } }
function join() {
  if (!window.supabase) { setNet(false); setTimeout(join, 2000); return; }
  if (!sb) sb = window.supabase.createClient(SUPA_URL, SUPA_KEY, { realtime: { params: { eventsPerSecond: 20 } } });
  if (ch) { try { sb.removeChannel(ch); } catch (e) {} }
  ch = sb.channel(ROOM, { config: { broadcast: { self: false }, presence: { key: myId } } });
  ch.on('broadcast', { event: 'p' }, function (m) { onPos(m.payload); });
  ch.on('broadcast', { event: 'chat' }, function (m) { var p = m.payload; if (!p || blocked[p.i]) return; var t = filt(String(p.t || '').slice(0, 140)); var r = remotes[p.i]; if (r) r.bubble = { t: t, until: now() + 6000 }; logChat(String(p.n || '?').slice(0, 14), t); });
  ch.on('broadcast', { event: 'em' }, function (m) { var p = m.payload, r = p && remotes[p.i]; if (r && EMOTES.concat(['📸', '💦']).indexOf(p.e) >= 0) r.emote = { e: p.e, until: now() + 3500 }; });
  ch.on('broadcast', { event: 'drink' }, function () { bartender.shake = 1.4; });
  ch.on('broadcast', { event: 'fog' }, function () { fogBurst = 1; });
  ch.on('broadcast', { event: 'rep' }, function (m) { onReport(m.payload); });
  ch.on('broadcast', { event: 'm' }, function (m) { onMusic(m.payload); });
  ch.on('broadcast', { event: 'ask' }, function () { if (me.dj) sendMusic(); });
  ch.on('presence', { event: 'sync' }, function () {
    var st = ch.presenceState(), ids = Object.keys(st), d = null;
    ids.forEach(function (k) { (st[k] || []).forEach(function (x) { if (x.dj) d = k; }); });
    $('count').textContent = ids.length + ' dans le club';
    if (djId && djId !== d && djId !== myId) djStop('Le DJ a quitté les platines.');
    djId = d; var nm = '';
    if (d) { var pr = (st[d] || [])[0]; nm = pr && pr.n ? pr.n : 'DJ'; }
    $('djName').textContent = d ? '🎧 DJ ' + nm : 'Aucun DJ'; refreshMusicUI();
    Object.keys(remotes).forEach(function (id) { if (ids.indexOf(id) < 0) delete remotes[id]; });
  });
  ch.on('presence', { event: 'join' }, function (e) { if (e.key !== myId) { if (e.newPresences && e.newPresences[0]) logChat('', '→ ' + String(e.newPresences[0].n || '?').slice(0, 14) + ' est entré', true); setTimeout(function () { sendPos(true); }, 300); } });
  ch.on('presence', { event: 'leave' }, function (e) { if (e.key !== myId && e.leftPresences && e.leftPresences[0]) logChat('', '← ' + String(e.leftPresences[0].n || '?').slice(0, 14) + ' est parti', true); delete remotes[e.key]; });
  ch.subscribe(function (status) {
    if (status === 'SUBSCRIBED') { joinTries = 0; setNet(true); track(); sendPos(true); setTimeout(function () { net('ask', {}); }, 800); }
    else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') { setNet(false); joinTries++; setTimeout(join, Math.min(15000, 1500 * joinTries)); }
  });
}
function track() { try { ch.track({ n: me.name, dj: !!me.dj }); } catch (e) {} }
function onPos(p) {
  if (!p || !p.i || p.i === myId || blocked[p.i]) return;
  var r = remotes[p.i], full = p.n !== undefined;
  if (!r) { if (!full) return; r = remotes[p.i] = { x: +p.x, y: +p.y, face: +p.f || 0, buf: [], n: '?', c: COLORS[0], q: 0 }; }
  var t = now(); r.last = t; r.tf = +p.f || 0;
  if (full) { r.n = String(p.n).slice(0, 14); r.c = COLORS.indexOf(p.c) >= 0 ? p.c : COLORS[0]; r.dance = p.d | 0; r.sit = p.s ? 1 : 0; r.dj = !!p.j; r.drink = String(p.r || '').slice(0, 4); r.q = +p.q || 0; }
  r.buf.push([t, +p.x, +p.y]); if (r.buf.length > 14) r.buf.shift();
  if (r.sit || (r.q && !full)) { /* seated or queued: keep buffer, still interpolated */ }
}
function sendPos(force) {
  var t = now(), sig = Math.round(me.x) + ',' + Math.round(me.y);
  var meta = me.dance + ',' + me.sit + ',' + me.dj + ',' + me.drink + ',' + me.qt, moving = sig !== lastSig;
  var metaChanged = meta !== sendPos.meta, fullDue = force || metaChanged || t - lastFull > 3000;
  if (!force && !fullDue && ((moving && t - lastSent < 100) || (!moving && t - lastSent < 3000))) return;
  if (!force && !moving && !fullDue) return;
  lastSent = t; lastSig = sig;
  if (fullDue) { lastFull = t; sendPos.meta = meta; net('p', { i: myId, n: me.name, x: Math.round(me.x), y: Math.round(me.y), c: me.color, f: +me.face.toFixed(2), d: me.dance, s: me.sit >= 0 ? 1 : 0, j: me.dj ? 1 : 0, r: me.drink, q: me.q ? me.qt : 0 }); }
  else net('p', { i: myId, x: Math.round(me.x), y: Math.round(me.y), f: +me.face.toFixed(2) });
}

/* ---------- music (YouTube IFrame API, synced via DJ broadcasts) ---------- */
var yt = null, ytReady = false, cur = null, queue = [], playing = false, muted = false, pendingState = null;
var tag = document.createElement('script'); tag.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(tag);
window.onYouTubeIframeAPIReady = function () {
  yt = new YT.Player('ytp', { width: 200, height: 113, playerVars: { playsinline: 1, controls: 0, disablekb: 1, rel: 0, origin: location.origin },
    events: { onReady: function () { ytReady = true; yt.setVolume(+$('vol').value); if (pendingState) { onMusic(pendingState); pendingState = null; } },
      onStateChange: function (e) { if (e.data === 0 && me.dj) djNext(); if (e.data === 1 && cur && !cur.title) { try { cur.title = yt.getVideoData().title; refreshMusicUI(); if (me.dj) sendMusic(); } catch (x) {} } },
      onError: function () { ytError(); } } });
};
function ytError() {
  $('ytErr').textContent = 'Ce lien YouTube ne peut pas être lu (privé, supprimé ou intégration bloquée).';
  if (me.dj) { feed('⚠️ Vidéo indisponible, on passe à la suivante.'); djNext(); }
}
function parseYT(u) { u = (u || '').trim(); var m = u.match(/(?:youtu\.be\/|v=|\/embed\/|\/shorts\/|\/live\/)([A-Za-z0-9_-]{11})/) || (/^[A-Za-z0-9_-]{11}$/.test(u) ? [0, u] : null); return m ? m[1] : null; }
function titleFor(vid, cb) { fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + vid)).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (j) { cb(String(j.title || '')); }).catch(function () { cb(''); }); }
function refreshMusicUI() {
  $('djCtl').classList.toggle('hidden', !me.dj);
  $('djBtn').textContent = me.dj ? 'Quitter les platines' : 'Devenir DJ';
  $('djBtn').disabled = !me.dj && !!djId;
  $('title').textContent = cur ? '🎵 ' + (cur.title || 'Musique en cours') : (djId ? 'Le DJ n\'a pas lancé de musique' : 'Aucune musique');
  $('queue').innerHTML = queue.length ? 'À suivre : ' + queue.map(function (q) { return esc(q.title || q.vid); }).join(' · ') : '';
}
function toggleDJ() {
  if (me.dj) { djStop(); me.dj = false; me.x = DJFREE.x; me.y = DJFREE.y; track(); sendPos(true); refreshMusicUI(); feed('Tu as quitté les platines.'); return; }
  if (djId && djId !== myId) { feed('🎧 Un DJ est déjà aux platines.'); $('musicPanel').classList.remove('hidden'); return; }
  me.dj = true; me.sit = -1; me.dance = 0; me.x = DJPOS.x; me.y = DJPOS.y; me.face = Math.PI / 2; track(); sendPos(true);
  $('musicPanel').classList.remove('hidden'); refreshMusicUI(); feed('🎧 Tu es aux platines. Ajoute un lien YouTube.');
}
$('djBtn').onclick = function () { if (me.dj) toggleDJ(); else if (djId) feed('🎧 Un DJ est déjà aux platines.'); else toggleDJ(); };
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
  net('m', { v: cur ? cur.vid : null, t: cur ? cur.title : '', pos: pos, pl: playing ? 1 : 0, q: queue.slice(0, 8) });
}
function onMusic(p) {
  if (me.dj || !p) return;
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
setInterval(function () { if (me.dj && cur && playing) sendMusic(); }, 5000);

/* ---------- drawing ---------- */
var SKIN = ['#f1c9a5', '#d9a273', '#a86c45', '#6b4128'], HAIR = ['#1a1a1a', '#5a3318', '#e6c35c', '#c0392b', '#8e44ad', '#2c3e50'];
function hashI(s, n) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h) % n; }
function drawAvatar(g, p, id, t) {
  var x = p.x, y = p.y, sit = !!p.sitting, d = p.dance | 0, ph = t * 7 + hashI(id, 10), by = 0, sc = 1, ang = p.face + Math.PI / 2, arm = 0, spin = 0;
  if (p.dj) d = 4;
  if (d === 1) { by = Math.sin(ph) * 2.5; arm = Math.sin(ph); }
  else if (d === 2) { spin = ph * 0.8; arm = 1; }
  else if (d === 3) { x += Math.sin(ph * 0.8) * 5; arm = Math.sin(ph * 1.6); }
  else if (d === 4) { by = -Math.abs(Math.sin(ph)) * 5; sc = 1 + Math.abs(Math.sin(ph)) * 0.08; arm = 1 + Math.sin(ph); }
  g.save(); g.translate(x, y);
  g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(-13, 2, 26, 9);
  g.translate(0, by); g.scale(sc, sc); g.rotate(ang + spin);
  var col = p.c || '#fff', skin = SKIN[hashI(id, 4)];
  var hx = 17 + 6 * arm, hy = 0 - (d ? 6 + 4 * Math.sin(ph + 1) : 0);
  g.fillStyle = skin; g.fillRect(-hx - 4, hy - 4, 8, 8); g.fillRect(hx - 4, (d === 3 ? hy + 5 * arm : hy) - 4, 8, 8);
  g.fillStyle = col; g.fillRect(-15, sit ? -8 : -9, 30, sit ? 16 : 18);
  g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(-15, sit ? -8 : -9, 30, 4);
  g.fillStyle = skin; g.fillRect(-9, -9, 18, 18);
  g.fillStyle = HAIR[hashI(id + 'h', 6)]; g.fillRect(-10, -2, 20, 11);
  g.fillStyle = '#111'; g.fillRect(-5, -7, 3, 3); g.fillRect(2, -7, 3, 3);
  if (p.dj) { g.fillStyle = '#00d0ff'; g.fillRect(-12, -4, 4, 10); g.fillRect(8, -4, 4, 10); g.fillRect(-10, -12, 20, 3); }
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
var beat = 0;
function draw(t, dt) {
  var ts = t / 1000, inten = (cur && playing) ? 1 : 0.45, bp = (ts * 124 / 60) % 1; beat = Math.pow(1 - bp, 3) * inten;
  camR.x = Math.round(cam.x / 2) * 2; camR.y = Math.round(cam.y / 2) * 2;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = false; ctx.fillStyle = '#030504'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.setTransform(K, 0, 0, K, cv.width / 2 - camR.x * K, cv.height / 2 - camR.y * K);
  var hw = cv.width / 2 / K, hh = cv.height / 2 / K, vx0 = camR.x - hw, vy0 = camR.y - hh, vx1 = camR.x + hw, vy1 = camR.y + hh;
  ctx.drawImage(staticCv, 0, 0, W, H);
  var T = 80;
  for (var c = 0; c < 10; c++) for (var r = 0; r < 8; r++) {
    var tx = DANCE.x + c * T, ty = DANCE.y + 10 + r * T; if (tx > vx1 || tx + T < vx0 || ty > vy1 || ty + T < vy0) continue;
    var hue = [160, 140, 210, 35, 95][(c + r * 2 + Math.floor(ts * 2)) % 5], a = (0.08 + 0.24 * (0.5 + 0.5 * Math.sin(ts * 3.2 - (c + r) * 0.7)) + beat * 0.22) * inten;
    ctx.fillStyle = 'hsla(' + hue + ',100%,55%,' + Math.min(0.7, a).toFixed(2) + ')'; ctx.fillRect(tx + 4, ty + 4, T - 8, T - 8);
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
  var cols = ['#2f7bff', '#00e5ff', '#00e5a0', '#3fa9ff'], n = fx ? 7 : 4; ctx.lineWidth = 4;
  for (var l = 0; l < n; l++) { var ox = 1060 + l * (480 / (n - 1)), ang = Math.PI / 2 + Math.sin(ts * (0.7 + l * 0.13) + l) * 0.9, ex = ox + Math.cos(ang) * 900, ey = 120 + Math.sin(ang) * 900; ctx.strokeStyle = cols[l % 4]; ctx.globalAlpha = (0.4 + 0.25 * beat) * inten + 0.1; ctx.beginPath(); ctx.moveTo(ox, 120); ctx.lineTo(ex, ey); ctx.stroke(); }
  ctx.globalAlpha = 0.6; ctx.drawImage(sprites.amber, STAGE.x + 150, STAGE.y - 20, 300, 340); ctx.globalAlpha = 0.3 + beat * 0.3; ctx.drawImage(sprites.amber, STAGE.x + 300, STAGE.y + 30, 300, 300);
  ctx.globalAlpha = 0.25; ctx.drawImage(sprites.yel, VIP.x + 120, VIP.y + 80, 400, 400);
  ctx.globalAlpha = 0.15; ctx.drawImage(sprites.teal, 100, 400, 500, 300);
  var sc2 = ts % 12; if (fx && cur && playing && sc2 < 1.5 && Math.floor(sc2 * 6) % 2 === 0) { ctx.globalAlpha = 0.14; ctx.fillStyle = '#fff'; ctx.fillRect(DANCE.x, DANCE.y, DANCE.w, DANCE.h); }
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  // mirror ball (pixel)
  ctx.save(); ctx.translate(BALL.x, BALL.y); ctx.fillStyle = '#9aa'; ctx.fillRect(-20, -20, 40, 40); ctx.fillStyle = '#cdd'; for (var m = -2; m <= 1; m++) for (var m2 = -2; m2 <= 1; m2++) if ((m + m2) % 2 === 0) ctx.fillRect(m * 10, m2 * 10, 10, 10);
  ctx.fillStyle = '#fff'; ctx.fillRect(-12 + Math.round(Math.sin(ts * 3) * 6), -12, 8, 8); ctx.restore();
  var nf = fx ? 12 : 6; for (var f = 0; f < nf; f++) { var fxp = ((ts * (8 + f * 3) + f * 420) % (W + 600)) - 300, fyp = 200 + ((f * 337) % (H - 400)) + Math.sin(ts * 0.2 + f) * 60; ctx.globalAlpha = 0.09 + (fogBurst > 0 && f % 2 ? fogBurst * 0.15 : 0); ctx.drawImage(sprites.fog, fxp - 260, fyp - 200, 520, 400); }
  if (fogBurst > 0) { ctx.globalAlpha = Math.min(0.5, fogBurst * 0.5); ctx.drawImage(sprites.fog, 1100, 150, 700, 600); fogBurst -= dt * 0.15; }
  ctx.globalAlpha = 1;
  // overlay: labels, flash, vignette at full resolution
  var d = cv2._d; c2.setTransform(d, 0, 0, d, 0, 0); c2.clearRect(0, 0, vw, vh);
  c2.setTransform(d * zoom, 0, 0, d * zoom, d * (vw / 2 - camR.x * zoom), d * (vh / 2 - camR.y * zoom));
  list.forEach(function (it) { var p = it[1]; if (p.x < vx0 - 60 || p.x > vx1 + 60 || p.y < vy0 - 80 || p.y > vy1 + 60) return; drawLabel(c2, p, t); });
  c2.font = 'bold 11px Arial'; c2.textAlign = 'center'; c2.fillStyle = '#ffb36b'; c2.fillText('Barman', bartender.x || 380, 276);
  c2.fillStyle = '#ffd32a'; c2.fillText('Videur', BOUNCER.x, BOUNCER.y - 24);
  c2.setTransform(d, 0, 0, d, 0, 0);
  if (flash > 0) { c2.fillStyle = 'rgba(255,255,255,' + Math.min(1, flash * 0.8) + ')'; c2.fillRect(0, 0, vw, vh); flash -= dt * 2.5; }
  c2.drawImage(vig, 0, 0, vw, vh);
}
function drawNPCs(ts, dt) {
  var bx = 380 + Math.sin(ts * 0.4) * 140, by = 300; bartender.x = bx;
  var sh = bartender.shake > 0 ? Math.sin(ts * 28) * 6 * Math.min(1, bartender.shake) : 0; if (bartender.shake > 0) bartender.shake -= dt;
  drawAvatar(ctx, { x: bx + sh * 0.3, y: by, face: Math.PI / 2, c: '#2a2a2a', dance: bartender.shake > 0 ? 3 : 0 }, 'barman', ts);
  if (bartender.shake > 0) { ctx.font = '18px Arial'; ctx.textAlign = 'center'; ctx.fillText('🍸', bx + 22 + sh, by - 4); }
  if (!djId) drawAvatar(ctx, { x: DJPOS.x, y: DJPOS.y, face: Math.PI / 2, c: '#00d0ff', dance: 4, dj: true }, 'robotdj', ts);
  drawAvatar(ctx, { x: BOUNCER.x, y: BOUNCER.y, face: Math.PI / 2, c: '#0a0a0a', dance: 0 }, 'bouncer', ts);
  ctx.fillStyle = '#000'; ctx.fillRect(BOUNCER.x - 6, BOUNCER.y + 2, 12, 4);
}

/* ---------- loop ---------- */
var last = 0;
function loop(t) {
  requestAnimationFrame(loop); if (!started) return;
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
  var tn = now(), rt = tn - 140;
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
  var k2 = 1 - Math.pow(0.002, dt); cam.x += (me.x - cam.x) * k2; cam.y += (me.y - cam.y) * k2;
  var hw = vw / 2 / zoom, hh = vh / 2 / zoom; cam.x = Math.max(hw, Math.min(W - hw, cam.x)); cam.y = Math.max(hh, Math.min(H - hh, cam.y));
  var it = findInter(), pr = $('prompt'), ab = $('actBtn');
  if (it) { pr.textContent = coarse ? it.label.replace(' (E)', '') : it.label; pr.classList.remove('hidden'); ab.classList.remove('hidden'); } else { pr.classList.add('hidden'); ab.classList.add('hidden'); }
  draw(t, dt);
}

function startGame() {
  buildStatic(); resize(); started = true; $('hud').classList.remove('hidden'); $('fxBtn').style.opacity = fx ? 1 : 0.5; setCoins(me.coins);
  me.x = BOUNCER.x; me.y = BOUNCER.y + 60; cam.x = me.x; cam.y = me.y - 120;
  join(); logChat('', 'Bienvenue dans VueClub, ' + me.name + '. Clique un joueur pour le bloquer ou le signaler.', true);
  document.addEventListener('visibilitychange', function () { if (!document.hidden && !online) join(); });
  addEventListener('online', function () { join(); });
  if (qs.get('skip') === '1') { passDoor(); } else enterQueue();
}
resize(); requestAnimationFrame(loop);
window.__vc = { me: me, remotes: remotes };
})();

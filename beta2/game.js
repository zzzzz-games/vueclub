/* VueClub - client: pixel-art rendering, input, multiplayer (Supabase Realtime broadcast), YouTube sync */
(function () {
'use strict';
var SUPA_URL = 'https://yascqopdkfglhslbnbmw.supabase.co';
var SUPA_KEY = 'sb_publishable_m2IiCyaE3hcW77y4ZNZOew_OwkZESAI';
var ROOM = 'vueclub-beta-v1'; try { var rq = new URLSearchParams(location.search).get('room'); if (rq && /^[a-z0-9]{3,12}$/.test(rq)) ROOM = 'vueclub-t-' + rq; } catch (e) {}
var K = 0.25; // internal pixels per world unit (pixel-art look)
var $ = function (id) { return document.getElementById(id); };
var cv = $('cv'), ctx = cv.getContext('2d'), cv2 = $('cv2'), c2 = cv2.getContext('2d');
var qs = new URLSearchParams(location.search);
var coarse = matchMedia('(pointer:coarse)').matches;
var fx = coarse ? 0 : 1;
var myId = Math.random().toString(36).slice(2, 10);
/* v44 anti-doublon: un seul onglet actif par navigateur — un ancien onglet ouvert continuait
   a diffuser sa position (fantome de soi-meme visible par tous, micro accroche, etc.) */
var SESS = Math.random().toString(36).slice(2, 10);
try { localStorage.setItem('vc_sess', SESS); } catch (e) {}
addEventListener('storage', function (e) {
  if (e.key !== 'vc_sess' || !e.newValue || e.newValue === SESS) return;
  try { if (window.VCVOICE) window.VCVOICE.stop(); } catch (x) {}
  try { if (room) room.leave(); } catch (x) {}
  started = false;
  document.body.insertAdjacentHTML('beforeend', '<div style="position:fixed;inset:0;background:rgba(5,5,10,0.94);color:#fff;display:flex;align-items:center;justify-content:center;z-index:99999;text-align:center;padding:24px"><div>👯 VUclub est ouvert dans un autre onglet.<br>Cet onglet est mis en pause pour eviter un double de toi.<br><br><button onclick="location.reload()" style="font:inherit;padding:10px 18px">Reprendre ici</button></div></div>');
});
var me = { x: SPAWN.x, y: SPAWN.y, face: -Math.PI / 2, dance: 0, sit: -1, dj: false, drink: '', name: '', color: COLORS[0], q: false, qt: 0, coins: START_COINS };
var coins = parseInt(localStorage.getItem('vc_coins'), 10); if (isNaN(coins)) coins = START_COINS; me.coins = coins;
var remotes = {}, blocked = {}, reportBy = {};
try { blocked = JSON.parse(localStorage.getItem('vc_blocked') || '{}'); } catch (e) {}
var started = false, vw = 0, vh = 0, zoom = 1, cam = { x: SPAWN.x, y: SPAWN.y }, camR = { x: 0, y: 0 };
var uzoom = 1; // zoom utilisateur (bouton carte / molette) : 1 = normal, <1 = dezoom pour voir la map
function zeff() { return zoom * uzoom; }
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
  Object.keys(remotes).forEach(function (id) { var r = remotes[id]; if (r.q && Date.now() - r.q < 120000) l.push({ id: id, qt: r.q }); }); /* v44: un joueur fige dans la file ne bloque plus la porte */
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
  if (!window.QUIZ_ON) { if (!bBusy) { bBusy = true; $('bq').textContent = 'Bienvenue au VU Club, 1 boisson offerte.'; $('ba').innerHTML = ''; setTimeout(passDoor, 1100); } return; }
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

/* ---------- ballon (v45): mini-foot synchronise — marche dedans pour shooter ---------- */
var ball = { x: 1300, y: 760, vx: 0, vy: 0 }, ballKickBy = null, ballKickT = 0, ballSyncT = 0;
function ballNet() { net('b', { i: myId, x: Math.round(ball.x), y: Math.round(ball.y), vx: Math.round(ball.vx), vy: Math.round(ball.vy) }); }
function ballTick(dt) {
  var t = now();
  if (t - ballKickT > 250 && !me.q && !me.dj && me.sit < 0) {
    var dx = ball.x - me.x, dy = ball.y - me.y, dd = Math.hypot(dx, dy), mv = Math.hypot(sv.x, sv.y);
    if (dd < 26 && mv > 0.3) {
      ballKickT = t; ballKickBy = myId;
      var k = 300 + mv * 160; ball.vx = sv.x / mv * k; ball.vy = sv.y / mv * k;
      ball.x = me.x + dx / (dd || 1) * 26; ball.y = me.y + dy / (dd || 1) * 26;
      net('kick', { vx: Math.round(ball.vx), vy: Math.round(ball.vy) });
    }
  }
  if (ball.vx || ball.vy) {
    var nx = ball.x + ball.vx * dt, ny = ball.y + ball.vy * dt;
    try { if (hit(nx, ball.y, 8) || tables(nx, ball.y, 8)) ball.vx = -ball.vx * 0.55; else ball.x = nx; } catch (e) { ball.x = nx; }
    try { if (hit(ball.x, ny, 8) || tables(ball.x, ny, 8)) ball.vy = -ball.vy * 0.55; else ball.y = ny; } catch (e) { ball.y = ny; }
    var fr = Math.pow(0.35, dt); ball.vx *= fr; ball.vy *= fr;
    if (Math.hypot(ball.vx, ball.vy) < 10) { ball.vx = 0; ball.vy = 0; }
  }
}
function drawBall(g) {
  var X = Math.round(ball.x / 4) * 4, Y = Math.round(ball.y / 4) * 4;
  g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(X - 8, Y + 6, 20, 6);
  g.fillStyle = '#f4f4f4'; g.fillRect(X - 6, Y - 6, 16, 16);
  g.fillStyle = '#1a1a1a'; g.fillRect(X - 2, Y - 2, 8, 8);
  g.fillStyle = '#1a1a1a'; g.fillRect(X - 6, Y - 6, 4, 4); g.fillRect(X + 6, Y + 6, 4, 4);
}

/* ---------- canvas ---------- */
var staticCv = null, sprites = {}, vig = null;
var PXN = 2, cvOx = 0, cvOy = 0;
function resize() {
  var d = window.devicePixelRatio || 1, z0 = Math.max(0.75, Math.min(vw0() / 900, vh0() / 650));
  vw = innerWidth; vh = innerHeight; cv2.width = vw * Math.min(d, coarse ? 1.5 : 2); cv2.height = vh * Math.min(d, coarse ? 1.5 : 2); cv2._d = Math.min(d, coarse ? 1.5 : 2);
  PXN = Math.max(2, Math.round(z0 / K * d)); zoom = PXN * K / d;
  cv.width = Math.ceil(vw * d / PXN); cv.height = Math.ceil(vh * d / PXN); cvOx = Math.round(cv.width / 2); cvOy = Math.round(cv.height / 2);
  var cw = cv.width * PXN / d, ch = cv.height * PXN / d; cv.style.inset = 'auto'; cv.style.width = cw + 'px'; cv.style.height = ch + 'px'; cv.style.left = (vw / 2 - cvOx * PXN / d) + 'px'; cv.style.top = (vh / 2 - cvOy * PXN / d) + 'px';
  makeVignette();
}
function vw0() { return innerWidth; } function vh0() { return innerHeight; }
addEventListener('resize', resize);
function makeVignette() {
  vig = document.createElement('canvas'); vig.width = 256; vig.height = 256;
  var g = vig.getContext('2d'), r = g.createRadialGradient(128, 128, 60, 128, 128, 190);
  r.addColorStop(0, 'rgba(0,0,0,0)'); r.addColorStop(1, 'rgba(0,0,10,0.7)'); g.fillStyle = r; g.fillRect(0, 0, 256, 256);
}
function spriteGlow(col) { return VCPIX.glow(col); }
function neonRect(g, x, y, w, h, col, lw) { g.save(); g.strokeStyle = col; g.lineWidth = lw || 3; g.strokeRect(x, y, w, h); g.restore(); }
function neonText(g, txt, x, y, col, size) {
  g.save(); g.font = 'bold ' + size + 'px "Courier New",monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = col; g.globalAlpha = 0.35; g.fillText(txt, x + 2, y + 2); g.fillText(txt, x - 2, y); g.globalAlpha = 1; g.fillStyle = col; g.fillText(txt, x, y); g.restore();
}
function buildStatic() {
  staticCv = VCPIX.build();
  sprites.teal = spriteGlow('rgba(18,200,184,0.9)'); sprites.blue = spriteGlow('rgba(255,62,165,0.75)'); sprites.amber = spriteGlow('rgba(255,200,0,0.85)'); sprites.yel = spriteGlow('rgba(123,214,42,0.85)'); sprites.fog = spriteGlow('rgba(170,165,160,0.35)');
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
/* mur du fond (haut), couloir bar, flancs, facade */
  tag('VU', 140, 36, -0.04, COL[0], 34); tag('NIGHT', 420, 34, 0.03, COL[3], 30); tag('club', 820, 34, -0.03, COL[2], 32); tag('LIVE', 1700, 34, 0.04, COL[1], 32); tag('FUNK', 2300, 34, -0.03, COL[4], 30);
  tag('VU', 26, 560, -1.45, COL[2], 34); tag('BASS', 28, 1000, -1.55, COL[0], 32); tag('JET', 2574, 700, 1.5, COL[1], 34); tag('SET', 2576, 1100, 1.55, COL[3], 30);
  tag('DJ', 1960, 640, 0.02, COL[0], 28); tag('VU', 2200, 1190, 0.03, COL[3], 26);
  tag('RAVE', 240, 1790, -0.05, COL[1], 40); tag('VUclub', 1050, 1795, 0.03, COL[4], 38); tag('FRESH', 1750, 1800, -0.04, COL[2], 38); tag('GROOVE', 2350, 1795, 0.04, COL[0], 36);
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
function renderDrinks() { drP.innerHTML = ''; if (!welcomed) { var g0 = document.createElement('button'); g0.textContent = '\ud83c\udf81 Verre de bienvenue offert'; g0.onclick = function () { welcomed = true; me.drink = '\ud83c\udf78'; addDrunk(10); addPop(2); bartender.shake = 1.2; sendPos(true); WM.close('drinkPanel'); feed('\ud83c\udf78 Le barman te tend ton verre offert. Bienvenue !'); renderDrinks(); setTimeout(function () { if (me.drink === '\ud83c\udf78') { me.drink = ''; sendPos(true); } }, 25000); }; drP.appendChild(g0); } DRINKS.forEach(function (d) { var b = document.createElement('button'); b.textContent = d.e + ' ' + d.n + ' · ' + d.p + '⚡'; b.onclick = function () { order(d); }; drP.appendChild(b); }); }
renderDrinks();
$('emoBtn').onclick = function () { toggle('emoPanel'); };
$('danceBtn').onclick = cycleDance;
if ($('helpBtn')) $('helpBtn').onclick = function () { WM.toggle('help'); };
$('helpClose').onclick = function () { WM.close('help'); };
$('actBtn').onclick = interact;
if ($('musicBtn')) $('musicBtn').onclick = function () { WM.toggle('musicPanel'); };
$('chatBtn').onclick = function () { openChat(!WM.isOpen('chatPanel')); };
$('scrBtn').onclick = function () { if (me.dj || me.q) return; me.x = 1300; me.y = 262; me.face = -Math.PI / 2; me.sit = -1; sendPos(true); };
$('fxBtn').onclick = function () { fx = fx ? 0 : 1; $('fxBtn').style.opacity = fx ? 1 : 0.5; };
function openChat(open) { if (open) { WM.open('chatPanel'); setTimeout(function () { $('chatIn').focus(); }, 30); } else { WM.close('chatPanel'); $('chatIn').blur(); } }
function cycleDance() {
  if (me.q) return; me.dance = (me.dance + 1) % (ND + 1); if (me.dance && me.sit >= 0) me.sit = -1; me.dx0 = me.x; me.dy0 = me.y;
  $('danceBtn').textContent = me.dance ? '💃 Danse ' + me.dance + '/' + ND : '💃 Danser'; sendPos(true);
}
function doEmote(e) { emoteMe = { e: e, until: now() + 3500 }; net('em', { i: myId, e: e }); }
function now() { return performance.now(); }
function setCoins(v) { me.coins = Math.max(0, Math.round(v)); localStorage.setItem('vc_coins', me.coins); $('coins').textContent = '⚡ ' + me.coins; }

/* ---------- verre de bienvenue + ivresse (beta, local session): flou leger + vacillement, redescend avec le temps ---------- */
var welcomed = false, drunk = 0, drunkAcc = 0;
function addDrunk(n) { drunk = Math.max(0, Math.min(100, drunk + n)); }
/* ---------- popularite (beta, locale a la session): danse, verres, commandes au bar ---------- */
var POP = { v: 0, el: null, fill: null, max: false };
function popInit() {
  if (POP.el) return; var d = document.createElement('div'); d.id = 'popbar';
  d.style.cssText = 'position:fixed;top:64px;left:50%;transform:translateX(-50%);z-index:31;display:flex;align-items:center;gap:6px;background:rgba(10,10,16,0.85);border:1px solid #333;border-radius:10px;padding:3px 10px;font:700 11px -apple-system,sans-serif;color:#ffd400;pointer-events:none';
  var b = document.createElement('div'); b.style.cssText = 'width:90px;height:8px;background:#222;border-radius:4px;overflow:hidden';
  var f = document.createElement('div'); f.style.cssText = 'height:100%;width:0%;background:linear-gradient(90deg,#ff3ea5,#ffd400);transition:width .4s';
  b.appendChild(f); d.appendChild(document.createTextNode('\u2b50')); d.appendChild(b);
  var t = document.createElement('span'); t.id = 'popct'; t.textContent = '0'; d.appendChild(t);
  document.body.appendChild(d); POP.el = d; POP.fill = f;
}
function addPop(n) {
  popInit(); POP.v = Math.max(0, Math.min(100, POP.v + n));
  POP.fill.style.width = POP.v + '%'; var t = document.getElementById('popct'); if (t) t.textContent = POP.v;
  if (POP.v >= 100 && !POP.max) { POP.max = true; feed('\u2b50 Popularit\u00e9 au max : star du club !'); }
}
/* ---------- verres poses dans le club: on peut les prendre (reviennent ~90 s plus tard, localement) ---------- */
var GLCOLS = ['#ff3ea5', '#ffd400', '#12c8b8', '#a24bff', '#ff8c42', '#7bd62a'];
var glasses = GLASSES.map(function (g) { return { x: g[0], y: g[1], taken: 0 }; });
function drawGlasses() {
  var t = Date.now();
  glasses.forEach(function (gl, i) {
    if (gl.taken) { if (t - gl.taken > 90000) gl.taken = 0; else return; }
    ctx.fillStyle = 'rgba(215,235,255,0.92)'; ctx.fillRect(gl.x - 4, gl.y - 12, 8, 12);
    ctx.fillStyle = GLCOLS[i % GLCOLS.length]; ctx.fillRect(gl.x - 4, gl.y - 6, 8, 6);
    ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillRect(gl.x - 4, gl.y - 12, 8, 2);
  });
}
/* ---------- interactions ---------- */
function rectDist(px, py, r) { var cx = Math.max(r[0], Math.min(px, r[0] + r[2])), cy = Math.max(r[1], Math.min(py, r[1] + r[3])); return Math.hypot(px - cx, py - cy); }
function findInter() {
  if (me.q) return null;
  if (me.sit >= 0) return { id: 'stand', label: 'Se lever (E)' };
  var best = null, bd = 1e9;
  INTER.forEach(function (it) { var d = rectDist(me.x, me.y, it.rect); if (d < it.range && d < bd) { best = it; bd = d; } });
  if (best) return best;
  for (var gi = 0; gi < glasses.length; gi++) { var g2 = glasses[gi]; if (!g2.taken && Math.hypot(me.x - g2.x, me.y - g2.y) < 64) return { id: 'glass', g: gi, label: 'Prendre le verre (E)' }; }
  for (var i = 0; i < SEATS.length; i++) { var s = SEATS[i]; if (Math.hypot(me.x - s.x, me.y - s.y) < 46) return { id: 'seat', seat: i, label: 'S\'asseoir (E)' }; }
  return null;
}
function interact() {
  var it = findInter(); if (!it) return;
  if (it.id === 'stand') { me.sit = -1; me.y += 28 * (Math.sin(me.face) > 0 ? 1 : -1); sendPos(true); return; }
  if (it.id === 'seat') { var s = SEATS[it.seat]; me.sit = it.seat; me.x = s.x; me.y = s.y; me.face = s.face; me.dance = 0; $('danceBtn').textContent = '💃 Danser'; sendPos(true); return; }
  if (it.id === 'glass') { var gl = glasses[it.g]; if (!gl || gl.taken) return; if (me.drink) { feed('Tu as d\u00e9j\u00e0 un verre en main.'); return; } gl.taken = Date.now(); me.drink = '\ud83c\udf78'; addPop(5); addDrunk(20); sendPos(true); net('gl', { i: myId, g: it.g }); feed('\ud83c\udf78 Tu as pris le verre pos\u00e9 l\u00e0. Chhht.'); setTimeout(function () { if (me.drink === '\ud83c\udf78') { me.drink = ''; sendPos(true); } }, 25000); return; }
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
  bartender.shake = 1.6; me.drink = d.e; addPop(3); addDrunk(30); sendPos(true); net('drink', { i: myId, e: d.e });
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
  function setDance(n) { if (me.q || me.dj) return; me.dance = n; me.dx0 = me.x; me.dy0 = me.y; if (me.sit >= 0) me.sit = -1; $('danceBtn').textContent = n ? '\uD83D\uDC83 Danse ' + n + '/' + ND : '\uD83D\uDC83 Danser'; sendPos(true); }
  function onPlayer(e) { var wx = (e.clientX - vw / 2) / zeff() + camR.x, wy = (e.clientY - vh / 2) / zeff() + camR.y, hit = false; Object.keys(remotes).forEach(function (id) { var r = remotes[id]; if (Math.hypot(r.x - wx, r.y - wy) < 34) hit = true; }); return hit; }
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
  var wx = (e.clientX - vw / 2) / zeff() + camR.x, wy = (e.clientY - vh / 2) / zeff() + camR.y, best = null, bd = 34;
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
/* ---------- reseau beta2: serveur Colyseus autoritaire (etat partage, fin des fantomes) ---------- */
var SERV_URL = qs.get('serv') || (location.hostname === 'localhost' || location.hostname === '127.0.0.1' ? 'ws://' + location.hostname + ':2567' : 'wss://vuclub-beta.onrender.com');
// v59: le serveur gratuit (Render) s'endort apres ~15 min sans visite et met ~30 s a se reveiller.
// On le reveille des l'affichage de la page, pendant que le joueur tape son pseudo.
var HEALTH_URL = SERV_URL.replace(/^ws/, 'http').replace(/\/$/, '') + '/healthz';
function warmServer() { try { fetch(HEALTH_URL, { mode: 'no-cors', cache: 'no-store' }).catch(function () {}); } catch (e) {} }
warmServer();
var warmT = setInterval(function () { if (online) { clearInterval(warmT); warmT = 0; } else warmServer(); }, 8000);
var UID = (function () {
  try { var u = localStorage.getItem('vc_uid'); if (!u) { u = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem('vc_uid', u); } return u; }
  catch (e) { return Math.random().toString(36).slice(2) + Date.now().toString(36); }
})();
var room = null, mySession = '', online = false, djId = null, lastSent = 0, lastFull = 0, lastSig = '', joinTries = 0, known = {}, rejoinT = 0, djOptT = 0, lastMu = null, lastRx = Date.now(), reconnecting = false, rtoken = '';
var wasOnline = false, wakeEl = null;
function setNet(ok) { online = ok; var n = $('net'); n.className = 'net ' + (ok ? 'ok' : 'bad'); n.title = ok ? 'Connecte' : 'Reconnexion...';
  if (!wakeEl) { wakeEl = document.createElement('div'); wakeEl.id = 'wakeBanner'; wakeEl.style.cssText = 'position:fixed;top:44px;left:50%;transform:translateX(-50%);z-index:60;padding:8px 14px;border-radius:12px;background:#111d;border:2px solid #ff3b5c;color:#fff;font:bold 13px monospace;max-width:92vw;text-align:center;'; document.body.appendChild(wakeEl); }
  if (ok) { wasOnline = true; wakeEl.style.display = 'none'; }
  else { wakeEl.textContent = wasOnline ? '\u23F3 Reconnexion en cours...' : '\u23F3 Le serveur se r\u00e9veille (gratuit), encore quelques secondes...'; wakeEl.style.display = 'block'; }
}
var M = { rx: 0, tx: 0, frames: 0, slow: 0, rejoin: 0, last: { rx: 0, tx: 0, frames: 0, t: 0 }, fps: 0, rxs: 0, txs: 0, worst: 0 };
/* v62: journal de bord local — chaque coupure est notee ici puis envoyee au serveur a la reconnexion */
var DIAG = [], diagLast = {};
try { DIAG = JSON.parse(localStorage.getItem('vc_diag') || '[]'); } catch (e) {}
function dlog(ev, info) {
  var t = Date.now(); if (diagLast[ev] && t - diagLast[ev] < 5000) return; diagLast[ev] = t;
  DIAG.push([Math.round(t / 1000), ev, String(info == null ? '' : info).slice(0, 80)]);
  if (DIAG.length > 60) DIAG = DIAG.slice(-60);
  try { localStorage.setItem('vc_diag', JSON.stringify(DIAG)); } catch (e) {}
}
function diagFlush() { // a la (re)connexion: le serveur note notre journal dans ses logs
  if (!DIAG.length) return;
  var dl = DIAG; DIAG = []; try { localStorage.setItem('vc_diag', '[]'); } catch (e) {}
  net('diag', { l: dl.slice(-40).map(function (x) { return x[0] + ' ' + x[1] + (x[2] ? ' ' + x[2] : ''); }) });
}
function net(ev, p) { M.tx++; if (room && online) { try { room.send(ev, p); } catch (e) {} } }
var RATE = { dk: [2, 4], chat: [1.5, 4], em: [1, 3], drink: [1, 3], fog: [0.3, 1], rep: [0.2, 2], adm: [5, 20], vs: [30, 60], tk: [3, 8], gl: [1, 3] }, buckets = {}, netErr = 0, netDrop = 0;
function allow(ev, id) { // seau a jetons par emetteur et par evenement (anti-flood)
  var r = RATE[ev]; if (!r) return true; var k = ev + '|' + id, t = Date.now(), b = buckets[k];
  if (!b) { b = buckets[k] = { n: r[1], t: t }; if (Object.keys(buckets).length > 600) buckets = {}; }
  b.n = Math.min(r[1], b.n + (t - b.t) / 1000 * r[0]); b.t = t;
  if (b.n < 1) { netDrop++; return false; } b.n -= 1; return true;
}
function track() {}
function djStale() { return false; } // beta2: le serveur libere les platines a la deconnexion, pas de DJ fantome
var djSeenAt = 0, lastStale = false;
var djSince = 0;
function stateSync(st) {
  var t = now(), seen = {};
  st.players.forEach(function (p, id) {
    if (id === mySession) return;
    if (p.off) { seen[id] = 1; delete remotes[id]; return; } // absent (reconnexion en cours): masque sans "est parti"
    seen[id] = 1;
    var r = remotes[id];
    if (!r) {
      r = remotes[id] = { x: p.x, y: p.y, face: p.face, buf: [], n: '?', c: '#fff', q: 0 };
      var kn = known[id]; if (!kn || t - kn.seen > 120000) logChat('', '\u2192 ' + String(p.name || '?').slice(0, 14) + ' est entre', true);
    }
    known[id] = { seen: t };
    r.last = t; r.tf = p.face; r.n = String(p.name || '?'); r.c = String(p.color || '#fff');
    r.dance = p.dance | 0; r.sit = p.sit | 0; r.dj = !!p.dj; r.drink = String(p.drink || ''); r.q = p.q ? (p.qt || 1) : 0;
    r.talk = p.talk ? 1 : 0; if (p.talk) r.talkAt = Date.now();
    r.buf.push([t, p.x, p.y]); if (r.buf.length > 14) r.buf.shift();
  });
  Object.keys(remotes).forEach(function (id) { if (!seen[id]) { var nm = remotes[id].n; delete remotes[id]; logChat('', '\u2190 ' + String(nm || '?').slice(0, 14) + ' est parti', true); } });
  $('count').textContent = st.players.size + ' en ligne';
  var mp = st.players.get(mySession);
  if (mp) {
    me.talk = !!mp.talk;
    if (me.q && !mp.q) { me.q = false; me.qt = 0; quiz = null; bBusy = false; $('bouncer').classList.add('hidden'); me.x = mp.x; me.y = mp.y; me.face = -Math.PI / 2; cam.x = me.x; cam.y = me.y; feed('\ud83c\udf89 Tu es dans le club !'); }
    else me.q = mp.q;
    if (mp.dj !== me.dj && (mp.dj || t - djOptT > 2000)) me.dj = mp.dj; // ne pas casser la prise de platines optimiste
    if (!me.q && Math.hypot(mp.x - me.x, mp.y - me.y) > 220) { me.x = mp.x; me.y = mp.y; } // correction serveur (anti-vitesse)
  }
  var b = st.ball;
  if (Math.hypot(b.x - ball.x, b.y - ball.y) > 90) { ball.x = b.x; ball.y = b.y; } else { ball.x += (b.x - ball.x) * 0.35; ball.y += (b.y - ball.y) * 0.35; }
  ball.vx = b.vx; ball.vy = b.vy;
  var mu = st.music, by = mu.by || null, mplay = !!(mu.playing && by);
  if (by !== djId) {
    if (djId && djId !== mySession && !by) djStop('Le DJ a quitte les platines.');
    djId = by; var nm = '';
    if (by) { var dp = st.players.get(by); nm = dp ? String(dp.name || 'DJ') : 'DJ'; }
    $('djName').textContent = by ? '\ud83c\udfa7 DJ ' + nm : 'Aucun DJ'; refreshMusicUI(); autoApply();
  }
  var key = by + '|' + mu.vid + '|' + (mplay ? 1 : 0) + '|' + Math.round(mu.pos) + '|' + (mu.q || '');
  if (key !== lastMu) {
    lastMu = key;
    if (mplay) { var q2 = []; try { q2 = JSON.parse(mu.q || '[]'); } catch (e) {} onMusic({ i: by, v: mu.vid, t: mu.title, pos: mu.pos, pl: 1, q: q2 }); }
    else if (!me.dj && cur && !autoOn) djStop('');
  }
}
function wire(r, fresh) {
  room = r; mySession = r.sessionId; window.__room = r; rtoken = r.reconnectionToken || '';
  lastRx = Date.now(); joinTries = 0; setNet(true);
  diagFlush();
  if (fresh) setTimeout(function () { net('ask', {}); }, 800);
  r.onMessage('hb', function () { lastRx = Date.now(); });
  r.onMessage('chat', function (p) { M.rx++; try { if (!p || !allow('chat', p.i) || blocked[p.i]) return; var t2 = filt(String(p.t || '').slice(0, 140)); var rr = remotes[p.i]; if (rr) rr.bubble = { t: t2, until: now() + 6000 }; logChat(String(p.n || '?').slice(0, 14), t2); } catch (e) { netErr++; } });
  r.onMessage('em', function (p) { M.rx++; var rr = p && remotes[p.i]; if (rr && allow('em', p.i) && EMOTES.concat(['\ud83d\udcf8', '\ud83d\udca6']).indexOf(p.e) >= 0) rr.emote = { e: p.e, until: now() + 3500 }; });
  r.onMessage('drink', function () { M.rx++; bartender.shake = 1.4; });
  r.onMessage('fog', function () { M.rx++; fogBurst = 1; });
  r.onMessage('gl', function (p) { M.rx++; var g2 = p && glasses[p.g | 0]; if (g2) g2.taken = Date.now(); });
  r.onMessage('rep', function (p) { M.rx++; onReport(p); });
  r.onMessage('vs', function (p) { M.rx++; try { VCVOICE.onSig(p); } catch (e) {} });
  r.onMessage('tk', function (p) { M.rx++; try { VCVOICE.onTalk(p); } catch (e) {} });
  r.onMessage('adm', function (p) { M.rx++; onAdmin(p); });
  r.onMessage('dk', function (p) { M.rx++; onDeckB(p); });
  r.onMessage('djbusy', function () { me.dj = false; djOptT = 0; feed('\ud83c\udfa7 Un DJ est deja aux platines.'); refreshMusicUI(); });
  r.onStateChange(function (st) { lastRx = Date.now(); stateSync(st); });
  r.onLeave(function (code) {
    if (room && room !== r) return; // vieux socket: la reconnexion a deja pris le relais
    dlog('ws-close', 'code ' + code);
    room = null; setNet(false);
    if (!started) return;
    if (code === 4001) { started = false; feed('\u203a Tu t\u2019es connecte depuis un autre onglet ou appareil.'); return; }
    tryReconnect();
  });
}
function tryReconnect() { // meme session, meme place, pas de file: le serveur garde la place 45 s
  if (reconnecting || !started) return;
  reconnecting = true;
  var token = rtoken, t0 = Date.now(), cli = new Colyseus.Client(SERV_URL);
  (function step() {
    if (!started) { reconnecting = false; return; }
    if (!token || Date.now() - t0 > 40000) { reconnecting = false; M.rejoin++; dlog('reconnect-expire'); join(); return; } // dernier recours: nouvelle session
    cli.reconnect(token).then(function (r) { reconnecting = false; M.rejoin++; dlog('reconnecte'); wire(r, false); })
      .catch(function () { setTimeout(step, 1500); });
  })();
}
function join() {
  if (typeof Colyseus === 'undefined') { setNet(false); setTimeout(join, 2000); return; }
  if ((room && online) || reconnecting) return;
  if (room) { try { room.leave(); } catch (e) {} room = null; }
  var cli = new Colyseus.Client(SERV_URL);
  cli.joinOrCreate('club', { n: me.name, c: me.color, u: UID }).then(function (r) { dlog('connecte'); wire(r, true); }).catch(function () {
    dlog('join-echec');
    setNet(false); joinTries++; M.rejoin++;
    if (!rejoinT) rejoinT = setTimeout(function () { rejoinT = 0; if (started) join(); }, Math.min(5000, 2500 * joinTries));
  });
}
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
/* v44: le lecteur peut etre RECREE avec une video embarquee (certaines videos refusent loadVideoById, erreur 150, mais passent a la creation) */
function makePlayer(vid, startS) {
  try { if (yt && yt.destroy) yt.destroy(); } catch (e) {}
  ytReady = false; $('ytwrap').innerHTML = '<div id="ytp"></div>';
  var cfg = { width: 256, height: 200, playerVars: { playsinline: 1, controls: 0, disablekb: 1, rel: 0, origin: location.origin, start: startS || 0 },
    events: { onReady: function () { ytReady = true; try { yt.setPlaybackQuality('small'); } catch (e) {} try { yt.setVolume(+$('vol').value); } catch (e) {} if (muted) { try { yt.mute(); } catch (e) {} } if (pendingState) { onMusic(pendingState); pendingState = null; } if (cur && cur.vid === DEF_VID && playing) { try { yt.playVideo(); } catch (e) {} } defApply(); },
      onStateChange: function (e) { if (e.data === 3 && !me.dj) dlog('yt-buffering'); if (e.data === 0 && autoOn && CLUB.auto.on && !djId && !me.dj) { setTimeout(function () { if (autoOn && CLUB.auto.on && !djId && Date.now() - CLUB.auto.t0 > 5000) { CLUB.auto.t0 = Date.now(); try { yt.seekTo(0, true); yt.playVideo(); } catch (x) {} } }, 3000); } if (e.data === 0 && me.dj) djNext(); if (e.data === 0 && !me.dj && !djId && !CLUB.auto.on && cur && cur.vid === DEF_VID) { try { yt.seekTo(DEF_T0, true); yt.playVideo(); } catch (x) {} } if (e.data === 1 && cur && !cur.title) { try { cur.title = yt.getVideoData().title; refreshMusicUI(); if (me.dj) sendMusic(); } catch (x) {} } },
      onError: function () { ytError(); } } };
  if (vid) cfg.videoId = vid;
  yt = new YT.Player('ytp', cfg);
}
window.onYouTubeIframeAPIReady = function () { makePlayer(null, 0); };
window.__yt = function () { return yt; };
function ytError() { dlog('yt-erreur');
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
  if (me.dj) { djStop(); me.dj = false; djOptT = 0; net('dj', { on: false }); sendPos(true); refreshMusicUI(); feed('Tu as quitte les platines.'); return; }
  if (djId && djId !== mySession && !djStale()) { feed('\ud83c\udfa7 Un DJ est deja aux platines.'); WM.open('musicPanel'); return; }
  djSince = Date.now(); djOptT = now(); me.dj = true; me.sit = -1; me.dance = 0; net('dj', { on: true }); sendPos(true);
  WM.open('musicPanel'); refreshMusicUI(); feed('\ud83c\udfa7 Tu es aux platines. Ajoute un lien YouTube.');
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
var seekDrag = false, seekLast = 0;
function seekApply(force) { if (!me.dj || !cur || !ytReady) return; var t = now(); if (!force && t - seekLast < 700) return; seekLast = t; try { var dur = yt.getDuration(); if (dur > 0) { yt.seekTo(dur * (+$('seek').value) / 1000, true); sendMusic(); } } catch (e) {} }
$('seek').addEventListener('pointerdown', function () { seekDrag = true; });
['pointerup', 'pointercancel'].forEach(function (ev) { addEventListener(ev, function () { if (seekDrag) { seekDrag = false; seekApply(true); } }); }); /* v45: pointercancel = drag traite comme scroll sur mobile -> la barre giclait */
$('seek').oninput = function () { seekApply(false); }; /* v45: seekTo throttle pendant le drag (avant: buffering en boucle = impression de bug) */
$('pp').onclick = function () { if (!me.dj || !cur) return; playing = !playing; try { playing ? yt.playVideo() : yt.pauseVideo(); } catch (e) {} sendMusic(); };
$('nx').onclick = function () { if (me.dj) djNext(); };
$('vol').oninput = function () { lastVol = -1; if (ytReady) try { yt.setVolume(+$('vol').value); } catch (e) {} };
$('mute').onclick = function () { muted = !muted; if (ytReady) try { muted ? yt.mute() : yt.unMute(); } catch (e) {} $('mute').textContent = muted ? 'Son' : 'Muet'; };
function sendMusic() {
  var pos = 0; try { pos = yt && ytReady && cur ? yt.getCurrentTime() : 0; } catch (e) {}
  net('music', { i: myId, v: cur ? cur.vid : null, t: cur ? cur.title : '', pos: pos, pl: playing ? 1 : 0, q: queue.slice(0, 8) });
}
function onMusic(p) {
  if (me.dj || !p || !djId || p.i !== djId) return; // seul le DJ affiche dans la presence peut piloter la musique
  if (!ytReady) { pendingState = p; return; }
  var vid = typeof p.v === 'string' && /^[A-Za-z0-9_-]{11}$/.test(p.v) ? p.v : null;
  queue = Array.isArray(p.q) ? p.q.slice(0, 8).map(function (q) { return { vid: String(q.vid || '').slice(0, 11), title: String(q.title || '').slice(0, 100) }; }) : [];
  if (!vid) { cur = null; playing = false; try { yt.stopVideo(); } catch (e) {} refreshMusicUI(); defApply(); return; }
  var pos = (+p.pos || 0) + 0.15, newVid = !cur || cur.vid !== vid;
  cur = { vid: vid, title: String(p.t || '').slice(0, 120) }; playing = !!p.pl;
  try {
    if (newVid) { yt.loadVideoById({ videoId: vid, startSeconds: pos }); if (!playing) yt.pauseVideo(); if (playing && !me.dj) feed('🎵 ' + (cur.title || 'Nouveau morceau') + ' — si la musique ne démarre pas, touche le bouton 🔊.'); }
    else { var d = Math.abs(yt.getCurrentTime() - pos); if (playing && d > 4) yt.seekTo(pos, true); var st = yt.getPlayerState(); if (playing && st !== 1 && st !== 3) yt.playVideo(); if (!playing && st === 1) yt.pauseVideo(); } // v61: seuil 4 s, on ne coupe plus pour une derive legere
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
    ytB = new YT.Player('ytp2', { width: 256, height: 144, playerVars: { playsinline: 1, controls: 0, disablekb: 1, rel: 0, origin: location.origin }, events: { onReady: function () { ytBReady = true; try { ytB.setPlaybackQuality('small'); } catch (e) {} if (pendingB) { onDeckB(pendingB); pendingB = null; } }, onError: function () { feed('⚠️ Deck B: vidéo indisponible.'); } } });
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
    box.textContent = (ok ? 'OK ' : 'ALERTE ') + 'BETA 22 ' + 21 + '\nfps ' + M.fps + ' (images >50ms: ' + M.slow + ', pire ' + Math.round(M.worst) + 'ms)\nrecu ' + M.rxs + '/s  envoye ' + M.txs + '/s\nrejetes ' + netDrop + '  erreurs ' + netErr + '  reconnexions ' + M.rejoin + '\nserveur ' + SERV_URL.replace(/^wss?:\/\//, '') + '\njoueurs distants ' + Object.keys(remotes).length + '  reseau ' + (online ? 'ok' : 'coupe') + (performance.memory ? '\nmemoire ' + Math.round(performance.memory.usedJSHeapSize / 1048576) + ' Mo' : '');
  }, 1000);
})();
setInterval(function () { if (me.dj && cur && playing) sendMusic(); }, 5000);


/* ---------- moteur audio: ambiance rue/interieur + boucle house synthetique (secours quand aucun DJ ne joue), synchronisee sur l'horloge ---------- */
var AMBIANCE_ON = false; // v45: il ne veut QUE les musiques YouTube — nappe/fond sonore interne desactive (code conserve, inactif)
var stuck = 0, AMB = null, BPM = 124, nextBeat = 0, audioOk = false, lastVol = -1;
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
      /* v44: reverb boite de nuit (reponse impulsionnelle generee) : sec + humide */
      var conv = ac.createConvolver(); conv.buffer = (function () { var len = ac.sampleRate * 1.6, buf = ac.createBuffer(2, len, ac.sampleRate); for (var ch = 0; ch < 2; ch++) { var d2 = buf.getChannelData(ch); for (var i2 = 0; i2 < len; i2++) d2[i2] = (Math.random() * 2 - 1) * Math.pow(1 - i2 / len, 2.6); } return buf; })();
      var wet = ac.createGain(); wet.gain.value = 0.22; var dry = ac.createGain(); dry.gain.value = 1;
      mg.disconnect(); mg.connect(dry); dry.connect(ac.destination); mg.connect(conv); conv.connect(wet); wet.connect(ac.destination);
      AMB = { ac: ac, lp: lp, gn: gn, mlp: mlp, mg: mg, nb: nb, conv: conv, wet: wet, dry: dry, off: 0 }; window.__amb = AMB;
      setInterval(sched, 100);
    }
    if (AMB.ac.state !== 'running') AMB.ac.resume();
  } catch (e) {}
}
function unlockAudio() {
  ambStart();
  if (AMB && AMB.ac.state === 'running' && !audioOk) { audioOk = true; var b = $('sndBtn'); if (b) b.classList.add('hidden'); }
  if (ytReady && playing && cur) { try { if (!muted) yt.unMute(); var us = yt.getPlayerState(); if (us === 5 || us === -1) { yt.playVideo(); } else if (us === 2 || us === 0) { yt.playVideo(); } } catch (e) {} stuck = 0; $('sndBtn').classList.add('hidden'); } // v61: plus de seekTo a chaque toucher (chaque seek = un trou dans le son)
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
  while (nextBeat < nowE + 1.0) { // v61: 1 s d'avance, le nappage ne coupe plus quand le telephone rame (avant 0,35 s)
    var idx = Math.round(nextBeat / (spb / 2)), t = nextBeat + off, step = ((idx % 16) + 16) % 16;
    if (t > ac.currentTime) { if (step % 2 === 0) kick(t); else { hat(t, 0.09, 0.22); bassN(t, BASSN[((idx >> 1) % 8 + 8) % 8]); } if (step % 4 === 0) hat(t, 0.03, 0.08); }
    nextBeat += spb / 2;
  }
}
function ambTick() {
  if (!AMB) { return; } var ac = AMB.ac, t = ac.currentTime, out = me.y > 1800, dd = Math.hypot(me.x - DJPOS.x, me.y - DJPOS.y);
  var near = Math.max(0.35, Math.min(1, 1 - (dd - 300) / 2600));
  AMB.lp.frequency.setTargetAtTime(out ? 1400 : 380, t, 0.4); AMB.gn.gain.setTargetAtTime(!AMBIANCE_ON || muted ? 0 : (out ? 0.05 : 0.025), t, 0.4);
  var v = !AMBIANCE_ON || playing || muted ? 0 : (out ? 0.12 : 0.5), fc = out ? 500 : 600 + 8800 * near * near; /* v44: volume stable, seul le filtre bouge */
  AMB.mg.gain.setTargetAtTime(v, t, 0.3); AMB.mlp.frequency.setTargetAtTime(fc, t, 0.3);
  // detecte un lecteur YouTube bloque par l'autoplay mobile: bouton visible, un toucher = lecture avec son
  var sb = $('sndBtn');
  if (ytReady && playing && cur) { var st = -2; try { st = yt.getPlayerState(); } catch (e) {} if (st === 1 || st === 3) { stuck = 0; if (audioOk) sb.classList.add('hidden'); } else if (++stuck > 4) { sb.textContent = '\uD83D\uDD0A Toucher pour activer la musique'; sb.classList.remove('hidden'); } }
  else { stuck = 0; sb.classList.add('hidden'); }
  /* v43: la musique du DJ reste au MEME volume partout sur la map, stable (plus d'attenuation distance/dehors, plus de re-reglage permanent) */
  /* barre de progression: suit la lecture; le DJ peut la tirer, synchronise pour tous via sendMusic */
  try { var sk = $('seek'); sk.disabled = !me.dj; if (ytReady && cur && !seekDrag) { var du = yt.getDuration(); sk.value = du > 0 ? Math.round(yt.getCurrentTime() / du * 1000) : 0; } } catch (e) {}
  var wantVol = Math.round(+$('vol').value * (DECKS ? Math.cos(XF * Math.PI / 2) : 1));
  if (window.__vcDuck) wantVol = Math.min(wantVol, 18); // quelqu'un parle : la musique s'efface derriere la voix
  if (ytReady && playing && wantVol !== lastVol) { lastVol = wantVol; try { yt.setVolume(wantVol); } catch (e) {} }
}
setInterval(ambTick, 300);
setInterval(function () { if (DECKS && ytB && ytBReady && curB && playingB) { try { var v = Math.round(+$('vol').value * (near2()) * Math.sin(XF * Math.PI / 2)); if (window.__vcDuck) v = Math.min(v, 18); ytB.setVolume(v); } catch (e) {} } }, 300);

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
function lumHex(h) { var n = parseInt((h || '#fff').slice(1), 16); return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11); }
function drawAvatar(g, p, id, t) {
  var sit = !!p.sitting, d = p.dance | 0;
  if (p.dj) d = 4;
  var tm = performance.now() / 1000, S = DST[id] || (DST[id] = { by: 0, sx: 0, aL: 0, aR: 0, lL: 0, lR: 0, sc: 1, tilt: 0, spin: 0, sa: 0, t: tm, off: hashI(id, 10) * 0.12, lx: p.x, ly: p.y, mv: 0 });
  var dt = Math.min(0.05, tm - S.t); S.t = tm;
  var ph = tm * (playing ? 13 : 7) + S.off * 5, T = sit ? dparams(0, 0, tm, 0) : dparams(d, ph, tm, S.off), kk = 1 - Math.exp(-dt * 16);
  ['by', 'sx', 'aL', 'aR', 'lL', 'lR', 'sc', 'tilt', 'spin'].forEach(function (n) { S[n] += (T[n] - S[n]) * kk; });
  S.sa += S.spin * dt; if (T.spin === 0) { var nr = Math.round(S.sa / (2 * Math.PI)) * 2 * Math.PI; S.sa += (nr - S.sa) * kk; }
  var dm = Math.hypot(p.x - S.lx, p.y - S.ly); S.lx = p.x; S.ly = p.y; S.mv = S.mv * 0.85 + (dm > 0.25 ? 0.15 : 0);
  var moving = S.mv > 0.3 && !sit;
  function sn(v) { return Math.round(v / 4) * 4; }
  var X = sn(p.x + S.sx), Y = sn(p.y + (sit ? 0 : S.by * 0.5)), GY = sn(p.y);
  var fa = (p.face || 0) + S.sa, dir = Math.abs(Math.cos(fa)) > Math.abs(Math.sin(fa)) ? (Math.cos(fa) > 0 ? 'R' : 'L') : (Math.sin(fa) > 0 ? 'D' : 'U');
  function F(u, v, w, h, col, yy) { var x, y, ww = w, hh = h; if (dir === 'D') { x = u; y = v; } else if (dir === 'U') { x = u; y = -v - h; } else if (dir === 'R') { x = v; y = u; ww = h; hh = w; } else { x = -v - h; y = u; ww = h; hh = w; } g.fillStyle = col; g.fillRect(X + x * 4, (yy === undefined ? Y : yy) + y * 4, ww * 4, hh * 4); }
  if (!sit && T.rip && fx) { var rr = (ph / (2 * Math.PI)) % 1, rs = Math.round((2 + rr * 5)); g.fillStyle = 'rgba(255,212,0,' + (0.45 * (1 - rr)).toFixed(2) + ')'; g.fillRect(X - rs * 4, GY + 4, rs * 8, 4); }
  g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(X - 16, GY - 4, 32, 16);
  var col = p.c || '#fff', skin = SKIN[hashI(id, 4)], hair = HAIR[hashI(id + 'h', 6)], ol = lumHex(col) < 40 ? '#6a6a78' : "#0a0a12";
  var st = Math.floor(tm * 8) & 1;
  if (!sit) { var f1 = moving ? -4 - st * 2 : -4, f2 = moving ? -4 - (1 - st) * 2 : -4; F(-3, f1, 2, 2, '#14141c'); F(1, f2, 2, 2, '#14141c'); }
  F(-5, -4, 10, sit ? 5 : 6, ol); F(-3, -2, 6, 6, ol);
  var ex = Math.max(0, Math.round(S.lL * 1.2)), ex2 = Math.max(0, Math.round(S.lR * 1.2)), dv = Math.round(S.aL * 1.5), dv2 = Math.round(S.aR * 1.5);
  if (!sit) {
    F(-5 - ex, -1 + dv, 1 + ex, 2, col); F(-6 - ex, -1 + dv, 1, 2, skin);
    F(4, -1 + dv2, 1 + ex2, 2, col); F(5 + ex2, -1 + dv2, 1, 2, skin);
  }
  F(-4, sit ? -3 : -3, 8, sit ? 3 : 4, col);
  F(-4, sit ? -3 : -3, 8, 1, 'rgba(0,0,0,0.28)'); F(-4, sit ? -1 : 0, 8, 1, 'rgba(255,255,255,0.22)');
  F(-2, -1, 4, 4, skin); F(-2, -1, 4, 3, hair);
  if (dir === 'U') { F(-2, 2, 4, 2, hair); }
  else { F(-2, 2, 1, 1, hair); F(1, 2, 1, 1, hair); F(-1, 2, 1, 1, '#14141c'); F(0, 2, 1, 1, '#14141c'); }
  if (p.dj) { F(-3, 0, 1, 2, '#c9ced1'); F(2, 0, 1, 2, '#c9ced1'); F(-2, -1, 4, 1, '#c9ced1'); }
  if (id === 'bouncer' || id === 'dealer') { F(-2, 2, 4, 1, '#000'); }
  if (p.drink) { F(6 + ex2, 0 + dv2, 2, 2, '#ff3ea5'); F(6 + ex2, 0 + dv2, 1, 1, '#fff'); }
}

function drawLabel(g, p, t) {
  g.font = 'bold 12px Arial,sans-serif'; g.textAlign = 'center'; var nm = p.n || '?';
  g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,0.85)'; g.strokeText(nm, p.x, p.y - 26); g.fillStyle = p.self ? '#7dffb0' : '#fff'; g.fillText(nm, p.x, p.y - 26);
  if (p.talk) {
    /* haut-parleur au-dessus du personnage (dessine par le code) + ondes animees */
    var sx = p.x, sy = p.y - 40, ph = (t % 900) / 900;
    g.beginPath(); g.moveTo(sx - 8, sy - 3); g.lineTo(sx - 4, sy - 3); g.lineTo(sx + 1, sy - 7); g.lineTo(sx + 1, sy + 7); g.lineTo(sx - 4, sy + 3); g.lineTo(sx - 8, sy + 3); g.closePath();
    g.fillStyle = '#fff'; g.lineWidth = 2; g.strokeStyle = 'rgba(0,0,0,0.85)'; g.stroke(); g.fill();
    for (var wv = 0; wv < 2; wv++) { var rr = 5 + ((ph + wv * 0.5) % 1) * 8, al = 1 - ((ph + wv * 0.5) % 1);
      g.beginPath(); g.arc(sx + 2, sy, rr, -0.95, 0.95); g.strokeStyle = 'rgba(255,255,255,' + (al * 0.9).toFixed(2) + ')'; g.lineWidth = 2; g.stroke(); }
  }
  var yy = p.y - 40;
  if (p.bubble && p.bubble.until > t) {
    var txt = p.bubble.t.length > 44 ? p.bubble.t.slice(0, 44) + '…' : p.bubble.t; g.font = 'bold 16px Arial,sans-serif'; var w = Math.min(260, g.measureText(txt).width + 22);
    g.fillStyle = 'rgba(255,255,255,0.97)'; g.beginPath(); if (g.roundRect) g.roundRect(p.x - w / 2, yy - 30, w, 30, 9); else g.rect(p.x - w / 2, yy - 30, w, 30); g.fill();
    g.lineWidth = 2; g.strokeStyle = 'rgba(0,0,0,0.55)'; g.beginPath(); if (g.roundRect) g.roundRect(p.x - w / 2, yy - 30, w, 30, 9); else g.rect(p.x - w / 2, yy - 30, w, 30); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.97)'; g.beginPath(); g.moveTo(p.x - 6, yy - 1); g.lineTo(p.x + 6, yy - 1); g.lineTo(p.x, yy + 8); g.fill();
    g.fillStyle = '#000'; g.textBaseline = 'middle'; g.fillText(txt, p.x, yy - 14, w - 14); g.textBaseline = 'alphabetic'; yy -= 36;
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
  if (!has) { SV.box.style.display = 'none'; SV.vin.style.display = 'none'; SV.vs.style.display = 'none'; SV.tp.style.display = 'none'; svLayout(); SV.dims = { w: w, h: 0, ratio: 0, dpr: window.devicePixelRatio || 1, src: 'aucun' }; return; }
  SV.box.style.display = 'block';
  {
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
/* v44: musique par defaut a l'entree (demande Raphael) : ce lien, depart a 3 s, en boucle, tant qu'aucun DJ ne joue */
var DEF_VID = '', DEF_T0 = 3; /* v44: la video demandee (ECgC2QOxOFU) refuse la lecture embed (erreur 150) - en attente d'un autre lien */
function defApply() {
  if (!DEF_VID || djId || me.dj || CLUB.auto.on || !(window.YT && window.YT.Player)) return;
  if (cur && cur.vid === DEF_VID && playing) return;
  cur = { vid: DEF_VID, title: 'Musique du club' }; playing = true; queue = [];
  makePlayer(DEF_VID, DEF_T0);
  defKick(4);
  refreshMusicUI();
}
function defKick(n) { /* relance la lecture auto tant qu'elle n'a pas demarre (autoplay parfois avale au chargement) */
  if (n <= 0) return;
  setTimeout(function () {
    if (cur && cur.vid === DEF_VID && playing) { try { var st = ytReady ? yt.getPlayerState() : -1; if (st !== 1 && st !== 3) yt.playVideo(); } catch (e) {} defKick(n - 1); }
  }, 1500);
}
function autoApply() {
  var A = CLUB.auto, want = A.on && A.v && !djId && !me.dj;
  if (!want) { if (autoOn) { autoOn = false; if (!djId) { cur = null; playing = false; if (ytReady) { try { yt.stopVideo(); } catch (e) {} } refreshMusicUI(); } } defApply(); return; }
  if (!ytReady) { setTimeout(autoApply, 1000); return; }
  var off = Math.max(0, (Date.now() - A.t0) / 1000), same = autoOn && cur && cur.vid === A.v;
  try { var du0 = ytReady ? yt.getDuration() : 0; if (du0 > 0) off = off % du0; } catch (e) {} // v61: la video tourne en boucle (avant: seek au-dela de la fin = coupures en boucle)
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
  if (drunk > 8) { cam.x += Math.sin(ts * 1.3) * drunk * 0.2; cam.y += Math.cos(ts * 1.1) * drunk * 0.2; }
  camR.x = Math.round(cam.x / 4) * 4; camR.y = Math.round(cam.y / 4) * 4;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = false; ctx.fillStyle = '#030303'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.setTransform(K, 0, 0, K, cvOx - camR.x * K, cvOy - camR.y * K);
  var hw = cvOx / K + 8, hh = cvOy / K + 8, vx0 = camR.x - hw, vy0 = camR.y - hh, vx1 = camR.x + hw, vy1 = camR.y + hh;
  ctx.drawImage(staticCv, 0, 0, W, H);
  drawNPCs(ts, dt);
  try { drawGlasses(); } catch (e) {}
  var list = [];
  Object.keys(remotes).forEach(function (id) { var r = remotes[id]; r.sitting = r.sit === 1; r.self = false; list.push([id, r]); });
  me.sitting = me.sit >= 0; me.self = true; me.bubble = bubble; me.emote = emoteMe; me.n = me.name; me.c = me.color; list.push([myId, me]);
  drawBall(ctx);
  list.sort(function (a, b) { return a[1].y - b[1].y; });
  list.forEach(function (it) { var p = it[1]; if (p.x < vx0 - 60 || p.x > vx1 + 60 || p.y < vy0 - 80 || p.y > vy1 + 60) return; drawAvatar(ctx, p, it[0], ts); });
  ctx.fillStyle = 'rgba(8,6,28,0.15)'; ctx.fillRect(vx0, vy0, vx1 - vx0, vy1 - vy0);
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  if (!CLUB.video) { ctx.globalAlpha = 1; ctx.fillStyle = '#060404'; ctx.fillRect(1092, 64, 416, 92);
    var lx = 1168, ly = 132;
    ctx.strokeStyle = '#4aa8ff'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(lx, ly, 30, Math.PI, 2 * Math.PI); ctx.stroke();
    for (var tk = 0; tk <= 4; tk++) { var ta = Math.PI + tk * Math.PI / 4; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(lx + Math.cos(ta) * 24, ly + Math.sin(ta) * 24); ctx.lineTo(lx + Math.cos(ta) * 30, ly + Math.sin(ta) * 30); ctx.stroke(); }
    ctx.strokeStyle = '#ff3b3b'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(lx, ly, 30, -Math.PI / 4, 0); ctx.stroke();
    ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx + 16, ly - 22); ctx.stroke();
    ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(lx, ly, 4, 0, 6.29); ctx.fill();
    VCPIX.text(ctx, 'VUCLUB', 1348, 116, 1, '#ffffff', 4, { out: '#060404' }); }
  else if (CLUB.screen) { ctx.globalAlpha = 1; ctx.fillStyle = '#050505'; ctx.fillRect(1100, 72, 400, 76); VCPIX.text(ctx, String(CLUB.screen).toUpperCase().slice(0, 15), 1300, 112, 1, '#e8c27a', 4, {}); }
  try { drawWaves(ts); } catch (e) {}
  var nf = fx ? 12 : 6; for (var f = 0; f < nf; f++) { var fxp = ((ts * (8 + f * 3) + f * 420) % (W + 600)) - 300, fyp = 200 + ((f * 337) % (H - 400)) + Math.sin(ts * 0.2 + f) * 60; ctx.globalAlpha = 0.09 + (fogBurst > 0 && f % 2 ? fogBurst * 0.15 : 0); ctx.drawImage(sprites.fog, fxp - 260, fyp - 200, 520, 400); }
  if (fogBurst > 0) { ctx.globalAlpha = Math.min(0.5, fogBurst * 0.5); ctx.drawImage(sprites.fog, 1100, 150, 700, 600); fogBurst -= dt * 0.15; }
  ctx.globalAlpha = 1;
  if (me.y > 1800) { ctx.fillStyle = '#050508'; ctx.fillRect(0, 0, W, 1788); }
  // overlay: labels, flash, vignette at full resolution
  var d = cv2._d; c2.setTransform(d, 0, 0, d, 0, 0); c2.clearRect(0, 0, vw, vh);
  { var z2 = zeff(); c2.setTransform(d * z2, 0, 0, d * z2, d * (vw / 2 - camR.x * z2), d * (vh / 2 - camR.y * z2)); }
  list.forEach(function (it) { var p = it[1]; if (p.x < vx0 - 60 || p.x > vx1 + 60 || p.y < vy0 - 80 || p.y > vy1 + 60) return; if (me.y > 1800 && p.y < 1788) return; drawLabel(c2, p, t); });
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
  g.fillStyle = col; var hgt = lw > 4 ? 8 : 4; for (var x = 0; x <= w; x += 4) { var u = x / w, e = Math.sin(u * Math.PI), y = y0 + e * amp * (Math.sin(u * 14 + ts * 6 + ph) * 0.6 + Math.sin(u * 31 - ts * 9 + ph * 2) * 0.4); g.fillRect(Math.round((x0 + x) / 4) * 4, Math.round(y / 4) * 4, 4, hgt); }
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
  if (bartender.shake > 0) { ctx.fillStyle = '#12c8b8'; ctx.fillRect(Math.round((bx + 24 + sh) / 4) * 4, by - 8, 8, 8); ctx.fillStyle = '#ff3ea5'; ctx.fillRect(Math.round((bx + 24 + sh) / 4) * 4, by - 12, 4, 4); }
  drawAvatar(ctx, { x: 1610, y: 1716, face: Math.PI / 2, c: '#2b2b2b', dance: 0 }, 'dealer', ts);
  if (!djId) drawAvatar(ctx, { x: DJPOS.x, y: DJPOS.y, face: Math.PI / 2, c: '#c9ced1', dance: 4, dj: true }, 'robotdj', ts);
  drawAvatar(ctx, { x: BOUNCER.x, y: BOUNCER.y, face: Math.PI / 2, c: '#0a0a0a', dance: 0 }, 'bouncer', ts);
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
  if (drunk > 10 && (ax || ay)) { var wb = Math.min(1, drunk / 60), wt = performance.now() / 1000; ax += Math.sin(wt * 2.3) * wb * 0.5; ay += Math.cos(wt * 1.7) * wb * 0.5; } /* v44: titube quand saoul */
  var m = Math.hypot(ax, ay);
  if (m > 0.12) {
    if (me.sit >= 0) me.sit = -1;
    if (m > 1) { ax /= m; ay /= m; } var sp = 215 * dt, nx = me.x + ax * sp, ny = me.y + ay * sp;
    if (!blockedAt(nx, me.y)) me.x = nx; if (!blockedAt(me.x, ny)) me.y = ny;
    me.face = Math.atan2(ay, ax); if (me.dance && me.dx0 !== undefined && Math.hypot(me.x - me.dx0, me.y - me.dy0) > 48) { me.dance = 0; $('danceBtn').textContent = '💃 Danser'; feed('🛑 Danse arrêtée (tu t\'es déplacé).'); }
  }
  bouncerTick(); ballTick(dt);
  // earn coins: dancing on the dance floor
  if (me.dance && !me.q && me.x > DANCE.x && me.x < DANCE.x + DANCE.w && me.y > DANCE.y && me.y < DANCE.y + DANCE.h) { danceAcc += dt; if (danceAcc >= 5) { danceAcc = 0; setCoins(me.coins + 3); addPop(2); feed('+3 ⚡ (tu danses sur la piste)'); } }
  drunkAcc += dt; if (drunkAcc >= 2) { drunkAcc = 0; if (drunk > 0) drunk--; }
  var bl = drunk > 10 ? Math.min(2.5, drunk / 40) : 0; cv.style.filter = bl ? 'blur(' + bl.toFixed(1) + 'px)' : '';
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
  var hw = vw / 2 / zeff(), hh = vh / 2 / zeff(); cam.x = Math.max(Math.min(hw, W / 2), Math.min(W - hw, cam.x)); cam.y = Math.max(Math.min(hh - 110, H / 2), Math.min(H - hh, cam.y));
  var it = findInter(), pr = $('prompt'), ab = $('actBtn');
  if (it) { ab.classList.remove('hidden'); } else { ab.classList.add('hidden'); } pr.classList.add('hidden');
  draw(t, dt);
}

function startGame() {
  buildStatic(); resize(); started = true; $('hud').classList.remove('hidden'); $('fxBtn').style.opacity = fx ? 1 : 0.5; setCoins(me.coins);
  me.x = BOUNCER.x; me.y = BOUNCER.y + 60; cam.x = me.x; cam.y = me.y - 120;
  try { if (!localStorage.getItem('vc_boot62')) { localStorage.setItem('vc_boot62', '1'); dlog('boot', navigator.userAgent.slice(0, 70)); } } catch (e) {}
  join(); logChat('', 'Bienvenue dans VUclub, ' + me.name + '. Clique un joueur pour le bloquer ou le signaler.', true);
  document.addEventListener('visibilitychange', function () {
    dlog('vis', document.hidden ? 'cache' : 'visible');
    if (document.hidden) return;
    lastRx = Date.now(); // delai de grace apres un retour d'arriere-plan
    if (!online) { if (rtoken && !room) tryReconnect(); else join(); } else net('hb', {});
  });
  addEventListener('pagehide', function (e) { try { if (room) room.leave(!e.persisted); } catch (x) {} }); // bfcache: depart NON consenti, on pourra revenir
  addEventListener('pageshow', function (e) { dlog('pageshow', e.persisted ? 'bfcache' : ''); if (started && !online && !reconnecting) { if (rtoken && !room) tryReconnect(); else if (!room) join(); } }); // retour bfcache: relancer si le socket est mort
  addEventListener('offline', function () { dlog('net-offline'); });
  addEventListener('online', function () { dlog('net-online'); if (!rejoinT && !reconnecting) { if (rtoken && !room) tryReconnect(); else join(); } });
  setInterval(function () { // socket mort sans onLeave (Android: veille, changement de reseau)
    if (!started || !room || !online || document.hidden) return;
    net('hb', {});
    if (Date.now() - lastRx > 6500) { dlog('watchdog', Math.round((Date.now() - lastRx) / 1000) + 's sans reponse'); var r = room; room = null; setNet(false); try { r.leave(false); } catch (x) {} tryReconnect(); } // 2 battements manques = mort
  }, 3000);
  // dezoom : bouton carte (vue d'ensemble) + molette
  var mapBtn = document.createElement('button'); mapBtn.id = 'mapBtn'; mapBtn.type = 'button';
  mapBtn.textContent = '\uD83D\uDDFA'; mapBtn.title = 'Voir toute la carte';
  mapBtn.style.cssText = 'position:fixed;right:10px;bottom:206px;z-index:40;padding:10px 12px;border-radius:12px;border:2px solid #0ff3;background:#111b;color:#fff;font:bold 16px monospace;touch-action:manipulation;';
  mapBtn.addEventListener('click', function () {
    if (uzoom !== 1) { uzoom = 1; mapBtn.style.background = '#111b'; }
    else { uzoom = Math.max(0.12, Math.min(vw / (W + 60), vh / (H + 60)) / zoom); mapBtn.style.background = '#135a'; }
  });
  document.body.appendChild(mapBtn);
  addEventListener('wheel', function (e) {
    uzoom = Math.max(0.12, Math.min(2.2, uzoom * (e.deltaY > 0 ? 0.85 : 1.18)));
    mapBtn.style.background = uzoom === 1 ? '#111b' : '#135a';
  }, { passive: true });
  if (qs.get('skip') === '1') { passDoor(); } else enterQueue();
}
resize(); requestAnimationFrame(loop);
window.__ball = ball;
window.__vc = { addPop: addPop, addDrunk: addDrunk, drunk: function () { return drunk; }, glasses: glasses, pop: function () { return POP.v; }, sv: function () { svApply(); }, svsize: function () { return SV.dims; }, club: CLUB, me: me, remotes: remotes, net: net, feed: feed, myId: myId, blocked: blocked, metrics: function () { return JSON.parse(JSON.stringify(M)); }, stat: function () { return { netErr: netErr, netDrop: netDrop, djId: djId, stale: djStale(), decks: DECKS, xf: XF, curB: curB ? curB.vid : null, ytBReady: ytBReady }; } };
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
  var BUILD = 62, busy = false;
  function toast() {
    var d = document.createElement('div'); d.style.cssText = 'position:fixed;left:50%;top:60px;transform:translateX(-50%);z-index:50;background:#2a0f0a;border:1px solid #d9822b;color:#fff;padding:10px 16px;border-radius:12px;font:14px system-ui';
    d.textContent = 'Nouvelle version, mise \u00e0 jour\u2026'; document.body.appendChild(d);
  }
  function check() {
    if (busy) return;
    try {
      fetch('index.html?_=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.text(); }).then(function (t) {
        var m = /game\.js\?v=(\d+)/.exec(t); if (m && +m[1] > BUILD) { busy = true; toast(); setTimeout(function () { var sp = new URLSearchParams(location.search); sp.set('r', m[1]); location.replace(location.pathname + '?' + sp.toString() + location.hash); }, 1500); } // conserve les parametres (?voice=1...) pendant la mise a jour
      }).catch(function () {});
    } catch (e) {}
  }
  setTimeout(check, 3000); setInterval(check, 60000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
})();
})();

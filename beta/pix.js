/* VUclub pixel art (beta v31). Tout est dessine par le code: aucun asset copie. 1 pixel d'art = 4 unites du monde. Palette limitee. */
var VCPIX = (function () {
  var P = {
    ink: '#0a0a12', c0: '#24221f', c1: '#33312f', c2: '#3f3c38', c3: '#524e48', c4: '#5e5a53', c5: '#7a746a',
    rust0: '#5a2f1c', rust1: '#8f4a24', rust2: '#c0642c', olive0: '#2d3a2a', olive1: '#3f5136', olive2: '#566b45',
    n0: '#0b0b14', n1: '#10121f', n2: '#1a1e33', n3: '#262c4a', y: '#ffd400', g: '#7bd62a', t: '#12c8b8', p: '#ff3ea5', v: '#a24bff',
    w: '#e8e4d8', wood0: '#3d2517', wood1: '#4a2e1c', wood2: '#6a4128', wood3: '#8a5a30', wood4: '#c08850',
    red0: '#4d101b', red1: '#5a1420', red2: '#7a1c2c', gold: '#d9a441', teal0: '#0e2c32', teal1: '#10343a'
  };
  var FONT = {
    A: '01110 10001 10001 11111 10001 10001 10001', B: '11110 10001 10001 11110 10001 10001 11110', C: '01110 10001 10000 10000 10000 10001 01110',
    D: '11110 10001 10001 10001 10001 10001 11110', E: '11111 10000 10000 11110 10000 10000 11111', F: '11111 10000 10000 11110 10000 10000 10000',
    G: '01110 10001 10000 10111 10001 10001 01111', H: '10001 10001 10001 11111 10001 10001 10001', I: '01110 00100 00100 00100 00100 00100 01110',
    J: '00111 00010 00010 00010 00010 10010 01100', K: '10001 10010 10100 11000 10100 10010 10001', L: '10000 10000 10000 10000 10000 10000 11111',
    M: '10001 11011 10101 10101 10001 10001 10001', N: '10001 11001 10101 10011 10001 10001 10001', O: '01110 10001 10001 10001 10001 10001 01110',
    P: '11110 10001 10001 11110 10000 10000 10000', Q: '01110 10001 10001 10001 10101 10010 01101', R: '11110 10001 10001 11110 10100 10010 10001',
    S: '01111 10000 10000 01110 00001 00001 11110', T: '11111 00100 00100 00100 00100 00100 00100', U: '10001 10001 10001 10001 10001 10001 01110',
    V: '10001 10001 10001 10001 10001 01010 00100', W: '10001 10001 10001 10101 10101 11011 10001', X: '10001 10001 01010 00100 01010 10001 10001',
    Y: '10001 10001 01010 00100 00100 00100 00100', Z: '11111 00001 00010 00100 01000 10000 11111',
    '0': '01110 10001 10011 10101 11001 10001 01110', '1': '00100 01100 00100 00100 00100 00100 01110', '2': '01110 10001 00001 00010 00100 01000 11111',
    '3': '11110 00001 00001 01110 00001 00001 11110', '4': '00010 00110 01010 10010 11111 00010 00010', '5': '11111 10000 11110 00001 00001 10001 01110',
    '6': '00110 01000 10000 11110 10001 10001 01110', '7': '11111 00001 00010 00100 01000 01000 01000', '8': '01110 10001 10001 01110 10001 10001 01110',
    '9': '01110 10001 10001 01111 00001 00010 01100', '-': '00000 00000 00000 11111 00000 00000 00000', '.': '00000 00000 00000 00000 00000 00000 00100',
    '!': '00100 00100 00100 00100 00100 00000 00100', '?': '01110 10001 00010 00100 00100 00000 00100', ':': '00000 00100 00000 00000 00000 00100 00000',
    '>': '00000 01000 00100 00010 00100 01000 00000', '+': '00000 00100 00100 11111 00100 00100 00000', "'": '00100 00100 00000 00000 00000 00000 00000',
    '/': '00001 00010 00010 00100 01000 01000 10000', '#': '01010 11111 01010 01010 11111 01010 00000', '$': '00100 01111 10100 01110 00101 11110 00100',
    '>>': '00100 00010 11111 00010 00100 00000 00000'
  };
  var GL = {};
  Object.keys(FONT).forEach(function (k) { GL[k] = FONT[k].split(' '); });
  var ACC = { 'É': 'E', 'È': 'E', 'Ê': 'E', 'À': 'A', 'Ç': 'C', 'Ô': 'O', 'Û': 'U', 'Î': 'I' };
  function glyph(ch) { ch = ch.toUpperCase(); ch = ACC[ch] || ch; if (ch === '→') return GL['>>']; return GL[ch] || null; }
  function textW(txt, s) { return txt.length * 6 * s - s; }
  /* g: contexte, x,y: centre (unites de g), s: echelle en pixels d'art, u: unites de g par pixel d'art (1 en statique, 4 dans le monde).
     o: {out: couleur contour, slant: inclinaison, glow: couleur de halo, drip: couleurs de coulures, rnd: generateur} */
  function text(g, txt, x, y, s, col, u, o) {
    o = o || {}; var w = textW(txt, s), x0 = Math.round(x / u - w / 2), y0 = Math.round(y / u - 3.5 * s), px = [];
    for (var i = 0; i < txt.length; i++) {
      var gl = glyph(txt[i]); if (!gl) continue;
      for (var r = 0; r < 7; r++) for (var c = 0; c < 5; c++) if (gl[r][c] === '1') {
        var sh = o.slant ? Math.round((6 - r) * o.slant * s) : 0;
        px.push([x0 + i * 6 * s + c * s + sh, y0 + r * s]);
      }
    }
    function plot(dx, dy, color, sz) { g.fillStyle = color; for (var k = 0; k < px.length; k++) g.fillRect((px[k][0] + dx) * u, (px[k][1] + dy) * u, s * u * (sz || 1), s * u * (sz || 1)); }
    if (o.glow) { g.save(); g.globalAlpha = 0.22; for (var a = -2; a <= 2; a++) for (var b = -2; b <= 2; b++) if (Math.abs(a) + Math.abs(b) >= 2 && Math.abs(a) + Math.abs(b) <= 3) plot(a, b, o.glow); g.restore(); }
    if (o.out) { var t = Math.max(1, Math.round(s / 2)); for (var a2 = -t; a2 <= t; a2++) for (var b2 = -t; b2 <= t; b2++) if (a2 || b2) plot(a2, b2, o.out); }
    if (o.shadow) plot(1, 1, o.shadow);
    plot(0, 0, col);
    if (o.hi) { g.save(); g.globalAlpha = 0.45; plot(0, -1, o.hi); g.restore(); plot(0, 0, col); }
    if (o.drip && o.rnd) { for (var d = 0; d < 5; d++) { var k2 = px[Math.floor(o.rnd() * px.length)]; if (!k2) continue; var len = 2 + Math.floor(o.rnd() * 5); g.fillStyle = col; g.fillRect(k2[0] * u, (k2[1] + s) * u, u, len * u); } }
    return w;
  }
  function circle(g, cx, cy, r, col, u) { g.fillStyle = col; for (var yy = -r; yy <= r; yy++) { var hw = Math.floor(Math.sqrt(r * r + r - yy * yy + 0.25)); if (hw < 0) continue; g.fillRect((cx - hw) * u, (cy + yy) * u, (hw * 2 + 1) * u, u); } }

  function build() {
    var AW = Math.round(W / 4), AH = Math.round(H / 4), c = document.createElement('canvas'); c.width = AW; c.height = AH;
    var g = c.getContext('2d'); g.imageSmoothingEnabled = false;
    var s = 987654321; function R() { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }
    function r(ax, ay, aw, ah, col) { g.fillStyle = col; g.fillRect(ax, ay, aw, ah); }
    function Rw(x, y, w, h, col) { var x0 = Math.round(x / 4), y0 = Math.round(y / 4), x1 = Math.round((x + w) / 4), y1 = Math.round((y + h) / 4); r(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0), col); }
    function A(v) { return Math.round(v / 4); }
    function a(al, col, fn) { g.save(); g.globalAlpha = al; fn(); g.restore(); }
    /* sol carrele: damier 10 px, joints, grain */
    function tiles(x, y, w, h, c1, c2, grout, T, speck) {
      var ax = A(x), ay = A(y), aw = A(w), ah = A(h);
      for (var j = 0; j < ah; j += T) for (var i = 0; i < aw; i += T) {
        r(ax + i, ay + j, Math.min(T, aw - i), Math.min(T, ah - j), ((i / T + j / T) & 1) ? c1 : c2);
        r(ax + i, ay + j, Math.min(T, aw - i), 1, grout); r(ax + i, ay + j, 1, Math.min(T, ah - j), grout);
      }
      if (speck) for (var n = 0; n < aw * ah * 0.05; n++) { r(ax + Math.floor(R() * aw), ay + Math.floor(R() * ah), 1, 1, R() < 0.55 ? speck[0] : speck[1]); }
    }
    function bevelBox(ax, ay, aw, ah, fill, hi, lo) { r(ax, ay, aw, ah, fill); r(ax, ay, aw, 1, hi); r(ax, ay, 1, ah, hi); r(ax, ay + ah - 1, aw, 1, lo); r(ax + aw - 1, ay, 1, ah, lo); }
    function outline(ax, ay, aw, ah, col) { r(ax, ay, aw, 1, col); r(ax, ay + ah - 1, aw, 1, col); r(ax, ay, 1, ah, col); r(ax + aw - 1, ay, 1, ah, col); }
    function neonLine(x, y, w, h, col, thick) { var ax = A(x), ay = A(y), aw = A(w), ah = A(h), t = thick || 1;
      a(0.25, col, function () { r(ax - 1, ay - 1, aw + 2, ah + 2, col); r(ax - 2, ay - 2, aw + 4, ah + 4, col); }); a(1, col, function () { }); r(ax, ay, aw, ah, P.ink);
      r(ax, ay, aw, t, col); r(ax, ay + ah - t, aw, t, col); r(ax, ay, t, ah, col); r(ax + aw - t, ay, t, ah, col); }
    function neonText(txt, x, y, sc, col, ot) { text(g, txt, x / 4, y / 4, sc, col, 1, { glow: col, out: ot || P.ink }); }
    function brickWall(x, y, w, h) {
      var ax = A(x), ay = A(y), aw = Math.max(1, A(w)), ah = Math.max(1, A(h));
      r(ax, ay + ah, aw, 1, 'rgba(0,0,0,0.5)'); r(ax, ay + ah + 1, aw, 1, 'rgba(0,0,0,0.25)'); r(ax + aw, ay, 1, ah + 1, 'rgba(0,0,0,0.35)');
      r(ax, ay, aw, ah, P.c3);
      for (var j = 0; j < ah; j += 3) { var off = ((j / 3) & 1) ? 3 : 0; r(ax, ay + j + 2, aw, 1, P.c1); for (var i = off; i < aw; i += 6) r(ax + i, ay + j, 1, 2, P.c1); if (R() < 0.3) r(ax + Math.floor(R() * aw), ay + j, 2, 2, P.c4); }
      r(ax, ay, aw, 1, P.c5); r(ax, ay + ah - 1, aw, 1, P.c1); r(ax + aw - 1, ay, 1, ah, P.c1);
      if (aw >= ah && ah >= 6) { var m = ay + Math.floor(ah / 2) - 1; r(ax, m, aw, 1, P.rust1); r(ax, m + 1, aw, 1, P.rust0); }
      else if (ah > aw && aw >= 6) { var m2 = ax + Math.floor(aw / 2) - 1; r(m2, ay, 1, ah, P.rust1); r(m2 + 1, ay, 1, ah, P.rust0); }
    }
    /* ---------- sols ---------- */
    r(0, 0, AW, AH, P.n0);
    tiles(0, 0, W, 1760, P.c2, P.c1, P.c0, 10, [P.c0, P.c3]);
    /* bar: parquet */
    (function () { var ax = A(40), ay = A(40), aw = A(680), ah = A(300); for (var j = 0; j < ah; j += 3) { r(ax, ay + j, aw, 3, (j / 3) & 1 ? P.wood1 : P.wood0); r(ax, ay + j + 2, aw, 1, P.wood0); for (var i = Math.floor(R() * 14); i < aw; i += 14 + Math.floor(R() * 10)) r(ax + i, ay + j, 1, 2, P.wood0); } for (var n = 0; n < 500; n++) r(ax + Math.floor(R() * aw), ay + Math.floor(R() * ah), 1, 1, R() < 0.5 ? P.wood2 : P.wood0); })();
    /* scene: plaque metal + bande de securite */
    tiles(STAGE.x, STAGE.y, STAGE.w, STAGE.h, '#23262c', '#1c1f24', '#101216', 10, ['#2d3139', '#0c0d10']);
    (function () { var ax = A(STAGE.x), ay = A(STAGE.y), aw = A(STAGE.w), ah = A(STAGE.h); for (var i = 0; i < aw; i++) for (var k = 0; k < 3; k++) { var col = ((i + k) >> 1) & 1 ? P.y : P.ink; r(ax + i, ay + ah - 3 + k, 1, 1, col); } for (var j = 0; j < ah; j++) for (var k2 = 0; k2 < 2; k2++) { var c3 = ((j + k2) >> 1) & 1 ? P.y : P.ink; r(ax + k2, ay + j, 1, 1, c3); r(ax + aw - 1 - k2, ay + j, 1, 1, c3); } })();
    /* piste */
    (function () { var ax = A(DANCE.x), ay = A(DANCE.y), aw = A(DANCE.w), ah = A(DANCE.h); r(ax, ay, aw, ah, P.n0); for (var i = 0; i < aw; i += 5) r(ax + i, ay, 1, ah, P.n1); for (var j = 0; j < ah; j += 5) r(ax, ay + j, aw, 1, P.n1); neonLine(DANCE.x, DANCE.y, DANCE.w, DANCE.h, P.p, 1); })();
    /* VIP: moquette rouge + liseres or */
    (function () { var ax = A(VIP.x), ay = A(VIP.y), aw = A(VIP.w), ah = A(VIP.h); for (var j = 0; j < ah; j += 5) for (var i = 0; i < aw; i += 5) { r(ax + i, ay + j, 5, 5, ((i / 5 + j / 5) & 1) ? P.red1 : P.red0); r(ax + i + 2, ay + j + 2, 1, 1, P.red2); } for (var n = 0; n < aw; n += 3) { r(ax + n, ay + 4, 1, 1, P.gold); r(ax + n, ay + ah - 5, 1, 1, P.gold); } neonLine(VIP.x, VIP.y, VIP.w, VIP.h, P.g, 1); })();
    /* toilettes: carrelage clair */
    tiles(1920, 1200, 640, 560, '#8d9bab', '#78879a', '#4b5666', 5, ['#a8b6c6', '#5c697a']);
    r(A(1920), A(1200), A(640), A(560), 'rgba(10,5,25,0.35)');
    /* salon: moquette turquoise */
    (function () { var ax = A(60), ay = A(1150), aw = A(640), ah = A(560); for (var j = 0; j < ah; j += 2) for (var i = 0; i < aw; i += 2) r(ax + i, ay + j, 2, 2, ((i + j) & 3) ? P.teal0 : P.teal1); neonLine(60, 1150, 640, 560, P.t, 1); })();
    /* dehors: trottoir, bordure, route */
    tiles(0, 1860, W, 290, P.c3, P.c2, P.c1, 15, [P.c1, P.c5]);
    r(0, A(2150), AW, 3, P.c5); r(0, A(2150) + 3, AW, 1, P.c0);
    (function () { var ay = A(2160); r(0, ay, AW, A(240), '#17181a'); for (var n = 0; n < AW * 60 * 0.08; n++) r(Math.floor(R() * AW), ay + Math.floor(R() * 60), 1, 1, R() < 0.5 ? '#232427' : '#0f1012'); for (var x = 10; x < AW - 10; x += 40) { r(x, A(2268), 20, 2, P.y); } })();
    /* grillage metallique (clin d'oeil Duke/Doom) le long du trottoir */
    (function () { var ay = A(2134); for (var i = 0; i < AW; i++) for (var j = 0; j < 4; j++) if (((i + j) & 3) === 0 || ((i - j) & 3) === 0) r(i, ay + j, 1, 1, P.c5); r(0, ay - 1, AW, 1, P.c4); r(0, ay + 4, AW, 1, P.c3); for (var p = 0; p < AW; p += 60) r(p, ay - 2, 2, 8, P.c4); })();
    /* gravier, fissures, taches */
    for (var n = 0; n < 9000; n++) { var x = 10 + Math.floor(R() * (AW - 20)), y = 10 + Math.floor(R() * (AH - 80)); r(x, y, 1, 1, R() < 0.5 ? 'rgba(0,0,0,0.35)' : 'rgba(255,255,255,0.07)'); }
    for (var cr = 0; cr < 60; cr++) { var cx = 15 + R() * (AW - 30), cy = 15 + R() * 420; var L = 6 + Math.floor(R() * 10); for (var k = 0; k < L; k++) { r(Math.round(cx), Math.round(cy), 1, 1, 'rgba(0,0,0,0.55)'); cx += (R() - 0.5) * 2.4; cy += (R() - 0.25) * 1.8; } }
    for (var st = 0; st < 40; st++) { var sx = 15 + R() * (AW - 30), sy = 15 + R() * 420, sr = 3 + R() * 7; for (var q = 0; q < sr * sr * 1.6; q++) { var ang = R() * 6.28, rr = Math.sqrt(R()) * sr; if (((Math.round(sx + Math.cos(ang) * rr) + Math.round(sy + Math.sin(ang) * rr)) & 1) === 0) r(Math.round(sx + Math.cos(ang) * rr), Math.round(sy + Math.sin(ang) * rr * 0.7), 1, 1, 'rgba(0,0,0,0.4)'); } }
    /* ---------- murs ---------- */
    WALLS.forEach(function (w) { brickWall(w[0], w[1], w[2], w[3]); });
    /* ---------- mobilier ---------- */
    // bar
    (function () {
      r(A(40), A(44), A(676), 10, P.ink); r(A(40), A(44) + 10, A(676), 1, P.wood3);
      var cols = [P.p, P.w, P.g, P.rust2, P.y, P.t, P.v];
      for (var b = 0; b < 31; b++) { var bx = 18 + b * 5, cl = cols[b % 7]; r(bx, 13, 2, 5, cl); r(bx, 11, 1, 2, cl); r(bx, 13, 1, 5, 'rgba(255,255,255,0.35)'); r(bx, 10, 1, 1, P.c5); }
      r(A(40), A(44) + 7, A(676), 1, P.wood2);
      bevelBox(10, 85, 170, 10, P.wood3, P.wood4, P.wood1); r(10, 90, 170, 1, P.wood2);
      for (var gl = 0; gl < 22; gl++) { r(16 + gl * 7, 84, 2, 1, P.w); }
      r(10, 94, 170, 1, P.y); a(0.3, P.y, function () { r(10, 95, 170, 1, P.y); });
      for (var s2 = 0; s2 < 8; s2++) { var sx2 = 24 + s2 * 20, sy2 = 100; circle(g, sx2 + 3, sy2 + 3, 3, P.ink, 1); circle(g, sx2 + 3, sy2 + 3, 2, P.p, 1); r(sx2 + 2, sy2 + 1, 2, 1, '#ff9ed0'); }
    })();
    neonText('BAR', 380, 150, 3, P.y);
    // DJ + enceintes + ecran
    (function () {
      var ax = A(1190), ay = A(175);
      r(A(1000), A(44), A(600), 4, P.c1); for (var i = 0; i < A(600); i += 4) { r(A(1000) + i, A(44), 1, 4, P.c4); r(A(1000) + i + 2, A(44) + 1, 1, 2, P.c3); } r(A(1000), A(44), A(600), 1, P.c5);
      var sx = A(1090), sy = A(62), sw = A(420), sh = A(96); r(sx - 2, sy - 2, sw + 4, sh + 4, P.c3); r(sx - 1, sy - 1, sw + 2, sh + 2, P.ink); r(sx, sy, sw, sh, '#05080a'); for (var l = 0; l < sh; l += 2) r(sx, sy + l, sw, 1, 'rgba(255,255,255,0.03)');
      bevelBox(ax, ay, 55, 10, '#16161e', P.c4, P.ink); r(ax, ay + 10, 55, 1, P.ink);
      [[ax + 6, ay + 1], [ax + 41, ay + 1]].forEach(function (d) { circle(g, d[0], d[1] + 4, 4, P.c1, 1); circle(g, d[0], d[1] + 4, 3, '#0d0d12', 1); r(d[0], d[1] + 4, 1, 1, P.y); r(d[0] - 2, d[1] + 2, 1, 1, P.c4); });
      r(ax + 22, ay + 1, 11, 8, P.c1); for (var k = 0; k < 4; k++) { r(ax + 23 + k * 3, ay + 2, 1, 5, [P.g, P.y, P.p, P.t][k]); r(ax + 23 + k * 3, ay + 7, 2, 1, P.c5); }
      [[1020, 80], [1520, 80]].forEach(function (p) { var bx = A(p[0]), by = A(p[1]); bevelBox(bx, by, 15, 30, '#0e0e12', P.c4, P.ink); outline(bx, by, 15, 30, P.ink); [[8, 9, 4], [8, 22, 3]].forEach(function (cn) { circle(g, bx + 7, by + cn[1], cn[2] + 1, P.c1, 1); circle(g, bx + 7, by + cn[1], cn[2], '#17171c', 1); circle(g, bx + 7, by + cn[1], 1, P.c4, 1); }); r(bx + 12, by + 2, 1, 1, P.r || '#ff3b3b'); });
    })();
    neonText('DJ', 1300, 66, 3, P.y);
    // machine a fumee
    bevelBox(A(1620), A(330), 10, 10, P.c3, P.c5, P.c1); r(A(1620) + 2, A(330) + 2, 6, 3, P.ink); r(A(1620) + 2, A(330) + 6, 6, 1, P.y);
    // canapes
    var SC = [P.red2, '#1e5a6a', '#4a2e6a', P.rust1];
    SOFAS.forEach(function (sf, idx) {
      var ax = A(sf.x), ay = A(sf.y), aw = A(sf.w), ah = A(sf.h), col = SC[idx % 4];
      r(ax + 1, ay + ah, aw, 2, 'rgba(0,0,0,0.4)'); r(ax, ay, aw, ah, P.ink); r(ax + 1, ay + 1, aw - 2, ah - 2, col);
      r(ax + 1, ay + 1, aw - 2, 1, 'rgba(255,255,255,0.25)');
      if (sf.ang === 0) { var back = sf.y > 800 ? ay + ah - 5 : ay + 1; r(ax + 1, back, aw - 2, 4, 'rgba(0,0,0,0.32)'); r(ax + 1, ay + 1, 3, ah - 2, 'rgba(0,0,0,0.28)'); r(ax + aw - 4, ay + 1, 3, ah - 2, 'rgba(0,0,0,0.28)'); for (var i = 1; i < 3; i++) r(ax + Math.round(aw * i / 3), ay + 2, 1, ah - 4, 'rgba(0,0,0,0.45)'); }
      else { var back2 = sf.x > 1000 ? ax + aw - 5 : ax + 1; r(back2, ay + 1, 4, ah - 2, 'rgba(0,0,0,0.32)'); r(ax + 1, ay + 1, aw - 2, 3, 'rgba(0,0,0,0.28)'); r(ax + 1, ay + ah - 4, aw - 2, 3, 'rgba(0,0,0,0.28)'); for (var j = 1; j < 3; j++) r(ax + 2, ay + Math.round(ah * j / 3), aw - 4, 1, 'rgba(0,0,0,0.45)'); }
    });
    // tables rondes
    TABLES.forEach(function (t) { if (!t[2]) return; var cx = A(t[0]), cy = A(t[1]), rr = A(t[2]); circle(g, cx + 1, cy + 1, rr, 'rgba(0,0,0,0.4)', 1); circle(g, cx, cy, rr, P.c5, 1); circle(g, cx, cy, rr - 1, P.c1, 1); circle(g, cx, cy, rr - 3, '#202024', 1); r(cx - 3, cy - rr + 3, 4, 1, 'rgba(255,255,255,0.18)'); r(cx - 2, cy - 1, 2, 2, P.p); r(cx + 2, cy + 1, 2, 2, P.t); });
    // tables VIP
    [[2260, 300, 100, 100], [2010, 200, 90, 70]].forEach(function (q) { var ax = A(q[0]), ay = A(q[1]), aw = A(q[2]), ah = A(q[3]); r(ax + 1, ay + ah, aw, 2, 'rgba(0,0,0,0.4)'); bevelBox(ax, ay, aw, ah, '#3a2250', P.gold, P.ink); outline(ax, ay, aw, ah, P.ink); r(ax + 2, ay + 2, aw - 4, 1, P.v); r(ax + aw / 2 - 2, ay + ah / 2 - 2, 4, 4, P.g); r(ax + aw / 2 - 1, ay + ah / 2 - 1, 2, 2, '#c8ff8a'); r(ax + 4, ay + 5, 2, 3, P.w); });
    // plantes
    PLANTS.forEach(function (p) { var cx = A(p[0]), cy = A(p[1]); r(cx - 4, cy + 2, 9, 3, 'rgba(0,0,0,0.35)'); bevelBox(cx - 3, cy - 3, 7, 7, P.rust1, P.rust2, P.rust0); r(cx - 2, cy - 2, 5, 5, '#2a1a10'); [[-5, -1], [4, -2], [-2, -5], [1, 3], [-4, 3], [3, 4]].forEach(function (d, i) { r(cx + d[0], cy + d[1], 3, 2, i % 2 ? P.olive2 : '#1c8a4a'); }); r(cx - 2, cy - 2, 4, 4, '#2cc46a'); r(cx - 1, cy - 1, 2, 2, '#8cf0b0'); });
    // colonnes
    COLUMNS.forEach(function (q) { var ax = A(q[0]), ay = A(q[1]), cs = A(q[2]); r(ax + 1, ay + cs, cs, 2, 'rgba(0,0,0,0.4)'); bevelBox(ax, ay, cs, cs, P.c3, P.c5, P.c1); outline(ax, ay, cs, cs, P.ink); for (var i = 5; i < cs - 1; i += 5) { r(ax + i, ay + 1, 1, cs - 2, P.c1); r(ax + 1, ay + i, cs - 2, 1, P.c1); } r(ax + 1, ay + Math.floor(cs / 2), cs - 2, 2, P.rust1); r(ax + 1, ay + Math.floor(cs / 2) + 2, cs - 2, 1, P.rust0); r(ax + cs - 3, ay + 1, 2, cs - 2, 'rgba(0,0,0,0.3)'); });
    // WC: cabines, lavabos
    for (var s3 = 0; s3 < 2; s3++) for (var s4 = 0; s4 < 3; s4++) { var wx = 2230 + s4 * 80, wy = s3 ? 1660 : 1200, ax2 = A(wx), ay2 = A(wy); r(ax2, ay2, 18, 23, s3 ? '#a8a' : '#8aa'); outline(ax2, ay2, 18, 23, P.ink); var ty = s3 ? ay2 + 14 : ay2 + 2; r(ax2 + 5, ty, 8, 7, P.w); r(ax2 + 6, ty + 1, 6, 5, '#cfd8e4'); r(ax2 + 4, s3 ? ty - 3 : ty + 7, 10, 3, P.c5); }
    [1440, 1530].forEach(function (y0, i) { var ax = A(2200), ay = A(y0 - 6 + (i ? 6 : 0)); r(ax, ay, 65, 8, P.c5); r(ax, ay, 65, 1, P.w); r(ax, ay + 7, 65, 1, P.c1); for (var k = 0; k < 4; k++) { circle(g, ax + 9 + k * 16, ay + 4, 3, '#cfe8ff', 1); r(ax + 8 + k * 16, ay + 1, 2, 1, P.c4); } r(ax, ay + (i ? 9 : -3), 65, 2, 'rgba(120,200,255,0.9)'); });
    // photomaton
    (function () { var ax = A(1750), ay = A(1650); r(ax + 1, ay + 23, 18, 2, 'rgba(0,0,0,0.4)'); bevelBox(ax, ay, 18, 23, '#1b1030', P.g, P.ink); outline(ax, ay, 18, 23, P.ink); r(ax + 2, ay + 8, 14, 13, '#3a1a5a'); for (var i = 0; i < 14; i += 3) r(ax + 2 + i, ay + 8, 1, 13, '#5a2a8a'); r(ax + 3, ay + 2, 12, 5, P.ink); }());
    text(g, 'PHOTO', A(1785), A(1654) + 4, 1, P.g, 1, { glow: P.g });
    // mur de flyers
    (function () { var ax = A(1000), ay = A(1700); bevelBox(ax, ay, 35, 13, '#1a1a1a', P.c4, P.ink); [[P.y, 'VU'], [P.g, 'NI'], [P.t, 'LI']].forEach(function (f, i) { var fx0 = ax + 3 + i * 11, fy0 = ay + 2 + (i === 1 ? 1 : 0); r(fx0, fy0, 9, 10, f[0]); r(fx0, fy0, 9, 1, 'rgba(255,255,255,0.4)'); text(g, f[1], fx0 + 4.5, fy0 + 5.5, 1, P.ink, 1, {}); r(fx0 + 4, fy0 - 1, 1, 1, P.p); }); })();
    neonText('FLYERS', 1070, 1694, 1, P.y, P.ink);
    // coin dealer fictif
    (function () { var ax = A(1540), ay = A(1700); bevelBox(ax, ay, 35, 13, '#161018', P.g, P.ink); [[P.t, 4], [P.v, 11], [P.y, 18]].forEach(function (f) { r(ax + f[1], ay + 7, 4, 3, f[0]); r(ax + f[1] + 1, ay + 5, 2, 2, f[0]); r(ax + f[1], ay + 7, 1, 1, 'rgba(255,255,255,0.5)'); }); })();
    neonText('DEALER FICTIF', 1610, 1694, 1, P.g, P.ink);
    // facade: porte, tapis, poteaux
    (function () {
      r(A(1200), A(1760), 50, 25, P.n0); r(A(1200), A(1760), 50, 2, P.c5);
      for (var i = 0; i < 25; i++) r(A(1200) + i * 2, A(1860) - 3 - (i & 1), 2, 1, i & 1 ? P.y : P.ink);
      var cx = A(1200), cy = A(1860); for (var j = 0; j < 75; j++) { r(cx + 2, cy + j, 46, 1, (j & 7) < 1 ? P.red0 : P.red2); } r(cx + 2, cy, 1, 75, P.gold); r(cx + 47, cy, 1, 75, P.gold);
      [A(1160), A(1440)].forEach(function (px) { r(px - 1, cy + 3, 3, 3, P.ink); r(px, cy + 4, 1, 1, P.gold); r(px, cy + 20, 1, 1, P.gold); for (var k = 0; k < 20; k += 2) r(px + (px < cx ? 1 : -1) * 0, cy + 5 + k, 1, 1, P.red2); });
      r(cx + 2, A(1760) + 25, 46, 1, P.ink);
      for (var l = 0; l < 4; l++) { var lx = A([300, 900, 1700, 2300][l]), ly = A(1990); r(lx - 1, ly - 18, 2, 18, P.c1); r(lx - 3, ly - 21, 6, 3, '#c98f5a'); r(lx - 2, ly - 20, 4, 1, '#ffe0a0'); }
    })();
    neonText('VUCLUB', 640, 1812, 3, P.p); neonText('VUCLUB', 1960, 1812, 3, P.p);
    neonText('ENTREE', 1300, 1782, 2, P.y);
    neonText('DJ - HOUSE - TECHNO', 640, 1848, 1, P.y); neonText('OUVERT TOUTE LA NUIT', 1960, 1848, 1, P.w);
    neonText('DANCEFLOOR', 1300, 1075, 2, P.p); neonText('VIP', 2240, 560, 3, P.g); neonText('LOUNGE', 380, 1680, 2, P.t);
    neonText('WC', 2020, 1222, 2, P.w); neonText('HOMMES', 2020, 1350, 1, P.w); neonText('FEMMES', 2020, 1650, 1, P.rust2);
    neonText('WC >', 1630, 1595, 2, P.w); neonText('WC >', 430, 1120, 2, P.w);
    neonText('WC HOMMES', 2340, 1360, 1, P.w); neonText('WC FEMMES', 2340, 1590, 1, P.rust2);
    /* graffitis: lettres pixel, contour noir, reflet, coulures */
    var COL = [P.y, P.g, P.t, P.p, P.v];
    function tag(txt, wx, wy, col, sc, slant, rot) { text(g, txt, wx / 4, wy / 4, sc, col, 1, { out: P.ink, slant: slant || 0.25, drip: true, rnd: R, hi: '#ffffff', shadow: 'rgba(0,0,0,0.35)' }); }
    tag('VU', 140, 22, COL[0], 3); tag('NIGHT', 420, 22, COL[3], 2); tag('CLUB', 820, 22, COL[2], 3); tag('LIVE', 1700, 22, COL[1], 3); tag('FUNK', 2300, 22, COL[4], 3);
    tag('DJ', 1960, 640 + 8, COL[0], 2); tag('VU', 2200, 1182, COL[3], 2);
    tag('RAVE', 240, 1826, COL[1], 3, 0.3); tag('FRESH', 1750, 1826, COL[2], 3); tag('GROOVE', 2350, 1826, COL[0], 3);
    tag('VU', 820, 1110, COL[3], 3); tag('VU', 1780, 1100, COL[2], 3); tag('GO', 300, 1100, COL[1], 3);
    for (var sp = 0; sp < 22; sp++) { var spx = 25 + Math.floor(R() * (AW - 50)), spy = 30 + Math.floor(R() * 400), spc = COL[Math.floor(R() * 5)]; for (var q2 = 0; q2 < 14; q2++) { var an = R() * 6.28, d2 = R() * 5; r(Math.round(spx + Math.cos(an) * d2), Math.round(spy + Math.sin(an) * d2), 1 + (R() < 0.3 ? 1 : 0), 1, spc); } }
    /* fleches de sol devant l'entree */
    for (var ar = 0; ar < 4; ar++) { var axx = A(1220) + ar * 11, ayy = A(1740); a(0.45, P.y, function () { for (var k = 0; k < 4; k++) r(axx + k, ayy + k, 1, 7 - 2 * k, P.y); }); }
    r(0, 0, AW, A(1800), 'rgba(8,6,28,0.12)');
    return c;
  }

  /* halos a bandes dures (comme les pools de lumiere de GTA 2) */
  function glow(rgba) {
    var m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/.exec(rgba) || [0, 255, 255, 255, 0.8];
    var c = document.createElement('canvas'); c.width = c.height = 32; var g = c.getContext('2d'), al = m[4] === undefined ? 0.8 : +m[4];
    for (var k = 0; k < 4; k++) { circle(g, 16, 16, Math.round(15.5 * (1 - k * 0.22)), 'rgba(' + m[1] + ',' + m[2] + ',' + m[3] + ',' + (0.25 * al + 0.04).toFixed(2) + ')', 1); }
    return c;
  }
  return { build: build, glow: glow, text: text, textW: textW, circle: circle, P: P };
})();

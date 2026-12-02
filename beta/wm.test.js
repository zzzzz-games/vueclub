// Tests du WindowManager (node wm.test.js). Faux DOM: rectangles injectes, aucune dependance.
require('./wm.js'); var VC = globalThis.VCWindowManager, L = VC.LAYERS, fails = 0, n = 0;
function ok(c, m) { n++; if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); }
function el(r) { var cls = { hidden: true }; return { style: {}, r: r, classList: { add: function (c) { cls[c] = true; }, remove: function (c) { delete cls[c]; }, contains: function (c) { return !!cls[c]; } }, getBoundingClientRect: function () { var o = this.r, h = o.h, y = o.y, mh = parseFloat(this.style.maxHeight); if (mh && mh < h) { y = o.y + o.h - mh; h = mh; } return { left: o.x, top: y, width: o.w, height: h }; } /* panneau ancre en bas: reduire la hauteur remonte le haut */ }; }
var VPW = 390, VPH = 780;
function mk() {
  var W = VC.create({ sync: true, viewport: function () { return { w: VPW, h: VPH }; } }); var E = {};
  function reg(id, rect, cfg) { E[id] = el(rect); cfg = cfg || {}; cfg.el = E[id]; W.register(id, cfg); return E[id]; }
  return { W: W, E: E, reg: reg };
}
// 1. ouvertures successives: pas de chevauchement (EXCLUSIVE)
(function () { var m = mk(); m.reg('a', { x: 8, y: 400, w: 300, h: 200 }, { layer: L.MODAL }); m.reg('b', { x: 8, y: 420, w: 300, h: 200 }, { layer: L.MODAL }); m.reg('c', { x: 8, y: 440, w: 300, h: 200 }, { layer: L.MODAL });
  m.W.open('a'); m.W.open('b'); m.W.open('c'); ok(m.W.openIds().join() === 'c', '1. ouvertures successives: une seule modale reste (EXCLUSIVE)'); ok(m.W.violations().length === 0, '1. aucun chevauchement'); ok(m.E.a.classList.contains('hidden'), '1. les precedentes sont masquees (pas de zone fantome)');
  m.W.open('c'); ok(m.W.openIds().length === 1 && m.W.stack.length === 1, '1. double ouverture: pas de doublon dans la pile'); })();
// 2. politiques: QUEUE_OR_REJECT, canOpen, PUSH_OR_SHIFT, refus de fermeture
(function () { var m = mk(); m.reg('m1', { x: 8, y: 300, w: 300, h: 200 }, { layer: L.MODAL });
  m.reg('q', { x: 8, y: 300, w: 300, h: 200 }, { layer: L.MODAL, policy: 'QUEUE_OR_REJECT' }); m.W.open('m1'); ok(m.W.open('q') === false && m.W.queue.join() === 'q', '2. QUEUE_OR_REJECT: refuse et met en file'); m.W.close('m1'); ok(m.W.isOpen('q'), '2. la file s\'ouvre quand la place se libere');
  m.reg('nc', { x: 0, y: 0, w: 10, h: 10 }, { layer: L.MODAL, canOpen: function () { return false; } }); ok(m.W.open('nc') === false && !m.W.isOpen('nc'), '2. canOpen=false refuse');
  var m2 = mk(); m2.reg('lock', { x: 8, y: 300, w: 100, h: 100 }, { layer: L.MODAL, canClose: function () { return false; } }); m2.reg('x', { x: 8, y: 300, w: 100, h: 100 }, { layer: L.MODAL }); m2.W.open('lock'); ok(m2.W.open('x') === false && m2.W.isOpen('lock'), '2. EXCLUSIVE refuse si l\'autre ne peut pas se fermer'); })();
// 3. Echap dans une pile multi-niveaux: ferme seulement le plus haut, jamais le docke
(function () { var m = mk(); var strip = { x: 0, y: 0, w: 390, h: 74 };
  m.reg('stream', strip, { layer: L.DOCKED, policy: 'PUSH_OR_SHIFT', permanent: true }); m.reg('modal', { x: 8, y: 300, w: 300, h: 200 }, { layer: L.MODAL }); m.reg('drawer', { x: 8, y: 520, w: 300, h: 100 }, { layer: L.DRAWER, policy: 'COEXIST_SLOT' }); m.reg('confirm', { x: 8, y: 640, w: 300, h: 80 }, { layer: L.CONFIRM, policy: 'COEXIST_SLOT' });
  ['stream', 'modal', 'drawer', 'confirm'].forEach(function (i) { m.W.open(i); });
  ok(m.W.closeTop() && !m.W.isOpen('confirm') && m.W.isOpen('drawer') && m.W.isOpen('modal'), '3. Echap 1: ferme la confirmation seulement');
  m.W.closeTop(); ok(!m.W.isOpen('drawer') && m.W.isOpen('modal'), '3. Echap 2: ferme le tiroir seulement');
  m.W.closeTop(); ok(!m.W.isOpen('modal') && m.W.isOpen('stream'), '3. Echap 3: ferme la modale, le diffuseur reste');
  ok(m.W.closeTop() === false && m.W.isOpen('stream'), '3. Echap 4: rien a fermer, le diffuseur n\'est jamais ferme par Echap'); })();
// 4. changement brutal de resolution avec plusieurs fenetres ouvertes
(function () { var m = mk(); m.reg('stream', { x: 0, y: 0, w: 390, h: 230 }, { layer: L.DOCKED, policy: 'PUSH_OR_SHIFT', permanent: true, onAdapt: function (w, d) { if (d.mode === 'collapse') m.E.stream.r = { x: 0, y: 0, w: VPW, h: 74 }; } });
  m.reg('modal', { x: 8, y: 150, w: 300, h: 300 }, { layer: L.MODAL }); m.W.open('stream'); m.W.open('modal');
  ok(m.W.violations().length === 0 && m.W.state('stream') === 'COLLAPSED', '4. modale sur le diffuseur: le diffuseur se replie (PUSH_OR_SHIFT), plus de chevauchement');
  VPW = 844; VPH = 390; m.E.modal.r = { x: 400, y: 120, w: 300, h: 250 }; m.W.onResize('rotation'); ok(m.W.violations().length === 0, '4. rotation paysage: pas de chevauchement');
  m.E.modal.r = { x: 8, y: 20, w: 300, h: 340 }; m.E.stream.r = { x: 0, y: 0, w: 844, h: 74 }; m.W.onResize('petit ecran'); ok(m.W.violations().length === 0, '4. ecran bas: modale reduite a l\'espace libre, plus de chevauchement');
  VPW = 390; VPH = 780; })();
// 5. nettoyage lors d'un changement d'etat / fin de session
(function () { var m = mk(), cleaned = 0; m.reg('a', { x: 8, y: 300, w: 100, h: 100 }, { layer: L.MODAL, onClose: function () { cleaned++; } }); m.reg('s', { x: 0, y: 0, w: 390, h: 74 }, { layer: L.DOCKED, permanent: true, onReset: function () { cleaned += 10; } });
  m.W.open('a'); m.W.open('s'); m.W.queue.push('a'); m.W.reset('fin de session'); ok(!m.W.isOpen('a') && m.W.queue.length === 0 && cleaned === 11, '5. reset: modales fermees, file vidée, diffuseur reinitialise'); ok(m.W.isOpen('s'), '5. le diffuseur permanent reste ouvert'); })();
// 6. fenetre diffuseur: etats ERROR / RECONNECTING, ouverture/fermeture, panneau lateral qui reste sans trou
(function () { var m = mk(); m.reg('stream', { x: 0, y: 0, w: 390, h: 74 }, { layer: L.DOCKED, policy: 'PUSH_OR_SHIFT', permanent: true }); m.W.open('stream');
  ok(m.W.state('stream') === 'DOCKED', '6. diffuseur: etat DOCKED a l\'ouverture'); m.W.setState('stream', 'RECONNECTING', 'test'); ok(m.W.state('stream') === 'RECONNECTING', '6. etat RECONNECTING'); m.W.setState('stream', 'ERROR', 'test'); ok(m.W.state('stream') === 'ERROR' && m.W.isOpen('stream'), '6. etat ERROR (reste visible, pas de zombie)');
  m.reg('side', { x: 8, y: 60, w: 300, h: 300 }, { layer: L.MODAL }); m.W.open('side'); ok(m.W.violations().length === 0, '6. panneau lateral sur un diffuseur en erreur: adaptation sans chevauchement');
  m.W.close('side'); ok(m.W.state('stream') !== 'COLLAPSED', '6. fermeture du panneau: le diffuseur se re-deplie'); m.W.close('stream'); ok(m.W.state('stream') === 'CLOSED', '6. fermeture complete du diffuseur'); })();
// 6b. placement: dock-bottom dans la zone libre (sous le diffuseur, au-dessus des boutons HUD)
(function () { var m = mk(); m.reg('stream', { x: 0, y: 0, w: 390, h: 219 }, { layer: L.DOCKED, policy: 'PUSH_OR_SHIFT', permanent: true, onAdapt: function () { m.E.stream.r = { x: 0, y: 0, w: 390, h: 74 }; } }); m.reg('hud', { x: 200, y: 640, w: 180, h: 130 }, { layer: L.HUD_BASE, permanent: true });
  m.reg('p', { x: 8, y: 300, w: 300, h: 200 }, { layer: L.MODAL, place: 'dock-bottom', minH: 120 }); m.W.open('stream'); m.W.open('hud'); m.W.open('p');
  ok(m.E.p.style.bottom === (780 - 632) + 'px' && m.E.p.style.maxHeight === (632 - 227) + 'px', '6b. panneau place dans la zone libre (bas: ' + m.E.p.style.bottom + ', max: ' + m.E.p.style.maxHeight + ')');
  var m3 = mk(); m3.reg('stream', { x: 0, y: 0, w: 390, h: 219 }, { layer: L.DOCKED, policy: 'PUSH_OR_SHIFT', permanent: true, onAdapt: function () { m3.E.stream.r = { x: 0, y: 0, w: 390, h: 74 }; } }); m3.reg('hud', { x: 200, y: 340, w: 180, h: 120 }, { layer: L.HUD_BASE, permanent: true }); m3.reg('p', { x: 8, y: 300, w: 300, h: 200 }, { layer: L.MODAL, place: 'dock-bottom', minH: 120 });
  m3.W.open('stream'); m3.W.open('hud'); m3.W.open('p'); ok(m3.W.state('stream') === 'COLLAPSED', '6b. zone libre trop petite (<120px): le diffuseur se replie'); })();
// 7. HUD_BASE jamais recouvert
(function () { var m = mk(); m.reg('hud', { x: 200, y: 700, w: 180, h: 70 }, { layer: L.HUD_BASE, permanent: true }); m.W.open('hud'); m.reg('p', { x: 8, y: 400, w: 300, h: 360 }, { layer: L.MODAL }); m.W.open('p'); ok(m.W.violations().length === 1, '7. le detecteur signale bien une modale posee sur le HUD (sans place): ' + m.W.violations().map(function (p) { return p.join('/'); })); })();
console.log('\n' + (n - fails) + '/' + n + ' ok'); process.exit(fails ? 1 : 0);

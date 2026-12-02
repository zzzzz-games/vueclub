/* VUclub WindowManager (beta). Source unique de verite pour ouverture / fermeture / ordre / placement des fenetres.
   Calques: 0 HUD_BASE, 1 DOCKED, 2 MODAL, 3 DRAWER, 4 CONFIRM, 5 TOAST.
   Politiques: EXCLUSIVE (ferme les autres du meme calque), COEXIST_SLOT (cohabite si pas de recouvrement),
   PUSH_OR_SHIFT (s'adapte: replie / reduit pour laisser la place), QUEUE_OR_REJECT (refuse si une autre est ouverte).
   Etats: CLOSED, OPENING, ACTIVE, DOCKED, COLLAPSED, RESIZING, ERROR, RECONNECTING, CLOSING. */
(function (root) {
  var LAYERS = { HUD_BASE: 0, DOCKED: 1, MODAL: 2, DRAWER: 3, CONFIRM: 4, TOAST: 5 };
  var OPEN_STATES = { OPENING: 1, ACTIVE: 1, DOCKED: 1, COLLAPSED: 1, RESIZING: 1, ERROR: 1, RECONNECTING: 1 };
  function create(opt) {
    opt = opt || {};
    var W = { LAYERS: LAYERS, wins: {}, stack: [], logs: [], queue: [], debug: false, last: null };
    var doc = opt.document || (typeof document !== 'undefined' ? document : null);
    function vp() { return opt.viewport ? opt.viewport() : { w: root.innerWidth, h: root.innerHeight }; }
    function log(id, action, ok, reason) {
      W.last = { t: Date.now(), id: id, action: action, ok: ok, reason: reason || '' };
      W.logs.push(W.last); if (W.logs.length > 60) W.logs.shift(); if (W.debug) paint();
    }
    function rectOf(w) {
      if (w.rectFn) return w.rectFn();
      if (!w.el || !w.el.getBoundingClientRect) return null;
      var r = w.el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height };
    }
    function isOpen(id) { var w = W.wins[id]; return !!(w && OPEN_STATES[w.state]); }
    function setState(id, s, reason) { var w = W.wins[id]; if (!w || w.state === s) return; w.state = s; log(id, 'state:' + s, true, reason); if (W.debug) paint(); }
    function register(id, cfg) {
      if (W.wins[id]) return W.wins[id];
      var w = { id: id, el: cfg.el || null, layer: cfg.layer == null ? LAYERS.MODAL : cfg.layer, policy: cfg.policy || 'EXCLUSIVE',
        allowOverlap: cfg.allowOverlap || [], permanent: !!cfg.permanent, rectFn: cfg.rectFn || null, hooks: cfg, state: 'CLOSED', min: cfg.min || null, max: cfg.max || null };
      W.wins[id] = w; return w;
    }
    function hook(w, n, d) { try { var f = w.hooks[n]; return f ? f(w, d) : undefined; } catch (e) { log(w.id, 'hook-error:' + n, false, String(e && e.message)); return undefined; } }
    function show(w, on) { if (w.el && w.el.classList) { if (on) w.el.classList.remove('hidden'); else w.el.classList.add('hidden'); } }
    function open(id, why) {
      var w = W.wins[id]; if (!w) { log(id, 'open', false, 'inconnue'); return false; }
      if (OPEN_STATES[w.state]) { focus(id); log(id, 'open', true, 'deja ouverte (mise au premier plan)'); return true; }
      if (hook(w, 'canOpen') === false) { log(id, 'open', false, 'canOpen=false'); return false; }
      var others = openIds().filter(function (o) { return o !== id && !W.wins[o].permanent; });
      if (w.policy === 'QUEUE_OR_REJECT') {
        var blockers = others.filter(function (o) { return W.wins[o].layer >= LAYERS.MODAL && W.wins[o].layer === w.layer; });
        if (blockers.length) { if (W.queue.indexOf(id) < 0) W.queue.push(id); log(id, 'open', false, 'file d\'attente (occupe par ' + blockers[0] + ')'); return false; }
      }
      if (w.policy === 'EXCLUSIVE') {
        var rej = null;
        others.forEach(function (o) { var ow = W.wins[o]; if (ow.layer === w.layer && ow.layer >= LAYERS.MODAL) { if (!close(o, 'remplacee par ' + id)) rej = o; } });
        if (rej) { log(id, 'open', false, 'refus: ' + rej + ' ne peut pas se fermer'); return false; }
      }
      hook(w, 'onBeforeOpen'); w.state = 'OPENING'; show(w, true);
      W.stack = W.stack.filter(function (s) { return s !== id; }); W.stack.push(id);
      w.state = w.layer === LAYERS.DOCKED ? 'DOCKED' : 'ACTIVE'; hook(w, 'onOpen'); log(id, 'open', true, why || '');
      relayout('open ' + id); return true;
    }
    function close(id, why) {
      var w = W.wins[id]; if (!w || !OPEN_STATES[w.state]) return true;
      if (hook(w, 'canClose') === false) { log(id, 'close', false, 'canClose=false'); return false; }
      hook(w, 'onBeforeClose'); w.state = 'CLOSING'; show(w, false); /* pas de zone fantome: masque tout de suite */
      if (w.el && w.el.style) { w.el.style.maxHeight = ''; }
      w.state = 'CLOSED'; W.stack = W.stack.filter(function (s) { return s !== id; }); hook(w, 'onClose'); log(id, 'close', true, why || '');
      var q = W.queue.shift(); if (q && !isOpen(q)) open(q, 'depuis la file'); relayout('close ' + id); return true;
    }
    function toggle(id) { return isOpen(id) ? close(id, 'toggle') : open(id, 'toggle'); }
    function focus(id) { if (!isOpen(id)) return; W.stack = W.stack.filter(function (s) { return s !== id; }); W.stack.push(id); }
    function openIds() { return Object.keys(W.wins).filter(isOpen); }
    /* Echap: ferme seulement l'element le plus haut (calque puis ordre d'ouverture) parmi les fenetres fermables (>= MODAL) */
    function closeTop() {
      var best = null, bi = -1;
      W.stack.forEach(function (id, i) { var w = W.wins[id]; if (w && OPEN_STATES[w.state] && w.layer >= LAYERS.MODAL && (!best || w.layer > best.layer || (w.layer === best.layer && i > bi))) { best = w; bi = i; } });
      if (!best) return false; return close(best.id, 'Echap');
    }
    function closeAll(why) { W.queue.length = 0; W.stack.slice().reverse().forEach(function (id) { var w = W.wins[id]; if (w && !w.permanent) { w.state = OPEN_STATES[w.state] ? w.state : 'CLOSED'; close(id, why || 'closeAll'); } }); }
    function reset(why) { closeAll(why || 'reset'); Object.keys(W.wins).forEach(function (id) { var w = W.wins[id]; if (w.permanent) hook(w, 'onReset'); }); }
    function inter(a, b) { return !!(a && b && a.w > 0 && a.h > 0 && b.w > 0 && b.h > 0 && a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5); }
    function allowed(a, b) { return a.allowOverlap.indexOf(b.id) >= 0 || b.allowOverlap.indexOf(a.id) >= 0; }
    function violations() {
      var ids = openIds(), out = [];
      for (var i = 0; i < ids.length; i++) for (var j = i + 1; j < ids.length; j++) {
        var a = W.wins[ids[i]], b = W.wins[ids[j]]; if (allowed(a, b)) continue;
        if (inter(rectOf(a), rectOf(b))) out.push([a.id, b.id]);
      }
      return out;
    }
    /* Resolution deterministe: la fenetre PUSH_OR_SHIFT se replie, sinon la modale est reduite a l'espace libre (defilement interne). */
    /* Zone libre pour les fenetres: sous les elements hauts (diffuseur, HUD) et au-dessus des elements bas (boutons) */
    function area() {
      var V = vp(), top = 0, bot = V.h;
      Object.keys(W.wins).forEach(function (id) { var w = W.wins[id]; if (!isOpen(id) || w.layer > LAYERS.DOCKED) return; var r = rectOf(w); if (!r || r.w <= 0 || r.h <= 0) return; if (r.y + r.h / 2 < V.h / 2) top = Math.max(top, r.y + r.h + 8); else bot = Math.min(bot, r.y - 8); });
      return { top: top, bottom: bot, h: Math.max(0, bot - top) };
    }
    function place(w) {
      var mode = w.hooks.place; if (!mode || !w.el || !w.el.style) return; var a = area(), st = w.el.style, V = vp();
      st.maxHeight = Math.max(60, a.h) + 'px'; st.overflowY = 'auto';
      if (mode === 'dock-bottom') { st.top = 'auto'; st.bottom = Math.max(0, V.h - a.bottom) + 'px'; if (w.hooks.hcenter) st.transform = 'translateX(-50%)'; }
      else if (mode === 'clamp') { var r = rectOf(w) || { y: a.top, h: 0 }, t = parseFloat(st.top); if (!isFinite(t)) t = r.y; st.top = Math.max(a.top, Math.min(t, a.bottom - Math.min(r.h, a.h))) + 'px'; }
    }
    function layoutAll() {
      var tries = 0;
      while (tries++ < 3) {
        var need = null;
        openIds().forEach(function (id) { var w = W.wins[id]; if (w.layer >= LAYERS.MODAL && w.hooks.place) { var a = area(); if (a.h < (w.hooks.minH || 140)) need = w; } });
        var pushed = false;
        if (need) Object.keys(W.wins).forEach(function (id) { var d = W.wins[id]; if (!pushed && isOpen(id) && d.policy === 'PUSH_OR_SHIFT' && !d.collapsed) { d.collapsed = true; setState(id, 'COLLAPSED', 'replie: pas assez de place pour ' + need.id); hook(d, 'onAdapt', { mode: 'collapse', vp: vp() }); pushed = true; } });
        if (!pushed) break;
      }
      openIds().forEach(function (id) { var w = W.wins[id]; if (w.layer >= LAYERS.MODAL) { place(w); } });
    }
    function relayout(reason) {
      layoutAll(); var v = violations(), guard = 0;
      while (v.length && guard++ < 6) {
        var pair = v[0], A = W.wins[pair[0]], B = W.wins[pair[1]], pushed = false;
        [A, B].forEach(function (w) { if (!pushed && w.policy === 'PUSH_OR_SHIFT' && !w.collapsed) { w.collapsed = true; setState(w.id, 'COLLAPSED', 'replie: ' + (w === A ? B : A).id + ' s\'ouvre'); hook(w, 'onAdapt', { mode: 'collapse', vp: vp() }); pushed = true; } });
        if (!pushed) {
          var modal = A.layer >= B.layer ? A : B, other = modal === A ? B : A, mr = rectOf(modal), or = rectOf(other), v2 = vp();
          if (!mr || !or || !modal.el) break;
          var topFree = or.y + or.h <= mr.y + mr.h / 2 ? or.y + or.h + 6 : 0;
          if (topFree) { var avail = Math.max(60, mr.y + mr.h - topFree); modal.el.style.maxHeight = avail + 'px'; modal.el.style.overflowY = 'auto'; log(modal.id, 'shrink', true, 'max ' + Math.round(avail) + 'px (evite ' + other.id + ')'); }
          else { log(modal.id, 'overlap', false, 'sans solution avec ' + other.id); break; }
        }
        v = violations();
      }
      Object.keys(W.wins).forEach(function (id) { if (W.wins[id].collapsed && !pairWithOpen(id)) { /* plus rien ne gene: on re-deplie */ var w = W.wins[id]; w.collapsed = false; if (isOpen(id)) { setState(id, 'DOCKED', 'espace libre'); hook(w, 'onAdapt', { mode: 'expand', vp: vp() }); } } });
      if (W.debug) paint(); return violations();
    }
    function pairWithOpen(id) { return openIds().some(function (o) { return o !== id && W.wins[o].layer >= LAYERS.MODAL; }); }
    var raf = null;
    function onResize(reason) {
      var go = function () { raf = null; Object.keys(W.wins).forEach(function (id) { var w = W.wins[id]; if (isOpen(id)) { if (w.el && w.el.style && w.layer >= LAYERS.MODAL) w.el.style.maxHeight = ''; hook(w, 'onResize', vp()); } }); relayout(reason || 'resize'); };
      if (opt.sync || !root.requestAnimationFrame) return go(); if (raf == null) raf = root.requestAnimationFrame(go);
    }
    function snapshot() {
      return { vp: vp(), dpr: root.devicePixelRatio || 1, stack: W.stack.slice(), wins: Object.keys(W.wins).map(function (id) { var w = W.wins[id]; return { id: id, layer: w.layer, policy: w.policy, state: w.state, rect: OPEN_STATES[w.state] ? rectOf(w) : null }; }), violations: violations(), last: W.last, queue: W.queue.slice() };
    }
    var dbgEl = null;
    function paint() {
      if (!doc) return; if (!dbgEl) { dbgEl = doc.createElement('pre'); dbgEl.id = 'wmdebug'; dbgEl.style.cssText = 'position:fixed;left:2px;bottom:2px;z-index:99;max-width:70vw;max-height:40vh;overflow:auto;margin:0;padding:4px;font:9px monospace;color:#8f8;background:#000c;pointer-events:none;white-space:pre-wrap'; doc.body.appendChild(dbgEl); }
      var s = snapshot(); dbgEl.textContent = 'WM ' + s.vp.w + 'x' + s.vp.h + ' dpr' + s.dpr + '\npile: ' + s.stack.join(' > ') + '\n' + s.wins.filter(function (w) { return w.rect; }).map(function (w) { return w.id + ' L' + w.layer + ' ' + w.state + ' ' + Math.round(w.rect.x) + ',' + Math.round(w.rect.y) + ' ' + Math.round(w.rect.w) + 'x' + Math.round(w.rect.h); }).join('\n') + '\nchevauchements: ' + (s.violations.length ? s.violations.map(function (p) { return p.join('/'); }).join(', ') : 'aucun') + '\ndernier: ' + (s.last ? s.last.id + ' ' + s.last.action + ' ' + (s.last.ok ? 'ok' : 'REFUS') + ' ' + s.last.reason : '');
    }
    function setDebug(on) { W.debug = !!on; if (on) paint(); else if (dbgEl) { dbgEl.remove(); dbgEl = null; } }
    W.register = register; W.open = open; W.close = close; W.toggle = toggle; W.focus = focus; W.closeTop = closeTop; W.closeAll = closeAll; W.reset = reset;
    W.isOpen = isOpen; W.openIds = openIds; W.setState = setState; W.violations = violations; W.relayout = relayout; W.onResize = onResize; W.snapshot = snapshot; W.area = area; W.setDebug = setDebug;
    W.state = function (id) { return W.wins[id] ? W.wins[id].state : null; };
    return W;
  }
  root.VCWindowManager = { create: create, LAYERS: LAYERS };
})(typeof window !== 'undefined' ? window : globalThis);

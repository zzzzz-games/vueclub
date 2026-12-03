/* VUclub voix de proximite (beta). Appuyer pour parler, comme un vocal. WebRTC pair a pair (STUN public gratuit, pas de serveur relais),
   signalisation par le canal Supabase deja utilise. On n'entend que les joueurs proches; le volume baisse avec la distance. */
var VCVOICE = (function () {
  var G = window.__vc, me = G.me, remotes = G.remotes, net = G.net, myId = G.myId, feed = G.feed, blocked = G.blocked;
  var R_IN = 480, R_OUT = 620, MAXP = 5, MAXT = 60000;
  var ICE = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
  var stream = null, track = null, voiceOn = false, held = false, heldAt = 0, outs = {}, ins = {}, auds = {}, retry = {}, asking = false, st = { offers: 0, answers: 0, ice: 0, tracks: 0 };
  var ac = null, analyser = null, wdata = null, raf = 0, level = 0;
  function $$(id) { return document.getElementById(id); }
  function dist(id) { var r = remotes[id]; return r ? Math.hypot(r.x - me.x, r.y - me.y) : 1e9; }
  function sig(to, k, d) { net('vs', { i: myId, t: to, k: k, d: d }); }
  function cand(c) { return c && c.toJSON ? c.toJSON() : c; }
  function okSdp(d) { return d && typeof d.sdp === 'string' && d.sdp.length < 12000; }
  function okIce(d) { return d && d.c && typeof d.c.candidate === 'string' && d.c.candidate.length < 600; }
  function enable() {
    if (voiceOn) return Promise.resolve(true);
    if (asking) return Promise.resolve(false);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.RTCPeerConnection) { feed('🎙️ Voix indisponible sur ce navigateur.'); return Promise.resolve(false); }
    if (!confirm('VUclub demande le micro pour « appuyer pour parler ».\n\nLe micro ne transmet que pendant que tu restes appuyé sur le bouton, et seulement aux joueurs proches de toi dans le club. Rien n\'est enregistré.\n\nAutoriser le micro ?')) { feed('🎙️ Micro refusé. Tu peux écouter les autres sans micro.'); return Promise.resolve(false); }
    asking = true;
    return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).then(function (s) {
      asking = false; stream = s; track = s.getAudioTracks()[0]; track.enabled = false; voiceOn = true;
      try { var AC = window.AudioContext || window.webkitAudioContext; if (AC) { ac = new AC(); var src = ac.createMediaStreamSource(s); analyser = ac.createAnalyser(); analyser.fftSize = 256; wdata = new Uint8Array(analyser.fftSize); src.connect(analyser); } } catch (e) {} feed('🎙️ Micro prêt. Maintiens le bouton pour parler, relâche pour couper.'); return true;
    }).catch(function (e) { asking = false; feed('🎙️ Micro bloqué (' + (e && e.name ? e.name : 'erreur') + '). Autorise-le dans les réglages du site puis réessaie.'); return false; });
  }
  /* ----- cote parleur: une connexion par joueur proche ----- */
  function openOut(id) {
    if (outs[id] || !voiceOn) return;
    var pc = new RTCPeerConnection(ICE), o = { pc: pc, pend: [], t: Date.now() }; outs[id] = o;
    pc.addTrack(track, stream);
    pc.onicecandidate = function (e) { if (e.candidate) sig(id, 'ice', { c: cand(e.candidate), f: 'o' }); };
    pc.onconnectionstatechange = function () { if (pc.connectionState === 'failed' || pc.connectionState === 'closed') { retry[id] = Date.now() + 8000; closeOut(id); } };
    pc.createOffer().then(function (of) { return pc.setLocalDescription(of); }).then(function () { st.offers++; sig(id, 'offer', { sdp: pc.localDescription.sdp }); }).catch(function () { closeOut(id); });
  }
  function closeOut(id) { var o = outs[id]; if (!o) return; delete outs[id]; try { o.pc.close(); } catch (e) {} }
  function closeIn(id) { var o = ins[id]; if (o) { delete ins[id]; try { o.pc.close(); } catch (e) {} } var a = auds[id]; if (a) { delete auds[id]; try { a.pause(); a.srcObject = null; } catch (e) {} } }
  function flush(o) { var q = o.pend; o.pend = []; q.forEach(function (c) { try { o.pc.addIceCandidate(c).catch(function () {}); } catch (e) {} }); }
  /* ----- cote auditeur: accepte les offres des joueurs proches, sans micro ----- */
  function onSig(p) {
    if (!p || typeof p !== 'object' || p.t !== myId || typeof p.i !== 'string' || blocked[p.i] || !remotes[p.i]) return;
    var d = p.d, id = p.i;
    if (p.k === 'offer') {
      if (!okSdp(d) || dist(id) > R_OUT + 250 || (!ins[id] && Object.keys(ins).length >= 8)) return;
      closeIn(id);
      var pc = new RTCPeerConnection(ICE), o = { pc: pc, pend: [] }; ins[id] = o;
      pc.ontrack = function (e) { st.tracks++; attach(id, e.streams && e.streams[0] ? e.streams[0] : new MediaStream([e.track])); };
      pc.onicecandidate = function (e) { if (e.candidate) sig(id, 'ice', { c: cand(e.candidate), f: 'a' }); };
      pc.onconnectionstatechange = function () { if (pc.connectionState === 'failed' || pc.connectionState === 'closed') closeIn(id); };
      pc.setRemoteDescription({ type: 'offer', sdp: d.sdp }).then(function () { flush(o); return pc.createAnswer(); }).then(function (an) { return pc.setLocalDescription(an); }).then(function () { sig(id, 'answer', { sdp: pc.localDescription.sdp }); }).catch(function () { closeIn(id); });
    } else if (p.k === 'answer') {
      var oo = outs[id]; if (!oo || !okSdp(d)) return; st.answers++;
      oo.pc.setRemoteDescription({ type: 'answer', sdp: d.sdp }).then(function () { flush(oo); }).catch(function () { closeOut(id); });
    } else if (p.k === 'ice') {
      if (!okIce(d)) return; st.ice++;
      var tg = d.f === 'o' ? ins[id] : outs[id]; if (!tg) return;
      if (tg.pc.remoteDescription) { try { tg.pc.addIceCandidate(d.c).catch(function () {}); } catch (e) {} } else if (tg.pend.length < 40) tg.pend.push(d.c);
    }
  }
  function attach(id, s) {
    var a = auds[id] || (auds[id] = new Audio()); a.srcObject = s; a.autoplay = true; a.volume = 0;
    var pl = a.play(); if (pl && pl.catch) pl.catch(function () { var f = function () { a.play().catch(function () {}); removeEventListener('pointerdown', f, true); }; addEventListener('pointerdown', f, true); });
  }
  function onTalk(p) { var r = p && remotes[p.i]; if (r && !blocked[p.i]) { r.talk = p.on ? 1 : 0; r.talkAt = Date.now(); } }
  /* ----- onde niveau micro ----- */
  function wave() {
    var c = $$('pttWave'); if (!c || !analyser) return;
    var x = c.getContext('2d'), w = c.width, h = c.height;
    analyser.getByteTimeDomainData(wdata);
    var i, sum = 0;
    for (i = 0; i < wdata.length; i++) { var d = (wdata[i] - 128) / 128; sum += d * d; }
    level = Math.min(1, Math.sqrt(sum / wdata.length) * 4);
    x.fillStyle = '#0a0a12'; x.fillRect(0, 0, w, h);
    x.strokeStyle = '#3a3a4a'; x.lineWidth = 1; x.beginPath(); x.moveTo(0, h / 2); x.lineTo(w, h / 2); x.stroke();
    x.strokeStyle = level > 0.01 ? '#12c8b8' : '#5a5a6a'; x.lineWidth = 2; x.beginPath();
    for (i = 0; i < wdata.length; i++) { var px = i / (wdata.length - 1) * w, py = h / 2 + (wdata[i] - 128) / 128 * (h / 2 - 1); if (i) x.lineTo(px, py); else x.moveTo(px, py); }
    x.stroke();
    if (held) raf = requestAnimationFrame(wave);
  }
  function waveOn() { var c = $$('pttWave'); if (c) c.classList.remove('hidden'); if (ac && ac.state === 'suspended') ac.resume().catch(function () {}); cancelAnimationFrame(raf); if (analyser) raf = requestAnimationFrame(wave); }
  function waveOff() { cancelAnimationFrame(raf); raf = 0; level = 0; var c = $$('pttWave'); if (c) { c.classList.add('hidden'); var x = c.getContext('2d'); x.clearRect(0, 0, c.width, c.height); } }
  /* ----- bouton ----- */
  function start() {
    if (held) return;
    if (!voiceOn) { enable(); return; }
    held = true; heldAt = Date.now(); track.enabled = true; waveOn(); me.talk = 1; net('tk', { i: myId, on: 1 }); ui();
    var n = Object.keys(outs).filter(function (id) { return outs[id].pc.connectionState === 'connected'; }).length;
    if (!n && !nearIds().length) feed('🎙️ Personne à côté de toi pour l\'instant.');
  }
  function stop() {
    if (!held) return; held = false; if (track) track.enabled = false; waveOff(); me.talk = 0; net('tk', { i: myId, on: 0 }); ui();
  }
  function ui() { var b = $$('ptt'); if (!b) return; b.classList.toggle('on', held); b.textContent = held ? '🎙️ Je parle…' : '🎙️ Parler'; }
  function nearIds() { return Object.keys(remotes).filter(function (id) { return !blocked[id] && dist(id) < R_IN; }).sort(function (a, b) { return dist(a) - dist(b); }).slice(0, MAXP); }
  function tick() {
    var t = Date.now();
    if (held && t - heldAt > MAXT) { stop(); feed('🎙️ Micro coupé après 60 s. Appuie à nouveau pour continuer.'); }
    Object.keys(remotes).forEach(function (id) { var r = remotes[id]; if (r.talk && t - (r.talkAt || 0) > 70000) r.talk = 0; });
    if (voiceOn) {
      var want = nearIds();
      want.forEach(function (id) { if (!outs[id] && (retry[id] || 0) < t) openOut(id); });
      Object.keys(outs).forEach(function (id) { if (!remotes[id] || blocked[id] || dist(id) > R_OUT) closeOut(id); });
    }
    Object.keys(ins).forEach(function (id) { if (!remotes[id] || blocked[id]) closeIn(id); });
    Object.keys(auds).forEach(function (id) { var a = auds[id], d = dist(id); a.volume = (blocked[id] || d > R_OUT) ? 0 : Math.max(0, Math.min(1, Math.pow(1 - d / R_OUT, 1.5))); });
  }
  setInterval(tick, 250);
  function bind() {
    var b = $$('ptt'); if (!b) return;
    b.addEventListener('pointerdown', function (e) { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (x) {} start(); });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (ev) { b.addEventListener(ev, function (e) { e.preventDefault(); stop(); }); });
    b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    addEventListener('keydown', function (e) { if (e.key && e.key.toLowerCase() === 'v' && !e.repeat && !e.ctrlKey && !e.metaKey && document.activeElement && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') start(); });
    addEventListener('keyup', function (e) { if (e.key && e.key.toLowerCase() === 'v') stop(); });
    addEventListener('blur', stop); document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind); else bind();
  return { onSig: onSig, onTalk: onTalk, start: start, stop: stop, debug: function () { return { voiceOn: voiceOn, held: held, level: +level.toFixed(3), outs: Object.keys(outs).map(function (k) { return k + ':' + outs[k].pc.connectionState; }), ins: Object.keys(ins).map(function (k) { return k + ':' + ins[k].pc.connectionState; }), st: st, vol: Object.keys(auds).map(function (k) { return k + ':' + auds[k].volume.toFixed(2); }) }; }, stats: function () { var r = []; Object.keys(ins).forEach(function (k) { r.push(ins[k].pc.getStats().then(function (s) { var b = 0; s.forEach(function (x) { if (x.type === 'inbound-rtp') b += x.bytesReceived || 0; }); return k + ':' + b; })); }); return Promise.all(r); } };
})();

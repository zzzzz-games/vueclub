/* VUclub voix de proximite (beta). Appuyer pour parler, comme un vocal. WebRTC pair a pair (STUN public gratuit, pas de serveur relais),
   signalisation par le canal Supabase deja utilise. On n'entend que les joueurs proches; le volume baisse avec la distance. */
var VCVOICE = (function () {
  var G = window.__vc, me = G.me, remotes = G.remotes, net = G.net, myId = G.myId, feed = G.feed, blocked = G.blocked;
  var R_IN = 330, R_OUT = 430, MAXP = 5, MAXT = 60000;
  var ICE = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
  var MIC_C = { audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }; /* traitements off: echo/referenceur = declencheurs du « mode appel » Android */
  var srcNode = null;
  function wireStream(s) {
    stream = s; track = s.getAudioTracks()[0];
    if (ac && outDst) {
      try { if (srcNode) srcNode.disconnect(); } catch (e) {}
      try {
        srcNode = ac.createMediaStreamSource(s);
        if (gDry) srcNode.connect(gDry); if (fxIn) srcNode.connect(fxIn); if (analyser) srcNode.connect(analyser);
      } catch (e) {}
    }
  }
  function releaseMic() { if (track) { try { track.enabled = false; track.stop(); } catch (e) {} } track = null; stream = null; if (outTrack) outTrack.enabled = false; }
  var stream = null, track = null, voiceOn = false, held = false, heldAt = 0, outs = {}, ins = {}, auds = {}, retry = {}, asking = false, st = { offers: 0, answers: 0, ice: 0, tracks: 0 };
  var ac = null, analyser = null, wdata = null, raf = 0, level = 0, anOut = null, wout = null;
  var FX_D = 0.06, FX_R = 1.0, /* v44: effet de hauteur retire (son metallique), voix naturelle + gain */ outStream = null, outTrack = null, outDst = null, gDry = null, gFx = null, fxIn = null, shifter = null, fxRatio = 1; /* voix legerement plus aigue, fixe, automatique */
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
    var okMic = false; try { okMic = localStorage.getItem('vc_mic_ok') === '1'; } catch (e) {}
    if (!okMic && !confirm('VUclub demande le micro pour « appuyer pour parler ».\n\nLe micro ne transmet que pendant que tu restes appuyé sur le bouton, et seulement aux joueurs proches de toi dans le club. Rien n\'est enregistré.\n\nAutoriser le micro ?')) { feed('🎙️ Micro refusé. Tu peux écouter les autres sans micro.'); return Promise.resolve(false); }
    asking = true; feed('🎙️ Activation du micro…');
    var wd = setTimeout(function () { if (asking) { asking = false; feed('🎙️ Le micro met trop de temps à répondre — réessaie.'); } }, 15000);
    return navigator.mediaDevices.getUserMedia({ audio: MIC_C }).then(function (s) {
      clearTimeout(wd); asking = false; try { localStorage.setItem('vc_mic_ok', '1'); } catch (e) {} voiceOn = true;
      try {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (AC) {
          ac = new AC();
          analyser = ac.createAnalyser(); analyser.fftSize = 256; wdata = new Uint8Array(analyser.fftSize);
          /* sortie vers les pairs : sec (normal) ou effet (aigu) */
          outDst = ac.createMediaStreamDestination();
          gDry = ac.createGain(); gDry.connect(outDst);
          fxIn = ac.createGain();
          gFx = ac.createGain(); gFx.gain.value = 0; gFx.connect(outDst);
          outStream = outDst.stream; outTrack = outStream.getAudioTracks()[0]; outTrack.enabled = false;
          anOut = ac.createAnalyser(); anOut.fftSize = 2048; wout = new Uint8Array(2048); gDry.connect(anOut); gFx.connect(anOut);
          setFx(FX_R);
        }
      } catch (e) {}
      wireStream(s); if (track) track.enabled = false;
      feed('🎙️ Micro prêt. Maintiens le bouton pour parler, relâche pour couper.'); return true;
    }).catch(function (e) { clearTimeout(wd); asking = false; feed('🎙️ Micro bloqué (' + (e && e.name ? e.name : 'erreur') + '). Autorise-le dans les réglages du site puis réessaie.'); return false; });
  }
  /* ----- cote parleur: une connexion par joueur proche ----- */
  function openOut(id) {
    if (outs[id] || !voiceOn) return;
    var pc = new RTCPeerConnection(ICE), o = { pc: pc, pend: [], t: Date.now() }; outs[id] = o;
    pc.addTrack(outTrack || track, outStream || stream);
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
      if (!okSdp(d) || dist(id) > R_OUT + 180 || (!ins[id] && Object.keys(ins).length >= 8)) return;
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
  /* ----- effet de voix (hauteur) : deux lignes a retard modulees en dents de scie, fondu croise ----- */
  function buildShifter(r) {
    var T = FX_D / (r - 1), f = 1 / T, out = ac.createGain(), curve = new Float32Array(256), i;
    for (i = 0; i < 256; i++) { var x = i / 127.5 - 1; curve[i] = 1 - Math.abs(x); }
    var lfos = [];
    for (var ph = 0; ph < 2; ph++) {
      var d = ac.createDelay(0.5); d.delayTime.value = FX_D / 2;
      var lfo = ac.createOscillator(); lfo.type = 'sawtooth'; lfo.frequency.value = f;
      var mg = ac.createGain(); mg.gain.value = -FX_D / 2; /* retard balaye de D a 0: lecture acceleree = voix plus aigue */
      lfo.connect(mg); mg.connect(d.delayTime);
      var shp = ac.createWaveShaper(); shp.curve = curve; shp.oversample = 'none';
      var g = ac.createGain(); g.gain.value = 0;
      lfo.connect(shp); shp.connect(g.gain);
      fxIn.connect(d); d.connect(g); g.connect(out);
      lfo.start(ac.currentTime + (ph ? T / 2 : 0));
      lfos.push(lfo);
    }
    return { out: out, stop: function () { lfos.forEach(function (o) { try { o.stop(); o.disconnect(); } catch (e) {} }); try { out.disconnect(); } catch (e) {} } };
  }
  function setFx(r) {
    fxRatio = r;
    if (!ac || !gDry) return;
    var on = r > 1.001, t = ac.currentTime;
    gDry.gain.setTargetAtTime(on ? 0 : 1.7, t, 0.02);
    gFx.gain.setTargetAtTime(on ? 2.4 : 0, t, 0.02); /* voix plus fortes (demande v42) */
    if (shifter) { shifter.stop(); shifter = null; }
    if (on) { shifter = buildShifter(r); shifter.out.connect(gFx); }
  }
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
    held = true; heldAt = Date.now(); ui();
    if (track && track.readyState === 'live') { track.enabled = true; if (outTrack) outTrack.enabled = true; waveOn(); me.talk = 1; net('tk', { i: myId, on: 1 }); }
    else navigator.mediaDevices.getUserMedia({ audio: MIC_C }).then(function (s) {
      if (!held) { try { s.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} return; }
      wireStream(s); if (outTrack) outTrack.enabled = true; waveOn(); me.talk = 1; net('tk', { i: myId, on: 1 });
    }).catch(function () { held = false; ui(); feed('🎙️ Micro bloqué. Réessaie.'); });
    var n = Object.keys(outs).filter(function (id) { return outs[id].pc.connectionState === 'connected'; }).length;
    if (!n && !nearIds().length) feed('🎙️ Personne à côté de toi pour l\'instant.');
  }
  function stop() {
    if (!held) return; held = false;
    /* v44b: NE PAS liberer la capture a chaque relachement — Android joue un son « fin d'appel » et rebascule l'audio.
       On garde le flux ouvert, piste muette. Si le mode appel persiste quand meme, c'est l'OS/Chrome qui le impose tant que la capture existe. */
    if (track) track.enabled = false; if (outTrack) outTrack.enabled = false;
    waveOff(); me.talk = 0; net('tk', { i: myId, on: 0 }); ui();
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
    Object.keys(auds).forEach(function (id) { var a = auds[id], d = dist(id); a.volume = (blocked[id] || d > R_OUT) ? 0 : Math.max(0, Math.min(1, Math.pow(1 - d / R_OUT, 2))); });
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
  return { onSig: onSig, onTalk: onTalk, start: start, stop: stop, setFx: setFx, inStream: function (id) { return auds[id] ? auds[id].srcObject : null; }, outTest: function () { return outStream; }, debug: function () { var oz = -1, orms = 0; if (anOut && held) { anOut.getByteTimeDomainData(wout); oz = 0; for (var i = 1; i < wout.length; i++) { var a = wout[i - 1] - 128, b = wout[i] - 128; orms += b * b; if ((a < 0) !== (b < 0)) oz++; } orms = +(Math.sqrt(orms / wout.length) / 128).toFixed(4); } return { voiceOn: voiceOn, held: held, mic: track ? track.readyState : 'off', level: +level.toFixed(3), fx: fxRatio, outZ: oz, outRms: orms, acs: ac ? ac.state : null, gl: gDry ? +gDry.gain.value.toFixed(2) : null, gf: gFx ? +gFx.gain.value.toFixed(2) : null, outs: Object.keys(outs).map(function (k) { return k + ':' + outs[k].pc.connectionState; }), ins: Object.keys(ins).map(function (k) { return k + ':' + ins[k].pc.connectionState; }), st: st, vol: Object.keys(auds).map(function (k) { return k + ':' + auds[k].volume.toFixed(2); }) }; }, stats: function () { var r = []; Object.keys(ins).forEach(function (k) { r.push(ins[k].pc.getStats().then(function (s) { var b = 0; s.forEach(function (x) { if (x.type === 'inbound-rtp') b += x.bytesReceived || 0; }); return k + ':' + b; })); }); return Promise.all(r); } };
})();

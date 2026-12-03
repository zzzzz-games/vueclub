/* VUclub beta2 — voix de proximite via LiveKit (SFU, gratuit).
   Appuyer-pour-parler : la capture micro reste OUVERTE entre les pressions
   (jamais de track.stop()) pour eviter le jingle/coupure Android (54055034).
   La musique reste sur YouTube, la voix sur LiveKit : canaux separes (54239666).
   Cache derriere ?voice=1 tant que non teste sur vrai appareil.
   Le volume de chaque voix baisse avec la distance dans le club. */
var VCVOICE = (function () {
  var ON = /[?&]voice=1/.test(location.search);
  var room = null, connecting = false, micTrack = null, talking = false, btn = null;
  var curId = null, rejoinFeedShown = false, micGranted = false, acquiring = false, wantTalk = false, deniedAt = 0;
  var R_IN = 330, R_OUT = 430;
  var auds = {}; // identity -> HTMLAudioElement
  function feed(t) { try { if (window.__vc && window.__vc.feed) window.__vc.feed(t); } catch (e) {} }
  function servHttp() { // meme logique que game.js (SERV_URL est local a game.js)
    var q = new URLSearchParams(location.search).get('serv');
    var u = q || ((location.hostname === 'localhost' || location.hostname === '127.0.0.1') ? 'ws://' + location.hostname + ':2567' : 'wss://vuclub-beta.onrender.com');
    return u.replace(/^wss:/, 'https:').replace(/^ws:/, 'http:').replace(/\/$/, '');
  }
  function me() { return window.__vc ? window.__vc.me : null; }
  function myId() { return window.__room ? window.__room.sessionId : null; }
  function myName() { var r = window.__room, ps = r && r.state && r.state.players, pl = ps && ps.get(myId()); return pl && pl.name ? pl.name : 'clubber'; }
  function loadLib() {
    if (window.LivekitClient) return Promise.resolve(true);
    return new Promise(function (res) {
      var s = document.createElement('script'); s.src = 'lib/livekit-client.js';
      s.onload = function () { res(true); }; s.onerror = function () { res(false); };
      document.head.appendChild(s);
    });
  }
  function mkBtn() {
    if (btn) return;
    btn = document.createElement('button'); btn.id = 'micBtn';
    btn.textContent = '🎙 Parler'; btn.setAttribute('aria-label', 'Appuyer pour parler');
    btn.style.cssText = 'position:fixed;right:10px;bottom:150px;z-index:40;padding:12px 14px;border-radius:12px;border:2px solid #0ff3;background:#111b;color:#fff;font:bold 14px monospace;touch-action:none;user-select:none;-webkit-user-select:none;';
    var dn = function (e) { e.preventDefault(); ptt(true); };
    var up = function (e) { e.preventDefault(); ptt(false); };
    btn.addEventListener('pointerdown', dn); btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up); btn.addEventListener('pointerleave', up);
    document.body.appendChild(btn);
  }
  function join() {
    if (!ON || room || connecting) return;
    if (!btn) mkBtn(); // bouton visible des le depart, meme si la connexion voix echoue
    if (!window.__room || !myId()) { setTimeout(join, 1500); return; }
    connecting = true;
    loadLib().then(function (ok) {
      if (!ok) { feed('🎙 Voix indisponible (lib).'); connecting = false; return; }
      var wantId = myId();
      return fetch(servHttp() + '/lk-token?id=' + encodeURIComponent(wantId) + '&name=' + encodeURIComponent(myName()))
        .then(function (r) { if (!r.ok) throw new Error('token ' + r.status); return r.json(); })
        .then(function (j) {
          room = new LivekitClient.Room({ adaptiveStream: false, dynacast: false });
          room.on('trackSubscribed', function (track, pub, part) {
            if (track.kind !== 'audio') return;
            var el = track.attach(); el.setAttribute('data-lk', part.identity); auds[part.identity] = el; document.body.appendChild(el);
            el.play().catch(function () {}); // si bloque (autoplay), la boucle + le moindre geste relancent
          });
          room.on('trackUnsubscribed', function (track, pub, part) { if (track.kind === 'audio') { track.detach().forEach(function (el) { el.remove(); }); delete auds[part.identity]; } });
          room.on('participantDisconnected', function (p) { var el = auds[p.identity]; if (el) { el.remove(); delete auds[p.identity]; } });
          return room.connect(j.url, j.token);
        })
        .then(function () {
          curId = wantId; connecting = false;
          mkBtn(); // le bouton Parler s'affiche TOUJOURS, micro demande seulement au premier appui
          if (!rejoinFeedShown) feed('🎙 Voix prête : maintiens « Parler » (la 1re fois, autorise le micro).'); rejoinFeedShown = true;
          if (micGranted) acquireMic(false); // reconnexion : republier le micro sans redemander
        })
        .catch(function (e) { connecting = false; room = null; feed('🎙 Connexion voix en échec, nouvel essai…'); setTimeout(function () { if (!room) join(); }, 6000); });
    });
  }
  function micOpts() { return { echoCancellation: false, noiseSuppression: false, autoGainControl: false }; }
  function acquireMic(speakAfter) { // demande la permission au premier appui, pas au chargement
    if (!room || micTrack || acquiring) return;
    acquiring = true;
    room.localParticipant.setMicrophoneEnabled(true, micOpts())
      .then(function (pub) {
        micTrack = pub && pub.track ? pub.track : null; micGranted = true; acquiring = false;
        if (!micTrack) return;
        if (speakAfter && wantTalk) { micTrack.unmute(); talking = true; try { if (window.__room) window.__room.send('tk', { on: true }); } catch (e) {} if (btn) { btn.style.background = '#d22c'; btn.textContent = '🎙 EN DIRECT'; } }
        else micTrack.mute();
      })
      .catch(function (e) {
        acquiring = false; talking = false;
        if (btn) { btn.style.background = '#111b'; btn.textContent = '🎙 Parler'; }
        var t = Date.now(); if (t - deniedAt > 4000) { deniedAt = t;
          feed("🎙 Micro refusé. Autorise-le puis réessaie : Réglages Android → Applis → Brave → Autorisations → Microphone. Dans Brave : icône 🔒/🛡 à gauche de l'adresse → Autorisations → Micro.");
        }
      });
  }
  function ptt(down) {
    wantTalk = down;
    if (!micTrack) { if (down) acquireMic(true); return; } // premier appui : demande la permission
    if (talking === down) return;
    talking = down;
    try { if (window.__room) window.__room.send('tk', { on: down }); } catch (e) {} // icone micro au-dessus de la tete pour tout le club
    if (down) { micTrack.unmute(); btn.style.background = '#d22c'; btn.textContent = '🎙 EN DIRECT'; }
    else { micTrack.mute(); btn.style.background = '#111b'; btn.textContent = '🎙 Parler'; }
  }
  // volume de proximite : 1 a R_IN, 0 a R_OUT, lineaire entre
  setInterval(function () {
    if (room && myId() && curId && myId() !== curId && !connecting) { // reconnexion Colyseus = nouvelle identite : re-joindre la voix sinon volume 0 pour tous
      curId = null; micTrack = null; talking = false; try { room.disconnect(); } catch (e) {} room = null; join();
      return;
    }
    if (!room) return; var m = me(); if (!m) return;
    var ps = window.__room && window.__room.state && window.__room.state.players; if (!ps) return;
    for (var id in auds) {
      var el = auds[id]; if (!el) continue;
      var rp = room.remoteParticipants; if (rp && !rp.get(id)) { el.remove(); delete auds[id]; continue; } // purge fantome : le participant LiveKit est parti
      var p = ps.get(id);
      if (el.paused) el.play().catch(function () {}); // flux bloque par l'autoplay : on retente
      var v = 0;
      if (p && !p.q) { var d = Math.hypot(p.x - m.x, p.y - m.y); v = d <= R_IN ? 1 : d >= R_OUT ? 0 : 1 - (d - R_IN) / (R_OUT - R_IN); }
      el.volume = Math.max(0, Math.min(1, v));
    }
  }, 400);
  document.addEventListener('pointerdown', function () { for (var id in auds) { var el = auds[id]; if (el && el.paused) el.play().catch(function () {}); } }, true); // le moindre toucher relance les flux bloques
  // compat avec les appels existants de game.js
  return {
    join: join,
    stop: function () { try { if (room) room.disconnect(); } catch (e) {} room = null; if (btn) { btn.remove(); btn = null; } },
    onSig: function () {}, onTalk: function () {}
  };
})();
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(VCVOICE.join, 2500); });
else setTimeout(VCVOICE.join, 2500);

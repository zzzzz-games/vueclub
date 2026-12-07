/* VUclub beta2 — voix de proximite via LiveKit (SFU, gratuit), version fiabilisee.
   PTT : la capture micro reste OUVERTE entre les pressions (jamais de track.stop())
   pour eviter le jingle/coupure Android (54055034).
   Ecoute et micro independants : un micro refuse n'empeche pas d'entendre.
   Permission micro demandee au PREMIER appui sur Parler, pas au chargement (54870662).
   Reconnexion automatique (backoff) sur echec, deconnexion LiveKit, retour
   d'arriere-plan ou changement d'identite Colyseus.
   La musique reste sur YouTube, la voix sur LiveKit : canaux separes (54239666).
   Cache derriere ?voice=1 tant que non teste sur vrai appareil. */
var VCVOICE = (function () {
  var ON = /[?&]voice=1/.test(location.search);
  var room = null, connecting = false, micTrack = null, talking = false, btn = null;
  var curId = null, rejoinFeedShown = false, soundHintShown = false;
  var micGranted = false, acquiring = false, wantTalk = false, deniedAt = 0;
  var retryT = 0, tries = 0, gen = 0, stopped = false;
  var R_IN = 330, R_OUT = 430;
  var auds = {}; // identity -> HTMLAudioElement
  var muted = {};  // identity -> true si la piste est muette (PTT relache)
  var duckUntil = 0; // musique baissee tant que quelqu'un parle pres de moi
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
  function schedule(ms) { if (retryT || stopped) return; retryT = setTimeout(function () { retryT = 0; join(); }, ms); }
  function backoff() { tries++; return Math.min(15000, 1500 * Math.pow(1.6, tries - 1)); }
  function paint(on) { if (!btn) return; btn.style.background = on ? '#d22c' : '#111b'; btn.textContent = on ? '🎙 EN DIRECT' : '🎙 Parler'; }
  function dropAud(id) { var el = auds[id]; if (el) { try { el.pause(); } catch (e) {} el.remove(); delete auds[id]; } }
  function kick() { try { if (room) room.startAudio(); } catch (e) {} Object.keys(auds).forEach(function (k) { auds[k].play().catch(function () {}); }); }

  function leaveRoom() { // coupe tout proprement et invalide les connexions en cours
    gen++; connecting = false;
    var r = room; room = null; curId = null; micTrack = null;
    if (talking) { talking = false; paint(false); }
    Object.keys(auds).forEach(dropAud);
    if (r) { try { r.disconnect(); } catch (e) {} }
  }

  function mkBtn() {
    if (btn) return; // une seule fois, meme apres plusieurs reconnexions
    btn = document.createElement('button'); btn.id = 'micBtn';
    btn.textContent = '🎙 Parler'; btn.setAttribute('aria-label', 'Appuyer pour parler');
    btn.style.cssText = 'position:fixed;right:10px;bottom:150px;z-index:40;padding:12px 14px;border-radius:12px;border:2px solid #0ff3;background:#111b;color:#fff;font:bold 14px monospace;touch-action:none;user-select:none;-webkit-user-select:none;';
    var dn = function (e) { e.preventDefault(); ptt(true); };
    var up = function (e) { e.preventDefault(); ptt(false); };
    btn.addEventListener('pointerdown', dn); btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up); btn.addEventListener('pointerleave', up);
    btn.addEventListener('contextmenu', function (e) { e.preventDefault(); }); // appui long Android
    document.body.appendChild(btn);
  }

  function acquireMic(speakAfter) { // permission demandee au premier appui, pas au chargement
    var r = room; if (!r || micTrack || acquiring) return;
    acquiring = true;
    r.localParticipant.setMicrophoneEnabled(true, { echoCancellation: true, noiseSuppression: false, autoGainControl: true }) // EC: la musique des haut-parleurs ne ressort pas dans le micro. NS OFF: il hachait la voix quand la musique jouait fort (coupures v60). Capture JAMAIS relachee entre les appuis (jingle Android).
      .then(function (pub) {
        acquiring = false;
        if (room !== r) return; // salle remplacee entre-temps
        micTrack = pub && pub.track ? pub.track : null; micGranted = true;
        if (!micTrack) return;
        if (speakAfter && wantTalk) { talking = true; micTrack.unmute(); try { if (window.__room) window.__room.send('tk', { on: true }); } catch (e) {} paint(true); }
        else micTrack.mute();
      })
      .catch(function () {
        acquiring = false; talking = false; paint(false);
        var t = Date.now(); if (t - deniedAt > 4000) { deniedAt = t;
          feed("🎙 Micro refusé. Autorise-le puis réessaie : Réglages Android → Applis → Brave → Autorisations → Microphone. Dans Brave : icône 🔒/🛡 à gauche de l'adresse → Autorisations → Micro. Tu peux écouter sans micro.");
        }
      });
  }

  function wire(r) { // handlers poses AVANT connect() : les pistes deja presentes sont recues
    var E = LivekitClient.RoomEvent;
    r.on(E.TrackSubscribed, function (track, pub, part) {
      if (track.kind !== 'audio') return;
      muted[part.identity] = pub.isMuted;
      dropAud(part.identity); // jamais deux elements pour la meme personne
      var el = track.attach(); el.volume = 0; // silence tant que la boucle n'a pas calcule la distance
      el.setAttribute('data-lk', part.identity); auds[part.identity] = el; document.body.appendChild(el);
      el.play().catch(function () {});
    });
    r.on(E.TrackUnsubscribed, function (track, pub, part) {
      if (track.kind !== 'audio') return;
      track.detach().forEach(function (el) { el.remove(); if (auds[part.identity] === el) delete auds[part.identity]; });
    });
    r.on(E.ParticipantDisconnected, function (p) { dropAud(p.identity); delete muted[p.identity]; });
    r.on(E.TrackMuted, function (pub, part) { muted[part.identity] = true; });
    r.on(E.TrackUnmuted, function (pub, part) { muted[part.identity] = false; });
    r.on(E.Disconnected, function () { if (r !== room) return; leaveRoom(); schedule(backoff()); });
    r.on(E.Reconnected, function () { kick(); });
    r.on(E.AudioPlaybackStatusChanged, function () {
      if (!r.canPlaybackAudio && !soundHintShown) { soundHintShown = true; feed('🔈 Touche l’écran une fois pour activer le son des autres joueurs.'); }
    });
  }

  function join() {
    if (!ON || stopped || room || connecting) return;
    if (!btn) mkBtn(); // bouton visible meme si la connexion voix echoue
    if (!window.__room || !myId()) { schedule(1500); return; }
    connecting = true;
    var my = ++gen, wantId = myId(), r = null;
    loadLib().then(function (ok) {
      if (!ok) throw new Error('lib');
      return fetch(servHttp() + '/lk-token?id=' + encodeURIComponent(wantId) + '&name=' + encodeURIComponent(myName()));
    }).then(function (resp) {
      if (!resp.ok) throw new Error('token ' + resp.status);
      return resp.json();
    }).then(function (j) {
      if (my !== gen) throw new Error('obsolete');
      r = new LivekitClient.Room({ adaptiveStream: false, dynacast: false });
      wire(r);
      return r.connect(j.url, j.token);
    }).then(function () {
      if (my !== gen) { try { r.disconnect(); } catch (x) {} throw new Error('obsolete'); }
      room = r; curId = wantId; connecting = false; tries = 0; talking = false;
      mkBtn(); paint(false); kick();
      if (!rejoinFeedShown) { rejoinFeedShown = true; feed('🎙 Voix prête : maintiens « Parler » (la 1re fois, autorise le micro).'); }
      if (micGranted) acquireMic(false); // reconnexion : republier le micro sans redemander
    }).catch(function (e) {
      if (my !== gen) { if (r) { try { r.disconnect(); } catch (x) {} } return; } // remplace entre-temps
      connecting = false;
      if (r && r !== room) { try { r.disconnect(); } catch (x) {} }
      if (tries === 0) feed('🎙 Voix indisponible (' + (e && e.message ? e.message : 'erreur') + '), nouvelle tentative…');
      schedule(backoff());
    });
  }

  function ptt(down) {
    wantTalk = down;
    if (!micTrack) { if (down) { if (room) acquireMic(true); else schedule(0); } return; } // 1er appui : demande la permission
    if (talking === down) return;
    talking = down;
    try { if (window.__room) window.__room.send('tk', { on: down }); } catch (e) {} // icone micro au-dessus de la tete
    if (down) micTrack.unmute(); else micTrack.mute();
    paint(down); kick();
  }

  // volume de proximite : 1 a R_IN, 0 a R_OUT, lineaire entre
  setInterval(function () {
    if (!ON || stopped) return;
    var id = myId();
    if (room && id && curId && id !== curId && !connecting) { leaveRoom(); schedule(0); return; } // nouvelle identite Colyseus
    if (!room || room.state !== LivekitClient.ConnectionState.Connected) return;
    var m = me(); if (!m) return;
    var ps = window.__room && window.__room.state && window.__room.state.players; if (!ps) return;
    var rp = room.remoteParticipants;
    for (var pid in auds) {
      var el = auds[pid]; if (!el) continue;
      if (rp && !rp.get(pid)) { dropAud(pid); continue; } // purge fantome
      var p = ps.get(pid);
      if (el.paused) el.play().catch(function () {});
      var v = 0;
      if (p && !p.q && !p.off) { var d = Math.hypot(p.x - m.x, p.y - m.y); v = d <= R_IN ? 1 : d >= R_OUT ? 0 : 1 - (d - R_IN) / (R_OUT - R_IN); }
      el.volume = Math.max(0, Math.min(1, v));
      if (v > 0.15 && !muted[pid]) duckUntil = Date.now() + 1800; // quelqu'un parle pres de moi (v61: seuil 0,15, evite le pompage quand on bouge a la limite de portee)
    }
    if (talking) duckUntil = Date.now() + 1800; // moi aussi je parle
    window.__vcDuck = Date.now() < duckUntil; // game.js baisse la musique pendant ce temps
  }, 400);

  function resume() { // retour d'arriere-plan / bfcache
    if (!ON || stopped) return;
    var CS = window.LivekitClient && LivekitClient.ConnectionState;
    if (room && CS && room.state !== CS.Connected && room.state !== CS.Reconnecting) leaveRoom();
    if (!room && !connecting) schedule(0); else kick();
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) resume(); });
  addEventListener('pageshow', resume);
  addEventListener('pagehide', function () { leaveRoom(); }); // la presence LiveKit disparait tout de suite
  document.addEventListener('pointerdown', kick, true); // le moindre toucher relance l'audio bloque

  return {
    join: join,
    stop: function () { stopped = true; leaveRoom(); if (btn) { btn.remove(); btn = null; } },
    onSig: function () {}, onTalk: function () {}
  };
})();
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(VCVOICE.join, 2500); });
else setTimeout(VCVOICE.join, 2500);

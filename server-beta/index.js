/* VUclub beta2 — serveur de jeu autoritaire (Colyseus). Gratuit, auto-heberge.
   Etat: joueurs, ballon, musique DJ. La file du videur et le ballon sont geres ici:
   une connexion = un joueur, deconnexion = disparition immediate (plus de fantomes). */
const http = require('http');
const express = require('express');
const { Server, Room } = require('colyseus');
const { Schema, MapSchema, defineTypes } = require('@colyseus/schema');
const { AccessToken } = require('livekit-server-sdk');
// sessions actives (joueurs presents, regie exclue) pour le jeton voix
const activeSessions = new Set();

const W = 2600, H = 2400, SPAWN = { x: 1300, y: 1680 }, BOUNCER = { x: 1300, y: 1910 };
const MAX_SPEED = 340, KICK_MAX = 600;

class Player extends Schema {}
defineTypes(Player, { x: 'number', y: 'number', face: 'number', dance: 'uint8', sit: 'int8', dj: 'boolean', drink: 'string', name: 'string', color: 'string', talk: 'boolean', q: 'boolean', qt: 'number', off: 'boolean' });
class Ball extends Schema {}
defineTypes(Ball, { x: 'number', y: 'number', vx: 'number', vy: 'number' });
class Music extends Schema {}
defineTypes(Music, { vid: 'string', pos: 'number', playing: 'boolean', title: 'string', by: 'string', q: 'string' });
class ClubState extends Schema {}
defineTypes(ClubState, { players: { map: Player }, ball: Ball, music: Music });

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function cleanStr(v, n) { return String(v == null ? '' : v).slice(0, n); }

class ClubRoom extends Room {
  onCreate() {
    const st = new ClubState(); st.players = new MapSchema(); this.setState(st);
    this.state.ball = new Ball(); this.state.ball.x = 1300; this.state.ball.y = 760; this.state.ball.vx = 0; this.state.ball.vy = 0;
    this.state.music = new Music(); this.state.music.vid = ''; this.state.music.pos = 0; this.state.music.playing = false; this.state.music.title = ''; this.state.music.by = ''; this.state.music.q = '[]';
    this.maxClients = 60;
    this.admins = new Set();
    this.lastMove = {};
    this.kicked = new Set(); // sessions retirees par kickSession (pas de reconnexion pour elles)
    this.uids = {};          // sessionId -> identifiant stable du navigateur
    this.joinT = {};         // sessionId -> heure d'arrivee (pour duree de session)
    this.onMessage('hb', (c) => c.send('hb')); // battement de coeur: le client detecte un socket mort
    this.onMessage('diag', (c, m) => { // journal de bord du client, envoye a la reconnexion
      if (!m || !Array.isArray(m.l)) return;
      const p = this.state.players.get(c.sessionId);
      m.l.slice(0, 40).forEach(x => console.log('DIAG', c.sessionId, p ? p.name : '?', cleanStr(x, 150)));
    });
    this.setSimulationInterval((dt) => this.tick(dt / 1000), 66);

    this.onMessage('p', (c, m) => { // position + meta (meme forme que l'ancien client)
      const p = this.state.players.get(c.sessionId); if (!p || !m) return;
      const nx = +m.x, ny = +m.y; if (!isFinite(nx) || !isFinite(ny)) return;
      const t = Date.now(), lt = this.lastMove[c.sessionId] || t; this.lastMove[c.sessionId] = t;
      const d = Math.hypot(nx - p.x, ny - p.y), cap = MAX_SPEED * Math.max(0.05, (t - lt) / 1000) + 60;
      if (d > cap && d < 800) { const k = cap / d; p.x += (nx - p.x) * k; p.y += (ny - p.y) * k; }
      else { p.x = clamp(nx, 55, W - 55); p.y = clamp(ny, 55, H - 55); } // d>=800: teleport (porte, ecran, canape) accepte
      p.face = clamp(+m.f || 0, -4, 4);
      if (m.n !== undefined) { // paquet complet
        p.name = cleanStr(m.n, 14); p.color = cleanStr(m.c, 9);
        p.dance = clamp(m.d | 0, 0, 12); p.sit = m.s ? 1 : -1; p.drink = cleanStr(m.r, 4); // talk NON touche ici: il n'appartient qu'aux messages 'tk' (sinon le paquet complet des 3 s l'effacait)
      }
    });
    this.onMessage('tk', (c, m) => { const p = this.state.players.get(c.sessionId); if (p) p.talk = !!(m && m.on); this.broadcast('tk', { i: c.sessionId, on: p ? p.talk : false }, { except: c }); });
    this.onMessage('vs', (c, m) => { if (m && typeof m.t === 'string') this.broadcast('vs', Object.assign({}, m, { i: c.sessionId }), { except: c }); });
    this.onMessage('chat', (c, m) => { const p = this.state.players.get(c.sessionId); if (p && m) this.broadcast('chat', { i: c.sessionId, n: p.name, t: cleanStr(m.t, 140) }, { except: c }); });
    this.onMessage('em', (c, m) => { if (m) this.broadcast('em', { i: c.sessionId, e: cleanStr(m.e, 4) }, { except: c }); });
    this.onMessage('drink', (c, m) => { this.broadcast('drink', { i: c.sessionId, e: m && m.e ? cleanStr(m.e, 4) : '' }, { except: c }); });
    this.onMessage('fog', (c) => { this.broadcast('fog', { i: c.sessionId }, { except: c }); });
    this.onMessage('gl', (c, m) => { if (m) this.broadcast('gl', { i: c.sessionId, g: clamp(m.g | 0, 0, 20) }, { except: c }); });
    this.onMessage('rep', (c, m) => { if (m && m.t) this.broadcast('rep', { i: c.sessionId, t: cleanStr(m.t, 40), n: cleanStr(m.n, 14) }); });
    this.onMessage('adm', (c, m) => { if (m) this.broadcast('adm', Object.assign({}, m, { i: c.sessionId }), { except: c }); });
    this.onMessage('ask', (c) => { this.broadcast('ask', {}, { except: c }); }); // un nouveau demande l'etat de la regie
    this.onMessage('dk', (c, m) => { if (m) this.broadcast('dk', Object.assign({}, m, { i: c.sessionId }), { except: c }); });
    this.onMessage('dj', (c, m) => {
      const p = this.state.players.get(c.sessionId); if (!p) return;
      if (m && m.on) {
        if (!this.state.music.by) { this.state.music.by = c.sessionId; p.dj = true; p.q = false; }
        else c.send('djbusy', {});
      } else if (this.state.music.by === c.sessionId) { this.releaseDj(c.sessionId); }
    });
    this.onMessage('music', (c, m) => {
      if (this.state.music.by !== c.sessionId || !m) return;
      const v = typeof m.v === 'string' && /^[A-Za-z0-9_-]{11}$/.test(m.v) ? m.v : '';
      this.state.music.vid = v; this.state.music.title = cleanStr(m.t, 120);
      this.state.music.pos = clamp(+m.pos || 0, 0, 36000); this.state.music.playing = !!m.pl && !!v;
      this.state.music.q = cleanStr(typeof m.q === 'string' ? m.q : JSON.stringify(m.q || []), 800);
    });
    this.onMessage('kick', (c, m) => {
      const p = this.state.players.get(c.sessionId), b = this.state.ball;
      if (!p || !m) return;
      if (Math.hypot(p.x - b.x, p.y - b.y) > 60) return;
      b.vx = clamp(+m.vx || 0, -KICK_MAX, KICK_MAX); b.vy = clamp(+m.vy || 0, -KICK_MAX, KICK_MAX);
    });
  }
  kickSession(sid) {
    this.kicked.add(sid);
    this.releaseDj(sid);
    this.state.players.delete(sid);
    activeSessions.delete(sid);
    delete this.lastMove[sid]; delete this.uids[sid];
    for (const c of this.clients) { if (c.sessionId === sid) { try { c.leave(4001); } catch (e) {} } }
  }
  releaseDj(id) {
    const p = this.state.players.get(id); if (p) p.dj = false;
    if (this.state.music.by === id) { this.state.music.by = ''; this.state.music.playing = false; } // seul le depart du DJ coupe la musique
  }
  onJoin(client, options) {
    if (options && options.adm === true) { this.admins.add(client.sessionId); return; } // regie: connectee sans avatar ni compteur
    const p = new Player();
    p.x = BOUNCER.x; p.y = BOUNCER.y + 60; p.face = -Math.PI / 2;
    p.name = cleanStr(options && options.n, 14) || '?'; p.color = cleanStr(options && options.c, 9) || '#fff';
    p.dance = 0; p.sit = -1; p.dj = false; p.drink = ''; p.talk = false;
    p.q = true; p.qt = Date.now(); p.off = false;
    // anti-fantome: un meme NAVIGATEUR (uid) ne peut etre present qu'une fois. Deux joueurs
    // avec le meme pseudo ne s'ejectent plus l'un l'autre.
    const uid = cleanStr(options && options.u, 40);
    if (uid) { for (const sid of Object.keys(this.uids)) { if (this.uids[sid] === uid && sid !== client.sessionId) this.kickSession(sid); } }
    this.uids[client.sessionId] = uid;
    this.state.players.set(client.sessionId, p);
    activeSessions.add(client.sessionId);
    this.joinT[client.sessionId] = Date.now();
    console.log('JOIN', client.sessionId, p.name, '| en ligne:', this.state.players.size);
  }
  tick(dt) {
    // file du videur: le premier depuis >1,1 s entre
    let first = null;
    this.state.players.forEach((p, id) => { if (p.q && (!first || p.qt < first.qt)) first = p; });
    if (first && Date.now() - first.qt > 1100) {
      first.q = false; first.x = SPAWN.x + (Math.random() - 0.5) * 200; first.y = SPAWN.y; console.log("PASS-DOOR", first.name, Math.round(first.x), Math.round(first.y));
    }
    // ballon
    const b = this.state.ball;
    if (b.vx || b.vy) {
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.x < 55 || b.x > W - 55) { b.vx = -b.vx * 0.55; b.x = clamp(b.x, 55, W - 55); }
      if (b.y < 55 || b.y > H - 55) { b.vy = -b.vy * 0.55; b.y = clamp(b.y, 55, H - 55); }
      const fr = Math.pow(0.35, dt); b.vx *= fr; b.vy *= fr;
      if (Math.hypot(b.vx, b.vy) < 10) { b.vx = 0; b.vy = 0; }
    }
  }
  async onLeave(client, consented) {
    const id = client.sessionId;
    this.admins.delete(id);
    if (this.kicked.delete(id)) { console.log('KICK', id); return; } // deja nettoye par kickSession
    const p = this.state.players.get(id);
    const dur = Math.round((Date.now() - (this.joinT[id] || Date.now())) / 1000);
    console.log('LEAVE', id, p ? p.name : '?', consented ? '| depart volontaire' : '| COUPURE', '| apres', dur + 's');
    if (!consented && p) { // coupure reseau: 45 s pour revenir (meme sessionId, meme place, pas de file)
      p.off = true; // les clients masquent l'avatar et coupent sa voix pendant l'absence
      try {
        const nc = await this.allowReconnection(client, 45);
        const q = this.state.players.get(id);
        if (!q) { try { nc.leave(4001); } catch (e) {} return; } // vire pendant l'absence
        q.off = false;
        console.log('REJOIN', id, q.name, '| coupure de', dur + 's effacee');
        return;
      } catch (e) { console.log('GONE', id, p.name, '| pas revenu en 45s'); /* delai depasse */ }
    }
    this.releaseDj(id);
    this.state.players.delete(id);
    activeSessions.delete(id);
    delete this.lastMove[id]; delete this.uids[id]; delete this.joinT[id];
  }
}

const app = express();
app.get('/healthz', (req, res) => res.json({ ok: true }));
// Jeton LiveKit pour la voix de proximite. Reserve aux joueurs connectes au club.
// Cles dans les env Render (LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET) ; 503 tant que non configure.
app.get('/lk-token', async (req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  const key = process.env.LIVEKIT_API_KEY, sec = process.env.LIVEKIT_API_SECRET;
  if (!key || !sec || !process.env.LIVEKIT_URL) return res.status(503).json({ error: 'voix pas encore configuree' });
  const id = String(req.query.id || ''), name = (String(req.query.name || 'clubber').slice(0, 24) || 'clubber');
  if (!activeSessions.has(id)) return res.status(403).json({ error: 'session inconnue' });
  try {
    const at = new AccessToken(key, sec, { identity: id, name: name, ttl: '2h' });
    at.addGrant({ roomJoin: true, room: 'vuclub-beta2', canPublish: true, canSubscribe: true });
    res.json({ token: await at.toJwt(), url: process.env.LIVEKIT_URL });
  } catch (e) { res.status(500).json({ error: 'token failed' }); }
});
const srv = http.createServer(app);
const { WebSocketTransport } = require('@colyseus/ws-transport'); // installe avec colyseus
const game = new Server({ transport: new WebSocketTransport({ server: srv, pingInterval: 5000, pingMaxRetries: 4 }) });
game.define('club', ClubRoom);
const port = process.env.PORT || 2567;
srv.listen(port, () => console.log('VUclub beta2 server v62 on :' + port));

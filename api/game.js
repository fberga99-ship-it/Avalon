const crypto = require('crypto');
const EVIL = {5:2,6:2,7:3,8:3,9:3,10:4};
const SIZE = {5:[2,3,2,3,3],6:[2,3,4,3,4],7:[2,3,3,4,4],8:[3,4,4,5,5],9:[3,4,4,5,5],10:[3,4,4,5,5]};
const ROLES = {merlino:['Merlino','🧙',0],assassino:['Assassino','🗡️',1],servo:['Servitore di Artù','🛡️',0],
  seguace:['Servitore di Mordred','🐍',1],percival:['Percival','🏹',0],morgana:['Morgana','🔮',1],
  mordred:['Mordred','👑',1],oberon:['Oberon','🌑',1]};
const evil = p => ROLES[p.role][2] === 1;
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const fail = m => { throw new Error(m); };
const say = (r, t) => { r.text = t; r.n++; };
const need = r => r.quest === 3 && r.players.length >= 7 ? 2 : 1;

function propose(r) {
  r.phase = 'team'; r.team = []; r.votes = {}; r.cards = {}; r.deadline = Date.now() + 180000;
  say(r, `Missione ${r.quest + 1}. ${r.players[r.leader].name} è il capo: scelga ${SIZE[r.players.length][r.quest]} cavalieri. La discussione è aperta.`);
}
function end(r, evilWins, why) { r.phase = 'end'; say(r, `${why} Vince il ${evilWins ? 'Male' : 'Bene'}.`); }

function start(r) {
  const n = r.players.length;
  if (n < 5 || n > 10) fail('Servono da 5 a 10 giocatori');
  const bad = ['assassino', ...['morgana','mordred','oberon'].filter(x => r.opt[x])];
  if (bad.length > EVIL[n]) fail(`Con ${n} giocatori i malvagi sono ${EVIL[n]}: togli un ruolo`);
  while (bad.length < EVIL[n]) bad.push('seguace');
  const good = ['merlino', ...(r.opt.percival ? ['percival'] : [])];
  while (good.length < n - EVIL[n]) good.push('servo');
  const deck = shuffle([...good, ...bad]);
  r.players.forEach((p, i) => { p.role = deck[i]; p.ready = false; });
  Object.assign(r, {phase:'roles', quest:0, results:[], rejects:0, leader:crypto.randomInt(n), last:null});
  say(r, 'I ruoli sono stati assegnati. Guardate il vostro in segreto, poi premete Pronto.');
}

function act(r, me, a) {
  const host = r.players[0] === me, i = r.players.indexOf(me), n = r.players.length;
  const must = c => c || fail('Azione non consentita');
  if (a.type === 'opt') { must(host && r.phase === 'lobby' && ['percival','morgana','mordred','oberon'].includes(a.role)); r.opt[a.role] = !r.opt[a.role]; }
  else if (a.type === 'start') { must(host && r.phase === 'lobby'); start(r); }
  else if (a.type === 'ready') { must(r.phase === 'roles'); me.ready = true; if (r.players.every(p => p.ready)) propose(r); }
  else if (a.type === 'pick') {
    must(r.phase === 'team' && i === r.leader && r.players[a.i]);
    const k = r.team.indexOf(a.i);
    if (k >= 0) r.team.splice(k, 1); else if (r.team.length < SIZE[n][r.quest]) r.team.push(a.i);
  }
  else if (a.type === 'openVote') { must(host && r.phase === 'team' && r.team.length === SIZE[n][r.quest]); r.phase = 'vote'; say(r, 'Votate la squadra.'); }
  else if (a.type === 'vote') {
    must(r.phase === 'vote' && !(i in r.votes)); r.votes[i] = !!a.yes;
    if (Object.keys(r.votes).length === n) {
      const yes = Object.values(r.votes).filter(Boolean).length;
      r.ok = yes * 2 > n; r.phase = 'voted';
      r.rejects = r.ok ? 0 : r.rejects + 1;
      say(r, r.ok ? 'La squadra è approvata.' : `Squadra respinta. Rifiuti consecutivi: ${r.rejects}.`);
    }
  }
  else if (a.type === 'card') {
    must(r.phase === 'quest' && r.team.includes(i) && !(i in r.cards) && (a.ok || evil(me))); r.cards[i] = !!a.ok;
    if (Object.keys(r.cards).length === r.team.length) {
      const f = Object.values(r.cards).filter(x => !x).length, ok = f < need(r);
      r.results.push(ok); r.cards = {}; r.phase = 'result';
      say(r, `Missione ${ok ? 'riuscita' : 'fallita'}. Carte fallimento: ${f}.`);
    }
  }
  else if (a.type === 'next') {
    must(host);
    if (r.phase === 'voted') {
      if (r.ok) { r.phase = 'quest'; say(r, 'La squadra parte. Solo i suoi membri scelgano la carta.'); }
      else if (r.rejects >= 5) end(r, true, 'Cinque squadre respinte.');
      else { r.leader = (r.leader + 1) % n; propose(r); }
    } else if (r.phase === 'result') {
      r.leader = (r.leader + 1) % n;
      if (r.results.filter(x => !x).length >= 3) end(r, true, 'Tre missioni fallite.');
      else if (r.results.filter(Boolean).length >= 3) { r.phase = 'assassin'; say(r, 'Il Male si consulti. L\'Assassino indichi Merlino.'); }
      else { r.quest++; propose(r); }
    } else must(false);
  }
  else if (a.type === 'kill') {
    const t = r.players[a.i]; must(r.phase === 'assassin' && me.role === 'assassino' && t && !evil(t));
    const hit = t.role === 'merlino'; end(r, hit, hit ? `${t.name} era Merlino.` : `${t.name} non era Merlino.`);
  }
  else if (a.type === 'again') { must(host && r.phase === 'end'); r.phase = 'lobby'; r.players.forEach(p => delete p.role); say(r, 'Di nuovo nella sala.'); }
  else must(false);
}

function knows(r, me) {
  const who = f => r.players.filter(p => p !== me && f(p)).map(p => p.name);
  if (me.role === 'merlino') return ['Vedi come malvagi', who(p => evil(p) && p.role !== 'mordred')];
  if (me.role === 'percival') return ['Merlino è tra', who(p => ['merlino','morgana'].includes(p.role)).sort()];
  if (me.role === 'oberon') return ['Non conosci gli altri malvagi', []];
  if (evil(me)) return ['I tuoi compagni', who(p => evil(p) && p.role !== 'oberon')];
  return ['Non hai informazioni', []];
}

function view(r, me) {
  const i = r.players.indexOf(me), show = ['voted','quest','result'].includes(r.phase);
  if (me.role && me.seen !== me.role + r.phase) { me.info = knows(r, me); me.seen = me.role + r.phase; }
  return {code:r.code, phase:r.phase, text:r.text, n:r.n, me:i, host:i === 0, opt:r.opt,
    leader:r.leader, team:r.team || [], results:r.results || [], rejects:r.rejects,
    size:SIZE[r.players.length]?.[r.quest], sizes:SIZE[r.players.length],
    left:Math.max(0, Math.round(((r.deadline || 0) - Date.now()) / 1000)),
    voted: r.votes && i in r.votes, played: r.cards && i in r.cards,
    votes: show ? r.votes : null,
    role: me.role && {id:me.role, name:ROLES[me.role][0], icon:ROLES[me.role][1], evil:evil(me), info:me.info},
    players: r.players.map(p => ({name:p.name, ready:p.ready,
      reveal: r.phase === 'end' ? ROLES[p.role][1] + ' ' + ROLES[p.role][0] : null}))};
}

function handle(url, b, rooms) {
  if (url === '/join') {
    const name = String(b.name || '').trim().slice(0, 14) || fail('Scrivi il tuo nome');
    let r = rooms[b.code];
    if (b.code === null) {
      let c; do c = Array.from({length:4}, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[crypto.randomInt(24)]).join(''); while (rooms[c]);
      r = rooms[c] = {code:c, players:[], opt:{}, phase:'lobby', n:0, text:''};
    }
    if (!r) fail('Stanza non trovata');
    if (r.phase !== 'lobby' || r.players.length >= 10) fail('La stanza è chiusa o piena');
    if (r.players.some(p => p.name.toLowerCase() === name.toLowerCase())) fail('Nome già usato');
    const id = crypto.randomUUID(); r.players.push({id, name});
    return {id, code:r.code};
  }
  const r = rooms[b.code], me = r?.players.find(p => p.id === b.id);
  if (!me) fail('Stanza scaduta');
  if (url === '/a') { act(r, me, b); return {}; }
  return view(r, me);
}


// Archivio: Upstash Redis via REST
const env = k => process.env['KV_REST_API_' + k] || process.env['UPSTASH_REDIS_REST_' + k];
async function redis(...cmd) {
  const res = await fetch(env('URL'), {method:'POST', headers:{authorization:'Bearer ' + env('TOKEN')}, body:JSON.stringify(cmd)});
  const d = await res.json(); if (d.error) throw new Error(d.error); return d.result;
}
module.exports = async (req, res) => {
  let lock;
  try {
    const q = Object.fromEntries(new URL(req.url, 'http://x').searchParams), url = '/' + q.u;
    const b = req.method === 'POST' ? (typeof req.body === 'string' ? JSON.parse(req.body) : req.body) : q;
    const rooms = {}, code = /^[A-Z]{4}$/.test(b.code) ? b.code : null;
    if (code) {
      if (req.method === 'POST') { // un'azione alla volta per stanza
        for (let t = 0; t < 40 && !lock; t++) {
          if (await redis('SET', 'lock:' + code, '1', 'NX', 'PX', 5000)) lock = 'lock:' + code;
          else await new Promise(ok => setTimeout(ok, 100));
        }
        if (!lock) fail('Riprova tra un momento');
      }
      const saved = await redis('GET', 'room:' + code); if (saved) rooms[code] = JSON.parse(saved);
    }
    const out = handle(url, b, rooms);
    if (req.method === 'POST') { const k = out.code || code; await redis('SET', 'room:' + k, JSON.stringify(rooms[k]), 'EX', 21600); }
    res.end(JSON.stringify(out));
  } catch (e) { res.end(JSON.stringify({error:e.message})); }
  finally { if (lock) await redis('DEL', lock); }
};

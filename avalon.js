// Avalon dal vivo. Avvio: node avalon.js  (nessuna dipendenza)
const http = require('http'), crypto = require('crypto'), os = require('os');
const rooms = {};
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
  if (me.role === 'percival') return ['Merlino è tra', shuffle(who(p => ['merlino','morgana'].includes(p.role)))];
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

const PAGE = `<!doctype html><html lang="it"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Avalon</title><style>
:root{--bg:#14213d;--ink:#f1ead6;--gold:#c9a24b;--red:#a23b3b;--blue:#3d6fa8}
*{box-sizing:border-box;margin:0}html,body{height:100%}
body{background:var(--bg);color:var(--ink);font:16px Georgia,serif;display:flex;flex-direction:column;gap:8px;height:100dvh;padding:max(10px,env(safe-area-inset-top)) 12px max(10px,env(safe-area-inset-bottom));max-width:480px;margin:auto}
header{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--gold);padding-bottom:6px}
h1{font-size:20px;letter-spacing:2px;color:var(--gold);font-weight:400}
#main{flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:8px}
button,input{font:inherit;color:var(--ink);background:none;border:1px solid var(--gold);border-radius:2px;padding:9px;min-height:40px}
button:disabled{opacity:.35}.on{background:var(--gold);color:var(--bg)}
.g{display:grid;grid-template-columns:1fr 1fr;gap:6px}.c{text-align:center}
.q{display:flex;justify-content:space-around}.q b{width:38px;height:38px;border:1px solid var(--gold);border-radius:50%;display:grid;place-items:center;font-weight:400}
.w{background:var(--blue)}.l{background:var(--red)}.card{min-height:100px;font-size:18px}.ic{font-size:40px}
</style><header><h1>Avalon</h1><button id="snd">🔇 Voce</button></header><div id="main"></div>
<script>
const $=s=>document.querySelector(s),esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
let S,id=localStorage.avId||'',code=localStorage.avCode||'',voice=false,spoken=0,open=false,last='',flip=false,phase='';
function speak(){if(!voice||!S)return;speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(S.text);u.lang='it-IT';speechSynthesis.speak(u)}
$('#snd').onclick=()=>{voice=!voice;$('#snd').textContent=voice?'🔊 Voce':'🔇 Voce';voice?speak():speechSynthesis.cancel()};
async function post(url,body){const res=await fetch(url,{method:'POST',body:JSON.stringify(body)});const d=await res.json();if(d.error)alert(d.error);return d}
async function go(type,x){await post('/a',{code,id,type,...x});poll()}
async function enter(make){const name=$('#nm').value,c=$('#cd').value.toUpperCase();const d=await post('/join',{name,code:make?null:c});if(d.id){id=localStorage.avId=d.id;code=localStorage.avCode=d.code;poll()}}
function leave(){id=code='';delete localStorage.avId;delete localStorage.avCode;S=null;last='';home()}
function home(){$('#main').innerHTML='<p class="c ic">⚔️</p><input id="nm" maxlength="14" placeholder="Il tuo nome"><button onclick="enter(true)">Crea una stanza</button><input id="cd" maxlength="4" placeholder="Codice stanza"><button onclick="enter()">Entra nella stanza</button>'}
const btn=(label,call,extra='')=>'<button onclick="'+call+'" '+extra+'>'+label+'</button>';
function draw(){const P=S.players,f=S.phase;let h='';
 if(f==='lobby'){h+='<p class="c">Stanza <b class="ic">'+S.code+'</b></p><div class="g">'+P.map(p=>'<span>⚜️ '+esc(p.name)+'</span>').join('')+'</div><p>Base: 🧙 Merlino, 🗡️ Assassino, 🛡️ servitori, 🐍 seguaci</p><div class="g">'+
  [['percival','🏹 Percival'],['morgana','🔮 Morgana'],['mordred','👑 Mordred'],['oberon','🌑 Oberon']].map(([k,l])=>btn(l,"go('opt',{role:'"+k+"'})",(S.opt[k]?'class="on" ':'')+(S.host?'':'disabled'))).join('')+'</div>'+(S.host?btn('Inizia la partita',"go('start')"):'')+btn('Esci da questo telefono','leave()')}
 else{
  h+='<div class="q">'+S.sizes.map((s,i)=>'<b class="'+(S.results[i]===true?'w':S.results[i]===false?'l':'')+'">'+s+(i===3&&P.length>=7?'*':'')+'</b>').join('')+'</div><p class="c">'+esc(S.text)+'</p><p class="c">Rifiuti '+S.rejects+'/5 <span id="t"></span></p>';
  const r=S.role;
  h+=btn(open?r.icon+' '+r.name+' ('+(r.evil?'Male':'Bene')+')<br>'+r.info[0]+(r.info[1].length?': '+r.info[1].map(esc).join(', '):''):'👁️ Mostra il mio ruolo','open=!open;draw()');
  const pick=f==='team'&&S.me===S.leader,kill=f==='assassin'&&r.id==='assassino';
  h+='<div class="g">'+P.map((p,i)=>btn((i===S.leader?'👑 ':'')+(S.team.includes(i)?'⚔️ ':'')+esc(p.name)+(S.votes?(S.votes[i]?' 👍':' 👎'):'')+(p.reveal?'<br>'+p.reveal:''),pick?"go('pick',{i:"+i+"})":kill?"go('kill',{i:"+i+"})":'',(S.team.includes(i)?'class="on" ':'')+(pick||kill?'':'style="pointer-events:none"'))).join('')+'</div>';
  if(f==='roles')h+=btn(P[S.me].ready?'In attesa degli altri':'Pronto',"go('ready')");
  if(f==='team'&&S.host)h+=btn('Procedi al voto',"go('openVote')",S.team.length===S.size?'':'disabled');
  if(f==='vote')h+=S.voted?'<p class="c">Voto registrato</p>':'<div class="g">'+btn('👍 Approvo',"go('vote',{yes:true})")+btn('👎 Rifiuto',"go('vote',{yes:false})")+'</div>';
  if(f==='quest'&&S.team.includes(S.me)){const c=[btn('🏆<br>Successo',"go('card',{ok:true})",'class="card w"'),btn('💀<br>Fallimento',"go('card',{ok:false})",'class="card l" '+(r.evil?'':'disabled'))];if(flip)c.reverse();h+=S.played?'<p class="c">Carta consegnata</p>':'<div class="g">'+c.join('')+'</div>'}
  if(S.host&&(f==='voted'||f==='result'))h+=btn('Continua',"go('next')");
  if(S.host&&f==='end')h+=btn('Nuova partita',"go('again')");
 }
 $('#main').innerHTML=h;tick()}
function tick(){const t=$('#t');if(t&&S&&S.phase==='team')t.textContent='⏳ '+Math.floor(S.left/60)+':'+String(S.left%60).padStart(2,'0')}
async function poll(){if(!id)return;const d=await(await fetch('/s?code='+code+'&id='+id)).json();if(d.error)return leave();S=d;
 if(d.phase!==phase){phase=d.phase;open=false;flip=Math.random()<.5}
 const k=JSON.stringify({...d,left:0});if(k!==last){last=k;draw()}else tick();
 if(d.n!==spoken){spoken=d.n;speak()}}
id?poll():home();setInterval(()=>poll().catch(()=>{}),1000);
</script></html>`;

function handle(url, b) {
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

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/') { res.setHeader('content-type', 'text/html; charset=utf-8'); return res.end(PAGE); }
  let body = '';
  req.on('data', d => { body += d; if (body.length > 2000) req.destroy(); });
  req.on('end', () => {
    res.setHeader('content-type', 'application/json');
    try { res.end(JSON.stringify(handle(u.pathname, req.method === 'POST' ? JSON.parse(body) : Object.fromEntries(u.searchParams)))); }
    catch (e) { res.end(JSON.stringify({error: e.message})); }
  });
}).listen(process.env.PORT || 3000, () => {
  Object.values(os.networkInterfaces()).flat().filter(x => x.family === 'IPv4' && !x.internal)
    .forEach(x => console.log(`Apri sui telefoni: http://${x.address}:${process.env.PORT || 3000}`));
});

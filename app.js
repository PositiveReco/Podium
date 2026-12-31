'use strict';

/* ---------- Données ---------- */
const KEY = 'podium-v1';
const AVATARS = ['🦊', '🐼', '🦁', '🐸', '🐙', '🦄', '🐯', '🐨', '🐵', '🐷', '🦉', '🐢', '🦈', '🐝', '🐲', '🦖', '🐧', '🐰', '🐺', '🦩'];
const COLORS = ['#ffd0b5', '#c9e4ff', '#ffe58a', '#c6efb4', '#ffc9dc', '#dcd0ff', '#b5efe4', '#f3d3a8', '#d5dee6', '#ffb9ab'];
const EVENTS = [['Pétanque', '🥎'], ['Fléchettes', '🎯'], ['Mölkky', '🌲'], ['Palet', '🥏'], ['Ping-pong', '🏓'], ['Baby-foot', '⚽'], ['Bowling', '🎳'],
  ['Quiz', '🧠'], ['Jeu vidéo', '🎮'], ['Cartes', '🃏'], ['Course', '🏃'], ['Billard', '🎱'], ['Badminton', '🏸'], ['Blind test', '🎵']];
const EMOJIS = [...new Set(EVENTS.map(e => e[1]).concat('🏀', '🏐', '🎲', '🏊', '🚴', '🍕', '💪', '⭐'))];
const PRESETS = [['Classique', [3, 2, 1, 0]], ['Tout le monde marque', [5, 3, 2, 1]], ['Grand prix', [10, 6, 4, 1]], ['Le gagnant rafle tout', [1, 0, 0, 0]]];
const MEDALS = ['🥇', '🥈', '🥉'];

const blank = () => ({ view: 'home', draft: null, active: null, history: [], openId: null });
let S = load();
let party = false;

function load() {
  try { return Object.assign(blank(), JSON.parse(localStorage.getItem(KEY)) || {}); } catch { return blank(); }
}
let warned = false;
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); }
  catch { if (!warned) { warned = true; toast('Attention : cet appareil refuse la sauvegarde.'); } }
}

const $ = s => document.querySelector(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.min(b, Math.max(a, Math.round(Number(v) || 0)));
const plural = (n, w) => `${n} ${w}${n > 1 ? 's' : ''}`;
const fmtDate = d => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const nth = r => r === 1 ? '1er' : r + 'e';

/* ---------- Calcul des points ---------- */
// Une manche = { ids: participants, g: [[ids arrivés 1ers], [suivants], ...] }
const evPoints = (t, e) => e.points || t.points;
const rankOf = (groups, id) => {
  let r = 1;
  for (const g of groups) { if (g.includes(id)) return r; r += g.length; }
  return 0;
};
const placed = groups => groups.reduce((n, g) => n + g.length, 0);
// S'il ne reste qu'un joueur, sa place est évidente.
function complete(groups, ids) {
  const left = ids.filter(id => !rankOf(groups, id));
  return groups.length && left.length === 1 && placed(groups) < 3 ? [...groups, left] : groups;
}
const pointsFor = (pts, rank) => rank >= 1 && rank <= 3 ? pts[rank - 1] : pts[3];

// Mode « épreuve » : les points tombent à la fin de l'épreuve, selon les manches gagnées.
const byEvent = t => t.mode === 'event';
// Classement « médailles » : l'or d'abord, puis l'argent, puis le bronze. Les points sont ignorés.
const byMedals = t => t.rank === 'medals';
const medalText = m => m.map((n, i) => MEDALS[i] + '\u00a0' + n).join('  ');
const score = (t, r) => byMedals(t) ? medalText(r.m) : `${r.pts} pts`;
const gain = (t, e, rank) => byMedals(t) ? '' : ` +${pointsFor(evPoints(t, e), rank)}`;
const cmpMedals = (a, b) => b.m[0] - a.m[0] || b.m[1] - a.m[1] || b.m[2] - a.m[2];
function setRanks(rows, cmp) {
  rows.sort(cmp);
  rows.forEach((r, i) => { r.rank = i && !cmp(rows[i - 1], r) ? rows[i - 1].rank : i + 1; });
  return rows;
}
function countMedals(e, by) {
  for (const res of e.results) if (res) for (const id of res.ids) {
    const row = by[id] ||= { id, m: [0, 0, 0] }, rank = rankOf(res.g, id);
    if (rank >= 1 && rank <= 3) row.m[rank - 1]++;
  }
  return by;
}
// Classement d'une épreuve : manches gagnées, puis 2es et 3es places. Sans aucune place, on est dans « les autres ».
const eventRanks = e => setRanks(Object.values(countMedals(e, {})), cmpMedals).map(r => ({ ...r, rank: r.m.some(Boolean) ? r.rank : 0 }));
// Une épreuve inachevée ne compte que si le tournoi est terminé.
const counts = (t, e) => e.results.some(Boolean) && (!byEvent(t) || !!t.end || e.results.every(Boolean));
const scored = t => t.events.some(e => counts(t, e));

function standings(t) {
  const rows = t.players.map(p => ({ p, pts: 0, m: [0, 0, 0], w: 0 }));
  const by = Object.fromEntries(rows.map(r => [r.p.id, r]));
  for (const e of t.events) {
    if (!counts(t, e)) continue;
    const list = byEvent(t) ? eventRanks(e) : e.results.filter(Boolean).flatMap(res => res.ids.map(id => ({ id, rank: rankOf(res.g, id) })));
    for (const { id, rank, m } of list) {
      by[id].pts += pointsFor(evPoints(t, e), rank);
      if (rank >= 1 && rank <= 3) by[id].m[rank - 1]++;
      if (m) by[id].w += m[0];
    }
  }
  return setRanks(rows, (a, b) => (byMedals(t) ? 0 : b.pts - a.pts) || cmpMedals(a, b) || b.w - a.w);
}
const total = t => t.events.reduce((n, e) => n + e.results.length, 0);
const done = t => t.events.reduce((n, e) => n + e.results.filter(Boolean).length, 0);
const idsFor = (t, e) => e.only || t.players.map(p => p.id);
const winners = t => standings(t).filter(r => r.rank === 1).map(r => r.p);

/* ---------- Ordre de jeu ---------- */
// Qui a gagné l'épreuve : le plus de points marqués, ou le plus de manches gagnées selon les règles.
function eventBest(t, e) {
  let rows = eventRanks(e);
  if (!byEvent(t) && !byMedals(t)) {
    const sum = id => e.results.reduce((n, res) => n + (res?.ids.includes(id) ? pointsFor(evPoints(t, e), rankOf(res.g, id)) : 0), 0);
    rows = setRanks(rows.map(r => ({ ...r, pts: sum(r.id) })), (a, b) => b.pts - a.pts || cmpMedals(a, b));
    return rows.filter(r => r.rank === 1).map(r => r.id);
  }
  return rows.filter(r => r.rank === 1).map(r => r.id);
}
// Le gagnant de la manche (ou de l'épreuve) précédente commence, puis on suit le classement général.
// À égalité : manches gagnées dans l'épreuve, puis arrivée de la dernière manche, puis ordre de départ.
function playOrder(t, ei, r) {
  const e = t.events[ei], start = [...new Set([...(t.order || []), ...t.players.map(p => p.id)])];
  const played = t.events.flatMap((x, i) => x.results.map((res, j) => ({ e: i, r: j, res }))).filter(x => x.res && !(x.e === ei && x.r === r));
  const latest = list => list.reduce((a, b) => !a || (b.res.at || 0) >= (a.res.at || 0) ? b : a, null);
  const same = latest(played.filter(x => x.e === ei)), prev = same || latest(played);
  const ids = [...idsFor(t, e)], pos = id => start.indexOf(id);
  if (!prev) return { ids: ids.sort((a, b) => pos(a) - pos(b)), why: t.order ? 'tirage au sort' : 'ordre d\'inscription', first: true };
  const best = same ? prev.res.g[0] : eventBest(t, t.events[prev.e]);
  const gen = Object.fromEntries(standings(t).map(x => [x.p.id, x.rank])), won = byEvent(t) ? countMedals(e, {}) : {};
  const wins = id => won[id]?.m[0] || 0, last = id => rankOf(prev.res.g, id) || 99;
  ids.sort((a, b) => best.includes(b) - best.includes(a) || gen[a] - gen[b] || wins(b) - wins(a) || last(a) - last(b) || pos(a) - pos(b));
  return { ids, why: !best.includes(ids[0]) ? 'en tête du classement' : same ? 'a gagné la manche précédente' : 'a gagné l\'épreuve précédente' };
}
function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

function goRound(t, e, r) {
  const res = t.events[e].results[r];
  t.cur = { e, r, g: res ? structuredClone(res.g) : [], tie: false };
}
function nextRound(t) {
  // On continue après la manche courante, puis on revient aux manches sautées.
  const all = t.events.flatMap((e, i) => e.results.map((res, r) => ({ e: i, r, res })));
  const here = all.findIndex(x => t.cur && x.e === t.cur.e && x.r === t.cur.r);
  const n = [...all.slice(here + 1), ...all.slice(0, here + 1)].find(x => !x.res);
  if (n) goRound(t, n.e, n.r); else t.cur = null;
}

/* ---------- Briques d'affichage ---------- */
const btn = (act, label, cls = '', data = '') => `<button type="button" class="btn ${cls}" data-act="${act}" ${data}>${label}</button>`;
const avatar = p => `<span class="avatar" style="--c:${esc(p.color)}">${esc(p.emoji)}</span>`;
const header = (title, back = 'home', extra = '') => `<header class="top"><button class="icon" data-act="${back}" aria-label="Retour">←</button><h1>${title}</h1>${extra}</header>`;
const names = ps => ps.map(p => esc(p.name)).join(' et ');

function rankList(t) {
  const any = scored(t);
  return `<ol class="rank ${byMedals(t) ? 'medals' : ''}">${standings(t).map(r => `<li class="${any && r.rank < 4 ? 'r' + r.rank : ''}">
    <span class="pos">${any ? r.rank : '–'}</span>${avatar(r.p)}
    <span class="grow"><span class="name">${esc(r.p.name)}</span><br><span class="soft num"><span class="m">${medalText(r.m)}</span>${byEvent(t) ? `<br>${plural(r.w, 'manche')} gagnée${r.w > 1 ? 's' : ''}` : ''}</span></span>
    ${byMedals(t) ? '' : `<span class="p num">${r.pts}<br><small>pts</small></span>`}</li>`).join('')}</ol>`;
}

/* ---------- Écrans ---------- */
const V = {};

V.home = () => {
  const t = S.active;
  return `<div class="hero"><img src="icon-192.png" alt=""><h1>Podium</h1><p>Viens faire un tour vers les étoiles</p></div>
  ${t ? `<section class="card"><p class="soft">Tournoi en cours</p><h2 class="name">${esc(t.name)}</h2>
    <div class="progress"><i style="width:${total(t) ? done(t) / total(t) * 100 : 0}%"></i></div>
    <p class="soft num">${done(t)} manche${done(t) > 1 ? 's jouées' : ' jouée'} sur ${total(t)}${scored(t) ? ` · en tête : ${names(winners(t))}` : ''}</p>
    ${btn('resume', '▶ Reprendre le tournoi', 'go')}</section>` : ''}
  <section class="card">
    ${btn('new', S.draft ? '✏️ Continuer la création' : '＋ Nouveau tournoi', t ? '' : 'go')}
    ${btn('history', `🏆 Historique${S.history.length ? ` (${S.history.length})` : ''}`)}
    ${standalone() ? '' : btn('install', '📲 Installer sur cet appareil')}
  </section>`;
};

const STEPS = ['Joueurs', 'Épreuves', 'Règles'];
const choice = (act, now, list) => `<div class="modes">${list.map(([k, l, x]) => `<button data-act="${act}" data-m="${k}" aria-pressed="${now === k}"><b>${l}</b><span class="soft">${x}</span></button>`).join('')}</div>`;
function pointFields(pts, key) {
  return `<div class="pts">${['🥇 1er', '🥈 2e', '🥉 3e', '👏 Les autres'].map((l, i) => `<div class="row"><span>${l}</span>
    <span class="stepper"><button data-act="pt" data-k="${key}" data-i="${i}" data-d="-1" aria-label="Moins de points, ${l}">−</button>
    <input type="number" inputmode="numeric" min="0" max="999" value="${esc(pts[i])}" data-in="pt" data-k="${key}" data-i="${i}" aria-label="Points, ${l}">
    <button data-act="pt" data-k="${key}" data-i="${i}" data-d="1" aria-label="Plus de points, ${l}">+</button></span></div>`).join('')}</div>`;
}

V.setup = () => {
  const d = S.draft;
  let body;
  if (d.step === 0) {
    const used = new Set(d.players.map(p => p.name.toLowerCase()));
    const known = [...new Map(S.history.flatMap(t => t.players).map(p => [p.name.toLowerCase(), p.name])).entries()].filter(([k]) => !used.has(k)).slice(0, 12);
    body = `<label>Nom du tournoi<input data-in="tname" maxlength="50" value="${esc(d.name)}" placeholder="Ex. : Olympiades du jardin"></label>
      <h2>Qui joue ?</h2>
      <form class="addform" data-form="player"><input name="v" maxlength="60" placeholder="Prénom ou équipe" autocomplete="off" enterkeyhint="done" aria-label="Nom du joueur"><button class="btn dark">Ajouter</button></form>
      ${known.length ? `<div class="chips">${known.map(([, n]) => `<button class="chip" data-act="known" data-n="${esc(n)}">+ ${esc(n)}</button>`).join('')}</div>` : ''}
      ${d.players.length ? `<ul class="list">${d.players.map((p, i) => `<li class="line row"><button data-act="face" data-i="${i}" aria-label="Changer l'avatar de ${esc(p.name)}">${avatar(p)}</button><span class="grow name">${esc(p.name)}</span><button class="icon" data-act="delplayer" data-i="${i}" aria-label="Retirer ${esc(p.name)}">✕</button></li>`).join('')}</ul>
      <p class="soft">Touchez un avatar pour en changer.</p>` : '<p class="soft">Ajoutez au moins 2 joueurs. Vous pouvez en saisir plusieurs d\'un coup, séparés par des virgules.</p>'}`;
  } else if (d.step === 1) {
    const used = new Set(d.events.map(e => e.name));
    body = `<h2>Quelles épreuves ?</h2>
      <form class="addform" data-form="event"><input name="v" maxlength="40" placeholder="Nom de l'épreuve" autocomplete="off" enterkeyhint="done" aria-label="Nom de l'épreuve"><button class="btn dark">Ajouter</button></form>
      <div class="chips">${EVENTS.filter(e => !used.has(e[0])).map(e => `<button class="chip" data-act="addevent" data-n="${e[0]}">${e[1]} ${e[0]}</button>`).join('')}</div>
      <ul class="list">${d.events.map((e, i) => `<li class="line event"><div class="row"><button class="avatar" style="--c:#fff" data-act="evface" data-i="${i}" aria-label="Changer l'image de ${esc(e.name)}">${esc(e.emoji)}</button><span class="grow name">${esc(e.name)}</span><button class="icon" style="background:#fff" data-act="delevent" data-i="${i}" aria-label="Retirer ${esc(e.name)}">✕</button></div>
        <div class="row wrap"><span class="grow">Manches</span><span class="stepper"><button data-act="rounds" data-i="${i}" data-d="-1" aria-label="Une manche de moins">−</button><b class="num">${e.rounds}</b><button data-act="rounds" data-i="${i}" data-d="1" aria-label="Une manche de plus">+</button></span></div>
        ${byMedals(d) ? '' : `<button class="link" style="justify-self:start" data-act="special" data-i="${i}">${e.points ? 'Revenir aux points communs' : 'Points spéciaux pour cette épreuve'}</button>
        ${e.points ? pointFields(e.points, i) : ''}`}</li>`).join('')}</ul>`;
  } else {
    const ev = byEvent(d), med = byMedals(d);
    const tie = ev ? 'À égalité de manches gagnées dans une épreuve, les 2es puis les 3es places départagent, si vous les notez. Sinon, les ex æquo reçoivent la même récompense.'
      : med ? 'Une médaille d\'or vaut toujours plus que n\'importe quel nombre de médailles d\'argent.'
      : 'En cas d\'égalité au classement, on départage au nombre de victoires, puis de 2es et de 3es places.';
    body = `<h2>Quel classement ?</h2>
      ${choice('ranking', med ? 'medals' : 'points', [['points', '🔢 Aux points', 'Celui qui a le plus de points gagne.'], ['medals', '🏅 Aux médailles', 'Comme aux Jeux olympiques : on compte l\'or, puis l\'argent, puis le bronze.']])}
      <h2>Quand gagne‑t‑on ${med ? 'une médaille' : 'des points'} ?</h2>
      ${choice('mode', ev ? 'event' : 'round', [['round', '🎲 À chaque manche', `Le 1er, le 2e et le 3e de chaque manche gagnent ${med ? 'une médaille' : 'des points'}.`], ['event', '🏁 À la fin de l\'épreuve', `On note qui gagne chaque manche. Celui qui en gagne le plus remporte l'épreuve et ${med ? 'la médaille d\'or' : 'ses points'}.`]])}
      ${med ? '' : `<h2>Combien de points par ${ev ? 'épreuve' : 'manche'} ?</h2>
      <div class="chips">${PRESETS.map((p, i) => `<button class="chip" data-act="preset" data-i="${i}">${p[0]} <span class="soft num">${p[1].join('-')}</span></button>`).join('')}</div>
      ${pointFields(d.points, 't')}`}
      <p class="soft">${tie}</p>`;
  }
  const rounds = d.events.reduce((n, e) => n + e.rounds, 0);
  return `${header('Nouveau tournoi', d.step ? 'prev' : 'home', '<button class="icon" data-act="canceldraft" aria-label="Annuler la création">✕</button>')}
    <nav class="steps">${STEPS.map((s, i) => `<button data-act="step" data-i="${i}" class="${i === d.step ? 'on' : ''}" ${i === d.step ? 'aria-current="step"' : ''}>${i + 1}. ${s}</button>`).join('')}</nav>
    <section class="card">${body}</section>
    ${d.step < 2 ? btn('step', 'Continuer', 'go', `data-i="${d.step + 1}"`) : btn('launch', `🚀 C'est parti ! (${plural(d.players.length, 'joueur')}, ${plural(rounds, 'manche')})`, 'go')}`;
};

V.play = () => {
  const t = S.active, tab = t.tab || 'game', c = t.cur;
  let game;
  if (!c) {
    game = `<section class="card pane game ${tab === 'game' ? 'on' : ''}"><h2>Toutes les manches sont jouées !</h2>
      <p>Le suspense a assez duré.</p>${btn('finish', '🏆 Découvrir le vainqueur', 'go')}</section>`;
  } else {
    const e = t.events[c.e], old = e.results[c.r], ids = old ? old.ids : idsFor(t, e), g = complete(c.g, ids), n = placed(c.g);
    const order = old ? { ids: old.o || old.ids } : playOrder(t, c.e, c.r);
    const people = order.ids.map(id => t.players.find(p => p.id === id));
    const ev = byEvent(t), won = ev ? countMedals(e, {}) : {};
    const guide = !n ? 'Touchez le vainqueur de la manche.' : c.tie ? `Touchez le joueur à égalité avec ${names(c.g.at(-1).map(id => t.players.find(p => p.id === id)))}.`
      : placed(g) >= Math.min(3, ids.length) ? 'Tout est bon ? Validez la manche.' : ev ? `Validez, ou touchez le ${nth(n + 1)} si vous voulez le noter.` : `Touchez maintenant le ${nth(n + 1)}.`;
    game = `<section class="card pane game ${tab === 'game' ? 'on' : ''}">
      <div class="evhead"><span class="big">${esc(e.emoji)}</span><div class="grow"><h2 class="name">${esc(e.name)}</h2><p class="soft num">Manche ${c.r + 1} sur ${e.results.length}${old ? ' · correction' : ''}</p>
        <div class="dots">${e.results.map((r, i) => `<i class="${i === c.r ? 'cur' : r ? 'done' : ''}"></i>`).join('')}</div></div></div>
      <div class="starter">${avatar(people[0])}<p class="grow"><b>${esc(people[0].name)} ${old ? 'a commencé' : 'commence'}</b><br><span class="soft">${order.why ? order.why[0].toUpperCase() + order.why.slice(1) + '. ' : ''}Les numéros donnent l'ordre de jeu.</span></p></div>
      ${order.first ? btn('draw', t.order ? '🎲 Refaire le tirage au sort' : '🎲 Tirer l\'ordre au sort') : ''}
      <p aria-live="polite"><b>${guide}</b></p>
      <div class="list players">${people.map((p, i) => {
        const r = rankOf(g, p.id), has = r >= 1 && r <= 3;
        return `<button class="player ${has ? 'r' + r : ''}" data-act="pick" data-id="${esc(p.id)}" aria-pressed="${!!r}"><span class="turn num">${i + 1}</span>${avatar(p)}<span class="grow"><span class="name">${esc(p.name)}</span>${ev ? `<br><span class="soft num">${plural(won[p.id]?.m[0] || 0, 'manche')} gagnée${won[p.id]?.m[0] > 1 ? 's' : ''}</span>` : ''}</span>
          ${n ? `<span class="place num">${has ? MEDALS[r - 1] : ''}${ev ? '' : gain(t, e, r)}</span>` : ''}</button>`;
      }).join('')}</div>
      ${n && n < ids.length ? `<button class="toggle ${c.tie ? 'on' : ''}" data-act="tie" aria-pressed="${c.tie}">🤝 Ex æquo avec le dernier choisi</button>` : ''}
      ${btn('validate', old ? 'Enregistrer la correction' : 'Valider la manche', 'go', n ? '' : 'disabled')}
      ${n ? '<button class="link" data-act="clear">Recommencer la saisie</button>' : ''}</section>`;
  }
  const stand = `<section class="card pane stand ${tab === 'stand' ? 'on' : ''}"><h2>Classement</h2><p class="soft num">Après ${done(t)} manche${done(t) > 1 ? 's' : ''} sur ${total(t)}${byEvent(t) ? `. Les ${byMedals(t) ? 'médailles' : 'points'} sont ajouté${byMedals(t) ? 'e' : ''}s à la fin de chaque épreuve.` : ''}</p>${rankList(t)}</section>`;
  const prog = `<section class="card pane prog ${tab === 'prog' ? 'on' : ''}"><h2>Programme</h2><p class="soft">Touchez une manche pour la jouer ou la corriger.</p>
    <ul class="list">${t.events.map((e, i) => `<li class="line event"><h3 class="name">${esc(e.emoji)} ${esc(e.name)}</h3><div class="rounds">
      ${e.results.map((r, j) => `<button data-act="goto" data-e="${i}" data-r="${j}" class="num ${c && c.e === i && c.r === j ? 'cur' : r ? 'done' : ''}" aria-label="Manche ${j + 1}${r ? ', jouée' : ''}">${j + 1}${r ? ' ✓' : ''}</button>`).join('')}
      <button data-act="moreround" data-e="${i}" style="padding:0 12px">+ manche</button></div></li>`).join('')}</ul>
    ${btn('liveevent', '+ Ajouter une épreuve')}${btn('liveplayer', '+ Ajouter un joueur')}</section>`;
  return `${header(esc(t.name), 'home', '<button class="icon" data-act="menu" aria-label="Menu du tournoi">⋯</button>')}
    <main class="play">${game}${stand}${prog}</main>
    <nav class="tabs ${tab}">${[["game", "🎲<br>Jeu"], ["stand", "🏅<br>Classement"], ["prog", "📋<br>Programme"]].map(([k, l]) => `<button class="t-${k} ${tab === k ? 'on' : ''}" data-act="tab" data-t="${k}" ${tab === k ? 'aria-current="page"' : ''}>${l}</button>`).join('')}</nav>`;
};

V.history = () => {
  const wins = new Map();
  for (const t of S.history) for (const p of winners(t)) {
    const k = p.name.toLowerCase(), w = wins.get(k) || { p, n: 0 };
    w.n++; wins.set(k, w);
  }
  const best = [...wins.values()].sort((a, b) => b.n - a.n);
  return `${header('Historique')}
    ${best.length ? `<section class="card"><h2>Palmarès</h2><ul class="list">${best.slice(0, 10).map(w => `<li class="line row">${avatar(w.p)}<span class="grow name">${esc(w.p.name)}</span><b class="num">🏆 ${w.n}</b></li>`).join('')}</ul></section>` : ''}
    <section class="card"><h2>Tournois terminés</h2>
    ${S.history.length ? `<div class="list">${S.history.map(t => `<button class="item" data-act="open" data-id="${esc(t.id)}"><span class="grow"><span class="name">${esc(t.name)}</span><br><span class="soft">${fmtDate(t.end)} · 🥇 ${names(winners(t))}</span></span><b>→</b></button>`).join('')}</div>`
      : '<p>Aucun tournoi terminé pour l\'instant. Le premier vainqueur s\'affichera ici.</p>'}</section>
    <section class="card"><h2>Sauvegarde</h2><p class="soft">L'historique reste sur cet appareil. Exportez-le pour le garder en sécurité ou le copier sur un autre appareil.</p>
      ${btn('export', '⬇ Exporter mes tournois')}${btn('import', '⬆ Importer une sauvegarde')}<input type="file" id="file" accept=".json,application/json" hidden></section>`;
};

V.result = () => {
  const t = S.history.find(x => x.id === S.openId), st = standings(t), w = winners(t);
  const pod = [st[1], st[0], st[2]], cls = ['b2', 'b1', 'b3'];
  return `${header(esc(t.name), 'history')}
    <div class="winner"><p>${w.length > 1 ? 'Victoire partagée !' : 'Victoire de'}</p><h1>${names(w)}</h1></div>
    <div class="stage ${party ? 'party' : ''}">${pod.map((r, i) => r ? `<div>${avatar(r.p)}<span class="name">${esc(r.p.name)}</span><div class="block ${r.rank === 1 ? 'b1' : cls[i]} num">${r.rank}<small>${byMedals(t) ? r.m.map((n, k) => n ? MEDALS[k] + n : '').filter(Boolean).join(' ') || 'sans médaille' : `${r.pts} pts`}</small></div></div>` : '<div></div>').join('')}</div>
    <section class="card"><h2>Classement final</h2><p class="soft">${fmtDate(t.end)} · ${plural(done(t), 'manche')}</p>${rankList(t)}</section>
    <section class="card"><h2>Les manches</h2><ul class="list">${t.events.map(e => `<li class="line event"><h3 class="name">${esc(e.emoji)} ${esc(e.name)}</h3>${byEvent(t) && counts(t, e) ? `<p>${eventRanks(e).map(r => `${MEDALS[r.rank - 1] || '👏'} <b>${names(g2p(t, [r.id]))}</b>${gain(t, e, r.rank)}`).join(' · ')}</p>` : ''}${e.results.map((r, i) => `<p class="soft"><b>Manche ${i + 1} :</b> ${r ? r.g.map(g => ({ g, k: rankOf(r.g, g[0]) })).filter(x => x.k < 4).map(x => MEDALS[x.k - 1] + ' ' + names(g2p(t, x.g))).join(' · ') : 'non jouée'}</p>`).join('')}</li>`).join('')}</ul></section>
    <section class="card">${btn('redo', '🔁 Refaire ce tournoi', 'go')}${btn('share', '📣 Partager le résultat')}${btn('reopen', '✏️ Rouvrir pour corriger')}${btn('delete', 'Supprimer de l\'historique', 'bad')}</section>`;
};
const g2p = (t, ids) => ids.map(id => t.players.find(p => p.id === id));

function render() {
  if ((S.view === 'play' && !S.active) || (S.view === 'setup' && !S.draft) || (S.view === 'result' && !S.history.some(t => t.id === S.openId)) || !V[S.view]) S.view = 'home';
  const app = $('#app');
  app.className = S.view === 'play' ? 'wide' : '';
  const a = document.activeElement, keep = a && app.contains(a) && a.dataset.act ? { ...a.dataset } : null;
  app.innerHTML = V[S.view]();
  // Garde le focus clavier sur le bouton utilisé.
  if (keep) [...app.querySelectorAll('[data-act]')].find(b => Object.entries(keep).every(([k, v]) => b.dataset[k] === v))?.focus({ preventScroll: true });
}
function update() { save(); render(); }
function go(view, openId) {
  S.view = view; if (openId) S.openId = openId;
  history.pushState({ view, openId: S.openId }, '');
  update(); scrollTo(0, 0);
}

/* ---------- Fenêtres et messages ---------- */
let toastTimer;
function toast(msg) {
  const el = $('#toast'); el.textContent = msg; el.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('on'), 2800);
}
// Renvoie la valeur du bouton choisi ('' si fermé) et le texte saisi.
function ask(title, text, choices, input) {
  const d = $('#dlg');
  d.innerHTML = `<form method="dialog"><h2>${title}</h2>${text ? `<p>${text}</p>` : ''}${input ? `<input name="v" maxlength="40" placeholder="${input}" aria-label="${input}" autocomplete="off">` : ''}
    ${choices.map(([v, l, c]) => `<button class="btn ${c || ''}" value="${v}">${l}</button>`).join('')}<button class="btn" value="">${choices.length ? 'Annuler' : 'Fermer'}</button></form>`;
  d.returnValue = ''; d.showModal();
  return new Promise(ok => d.addEventListener('close', () => ok({ v: d.returnValue, text: input ? d.querySelector('input').value.trim() : '' }), { once: true }));
}
function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = $('#confetti'), x = c.getContext('2d'), W = c.width = innerWidth, H = c.height = innerHeight, start = performance.now();
  c.style.display = 'block';
  const bits = Array.from({ length: 160 }, () => ({ x: Math.random() * W, y: -Math.random() * H, v: 180 + Math.random() * 220, s: 6 + Math.random() * 8, a: Math.random() * 6, c: ['#ffcb2e', '#fff', '#e2472f', '#6cc5ff', '#12372a'][Math.random() * 5 | 0] }));
  (function frame(now) {
    const s = Math.max(0, now - start) / 1000;
    x.clearRect(0, 0, W, H);
    if (s > 6) { c.style.display = 'none'; return; }
    for (const b of bits) {
      x.save(); x.translate(b.x + Math.sin(s * 2 + b.a) * 24, b.y + b.v * s); x.rotate(b.a + s * 3);
      x.fillStyle = b.c; x.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2); x.restore();
    }
    requestAnimationFrame(frame);
  })(start);
}

/* ---------- Installation ---------- */
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });
addEventListener('appinstalled', () => { installEvt = null; toast('Podium est installé !'); });

/* ---------- Joueurs et épreuves ---------- */
function makePlayer(name, list) {
  const used = list.map(p => p.emoji), i = list.length;
  return { id: uid(), name, emoji: AVATARS.find(a => !used.includes(a)) || AVATARS[i % AVATARS.length], color: COLORS[i % COLORS.length] };
}
function addPlayers(list, text) {
  let added = 0;
  for (const raw of text.split(/[,;\n]/)) {
    const name = raw.trim().slice(0, 24);
    if (!name) continue;
    if (list.some(p => p.name.toLowerCase() === name.toLowerCase())) { toast(`${name} est déjà dans la liste.`); continue; }
    list.push(makePlayer(name, list)); added++;
  }
  return added;
}
const emojiFor = name => (EVENTS.find(e => e[0].toLowerCase() === name.toLowerCase()) || [, '⭐'])[1];
const newDraft = () => ({ step: 0, mode: 'round', rank: 'points', name: '', players: [], events: [], points: [...PRESETS[1][1]] });
const cycle = (list, v) => list[(list.indexOf(v) + 1) % list.length];

// Un seul tournoi en cours à la fois : on demande avant de le remplacer.
async function freeActive() {
  if (!S.active) return true;
  const { v } = await ask('Un tournoi est déjà en cours', `« ${esc(S.active.name)} » n'est pas terminé.`, [['resume', '▶ Le reprendre', 'go'], ['drop', 'L\'abandonner définitivement', 'bad']]);
  if (v === 'resume') go('play');
  if (v === 'drop') { S.active = null; save(); }
  return v === 'drop';
}
function archive() {
  const t = S.active;
  t.end = Date.now(); t.cur = null;
  S.history = [t, ...S.history.filter(x => x.id !== t.id)]; S.active = null;
  party = true; go('result', t.id); confetti();
  navigator.vibrate?.([80, 60, 200]);
}
// Texte simple (affiché avec textContent)
function eventWinners(t, e) {
  const best = eventRanks(e).filter(r => r.rank === 1);
  return `${best.map(r => { const p = g2p(t, [r.id])[0]; return p.emoji + ' ' + p.name; }).join(' et ')}${byMedals(t) ? ' 🥇' : ` +${evPoints(t, e)[0]} pts`}`;
}
async function finish() {
  const t = S.active;
  if (!done(t)) return toast('Jouez au moins une manche avant de terminer.');
  const w = winners({ ...t, end: 1 }); // compte aussi l'épreuve en cours
  if (w.length > 1) {
    const { v } = await ask('Égalité parfaite !', `${names(w)} sont à égalité en tête.`, [['more', '⚔️ Jouer une manche décisive', 'go'], ['share', '🤝 Partager la victoire']]);
    if (v === 'more') {
      t.events.push({ id: uid(), name: 'Manche décisive', emoji: '⚔️', points: null, only: w.map(p => p.id), results: [null] });
      goRound(t, t.events.length - 1, 0); t.tab = 'game'; return update();
    }
    if (!v) return;
  }
  archive();
}

/* ---------- Actions ---------- */
const pts = k => k === 't' ? S.draft.points : S.draft.events[k].points;
const A = {
  home: () => go('home'),
  history: () => { party = false; go('history'); },
  resume: () => go('play'),
  async new() {
    if (!await freeActive()) return;
    S.draft ??= newDraft(); go('setup');
  },
  async install() {
    if (installEvt) { installEvt.prompt(); installEvt = null; return; }
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));
    await ask('Installer Podium', ios ? 'Dans Safari, touchez le bouton Partager (le carré avec une flèche), puis « Sur l\'écran d\'accueil ».'
      : 'Ouvrez le menu du navigateur (⋮ ou ⋯), puis choisissez « Installer l\'application » ou « Ajouter à l\'écran d\'accueil ».', []);
  },
  // Création
  step(b) {
    const i = +b.i, d = S.draft;
    if (i > 0 && d.players.length < 2) { d.step = 0; update(); return toast('Ajoutez au moins 2 joueurs.'); }
    if (i > 1 && !d.events.length) { d.step = 1; update(); return toast('Ajoutez au moins une épreuve.'); }
    d.step = i; update(); scrollTo(0, 0);
  },
  prev() { S.draft.step--; update(); },
  async canceldraft() {
    if ((await ask('Annuler la création ?', 'Ce que vous avez saisi sera effacé.', [['ok', 'Effacer', 'bad']])).v) { S.draft = null; go('home'); }
  },
  known(b) { addPlayers(S.draft.players, b.n); update(); },
  face(b) { const p = S.draft.players[b.i]; p.emoji = cycle(AVATARS, p.emoji); update(); },
  delplayer(b) { S.draft.players.splice(b.i, 1); update(); },
  addevent(b) { S.draft.events.push({ id: uid(), name: b.n, emoji: emojiFor(b.n), rounds: 3, points: null }); update(); },
  evface(b) { const e = S.draft.events[b.i]; e.emoji = cycle(EMOJIS, e.emoji); update(); },
  delevent(b) { S.draft.events.splice(b.i, 1); update(); },
  rounds(b) { const e = S.draft.events[b.i]; e.rounds = clamp(e.rounds + +b.d, 1, 50); update(); },
  special(b) { const e = S.draft.events[b.i]; e.points = e.points ? null : [...S.draft.points]; update(); },
  ranking(b) { S.draft.rank = b.m; update(); },
  mode(b) { S.draft.mode = b.m; update(); },
  preset(b) { S.draft.points = [...PRESETS[b.i][1]]; update(); },
  pt(b) { const p = pts(b.k); p[b.i] = clamp(p[b.i] + +b.d, 0, 999); update(); },
  async launch() {
    const d = S.draft;
    if (d.players.length < 2 || !d.events.length) return A.step({ i: 2 });
    if (!await freeActive()) return;
    S.active = { id: uid(), name: d.name.trim() || `Tournoi du ${fmtDate(Date.now())}`, start: Date.now(), mode: d.mode, rank: d.rank, players: d.players, points: d.points, tab: 'game',
      events: d.events.map(e => ({ id: e.id, name: e.name, emoji: e.emoji, points: e.points, results: Array(e.rounds).fill(null) })) };
    goRound(S.active, 0, 0); S.draft = null; go('play');
    navigator.storage?.persist?.();
  },
  // Partie
  tab(b) { S.active.tab = b.t; update(); scrollTo(0, 0); },
  pick(b) {
    const c = S.active.cur, id = b.id;
    if (rankOf(c.g, id)) { c.g = c.g.map(g => g.filter(x => x !== id)).filter(g => g.length); c.tie = false; }
    else if (c.tie && c.g.length) { c.g.at(-1).push(id); c.tie = false; }
    else if (placed(c.g) >= 3) return toast('Les 3 premiers sont choisis. Touchez un joueur classé pour le retirer.');
    else c.g.push([id]);
    navigator.vibrate?.(15); update();
  },
  draw() {
    const t = S.active;
    t.order = shuffle(t.players.map(p => p.id)); update();
    const p = g2p(t, playOrder(t, t.cur.e, t.cur.r).ids)[0];
    toast(`${p.emoji} ${p.name} commence !`);
  },
  tie() { S.active.cur.tie = !S.active.cur.tie; update(); },
  clear() { S.active.cur.g = []; S.active.cur.tie = false; update(); },
  validate() {
    const t = S.active, c = t.cur, e = t.events[c.e], old = e.results[c.r], ids = old?.ids || idsFor(t, e);
    if (!c.g.length) return;
    e.results[c.r] = { ids, g: complete(c.g, ids), at: old ? old.at : Date.now(), o: old ? old.o : playOrder(t, c.e, c.r).ids };
    const first = g2p(t, c.g[0]);
    nextRound(t); update(); scrollTo(0, 0);
    if (byEvent(t) && counts(t, e)) toast(`${e.name} : ${eventWinners(t, e)}`);
    else toast(`${first.map(p => p.emoji + ' ' + p.name).join(' et ')} : manche gagnée !`);
  },
  goto(b) { goRound(S.active, +b.e, +b.r); S.active.tab = 'game'; update(); scrollTo(0, 0); },
  moreround(b) { const t = S.active; t.events[b.e].results.push(null); if (!t.cur) nextRound(t); update(); toast('Manche ajoutée.'); },
  async liveevent() {
    const { v, text } = await ask('Ajouter une épreuve', '', [['ok', 'Ajouter', 'go']], 'Nom de l\'épreuve');
    if (!v || !text) return;
    const t = S.active;
    t.events.push({ id: uid(), name: text, emoji: emojiFor(text), points: null, results: [null] });
    if (!t.cur) nextRound(t);
    update(); toast('Épreuve ajoutée avec 1 manche.');
  },
  async liveplayer() {
    const { v, text } = await ask('Ajouter un joueur', 'Il commence à 0 point et participe aux manches qui restent.', [['ok', 'Ajouter', 'go']], 'Prénom');
    if (v && text && addPlayers(S.active.players, text)) { update(); toast('Bienvenue dans le tournoi !'); }
  },
  async menu() {
    const { v } = await ask('Menu du tournoi', '', [['pause', '⏸ Mettre en pause', 'go'], ['end', '🏁 Terminer maintenant'], ['quit', 'Quitter sans enregistrer', 'bad']]);
    if (v === 'pause') { go('home'); toast('Tournoi en pause, rien n\'est perdu.'); }
    if (v === 'end') A.finish();
    if (v === 'quit' && (await ask('Quitter ce tournoi ?', 'Les points seront effacés et il n\'apparaîtra pas dans l\'historique.', [['ok', 'Oui, tout effacer', 'bad']])).v) { S.active = null; go('home'); }
  },
  async finish() {
    const t = S.active, left = total(t) - done(t);
    if (done(t) && left && !(await ask('Terminer maintenant ?', `Il reste ${plural(left, 'manche')} à jouer. ${byEvent(t) ? 'Les épreuves commencées seront comptées en l\'état.' : 'Le classement actuel deviendra définitif.'}`, [['ok', 'Terminer', 'go']])).v) return;
    finish();
  },
  // Historique
  open(b) { party = false; go('result', b.id); },
  async redo() {
    const t = S.history.find(x => x.id === S.openId);
    if (!await freeActive()) return;
    if (S.draft && !(await ask('Remplacer la création en cours ?', 'Un autre tournoi était en préparation.', [['ok', 'Remplacer', 'go']])).v) return;
    S.draft = { ...newDraft(), mode: t.mode || 'round', rank: t.rank || 'points', points: [...t.points], players: t.players.map(p => ({ ...p })),
      events: t.events.filter(e => !e.only).map(e => ({ id: uid(), name: e.name, emoji: e.emoji, rounds: e.results.length, points: e.points && [...e.points] })) };
    go('setup'); toast('Tout est prérempli, modifiez ce que vous voulez.');
  },
  async reopen() {
    if (!await freeActive()) return;
    const t = S.history.find(x => x.id === S.openId);
    S.history = S.history.filter(x => x !== t); delete t.end; t.tab = 'prog';
    S.active = t; nextRound(t); go('play');
  },
  async delete() {
    if ((await ask('Supprimer ce tournoi ?', 'Cette action est définitive.', [['ok', 'Supprimer', 'bad']])).v) { S.history = S.history.filter(t => t.id !== S.openId); go('history'); }
  },
  async share() {
    const t = S.history.find(x => x.id === S.openId);
    const text = `🏆 ${t.name}\n${standings(t).map(r => `${MEDALS[r.rank - 1] || r.rank + '.'} ${r.p.name} : ${score(t, r)}`).join('\n')}`;
    try {
      if (navigator.share) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); toast('Résultat copié, il n\'y a plus qu\'à le coller.'); }
    } catch (e) { if (e.name !== 'AbortError') toast('Le partage n\'a pas fonctionné.'); }
  },
  export() {
    const a = document.createElement('a'), url = URL.createObjectURL(new Blob([JSON.stringify({ app: 'podium', history: S.history, active: S.active })], { type: 'application/json' }));
    a.href = url; a.download = `podium-${new Date().toISOString().slice(0, 10)}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  },
  import() { $('#file').click(); },
};

const validT = t => { try { standings(t); return !!t.id && t.players.length > 1 && t.events.every(e => Array.isArray(e.results)); } catch { return false; } };
async function importFile(file) {
  try {
    const d = JSON.parse(await file.text());
    if (d.app !== 'podium' || !Array.isArray(d.history)) throw 0;
    const known = new Set([...S.history.map(t => t.id), S.active?.id]);
    const add = d.history.filter(t => validT(t) && t.end && !known.has(t.id));
    S.history = [...S.history, ...add].sort((a, b) => b.end - a.end);
    const act = d.active && !S.active && validT(d.active) && !S.history.some(t => t.id === d.active.id);
    if (act) S.active = d.active;
    update(); toast(`${plural(add.length, 'tournoi')} importé${add.length > 1 ? 's' : ''}${act ? ', et une partie en cours à reprendre' : ''}.`);
  } catch { toast('Ce fichier n\'est pas une sauvegarde Podium.'); }
}

/* ---------- Événements ---------- */
const app = $('#app');
app.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (b && !b.disabled) A[b.dataset.act](b.dataset);
});
app.addEventListener('input', e => {
  const { in: k, k: key, i } = e.target.dataset;
  if (k === 'tname') S.draft.name = e.target.value;
  else if (k === 'pt') pts(key)[i] = clamp(e.target.value, 0, 999);
  else return;
  save();
});
app.addEventListener('focusin', e => { if (e.target.dataset.in === 'pt') e.target.select(); });
app.addEventListener('change', e => {
  if (e.target.dataset.in === 'pt') e.target.value = pts(e.target.dataset.k)[e.target.dataset.i];
  if (e.target.id === 'file' && e.target.files[0]) importFile(e.target.files[0]);
});
app.addEventListener('submit', e => {
  e.preventDefault();
  const form = e.target.dataset.form, v = e.target.v.value.trim();
  if (!v) return;
  if (form === 'player') { addPlayers(S.draft.players, v); update(); } else A.addevent({ n: v });
  $(`[data-form=${form}] input`).focus();
});
addEventListener('popstate', e => {
  if ($('#dlg').open) $('#dlg').close('');
  S.view = e.state?.view || 'home'; S.openId = e.state?.openId || S.openId; party = false; update();
});
// Même appli ouverte dans deux onglets : on reste synchronisé.
addEventListener('storage', e => { if (e.key === KEY) { S = load(); render(); } });

// Au lancement, on rouvre l'écran exact où l'on s'était arrêté.
history.replaceState({ view: 'home' }, '');
if (S.view !== 'home') history.pushState({ view: S.view, openId: S.openId }, '');
render();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});

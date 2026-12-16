// ?join=<code> comes from an invite link. For testing: lan=1 (no STUN),
// via=nostr or torrent, name=<name>.
import { Match, code, pack, preview } from './engine.js?v=7ff60465d4e7';
import { host, join } from './netplay.js?v=7ff60465d4e7';
import { HostRoom, GuestRoom } from './room.js?v=7ff60465d4e7';
import * as setup from './setup.js?v=7ff60465d4e7';

const BUILD = '7ff60465d4e7', params = new URLSearchParams(location.search), $ = id => document.getElementById(id);
const invited = params.get('join'), network = { lan: params.get('lan') === '1', via: params.get('via') ?? undefined };
const stored = (key, otherwise) => { try { return JSON.parse(localStorage.getItem('hedgewars-' + key)) ?? otherwise; } catch { return otherwise; } };
const keep = (key, value) => { try { localStorage.setItem('hedgewars-' + key, JSON.stringify(value)); } catch { /* not allowed here */ } };
const el = (tag, more = {}, ...inside) => { const e = Object.assign(document.createElement(tag), more); e.append(...inside); return e; };
const spaced = t => t.replace(/_/g, ' ');

let content, room = null, match = null, leaving = false;

function show(id) { for (const s of document.querySelectorAll('main > section')) s.hidden = s.id !== id; document.querySelector('main').classList.toggle('small', id !== 'room'); $('exit').hidden = id !== 'room'; $('error').textContent = ''; }
function busy(title, text = '') { show('busy'); $('retry').hidden = true; $('busytitle').textContent = title; $('status').textContent = text; }
function fail(e) { console.error(e); endMatch(); room = null; show('home'); $('error').textContent = e.message ?? String(e); }
let noticed; function notice(text) { $('notice').textContent = text; $('notice').hidden = false; clearTimeout(noticed); noticed = setTimeout(() => { $('notice').hidden = true; }, 4000); }

$('name').value = params.get('name') ?? stored('name', '');
$('name').oninput = () => keep('name', $('name').value.trim());
const myName = () => $('name').value.trim() || 'Player';

// ---- The room -------------------------------------------------------------
const pic = (folder, name) => `url("data/ui/${folder}/${encodeURIComponent(name)}.png")`;
const hog = hat => { const d = el('div', { className: 'hog' }, el('i'), el('i')); d.children[0].style.backgroundImage = 'url(data/ui/hog.png)'; if (hat !== 'NoHat') d.children[1].style.backgroundImage = pic('Hats', hat); return d; };
const mine = t => t.seat === room.seat;
const options = (select, list, value) => { const key = JSON.stringify(list); if (select.dataset.key !== key) { select.dataset.key = key; select.replaceChildren(...list.map(([v, t]) => el('option', { value: v, textContent: t }))); } select.value = value; };

function showRoom() {
  if (!room) return;
  const { teams, set, people, hosting, playing, online } = hosting0();
  $('people').textContent = !online ? 'Everyone plays on this computer, taking turns.' : people.length < 2 ? 'Nobody else is here yet. Send someone the invite link.' : `Here: ${people.map(p => p.name + (p.seat === room.seat ? ' (you)' : '') + (p.playing ? ' – in a match' : '')).join(', ')}`;
  const sides = new Set(teams.map(t => t.color)).size;
  $('invite').hidden = !window.inviteLink; $('start').hidden = !hosting; $('start').disabled = sides < 2 || playing; $('start').textContent = playing ? 'A match is on' : 'Start the match';
  $('start').title = sides < 2 ? 'This takes at least two teams of different colours.' : '';

  $('teams').replaceChildren(...teams.map(t => {
    const own = mine(t), may = own || hosting, change = c => room.changeTeam(t.id, c);
    const swatch = el('button', { className: 'swatch', title: `${setup.COLOR_NAMES[t.color]}. Teams of one colour are on the same side.`, disabled: !may, onclick: () => change({ color: (t.color + 1) % setup.COLORS.length }) });
    swatch.style.background = '#' + setup.COLORS[t.color]; swatch.setAttribute('aria-label', `Colour of ${t.name}: ${setup.COLOR_NAMES[t.color]}`);
    const count = el('select', { title: 'Hedgehogs', disabled: !may, onchange: e => change({ count: +e.target.value }) }, ...Array.from({ length: setup.MAX_HOGS }, (_, i) => el('option', { value: i + 1, textContent: i + 1 }))); count.value = t.count; count.setAttribute('aria-label', `Hedgehogs in ${t.name}`);
    const who = el('div', { className: 'who' }, el('b', { textContent: t.name }), el('small', { textContent: t.level ? setup.LEVELS[t.level] : own ? (online ? 'You' : 'Person') : t.owner }));
    const end = el('div', { className: 'row', style: 'flex-wrap:nowrap' });
    if (t.level && hosting) { const level = el('select', { onchange: e => change({ level: +e.target.value }) }, ...setup.LEVELS.slice(1).map((n, i) => el('option', { value: i + 1, textContent: n.replace('Computer: ', '') }))); level.value = t.level; level.setAttribute('aria-label', `How good ${t.name} are`); end.append(level); }
    else if (own) end.append(el('button', { className: 'quiet', textContent: 'Edit', onclick: () => edit(t) }));
    if (may) { const x = el('button', { className: 'quiet', textContent: '×', title: 'Remove this team', onclick: () => room.dropTeam(t.id) }); x.setAttribute('aria-label', `Remove ${t.name}`); end.append(x); }
    return el('li', {}, hog(t.hogs[0].hat), who, count, swatch, end);
  }));
  $('addcpu').hidden = !hosting; $('addmine').disabled = $('addcpu').disabled = teams.length >= setup.MAX_TEAMS;

  const isMap = !!content.maps[set.land], force = setup.inForce(content, set);
  for (const s of $('settings').querySelectorAll('select, input, button')) s.disabled = !hosting;
  options($('s-land'), [...Object.entries(setup.LANDS), ...Object.keys(content.maps).map(m => [m, spaced(m)])], set.land);
  $('reseed').hidden = isMap || set.land === 'forts' || !hosting;
  const line = (id, on) => { $(id).hidden = !on; document.querySelector(`label[for=${id}]`).hidden = !on; };
  line('s-size', !isMap && setup.SIZES[set.land]); if (setup.SIZES[set.land]) options($('s-size'), setup.SIZES[set.land].map((n, i) => [i, n]), set.size);
  line('s-detail', !isMap && set.land !== 'forts'); $('s-detail').value = set.detail;
  line('s-theme', !isMap); options($('s-theme'), Object.keys(content.themes).filter(t => !content.themes[t].hidden).map(t => [t, t]), set.theme);
  options($('s-style'), [['', 'Normal'], ...Object.keys(content.styles).map(s => [s, spaced(s)])], set.style);
  const from = (id, names, value, fixed) => { if (fixed) options($(id), [[0, `Set by the style`]], 0); else options($(id), names.map(n => [n, n]), value); $(id).disabled ||= !!fixed; };
  from('s-rules', Object.keys(content.rules), set.rules, force.fixedRules); from('s-weapons', Object.keys(content.weapons), set.weapons, force.fixedWeapons);
  const base = setup.inForce(content, { ...set, turn: 0, health: 0 }).rules, time = s => (s > 600 ? 'No limit' : `${s} seconds`);
  options($('s-turn'), [[0, `As in the rules (${time(base[setup.TURN]).toLowerCase()})`], ...[15, 20, 30, 45, 60, 90, 9999].map(n => [n, time(n)])], set.turn);
  options($('s-health'), [[0, `As in the rules (${base[setup.HEALTH]})`], ...[25, 50, 75, 100, 150, 200].map(n => [n, n])], set.health);
  showLand(set);
  if (hosting) keep('set', set);
}
const hosting0 = () => (room.hosting ? { ...room.state, hosting: true } : room);

let drawn = '', space = 0;
function roomFor() { const n = room ? hosting0().teams.reduce((a, t) => a + t.count, 0) : 0; $('room-for').textContent = !space ? '' : n > space ? `That's ${n} hedgehogs, and this landscape has room for ${space}. Some may be left out.` : `${n} of at most ${space} hedgehogs`; }
async function showLand(set) {
  const map = content.maps[set.land], canvas = $('land').querySelector('canvas'), img = $('land').querySelector('img');
  const key = map ? set.land : JSON.stringify(setup.landConfig(content, set).filter(l => !l.startsWith('etheme') && (set.land !== 'forts' || !l.startsWith('eseed'))));
  $('about').textContent = map?.about ?? (set.land === 'forts' ? 'Each side starts in its own fort, with water in between. Every team has its own kind.' : '');
  if (key !== drawn) {
    drawn = key; img.hidden = !map; canvas.hidden = !!map || set.land === 'forts';
    if (map) { img.src = `data/ui/Maps/${set.land}.png`; space = map.hogs; } else if (set.land === 'forts') { space = 0; img.hidden = false; img.src = 'data/ui/forts.png'; } else {
      const r = await preview(setup.landConfig(content, set)).catch(() => ({}));
      if (drawn !== key) return;
      const view = canvas.getContext('2d'), p = view.createImageData(256, 128);
      if (r.picture) for (let i = 0; i < 32768; i++) p.data.set([255, 210, 31, r.picture[i]], i * 4);
      view.putImageData(p, 0, 0); space = r.hogs ?? 0;
    }
  }
  roomFor();
}
const setting = (id, key, read = v => v) => { $(id).addEventListener('change', () => room.change({ [key]: read($(id).value) })); };
setting('s-size', 'size', Number); setting('s-detail', 'detail', Number); setting('s-theme', 'theme'); setting('s-style', 'style'); setting('s-rules', 'rules'); setting('s-weapons', 'weapons'); setting('s-turn', 'turn', Number); setting('s-health', 'health', Number);
$('s-land').onchange = () => { const land = $('s-land').value; room.change({ land, size: land === 'random' ? 0 : 1 }); };
$('reseed').onclick = () => room.change({ seed: setup.newSeed() });
const freeColor = () => { const used = hosting0().teams.map(t => t.color); return Math.max(0, setup.COLORS.findIndex((_, i) => !used.includes(i))); };
$('addcpu').onclick = () => room.addTeam(setup.randomTeam(content, freeColor(), 3));
$('addmine').onclick = () => { const first = !hosting0().teams.some(t => mine(t) && !t.level); room.addTeam({ ...(first ? myTeam() : setup.randomTeam(content, 0)), color: freeColor() }); };

// ---- My team --------------------------------------------------------------
const myTeam = () => setup.cleanTeam(content, { ...(stored('team') ?? setup.randomTeam(content, 0)), level: 0 });
let editing;
function fill(t) {
  $('t-name').value = t.name;
  options($('t-voice'), content.voices.map(v => [v, spaced(v)]), t.voice); options($('t-grave'), content.graves.map(v => [v, spaced(v)]), t.grave); options($('t-fort'), content.forts.map(v => [v, spaced(v)]), t.fort);
  options($('t-flag'), content.flags.filter(f => f !== 'cpu').map(v => [v, spaced(v)]), t.flag); $('t-flagpic').src = `data/ui/Flags/${t.flag}.png`;
  const hats = content.hats.map(h => [h, h === 'NoHat' ? 'No hat' : spaced(h)]);
  $('hogs').replaceChildren(...t.hogs.map((h, i) => {
    const name = el('input', { type: 'text', maxLength: 24, value: h.name }), hat = el('select'), box = el('div', {}, hog(h.hat), name, hat);
    name.setAttribute('aria-label', `Name of hedgehog ${i + 1}`); hat.setAttribute('aria-label', `Hat of hedgehog ${i + 1}`);
    options(hat, hats, h.hat); hat.onchange = () => box.firstChild.replaceWith(hog(hat.value)); return box;
  }));
}
function edit(t) { editing = t; fill(t); $('edit').showModal(); }
$('t-flag').onchange = () => { $('t-flagpic').src = `data/ui/Flags/${$('t-flag').value}.png`; };
$('t-random').onclick = () => fill(setup.randomTeam(content, editing.color));
$('t-save').onclick = () => {
  const t = setup.cleanTeam(content, { ...editing, name: $('t-name').value, voice: $('t-voice').value, flag: $('t-flag').value, grave: $('t-grave').value, fort: $('t-fort').value, hogs: [...$('hogs').children].map(d => ({ name: d.children[1].value, hat: d.children[2].value })) });
  const first = hosting0().teams.find(x => mine(x) && !x.level); if (first?.id === editing.id) keep('team', t);
  room.changeTeam(editing.id, t); $('edit').close();
};
for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => b.closest('dialog').close();

// ---- A match --------------------------------------------------------------
let stats, matchNumber;
async function startMatch(what, { seat, spectate }) {
  endMatch();
  stats = []; matchNumber = what.number;
  const canvas = el('canvas', { id: 'canvas', tabIndex: 0, oncontextmenu: e => e.preventDefault() });
  $('game').querySelector('canvas')?.remove(); $('game').prepend(canvas);
  $('game').hidden = false; document.body.style.overflow = 'hidden'; $('results').hidden = true; for (const d of document.querySelectorAll('dialog[open]')) d.close();
  $('pause').hidden = !room.hosting; $('invite2').hidden = !window.inviteLink;
  hint('Loading…');
  const m = match = window.match = new Match(canvas, setup.describe(content, what, seat, { online: room.online, spectate }), {
    send: b => room?.heard(b, 1),
    stat: (kind, text) => stats.push([kind, text]),
    end: finished => { if (match === m) finish(finished); },
    error: text => { if (match === m) { finish(false); $('error').textContent = /desync/i.test(text) ? 'This game and the others no longer matched, so it had to stop here.' : text; } },
  }, { nick: myName() });
  try { if (await m.load(n => { if (match === m) hint(`Loading… ${(n / 1e6).toFixed(1)} MB`); }) && match === m) { hint(''); canvas.focus(); locked(); } } catch (e) { if (match === m) { finish(false); $('error').textContent = e.message; } }
}
function endMatch() { const m = match; match = null; if (m && !m.over) m.end(); $('game').hidden = true; document.body.style.overflow = ''; $('game').querySelector('canvas')?.remove(); }
function finish(finished) {
  endMatch(); show('room'); showResults(finished);
  room.over(matchNumber, finished); showRoom();
}
const SAY = { D: (n, w) => `The best shot: ${w}, with ${n} points of damage`, k: (n, w) => `The most in one turn: ${w}, who got ${n}`, K: n => `${n} hedgehogs met their end`, s: (n, w) => `${w} hit their own side, for ${n} points`, S: (n, w) => `${w} got rid of ${n} of their own hedgehogs`, B: (n, w) => `${w} skipped ${n} turns` };
function showResults(finished) {
  const title = stats.find(([k]) => k === 'r');
  if (!title && !finished) { $('results').hidden = true; return; }
  const list = stats.filter(([k]) => SAY[k] || k === 'c').map(([k, t]) => { const i = t.indexOf(' '); return el('li', { textContent: k === 'c' ? t : SAY[k](i < 0 ? t : t.slice(0, i), t.slice(i + 1)) }); });
  $('results').replaceChildren(el('h2', { textContent: title?.[1] ?? 'The match is over' }), el('ul', {}, ...list)); $('results').hidden = false;
}
let hinted; function hint(t) { if (t === hinted) return; hinted = t; $('hint').textContent = t; $('hint').hidden = !t; }
// A click on the picture lends the mouse and keyboard to the game, until Esc.
// Before and after that the game sees nothing of them.
const lent = () => document.pointerLockElement?.id === 'canvas';
async function lend(again = true) {
  const c = $('canvas'); if (!c || !match?.started) return;
  c.focus();
  // Right after Esc browsers refuse for about a second
  try { await c.requestPointerLock(); } catch { if (again) setTimeout(() => { if (!lent()) lend(false); }, 1300); }
}
for (const kind of ['mousemove', 'mousedown', 'mouseup', 'wheel']) addEventListener(kind, e => {
  if (!match || e.target.id !== 'canvas') return;
  if (!lent()) { if (kind === 'mouseup') return; e.stopImmediatePropagation(); if (kind === 'mousedown') { e.preventDefault(); if (e.button === 0) lend(); } } else if (kind === 'mousemove') { e.stopImmediatePropagation(); match.mouse(e.movementX, e.movementY); }
}, { capture: true, passive: false });
const held = new Map();
for (const kind of ['keydown', 'keypress', 'keyup']) addEventListener(kind, e => {
  if (!match || e.target.id !== 'canvas' || letting) return;
  // Esc would ask to quit; the bar does that
  if (!lent() || e.key === 'Escape') e.stopImmediatePropagation();
  else if (kind === 'keydown') held.set(e.code, e); else if (kind === 'keyup') held.delete(e.code);
}, true);
let letting = false;
// Keys that were down when the game lost the keyboard are up, as far as it knows
function letGo() { letting = true; for (const { code, key, keyCode, location } of held.values()) $('canvas')?.dispatchEvent(new KeyboardEvent('keyup', { code, key, keyCode, which: keyCode, location, bubbles: true })); held.clear(); letting = false; }
function locked() { const on = lent(); if (!on) letGo(); $('game').classList.toggle('locked', on); if (match?.started) hint(on ? '' : 'Click to play'); }
document.addEventListener('pointerlockchange', locked);
addEventListener('resize', () => match?.resize());
$('back').onclick = () => lend();
$('pause').onclick = () => { if (room.online) room.pause(); else match.give(new Uint8Array([1, 73])); $('canvas').focus(); };
$('quit').onclick = () => { if (confirm(room.online ? 'Leave this match? Your hedgehogs go with you.' : 'End this match?')) finish(false); };
$('full').onclick = async () => { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); $('canvas').focus(); };

// Every picture moves the game on. In a tab that can't be seen a worker's
// timer does, so others needn't wait.
let shown = 0, beat = 16;
const onFrame = t => { const now = performance.now(); beat += (Math.min(50, now - shown) - beat) * .05; shown = now; match?.step(t, Math.max(2, Math.min(6, beat * .4))); requestAnimationFrame(onFrame); };
requestAnimationFrame(onFrame);
new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 25)'], { type: 'text/javascript' }))).onmessage = () => { if (document.hidden || performance.now() - shown > 250) match?.step(performance.now(), 12); };

// ---- Coming and going -----------------------------------------------------
const on = { change: () => showRoom(), start: (w, how) => startMatch(w, how), moves: b => match?.give(b) };
async function open(online) {
  await ready;
  room = window.room = new HostRoom(content, on, { name: myName(), online });
  const set = { ...setup.defaults(), ...stored('set', {}), seed: setup.newSeed() };
  if (!setup.LANDS[set.land] && !content.maps[set.land]) set.land = 'random';
  if (!content.themes[set.theme]) set.theme = 'Nature';
  room.set = set;
  if (online) {
    busy('Creating the invite link', 'This takes a few seconds.');
    const link = new URL(location.pathname, location.href); link.searchParams.set('join', await host(send => room.enter(send, BUILD), network));
    for (const k of ['lan', 'via']) if (params.has(k)) link.searchParams.set(k, params.get(k));
    window.inviteLink = link.href;
  }
  show('room'); room.addTeam(myTeam());
  if (!online) room.addTeam(setup.randomTeam(content, freeColor(), 4));
}
async function visit() {
  await ready;
  busy('Joining', 'Looking for the host…');
  let guest, send;
  const hear = m => {
    if (m.refuse) { leaving = true; fail(new Error('The host has a different version of this page. Reload it here, and on their side too if that doesn\'t help.')); return; }
    guest.hear(m); if (m.room && !room) { room = window.room = guest; if (!match) show('room'); showRoom(); }
  };
  guest = new GuestRoom({ ...on, change: () => { if (room) showRoom(); }, start: (w, how) => { room ??= window.room = guest; show('room'); startMatch(w, how); } }, m => send(m));
  send = await join(invited, hear, { ...network,
    onFinding: f => { $('retry').onclick = () => f.retry(); },
    onStatus: t => { if (t && !room) { $('status').textContent = t; $('retry').hidden = false; } },
    onLost: () => { if (!leaving) fail(new Error('The host has closed the game.')); } });
  $('retry').hidden = true; $('status').textContent = 'Going in…';
  send({ hello: { name: myName(), build: BUILD, team: myTeam() } });
}
$('single').onclick = () => open(false).catch(fail); $('host').onclick = () => open(true).catch(fail); $('join').onclick = () => visit().catch(fail);
$('start').onclick = () => room.start();
for (const id of ['invite', 'invite2']) $(id).onclick = async () => { try { await navigator.clipboard.writeText(inviteLink); notice('The invite link is copied. Send it to someone.'); } catch { prompt('Invite link:', inviteLink); } };
for (const id of ['controls', 'menuhelp']) $(id).onclick = e => { e.preventDefault(); $('help').showModal(); };
const others = () => room?.hosting && room.people.size > 1;
$('exit').onclick = e => { e.preventDefault(); if (!others() || confirm('You\'re the host: leaving closes the game for everyone.')) { leaving = true; location.href = location.pathname + (invited ? location.search : ''); } };
addEventListener('beforeunload', e => { if ((others() || match) && !leaving) e.preventDefault(); });

$('join').hidden = $('invited').hidden = !invited; $('host').hidden = $('single').hidden = !!invited;
show('home');
const ready = fetch('content.json?v=' + BUILD).then(r => r.json()).then(c => { content = window.content = c; });
ready.catch(fail);
// What every match needs, while the player looks around
code().catch(() => {}); pack('base').catch(() => {});

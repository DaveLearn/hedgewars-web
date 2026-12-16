// A room: teams, rules and who is here. The host has the only true copy, and
// tells the guests about every change. During a match the engines of everyone
// who plays send their moves; the host passes them on, in one order for all,
// and keeps them for those who come later.
import { message, join as glue, split } from './engine.js?v=7ff60465d4e7';
import { cleanTeam, COLORS, defaults, MAX_TEAMS, newSeed, unnamed } from './setup.js?v=7ff60465d4e7';

const MOVES = new Set([...'M#+LlRrUuDdZzAaSjJ,NpPwtgfhc12345', ...Array.from({ length: 11 }, (_, i) => String.fromCharCode(128 + i))]);
const enc = new TextEncoder(), dec = new TextDecoder();
const SPACE = '  ';       // where chat has no time

// on: { change(), start(match, {seat, spectate}), moves(bytes) }
export class HostRoom {
  constructor(content, on, { name, online }) {
    Object.assign(this, { content, on, online, seat: 1, hosting: true, next: 1, nextTeam: 1, teams: [], set: defaults(), people: new Map([[1, { name }]]), match: null });
  }
  get state() { return { teams: this.teams, set: this.set, people: [...this.people].map(([seat, p]) => ({ seat, name: p.name, playing: !!p.playing })), playing: this.playing, online: this.online }; }
  get playing() { return [...this.people.values()].some(p => p.playing); }
  changed() { const room = this.state; for (const p of this.people.values()) p.send?.({ room }); this.on.change(); }

  // ---- Teams and rules
  addTeam(team, seat = 1) {
    if (this.teams.length >= MAX_TEAMS) return;
    this.teams.push({ ...cleanTeam(this.content, team), ...(seat === 1 ? {} : { level: 0 }), id: this.nextTeam++, seat, owner: this.people.get(seat).name }); this.changed();
  }
  changeTeam(id, team, seat = 1) {
    const i = this.teams.findIndex(t => t.id === id), old = this.teams[i];
    if (!old || (seat !== 1 && old.seat !== seat)) return;
    this.teams[i] = { ...cleanTeam(this.content, { ...old, ...team, ...(old.seat !== 1 ? { level: 0 } : {}) }), id, seat: old.seat, owner: old.owner }; this.changed();
  }
  dropTeam(id, seat = 1) { const t = this.teams.find(t => t.id === id); if (t && (seat === 1 || t.seat === seat)) { this.teams = this.teams.filter(x => x !== t); this.changed(); } }
  change(set) { Object.assign(this.set, set); this.changed(); }

  // ---- People
  // Someone new; returns what to do with their messages
  enter(send, build) {
    const seat = ++this.next; let here = false;
    return {
      hear: m => {
        if (m instanceof Uint8Array) { if (here && this.people.get(seat).at === this.match?.what.number) this.heard(m, seat); return; }
        if (m.hello) {
          if (m.hello.build !== build) { send({ refuse: 'build' }); return; }
          here = true;
          this.people.set(seat, { name: String(m.hello.name).replace(/\p{C}/gu, '').slice(0, 20) || 'Guest', send });
          send({ seat });
          if (m.hello.team) this.addTeam({ ...m.hello.team, color: COLORS.findIndex((_, i) => !this.teams.some(t => t.color === i)) }, seat); else this.changed();
          if (this.playing) { this.people.get(seat).watching = true; send({ start: this.match.what, spectate: true }); if (this.match.log.length) for (const b of chunks(glue(this.match.log))) send(b); if (this.paused) send(message('I')); }
        } else if (here) {
          if (m.add) { if (this.teams.filter(t => t.seat === seat).length < 4) this.addTeam(m.add, seat); }
          else if (m.team) this.changeTeam(m.id, m.team, seat);
          else if (m.drop) this.dropTeam(m.drop, seat);
          else if (m.at) this.people.get(seat).at = m.at;       // what they send from now on belongs to this match
          else if (m.over !== undefined && m.over === this.match?.what.number) this.left(seat, m.finished);
        }
      },
      leave: () => { if (here) { here = false; this.gone(seat); this.people.delete(seat); this.teams = this.teams.filter(t => t.seat !== seat); this.changed(); } },
    };
  }

  // ---- A match
  start() {
    this.number = (this.number ?? 0) + 1;
    const what = { number: this.number, teams: unnamed(this.teams), set: { ...this.set } };
    this.match = { what, log: [], gone: new Set() }; this.paused = false;
    for (const [seat, p] of this.people) { p.playing = what.teams.some(t => t.seat === seat); p.watching = true; p.send?.({ start: what, spectate: false }); }
    this.people.get(1).playing = true;
    this.changed();
    this.on.start(what, { seat: 1, spectate: false });
  }
  // Moves from someone's engine, for all the others
  heard(bytes, from) {
    const match = this.match, who = this.people.get(from);
    if (!match || !who?.watching) return;
    const moves = [];
    for (const m of split(bytes)) {
      const kind = String.fromCharCode(m[0]);
      if (kind === 's') this.say(from, dec.decode(m.subarray(1, -2)));
      else if (kind === 'b') this.say(from, dec.decode(m.subarray(1, -2)), true);
      else if (MOVES.has(kind)) moves.push(message(m));
    }
    if (moves.length && who.playing) this.pass(glue(moves), from);
  }
  pass(bytes, from) {
    this.match.log.push(bytes);
    for (const [seat, p] of this.people) if (seat !== from && p.watching) { if (seat === 1) this.on.moves(bytes); else p.send(bytes); }
  }
  say(from, text, clan = false) {
    const { name } = this.people.get(from), color = seat => this.match.what.teams.filter(t => t.seat === seat).map(t => t.color);
    const b = message(enc.encode(clan ? `b${name}]${text}${SPACE}` : `s\x01${name}: ${text}${SPACE}`));
    for (const [seat, p] of this.people) if (seat !== from && p.watching && (!clan || color(seat).some(c => color(from).includes(c)))) { if (seat === 1) this.on.moves(b); else p.send(b); }
  }
  // Someone's engine has stopped, at the end or before
  left(seat, finished) { const p = this.people.get(seat); p.watching = false; if (!p.playing) return; if (!finished) this.gone(seat); p.playing = false; this.changed(); }
  gone(seat) {
    const { match } = this;
    if (!match || !this.people.get(seat)?.playing) return;
    for (const t of match.what.teams) if (t.seat === seat && !match.gone.has(t)) { match.gone.add(t); this.pass(message('F' + t.name), seat); }
  }
  over(number, finished) { if (number === this.match?.what.number) { this.left(1, finished); this.change({ seed: newSeed() }); } }
  pause() { this.paused = !this.paused; const b = message('I'); for (const [seat, p] of this.people) if (p.watching) { if (seat === 1) this.on.moves(b); else p.send(b); } }
}
function* chunks(b) { for (let i = 0; i < b.length; i += 60000) yield b.slice(i, i + 60000); }

export class GuestRoom {
  constructor(on, send) { Object.assign(this, { on, send, hosting: false, seat: 0, teams: [], set: defaults(), people: [], playing: false, online: true }); }
  hear(m) {
    if (m instanceof Uint8Array) { this.on.moves(m); return; }
    if (m.seat) this.seat = m.seat;
    if (m.room) { Object.assign(this, m.room); this.on.change(); }
    if (m.start) { this.send({ at: m.start.number }); this.on.start(m.start, { seat: this.seat, spectate: m.spectate }); }
  }
  addTeam(add) { this.send({ add }); }
  changeTeam(id, team) { this.send({ id, team }); }
  dropTeam(drop) { this.send({ drop }); }
  heard(bytes) { this.send(bytes); }
  over(number, finished) { this.send({ over: number, finished }); }
}

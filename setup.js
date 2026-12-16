// What a match is made of: teams, rules and a landscape, and how to say that
// to the engine. Follows the desktop game's menu.
export const COLORS = ['ff0204', '4980c1', '1de6ba', 'b541ef', 'e55bb0', '20bf00', 'fe8b0e', '8f5902', 'ffff01'];
export const COLOR_NAMES = ['Red', 'Blue', 'Teal', 'Purple', 'Pink', 'Green', 'Orange', 'Brown', 'Yellow'];
export const LEVELS = ['A person', 'Computer: expert', 'Computer: hard', 'Computer: medium', 'Computer: easy', 'Computer: beginner'];
export const LANDS = { random: 'Island or cave', maze: 'Maze', perlin: 'Broken land', forts: 'Forts' };
export const SIZES = { random: ['Any', 'Small', 'Medium', 'Large', 'Cave', 'Strange'], maze: ['Small tunnels', 'Medium tunnels', 'Large tunnels', 'Small islands', 'Medium islands', 'Large islands'],
  perlin: ['Small tunnels', 'Medium tunnels', 'Large tunnels', 'Small islands', 'Medium islands', 'Large islands'] };
const GENERATOR = { random: 0, maze: 1, perlin: 2, forts: 4 };
const FLAGS = [0x1000, 0x10, 4, 8, 0x20, 0x40, 0x80, 0x100, 0x200, 0x400, 0x800, 0x2000, 0x4000, 0x8000, 0x10000, 0x20000, 0x40000, 0x80000, 0x100000, 0x200000, 0x400000, 0x800000, 0x1000000, 0x2000000, 0x4000000];
const SHARED = 14, PER_HOG = 20;       // places in a rule set
const NUMBERS = ['damagepct', 'turntime', 'inithealth', 'sd_turns', 'casefreq', 'minestime', 'minesnum', 'minedudpct', 'explosives', 'airmines', 'healthprob', 'hcaseamount', 'waterrise', 'healthdec', 'ropepct', 'getawaytime', 'worldedge'];
const SECONDS = new Set(['turntime', 'minestime']);
export const TURN = 26, HEALTH = 27;
export const MAX_TEAMS = 8, MAX_HOGS = 8;

const any = a => a[Math.floor(Math.random() * a.length)];
export const newSeed = () => `{${crypto.randomUUID()}}`;

export function randomTeam(content, color, level = 0) {
  const [names, hats] = any(content.types.slice(1));       // the first kind has every hat
  const lists = h => content.looks.find(l => l[0] === h)?.[1].filter(n => content.names[n]) ?? [];
  const used = new Set(), hogs = Array.from({ length: MAX_HOGS }, () => {
    const hat = any(hats), from = any(lists(hat).length ? lists(hat) : ['generic']); let name;
    for (let i = 0; i < 20 && (!name || used.has(name)); i++) name = any(content.names[from]);
    used.add(name);
    return { name, hat };
  });
  return { name: any(names), color, level, count: 4, hogs, voice: level ? any(['Default', 'Classic', 'British', 'Robot', 'Pirate']) : 'Default', flag: level ? 'cpu' : 'hedgewars', grave: any(content.graves), fort: any(content.forts) };
}

// A team that came from someone else, or from storage: only what can be in one
const words = (t, n, otherwise) => String(t ?? '').replace(/[\p{C}]/gu, '').trim().slice(0, n) || otherwise;
const within = (v, a, b, otherwise) => (Number.isInteger(v) && v >= a && v <= b ? v : otherwise);
const of = (list, v, otherwise) => (list.includes(v) ? v : otherwise);
export function cleanTeam(content, t) {
  return { name: words(t.name, 30, 'Hedgehogs'), color: within(t.color, 0, COLORS.length - 1, 0), level: within(t.level, 0, 5, 0), count: within(t.count, 1, MAX_HOGS, 4),
    hogs: Array.from({ length: MAX_HOGS }, (_, i) => ({ name: words(t.hogs?.[i]?.name, 24, `Hog ${i + 1}`), hat: of(content.hats, t.hogs?.[i]?.hat, 'NoHat') })),
    voice: of(content.voices, t.voice, 'Default'), flag: of(content.flags, t.flag, 'hedgewars'), grave: of(content.graves, t.grave, content.graves[0]), fort: of(content.forts, t.fort, content.forts[0]) };
}

export const defaults = () => ({ land: 'random', size: 0, detail: 12, theme: 'Nature', seed: newSeed(), style: '', rules: 'Default', weapons: 'Default', turn: 0, health: 0 });
// The rules and weapons that count, which a style of play may have of its own
export function inForce(content, set) {
  const [r, w] = content.styles[set.style] ?? ['*', '*'];
  const rules = [...(content.rules[r] ?? content.rules[set.rules] ?? content.rules.Default)];
  if (set.turn) rules[TURN] = set.turn;
  if (set.health) rules[HEALTH] = set.health;
  return { rules, weapons: content.weapons[w] ?? content.weapons[w === 'locked' ? 'Default' : set.weapons] ?? content.weapons.Default, fixedRules: r !== '*' ? (content.rules[r] ? r : 'its own') : '', fixedWeapons: w !== '*' ? (content.weapons[w] ? w : 'its own') : '' };
}
const isMap = set => !(set.land in GENERATOR);
export const themeOf = (content, set) => (isMap(set) ? content.maps[set.land].theme : set.theme);

export function landConfig(content, set) {
  const out = [];
  if (isMap(set)) out.push(`emap ${set.land}`);
  out.push(`etheme ${themeOf(content, set)}`, `eseed ${set.seed}`);
  const sized = !isMap(set) && SIZES[set.land] ? set.size : 0;
  out.push(`e$template_filter ${sized}`, `e$feature_size ${set.detail}`, `e$mapgen ${GENERATOR[set.land] ?? 0}`);
  if (set.land === 'maze' || set.land === 'perlin') out.push(`e$maze_size ${sized}`);
  return out;
}

// The whole match, as seen from `seat`: the teams of others are played from afar.
export function describe(content, { teams, set }, seat, { online, spectate }) {
  const { rules, weapons } = inForce(content, set), land = landConfig(content, set);
  const config = [online ? 'TN' : 'TL'];
  if (spectate) config.push('e$spectate 1');
  if (content.styles[set.style]) config.push(`escript Scripts/Multiplayer/${set.style}.lua`);
  config.push(...land.filter(l => !/template_filter|feature_size|mapgen|maze_size/.test(l)));
  config.push(`e$gmflags ${FLAGS.reduce((n, f, i) => n + (rules[i] ? f : 0), 0)}`);
  NUMBERS.forEach((n, i) => config.push(`e$${n} ${rules[25 + i] * (SECONDS.has(n) ? 1000 : 1)}`));
  config.push(...land.filter(l => /template_filter|feature_size|mapgen|maze_size/.test(l)).slice(0, 3), `e$scriptparam ${rules[42] ?? ''}`, ...land.filter(l => /maze_size/.test(l)));
  const packs = new Set(['base', 'theme-' + themeOf(content, set)]);
  if (isMap(set)) packs.add('map-' + set.land);
  teams.forEach((t, i) => {
    const mine = !spectate && t.seat === seat;
    ['loadt', 'prob', 'delay', 'reinf'].forEach((n, k) => config.push(`eamm${n} ${weapons[k]}`));
    if (rules[SHARED] || !rules[PER_HOG]) config.push('eammstore');
    config.push(`eaddteam ${String(i + 1).padStart(32, '0')} ${parseInt(COLORS[t.color], 16)} ${t.name}`, ...(mine ? [] : ['erdriven']),
      `egrave ${t.grave}`, `efort ${t.fort}`, `evoicepack ${t.voice}`, `eflag ${t.flag}`, `eowner ${t.owner}`);
    for (const h of t.hogs.slice(0, t.count)) config.push(`eaddhh ${t.level} ${rules[HEALTH]} ${h.name}`, `ehat ${h.hat}`);
    if (t.voice !== 'Default') packs.add('voice-' + t.voice);
    if (set.land === 'forts') packs.add('fort-' + t.fort);
  });
  const { music = [] } = content.themes[themeOf(content, set)] ?? {};
  return { config, packs: [...packs], music: [...new Set([music[0] ?? 'Nature.ogg', music[1] ?? 'sdmusic.ogg'])] };
}
export const unnamed = teams => { const n = new Map(); return teams.map(t => { const k = n.get(t.name) ?? 0; n.set(t.name, k + 1); return k ? { ...t, name: `${t.name} ${k + 1}` } : t; }); };

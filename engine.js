// Hedgewars' engine: one Match is one run of it, on a canvas of its own.
// It is told what to play in the words of the desktop game's menu, and what
// it says back is either for that menu or for the other players' engines.
const V = '7ff60465d4e7', url = f => `${f}?v=${V}`;
const enc = new TextEncoder(), dec = new TextDecoder();

// ---- Data -----------------------------------------------------------------
const packs = new Map();
// onBytes(n) is told of everything that arrives
async function bytes(path, onBytes = () => {}) {
  const r = await fetch(url(path));
  if (!r.ok) throw new Error(`Couldn't load ${path} (${r.status}).`);
  const parts = []; let n = 0;
  for (const reader = r.body.getReader();;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); n += value.length; onBytes(value.length); }
  const all = new Uint8Array(n); n = 0;
  for (const p of parts) { all.set(p, n); n += p.length; }
  return all;
}
export function pack(name, onBytes) {
  if (!packs.has(name)) {
    const p = bytes(`data/${name}.pack`, onBytes).then(b => {
      const size = new DataView(b.buffer).getUint32(0, true); let at = 4 + size;
      return JSON.parse(dec.decode(b.subarray(4, at))).map(([n, len]) => [n, b.subarray(at, (at += len))]);
    });
    packs.set(name, p); p.catch(() => packs.delete(name));
  }
  return packs.get(name);
}
const song = name => { const k = 'music/' + name; if (!packs.has(k)) { packs.set(k, bytes('data/' + k)); packs.get(k).catch(() => packs.delete(k)); } return packs.get(k); };

let compiled;
export const code = () => (compiled ??= WebAssembly.compileStreaming(fetch(url('hwengine.wasm'))));

// ---- Messages -------------------------------------------------------------
// A message is its length in a byte, and up to 250 bytes
export function message(m) { let b = typeof m === 'string' ? enc.encode(m) : m; if (b.length > 250) b = b.subarray(0, 250); const a = new Uint8Array(b.length + 1); a[0] = b.length; a.set(b, 1); return a; }
export function join(list) { const a = new Uint8Array(list.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of list) { a.set(x, i); i += x.length; } return a; }
export function* split(b) { for (let i = 0; i < b.length; i += 1 + b[i]) yield b.subarray(i + 1, i + 1 + b[i]); }

const KEYS = `up=up left=left right=right down=down precise=left_shift ljump=return hjump=backspace switch=tab ammomenu=mouser
  timer_1=1 timer_2=2 timer_3=3 timer_4=4 timer_5=5 timer_u=n attack=space put=mousel findhh=h cur_u=keypad_8 cur_l=keypad_4 cur_r=keypad_6 cur_d=keypad_2
  zoomin=wheelup zoomout=wheeldown zoomreset=mousem chat=t chat_team=u history=\` voldown=9 volup=0 mute=8 mission=m gearinfo=o rotmask=delete rottags=home pause=p`;
const HELD = new Set(['up', 'left', 'right', 'down', 'precise', 'attack', 'cur_u', 'cur_l', 'cur_r', 'cur_d', 'voldown', 'volup', 'mission']);
const binds = () => [...KEYS.split(/\s+/).map(k => { const [a, b] = k.split('='); return [HELD.has(a) ? '+' + a : a.replace('_team', ' team').replace(/^timer_(\d)/, 'timer $1'), b]; }),
  ...Array.from({ length: 10 }, (_, i) => [`slot ${i < 9 ? i + 1 : ':'}`, 'f' + (i + 1)])];

// ---- A match --------------------------------------------------------------
// what: { config: [messages], packs: [names], music: [names] }
// on: { send(bytes) for the other players, stat(kind, text), end(finished), error(text) }
export class Match {
  constructor(canvas, what, on, { volume = 60, music = true, nick = '' } = {}) {
    Object.assign(this, { canvas, what, on, volume, music, nick, waiting: [], over: false, frames: 0, work: 0 });
  }
  async load(onProgress = () => {}) {
    let got = 0; const more = n => onProgress(got += n);
    const { what } = this, musics = this.music ? what.music : [];
    const [module, ...files] = await Promise.all([code(), ...what.packs.map(p => pack(p, more))]);
    const first = musics.length ? await song(musics[0]).catch(() => null) : null;
    if (this.over) return false;
    const M = this.M = await createHedgewars({
      canvas: this.canvas, noInitialRun: true, fromEngine: b => this.heard(b),
      instantiateWasm: (imports, done) => { WebAssembly.instantiate(module, imports).then(i => done(i, module)); return {}; },
      print() {}, printErr: t => { if (/error|fail|unable|can't|desync/i.test(t)) console.warn('[engine]', t); }, onAbort: t => this.stop(`The game stopped: ${t}`),
    });
    if (this.over) return false;
    const made = new Set(), { FS } = M;
    const put = (n, b) => { const path = '/Data/' + n, dir = path.slice(0, path.lastIndexOf('/')); if (!made.has(dir)) { FS.mkdirTree(dir); made.add(dir); } FS.writeFile(path, b, { canOwn: true }); };
    for (const f of files) for (const [n, b] of f) put(n, b);
    put('Fonts/wqy-zenhei.ttc', files[0].find(f => f[0].startsWith('Fonts/'))[1]);      // 16 MB of Chinese otherwise
    FS.mkdirTree('/user'); FS.mkdirTree('/Data/Music');
    if (first) put('Music/' + musics[0], first);
    for (const m of musics.slice(1)) song(m).then(b => { if (!this.over) put('Music/' + m, b); }).catch(() => {});
    FS.writeFile('/user/settings.ini', '[Binds]\n' + binds().map(([a, b]) => `${a}=${b}`).join('\n') + '\n');
    const [w, h] = this.size();
    M.callMain(['--internal', '--port', '1', '--prefix', '/Data', '--user-prefix', '/user', '--locale', 'en.txt', '--width', String(w), '--height', String(h),
      '--volume', String(this.volume), ...(musics.length ? [] : ['--nomusic']), '--nick', btoa(String.fromCharCode(...enc.encode(this.nick || 'Player')))]);
    this.started = true;
    for (const b of this.waiting.splice(0)) this.give(b);
    return true;
  }
  // Labels have a fixed number of lines, so very fine screens get a little less detail and readable text
  size() { const k = Math.min(devicePixelRatio || 1, Math.max(1, 1200 / this.canvas.clientHeight)); return [Math.round(this.canvas.clientWidth * k), Math.round(this.canvas.clientHeight * k)]; }
  resize() { if (this.started && !this.over) this.M._WebResize(...this.size()); }
  mouse(x, y) { if (this.started && !this.over) { const k = this.canvas.width / this.canvas.clientWidth; this.M._WebMouse(Math.round(x * k), Math.round(y * k)); } }
  // Messages for the engine, from other players
  give(b) {
    if (this.over) return;
    if (!this.started) { this.waiting.push(b); return; }
    const p = this.M._web_in(b.length); this.M.HEAPU8.set(b, p);
  }
  heard(b) {
    if (this.rest) { b = join([this.rest, b]); this.rest = null; }
    const out = []; let i = 0;
    for (; i < b.length && i + b[i] < b.length; i += 1 + b[i]) {
      const m = b.subarray(i + 1, i + 1 + b[i]), kind = String.fromCharCode(m[0]), text = () => dec.decode(m.subarray(1, -2));
      if (kind === 'C') this.give2(join(this.what.config.map(message)));
      else if (kind === '?') this.give2(message('!'));
      else if (kind === 'i') this.on.stat(String.fromCharCode(m[1]), dec.decode(m.subarray(2)));
      else if (kind === 'E') this.stop(text());
      else if (kind === 'q') this.finished = true;
      else if (!'eQHmVvW~'.includes(kind)) out.push(b.subarray(i, i + 1 + b[i]));
    }
    if (i < b.length) this.rest = b.slice(i);
    if (out.length) this.on.send(join(out));
  }
  give2(b) { const p = this.M._web_in(b.length); this.M.HEAPU8.set(b, p); }      // answers the engine is waiting for
  // One picture, at a time in ms; then the computer's hedgehogs get `think` ms
  step(now, think) {
    if (!this.started || this.over) return;
    const a = performance.now();
    try {
      if (!this.M._WebStep(now | 0)) { if (!this.over) this.end(); return; }
      this.M._web_think(think);
    } catch (e) { console.error(e); this.stop('The game stopped: ' + e.message); return; }
    this.frames++; this.work += performance.now() - a;
  }
  stop(text) { if (this.over) return; this.end(text); }
  end(error) {
    if (this.over) return;
    this.over = true;
    setTimeout(() => { try { this.M?._web_quit(); } catch (e) { console.warn(e); } this.M = null; });
    if (document.pointerLockElement) document.exitPointerLock();
    if (error) this.on.error(error); else this.on.end(!!this.finished);
  }
}

// ---- Map previews ---------------------------------------------------------
// Landscapes are drawn by the engine too, from their settings; in a worker, so
// the page stays responsive. Resolves to { alpha: 256x128 bytes, hogs: room for so many }.
let worker, asked = 0; const answers = new Map();
export async function preview(config) {
  worker ??= code().then(module => {
    const w = new Worker(URL.createObjectURL(new Blob([`importScripts(${JSON.stringify(new URL(url('hwengine.js'), location.href).href)});
      let module; onmessage = async ({ data }) => { if (data.module) { module = data.module; return; }
        const out = []; let M, error; const said = [];
        try { M = await createHedgewars({ noInitialRun: true, print() {}, printErr: t => said.push(t), fromEngine: b => out.push(b),
          instantiateWasm: (im, done) => { WebAssembly.instantiate(module, im).then(i => done(i, module)); return {}; } });
        const p = M._web_in(data.bytes.length); M.HEAPU8.set(data.bytes, p);
        M.callMain(['--internal', '--port', '1', '--prefix', '/Data', '--user-prefix', '/', '--landpreview']); } catch (e) { error = String(e?.stack ?? e); }
        if (!error && !out.some(b => b.length === 32768)) error = said.slice(-12).join('\\n') + ' | ' + out.map(b => b.length + ':' + String.fromCharCode(...b.subarray(0, 60))).join(' | ');
        postMessage({ id: data.id, error, picture: out.find(b => b.length === 32768), hogs: out.find(b => b.length === 1)?.[0] }); };`], { type: 'text/javascript' })));
    w.postMessage({ module });
    w.onmessage = ({ data }) => { if (data.error) console.warn('[preview]', data.error); answers.get(data.id)?.(data); answers.delete(data.id); };
    return w;
  });
  const w = await worker, id = ++asked;
  w.postMessage({ id, bytes: join([...config.filter(c => !c.startsWith('etheme ')), '!'].map(message)) });
  return new Promise(r => answers.set(id, r));
}

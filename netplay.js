// The connections between the host and each guest: one channel, in order and
// without loss. Text is JSON, for the room; bytes are for the game engines.
import { host as openRoom, connect as findHost } from './p2p.js?v=7ff60465d4e7';

const options = { app: 'hedgewars-web', log: t => console.log(t) };
const channel = pc => Object.assign(pc.createDataChannel('talk', { negotiated: true, id: 1001, ordered: true }), { binaryType: 'arraybuffer' });
const line = (c, on) => {
  c.addEventListener('message', e => on(typeof e.data === 'string' ? JSON.parse(e.data) : new Uint8Array(e.data)));
  return m => { if (c.readyState === 'open') c.send(m instanceof Uint8Array ? m : JSON.stringify(m)); };
};

// enter(send) is called for each guest, and returns { hear(message), leave() }. Resolves to the room's code.
export function host(enter, more = {}) {
  const guests = new Map(), leave = id => { const g = guests.get(id); guests.delete(id); g?.leave(); };
  return openRoom({ ...options, ...more }, {
    onGuest: (id, pc) => {
      const c = channel(pc); let guest;
      const send = line(c, m => guest.hear(m));
      guest = enter(send);
      guests.set(id, guest);
      c.addEventListener('close', () => leave(id));
    },
    onLeave: leave,
  });
}

// Resolves to send(message) once connected
export async function join(code, hear, { onStatus, onLost = () => {}, onFinding = () => {}, ...more } = {}) {
  let lost = false, send;
  const gone = () => { if (!lost) { lost = true; onLost(); } };
  const finding = findHost(code, { ...options, ...more }, { onStatus, onLost: gone,
    setup: pc => { const c = channel(pc); send = line(c, hear); c.addEventListener('close', gone); addEventListener('pagehide', () => pc.close()); return c; } });
  onFinding(finding);     // has retry()
  const c = await finding;
  if (c.readyState !== 'open') await new Promise(r => c.addEventListener('open', r, { once: true }));
  return send;
}

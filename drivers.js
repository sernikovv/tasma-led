// One entry per controller family. Everything here except BJ_LED comes from other people's reverse engineering
// (credits in README.md) and has not been tried on real hardware with this app.
//
// A driver turns "red at 50%" into packets; index.html finds the right driver and sends them. Fields:
//   services, char   where to write (char can be a list of alternatives); notify, read: extra characteristics
//   names            advertised names that belong to this family; prefixes: the same for the browser's device list
//   power(on, s)     color(rgb, brightness, s)     effect(id, speed 1-10, brightness, s)     -> list of packets
//   effects          [{ type, name, id }]
//   setup(s)         async, runs after connecting; may return the id of a better matching driver
//   wrap(packet, s)  envelope or encryption, applied last (may be async)
//   whole            always send every packet, even those that did not change
//   timers(t, now)   daily timers kept by the strip itself
// A packet is a Uint8Array, or { data, to } for another characteristic, or { pause } in ms. s is the session.
import {
  SERVICE, CHARACTERISTIC, powerPacket, colorPacket, effectPacket, clockPacket, timerPacket, rgbToHsv, EFFECT_ORDERS,
} from './protocol.js?v=3';

const uuid = short => `0000${short}-0000-1000-8000-00805f9b34fb`;
const by = (...bytes) => Uint8Array.from(bytes);
const F = 0xff;
const sum = bytes => bytes.reduce((a, b) => a + b, 0) & 0xff;
const summed = (...bytes) => by(...bytes, sum(bytes));
const ascii = text => [...text].map(c => c.charCodeAt(0));
const scale = (rgb, percent) => rgb.map(v => Math.round(v * percent / 100));
const clamp = (v, min, max) => Math.min(max, Math.max(min, Math.round(v)));
const pct = v => clamp(v, 1, 100);
const from100 = (v, max, min = 1) => clamp(v * max / 100, min, max);
const u16 = v => [v >> 8, v & 0xff];
const clock = time => time.split(':').map(Number);
const hsv = rgb => { const { hue, sat } = rgbToHsv(...rgb); return [Math.round(hue) % 360, Math.round(sat)]; };

/* ---------- Effect lists ---------- */
const COLORS = ['Czerwony', 'Zielony', 'Niebieski', 'Żółty', 'Błękitny', 'Fioletowy', 'Biały'];
const SETS = ['7 kolorów', 'RGB', 'Żółty, błękitny, fioletowy'];
const list = (type, first, names, step = 1) => names.map((name, i) => ({ type, name, id: first + i * step }));
const both = (type, first, names) => // forward and backward versions sit next to each other
  names.flatMap((name, i) => [{ type, name: `${name} →`, id: first + i * 2 }, { type, name: `${name} ←`, id: first + i * 2 + 1 }]);
const numbered = (first, last, word = 'Efekt', type = 'Efekty') =>
  Array.from({ length: last - first + 1 }, (_, i) => ({ type, name: `${word} ${first + i}`, id: first + i }));
// The 22 classic RGB effects, in the order used by most cheap controllers.
const classic = first => EFFECT_ORDERS[1].map((effect, i) => ({ ...effect, id: first + i }));
// The same effects in the older Zengge order.
const magicHome = [
  ...list('Przenikanie', 0x25, ['7 kolorów', ...COLORS, 'Czerwony i zielony', 'Czerwony i niebieski', 'Zielony i niebieski']),
  ...list('Stroboskop', 0x30, ['Wszystkie kolory', ...COLORS]),
  ...list('Skoki', 0x38, ['7 kolorów']),
];
const SIX_TO = ['6 kolorów i czerwony', '6 kolorów i zielony', '6 kolorów i niebieski', '6 kolorów i błękitny',
  '6 kolorów i żółty', '6 kolorów i fioletowy', '6 kolorów i biały'];
const WATER = [...SETS, 'Czerwony i zielony', 'Zielony i niebieski', 'Żółty i niebieski', 'Żółty i błękitny', 'Błękitny i fioletowy', 'Biały'];
const pixelStart = [
  ...both('Przejścia', 3, [...SETS, ...SIX_TO]),
  ...both('Ogon', 23, ['7 kolorów', ...COLORS]),
  ...both('Płynąca woda', 39, WATER),
];
const melkEffects = [
  ...list('Podstawowe', 0, ['Automatycznie', 'Magia →', 'Magia ←']), ...list('Podstawowe', 212, ['Energia']),
  ...list('Skoki', 193, SETS), ...list('Stroboskop', 196, SETS),
  ...list('Przenikanie', 199, ['7 kolorów', 'Czerwony i żółty', 'Czerwony i fioletowy', 'Zielony i błękitny', 'Zielony i żółty', 'Niebieski i fioletowy']),
  ...list('Sceny', 1001, ['Wschód słońca', 'Zachód słońca', 'Urodziny', 'Świeca', 'Fajerwerki', 'Impreza']),
  ...list('Sceny', 1008, ['Gwiaździste niebo', 'Romantycznie', 'Dyskoteka', 'Tęcza', 'Film', 'Boże Narodzenie']),
  ...list('Sceny', 1016, ['Ocean', 'Las', 'Czytanie', 'Praca']), ...list('Sceny', 1023, ['Śnieg', 'Ogień', 'Błyskawice']),
  ...list('Markiza', 205, COLORS), ...pixelStart,
  ...both('Kurtyna', 57, [...SETS, ...COLORS]), ...both('Wyścig', 77, SETS), ...both('Fala', 83, SETS),
  ...both('Bieg', 89, [...COLORS, ...SETS]),
  ...both('Przepływ', 143, COLORS.slice(0, 6).map(c => `Biały, ${c.toLowerCase()}, biały`)),
  ...both('Przepływ', 155, COLORS.slice(0, 6).map(c => `${c}, biały, ${c.toLowerCase()}`)),
  ...both('Zalewanie', 181, [...SETS, ...SETS.map(s => `${s}, kurtyna`)]),
];
const dmxEffects = [
  ...list('Podstawowe', 255, ['Automatycznie']), ...list('Podstawowe', 1, ['Marzenie →', 'Marzenie ←']),
  ...list('Skoki', 75, SETS), ...list('Stroboskop', 78, SETS),
  ...list('Przenikanie', 81, ['7 kolorów', 'Czerwony i żółty', 'Czerwony i fioletowy', 'Zielony i błękitny', 'Zielony i żółty', 'Niebieski i fioletowy']),
  ...pixelStart,
  ...both('Kurtyna', 57, SETS), ...both('Reflektor', 63, SETS), ...both('Trzepotanie', 69, SETS),
  ...list('Zamykanie kurtyny', 87, COLORS), ...list('Otwieranie kurtyny', 94, COLORS), ...list('Wyścig', 101, COLORS),
  ...both('Bieg', 108, [...COLORS, ...SETS]),
  ...both('Przepływ', 161, COLORS.slice(0, 6).map(c => `Biały, ${c.toLowerCase()}, biały`)),
  ...both('Przepływ', 173, COLORS.slice(0, 6).map(c => `${c}, biały, ${c.toLowerCase()}`)),
  ...both('Zalewanie', 199, [...SETS, ...SETS.map(s => `${s}, kurtyna`)]),
];
const FIRE = ['Czerwono-żółty', 'Czerwono-fioletowy', 'Zielono-żółty', 'Zielono-błękitny', 'Niebiesko-fioletowy', 'Niebiesko-błękitny'];
const banlanx2Effects = [
  ...list('Tęcza', 1, ['Tęcza', 'Tęczowy meteor', 'Tęczowe gwiazdy', 'Tęczowy obrót']), ...list('Ogień', 5, FIRE),
  ...list('Kometa', 0x0b, COLORS), ...list('Meteor', 0x12, COLORS), ...list('Fala', 0x2e, COLORS), ...list('Gwiazdy', 0x4a, COLORS),
  ...list('Oddech', 0x5e, COLORS), ...list('Układanie', 0x65, COLORS), ...list('Stos', 0x6c, COLORS), ...list('Wirująca kometa', 0x79, COLORS),
  ...list('Wirujący punkt', 0x80, COLORS), ...list('Wirujący odcinek', 0x87, COLORS), ...list('Przenikanie', 0x8e, ['Wszystkie kolory']),
];
const banlanx3Effects = [
  ...list('7 kolorów', 1, ['Przenikanie', 'Skoki', 'Oddech', 'Stroboskop']), ...list('Oddech', 5, COLORS), ...list('Stroboskop', 12, COLORS),
];
const banlanx60Effects = list('Efekty', 1, ['Tęcza', 'Tęczowe gwiazdy', 'Migotanie', 'Ogień', 'Układanie', 'Kometa', 'Fala', 'Pościg',
  'Czerwony, niebieski, biały', 'Zielony, żółty, biały', 'Czerwony, zielony, biały', 'Czerwony i żółty', 'Czerwony i biały', 'Zielony i biały',
  'Przenikanie', 'Wycieranie', 'Oddech', 'Wycieranie 2', 'Wycieranie 3', 'Wycieranie 4', 'Deszcz meteorów', 'Deszcz meteorów 2', 'Punkty', 'Bloki']);
const sp6PixelEffects = [
  ...list('Tęcza', 1, ['Tęcza', 'Tęczowy meteor', 'Tęczowa kometa', 'Tęczowe odcinki', 'Tęczowa fala', 'Tęczowe skoki', 'Tęczowe gwiazdy', 'Tęczowy obrót']),
  ...list('Ogień', 9, FIRE), ...list('Kometa', 0x0f, COLORS), ...list('Meteor', 0x16, COLORS), ...list('Fala', 0x32, COLORS), ...list('Gwiazdy', 0x4e, COLORS),
];
const sp6PlainEffects = [...list('7 kolorów', 1, ['Skoki', 'Oddech', 'Stroboskop', 'Bicie serca', 'Przenikanie']), ...list('Oddech', 6, COLORS)];
const mrStarEffects = [
  ...list('Podstawowe', 1, ['Automatycznie', 'Symfonia', 'Energia', 'Kolorowe skoki']), ...list('Podstawowe', 7, ['Stroboskop 7 kolorów']),
  ...list('Podstawowe', 10, ['Przenikanie 7 kolorów']), ...list('Podstawowe', 26, ['Trzepotanie', 'Trzepotanie RGB']),
  ...list('Podstawowe', 29, ['Zalewanie', 'Zalewanie RGB', 'Zalewanie: żółty, błękitny, fioletowy', 'Zalewanie, kurtyna']),
  ...list('Kurtyna', 35, [...SETS, ...COLORS]),
  ...list('Oddech', 45, [...SETS, 'Czerwony', 'Zielony', 'Niebieski', 'Błękitny', 'Żółty', 'Fioletowy', 'Biały']),
  ...list('Płynąca woda', 55, [...SETS, 'Czerwony i zielony', 'Zielony i niebieski', 'Żółty i niebieski', 'Żółty i błękitny', 'Niebieski i fioletowy']),
  ...list('Ogon', 76, ['7 kolorów', ...COLORS]), ...list('Bieg', 84, [...COLORS, ...SETS]),
];

/* ---------- Encryption (Govee, iDeal LED) ---------- */
const subtle = () => globalThis.crypto.subtle;
const aesKey = key => subtle().importKey('raw', by(...key), 'AES-CBC', false, ['encrypt', 'decrypt']);
const ZERO_IV = { name: 'AES-CBC', iv: new Uint8Array(16) };

// Browsers offer no plain single-block AES, but the first block of CBC with a zero IV is exactly that.
export async function aesEncrypt(key, block) {
  return new Uint8Array(await subtle().encrypt(ZERO_IV, await aesKey(key), block)).slice(0, 16);
}
export async function aesDecrypt(key, block) {
  // CBC insists on valid padding, so append a block that decrypts to a full block of it.
  const padding = await aesEncrypt(key, block.map(b => b ^ 16));
  return new Uint8Array(await subtle().decrypt(ZERO_IV, await aesKey(key), by(...block, ...padding)));
}
function rc4(key, data) {
  const box = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 0, j = 0; i < 256; i++) {
    j = (j + box[i] + key[i % key.length]) & 255;
    [box[i], box[j]] = [box[j], box[i]];
  }
  let i = 0, j = 0;
  return data.map(byte => {
    i = (i + 1) & 255;
    j = (j + box[i]) & 255;
    [box[i], box[j]] = [box[j], box[i]];
    return byte ^ box[(box[i] + box[j]) & 255];
  });
}
export const goveeEncrypt = async (key, frame) => by(...await aesEncrypt(key, frame.slice(0, 16)), ...rc4(key, frame.slice(16)));
export const goveeDecrypt = async (key, frame) => by(...await aesDecrypt(key, frame.slice(0, 16)), ...rc4(key, frame.slice(16)));

/* ---------- Envelopes shared by several families ---------- */
const elkTimers = weekday => ({ on, off }, now) => {
  const timer = ({ enabled, time }, kind) => by(0x7e, weekday ? 0 : 7, 0x82, ...clock(time), 0, kind, enabled ? 0xff : 0x7f, 0xef);
  const day = weekday && !now.getDay() ? 7 : now.getDay(); // ELK counts Sunday as 7, MELK as 0
  return [by(0x7e, weekday ? 0 : 6, 0x83, now.getHours(), now.getMinutes(), now.getSeconds(), day, 0, 0xef), timer(on, 0), timer(off, 1)];
};
const FFF0 = { services: [uuid('fff0')], char: uuid('fff3') };
const FFE0 = { services: [uuid('ffe0')], char: uuid('ffe1'), gap: 50 };

const elk = {
  ...FFF0, notify: uuid('fff4'), effectBrightness: true, effects: classic(0x87), timers: elkTimers(true),
  power: on => [on ? by(0x7e, 4, 4, 0xf0, 0, 1, F, 0, 0xef) : by(0x7e, 4, 4, 0, 0, 0, F, 0, 0xef)],
  bright: v => by(0x7e, 4, 1, pct(v), F, F, F, 0, 0xef),
  color(rgb, v) { return [by(0x7e, 7, 5, 3, ...rgb, 0x10, 0xef), this.bright(v)]; },
  effect(id, speed, v) { return [by(0x7e, 5, 3, id, 3, F, F, 0, 0xef), by(0x7e, 4, 2, speed * 10, F, F, F, 0, 0xef), this.bright(v)]; },
};
const elkLongPower = on => [on ? by(0x7e, 7, 4, F, 0, 1, 2, 1, 0xef) : by(0x7e, 7, 4, 0, 0, 0, 2, 1, 0xef)];
const melk = {
  ...elk, effects: melkEffects, timers: elkTimers(false),
  setup: async s => { await s.send(by(0x7e, 7, 0x83)); await s.send(by(0x7e, 4, 4)); },
  bright: v => by(0x7e, 4, 1, pct(v), 1, F, F, 0, 0xef),
  effect(id, speed, v) {
    return [id > 1000 ? by(0x7e, 5, 0x31, id - 1000, 7, F, F, 1, 0xef) : by(0x7e, 5, 3, id, 6, F, F, 0, 0xef),
      by(0x7e, 4, 2, speed * 10, F, F, F, 0, 0xef), this.bright(v)];
  },
};

// The LED LAMP app: one app, seven envelopes. head and tail differ, and so does the padding.
const lampLogin = async s => {
  const now = new Date();
  await s.pause(300);
  await s.send(by(0x2a, 2, 0xa1, 0x23, 0x45, 0x67, (now.getDay() || 7) << 5 | now.getHours(), now.getMinutes(), 0xaf));
};
const lamp = {
  ...FFE0, setup: lampLogin, effectBrightness: true, effects: [...classic(135), ...list('Oddech', 157, ['7 kolorów'])],
  power: on => [by(0x7e, F, 4, +on, 0, F, F, 0, 0xef)],
  color: (rgb, v) => [by(0x7e, F, 5, 3, ...rgb, F, 0xef), by(0x7e, F, 1, pct(v), 0, F, F, F, 0xef)],
  effect: (id, speed, v, s) => [
    /^LEDBLE-03/i.test(s.name) ? by(0x7e, 3, id, 0, F, F, F, F, 0xef) : by(0x7e, F, 3, id, 3, F, F, F, 0xef),
    by(0x7e, F, 2, speed * 10, 0, F, F, F, 0xef), by(0x7e, F, 1, pct(v), 0, F, F, F, 0xef)],
};
const dmx = {
  ...lamp, effects: dmxEffects,
  power: (on, s) => [by(0x7b, /^LEDCAR-01/i.test(s.name) ? F : 4, 4, +on, F, F, F, F, 0xbf)],
  bright: v => by(0x7b, F, 1, from100(v, 32), pct(v), 0, F, F, 0xbf),
  color(rgb, v) { return [by(0x7b, F, 7, ...rgb, 0, F, 0xbf), this.bright(v)]; },
  effect(id, speed, v) { return [by(0x7b, F, 3, id, F, F, F, F, 0xbf), by(0x7b, F, 2, speed * 10, F, 0, F, F, 0xbf), this.bright(v)]; },
};
const dmxShort = {
  ...lamp, effects: dmxEffects,
  power: on => [by(0x7b, 4, +on, F, F, F, F, F, 0xbf)],
  bright: v => by(0x7b, 1, pct(v), 0, F, F, F, F, 0xbf),
  color(rgb, v) { return [by(0x7b, 7, ...rgb, 0, F, F, 0xbf), this.bright(v)]; },
  effect(id, speed, v) { return [by(0x7b, 3, id, F, F, F, F, F, 0xbf), by(0x7b, 2, speed * 10, 0, F, F, F, F, 0xbf), this.bright(v)]; },
};

/* Zengge: Triones (old) and LEDnetWF (new) */
const slow31 = speed => clamp(31 - (speed - 1) * 30 / 9, 1, 31); // 1 is fastest
const triones = {
  gap: 60, chunk: 20, effects: magicHome,
  power: on => [by(0xcc, on ? 0x23 : 0x24, 0x33)],
  color: (rgb, v) => [by(0x56, ...scale(rgb, v), 0, 0xf0, 0xaa)],
  effect: (id, speed) => [by(0xbb, id, slow31(speed), 0x44)],
};
const packedHs = rgb => { const [hue, sat] = hsv(rgb); return u16(hue << 7 | sat); };
const zenggeWrap = command => (data, s) => {
  s.seq = (s.seq ?? 0) + 1 & 0xff;
  return by(0, s.seq, 0x80, 0, ...u16(data.length), data.length + 1, command, ...data);
};
export const ZENGGE_KINDS = {
  'zengge-simple': [4, 6, 7, 8, 14, 16, 26, 27, 30, 32, 37, 38, 39, 41, 51, 53, 59, 60, 68, 72, 84, 91],
  'zengge-ring': [29, 83],
};
const zengge = {
  services: [uuid('ffff')], char: uuid('ff01'), notify: uuid('ff02'), gap: 30, wrap: zenggeWrap(0x0b), effectBrightness: true,
  effects: numbered(1, 100),
  async setup(s) { // the reply to a state query names the product, which decides the command set
    const reply = s.next(bytes => zenggeState(bytes), 1500);
    await s.send(zenggeWrap(0x0a)(by(0x81, 0x8a, 0x8b, 0x96), s), { raw: true });
    const state = zenggeState(await reply ?? by());
    if (!state) return;
    s.firmware = state[10];
    for (const id in ZENGGE_KINDS) if (ZENGGE_KINDS[id].includes(state[1])) return id;
  },
  power: (on, s) => [s.firmware < 5
    ? summed(0x71, on ? 0x23 : 0x24, 0x0f)
    : summed(0x3b, on ? 0x23 : 0x24, 0, 0, 0, 0, 0, 0, 0, 0x32, 0, 0)],
  color: (rgb, v) => [summed(0x3b, 0xa1, ...packedHs(rgb), pct(v), 0, 0, 0, 0, 0, 0, 0)],
  effect: (id, speed, v) => [summed(0x42, id, speed * 10, pct(v))],
};
export function zenggeState(bytes) { // 14 bytes starting with 81, raw or as hex inside JSON
  const text = String.fromCharCode(...bytes).match(/"payload"\s*:\s*"([0-9a-f]+)"/i)?.[1];
  const data = text ? by(...text.match(/../g).map(h => parseInt(h, 16))) : bytes.slice((bytes[0] & 3) === 1 ? 9 : 8);
  return data[0] === 0x81 && data.length >= 14 ? data : null;
}
// Newer Zengge controllers (names IOTBT...) speak one of three dialects and do not say which.
const iotbt = {
  ...zengge, names: null, prefixes: [], setup: undefined, services: [uuid('ffff'), uuid('5a02')], wrap: zenggeWrap(0x0a),
};
const segmentColor = (rgb, v) =>
  [by(0xe1, 3, 0, 0x14, 0, 0, 0x14, ...Array(20).fill([0xa1, ...packedHs(rgb), pct(v)]).flat())];
const PALETTE = [[255, 0, 0], [255, 128, 0], [255, 255, 0], [0, 255, 0], [0, 255, 255], [0, 0, 255], [255, 0, 255]];
const segments = {
  ...iotbt, effects: list('Efekty', 1, ['Fala', 'Meteor', 'Smuga', 'Układanie', 'Woda', 'Pościg', 'Wyścig', 'Cykl', 'Oddech', 'Skoki']),
  color: segmentColor,
  effect: (id, speed, v) => [by(0xe1, 1, 0, pct(v), id, 0, 1, 100, speed * 10, 0, 0xa1, 0, 0, 0,
    PALETTE.length, ...PALETTE.flatMap(c => [0xa1, ...packedHs(c), 100]))],
};

/* BanlanX / SP controllers */
const sp6 = {
  services: [uuid('e0ff'), uuid('ffe0')], char: uuid('ffe1'), gap: 50, effectBrightness: true,
  frame: (cmd, ...data) => by(0x53, cmd, 0, 1, 0, data.length, ...data),
  power(on) { return [this.frame(0x50, +on)]; },
  color(rgb, v) { return [this.frame(0x53, 1, 1), this.frame(0x52, ...rgb, from100(v, 255))]; },
  effect(id, speed, v) { return [this.frame(0x53, 3, id), this.frame(0x54, speed), this.frame(0x51, 0, from100(v, 255))]; },
};
const sp60 = (...heads) => ({
  ...FFE0, effectBrightness: true, effects: banlanx60Effects,
  power: on => heads.map(h => by(h[0], h[1], 2, h[2], +on)),
  color: (rgb, v) => heads.flatMap(h => [by(h[0], h[1] + 7, 5, h[2], ...rgb, F), by(h[0], h[1] + 3, 2, h[2], from100(v, 255))]),
  effect: (id, speed, v) => heads.flatMap(h => [
    by(h[0], h[1] + 1, 2, h[2], id), by(h[0], h[1] + 4, 2, h[2], speed), by(h[0], h[1] + 3, 2, h[2], from100(v, 255))]),
});

/* Govee */
const xored = bytes => {
  const frame = new Uint8Array(20);
  frame.set(bytes);
  frame[19] = frame.reduce((a, b) => a ^ b, 0);
  return frame;
};
const GOVEE_KEY = ascii('MakingLifeSmarte');
const GOVEE_OLD = 'H6104 H6105 H6107 H6127 H6129 H6165 H6166 H6185 H7310 H7312 H7317 H7318';
const GOVEE_PLAIN = `H6002 H6004 H6005 H6006 H6008 H6009 H600A H600B H600C H600D H6010 H6011 H6013 H601A H601B H601C H601D H6022 H6050
  H6051 H6052 H6055 H6057 H6058 H6059 H6069 H6073 H6078 H6109 H6110 H6113 H6114 H6118 H6121 H6138 H6139 H613G H6141 H6142 H6148 H614B H614E
  H6154 H6159 H615A H615B H615C H615D H615E H6160 H616B H6170 H6178 H6179 H6181 H6182 H6188 H6192 H6194 H6195 H6196 H7040`;
// These count brightness to about 255, all others to 100.
const GOVEE_255 = `${GOVEE_OLD} H6005 H6118 H6121 H613G H6148 H6170 H6188 H6194 H6141 H6142 H6154 H6195 H6196`;
const goveeModel = name => { // Govee_H6117_12AB, GVH6117ABCD or GV6117ABCD
  const model = name.toUpperCase().match(/(?:_|^GV)([BHR]?\d[0-9A-Z]{3})/)?.[1];
  return model?.length === 4 ? `H${model}` : model;
};
const govee = {
  services: ['00010203-0405-0607-0809-0a0b0c0d1910'], char: '00010203-0405-0607-0809-0a0b0c0d2b11',
  notify: '00010203-0405-0607-0809-0a0b0c0d2b10', info: '00010203-0405-0607-0809-0a0b0c0d2b12',
  gap: 50, noSpeed: true, effectBrightness: true,
  effects: [...list('Sceny', 0, ['Wschód słońca', 'Zachód słońca']), ...list('Sceny', 4, ['Film']), ...list('Sceny', 7, ['Romantycznie', 'Migotanie', 'Blask świecy']),
    ...list('Sceny', 15, ['Płatki śniegu']), ...list('Sceny', 17, ['Tęcza'])],
  async setup(s) {
    const info = await s.read(govee.info).catch(() => null); // older models lack this characteristic
    const version = info && (info[0] === 1 || info[0] === 2) ? info[1] : 0;
    if (!version) return;
    if (version !== 1) throw new Error('unsupported-encryption');
    const hello = step => goveeEncrypt(GOVEE_KEY, xored([0xe7, step, ...globalThis.crypto.getRandomValues(new Uint8Array(17))]));
    const reply = s.next(bytes => bytes.length === 20, 4000);
    await s.send(await hello(1), { raw: true });
    const answer = await reply;
    const plain = answer && await goveeDecrypt(GOVEE_KEY, answer);
    if (plain?.[0] !== 0xe7 || plain[1] !== 1) throw new Error('unsupported-encryption');
    const done = s.next(bytes => bytes.length === 20, 4000);
    await s.send(await hello(2), { raw: true });
    if (!await done) throw new Error('unsupported-encryption');
    s.key = plain.slice(2, 18);
  },
  wrap: (data, s) => s.key ? goveeEncrypt(s.key, data) : data,
  keepAlive: xored([0xaa, 1]),
  power: on => [xored([0x33, 1, +on])],
  bright: (v, s) => xored([0x33, 4, GOVEE_255.includes(goveeModel(s.name) ?? '-') ? from100(v, 254, 20) : pct(v)]),
  scheme(s) {
    const model = goveeModel(s.name);
    return !model ? 'segments' : GOVEE_OLD.includes(model) ? 'old' : GOVEE_PLAIN.includes(model) ? 'plain' : 'segments';
  },
  color(rgb, v, s) {
    const payload = { old: [2, ...rgb], plain: [0x0d, ...rgb], segments: [0x15, 1, ...rgb, 0, 0, 0, 0, 0, F, F, F] }[this.scheme(s)];
    return [xored([0x33, 5, ...payload]), this.bright(v, s)];
  },
  effect(id, speed, v, s) { return [xored([0x33, 5, 4, id]), this.bright(v, s)]; },
};

/* iDeal LED */
const IDEAL_KEY = by(0x34, 0x52, 0x2a, 0x5b, 0x7a, 0x6e, 0x49, 0x2c, 0x08, 0x09, 0x0a, 0x9d, 0x8d, 0x2a, 0x23, 0xf8);
const idealChar = end => `d44bc439-abfd-45a2-b575-9254161296${end}`;
const block = (...bytes) => { const out = new Uint8Array(16); out.set(bytes); return out; };
const ideal = {
  services: [uuid('fff0')], char: idealChar('00'), notify: idealChar('01'), colors: idealChar('0a'), gap: 60, effectBrightness: true,
  wrap: data => aesEncrypt(IDEAL_KEY, data),
};
const IDEAL_PALETTE = [[255, 0, 0], [255, 162, 0], [255, 255, 0], [0, 255, 0], [0, 0, 255], [255, 0, 255], [255, 255, 255]];

/* DayBetter */
export function crc16(bytes) {
  let crc = 0xffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = crc & 1 ? crc >> 1 ^ 0xa001 : crc >> 1;
  }
  return [crc & 0xff, crc >> 8];
}
const dayFrame = (cmd, ...data) => {
  const body = [0xa0, cmd, data.length + 3, ...data];
  return by(...body, ...crc16(body));
};
const day = {
  response: true, gap: 50,
  async setup(s) {
    const reply = s.next(b => b[0] === 0xa0 && b[1] === 0 && b.length >= 10, 3000);
    await s.send(dayFrame(0, ...ascii('CCHIP')));
    const challenge = await reply;
    if (!challenge) return; // some firmware may work without it
    const done = s.next(b => b[0] === 0xa0 && b[1] === 1, 3000);
    await s.send(dayFrame(1, ...ascii('CCHIP'), challenge[8] ^ 0x24, challenge[9] ^ 0x4c));
    await done;
  },
  power: on => [dayFrame(0x11, +on)],
};
const dayQc = {
  ...day, effectBrightness: true, effects: classic(9),
  color: (rgb, v) => [dayFrame(0x12, 1, 0), dayFrame(0x15, ...rgb, 0), dayFrame(0x13, pct(v))],
  effect: (id, speed, v) => [dayFrame(0x12, id, F), dayFrame(0x16, speed * 10), dayFrame(0x13, pct(v))],
};
const SEGMENTS20 = Array.from({ length: 20 }, (_, i) => i + 1); // higher numbers are unsafe on this firmware
const dayHc = {
  ...day, effects: [],
  color: (rgb, v) => [dayFrame(0x12, 0xc8), { pause: 50 }, dayFrame(4, ...rgb, ...SEGMENTS20), dayFrame(3, pct(v), ...SEGMENTS20)],
};
const dayUuids = pid => ({ services: [uuid(`e0${pid}`)], char: uuid(`a0${pid}`), notify: uuid(`f0${pid}`) });

/* BLEDIM */
const RAINBOW = [[255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 0], [255, 0, 255], [0, 255, 255], [255, 255, 255]];
const gaps = colors => colors.flatMap(c => [c, [0, 0, 0]]);
const BLEDIM_SCENES = [ // name, fade, colours, strobe
  ['Skoki, 7 kolorów', 0, RAINBOW], ['Skoki, 3 kolory', 0, RAINBOW.slice(0, 3)],
  ['Przenikanie, 7 kolorów', 1, RAINBOW], ['Przenikanie, 3 kolory', 1, RAINBOW.slice(0, 3)],
  ['Błyski, 3 kolory', 0, gaps(RAINBOW.slice(0, 3))], ['Pulsowanie, 7 kolorów', 1, gaps(RAINBOW)],
  ['Czerwony oddech', 1, gaps([RAINBOW[0]])], ['Policja', 0, gaps([RAINBOW[0], RAINBOW[2]]), 255],
];
const bledimScene = (fade, speed, brightness, colors, strobe = 0) => {
  const data = new Uint8Array(73); // command, then a 72-byte scene
  data.set([0x82, fade, speed, brightness, colors.length, 0, 0, strobe]);
  colors.forEach((c, i) => data.set([0, ...c], 17 + i * 4));
  return data;
};

const hue16 = rgb => { const [hue, sat] = hsv(rgb); return [...u16(hue), ...u16(sat * 10)]; };
const mrStar = (op, ...args) => by(0xbc, op, args.length, ...args, 0x55);
const ks14 = (head, a, b, tail) => by(head, a, ...b, ...Array(6 - b.length).fill(F), tail);

// Philips Hue wants CIE xy coordinates.
export function hueXy(rgb) {
  const [r, g, b] = rgb.map(v => (v /= 255) > .04045 ? ((v + .055) / 1.055) ** 2.4 : v / 12.92);
  const X = r * .4124 + g * .3576 + b * .1805, Y = r * .2126 + g * .7152 + b * .0722, Z = r * .0193 + g * .1192 + b * .9505;
  const total = X + Y + Z;
  return [X, Y].flatMap(v => { const n = Math.round((total ? v / total : 1 / 3) * 65535); return [n & 0xff, n >> 8]; });
}
const hueChar = n => `932c32bd-000${n}-47a2-835a-a8d455b859dd`;

/* ---------- Registry ---------- */
// Order matters: when several drivers fit, a matching name wins, then the first one listed.
const REGISTRY = {
  bj: {
    label: 'BJ_LED', brands: 'BJ_LED, BojiaLed, MohuanLED', proven: true, prefixes: ['BJ_LED'], names: /^BJ_LED/i,
    services: [SERVICE], char: CHARACTERISTIC, gap: 40,
    effects: null, // the user can swap the order, so index.html builds this list
    power: on => [powerPacket(on)], color: (rgb, v) => [colorPacket(rgb, v)], effect: (id, speed) => [effectPacket(id, speed)],
    timers: ({ on, off }, now) => [clockPacket(now), timerPacket(true, on.enabled, on.time), timerPacket(false, off.enabled, off.time)],
  },

  /* fff0 / fff3 */
  'elk-dm': { ...elk, gap: 300, label: 'ELK-BLEDDM', brands: 'ELK-BLEDDM', prefixes: ['ELK-BLEDDM'], names: /^ELK-BLEDDM/i },
  'elk-b': {
    ...elk, label: 'ELK-BLEDOB / BLEDOM0E', brands: 'ELK-BLEDOB, ELK-BLEDOM0E', prefixes: ['ELK-BLEDOB'], names: /^ELK-(BLEDOB|BLEDOM0E)/i,
    power: elkLongPower, bright: v => by(0x7e, 4, 1, pct(v), 1, F, 2, 1, 0xef),
  },
  'elk-bulb': {
    ...elk, label: 'ELK-BULB / LAMPL', brands: 'ELK-BULB, ELK-LAMPL', prefixes: ['ELK-BULB', 'ELK-LAMPL'], names: /^ELK-(BULB|LAMPL)/i,
    power: on => [on ? by(0x7e, 0, 4, 1, 0, 0, 0, 0, 0xef) : by(0x7e, 0, 4, 0, 0, 0, F, 0, 0xef)],
  },
  ks03: {
    ...FFF0, label: 'KeepSmile KS03-', brands: 'KeepSmile', prefixes: ['KS03-'], names: /^KS03-/i, effectBrightness: true,
    effects: list('Sceny', 0x80, ['Skoki, 7 kolorów', 'Skoki, 3 kolory', 'Przenikanie, 7 kolorów', 'Przenikanie, 3 kolory', 'Błyski', 'Automatycznie']),
    power: on => [by(0x7e, 4, 4, on ? 0xf0 : 0x10, 1, +on, F, 0, 0xef)],
    bright: v => by(0x7e, 4, 1, pct(v), F, F, F, 0, 0xef),
    color(rgb, v) { return [by(0x7e, 7, 5, 3, ...rgb.map(c => Math.round(c * 100 / 255)), 0, 0xef), this.bright(v)]; },
    effect(id, speed, v) { return [by(0x7e, 5, 3, id, 3, F, F, 0, 0xef), by(0x7e, 4, 2, speed * 10, F, F, F, 0, 0xef), this.bright(v)]; },
  },
  mrstar: {
    ...FFF0, label: 'MR Star / FINDN', brands: 'MR Star, FINDN', prefixes: ['GATT--DEMO'], names: /^GATT--DEMO/i, effectBrightness: true,
    effects: mrStarEffects,
    power: on => [mrStar(1, +on)],
    bright: v => mrStar(5, ...u16(from100(v, 1000, 100)), 0, 0, 0, 0),
    color(rgb, v) { return [mrStar(4, ...hue16(rgb), 0, 0), this.bright(v)]; },
    effect(id, speed, v) { return [mrStar(6, ...u16(id)), mrStar(8, speed * 10), this.bright(v)]; },
    timers: ({ on, off }, now) => [
      by(0xbc, 0x0b, 7, ...u16(now.getFullYear()), now.getMonth() + 1, now.getDate(), now.getHours(), now.getMinutes(), now.getSeconds(), 0x55, now.getDay() || 7),
      ...[on, off].map((t, i) => mrStar(0x0d, 1, 1 - i, +t.enabled, t.enabled ? 0x7f : 0xff, ...clock(t.time)))],
  },
  'melk-21': {
    ...melk, label: 'MELK-OF21 / OG10', brands: 'MELK-OF21, MELK-OG10', prefixes: [], names: /^MELK-O(F21|G10)/i, power: elkLongPower,
    async setup(s) {
      const now = new Date();
      await s.send(by(0x7e, 6, 0x83, now.getHours(), now.getMinutes(), now.getSeconds(), now.getDay(), 0, 0xef));
      await s.send(by(0x7e, 7, 0x37, F, F, F, 0, F, 0xef));
    },
  },
  melk: {
    ...melk, label: 'MELK (Magic Lantern, LotusLamp X)', brands: 'MELK, Magic Lantern, LotusLamp X, duoCo StripX, ThunderoBot',
    prefixes: ['MELK', 'MODELX', 'ELBU', 'SHY-LAMPL', 'BYC-', 'SXY-', 'GLX-', 'HELK', 'THUNDEROBOT'],
    names: /^(MELK|MODELX|ELBU|SHY-LAMPL|BYC-|SXY-|GLX-|HELK|THUNDEROBOT)/i,
  },
  elk: {
    ...elk, label: 'ELK-BLEDOM (Lotus Lantern)', brands: 'ELK-BLEDOM, Lotus Lantern, duoCo Strip, Merkury, Azumi, XSL, CLK, MHRS, HCW, LED Constellation',
    prefixes: ['ELK', 'XSL-', 'CLK-', 'LED LIGHT STRIP', 'LED CONSTELLATION', 'CS-FANLED', 'MHRS-', 'YD-BLEDW', 'OY-RGBW', 'EL#', 'BLEDOM', 'DUOCO', 'DuoCo',
      'LOTUS', 'Lotus', 'HX6-', 'HCW-', 'JSY-BT5V', 'AZUMI', 'MERKURY', 'Merkury'],
    names: /^(ELK[-_~]|XSL-|CLK-|LED LIGHT STRIP|LED CONSTELLATION|CS-FANLED|MHRS-|YD-BLEDW|OY-RGBW|EL#|BLEDOM|DUOCO|LOTUS|HX6-|HCW-|JSY-BT5V|AZUMI|MERKURY)/i,
  },
  ideal: {
    ...ideal, label: 'iDeal LED: taśmy', brands: 'iDeal LED, ideal LED+', prefixes: ['ISP-', 'IDL-'], names: /^(ISP|IDL)-/i,
    whole: true, // the colour list belongs to the effect packet, so they always go together
    effects: [...numbered(1, 9), { type: 'Efekty', name: 'Efekt 10', id: 0 }],
    power: on => [block(5, ...ascii('TURN'), +on)],
    color: (rgb, v) => { const c = scale(rgb, v); return [block(0x0f, ...ascii('SGLS'), 0, 0, 100, 50, ...c, ...c, clamp(v, 5, 100))]; },
    effect: (id, speed, v) => {
      const colors = IDEAL_PALETTE.flatMap(c => scale(c, v));
      const frame = (index, part) => { const out = new Uint8Array(20); out.set([part.length + 1, index, ...part]); return { data: out, to: ideal.colors, raw: true }; };
      return [block(0x0a, ...ascii('MULT'), id, 0, 100, speed * 10, IDEAL_PALETTE.length, clamp(v, 5, 100)), { pause: 300 },
        frame(0, colors.slice(0, 18)), { pause: 150 }, frame(1, colors.slice(18))];
    },
  },
  'ideal-1': {
    ...ideal, label: 'iDeal LED: kurtyny i choinki', brands: 'iDeal LED', prefixes: ['ULK-'], names: /^ULK-/i,
    effects: [1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12].map(id => ({ type: 'Efekty', name: `Efekt ${id}`, id })),
    power: on => [on ? block(6, ...ascii('LEDON')) : block(6, ...ascii('LEDOFF'))],
    bright: v => block(6, ...ascii('LIGHT'), pct(v)),
    color(rgb, v) { return [block(7, ...ascii('COLO'), rgb[1], rgb[0], rgb[2]), this.bright(v)]; },
    effect(id, speed, v) {
      return [...[0, 3, 6].map((from, i) => {
        const part = PALETTE.slice(from, from + 3);
        return block(0x0e, ...ascii('EFF'), id, PALETTE.length, i << 4 | part.length, ...part.flat());
      }), this.bright(v), block(6, ...ascii('SPEED'), speed * 10)];
    },
  },
  bledim: {
    label: 'BLEDIM / LanQianTech', brands: 'BLEDIM, LanQianTech', prefixes: ['BLEDIM', 'LanQianTech'], names: /^(BLEDIM|LanQianTech)/i,
    services: [uuid('fff0')], char: uuid('fff1'), response: true, chunk: 20, gap: 30, effectBrightness: true,
    effects: BLEDIM_SCENES.map(([name], id) => ({ type: 'Efekty', name, id })),
    wrap(data, s) {
      s.seq = (s.seq ?? -1) + 1 & 0xff;
      return summed(0x55, 0xaa, s.seq, data[0], ...u16(data.length - 1), ...data.slice(1));
    },
    setup: s => { const now = new Date(); return s.send(by(0x89, now.getSeconds(), now.getMilliseconds() & 0xff)); },
    power: on => [by(0x80, +on)],
    color: (rgb, v) => [bledimScene(0, 192, 255, [scale(rgb, v)])],
    effect: (id, speed, v) => { const [, fade, colors, strobe] = BLEDIM_SCENES[id]; return [bledimScene(fade, from100(speed * 10, 255), from100(v, 255), colors, strobe)]; },
  },

  /* ffe0 / ffe1 */
  'lamp-dmx2': {
    ...dmxShort, label: 'LED LAMP: LEDDMX-02/04, LEDCAR-02', brands: 'LEDDMX-02, LEDDMX-04, LEDCAR-02', prefixes: ['LEDDMX', 'LEDCAR'], names: /^(LEDDMX-0[24]|LEDCAR-02)/i,
  },
  'lamp-dmx': { ...dmx, label: 'LED LAMP: LEDDMX, LEDCAR-01', brands: 'LEDDMX-00, LEDDMX-01, LEDDMX-03, LEDCAR-01', prefixes: [], names: /^(LEDDMX|LEDCAR-01)/i },
  'lamp-smart': {
    ...lamp, setup: undefined, label: 'LED LAMP: LEDSMART', brands: 'LEDSMART', prefixes: ['LEDSMART'], names: /^LEDSMART/i, effects: numbered(0, 15),
    power: on => [by(0x7d, 1, 1, +on, F, F, F, F, 0xdf)],
    color: (rgb, v) => [by(0x7d, 2, 1, F, ...rgb, F, 0xdf), by(0x7d, 2, 2, pct(v), F, F, F, F, 0xdf)],
    effect: (id, speed, v) => [[5, id], [4, speed * 10], [2, pct(v)]].map(([op, x]) => by(0x7d, 2, op, x, F, F, F, F, 0xdf)),
  },
  'lamp-pho': {
    ...lamp, setup: undefined, label: 'LED LAMP: LEDPHO (lampy foto)', brands: 'LEDPHO', prefixes: ['LEDPHO'], names: /^LEDPHO/i,
    effects: list('Efekty', 1, ['Alarm', 'Błyskawica', 'Flesz', 'Płomień', 'Eksplozja', 'Świeca', 'Spotkanie', 'Migotanie', 'Gwiazdy', 'Fajerwerki', 'Zwarcie', 'Puls', 'Muzyka', 'Tęcza', 'Oddech']),
    power: on => [by(0x72, 1, +on, 0, F, 0, 0, 0, 0x2f)],
    bright: v => by(0x72, 2, pct(v), 0, F, 0, 0, 0, 0x2f),
    color(rgb, v) { return [by(0x72, 4, ...rgb, 0, 0, 0, 0x2f), this.bright(v)]; },
    effect(id, speed, v) { return [by(0x72, 8, id, F, F, 0, 0, 0, 0x2f), by(0x72, 9, speed * 10, F, F, 0, 0, 0, 0x2f), this.bright(v)]; },
  },
  'lamp-sun': {
    ...lamp, setup: undefined, label: 'LED LAMP: LEDSUN (białe)', brands: 'LEDSUN', prefixes: ['LEDSUN'], names: /^LEDSUN/i, whiteOnly: true, effects: numbered(0, 15),
    power: on => [by(0x7a, 1, +on, F, F, F, F, F, 0xaf)],
    color: (rgb, v) => [by(0x7a, 2, pct(v), F, F, F, F, F, 0xaf)],
    effect: (id, speed, v) => [[6, id], [3, speed * 10], [2, pct(v)]].map(([op, x]) => by(0x7a, op, x, F, F, F, F, F, 0xaf)),
  },
  'lamp-like': {
    ...lamp, setup: undefined, label: 'LED LAMP: LEDLIKE (białe)', brands: 'LEDLIKE', prefixes: ['LEDLIKE'], names: /^LEDLIKE/i, whiteOnly: true,
    effects: list('Efekty', 2, ['Pełna jasność', 'Połowa jasności', 'Przygaszone', 'Oddech', 'Stroboskop', 'Błyski']),
    power: on => [by(0x70, 1, +on, F, F, F, F, F, 0x0f)],
    color: (rgb, v) => [by(0x70, 2, pct(v), F, F, F, F, F, 0x0f)],
    effect: (id, speed) => [by(0x70, F, id, F, F, F, F, F, 0x0f), by(0x70, 3, speed * 10, F, F, F, F, F, 0x0f)],
  },
  jacky: {
    ...FFE0, label: 'JACKYLED / LED-', brands: 'JACKYLED', prefixes: ['JACKYLED', 'LED-'], names: /^(JACKYLED|LED-)/i, effectBrightness: true, effects: classic(0x87),
    power: on => [on ? by(0x7e, 4, 4, 1, F, F, F, 0, 0xef) : by(0x7e, 4, 4, 0, 0, 0, 0, 0, 0xef)],
    bright: v => by(0x7e, 4, 1, pct(v), F, F, F, 0, 0xef),
    color([r, g, b], v) { return [by(0x7e, 7, 5, 3, r, b, g, 0, 0xef), this.bright(v)]; }, // blue before green
    effect(id, speed, v) { return [by(0x7e, 5, 3, id, 3, F, F, 0, 0xef), by(0x7e, 0, 2, speed * 10, 0, 0, 0, 0, 0xef), this.bright(v)]; },
  },
  xrocker: {
    ...FFE0, label: 'X Rocker', brands: 'X Rocker', prefixes: ['XROCKER', 'X Rocker'], names: /^X ?ROCKER/i, effectBrightness: true, effects: classic(0x87),
    power: on => [by(0x7b, F, 4, +on, F, F, F, F, 0xbf)],
    bright: v => by(0x7b, 4, 1, pct(v), F, F, F, F, 0xbf),
    color(rgb, v) { return [by(0x7b, F, 5, 3, ...rgb, F, 0xbf), this.bright(v)]; },
    effect(id, speed, v) { return [by(0x7b, F, 3, id, 3, F, F, F, 0xbf), by(0x7b, F, 2, speed * 10, F, F, F, F, 0xbf), this.bright(v)]; },
  },
  sp107e: {
    ...FFE0, label: 'SP107E (LED Chord)', brands: 'SP107E, LED Chord', prefixes: ['SP107E'], names: /^SP107E/i, effectBrightness: true, effects: numbered(1, 180, 'Program'),
    power: on => [by(0, 0, 0, on ? 0xaa : 0xbb)],
    color: (rgb, v) => [by(...rgb, 0x0c), by(from100(v, 255), 0, 0, 0x0a)],
    effect: (id, speed, v) => [by(id, 0, 0, 8), by(from100(speed * 10, 186), 0, 0, 9), by(from100(v, 255), 0, 0, 0x0a)],
  },
  sp110e: {
    ...FFE0, label: 'SP110E / SP105E / SP108E (LED Hue)', brands: 'SP110E, SP105E, SP108E, LED Hue', prefixes: ['SP110E', 'SP105E', 'SP108E'], names: /^SP1(10|05|08)E/i,
    effectBrightness: true, effects: numbered(1, 120, 'Program'),
    power: on => [by(0, 0, 0, on ? 0xaa : 0xab)],
    color: (rgb, v) => [by(...rgb, 0x1e), by(from100(v, 255), 0, 0, 0x2a)],
    effect: (id, speed, v) => [by(id, 0, 0, 0x2c), by(from100(speed * 10, 255), 0, 0, 3), by(from100(v, 255), 0, 0, 0x2a)],
  },
  sp611e: {
    ...FFE0, label: 'BanlanX SP611E / 616E / 617E / 620E / 621E', brands: 'BanlanX, SP611E, SP616E, SP617E, SP620E, SP621E, SP511E', prefixes: ['SP6', 'SP5'],
    names: /^SP(611|616|617|620|621|511)E/i, effectBrightness: true, effects: banlanx2Effects,
    power: on => [by(0xa0, 0x62, 1, +on)],
    color: (rgb, v) => [by(0xa0, 0x63, 1, 0xbe), by(0xa0, 0x69, 4, ...rgb, F), by(0xa0, 0x66, 1, from100(v, 255))],
    effect: (id, speed, v) => [by(0xa0, 0x63, 1, id), by(0xa0, 0x67, 1, speed), by(0xa0, 0x66, 1, from100(v, 255))],
  },
  sp613e: {
    ...FFE0, label: 'BanlanX SP613E / 614E / 623E / 624E', brands: 'BanlanX, SP613E, SP614E, SP623E, SP624E', prefixes: [], names: /^SP(613|614|623|624)E/i,
    effectBrightness: true, effects: banlanx3Effects,
    power: on => [by(0x0f, 1, +on)],
    color: (rgb, v) => [by(0x15, 1, 0x63), by(0x13, 4, ...rgb, F), by(0x12, 1, from100(v, 255))],
    effect: (id, speed, v) => [by(0x15, 1, id), by(0x14, 1, speed), by(0x12, 1, from100(v, 255))],
  },
  sp601e: { ...sp60([0xaa, 0x22, 0], [0xaa, 0x22, 1]), label: 'BanlanX SP601E', brands: 'BanlanX, SP601E', prefixes: [], names: /^SP601E/i },
  sp602e: { ...sp60([0x88, 0x82, F]), label: 'BanlanX SP602E / 608E', brands: 'BanlanX, SP602E, SP608E', prefixes: [], names: /^SP60[28]E/i },
  'sp6-plain': {
    ...sp6, label: 'BanlanX SP633E–635E, 643E–645E (zwykłe RGB)', brands: 'BanlanX, SP631E–SP635E, SP641E–SP645E, SP542E', prefixes: [], names: /^SP(63[1-5]|64[1-5]|542)E/i, effects: sp6PlainEffects,
  },
  'sp6-pixel': {
    ...sp6, label: 'BanlanX SP630E, 636E–63AE, 646E–64AE, 65xE (adresowalne)', brands: 'BanlanX, SP630E, SP636E–SP63AE, SP646E–SP64AE, SP65xE', prefixes: [], names: /^SP(63|64|65)[0-9A]E/i, effects: sp6PixelEffects,
  },
  lamp: {
    ...lamp, label: 'LED LAMP: LEDBLE', brands: 'LED LAMP, LEDBLE, LEDSTAGE, LEDLIGHT, LEDCAR-00', prefixes: ['LEDBLE', 'LED_BLE', 'LED BLE', 'LEDSTAGE', 'LEDLIGHT'],
    names: /^(LED[_ ]?BLE|LEDSTAGE|LEDLIGHT|LEDCAR)/i,
  },

  /* Zengge */
  triones: {
    ...triones, label: 'Triones / HappyLighting / Magic Light', brands: 'Triones, HappyLighting, Magic Light, FluxBlue, QHM, Dream, LEDBlue, Tiburn',
    services: [uuid('ffd5')], char: uuid('ffd9'),
    prefixes: ['Triones', 'LEDBlue', 'QHM-', 'Dream', 'FluxBlue', 'LEDSpeaker', 'LEDShoe', 'TIBURN', 'HappyLighting', 'LED_DMX', 'DMX-'],
    names: /^(Triones|LEDBLE|LEDBlue|QHM-|Dream|FluxBlue|LEDSpeaker|LEDShoe|TIBURN|HappyLighting|LED_DMX|DMX-)/i,
  },
  'triones-5': { ...triones, label: 'Triones (FFE5)', brands: 'Magic Light', services: [uuid('ffe5')], char: uuid('ffe9'), prefixes: [], names: /^(Triones|LEDBLE|LEDBlue|QHM-|Dream|FluxBlue|LEDSpeaker|LEDShoe|TIBURN|HappyLighting|LED_DMX|DMX-)/i },
  iotbt: {
    ...iotbt, label: 'Zengge IOTBT: wariant 1', brands: 'SurpLife, Magic Home, IOTBT', prefixes: ['IOTBT'], names: /^IOTBT/i, effects: numbered(1, 12),
    power: on => [by(0x71, on ? 0x23 : 0x24)],
    color: (rgb, v) => { const [hue, sat] = hsv(rgb); return [by(0xe2, 0x0b, ...u16(Math.floor(hue / 3) % 120 << 9 | Math.round(sat * .15) << 5 | from100(v, 31)))]; },
    effect: (id, speed, v) => [by(0xe0, 2, 0, id, speed * 10, pct(v))],
  },
  'iotbt-seg': { ...segments, label: 'Zengge IOTBT: wariant 2 (segmenty)', brands: 'SurpLife, Magic Home, IOTBT', names: /^IOTBT/i, wrap: zenggeWrap(0x0b) },
  'iotbt-e0': {
    ...iotbt, label: 'Zengge IOTBT: wariant 3', brands: 'SurpLife, Magic Home, IOTBT, Ollny, Aurelux', names: /^IOTBT/i, effects: numbered(1, 100),
    power: on => [by(0xe0, 1, 0, on ? 0x23 : 0x24, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)],
    color: (rgb, v) => [by(0xe0, 1, 0, 0xc1, ...packedHs(rgb), pct(v), 0, 0, 0, 0, 0x14, 0, 0)],
    effect: (id, speed, v) => [by(0xe0, 2, 0, id, speed * 10, pct(v))],
  },
  lichaser: {
    ...segments, label: 'Lichaser', brands: 'Lichaser', prefixes: ['Lichaser'], names: /^Lichaser/i, services: [uuid('ffff'), uuid('5a02'), uuid('ae00')], char: [uuid('ff01'), uuid('5a02'), uuid('ae01')],
    notify: undefined, wrap: zenggeWrap(0x0a),
  },
  zengge: { ...zengge, label: 'Magic Home / Zengge: adresowalne', brands: 'Magic Home, Zengge, SurpLife, LEDnetWF', prefixes: ['LEDnetWF', 'ZENGGE', 'MAGICHUE', 'MagicHue'], names: /^(LEDnetWF|ZENGGE|MAGICHUE)/i },
  'zengge-simple': {
    ...zengge, setup: undefined, label: 'Magic Home / Zengge: zwykłe RGB', brands: 'Magic Home, Zengge', prefixes: [], names: null, effectBrightness: false, effects: magicHome,
    color: (rgb, v) => [summed(0x31, ...scale(rgb, v), 0, 0, 0xf0, 0x0f)],
    effect: (id, speed) => [summed(0x61, id, slow31(speed), 0x0f)],
  },
  'zengge-ring': { ...zengge, setup: undefined, label: 'Magic Home / Zengge: pierścienie', brands: 'Magic Home, Zengge', prefixes: [], names: null, effects: numbered(1, 113), effect: (id, speed, v) => [by(0x38, id, speed * 10, pct(v))] },

  /* Others */
  govee: {
    ...govee, label: 'Govee', brands: 'Govee, ihoment, Minger', prefixes: ['Govee', 'ihoment', 'Minger', 'GBK_', 'GV'], names: /^(Govee|ihoment|Minger|GBK_|GV[BHR]?\d)/i,
  },
  ks14: {
    label: 'KeepSmile / AlfoLive KS14', brands: 'KeepSmile, AlfoLive', prefixes: ['KS14'], names: /^KS14/i, services: [uuid('afd0')], char: uuid('afd1'), gap: 50, effectBrightness: true,
    effects: [[1, 'Oddech'], [2, 'Puls'], [3, 'Błyski'], [4, 'Stroboskop'], [5, 'Skoki RGB'], [6, 'Tęczowe skoki'], [10, 'Przenikanie RGB'], [15, 'Tęczowe przenikanie'],
      [23, 'Ogon'], [28, 'Kometa'], [39, 'Przepływ'], [45, 'Przepływ 2'], [57, 'Otwieranie i zamykanie'], [65, 'Pościg'], [89, 'Pościg 2'], [101, 'Fala'], [90, 'Iskry'],
      [143, 'Iskry 2'], [150, 'Migotanie'], [181, 'Tęcza'], [190, 'Tęczowy pościg'], [200, 'Impreza']].map(([id, name]) => ({ type: 'Efekty', name, id })),
    power: on => [ks14(0xe3, 0, [on ? 0xf0 : 0x0f], 0x3e)],
    bright: v => ks14(0xe1, 0, [pct(v)], 0x1e),
    color(rgb, v) { return [ks14(0xe4, 1, rgb, 0x4e), this.bright(v)]; },
    effect(id, speed, v) { return [ks14(0xe2, 0, [2, id, speed * 10], 0x2e), this.bright(Math.min(v, 99))]; },
  },
  ks03b: {
    label: 'KeepSmile KS03~', brands: 'KeepSmile', prefixes: ['KS03~'], names: /^KS03~/i, services: [uuid('afd0')], char: uuid('afd1'), gap: 50, effectBrightness: true,
    effects: list('Sceny', 0x80, ['Skoki, 7 kolorów', 'Skoki, 3 kolory', 'Przenikanie, 7 kolorów', 'Przenikanie, 3 kolory', 'Błyski', 'Automatycznie']),
    power: on => [by(0x5b, on ? 0xf0 : 0x0f, 0, 0xb5)],
    color: (rgb, v) => [by(0x5a, 0, 1, ...rgb.map(c => Math.round(c * 100 / 255)), 0, from100(v, 254), 50, 0xa5)],
    effect: (id, speed, v) => [by(0x5c, 0, id, speed * 10, from100(v, 254), 0, 0xc5)],
  },
  dmrrba: {
    label: 'DMRRBA', brands: 'DMRRBA', prefixes: ['DMRRBA'], names: /^DMRRBA/i, services: ['6e400001-b5a3-f393-e0a9-e50e24dcca9e'], char: '6e400002-b5a3-f393-e0a9-e50e24dcca9e', gap: 50, effectBrightness: true,
    effects: list('Efekty', 1, ['Błyski', 'Przenikanie RGB', 'Tęczowe przenikanie', 'Skoki RGB', 'Tęczowe skoki', 'Oddech', 'Pościg', 'Świeca', 'Karetka']),
    power: on => [by(0x5a, 1, 2, +on)],
    color: (rgb, v) => [by(0x5a, 7, 1, ...rgb), by(0x5a, 3, 1, pct(v), 0)],
    effect: (id, speed, v) => [by(0x5a, 4, 1, id), by(0x5a, 4, 4, speed * 10), by(0x5a, 3, 1, pct(v), 0)],
  },
  hilighting: {
    label: 'HiLighting (L7161, L7183)', brands: 'HiLighting', prefixes: ['L7161', 'L7183', 'HiLighting'], names: /^(L7161|L7183|HiLighting)/i,
    services: ['6e400001-b5a3-f393-e0a9-e50e24dcca9e'], char: '6e400002-b5a3-f393-e0a9-e50e24dcca9e', gap: 50, effectBrightness: true, effects: numbered(0, 9),
    power: on => [by(0x55, 1, 2, +on)],
    bright: v => by(0x55, 3, 1, F, from100(v, 15, 2)),
    color(rgb, v) { return [by(0x55, 7, 1, ...rgb), this.bright(v)]; },
    effect(id, speed, v) { return [by(0x55, 4, 1, id), by(0x55, 4, 4, from100(speed * 10, 255)), this.bright(v)]; },
  },
  fairy: {
    label: 'Hello Fairy', brands: 'Hello Fairy', prefixes: ['Hello Fairy'], names: /^Hello Fairy/i, gap: 50, effectBrightness: true, effects: numbered(1, 58, 'Scena', 'Sceny'),
    services: ['49535343-fe7d-4ae5-8fa9-9fafd205e455'], char: '49535343-8841-43f4-a8d4-ecbe34729bb3',
    power: on => [summed(0xaa, 2, 1, +on)],
    color: (rgb, v) => [summed(0xaa, 3, 7, 1, ...hue16(rgb), ...u16(from100(v, 1000)))],
    effect: (id, speed, v) => [summed(0xaa, 3, 4, 2, id, ...u16(from100(v, 1000))), summed(0xaa, 0x0c, 1, speed * 10)],
  },
  playbulb: {
    label: 'MiPow Playbulb', brands: 'MiPow Playbulb', prefixes: ['PLAYBULB', 'Playbulb'], names: /^PLAYBULB/i, services: [uuid('ff02')], char: uuid('fffc'), gap: 50, response: true,
    effects: list('Efekty', 0, ['Błyski', 'Puls', 'Tęczowe skoki', 'Tęczowe przenikanie', 'Świeca']),
    power: on => on ? [] : [by(0, 0, 0, 0)], // no power switch: black is off, and switching on resends the light
    color: (rgb, v) => [by(0, ...scale(rgb, v))],
    effect: (id, speed) => [{ data: by(255, 0, 0, 0, id, 0, clamp(255 - speed * 25, 1, 255), 0), to: uuid('fffb') }],
  },
  'day-qc': { ...dayQc, label: 'DayBetter P001', brands: 'DayBetter', prefixes: ['P0', 'DAYBETTER', 'DayBetter', 'SMART LIGHT', 'Smart Light', 'WI-FI LIGHT', 'BLE BULB', 'CCHIP'], names: /^P001/i, services: [uuid('ff10')], char: uuid('ff12'), notify: uuid('ff11') },
  'day-hc': { ...dayHc, label: 'DayBetter P00B', brands: 'DayBetter', prefixes: ['MAGIC LIGHT', 'Magic Light'], names: /^P00B/i, services: [uuid('ae30')], char: uuid('ae01'), notify: uuid('ae02') },
  ...Object.fromEntries(['16', '1b', '26', '2c', '31'].map(pid => [`day-${pid}`,
    { ...dayQc, label: `DayBetter P0${pid.toUpperCase()}`, brands: 'DayBetter', prefixes: [], names: new RegExp(`^P0${pid}`, 'i'), ...dayUuids(pid) }])),
  ...Object.fromEntries(['10', '19', '1a', '20', '28', '2a', '36', '44', '6c'].map(pid => [`day-${pid}`,
    { ...dayHc, label: `DayBetter P0${pid.toUpperCase()}`, brands: 'DayBetter', prefixes: [], names: new RegExp(`^P0${pid}`, 'i'), ...dayUuids(pid) }])),
  hue: {
    label: 'Philips Hue Bluetooth', brands: 'Philips Hue Bluetooth', prefixes: ['Hue '], names: /^Hue /i,
    services: [hueChar(0)], char: hueChar(2), response: true, gap: 40, effects: [],
    power: on => [by(+on)],
    color: (rgb, v) => [{ data: by(...hueXy(rgb)), to: hueChar(5) }, { data: by(from100(v, 254)), to: hueChar(3) }],
  },
};

export const DRIVERS = Object.entries(REGISTRY).map(([id, driver]) => Object.assign(driver, { id }));
export const driverById = id => DRIVERS.find(d => d.id === id);
const chars = d => [d.char].flat();

// Browsers only reveal services that were asked for up front.
export const OPTIONAL_SERVICES = [...new Set(DRIVERS.flatMap(d => d.services))];
export const FILTERS = [
  ...[...new Set(DRIVERS.flatMap(d => d.prefixes ?? []))].map(namePrefix => ({ namePrefix })),
  // What some strips announce even when their name says nothing.
  ...['fff0', 'ffe0', 'ffe5', 'ffd5', 'eea0', 'afd0', '2022', '5a02', 'ffff'].map(short => ({ services: [uuid(short)] })),
];

// Several families write to the same place; without a telling name these are the likeliest.
const COMMON = ['elk', 'lamp', 'hilighting', 'ks14', 'zengge'];
const hidden = d => COMMON.map(driverById).some(c => c !== d && d.services.every(x => c.services.includes(x)) && chars(d).every(x => chars(c).includes(x)));
// Drivers to try, best guess first: those that know the name, then one for every other place to write.
export const candidates = name => {
  const known = DRIVERS.filter(d => d.names?.test(name));
  return [...new Set([...known, ...COMMON.map(driverById), ...DRIVERS.filter(d => !hidden(d))])];
};
// Drivers that write to the same place, so the user can try them on an unrecognised strip.
export const siblings = driver => DRIVERS.filter(d => d.services.some(x => driver.services.includes(x)) && chars(d).some(c => chars(driver).includes(c)));

export const splitPacket = (packet, size) => {
  if (!size || packet.length <= size) return [packet];
  return Array.from({ length: Math.ceil(packet.length / size) }, (_, i) => packet.slice(i * size, (i + 1) * size));
};

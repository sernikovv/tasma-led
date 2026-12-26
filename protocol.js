// BJ_LED (BojiaLed / MohuanLED): 69 96 <length> <payload>, no checksum.
export const SERVICE = '0000eea0-0000-1000-8000-00805f9b34fb';
export const CHARACTERISTIC = '0000ee01-0000-1000-8000-00805f9b34fb';
export const CHARACTERISTIC_2 = '0000ee02-0000-1000-8000-00805f9b34fb';

export const powerPacket = on => Uint8Array.of(0x69, 0x96, 0x02, 0x01, on ? 1 : 0);

// The length byte counts a white channel that these RGB strips lack; the strip accepts the packet without it.
export const colorPacket = ([r, g, b], brightness) =>
  Uint8Array.of(0x69, 0x96, 0x05, 0x02, ...[r, g, b].map(v => Math.round(v * brightness / 100)));

// The strip counts speed backwards: 1 is fastest, 10 is slowest.
export const effectPacket = (id, speed) => Uint8Array.of(0x69, 0x96, 0x03, 0x03, id, 11 - speed);

// The clock is UTC seconds plus an hour offset, but some firmware ignores the offset and assumes +8.
// Always sending +8 with the seconds shifted to match makes both kinds show local time.
export function clockPacket(date) {
  const seconds = Math.floor(date / 1000) - date.getTimezoneOffset() * 60 - 8 * 3600;
  return Uint8Array.of(0x69, 0x96, 0x06, 0x07, seconds >>> 24, seconds >>> 16, seconds >>> 8, seconds, 8);
}

// Slot 0 switches on, slot 1 switches off. Bit 7 enables the slot, bits 0-6 are the weekdays.
export function timerPacket(turnOn, enabled, time) {
  const [hour, minute] = time.split(':').map(Number);
  return Uint8Array.of(0x69, 0x96, 0x06, 0x05, turnOn ? 0 : 1, enabled ? 0xff : 0x7f, hour, minute, turnOn ? 1 : 0);
}

export function hsvToRgb(h, s) {
  const f = n => {
    const k = (n + h / 60) % 6;
    return Math.round(255 * (1 - s / 100 * Math.max(0, Math.min(k, 4 - k, 1))));
  };
  return [f(5), f(3), f(1)];
}

export function rgbToHsv(r, g, b) {
  const max = Math.max(r, g, b), delta = max - Math.min(r, g, b);
  const h = !delta ? 0 : max === r ? (g - b) / delta : max === g ? 2 + (b - r) / delta : 4 + (r - g) / delta;
  return { hue: (h * 60 + 360) % 360, sat: max && delta / max * 100, brightness: max / 255 * 100 };
}

export function parseHex(text) {
  let hex = text.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(hex)) hex = hex.replace(/./g, '$&$&');
  return /^[0-9a-f]{6}$/i.test(hex) ? [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16)) : null;
}

// One step of the music mode. level and bass are 0-1 loudness readings; memory carries over between steps.
export function musicStep(memory, level, bass, now, sensitivity) {
  // Quiet rooms must stay dark, so the automatic gain never goes below this floor.
  const floor = .5 / sensitivity;
  memory.peak = Math.max(level, (memory.peak ?? 0) * .995, floor);
  memory.bass ??= bass; // the first reading only sets the baseline
  const beat = bass > .05 && bass > memory.bass * 1.25 && now - (memory.beatAt ?? -Infinity) > 220;
  memory.bass = memory.bass * .9 + bass * .1;
  if (beat) memory.beatAt = now;
  return { beat, brightness: Math.max(3, (level / memory.peak) ** 2 * 100) };
}

const fades = ['Czerwony', 'Zielony', 'Niebieski', 'Żółty', 'Błękitny', 'Fioletowy', 'Biały'];
const mixes = ['Czerwony i zielony', 'Czerwony i niebieski', 'Zielony i niebieski'];
const group = (type, names) => names.map(name => ({ type, name }));

// Index = effect id. Open-source controllers disagree on the order, so the user picks the one that matches.
export const EFFECT_ORDERS = [
  [
    ...group('Przenikanie', ['Pętla kolorów', ...fades, ...mixes, 'Tęcza']),
    ...group('Stroboskop', ['Wszystkie kolory', ...fades]),
    ...group('Skoki', ['7 kolorów', '3 kolory']),
  ],
  [
    ...group('Skoki', ['3 kolory', '7 kolorów']),
    ...group('Przenikanie', ['3 kolory', '7 kolorów', ...fades, ...mixes]),
    ...group('Stroboskop', ['Wszystkie kolory', ...fades]),
  ],
];

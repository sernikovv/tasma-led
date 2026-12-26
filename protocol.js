// BJ_LED (BojiaLed / MohuanLED): 69 96 <length> <payload>, no checksum.
export const SERVICE = '0000eea0-0000-1000-8000-00805f9b34fb';
export const CHARACTERISTIC = '0000ee01-0000-1000-8000-00805f9b34fb';

export const powerPacket = on => Uint8Array.of(0x69, 0x96, 0x02, 0x01, on ? 1 : 0);

// The length byte counts a white channel that these RGB strips lack; the strip accepts the packet without it.
export const colorPacket = ([r, g, b], brightness) =>
  Uint8Array.of(0x69, 0x96, 0x05, 0x02, ...[r, g, b].map(v => Math.round(v * brightness / 100)));

// The strip counts speed backwards: 1 is fastest, 10 is slowest.
export const effectPacket = (id, speed) => Uint8Array.of(0x69, 0x96, 0x03, 0x03, id, 11 - speed);

export function hsvToRgb(h, s) {
  const f = n => {
    const k = (n + h / 60) % 6;
    return Math.round(255 * (1 - s / 100 * Math.max(0, Math.min(k, 4 - k, 1))));
  };
  return [f(5), f(3), f(1)];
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

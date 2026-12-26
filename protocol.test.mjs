// Run: node protocol.test.mjs
import assert from 'node:assert/strict';
import {
  powerPacket, colorPacket, effectPacket, clockPacket, timerPacket, hsvToRgb, rgbToHsv, parseHex, musicStep, EFFECT_ORDERS,
} from './protocol.js';

const hex = bytes => Buffer.from(bytes).toString('hex');

assert.equal(hex(powerPacket(true)), '6996020101');
assert.equal(hex(powerPacket(false)), '6996020100');
assert.equal(hex(colorPacket([255, 0, 0], 100)), '69960502ff0000');
assert.equal(hex(colorPacket([255, 100, 0], 50)), '69960502803200');
assert.equal(hex(effectPacket(2, 10)), '699603030201');
assert.equal(hex(effectPacket(21, 1)), '69960303150a');

assert.deepEqual(hsvToRgb(0, 100), [255, 0, 0]);
assert.deepEqual(hsvToRgb(120, 100), [0, 255, 0]);
assert.deepEqual(hsvToRgb(240, 100), [0, 0, 255]);
assert.deepEqual(hsvToRgb(360, 100), [255, 0, 0]);
assert.deepEqual(hsvToRgb(200, 0), [255, 255, 255]);

// Whatever the phone's time zone, seconds + 8 h must read as local wall-clock time.
for (const date of [new Date(2026, 0, 15, 7, 30), new Date(2026, 6, 15, 23, 59, 58)]) {
  const packet = clockPacket(date);
  assert.equal(hex(packet).slice(0, 8), '69960607');
  assert.equal(packet[8], 8);
  const strip = new Date((new DataView(packet.buffer).getUint32(4) + 8 * 3600) * 1000);
  assert.deepEqual([strip.getUTCDate(), strip.getUTCHours(), strip.getUTCMinutes(), strip.getUTCSeconds()],
    [date.getDate(), date.getHours(), date.getMinutes(), date.getSeconds()]);
}
// The second packet was captured from the original app.
assert.equal(hex(timerPacket(true, true, '07:30')), '6996060500ff071e01');
assert.equal(hex(timerPacket(false, true, '00:30')), '6996060501ff001e00');
assert.equal(hex(timerPacket(false, false, '00:30')), '69960605017f001e00');

// A typed colour must reach the strip unchanged.
for (let i = 0; i < 20000; i++) {
  const rgb = [i * 7 % 256, i * 31 % 256, i * 101 % 256];
  const { hue, sat, brightness } = rgbToHsv(...rgb);
  assert.deepEqual([...colorPacket(hsvToRgb(hue, sat), brightness)].slice(4), rgb);
}
assert.deepEqual(parseHex('#ff8000'), [255, 128, 0]);
assert.deepEqual(parseHex(' F80 '), [255, 136, 0]);
for (const bad of ['', '#ff80', 'zzzzzz', '#ff80000']) assert.equal(parseHex(bad), null);

const memory = {};
let beats = 0;
for (let ms = 0; ms < 10000; ms += 50) {
  const hit = ms % 500 === 0;
  const { beat, brightness } = musicStep(memory, hit ? .6 : .2, hit ? .8 : .2, ms, 5);
  beats += beat;
  assert.ok(brightness >= 3 && brightness <= 100);
}
assert.equal(beats, 19); // 20 hits, the first sets the baseline
const silence = musicStep({}, .01, .01, 0, 5);
assert.deepEqual(silence, { beat: false, brightness: 3 });

for (const order of EFFECT_ORDERS) assert.equal(order.length, 22);
console.log('ok');

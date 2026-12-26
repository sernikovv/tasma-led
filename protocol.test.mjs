// Run: node protocol.test.mjs
import assert from 'node:assert/strict';
import { powerPacket, colorPacket, effectPacket, hsvToRgb, EFFECT_ORDERS } from './protocol.js';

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

for (const order of EFFECT_ORDERS) assert.equal(order.length, 22);
console.log('ok');

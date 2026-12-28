// Run: node drivers.test.mjs
// Expected bytes come from the projects credited in README.md, not from this code.
import assert from 'node:assert/strict';

// Every byte must be a whole number from 0 to 255 before it goes into a packet; typed arrays would hide mistakes.
const from = Uint8Array.from;
Uint8Array.from = values => {
  for (const v of values) assert.ok(Number.isInteger(v) && v >= 0 && v <= 255, `not a byte: ${v} in ${values}`);
  return from.call(Uint8Array, values);
};
const { DRIVERS, FILTERS, OPTIONAL_SERVICES, driverById, candidates, siblings, splitPacket, crc16, hueXy, zenggeState,
  aesEncrypt, aesDecrypt, goveeEncrypt, goveeDecrypt } = await import('./drivers.js');

const hex = bytes => Buffer.from(bytes).toString('hex');
const bytes = text => new Uint8Array(Buffer.from(text.replaceAll(' ', ''), 'hex'));
const session = (id, name = '') => ({ name });
const packets = (id, method, ...args) => driverById(id)[method](...args).filter(p => !p.pause).map(p => hex(p.data ?? p));
const check = (id, method, args, ...expected) =>
  assert.deepEqual(packets(id, method, ...args), expected.map(e => e.replaceAll(' ', '').toLowerCase()), `${id} ${method}`);
const s = name => session('', name);
const RED = [255, 0, 0], ORANGE = [255, 128, 0];

// BJ_LED is the one strip known to work: its bytes must never change.
check('bj', 'power', [true], '6996020101');
check('bj', 'color', [[255, 100, 0], 50], '69960502803200');
check('bj', 'effect', [2, 10], '699603030201');

check('elk', 'power', [true], '7E 04 04 F0 00 01 FF 00 EF');
check('elk', 'power', [false], '7E 04 04 00 00 00 FF 00 EF');
check('elk', 'color', [ORANGE, 80], '7E 07 05 03 FF 80 00 10 EF', '7E 04 01 50 FF FF FF 00 EF');
check('elk', 'effect', [0x8a, 5, 100], '7E 05 03 8A 03 FF FF 00 EF', '7E 04 02 32 FF FF FF 00 EF', '7E 04 01 64 FF FF FF 00 EF');
check('elk-b', 'power', [true], '7E 07 04 FF 00 01 02 01 EF');
check('melk', 'effect', [3, 10, 100], '7E 05 03 03 06 FF FF 00 EF', '7E 04 02 64 FF FF FF 00 EF', '7E 04 01 64 01 FF FF 00 EF');
check('melk', 'effect', [1005, 10, 100], '7E 05 31 05 07 FF FF 01 EF', '7E 04 02 64 FF FF FF 00 EF', '7E 04 01 64 01 FF FF 00 EF');
check('ks03', 'power', [false], '7E 04 04 10 01 00 FF 00 EF');
check('ks03', 'color', [ORANGE, 100], '7E 07 05 03 64 32 00 00 EF', '7E 04 01 64 FF FF FF 00 EF');
check('mrstar', 'color', [[0, 0, 255], 50], 'BC 04 06 00 F0 03 E8 00 00 55', 'BC 05 06 01 F4 00 00 00 00 55');
check('jacky', 'color', [[1, 2, 3], 100], '7E 07 05 03 01 03 02 00 EF', '7E 04 01 64 FF FF FF 00 EF');
check('lamp', 'power', [true, s('LEDBLE-01')], '7E FF 04 01 00 FF FF 00 EF');
check('lamp', 'color', [RED, 50, s('LEDBLE-01')], '7E FF 05 03 FF 00 00 FF EF', '7E FF 01 32 00 FF FF FF EF');
check('lamp-dmx', 'power', [true, s('LEDDMX-00')], '7B 04 04 01 FF FF FF FF BF');
check('lamp-dmx', 'power', [true, s('LEDCAR-01')], '7B FF 04 01 FF FF FF FF BF');
check('lamp-dmx', 'color', [RED, 100, s('LEDDMX-00')], '7B FF 07 FF 00 00 00 FF BF', '7B FF 01 20 64 00 FF FF BF');
check('lamp-dmx2', 'color', [RED, 100, s('LEDDMX-02')], '7B 07 FF 00 00 00 FF FF BF', '7B 01 64 00 FF FF FF FF BF');
check('sp110e', 'color', [ORANGE, 100], 'FF 80 00 1E', 'FF 00 00 2A');
check('sp611e', 'color', [RED, 100], 'A0 63 01 BE', 'A0 69 04 FF 00 00 FF', 'A0 66 01 FF');
check('sp602e', 'color', [RED, 100], '88 89 05 FF FF 00 00 FF', '88 85 02 FF FF');
check('sp6-pixel', 'color', [RED, 100], '53 53 00 01 00 02 01 01', '53 52 00 01 00 04 FF 00 00 FF');
check('triones', 'color', [RED, 50], '56 80 00 00 00 F0 AA');
check('triones', 'effect', [0x25, 10], 'BB 25 01 44');
check('triones', 'effect', [0x25, 1], 'BB 25 1F 44');
check('zengge', 'color', [[0, 255, 0], 100, {}], '3B A1 3C 64 64 00 00 00 00 00 00 00 E0');
check('zengge-simple', 'power', [true, { firmware: 3 }], '71 23 0F A3');
check('ks14', 'power', [true], 'E300F0FFFFFFFFFF3E');
check('ks14', 'power', [false], 'E3000FFFFFFFFFFF3E');
check('ks14', 'color', [[1, 2, 3], 100], 'E401010203FFFFFF4E', 'E10064FFFFFFFFFF1E');
check('ks14', 'effect', [28, 5, 100], 'E200021C32FFFFFF2E', 'E10063FFFFFFFFFF1E');
check('fairy', 'power', [true], 'AA 02 01 01 AE');
check('hilighting', 'color', [RED, 100], '55 07 01 FF 00 00', '55 03 01 FF 0F');
check('hue', 'power', [true], '01');
check('day-qc', 'power', [true], 'A0 11 04 01 B1 21');
check('day-qc', 'color', [RED, 80], 'A0 12 05 01 00 B0 F0', 'A0 15 07 FF 00 00 00 3C 1B', 'A0 13 04 50 D1 1D');
assert.equal(packets('day-6c', 'color', RED, 80)[0], 'a01204c88177');
assert.deepEqual(crc16(bytes('A0 00 08 43 43 48 49 50')), [0xac, 0xca]);

// Govee: the packet layout depends on the model in the name; the last byte is a checksum.
const govee = (name, rgb, v) => packets('govee', 'color', rgb, v, s(name));
assert.equal(govee('ihoment_H6127_12AB', RED, 100)[0], '330502ff000000000000000000000000000000cb');
assert.equal(govee('ihoment_H6127_12AB', RED, 100)[1].slice(0, 6), '3304fe');
assert.equal(govee('Govee_H6159_12AB', RED, 100)[0].slice(0, 12), '33050dff0000');
assert.equal(govee('GVH619A12AB', RED, 100)[0].slice(0, 28), '33051501ff00000000000000ffff');
assert.equal(govee('GV61591234', RED, 100)[0].slice(0, 12), '33050dff0000');
assert.equal(govee('Govee_H619A_12AB', RED, 100)[1].slice(0, 6), '330464');
const psk = new TextEncoder().encode('MakingLifeSmarte');
const plain = bytes('33051501ff0000000000000000ff030000000021');
assert.equal(hex(await goveeEncrypt(psk, plain)), 'df1e6245a95b139c37d54413e6a61bb068ee407e');
assert.deepEqual(await goveeDecrypt(psk, await goveeEncrypt(psk, plain)), plain);
// FIPS-197 example
const fips = bytes('000102030405060708090a0b0c0d0e0f'), block = bytes('00112233445566778899aabbccddeeff');
assert.equal(hex(await aesEncrypt(fips, block)), '69c4e0d86a7b0430d8cdb78070b4c55a');
assert.deepEqual(await aesDecrypt(fips, bytes('69c4e0d86a7b0430d8cdb78070b4c55a')), block);

// A fake strip answers the handshakes.
async function connect(id, name, reply) {
  const driver = driverById(id), sentPackets = [];
  let waiting = [];
  const fake = {
    name, pause: async () => {}, read: async () => bytes('0101'),
    send: async (packet, { raw } = {}) => {
      const data = driver.wrap && !raw ? await driver.wrap(packet, fake) : packet;
      sentPackets.push(hex(data));
      const answer = await reply(data);
      if (answer) for (const w of waiting) if (w.accepts(answer)) w.resolve(answer);
    },
    next: accepts => new Promise(resolve => { waiting.push({ accepts, resolve }); setTimeout(resolve, 50, null); }),
  };
  return { better: await driver.setup(fake), fake, sentPackets };
}
const key = bytes('00112233445566778899aabbccddeeff');
const linked = await connect('govee', 'Govee_H619A_12AB', async data => {
  const p = await goveeDecrypt(psk, data);
  assert.equal(p.reduce((a, b) => a ^ b), 0);
  return goveeEncrypt(psk, Uint8Array.of(0xe7, p[1], ...(p[1] === 1 ? key : new Uint8Array(16)), 0, 0));
});
assert.deepEqual(linked.fake.key, key);
assert.equal(linked.sentPackets.length, 2);
await assert.rejects(connect('govee', 'Govee_H619A', async () => null), /unsupported-encryption/);
const state33 = bytes('00 01 80 00 00 0e 0f 0a 81 33 23 61 23 10 6b fd 02 00 0a 00 f0 9d');
assert.equal(zenggeState(state33)[1], 0x33);
assert.equal(zenggeState(new TextEncoder().encode('........{"code":0,"payload":"8133242B231DED00ED000A000F36"}'))[2], 0x24);
const magic = await connect('zengge', 'LEDnetWF0001', async () => state33);
assert.equal(magic.sentPackets[0], '00018000000405' + '0a818a8b96');
assert.equal(magic.better, 'zengge-simple');
assert.equal(magic.fake.firmware, 10);
const day = await connect('day-qc', 'P001_X', async data => bytes(data[1] ? 'A0 01 08 00 00 00 00 00 00 00' : 'A0 00 0C 00 00 00 00 00 11 22 00 00'));
assert.equal(day.sentPackets[0], 'a000084343484950acca');
assert.equal(day.sentPackets[1].slice(0, 20), 'a0010a4343484950356e'); // 11^24, 22^4C

// BLEDIM: header, length, checksum over everything before it.
const dim = driverById('bledim'), dimSession = {};
const scene = dim.wrap(dim.color(RED, 50)[0], dimSession);
assert.equal(scene.length, 79);
assert.equal(hex(scene.slice(0, 6)), '55aa00820048');
assert.equal(hex(scene.slice(6, 26)), '00c0ff01' + '00'.repeat(12) + '00800000');
assert.equal(scene.slice(0, -1).reduce((a, b) => a + b) & 255, scene.at(-1));
assert.equal(hex(dim.wrap(dim.power(true)[0], dimSession)), '55aa018000010182');
assert.deepEqual(splitPacket(scene, 20).map(p => p.length), [20, 20, 20, 19]);

// iDeal: 16-byte blocks, encrypted.
assert.equal(hex(driverById('ideal').power(true)[0]), '055455524e01' + '00'.repeat(10));
assert.equal(hex(driverById('ideal-1').power(false)[0]), '064c45444f4646' + '00'.repeat(9));
assert.equal(driverById('ideal').color(RED, 100)[0].length, 16);
assert.equal((await driverById('ideal').wrap(driverById('ideal').power(true)[0])).length, 16);

const [x, , y] = [hueXy(RED)[0] + hueXy(RED)[1] * 256, 0, hueXy(RED)[2] + hueXy(RED)[3] * 256].map(v => v / 65535);
assert.ok(Math.abs(x - .64) < .001 && Math.abs(y - .33) < .001);
assert.equal(hueXy([0, 0, 0]).length, 4);

// Every driver, every effect, every setting: valid bytes and small enough to send.
const timers = { on: { enabled: true, time: '07:30' }, off: { enabled: false, time: '23:59' } };
for (const d of DRIVERS) {
  const names = [d.prefixes?.[0] ?? '', '', 'Govee_H6127_1', 'LEDBLE-03'];
  for (const fake of names.map(s)) {
    const all = [d.power(true, fake), d.power(false, fake)];
    for (const v of [.3, 1, 3, 50, 66.6, 100])
      for (const rgb of [RED, [0, 0, 0], [255, 255, 255], [0, 0, 255], [255, 0, 1], [17, 93, 201]]) all.push(d.color(rgb, v, fake));
    for (const effect of d.effects ?? [{ id: 0 }, { id: 21 }]) for (const speed of [1, 5, 10]) all.push(d.effect(effect.id, speed, 1, fake), d.effect(effect.id, speed, 100, fake));
    if (d.timers) for (const day of [3, 4, 5, 6, 7, 8, 9]) all.push(d.timers(timers, new Date(2026, 0, day, 23, 59, 59)));
    for (const packet of all.flat()) {
      if (packet.pause) continue;
      const data = packet.data ?? packet;
      assert.ok(data instanceof Uint8Array && data.length > 0, d.id);
      assert.ok(data.length <= 20 || d.chunk || /^(iotbt|lichaser|day-)/.test(d.id), `${d.id}: ${data.length} bytes`);
    }
  }
  assert.ok(d.label && d.brands && d.char && d.services.length, d.id);
  const ids = (d.effects ?? []).map(e => e.id);
  assert.equal(new Set(ids).size, ids.length, `${d.id}: repeated effect id`);
  for (const service of d.services) assert.ok(OPTIONAL_SERVICES.includes(service));
  assert.ok(siblings(d).includes(d));
  for (const prefix of d.prefixes ?? []) if (d.names && !['P0', 'DAYBETTER', 'DayBetter', 'SMART LIGHT', 'Smart Light', 'WI-FI LIGHT', 'BLE BULB', 'CCHIP',
    'MAGIC LIGHT', 'Magic Light', 'SP6', 'SP5', 'LEDDMX', 'LEDCAR', 'ELK'].includes(prefix)) assert.ok(d.names.test(prefix + '1-x'), `${d.id}: ${prefix}`);
}
assert.ok(FILTERS.every(f => f.namePrefix || f.services));

const first = name => candidates(name)[0].id;
const expected = {
  'BJ_LED_M': 'bj', 'ELK-BLEDOM   ': 'elk', 'ELK-BLEDDM': 'elk-dm', 'ELK-BLEDOB': 'elk-b', 'ELK-BULB2': 'elk-bulb', 'MELK-OF21 ': 'melk-21', 'MELK-OA10   45': 'melk',
  'LEDBLE-01-1234': 'lamp', 'LEDDMX-02-1': 'lamp-dmx2', 'LEDDMX-03-1': 'lamp-dmx', 'SP611E': 'sp611e', 'SP633E': 'sp6-plain', 'SP63AE': 'sp6-pixel', 'SP601E': 'sp601e',
  'KS03-1': 'ks03', 'KS03~1': 'ks03b', 'KS1418': 'ks14', 'P031_1': 'day-31', 'P06C_1': 'day-6c', 'Triones-1': 'triones', 'LEDnetWF02': 'zengge', 'IOTBT4B0': 'iotbt',
};
for (const name in expected) assert.equal(first(name), expected[name], name);
// Without a known name each place to write still leads to exactly one guess.
const guesses = candidates('');
for (const id of ['bj', 'elk', 'lamp', 'zengge', 'ks14', 'govee', 'ideal', 'bledim', 'triones', 'triones-5', 'hue']) assert.ok(guesses.some(d => d.id === id), id);
assert.ok(guesses.findIndex(d => d.id === 'lamp') < guesses.findIndex(d => d.id.startsWith('sp6')));
assert.ok(!guesses.some(d => ['jacky', 'sp110e', 'melk', 'ks03'].includes(d.id)));
console.log('ok');

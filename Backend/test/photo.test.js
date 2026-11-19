const test = require('node:test');
const assert = require('node:assert/strict');
const { decodeDataUrl } = require('../src/utils/photo');

test('decodeDataUrl menerima data URL JPEG', () => {
  const raw = `data:image/jpeg;base64,${Buffer.from('gambar').toString('base64')}`;
  const file = decodeDataUrl(raw);
  assert.ok(file);
  assert.equal(file.mimetype, 'image/jpeg');
  assert.equal(file.originalname, 'photo.jpeg');
  assert.equal(file.buffer.toString(), 'gambar');
});

test('decodeDataUrl menerima data URL PNG', () => {
  const raw = `data:image/png;base64,${Buffer.from('png').toString('base64')}`;
  const file = decodeDataUrl(raw);
  assert.equal(file.mimetype, 'image/png');
  assert.equal(file.originalname, 'photo.png');
});

test('decodeDataUrl menolak format selain gambar', () => {
  assert.equal(decodeDataUrl(''), null);
  assert.equal(decodeDataUrl('data:text/plain;base64,YQ=='), null);
  assert.equal(decodeDataUrl('bukan-base64!!!'), null);
});

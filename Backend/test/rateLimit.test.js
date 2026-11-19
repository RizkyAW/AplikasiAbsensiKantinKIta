const test = require('node:test');
const assert = require('node:assert/strict');
const { loginRateLimit } = require('../src/utils/rateLimit');

function request(middleware, ip) {
  const req = { ip, socket: { remoteAddress: ip } };
  const res = {
    headers: {},
    setHeader(key, value) { this.headers[key] = value; }
  };
  let error = null;
  let passed = 0;
  middleware(req, res, (err) => {
    if (err) error = err;
    else passed += 1;
  });
  return { error, passed, res };
}

test('login rate limit memblokir setelah batas tercapai', () => {
  const middleware = loginRateLimit({ max: 2, windowMs: 60_000 });

  assert.equal(request(middleware, '10.9.0.1').passed, 1);
  assert.equal(request(middleware, '10.9.0.1').passed, 1);

  const blocked = request(middleware, '10.9.0.1');
  assert.equal(blocked.passed, 0);
  assert.equal(blocked.error.statusCode, 429);
  assert.equal(blocked.error.code, 'RATE_LIMITED');
  assert.ok(Number(blocked.res.headers['Retry-After']) > 0);
});

test('IP berbeda tidak ikut terblokir', () => {
  const middleware = loginRateLimit({ max: 1, windowMs: 60_000 });
  request(middleware, '10.9.1.1');
  request(middleware, '10.9.1.1'); // terblokir
  assert.equal(request(middleware, '10.9.1.2').passed, 1);
});

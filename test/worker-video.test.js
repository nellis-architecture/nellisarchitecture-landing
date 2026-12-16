const { test, mock } = require('node:test');
const assert = require('node:assert/strict');

const load = async () => (await import('../worker/index.js')).default;
const URL_MP4 = 'https://x.dev/wp-content/uploads/2026/12/film.mp4';
const BYTES = '0123456789';

const ask = async (range, { method = 'GET', status = 200, url = URL_MP4 } = {}) => {
  const worker = await load();
  const asset = () => new Response(status === 200 && method === 'GET' ? BYTES : null, {
    status, headers: { 'Content-Type': 'video/mp4', ETag: '"e"', 'Cache-Control': 'public' },
  });
  const env = { ASSETS: { fetch: mock.fn(async () => asset()) } };
  const headers = range ? { Range: range } : {};
  return worker.fetch(new Request(url, { method, headers }), env);
};

[
  ['bytes=0-1', '01', 'bytes 0-1/10'],
  ['bytes=4-6', '456', 'bytes 4-6/10'],
  ['bytes=0-', BYTES, 'bytes 0-9/10'],
  ['bytes=7-', '789', 'bytes 7-9/10'],
  ['bytes=8-99', '89', 'bytes 8-9/10'],
  ['bytes=-3', '789', 'bytes 7-9/10'],
  ['bytes=-99', BYTES, 'bytes 0-9/10'],
].forEach(([range, body, contentRange]) => {
  test(`a video answers 206 to ${range} and keeps the asset headers`, async () => {
    const res = await ask(range);
    assert.equal(res.status, 206);
    assert.equal(res.headers.get('Content-Range'), contentRange);
    assert.equal(res.headers.get('Content-Length'), String(body.length));
    assert.equal(res.headers.get('Accept-Ranges'), 'bytes');
    assert.equal(res.headers.get('Content-Type'), 'video/mp4');
    assert.equal(res.headers.get('ETag'), '"e"');
    assert.equal(res.headers.get('Cache-Control'), 'public');
    assert.equal(await res.text(), body);
  });
});

['bytes=10-', 'bytes=12-20', 'bytes=-0'].forEach((range) => {
  test(`a video answers 416 to ${range}`, async () => {
    const res = await ask(range);
    assert.equal(res.status, 416);
    assert.equal(res.headers.get('Content-Range'), 'bytes */10');
  });
});

[undefined, 'bytes=0-1,4-5', 'bytes=6-4', 'bytes=-', 'items=0-1'].forEach((range) => {
  test(`a video answers 200 with the full file to ${range || 'no Range'}`, async () => {
    const res = await ask(range);
    assert.equal(res.status, 200);
    assert.equal(await res.text(), BYTES);
  });
});

test('HEAD, 304 and 404 of a video pass through', async () => {
  assert.equal((await ask('bytes=0-1', { method: 'HEAD' })).status, 200);
  assert.equal((await ask('bytes=0-1', { status: 304 })).status, 304);
  assert.equal((await ask('bytes=0-1', { status: 404 })).status, 404);
});

test('a file that is not an upload video gets no range', async () => {
  const url = 'https://x.dev/wp-content/uploads/a.jpg';
  assert.equal((await ask('bytes=0-1', { url })).status, 200);
});

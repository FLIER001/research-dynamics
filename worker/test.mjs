// 不联网自检：node --test worker/test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { makeToken } from './src/index.js';

const SITE = 'https://flier001.github.io/research-dynamics';
const store = new Map();
const env = {
  SITE_URL: SITE,
  SESSION_SECRET: 'test-secret',
  GITHUB_CLIENT_ID: 'cid',
  GITHUB_CLIENT_SECRET: 'sec',
  FAVS: { get: async (k) => JSON.parse(store.get(k) ?? 'null'), put: async (k, v) => void store.set(k, v) },
};
const call = (method, path, token, body) =>
  worker.fetch(new Request(`https://api.test${path}`, {
    method,
    headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(body && { 'Content-Type': 'application/json' }) },
    ...(body && { body: JSON.stringify(body) }),
  }), env);
const token = (uid) => makeToken('test-secret', { id: uid, login: `u${uid}`, avatar_url: '' });
const item = (n) => ({ id: `news-brief-20261213.html#${n}`, t: `标题${n}`, s: 'FT', a: '摘要', d: '2026-12-13', f: 'news-brief-20261213.html', c: 'brief', junk: 'x'.repeat(999) });
const ids = (p) => p.then((r) => r.json()).then((x) => x.items.map((i) => i.id));

test('登录跳转只接受本站回跳地址', async () => {
  const bad = await call('GET', '/login?return=https://evil.example/x');
  assert.equal(bad.status, 400);
  const ok = await call('GET', `/login?return=${encodeURIComponent(`${SITE}/news-brief-20261213.html`)}`);
  assert.equal(ok.status, 302);
  assert.match(ok.headers.get('Location'), /^https:\/\/github\.com\/login\/oauth\/authorize\?client_id=cid/);
});

test('回调拒绝伪造的 state', async () => {
  assert.equal((await call('GET', '/callback?code=1&state=bogus')).status, 400);
});

test('GitHub 授权成功后，回调地址带着可用的登录凭据', async () => {
  const state = (await call('GET', `/login?return=${encodeURIComponent(`${SITE}/fav.html`)}`)).headers.get('Location').match(/state=([^&]+)/)[1];
  const realFetch = globalThis.fetch;
  const replies = [
    ['https://github.com/login/oauth/access_token', { access_token: 'gh-token' }],
    ['https://api.github.com/user', { id: 7, login: 'someone', avatar_url: 'https://a/v.png' }],
  ];
  globalThis.fetch = async (input) => {
    const hit = replies.find(([u]) => String(input) === u);
    assert.ok(hit, `unexpected request ${input}`);
    return new Response(JSON.stringify(hit[1]));
  };
  try {
    const r = await call('GET', `/callback?code=abc&state=${encodeURIComponent(state)}`);
    assert.equal(r.status, 302);
    const back = r.headers.get('Location');
    assert.ok(back.startsWith(`${SITE}/fav.html#token=`), back);
    assert.doesNotMatch(back, /object|Promise/);
    const me = await call('GET', '/me', back.split('#token=')[1]);
    assert.deepEqual(await me.json(), { login: 'someone', avatar: 'https://a/v.png', kind: 'github' });
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('GitHub 换取登录信息失败时，回到收藏页并提示失败', async () => {
  const state = (await call('GET', `/login?return=${encodeURIComponent(`${SITE}/fav.html`)}`)).headers.get('Location').match(/state=([^&]+)/)[1];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('{}');
  try {
    const r = await call('GET', `/callback?code=bad&state=${encodeURIComponent(state)}`);
    assert.equal(r.headers.get('Location'), `${SITE}/fav.html?login=failed`);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('未登录或令牌被篡改返回 401', async () => {
  assert.equal((await call('GET', '/me')).status, 401);
  assert.equal((await call('GET', '/me', `${await token(1)}x`)).status, 401);
  assert.deepEqual(await (await call('GET', '/me', await token(1))).json(), { login: 'u1', avatar: '', kind: 'github' });
});

test('收藏的增、查、删，重复与非法条目', async () => {
  const t1 = await token(1);
  assert.deepEqual(await ids(call('GET', '/favs', t1)), []);
  const post = (body) => call('POST', '/favs', t1, body);
  let items = (await (await post(item(5))).json()).items;
  assert.equal(items.length, 1);
  assert.equal('junk' in items[0], false, '未知字段不落库');
  items = (await (await post({ ...item(5), t: '改了标题' })).json()).items;
  assert.equal(items.length, 1, '同一 id 不重复收藏');
  assert.equal(items[0].t, '标题5', '重复收藏不覆盖原标题');
  assert.equal((await post({ id: '<script>' })).status, 400);
  assert.equal((await post(null)).status, 400);
  await post(item(9));
  assert.deepEqual(await ids(call('GET', '/favs', t1)), ['news-brief-20261213.html#9', 'news-brief-20261213.html#5'], '新的排前面');
  assert.deepEqual(await ids(call('GET', '/favs', await token(2))), [], '用户之间互相隔离');
  assert.deepEqual(await ids(call('DELETE', '/favs?id=news-brief-20261213.html%235', t1)), ['news-brief-20261213.html#9']);
});

test('跨域预检与响应头', async () => {
  const r = await call('OPTIONS', '/favs');
  assert.equal(r.status, 204);
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), new URL(SITE).origin);
});

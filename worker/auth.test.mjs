// Supabase 令牌校验自检（不联网，公钥用内存生成的 EC 密钥对）：node --test worker/auth.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import worker, { makeToken } from './src/index.js';

const SITE = 'https://flier001.github.io/research-dynamics';
const SB = 'https://proj.supabase.co';
const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64j = (o) => b64(new TextEncoder().encode(JSON.stringify(o)));

let privKey, otherPriv, jwkPublic;
const kvStore = new Map();
const env = { SITE_URL: SITE, SESSION_SECRET: 's', GITHUB_CLIENT_ID: 'cid', FAVS: { get: async (k) => (kvStore.has(k) ? JSON.parse(kvStore.get(k)) : null), put: async (k, v) => kvStore.set(k, v) }, SUPABASE_URL: SB };

async function jwt(claims, kid = 'k1', key = privKey) {
  const h = b64j({ alg: 'ES256', typ: 'JWT', kid });
  const p = b64j(claims);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(`${h}.${p}`));
  return `${h}.${p}.${b64(sig)}`;
}
const valid = (sub = '1111-2222', email = 'a@b.com', extra = {}) => ({ iss: `${SB}/auth/v1`, aud: 'authenticated', sub, email, exp: Math.floor(Date.now() / 1000) + 3600, ...extra });
const call = (path, tok, method = 'GET', body) =>
  worker.fetch(new Request(`https://w.dev${path}`, { method, headers: { ...(tok && { Authorization: `Bearer ${tok}` }), 'Content-Type': 'application/json' }, ...(body && { body: JSON.stringify(body) }) }), env);


before(async () => {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  privKey = pair.privateKey;
  jwkPublic = await crypto.subtle.exportKey('jwk', pair.publicKey);
  jwkPublic.kid = 'k1'; jwkPublic.alg = 'ES256'; jwkPublic.use = 'sig';
  const other = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  otherPriv = other.privateKey;
  globalThis.fetch = async (url) => {
    assert.equal(url, `${SB}/auth/v1/.well-known/jwks.json`);
    return new Response(JSON.stringify({ keys: [jwkPublic] }));
  };
});
after(() => { delete globalThis.fetch; });

test('有效的 Supabase 令牌可用，uid 带 sb: 前缀且与 GitHub 隔离', async () => {
  const r = await call('/me', await jwt(valid()));
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { login: 'a@b.com', avatar: '', kind: 'email' });
  await call('/favs', await jwt(valid()), 'POST', { id: 'news-brief-20261231.html#1', t: '邮箱收藏' });
  const gh = await makeToken('s', { id: '12345', login: 'FLIER001' });
  assert.deepEqual((await (await call('/favs', gh)).json()).items, [], 'GitHub 用户看不到邮箱用户的收藏');
  assert.equal((await (await call('/favs', await jwt(valid()))).json()).items.length, 1);
  assert.ok([...kvStore.keys()][0].startsWith('u:sb:1111-2222'), 'KV 键与 GitHub 旧键互不覆盖');
});

test('拒绝伪造、过期、错误受众与错误签发者的令牌', async () => {
  assert.equal((await call('/me', await jwt(valid(), 'k1', otherPriv))).status, 401);
  assert.equal((await call('/me', await jwt(valid('id', 'a@b.com', { exp: 1 })))).status, 401);
  assert.equal((await call('/me', await jwt(valid('id', 'a@b.com', { aud: 'anon' })))).status, 401);
  assert.equal((await call('/me', await jwt(valid('id', 'a@b.com', { iss: 'https://evil/auth/v1' })))).status, 401);
  assert.equal((await call('/me', await jwt(valid()))).status, 200, '正常令牌仍通过');
});

test('配置 SUPABASE_URL 后，原有的 GitHub 令牌照常可用', async () => {
  const gh = await makeToken('s', { id: '12345', login: 'FLIER001' });
  assert.deepEqual(await (await call('/me', gh)).json(), { login: 'FLIER001', avatar: '', kind: 'github' });
});

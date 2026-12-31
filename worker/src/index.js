// 收藏服务：GitHub OAuth 登录 + 每个用户的收藏列表（存 KV，一个用户一个键）。
// 令牌是无状态的签名串，由前端存在 localStorage、以 Bearer 方式携带，不依赖第三方 Cookie。
const TOKEN_DAYS = 30;
const MAX_ITEMS = 2000;
const DAY = 86400e3;
const enc = new TextEncoder();

const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function hmac(secret, msg) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64(await crypto.subtle.sign('HMAC', key, enc.encode(msg)));
}

async function pack(secret, obj) {
  const body = b64(enc.encode(JSON.stringify(obj)));
  return `${body}.${await hmac(secret, body)}`;
}

async function unpack(secret, token) {
  const i = (token || '').indexOf('.');
  if (i < 0) return null;
  const body = token.slice(0, i);
  if ((await hmac(secret, body)) !== token.slice(i + 1)) return null;
  try { return JSON.parse(new TextDecoder().decode(unb64(body))); } catch { return null; }
}

function makeToken(secret, user) {
  return pack(secret, { uid: user.id, login: user.login, avatar: user.avatar_url, exp: Date.now() + TOKEN_DAYS * DAY });
}

// 收藏条目只保留已知字段并限长，id 形如 news-brief-20261213.html#5
function clean(raw) {
  const s = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
  const id = s(raw && raw.id, 80);
  if (!/^[\w.-]+\.html#\d+$/.test(id)) return null;
  return { id, n: s(raw.n, 40), t: s(raw.t, 200), s: s(raw.s, 160), a: s(raw.a, 160), d: s(raw.d, 10), f: s(raw.f, 60), c: s(raw.c, 12) };
}

async function list(kv, uid) {
  return (await kv.get(`u:${uid}`, 'json')) || [];
}

function reply(body, status, extra) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra } });
}

function redirect(to, extra) {
  return new Response(null, { status: 302, headers: { Location: to, ...extra } });
}

async function githubUser(code, env) {
  const res = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code }),
  });
  const { access_token } = await res.json().catch(() => ({}));
  if (!access_token) throw new Error('token exchange failed');
  const user = await fetch('https://api.github.com/user', { headers: { Authorization: `Bearer ${access_token}`, 'User-Agent': 'research-dynamics-fav' } });
  return user.json();
}

// —— Supabase 登录令牌校验：Worker 只用公钥验签，不接触 Supabase 私钥 ——
let jwksCache = { keys: [], at: 0 };

const fromB64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const fromB64Json = (s) => JSON.parse(new TextDecoder().decode(fromB64(s)));

async function loadJwks(env) {
  if (Date.now() - jwksCache.at < 5 * 60 * 1000 && jwksCache.keys.length) return jwksCache.keys;
  const base = env.SUPABASE_URL.replace(/\/$/, '');
  const r = await fetch(`${base}/auth/v1/.well-known/jwks.json`).catch(() => null);
  const body = r && r.ok ? await r.json().catch(() => null) : null;
  if (body && Array.isArray(body.keys) && body.keys.length) jwksCache = { keys: body.keys, at: Date.now() };
  return jwksCache.keys;
}

async function asymmetricVerify(header, data, sig, env) {
  const keys = await loadJwks(env);
  const candidates = keys.filter((k) => (header.kid ? k.kid === header.kid : true));
  const params = header.alg === 'ES256' ? { name: 'ECDSA', namedCurve: 'P-256' } : { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
  const verifyParams = header.alg === 'ES256' ? { name: 'ECDSA', hash: 'SHA-256' } : { name: 'RSASSA-PKCS1-v1_5' };
  for (const jwk of candidates) {
    try {
      const key = await crypto.subtle.importKey('jwk', jwk, params, false, ['verify']);
      if (await crypto.subtle.verify(verifyParams, key, sig, data)) return true;
    } catch { /* 换下一枚候选公钥 */ }
  }
  return false;
}

async function verifySupabase(token, env) {
  if (!env.SUPABASE_URL) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  let header, claims;
  try { header = fromB64Json(parts[0]); claims = fromB64Json(parts[1]); } catch { return null; }
  const data = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
  let ok = false;
  try {
    if (header.alg === 'HS256' && env.SUPABASE_JWT_SECRET) {
      const key = await crypto.subtle.importKey('raw', enc.encode(env.SUPABASE_JWT_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
      ok = await crypto.subtle.verify('HMAC', key, fromB64(parts[2]), data);
    } else if (header.alg === 'ES256' || header.alg === 'RS256') {
      ok = await asymmetricVerify(header, data, fromB64(parts[2]), env);
    }
  } catch { return null; }
  if (!ok || !claims.sub || !claims.exp || claims.exp * 1000 < Date.now()) return null;
  const base = env.SUPABASE_URL.replace(/\/$/, '');
  if (claims.iss && claims.iss !== `${base}/auth/v1`) return null;
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.includes('authenticated')) return null;
  // 与 GitHub 用户的键分开：邮箱用户 uid 带 sb: 前缀
  return { uid: `sb:${claims.sub}`, login: claims.email || '邮箱用户', email: claims.email || '', avatar: '', kind: 'email' };
}

async function currentUser(request, env) {
  const raw = (request.headers.get('Authorization') || '').replace(/^Bearer /, '');
  // 本站签发的令牌只有一段点号分隔的签名；JWT 是三段
  if (raw.split('.').length === 2) {
    const u = await unpack(env.SESSION_SECRET, raw);
    if (u && u.exp >= Date.now()) return { uid: String(u.uid), login: u.login, avatar: u.avatar, kind: 'github' };
    return null;
  }
  try { return await verifySupabase(raw, env); } catch { return null; }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const site = `${env.SITE_URL}/`;
    const cors = {
      // 跨域允许来源只能是不带路径的 origin，带上路径会被浏览器拒绝
      'Access-Control-Allow-Origin': new URL(env.SITE_URL).origin,
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    };
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const json = (body, status = 200) => reply(body, status, cors);
    // 密钥未配置时给出明确错误，否则签名步骤会抛出未捕获异常
    if (!env.SESSION_SECRET) return json({ error: 'worker not configured: SESSION_SECRET missing' }, 500);

    if (url.pathname === '/login') {
      const back = url.searchParams.get('return');
      if (!back || !back.startsWith(site)) return json({ error: 'bad return url' }, 400);
      const state = await pack(env.SESSION_SECRET, back);
      const q = new URLSearchParams({ client_id: env.GITHUB_CLIENT_ID, redirect_uri: `${url.origin}/callback`, state });
      return redirect(`https://github.com/login/oauth/authorize?${q}`, cors);
    }

    if (url.pathname === '/callback') {
      const state = await unpack(env.SESSION_SECRET, url.searchParams.get('state'));
      if (typeof state !== 'string' || !state.startsWith(site)) return json({ error: 'bad state' }, 400);
      try {
        const token = await makeToken(env.SESSION_SECRET, await githubUser(url.searchParams.get('code'), env));
        return redirect(`${state}#token=${token}`);
      } catch {
        return redirect(`${env.SITE_URL}/fav.html?login=failed`);
      }
    }

    // 以下接口需要登录
    const user = await currentUser(request, env);
    if (!user) return json({ error: 'unauthorized' }, 401);
    if (url.pathname === '/me') return json({ login: user.login, avatar: user.avatar || '', kind: user.kind });

    if (url.pathname === '/favs') {
      const key = `u:${user.uid}`;
      const items = await list(env.FAVS, user.uid);
      if (request.method === 'GET') return json({ items });
      if (request.method === 'POST') {
        const item = clean(await request.json().catch(() => null));
        if (!item) return json({ error: 'bad item' }, 400);
        if (!items.some((x) => x.id === item.id)) {
          item.at = Date.now();
          items.unshift(item);
          await env.FAVS.put(key, JSON.stringify(items.slice(0, MAX_ITEMS)));
        }
        return json({ items });
      }
      if (request.method === 'DELETE') {
        const id = url.searchParams.get('id');
        const kept = items.filter((x) => x.id !== id);
        if (kept.length !== items.length) await env.FAVS.put(key, JSON.stringify(kept));
        return json({ items: kept });
      }
    }
    return json({ error: 'not found' }, 404);
  },
};

export { makeToken };

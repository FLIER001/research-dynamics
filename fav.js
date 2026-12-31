// 收藏功能：期页里每条观点、要闻的标题右侧加收藏按钮；fav.html 显示收藏列表。
// GitHub 登录由 Worker 处理；邮箱登录由浏览器直连 Supabase Auth，得到的令牌与 GitHub 令牌统一存 rd_token，交给 Worker 验签。
(function () {
  var API = 'https://research-dynamics-fav.flier.workers.dev'; // Worker 地址；留空则不显示收藏功能
  var SUPABASE = {
    url: '',   // Supabase 项目地址，例如 https://abcdefgh.supabase.co；留空时只显示 GitHub 登录
    key: '',   // publishable key（sb_publishable_...）或 legacy anon key，可公开放在网页里
  };
  var KEY = { token: 'rd_token', favs: 'rd_favs', pending: 'rd_pending', refresh: 'rd_refresh' };
  var SERIES = { 'news-brief': 'brief', 'research-dynamics': 'research', 'policy-watch': 'policy', 'academic-frontier': 'academic' };
  var CSS = '.fav{float:right;margin:0 0 0 8px;padding:0 2px;border:0;background:none;color:#b9a86f;font:inherit;font-size:19px;line-height:1.5;cursor:pointer;}'
    + '.fav:hover,.fav[aria-pressed="true"]{color:#c9971c;}'
    + 'article.fav-hit{outline:2px solid #c9971c;outline-offset:6px;}'
    + '#favmsg{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#161616;color:#fff;padding:8px 14px;border-radius:6px;font-size:14px;z-index:99;}'
    + '.fav-bar{display:flex;justify-content:space-between;align-items:center;}'
    + '.fav-head{display:inline-flex;align-items:center;gap:10px;font-size:13px;color:var(--sub);}'
    + '.fav-head .tab{font-size:12px;padding:2px 8px;}'
    + '.fav-rm{margin-top:2px;}'
    + '.auth{margin:8px 0 20px;padding:18px 16px;border:1px solid var(--line);background:#fff;max-width:440px;}'
    + '.auth h2{font-size:17px;margin:0 0 12px;border:0;padding:0;}'
    + '.auth label{display:block;font-size:13px;color:var(--sub);margin:10px 0 4px;}'
    + '.auth input{width:100%;border:1px solid #d8d2c6;padding:8px 10px;font:inherit;font-size:15px;background:#fffdf9;}'
    + '.auth .row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:14px;}'
    + '.auth .code-line{display:flex;gap:8px;margin:4px 0 0;}'
    + '.auth .code-line input{flex:1;min-width:0;}'
    + '.auth .btn{background:var(--accent);color:#fff;border:1px solid var(--accent);padding:8px 14px;font-size:14px;cursor:pointer;}'
    + '.auth .btn-plain{background:#fff;color:var(--ink);border:1px solid #d8d2c6;padding:8px 14px;font-size:14px;cursor:pointer;white-space:nowrap;}'
    + '.auth .btn:disabled,.auth .btn-plain:disabled{opacity:.55;cursor:default;}'
    + '.auth .links{display:flex;flex-wrap:wrap;gap:14px;margin-top:12px;font-size:13px;}'
    + '.auth .links a{color:var(--accent);cursor:pointer;text-decoration:underline;}'
    + '.auth .or{display:flex;align-items:center;gap:10px;color:var(--sub);font-size:12px;margin:16px 0 12px;}'
    + '.auth .or::before,.auth .or::after{content:"";flex:1;border-top:1px solid var(--line);}'
    + '.auth .tip{font-size:13px;color:var(--sub);margin:10px 0 0;}'
    + '.auth .err{color:#a11;font-size:13px;margin:8px 0 0;}'
    + '.auth .gh{width:100%;border:1px solid #d8d2c6;background:#f6f3ec;padding:9px 14px;font-size:14px;cursor:pointer;text-align:left;}';
  var file = location.pathname.split('/').pop();

  var button = function (text, onClick, cls) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = cls || 'tab';
    b.textContent = text;
    b.addEventListener('click', onClick);
    return b;
  };
  function el(tag, text, cls) {
    var e = document.createElement(tag);
    if (text) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  }


  function get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }
  function set(k, v) { localStorage.setItem(k, JSON.stringify(v)); }
  function say(msg) {
    var old = document.getElementById('favmsg');
    if (old) old.remove();
    var t = document.createElement('div');
    t.id = 'favmsg';
    t.textContent = msg;
    document.body.append(t);
    setTimeout(function () { t.remove(); }, 3200);
  }
  function supabaseOn() { return !!(SUPABASE.url && SUPABASE.key); }
  function clearAuth() {
    localStorage.removeItem(KEY.token);
    localStorage.removeItem(KEY.favs);
    localStorage.removeItem(KEY.refresh);
  }

  function ghLogin() {
    // 回跳地址由 Worker 校验，只接受站点自身页面
    location.assign(new URL(`login?return=${encodeURIComponent(location.href.split('#')[0])}`, `${API}/`).href);
  }

  // 浏览器直连 Supabase Auth；密码只发给 Supabase，不经过我们的 Worker
  function sbFetch(path, body, token, method) {
    var headers = { apikey: SUPABASE.key, 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    return fetch(SUPABASE.url.replace(/\/$/, '') + path, { method: method || 'POST', headers: headers, body: body === undefined ? undefined : JSON.stringify(body) })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) {
          if (!r.ok) throw { code: d.code || d.error_code || '', msg: d.msg || d.error_description || d.message || d.error || '操作失败', status: r.status };
          return d;
        });
      })
      .catch(function (e) { if (e instanceof TypeError) throw { code: 'network' }; throw e; });
  }

  var ERR_TEXT = {
    invalid_credentials: '邮箱或密码不对',
    invalid_grant: '验证码错误或已过期',
    otp_expired: '验证码错误或已过期',
    email_exists: '这个邮箱已经注册过，请直接登录',
    user_already_exists: '这个邮箱已经注册过，请直接登录',
    weak_password: '密码太弱，请换一个更复杂的密码（至少 6 位）',
    same_password: '新密码不能与当前密码相同',
    over_email_send_rate_limit: '邮件发送太频繁，请过一会儿再试',
    over_request_rate_limit: '操作太频繁，请稍后再试',
    email_not_confirmed: '这个邮箱还没完成验证，可先点“邮箱验证码登录”收验证码完成验证',
    network: '网络连接失败，请检查网络后重试',
  };
  function errText(e) { return (e && ERR_TEXT[e.code]) || (e && e.msg) || '操作失败，请重试'; }

  function saveSession(d) {
    if (!d || !d.access_token) return false;
    set(KEY.token, d.access_token);
    if (d.refresh_token) set(KEY.refresh, d.refresh_token);
    return true;
  }

  // 邮箱用户的 Supabase 令牌约 1 小时过期，用 refresh_token 自动续期
  function ensureToken() {
    var tok = get(KEY.token);
    var ref = get(KEY.refresh);
    if (!ref) return Promise.resolve(tok);
    var payload = {};
    try { payload = JSON.parse(atob((tok || '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); } catch { /* 当作已过期处理 */ }
    if (tok && payload.exp && payload.exp * 1000 - Date.now() > 60000) return Promise.resolve(tok);
    return sbFetch('/auth/v1/token?grant_type=refresh_token', { refresh_token: ref }).then(function (d) {
      saveSession(d);
      return d.access_token;
    }).catch(function () { clearAuth(); return null; });
  }

  function api(method, path, body) {
    return ensureToken().then(function (tok) {
      if (!tok) { var e0 = new Error('unauthorized'); e0.loggedOut = true; throw e0; }
      return fetch(API + path, {
        method: method,
        headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
      }).then(function (r) {
        if (r.status === 401) { clearAuth(); var e = new Error('unauthorized'); e.loggedOut = true; throw e; }
        return r.json().then(function (d) { if (!r.ok) throw new Error(d.error); return d; });
      });
    });
  }
  function save(items) { set(KEY.favs, items.map(function (x) { return x.id; })); }

  // GitHub 登录回跳：#token= 里是 Worker 签发的令牌
  var cameBack = location.hash.match(/^#token=([\w.-]+)/);
  if (cameBack && API) {
    localStorage.removeItem(KEY.refresh);
    set(KEY.token, cameBack[1]);
    history.replaceState(null, '', location.pathname + location.search);
  }

  // 期页：给每条 article 加收藏按钮
  var arts = document.querySelectorAll('main article');
  var buttons = [];
  if (API) {
    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.append(style);
  }
  function flushPending() {
    var pending = get(KEY.pending);
    if (!pending) return Promise.resolve();
    return api('POST', '/favs', pending).then(function (d) {
      save(d.items);
      localStorage.removeItem(KEY.pending);
    }).catch(function () {});
  }
  function refreshStars() {
    if (!API || !get(KEY.token)) return;
    api('GET', '/favs').then(function (d) {
      save(d.items);
      var ids = d.items.map(function (x) { return x.id; });
      buttons.forEach(function (x) { x.paint(ids.indexOf(x.item.id) >= 0); });
    }).catch(function () {});
  }

  if (arts.length && API) {
    var date = (document.body.textContent.match(/(\d{4})年(\d{1,2})月(\d{1,2})日/) || []).slice(1);
    var cached = get(KEY.favs) || [];
    arts.forEach(function (el, i) {
      var h3 = el.querySelector('h3');
      var src = (el.querySelector('p.src') || { textContent: '' }).textContent
        .replace(/^\s*来源[:：]\s*/, '').replace(/原文链接\d*/g, '').replace(/[；;。\s]+$/, '').trim();
      // shortcut: 条目编号是它在页面中的序号，期页发布后再调整条目顺序会让旧收藏指错条目；需要长期稳定时改为按标题哈希定位
      var item = {
        id: `${file}#${i + 1}`,
        n: document.querySelector('h1').textContent.trim(),
        t: h3.textContent.replace(/^\s*\d+[.．、]\s*/, '').trim(),
        s: src.slice(0, 160),
        a: (el.querySelector('p.abs') || el).textContent.replace(/^\s*摘要[:：]\s*/, '').trim().slice(0, 160),
        d: date.length === 3 ? `${date[0]}-${date[1].padStart(2, '0')}-${date[2].padStart(2, '0')}` : '',
        f: file,
        c: SERIES[file.replace(/-\d{8}\.html$/, '')] || '',
      };
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'fav';
      b.textContent = '☆';
      var paint = function (on) {
        b.textContent = on ? '★' : '☆';
        b.setAttribute('aria-pressed', String(on));
        b.setAttribute('aria-label', on ? `取消收藏：${item.t}` : `收藏：${item.t}`);
      };
      paint(cached.indexOf(item.id) >= 0);
      b.addEventListener('click', function () {
        if (!get(KEY.token)) { set(KEY.pending, item); onNeedLogin(); return; }
        var on = b.getAttribute('aria-pressed') === 'true';
        (on ? api('DELETE', `/favs?id=${encodeURIComponent(item.id)}`) : api('POST', '/favs', item))
          .then(function (d) { save(d.items); paint(!on); })
          .catch(function (e) { if (e.loggedOut) onNeedLogin(); else say('收藏没有保存，请稍后再试'); });
      });
      buttons.push({ item: item, paint: paint });
      h3.prepend(b);
    });
    var hit = location.hash.match(/^#a=(\d+)/);
    if (hit && arts[hit[1] - 1]) {
      arts[hit[1] - 1].classList.add('fav-hit');
      arts[hit[1] - 1].scrollIntoView();
    }
  }

  function onNeedLogin() {
    var main = document.querySelector('main');
    var old = main.querySelector('.auth');
    if (old) { old.scrollIntoView(); return; }
    if (!supabaseOn()) { ghLogin(); return; }
    var panel = buildAuthPanel(function () { panel.remove(); flushPending().then(refreshStars); });
    main.insertBefore(panel, main.querySelector('article').closest('section'));
    panel.scrollIntoView();
  }

  if (get(KEY.token) && API) flushPending().then(refreshStars);

  var box = document.getElementById('favbox');
  if (!box) return;
  if (!API) { box.textContent = '收藏服务尚未配置。'; return; }

  // 登录面板：signin 密码登录、signup 密码注册、otp 验证码登录、forgot 找回密码
  function buildAuthPanel(done) {
    var wrap = el('div', '', 'auth');
    var mode = 'signin';
    var emailKeep = '';
    var fromSignup = false;
    var timer = null;

    function switchMode(m, viaSignup) { clearInterval(timer); fromSignup = !!viaSignup; mode = m; render(); }
    function field(labelText, type, placeholder, autocomplete) {
      wrap.append(el('label', labelText));
      var i = el('input');
      i.type = type;
      i.placeholder = placeholder || '';
      if (autocomplete) i.setAttribute('autocomplete', autocomplete);
      wrap.append(i);
      return i;
    }
    function footerLinks(pairs) {
      var links = el('div', '', 'links');
      pairs.forEach(function (p) {
        var a = el('a', p[0]);
        a.addEventListener('click', function (e) { e.preventDefault(); switchMode(p[1]); });
        links.append(a);
      });
      wrap.append(links);
    }
    function githubOption() {
      wrap.append(el('div', '或', 'or'));
      var gh = el('button', '用 GitHub 账号登录', 'gh');
      gh.type = 'button';
      gh.addEventListener('click', ghLogin);
      wrap.append(gh);
    }

    function render() {
      wrap.textContent = '';
      var titles = { signin: '登录后收藏', signup: '邮箱注册', otp: '邮箱验证码登录', forgot: '重置密码' };
      wrap.append(el('h2', titles[mode]));

      var email = field('邮箱', 'email', 'you@example.com', 'email');
      if (emailKeep) email.value = emailKeep;
      var pw = null, pw2 = null, code = null, sendBtn = null;
      var tipEl = el('p', '', 'tip');
      var errEl = el('p', '', 'err');
      var mainBtn = null;

      function err(msg) { var n = wrap.querySelector('.err'); if (n) n.textContent = msg || ''; }
      function tip(msg) { var n = wrap.querySelector('.tip'); if (n) n.textContent = msg || ''; }
      function addrOf() {
        var v = email.value.trim();
        if (!v || v.indexOf('@') < 1) { err('请填写正确的邮箱'); return ''; }
        emailKeep = v;
        return v;
      }
      function cooldown(btn) {
        var left = 60;
        btn.disabled = true;
        btn.textContent = `${left} 秒后可重发`;
        timer = setInterval(function () {
          left--;
          btn.textContent = left > 0 ? `${left} 秒后可重发` : '重新发送验证码';
          if (left <= 0) { clearInterval(timer); btn.disabled = false; }
        }, 1000);
      }
      function accept(d) {
        if (!saveSession(d)) { if (mainBtn) mainBtn.disabled = false; err('登录响应异常，请重试'); return; }
        clearInterval(timer);
        done && done();
      }
      function fail(e) { if (mainBtn) mainBtn.disabled = false; err(errText(e)); }

      function codeInput(labelText, onSend) {
        wrap.append(el('label', labelText));
        var line = el('div', '', 'code-line');
        var input = el('input');
        input.type = 'text';
        input.inputMode = 'numeric';
        input.placeholder = '邮件里的数字验证码';
        sendBtn = button('发送验证码', function () {
          var addr = addrOf();
          if (!addr) return;
          err('');
          sendBtn.disabled = true;
          onSend(addr).then(function () {
            tip(`邮件已发往 ${addr}，请查收（也看看垃圾箱）。`);
            cooldown(sendBtn);
          }).catch(function (e) {
            sendBtn.disabled = false;
            fail(e);
          });
        }, 'btn-plain');
        line.append(input, sendBtn);
        wrap.append(line);
        return input;
      }

      function actionRow(text, onClick) {
        var row = el('div', '', 'row');
        mainBtn = button(text, onClick, 'btn');
        row.append(mainBtn);
        wrap.append(row, tipEl, errEl);
      }

      if (mode === 'signin') {
        pw = field('密码', 'password', '', 'current-password');
        actionRow('登录', function () {
          var addr = addrOf();
          if (!addr) return;
          if (!pw.value) return err('请填写密码');
          mainBtn.disabled = true;
          sbFetch('/auth/v1/token?grant_type=password', { email: addr, password: pw.value }).then(accept).catch(fail);
        });
        tip('没有账号可点“注册新账号”，或点“邮箱验证码登录”。');
        footerLinks([['注册新账号', 'signup'], ['邮箱验证码登录', 'otp'], ['忘记密码', 'forgot']]);
        githubOption();
        return;
      }

      if (mode === 'signup') {
        pw = field('设置密码（至少 6 位）', 'password', '', 'new-password');
        pw2 = field('再输一次密码', 'password', '', 'new-password');
        actionRow('注册', function () {
          var addr = addrOf();
          if (!addr) return;
          if (pw.value.length < 6) return err('密码至少 6 位');
          if (pw.value !== pw2.value) return err('两次输入的密码不一致');
          mainBtn.disabled = true;
          sbFetch('/auth/v1/signup', { email: addr, password: pw.value }).then(function (d) {
            mainBtn.disabled = false;
            if (d.access_token) return accept(d);
            // 开启了邮箱确认：把邮箱与验证码输入框切出来确认
            switchMode('otp', true);
            var newTip = wrap.querySelector('.tip'); if (newTip) newTip.textContent = `验证邮件已发往 ${addr}，请把邮件里的验证码填入上方再点“用验证码登录”。`;
          }).catch(function (e) {
            mainBtn.disabled = false;
            if (e && (e.code === 'email_exists' || e.code === 'user_already_exists')) { var keep = addr; switchMode('signin'); emailKeep = keep; render(); var e0 = wrap.querySelector('input[type="email"]'); if (e0) e0.value = keep; tip('这个邮箱已经注册过，请直接登录。'); }
            fail(e);
          });
        });
        tip('注册时邮箱已存在或需验证，会引导你直接验证登录。');
        footerLinks([['已有账号？密码登录', 'signin'], ['邮箱验证码登录', 'otp']]);
        githubOption();
        return;
      }

      if (mode === 'otp') {
        // fromSignup：刚点过“注册”而来，邮件里是注册确认码（type=signup）；否则是 /otp 发的登录码（type=magiclink/email）
        code = codeInput('邮箱验证码', function (addr) {
          fromSignup = false; // 点了重发按钮改走 /otp，对应 magiclink/email 类型
          return sbFetch('/auth/v1/otp', { email: addr, create_user: true });
        });
        actionRow('用验证码登录', function () {
          var addr = addrOf();
          if (!addr || !code.value.trim()) return err('请填写邮箱和邮件里的验证码');
          mainBtn.disabled = true;
          verifyOtpTypes(addr, code.value.trim(), fromSignup ? ['signup', 'email'] : ['email', 'signup', 'magiclink']).then(accept).catch(fail);
        });
        tip('没用过这个邮箱也可以直接收验证码，验证通过后会自动为你建号。');
        footerLinks([['返回密码登录', 'signin'], ['注册密码账号', 'signup']]);
        githubOption();
        return;
      }

      if (mode === 'forgot') {
        code = codeInput('重置验证码', function (addr) { return sbFetch('/auth/v1/recover', { email: addr }); });
        wrap.lastChild.lastChild.textContent = '发重置码';
        pw = field('新密码（至少 6 位）', 'password', '', 'new-password');
        actionRow('确认新密码并登录', function () {
          var addr = addrOf();
          if (!addr || !code.value.trim()) return err('请填写邮箱和邮件里的重置验证码');
          if (pw.value.length < 6) return err('新密码至少 6 位');
          mainBtn.disabled = true;
          sbFetch('/auth/v1/verify', { email: addr, token: code.value.trim(), type: 'recovery' }).then(function (d) {
            if (!d.access_token) throw { code: 'invalid_grant' };
            return sbFetch('/auth/v1/user', { password: pw.value }, d.access_token, 'PUT').then(function () { return d; });
          }).then(accept).catch(fail);
        });
        tip('重置成功后会直接用新密码状态登录。');
        footerLinks([['返回密码登录', 'signin'], ['邮箱验证码登录', 'otp']]);
        return;
      }
    }

    render();
    return wrap;
  }

  // 依次尝试验证码类型（如 email 失败后试 signup），成功后令牌由 accept 处理
  function verifyOtpTypes(email, token, types) {
    return new Promise(function (resolve, reject) {
      var i = 0;
      function next() {
        if (i >= types.length) return reject({ code: 'invalid_grant' });
        sbFetch('/auth/v1/verify', { email: email, token: token, type: types[i++] }).then(function (d) {
          if (d && d.access_token) resolve(d); else next();
        }).catch(next);
      }
      next();
    });
  }

  function show(items) {
    box.textContent = '';
    set(KEY.favs, items.map(function (x) { return x.id; }));
    var head = el('span', '', 'fav-head');
    var who = el('span');
    head.append(who);
    head.append(button('退出登录', function () { clearAuth(); start(); }));
    var bar = document.querySelector('p.back');
    if (bar) {
      bar.classList.add('fav-bar');
      bar.append(head);
    } else {
      box.prepend(head);
    }
    api('GET', '/me').then(function (me) { who.textContent = `已登录：${me.login}`; }).catch(function () {});
    if (!items.length) box.append(el('p', '还没有收藏。打开任意一期，点击条目标题右侧的星标即可收藏。', 'cnt'));
    items.forEach(function (it) {
      var row = el('div', '', 'hit');
      row.dataset.c = it.c;
      row.append(el('div', `${it.n} · ${it.d}`, 'meta'));
      var link = el('a', it.t);
      link.href = `${it.f}#a=${it.id.split('#')[1]}`;
      row.append(link, el('div', [it.s, it.a].filter(Boolean).join('。'), 'snip'));
      row.append(button('取消收藏', function () {
        api('DELETE', `/favs?id=${encodeURIComponent(it.id)}`).then(function (d) { show(d.items); }).catch(function (e) { if (e.loggedOut) start(); else say('操作没有保存，请稍后再试'); });
      }, 'tab fav-rm'));
      box.append(row);
    });
  }

  function start() {
    box.textContent = '';
    document.querySelectorAll('.fav-head').forEach(function (elm) { elm.remove(); });
    if (!get(KEY.token)) {
      if (supabaseOn()) box.append(buildAuthPanel(start));
      else box.append(button('用 GitHub 登录', ghLogin));
      if (/[?&]login=failed/.test(location.search)) say('登录没有完成，请重试');
      return;
    }
    box.textContent = '正在加载…';
    ensureToken().then(function (tok) {
      if (!tok) return start();
      api('GET', '/favs').then(function (d) { show(d.items); }).catch(function (e) {
        if (e.loggedOut) start();
        else box.textContent = '收藏没有加载出来，请检查网络后刷新页面再试。';
      });
    });
  }
  start();
})();

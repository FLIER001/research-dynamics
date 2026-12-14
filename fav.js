// 收藏功能：期页里每条观点、要闻的标题右侧加收藏按钮；fav.html 显示收藏列表。
// 登录与收藏记录由 Worker（worker/ 目录）保存，登录令牌存在浏览器 localStorage。
(function () {
  var API = 'https://research-dynamics-fav.flier.workers.dev'; // Worker 地址；留空则不显示收藏功能
  var KEY = { token: 'rd_token', favs: 'rd_favs', pending: 'rd_pending' };
  var SERIES = { 'news-brief': 'brief', 'research-dynamics': 'research', 'policy-watch': 'policy', 'academic-frontier': 'academic' };
  var CSS = '.fav{float:right;margin:0 0 0 8px;padding:0 2px;border:0;background:none;color:#b9a86f;font:inherit;font-size:19px;line-height:1.5;cursor:pointer;}'
    + '.fav:hover,.fav[aria-pressed="true"]{color:#c9971c;}'
    + 'article.fav-hit{outline:2px solid #c9971c;outline-offset:6px;}'
    + '#favmsg{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#161616;color:#fff;padding:8px 14px;border-radius:6px;font-size:14px;z-index:99;}'
    + '.fav-bar{display:flex;justify-content:space-between;align-items:center;}'
    + '.fav-head{display:inline-flex;align-items:center;gap:10px;font-size:13px;color:var(--sub);}'
    + '.fav-head .tab{font-size:12px;padding:2px 8px;}'
    + '.fav-rm{margin-top:2px;}';
  var file = location.pathname.split('/').pop();

  function get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }
  function set(k, v) { localStorage.setItem(k, JSON.stringify(v)); }
  function say(msg) {
    var t = document.createElement('div');
    t.id = 'favmsg';
    t.textContent = msg;
    document.body.append(t);
    setTimeout(function () { t.remove(); }, 3000);
  }
  function login() {
    // 回跳地址由 Worker 校验，只接受站点自身页面
    location.assign(new URL(`login?return=${encodeURIComponent(location.href.split('#')[0])}`, `${API}/`).href);
  }
  function api(method, path, body) {
    return fetch(API + path, {
      method: method,
      headers: { Authorization: `Bearer ${get(KEY.token)}`, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    }).then(function (r) {
      if (r.status === 401) { localStorage.removeItem(KEY.token); throw { loggedOut: true }; }
      return r.json().then(function (d) { if (!r.ok) throw new Error(d.error); return d; });
    });
  }
  function save(items) { set(KEY.favs, items.map(function (x) { return x.id; })); }

  // 登录成功后 Worker 把令牌带回页面地址的 #token= 部分，收下后从地址栏去掉
  var cameBack = location.hash.match(/^#token=([\w.-]+)/);
  if (cameBack && API) {
    set(KEY.token, cameBack[1]);
    history.replaceState(null, '', location.pathname + location.search);
  }

  // 期页：给每条 article 加收藏按钮，编号与 search-index.json 的条目编号一致
  var arts = document.querySelectorAll('main article');
  var buttons = [];
  if (API) {
    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.append(style);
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
        if (!get(KEY.token)) { set(KEY.pending, item); login(); return; }
        var on = b.getAttribute('aria-pressed') === 'true';
        (on ? api('DELETE', `/favs?id=${encodeURIComponent(item.id)}`) : api('POST', '/favs', item))
          .then(function (d) { save(d.items); paint(!on); })
          .catch(function (e) { if (e.loggedOut) login(); else say('收藏没有保存，请稍后再试'); });
      });
      buttons.push({ item: item, paint: paint });
      h3.prepend(b);
    });
    // 从收藏页点进来时（地址带 #a=编号），定位并标出对应条目
    var hit = location.hash.match(/^#a=(\d+)/);
    if (hit && arts[hit[1] - 1]) {
      arts[hit[1] - 1].classList.add('fav-hit');
      arts[hit[1] - 1].scrollIntoView();
    }
  }

  if (get(KEY.token) && API) {
    // 登录前点过收藏的，登录回来后补上
    var pending = get(KEY.pending);
    if (pending) api('POST', '/favs', pending).then(save).catch(function () {});
    localStorage.removeItem(KEY.pending);
    api('GET', '/favs').then(function (d) {
      save(d.items);
      var ids = d.items.map(function (x) { return x.id; });
      buttons.forEach(function (x) { x.paint(ids.indexOf(x.item.id) >= 0); });
    }).catch(function () {});
  }

  // 收藏页
  var box = document.getElementById('favbox');
  if (!box) return;
  if (!API) { box.textContent = '收藏服务尚未配置。'; return; }
  var button = function (text, onClick) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'tab';
    b.textContent = text;
    b.addEventListener('click', onClick);
    return b;
  };
  function show(items) {
    box.textContent = '';
    set(KEY.favs, items.map(function (x) { return x.id; }));
    // 登录状态放在页面右上角，与“返回主页”同行
    var head = document.createElement('span');
    head.className = 'fav-head';
    var who = document.createElement('span');
    head.append(who);
    head.append(button('退出登录', function () {
      localStorage.removeItem(KEY.token);
      localStorage.removeItem(KEY.favs);
      start();
    }));
    var bar = document.querySelector('p.back');
    if (bar) {
      bar.classList.add('fav-bar');
      bar.append(head);
    } else {
      box.prepend(head);
    }
    api('GET', '/me').then(function (me) { who.textContent = `已登录：${me.login}`; }).catch(function () {});
    var empty = document.createElement('p');
    empty.className = 'cnt';
    empty.textContent = '还没有收藏。打开任意一期，点击条目标题右侧的星标即可收藏。';
    if (!items.length) box.append(empty);
    items.forEach(function (it) {
      var row = document.createElement('div');
      row.className = 'hit';
      row.dataset.c = it.c;
      var meta = document.createElement('div');
      meta.className = 'meta';
      meta.textContent = `${it.n} · ${it.d}`;
      var link = document.createElement('a');
      link.href = `${it.f}#a=${it.id.split('#')[1]}`;
      link.textContent = it.t;
      var snip = document.createElement('div');
      snip.className = 'snip';
      snip.textContent = [it.s, it.a].filter(Boolean).join('。');
      row.append(meta, link, snip);
      var rm = button('取消收藏', function () {
        api('DELETE', `/favs?id=${encodeURIComponent(it.id)}`).then(function (d) { show(d.items); }).catch(function (e) { if (e.loggedOut) login(); else say('操作没有保存，请稍后再试'); });
      });
      rm.classList.add('fav-rm');
      row.append(rm);
      box.append(row);
    });
  }
  function start() {
    box.textContent = '';
    document.querySelectorAll('.fav-head').forEach(function (el) { el.remove(); });
    if (!get(KEY.token)) {
      box.append(button('用 GitHub 登录', login));
      if (/[?&]login=failed/.test(location.search)) say('登录没有完成，请重试');
      return;
    }
    box.textContent = '正在加载…';
    api('GET', '/favs').then(function (d) { show(d.items); }).catch(function (e) {
      if (e.loggedOut) start();
      else box.textContent = '收藏没有加载出来，请检查网络后刷新页面再试。';
    });
  }
  start();
})();

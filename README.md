# 研究动态站点说明

本仓库是四个中文简报栏目的发布站点，由 GitHub Pages 托管，首页汇总各栏目日历、归档与来源网站清单。

栏目与节奏（北京时间）：

- 全球重要经济政策观点与要闻简报：每日 08:00，文件 `news-brief-YYYYMMDD.html`
- 智库与国际组织研究动态：工作日 08:15，文件 `research-dynamics-YYYYMMDD.html`
- 国内外政策动态：工作日 08:30，文件 `policy-watch-YYYYMMDD.html`
- 学术研究前沿：每周更新，文件 `academic-frontier-YYYYMMDD.html`

各栏目内容规范由作者本地维护；简报规范的同步副本见 `spec-news-brief.md`，其余栏目规范不在本仓库。

发布机制：每期只提交一期 HTML 源文件，源文件不含目录代码与返回主页入口。推送到 main 后，GitHub Actions 自动注入右侧目录与返回主页入口，并重建首页、归档页、`site.css`、`manifest.json` 与搜索索引。

常驻文件：

- `style-template.html`：版式模板
- `_site_style.txt`：样式与各栏目主色源，`site.css` 由它生成
- `build_index.py`：首页与归档生成，含各栏目来源网站清单
- `add_toc.py`：目录与返回主页入口注入
- `index.html`、`archive-*.html`、`manifest.json`、`search-index.json`：机器人生成，勿手改

## 收藏功能

不登录可以正常阅读；登录后可收藏每一期里的单条观点或要闻，在 `fav.html` 集中查看。登录方式支持邮箱+密码（注册不需要验证码）与 GitHub 账号并列。

- `fav.js`：期页标题右侧的星标按钮与收藏页逻辑，由 `add_toc.py` 挂到每一期页面
- `fav.html`：收藏页，首页顶部有入口
- `worker/`：Cloudflare Worker，负责 GitHub 登录、校验 Supabase 邮箱登录令牌，并保存收藏；站点本身仍只托管在 GitHub Pages

### GitHub 登录与收藏服务部署

1. 在 GitHub 的 Settings → Developer settings → OAuth Apps 新建应用，Homepage URL 填站点地址，Authorization callback URL 填 `https://<Worker 地址>/callback`，记下 Client ID 与 Client Secret。
2. 在 `worker/` 目录执行 `npx wrangler kv namespace create FAVS`，把输出的 id 填进 `wrangler.toml`，并把 Client ID 填进 `GITHUB_CLIENT_ID`。
3. 执行 `npx wrangler secret put GITHUB_CLIENT_SECRET` 和 `npx wrangler secret put SESSION_SECRET`（后者填一串长随机字符串），再执行 `npx wrangler deploy`。
4. 把 Worker 地址填进 `fav.js` 开头的 `API` 后推送。`API` 留空时页面不显示收藏功能。

自检：`node --test worker/test.mjs worker/auth.test.mjs`（不需要联网）。

### 邮箱登录（Supabase）

邮箱密码只发给 Supabase Auth，不经过本站 Worker。登录成功后浏览器拿到 Supabase 签发的令牌，Worker 用 Supabase 的公开公钥（JWKS，`/auth/v1/.well-known/jwks.json`）验签后识别用户。邮箱用户的收藏与 GitHub 用户的收藏分开存放，同一邮箱换浏览器登录能看到同一份收藏；同一人的 GitHub 账号与邮箱账号默认是两个独立账号，收藏不自动合并。

开启步骤（只需在 Supabase 后台设置，不需要 SMTP、不需要配置邮件发送）：

1. 在 supabase.com 新建项目（免费版即可），记下项目地址（形如 `https://xxxxxxxx.supabase.co`）和 Settings → API Keys 里的 Publishable key（`sb_publishable_...`，可公开放在网页里，不是密钥）。
2. 关闭邮箱验证：Authentication → Sign In / Providers（或旧版 Authentication → Providers）→ 找到 Email 一行点开展开设置：
   - Email provider 保持开启（Enabled）；
   - **关闭 Confirm email**（关闭后注册时不会要求邮箱验证，也不会发验证邮件，填邮箱和密码直接登录）；
   - 保持 **Confirm phone** 关闭（本功能不用手机号）。
   - 注意 Supabase 后台版本差异：较新的界面在 Authentication → Emails → General 或 Authentication → Sign In / Providers → Email 下，找到 `Confirm email` 开关关掉即可。
3. 在 `fav.js` 顶部的 `SUPABASE` 里填上 `url` 和 `key`，在 `worker/wrangler.toml` 的 `SUPABASE_URL` 填上同一个项目地址，然后重新部署 Worker 并推送代码。`SUPABASE` 留空时网站只显示 GitHub 登录。

不做邮箱验证码与找回密码邮件的影响：任何人都能用任意邮箱地址注册账号（不验证该邮箱归属），密码由 Supabase 加密保管；忘记密码没有自助找回入口，需站长在 Supabase 后台 Authentication → Users 里找到该用户手动重设密码。

已知限制：退出登录只清除浏览器里的令牌；收藏按条目在页面中的序号定位，期页发布后若调整条目顺序，旧收藏会指向错位的条目。

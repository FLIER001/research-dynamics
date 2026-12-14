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

不登录可以正常阅读；用 GitHub 账号登录后，可收藏每一期里的单条观点或要闻，在 `fav.html` 集中查看。

- `fav.js`：期页标题右侧的星标按钮与收藏页逻辑，由 `add_toc.py` 挂到每一期页面
- `fav.html`：收藏页，首页顶部有入口
- `worker/`：Cloudflare Worker，负责 GitHub 登录并保存收藏，站点本身仍只托管在 GitHub Pages

首次部署：

1. 在 GitHub 的 Settings → Developer settings → OAuth Apps 新建应用，Homepage URL 填站点地址，Authorization callback URL 填 `https://<Worker 地址>/callback`，记下 Client ID 与 Client Secret。
2. 在 `worker/` 目录执行 `npx wrangler kv namespace create FAVS`，把输出的 id 填进 `wrangler.toml`，并把 Client ID 填进 `GITHUB_CLIENT_ID`。
3. 执行 `npx wrangler secret put GITHUB_CLIENT_SECRET` 和 `npx wrangler secret put SESSION_SECRET`（后者填一串长随机字符串），再执行 `npx wrangler deploy`。
4. 把 Worker 地址填进 `fav.js` 开头的 `API` 后推送。`API` 留空时页面不显示收藏功能。

改动 Worker 后重新执行 `npx wrangler deploy`。接口自检：`node --test worker/test.mjs`。

已知限制：登录令牌 30 天有效，退出登录只清除浏览器里的令牌；收藏按条目在页面中的序号定位，期页发布后若调整条目顺序，旧收藏会指向错位的条目。

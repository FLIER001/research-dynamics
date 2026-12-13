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

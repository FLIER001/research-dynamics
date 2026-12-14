#!/usr/bin/env python3
"""扫描本目录成品页，生成 index.html（每日动态）、月度日历页、三个归档页、site.css、manifest.json。"""
import re, os, json, datetime, glob, hashlib

BASE = os.path.dirname(os.path.abspath(__file__))
STYLE = open(os.path.join(BASE, "_site_style.txt"), encoding="utf-8").read()
VER = hashlib.md5(STYLE.encode()).hexdigest()[:6]
SERIES = [
    ("brief", "要闻观点摘编", "news-brief"),
    ("research", "智库与国际组织研究动态", "research-dynamics"),
    ("policy", "国内外政策动态", "policy-watch"),
    ("academic", "学术研究前沿", "academic-frontier"),
]
TAG = {"academic": '<span class="tag">周更</span>'}
# 各栏目来源网站，按重要性排序；首页每个栏目的日历后以可折叠列表展示
SOURCES = {
    "brief": [
        ("观点", [
            ("The Economist", "https://www.economist.com/"),
            ("Financial Times", "https://www.ft.com/"),
        ]),
        ("要闻", [
            ("The Wall Street Journal", "https://www.wsj.com/"),
            ("Bloomberg", "https://www.bloomberg.com/"),
            ("Reuters", "https://www.reuters.com/"),
            ("MIT Technology Review", "https://www.technologyreview.com/"),
        ]),
    ],
    "research": [
        ("智库", [
            ("Brookings Institution", "https://www.brookings.edu/"),
            ("RAND Corporation", "https://www.rand.org/"),
            ("CSIS", "https://www.csis.org/"),
            ("Carnegie Endowment for International Peace", "https://carnegieendowment.org/"),
            ("Council on Foreign Relations", "https://www.cfr.org/"),
            ("Chatham House", "https://www.chathamhouse.org/"),
            ("IISS", "https://www.iiss.org/"),
            ("Bruegel", "https://www.bruegel.org/"),
            ("PIIE", "https://www.piie.com/"),
            ("CEPR（VoxEU）", "https://cepr.org/"),
            ("Center for Global Development", "https://www.cgdev.org/"),
            ("Kiel Institute", "https://www.kielinstitut.de/"),
            ("Institute for Fiscal Studies", "https://ifs.org.uk/"),
            ("CSET", "https://cset.georgetown.edu/"),
            ("Stanford HAI", "https://hai.stanford.edu/"),
            ("McKinsey Global Institute", "https://www.mckinsey.com/mgi/our-research"),
            ("Goldman Sachs Research", "https://www.goldmansachs.com/intelligence"),
        ]),
        ("国际组织", [
            ("IMF", "https://www.imf.org/"),
            ("World Bank", "https://www.worldbank.org/"),
            ("OECD", "https://www.oecd.org/"),
            ("ILO", "https://www.ilo.org/"),
            ("BIS", "https://www.bis.org/"),
            ("UN DESA", "https://www.un.org/en/desa"),
            ("UNDP", "https://www.undp.org/"),
            ("UNCTAD", "https://unctad.org/"),
            ("WTO", "https://www.wto.org/"),
            ("WHO", "https://www.who.int/"),
            ("UNESCO", "https://www.unesco.org/"),
            ("ADB", "https://www.adb.org/"),
        ]),
        ("政策分析平台", [
            ("Foreign Affairs", "https://www.foreignaffairs.com/"),
            ("Project Syndicate", "https://www.project-syndicate.org/"),
            ("Foreign Policy", "https://foreignpolicy.com/"),
        ]),
        ("机构研究博客", [
            ("OpenAI News", "https://openai.com/news/"),
            ("Anthropic Research", "https://www.anthropic.com/research"),
            ("Google Research Blog", "https://research.google/blog/"),
            ("Microsoft Research Blog", "https://www.microsoft.com/en-us/research/blog/"),
            ("Meta AI Blog", "https://ai.meta.com/blog/"),
            ("NVIDIA Developer Blog", "https://developer.nvidia.com/blog/"),
        ]),
        ("学者", [
            ("Sam Altman", "https://blog.samaltman.com/"),
            ("Dario Amodei", "https://www.darioamodei.com/"),
            ("Ethan Mollick", "https://www.oneusefulthing.org/"),
            ("Jason Furman", "https://econvitals.org/"),
            ("Anton Korinek", "https://www.korinek.com/"),
            ("Erik Brynjolfsson", "https://hai.stanford.edu/people/erik-brynjolfsson"),
            ("Dani Rodrik", "https://rodrik.typepad.com/"),
            ("David Autor", "https://economics.mit.edu/people/faculty/david-h-autor"),
        ]),
    ],
    "policy": [
        ("中国", [
            ("中国政府网政策文件库", "https://sousuo.www.gov.cn/zcwjk/policyDocumentLibrary"),
            ("人力资源和社会保障部", "https://www.mohrss.gov.cn/"),
            ("国家卫生健康委员会", "https://www.nhc.gov.cn/"),
            ("国家发展和改革委员会", "https://www.ndrc.gov.cn/"),
            ("国家统计局", "https://www.stats.gov.cn/"),
            ("国家互联网信息办公室", "https://www.cac.gov.cn/"),
            ("国家医疗保障局", "https://www.nhsa.gov.cn/"),
        ]),
        ("美国", [
            ("Federal Register", "https://www.federalregister.gov/"),
            ("White House", "https://www.whitehouse.gov/"),
            ("HHS", "https://www.hhs.gov/"),
            ("CMS", "https://www.cms.gov/"),
            ("Department of Labor", "https://www.dol.gov/"),
            ("Social Security Administration", "https://www.ssa.gov/"),
            ("Congress.gov", "https://www.congress.gov/"),
        ]),
        ("欧盟", [
            ("European Commission", "https://commission.europa.eu/"),
            ("EUR-Lex", "https://eur-lex.europa.eu/"),
            ("Eurostat", "https://ec.europa.eu/eurostat"),
        ]),
        ("英国", [
            ("GOV.UK", "https://www.gov.uk/"),
            ("Department for Work and Pensions", "https://www.gov.uk/government/organisations/department-for-work-pensions"),
            ("Department of Health and Social Care", "https://www.gov.uk/government/organisations/department-of-health-and-social-care"),
            ("NHS England", "https://www.england.nhs.uk/"),
            ("Office for National Statistics", "https://www.ons.gov.uk/"),
            ("Competition and Markets Authority", "https://www.gov.uk/government/organisations/competition-and-markets-authority"),
        ]),
        ("日本", [
            ("首相官邸", "https://www.kantei.go.jp/"),
            ("厚生劳动省", "https://www.mhlw.go.jp/"),
            ("经济产业省", "https://www.meti.go.jp/"),
            ("数字厅", "https://www.digital.go.jp/"),
            ("内阁府", "https://www.cao.go.jp/"),
            ("统计局", "https://www.stat.go.jp/"),
        ]),
        ("德国", [
            ("联邦政府", "https://www.bundesregierung.de/"),
            ("联邦劳动和社会事务部", "https://www.bmas.de/"),
            ("联邦卫生部", "https://www.bundesgesundheitsministerium.de/"),
            ("联邦教育和研究部", "https://www.bmbf.de/"),
            ("联邦统计局", "https://www.destatis.de/"),
        ]),
        ("法国", [
            ("法国政府", "https://www.gouvernement.fr/"),
            ("劳动部", "https://travail-emploi.gouv.fr/"),
            ("卫生部", "https://sante.gouv.fr/"),
            ("INSEE", "https://www.insee.fr/"),
            ("DREES", "https://drees.solidarites-sante.gouv.fr/"),
        ]),
    ],
    "academic": [
        ("工作论文", [
            ("NBER", "https://www.nber.org/"),
            ("CEPR", "https://cepr.org/"),
            ("IZA", "https://www.iza.org/"),
        ]),
        ("期刊", [
            ("Quarterly Journal of Economics", "https://academic.oup.com/qje"),
            ("Journal of Political Economy", "https://www.journals.uchicago.edu/journals/jpe"),
            ("Review of Economic Studies", "https://academic.oup.com/restud"),
            ("American Economic Review", "https://www.aeaweb.org/journals/aer"),
            ("PNAS", "https://www.pnas.org/"),
            ("Nature", "https://www.nature.com/"),
            ("Nature Medicine", "https://www.nature.com/nm/"),
            ("Management Science", "https://pubsonline.informs.org/journal/mnsc"),
            ("The Lancet Planetary Health", "https://www.thelancet.com/journals/lanplh/home"),
            ("Journal of Economic Inequality", "https://link.springer.com/journal/10888"),
            ("Journal of European Social Policy", "https://journals.sagepub.com/home/esp"),
            ("Ageing & Society", "https://www.cambridge.org/core/journals/ageing-and-society"),
            ("Journal of Social Policy", "https://www.cambridge.org/core/journals/journal-of-social-policy"),
            ("Social Policy & Administration", "https://onlinelibrary.wiley.com/journal/14679515"),
            ("Population and Development Review", "https://onlinelibrary.wiley.com/journal/17284457"),
        ]),
    ],
}
WEEK = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"]
WK = ["一", "二", "三", "四", "五", "六", "日"]


def extract(path):
    s = open(path, encoding="utf-8").read()
    s = re.sub(r"<script.*?</script>|<style.*?</style>", "", s, flags=re.S)
    m = re.search(r'<div class="date">([^<]+)</div>', s) or re.search(r"<title>([^<]+)</title>", s)
    ds = m.group(1).strip() if m else ""
    mm = re.search(r"(\d{4})年(\d{1,2})月(\d{1,2})日", ds)
    iso = f"{int(mm.group(1)):04d}-{int(mm.group(2)):02d}-{int(mm.group(3)):02d}" if mm else ""
    fc = re.search(r"<footer>(.*?)</footer>", s)
    foot = re.sub(r"<[^>]+>", "", fc.group(1)).strip() if fc else ""
    return iso, ds, foot


def strip_tags(h):
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", h)).strip()


def extract_articles(path):
    s = open(path, encoding="utf-8").read()
    s = re.sub(r"<script.*?</script>|<style.*?</style>", "", s, flags=re.S)
    out = []
    for i, a in enumerate(re.findall(r"<article>([\s\S]*?)</article>", s), 1):
        t = re.search(r"<h3[^>]*>([\s\S]*?)</h3>", a)
        title = strip_tags(t.group(1)) if t else ""
        title = re.sub(r"^\s*\d+[.．、]\s*", "", title)
        src = re.search(r'<p class="src">([\s\S]*?)</p>', a)
        src = strip_tags(src.group(1)) if src else ""
        src = re.sub(r"\s*https?://\S+$", "", src)
        abs_ = re.search(r'<p class="abs">([\s\S]*?)</p>', a)
        ab = strip_tags(abs_.group(1)) if abs_ else strip_tags(a)
        out.append(dict(id=i, t=title, s=src, a=ab))
    return out


def collect():
    out = []
    for key, name, prefix in SERIES:
        for f in sorted(glob.glob(os.path.join(BASE, f"{prefix}-*.html"))):
            iso, ds, foot = extract(f)
            if iso:
                out.append(dict(series=key, name=name, file=os.path.basename(f), iso=iso, date=ds, footer=foot,
                                arts=extract_articles(f)))
    out.sort(key=lambda x: (x["iso"], x["series"]), reverse=True)
    return out


def mmdd(iso):
    d = datetime.date.fromisoformat(iso)
    return f"{d.month}-{d.day}"


def months_of(own):
    out = []
    for x in own:
        k = (int(x["iso"][:4]), int(x["iso"][5:7]))
        if k not in out:
            out.append(k)
    return out


def cal_html(own, y, m):
    first = datetime.date(y, m, 1)
    days = (datetime.date(y + (m == 12), (m % 12) + 1, 1) - first).days
    have = {x["iso"]: x["file"] for x in own}
    cells = ['<div class="wk">' + w + '</div>' for w in WK]
    for _ in range(first.weekday()):
        cells.append('<div class="d"></div>')
    today = datetime.date.today().isoformat()
    for day in range(1, days + 1):
        iso = f"{y:04d}-{m:02d}-{day:02d}"
        if iso in have:
            cls = "d on today" if iso == today else "d on"
            cells.append(f'<a class="{cls}" href="{have[iso]}">{day}</a>')
        elif iso == today:
            cells.append(f'<div class="d today">{day}</div>')
        else:
            cells.append(f'<div class="d">{day}</div>')
    return f'<div class="cal">{"".join(cells)}</div>'


SEARCH_BOX = """<div class="search" id="search">
<input id="q" type="search" placeholder="搜索标题、来源或摘要…" autocomplete="off">
<div class="tabs" id="tabs">
<button class="tab on" data-c="">全部</button>
<button class="tab" data-c="brief">要闻</button>
<button class="tab" data-c="research">智库</button>
<button class="tab" data-c="policy">政策</button>
<button class="tab" data-c="academic">学术</button>
</div>
<div class="hits" id="hits"></div>
</div>"""


def page(title, body, series=None):
    attr = f' data-series="{series}"' if series else ""
    return f"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#efece6">
<title>{title}</title>
<link rel="stylesheet" href="site.css?v={VER}">
</head>
<body{attr}><main>{body}</main></body></html>"""


def sources_html(key):
    groups = SOURCES.get(key)
    if not groups:
        return ""
    out = ['<details class="srcs"><summary>来源网站</summary>']
    for label, links in groups:
        if label:
            out.append(f'<p class="srcs-h">{label}</p>')
        out.append("<ul>")
        for name, url in links:
            out.append(f'<li><a href="{url}">{name}</a></li>')
        out.append("</ul>")
    out.append("</details>")
    return "".join(out)


def build_home(items):
    parts = ["<h1>研究动态</h1>", '<p class="favlink"><a href="fav.html">我的收藏</a></p>', SEARCH_BOX]
    for key, name, _ in SERIES:
        own = [x for x in items if x["series"] == key]
        ms = months_of(own)
        btns, panels = [], []
        for i, (y, m) in enumerate(ms):
            act = " on" if i == 0 else ""
            btns.append(f'<button class="btn{act}" data-series="{key}" data-month="{y}-{m:02d}">{y} 年 {m} 月</button>')
            style = "" if i == 0 else ' style="display:none"'
            panels.append(f'<div class="panel" data-series="{key}" data-month="{y}-{m:02d}"{style}>{cal_html(own, y, m)}</div>')
        if btns:
            head = f'<h2>{name}{TAG.get(key, "")}</h2><a class="arch" href="archive-{key}.html">归档</a>'
            parts.append(f'<div class="grp" data-series="{key}"><div class="head">\n{head}\n</div><div class="btns">{"".join(btns)}</div>{"".join(panels)}{sources_html(key)}</div>')
        else:
            parts.append(f'<div class="grp" data-series="{key}"><div class="head">\n<h2>{name}{TAG.get(key, "")}</h2>\n</div>{sources_html(key)}</div>')
    parts.append("""<script>
(function(){
var DATA=null, col='';
function load(cb){ if(DATA){cb();return;} var x=new XMLHttpRequest(); x.open('GET','search-index.json'); x.onload=function(){ try{DATA=JSON.parse(x.responseText);}catch(e){DATA=[];} cb(); }; x.onerror=function(){DATA=[];cb();}; x.send(); }
function esc(s){return s.replace(/[&<>"]/g,function(c){return({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c];});}
function run(){
  var q=document.getElementById('q').value.trim().toLowerCase(), out=document.getElementById('hits');
  if(!q){ out.innerHTML=''; out.style.display='none'; return; }
  load(function(){
    var words=q.split(/\s+/), res=[];
    for(var i=0;i<DATA.length;i++){ var it=DATA[i];
      if(col && it.c!==col) continue;
      var hay=(it.t+' '+it.s+' '+it.a).toLowerCase(), ok=true;
      for(var j=0;j<words.length;j++){ if(hay.indexOf(words[j])<0){ok=false;break;} }
      if(ok) res.push(it);
    }
    var h='';
    for(var k=0;k<res.length && k<50;k++){ var r=res[k];
      h+='<div class="hit" data-c="'+r.c+'"><div class="meta">'+esc(r.n)+' · '+esc(r.d)+'</div><a href="'+r.f+'">'+esc(r.t)+'</a><div class="snip">'+esc(r.a.slice(0,90))+'…</div></div>';
    }
    out.innerHTML = h ? '<div class="cnt">共 '+res.length+' 条'+(res.length>50?'，显示前 50 条':'')+'</div>'+h : '<div class="cnt">无结果</div>';
    out.style.display='block';
  });
}
var timer; document.getElementById('q').addEventListener('input',function(){ clearTimeout(timer); timer=setTimeout(run,150); });
document.querySelectorAll('.tab').forEach(function(b){ b.addEventListener('click',function(){
  document.querySelectorAll('.tab').forEach(function(x){x.classList.remove('on');}); b.classList.add('on'); col=b.dataset.c; run(); }); });
})();
document.querySelectorAll('.btn').forEach(function(b){
  b.addEventListener('click',function(){
    var s=b.dataset.series, m=b.dataset.month;
    document.querySelectorAll('.btn[data-series="'+s+'"]').forEach(function(x){x.classList.remove('on');});
    b.classList.add('on');
    document.querySelectorAll('.panel[data-series="'+s+'"]').forEach(function(x){
      x.style.display = (x.dataset.month===m) ? 'block' : 'none';
    });
  });
});
</script>""")
    return page("研究动态", "".join(parts))

def build_month(name, own, y, m):
    body = (f'<p class="back"><a href="index.html">首页</a></p><h1>{name}</h1>'
            f'<h2 class="yr">{y} 年 {m} 月</h2>' + cal_html(own, y, m))
    return page(f"{name} {y} 年 {m} 月", body)


def build_archive(key, name, own):
    body = [f'<p class="back"><a href="index.html">首页</a></p><h1>{name}</h1>']
    for y in sorted({x["iso"][:4] for x in own}, reverse=True):
        body.append(f'<h2 class="yr">{y}</h2>')
        for mo in sorted({x["iso"][5:7] for x in own if x["iso"][:4] == y}, reverse=True):
            grp = [x for x in own if x["iso"][:4] == y and x["iso"][5:7] == mo]
            body.append(f'<h3 class="mo">{int(mo)} 月</h3><ul>')
            for it in grp:
                w = WEEK[datetime.date.fromisoformat(it["iso"]).weekday()]
                body.append(f'<li><a href="{it["file"]}"><span>{mmdd(it["iso"])} {w}</span></a></li>')
            body.append("</ul>")
    return page(name, "".join(body), key)


if __name__ == "__main__":
    items = collect()
    open(os.path.join(BASE, "site.css"), "w", encoding="utf-8").write(STYLE)
    json.dump(items, open(os.path.join(BASE, "manifest.json"), "w", encoding="utf-8"),
              ensure_ascii=False, indent=1)
    open(os.path.join(BASE, "index.html"), "w", encoding="utf-8").write(build_home(items))
    for key, name, _ in SERIES:
        own = [x for x in items if x["series"] == key]
        open(os.path.join(BASE, f"archive-{key}.html"), "w", encoding="utf-8").write(
            build_archive(key, name, own))
    idx = []
    for it in items:
        for a in it["arts"]:
            if a["t"]:
                idx.append(dict(id=a["id"], t=a["t"], s=a["s"], a=a["a"], c=it["series"], n=it["name"],
                                d=it["iso"], f=it["file"]))
    json.dump(idx, open(os.path.join(BASE, "search-index.json"), "w", encoding="utf-8"), ensure_ascii=False)
    print("issues:", len(items), "articles:", len(idx))

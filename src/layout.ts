import { SWITCH_CSS } from "./render";
import { SITE, abs, esc, url } from "./site";

const MONO = 'ui-monospace,SFMono-Regular,"SF Mono",Menlo,Consolas,monospace';

export const CSS = `
*,*::before,*::after{box-sizing:border-box}
:root{
  color-scheme:light dark;
  --bg:#fff;--soft:#f3f4f6;--fg:#15171b;--mut:#5b616c;--line:#e2e4e8;
  --link:#1a55cf;--acc:#1f5fe0;--acc-hi:#174cb8;
  --warn:#875300;--bad:#b3261e;
  --w:min(100% - 3rem,68rem);
}
@media (prefers-color-scheme:dark){:root{
  --bg:#111215;--soft:#1c1e22;--fg:#eceef1;--mut:#a1a7b2;--line:#2c2f35;
  --link:#92b5ff;--acc:#2c67e6;--acc-hi:#2458c8;
  --warn:#e5b566;--bad:#ff9c94;
}}
html{-webkit-text-size-adjust:100%}
body{margin:0;overflow-wrap:break-word;background:var(--bg);color:var(--fg);font:1rem/1.6 system-ui,-apple-system,"Segoe UI",Roboto,Ubuntu,Cantarell,"Helvetica Neue",sans-serif}
.wrap{width:var(--w);margin-inline:auto}
a{color:var(--link);text-decoration-thickness:1px;text-underline-offset:.2em}
a:hover{text-decoration-thickness:2px}
:focus-visible{outline:2px solid var(--link);outline-offset:3px;border-radius:4px}
h1,h2,h3{line-height:1.2;font-weight:650;margin:0;text-wrap:balance}
h1{font-size:clamp(2.1rem,5vw,3.1rem);letter-spacing:-.032em;line-height:1.08}
h2{font-size:1.5rem;letter-spacing:-.02em;margin:4.5rem 0 1rem}
h3{font-size:1.06rem;letter-spacing:-.008em;margin:2rem 0 .4rem}
p{margin:0 0 1rem;max-width:42rem;text-wrap:pretty}
code,kbd{font-family:${MONO};font-size:.88em}
code{background:var(--soft);padding:.12em .35em;border-radius:4px;overflow-wrap:anywhere}
pre{background:var(--soft);padding:1rem 1.15rem;border-radius:8px;overflow-x:auto;margin:0 0 1.25rem}
pre code{background:none;padding:0;overflow-wrap:normal}
hr{border:0;border-top:1px solid var(--line);margin:3rem 0}
.sr,.skip:not(:focus){position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.skip:focus{position:absolute;left:1rem;top:1rem;background:var(--bg);padding:.6rem 1rem;z-index:9}
[hidden]{display:none!important}

.top .wrap{display:flex;align-items:center;flex-wrap:wrap;gap:0 2rem;padding:1rem 0}
.brand{display:inline-flex;align-items:center;gap:.55rem;min-height:2.75rem;font-weight:650;letter-spacing:-.015em;color:var(--fg);text-decoration:none}
.nav{display:flex;gap:0 1.6rem;margin-left:auto}
.nav a{display:flex;align-items:center;min-height:2.75rem;color:var(--mut);text-decoration:none;font-size:.95rem}
.nav a:hover,.nav a[aria-current]{color:var(--fg)}
.nav a[aria-current]{font-weight:600}

.crumbs{font-size:.88rem;color:var(--mut);margin-top:1.5rem}
.crumbs a{color:inherit}
.hero{padding:1.75rem 0 0}
.home h1{font-size:clamp(2.35rem,6.5vw,4.25rem);letter-spacing:-.04em}
.home .lede{max-width:none;font-size:1.2rem}
.lede{font-size:1.15rem;line-height:1.55;color:var(--mut);margin:1rem 0 0;max-width:40rem}
.stamp,.quiet-p{font-size:.9rem;color:var(--mut)}
.hero .stamp{margin:.75rem 0 0}

.btn{display:inline-flex;align-items:center;justify-content:center;min-height:2.75rem;padding:.5rem 1.15rem;border-radius:8px;
  background:var(--acc);color:#fff;font-weight:600;text-decoration:none}
.btn:hover{background:var(--acc-hi)}
.btn.quiet{background:var(--soft);color:var(--fg)}
.btn.quiet:hover{background:var(--line)}
.btn.xl{min-height:4rem;padding:.75rem 2rem;font-size:1.25rem;letter-spacing:-.012em;border-radius:10px}
.st{white-space:nowrap}
.st.warn{color:var(--warn);font-weight:600}
.st.bad{color:var(--bad);font-weight:600}
.off{color:var(--mut)}

.switch{border:0;margin:0;padding:0;min-width:0;position:relative}
.switch>input{position:absolute;opacity:0;pointer-events:none}
.tabs{display:inline-flex;max-width:100%;background:var(--soft);border-radius:10px;padding:4px}
.tabs label{display:flex;align-items:center;justify-content:center;min-height:2.5rem;padding:0 1.15rem;border-radius:7px;color:var(--mut);cursor:pointer;font-weight:550;text-align:center;line-height:1.2}
.tabs label:hover{color:var(--fg)}
.arch{margin-top:.75rem}
.arch>.tabs{background:none;padding:0;gap:.25rem}
.arch>.tabs label{min-height:2.25rem;padding:0 .8rem;font-size:.92rem}
.switch .arch>.tabs{margin-left:.2rem}
${SWITCH_CSS}

.picker{margin:2.5rem 0 0}
.choice{display:grid;grid-template-columns:minmax(0,1.45fr) minmax(0,1fr);gap:2.5rem 5rem;margin-top:2.25rem}
.choice h2{font-size:1.06rem;letter-spacing:-.008em;margin:0 0 .35rem}
.choice p{margin:0}
.first .file{margin-top:1.1rem;font-size:1.06rem}
.first .file b{font-weight:600}
.first .file+p{margin-top:.15rem}
.file span,.first .say,.second p{color:var(--mut)}
.first .say{margin-top:.75rem;max-width:34rem}
.second{font-size:.95rem}
.second .btn{margin:1rem 0 .75rem}
.foot{margin:2rem 0 0;font-size:.95rem;color:var(--mut);max-width:none}
.foot .all{display:inline-block;margin-top:.5rem;font-weight:600}

.needs{list-style:none;margin:0;padding:0}
.needs li{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.5fr) minmax(0,.8fr);gap:.25rem 2.5rem;padding:1.15rem 0;border-top:1px solid var(--line)}
.needs h3{margin:0}
.needs p{margin:0;color:var(--mut)}
.needs .to{color:var(--fg)}
.needs .to a{font-weight:600}
.needs .to small{display:block;color:var(--mut);font-size:.88rem}

.faq{border-top:1px solid var(--line)}
.faq details{border-bottom:1px solid var(--line)}
.faq summary{display:flex;align-items:center;justify-content:space-between;padding:1rem 0;font-weight:600}
.faq p{color:var(--mut);margin:0 0 1.25rem}
summary{cursor:pointer}

.cmp{--cols:minmax(0,1fr) 8.6rem 4.8rem 6.6rem 6.8rem 8.4rem;font-size:.94rem}
.cmp ul{list-style:none;margin:0;padding:0}
.cols,.row{display:grid;grid-template-columns:minmax(0,1fr) 11.5rem;column-gap:1rem}
.cols{grid-template-columns:var(--cols) 11.5rem;font-size:.85rem;color:var(--mut);padding-bottom:.6rem}
.row{grid-template-columns:var(--cols) 11.5rem;border-top:1px solid var(--line);padding:1.15rem 0 .55rem;position:relative;scroll-margin-top:1rem}
.anchor{position:absolute;top:0}
.row:target{background:var(--soft);box-shadow:-1rem 0 0 var(--soft),1rem 0 0 var(--soft)}
.row:target .btn.quiet{background:var(--line)}
.name h3{margin:0}
.name h3 a{color:inherit;text-decoration:none}
.name h3 a:hover{text-decoration:underline}
.name p{margin:.1rem 0 0;color:var(--mut)}
.row dl{display:contents}
.row dt{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.row dd{margin:0}
.row dd small,.get small{display:block;color:var(--mut);font-size:.86rem}
.v dd{font-variant-numeric:tabular-nums}
.get{position:relative;z-index:1;grid-column:7;grid-row:1/3}
.get .btn{width:100%}
.get small{margin-top:.35rem;text-align:center}
.row>.more{grid-column:1/-1;grid-row:2}
.more>summary{display:inline-flex;align-items:center;min-height:2.25rem;color:var(--mut);font-size:.9rem}
.more>summary::after,.faq summary::after{content:"";width:.42rem;height:.42rem;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(45deg);flex:none;margin:-.2rem .3rem 0 .55rem}
.more[open]>summary::after,.faq [open]>summary::after{transform:rotate(225deg);margin-top:.15rem}
summary::-webkit-details-marker{display:none}
.more>summary:hover{color:var(--fg)}
.more.dead{border-top:1px solid var(--line);padding-top:.5rem}
.more.dead .cols{display:none}
.panel{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);gap:1.5rem 4rem;padding:.75rem 0 1.75rem}
.files li{padding:.5rem 0}
.files a{font-weight:600}
.files .lbl a{font-weight:400}
.files .lbl{margin:1.25rem 0 .25rem;color:var(--mut)}
.files .lbl:first-child{margin-top:0}
.size,.fn,.sha{color:var(--mut)}
.fn,.sha{display:block;font-size:.84rem;overflow-wrap:anywhere;line-height:1.45}
.sha code{background:none;padding:0;font-size:.92em}
.about{color:var(--mut)}
.about p{margin:0 0 .75rem}
.about ul{list-style:disc;padding-left:1.1rem;margin:0 0 .75rem}
.about li{margin:.3rem 0}
.key{font-size:.9rem;color:var(--mut);margin:1rem 0 0;max-width:none;border-top:1px solid var(--line);padding-top:1rem}

.links{list-style:none;margin:0;padding:0;columns:2;column-gap:4rem}
.links li{break-inside:avoid;border-top:1px solid var(--line)}
.links a{display:block;padding:.85rem 0;font-weight:600;text-decoration:none;color:var(--fg)}
.links a:hover{color:var(--link)}
.links small{display:block;font-weight:400;font-size:.9rem;color:var(--mut)}

.facts{display:grid;grid-template-columns:max-content 1fr;gap:.3rem 1.5rem;margin:0;font-size:.95rem}
.facts dt{color:var(--mut)}
.facts dd{margin:0;overflow-wrap:anywhere}

.tw{position:relative;overflow-x:auto;margin:0 0 1.5rem}
table{border-collapse:collapse;width:100%;font-size:.94rem;font-variant-numeric:tabular-nums}
th,td{text-align:left;vertical-align:top;padding:.7rem 1.5rem .7rem 0;border-bottom:1px solid var(--line)}
th:last-child,td:last-child{padding-right:0}
th{font-weight:400;font-size:.88rem;color:var(--mut);white-space:nowrap}
td.nw{white-space:nowrap}
td code{overflow-wrap:break-word}
.old td{padding-block:.55rem;vertical-align:middle}
.old td:last-child{text-align:right}

.note{background:var(--soft);border-radius:10px;padding:1.1rem 1.35rem;margin:2rem 0}
.note p{margin:0 0 .5rem}
.note p:last-child,.note ul:last-child{margin-bottom:0}
.note ul,.notes{padding-left:1.1rem;margin:0 0 1rem}
.notes li,.note li{margin:.35rem 0;max-width:42rem}

.prose{max-width:42rem;margin-top:3rem}
.prose h2{margin-top:3rem}
.prose>h2:first-child{margin-top:0}
.prose ul,.prose ol{padding-left:1.3rem;margin:0 0 1rem}
.prose li{margin:.35rem 0}
.toc{margin:0 0 3rem;font-size:.95rem}
.toc b{font-weight:400;color:var(--mut)}
.toc ul{list-style:none;padding:0;margin:.35rem 0 0}
.toc li{margin:0}
.toc a{display:inline-block;padding:.2rem 0;text-decoration:none}
.toc a:hover{text-decoration:underline}

footer{margin-top:7rem;padding:2.5rem 0 3rem;font-size:.92rem;color:var(--mut);border-top:1px solid var(--line)}
.fcols{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:2rem;margin-bottom:2.5rem}
footer h2{font-size:.92rem;letter-spacing:0;font-weight:600;color:var(--fg);margin:0 0 .4rem}
footer ul{list-style:none;padding:0;margin:0}
footer li a{display:inline-block;padding:.2rem 0;color:inherit;text-decoration:none}
footer li a:hover{color:var(--fg);text-decoration:underline}

@media(max-width:62rem){
  .cmp{--cols:1fr}
  .cols{display:none}
  .row{grid-template-columns:minmax(0,1fr) 12rem;padding:1.4rem 0 .75rem;row-gap:.9rem}
  .row>.more{grid-row:auto;margin-top:-.6rem}
  .name{grid-column:1}
  .get{grid-column:2;grid-row:1/3}
  .row dl{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.7rem 1rem;margin:0;grid-column:1}
  .row dt{position:static;width:auto;height:auto;clip-path:none;font-size:.84rem;color:var(--mut)}
  .row .v{grid-column:1/3}
  .row .s{grid-column:3;grid-row:1}
  .v dd small{display:inline;margin-left:.5rem}
  .choice{gap:2.5rem 3rem}
}
@media(max-width:44rem){
  :root{--w:min(100% - 2.5rem,68rem)}
  .top .wrap{padding:.5rem 0 0}
  .nav{width:100%;margin:0;justify-content:space-between;gap:0 .5rem;flex-wrap:wrap}
  .crumbs{margin-top:.75rem}
  .hero{padding-top:1.25rem}
  .lede{font-size:1.06rem}
  h2{margin-top:3.5rem}
  .picker{margin-top:1.75rem}
  .tabs{display:flex}
  .tabs label{flex:1 1 auto;padding:0 .5rem;min-height:2.75rem}
  .arch>.tabs label{min-height:2.75rem;padding:0 .5rem}
  .switch .arch>.tabs{margin-left:0}
  .home .lede{font-size:1.06rem}
  .choice{grid-template-columns:minmax(0,1fr);margin-top:1.5rem;gap:2.25rem}
  .btn.xl{width:100%;padding-inline:1rem;font-size:1.15rem}
  .second .btn{width:100%}
  .needs li{grid-template-columns:minmax(0,1fr)}
  .needs .to{margin-top:.25rem}
  .row{grid-template-columns:minmax(0,1fr)}
  .get{grid-column:1;grid-row:auto;display:flex;flex-direction:row-reverse;align-items:center;justify-content:space-between;gap:1rem}
  .get .btn{width:10rem;flex:none}
  .get small{margin:0;text-align:left}
  .more>summary{min-height:2.75rem}
  .panel{grid-template-columns:minmax(0,1fr)}
  .files a{display:inline-block;padding:.35rem 0}
  .files .lbl a{padding:0}
  .links{columns:1}
  .links a,.faq summary{padding-block:.95rem}
  .toc a,footer li a{padding:.6rem 0}
  .fcols{grid-template-columns:repeat(2,minmax(0,1fr))}
  th,td{padding-right:1rem}
  td.nw{white-space:normal}
  td.nw:first-child:has(br){min-width:11rem}
  .old table{font-size:.84rem}
  .old th,.old td{padding-right:.6rem;white-space:nowrap}
  .old td{padding-block:0}
  .old td a{display:inline-block;padding:.75rem 0}
  footer{margin-top:5rem}
}
@media(prefers-reduced-motion:no-preference){.btn,.tabs label{transition:background-color .12s,color .12s}}
`.trim();

export interface PageMeta {
  title: string;
  description: string;
  path: string;
  /** Extra JSON-LD graph nodes. */
  schema?: Record<string, unknown>[];
  crumbs?: { label: string; href?: string }[];
  /** Rendered into <head>; used for prev/next and feed links. */
  head?: string;
}

const NAV = [
  { label: "Windows", href: "/windows/" },
  { label: "macOS", href: "/macos/" },
  { label: "Linux", href: "/linux/" },
  { label: "Android", href: "/android/" },
  { label: "Builds", href: "/builds/" },
  { label: "Guides", href: "/docs/" },
];

function crumbSchema(crumbs: { label: string; href?: string }[]) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map((c, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: c.label,
      ...(c.href ? { item: abs(c.href) } : {}),
    })),
  };
}

export function layout(meta: PageMeta, body: string): string {
  const canonical = abs(meta.path);
  const graph: Record<string, unknown>[] = [
    {
      "@type": "WebSite",
      "@id": `${SITE.origin}/#website`,
      name: SITE.name,
      url: SITE.origin,
      description: SITE.description,
    },
    ...(meta.crumbs && meta.crumbs.length > 1 ? [crumbSchema(meta.crumbs)] : []),
    ...(meta.schema ?? []),
  ];

  const crumbsHtml =
    meta.crumbs && meta.crumbs.length > 1
      ? `<nav class="crumbs wrap" aria-label="Breadcrumb">${meta.crumbs
          .map((c, i) =>
            i === meta.crumbs!.length - 1
              ? `<span aria-current="page">${esc(c.label)}</span>`
              : `<a href="${url(c.href!)}">${esc(c.label)}</a> <span aria-hidden="true">/</span> `,
          )
          .join("")}</nav>`
      : "";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(meta.title)}</title>
<meta name="description" content="${esc(meta.description)}">
<link rel="canonical" href="${canonical}">
<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(SITE.name)}">
<meta property="og:title" content="${esc(meta.title)}">
<meta property="og:description" content="${esc(meta.description)}">
<meta property="og:url" content="${canonical}">
<meta name="twitter:card" content="summary">
<meta name="twitter:title" content="${esc(meta.title)}">
<meta name="twitter:description" content="${esc(meta.description)}">
<meta name="theme-color" content="#111215" media="(prefers-color-scheme:dark)">
<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme:light)">
<link rel="icon" href="${url("/favicon.svg")}" type="image/svg+xml">
<link rel="alternate" type="application/atom+xml" title="${esc(SITE.name)} release feed" href="${url("/feed.xml")}">
${meta.head ?? ""}
<style>${CSS}</style>
<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c")}</script>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="top">
  <div class="wrap">
    <a class="brand" href="${url("/")}"><img src="${url("/favicon.svg")}" alt="" width="24" height="24" decoding="async">Chromium Builds</a>
    <nav class="nav" aria-label="Primary">
      ${NAV.map(
        (n) =>
          `<a href="${url(n.href)}"${meta.path === n.href || (n.href !== "/" && meta.path.startsWith(n.href)) ? ' aria-current="page"' : ""}>${esc(n.label)}</a>`,
      ).join("")}
    </nav>
  </div>
</header>
${crumbsHtml}
<main id="main" class="wrap">
${body}
</main>
<footer>
  <div class="wrap">
    <div class="fcols">
      <div>
        <h2>Platforms</h2>
        <ul>
          <li><a href="${url("/windows/")}">Chromium for Windows</a></li>
          <li><a href="${url("/macos/")}">Chromium for macOS</a></li>
          <li><a href="${url("/linux/")}">Chromium for Linux</a></li>
          <li><a href="${url("/android/")}">Chromium for Android</a></li>
          <li><a href="${url("/bsd/")}">Chromium for BSD</a></li>
          <li><a href="${url("/linux/packages/")}">Linux distribution packages</a></li>
          <li><a href="${url("/chromeos/")}">ChromeOS builds</a></li>
          <li><a href="${url("/chromium/")}">Official Chromium builds</a></li>
        </ul>
      </div>
      <div>
        <h2>Start here</h2>
        <ul>
          <li><a href="${url("/docs/which-chromium-build/")}">Which build should I use?</a></li>
          <li><a href="${url("/docs/chromium-vs-chrome/")}">Chromium vs Chrome</a></li>
          <li><a href="${url("/docs/verify-your-download/")}">Verify a download</a></li>
          <li><a href="${url("/my-version/")}">What version am I on?</a></li>
          <li><a href="${url("/docs/")}">All guides</a></li>
        </ul>
      </div>
      <div>
        <h2>Project</h2>
        <ul>
          <li><a href="${url("/api/")}">JSON API</a></li>
          <li><a href="${url("/docs/chrlauncher/")}">chrlauncher setup</a></li>
          <li><a href="${url("/feed.xml")}">Release feed</a></li>
          <li><a href="${url("/about/")}">About this site</a></li>
          <li><a href="${SITE.repo}" rel="noopener">Source on GitHub</a></li>
        </ul>
      </div>
    </div>
    <p style="margin:0">
      Chromium is a project of The Chromium Authors; this site is not affiliated with Google.
    </p>
  </div>
</footer>
</body>
</html>`;
}

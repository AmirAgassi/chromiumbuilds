import { mkdir, rm, readdir } from "node:fs/promises";
import { marked } from "marked";
import { compareVersions } from "./fetch";
import { GITHUB_SOURCES, SNAPSHOT_META } from "./sources";
import { layout } from "./layout";
import type { PageMeta } from "./layout";
import { abs, bytes, esc, relDate, shortDate, url, SITE } from "./site";
import {
  ARCH_LABEL,
  ARCH_SHORT,
  PLATFORM_LABEL,
  SIMD_PREFERENCE,
  SWITCH_PLATFORMS,
  blurbFor,
  buildSchema,
  buildTable,
  codecs,
  drm,
  fact,
  faqSchema,
  fileLabel,
  groupVariants,
  homepageFor,
  machineLabel,
  mainDownload,
  signIn,
  stamp,
  status,
  statusWhy,
  switcher,
  taglineFor,
} from "./render";
import type { Arch, Build, Manifest, Platform, SnapshotRelease, SnapshotTrack } from "./types";

const OUT = "dist";
const manifest: Manifest = await Bun.file("data/manifest.json").json();
const { builds, distros, snapshots, upstream, generatedAt } = manifest;
const written: { path: string; changefreq: string; priority: string }[] = [];
const warnings: string[] = [];
const note = (source: string, message: string) => warnings.push(`${source}: ${message}`);

async function page(path: string, meta: Omit<PageMeta, "path">, body: string, seo = { changefreq: "weekly", priority: "0.6" }) {
  const full = path.endsWith("/") ? `${path}index.html` : path;
  const file = `${OUT}${full}`;
  await mkdir(file.slice(0, file.lastIndexOf("/")), { recursive: true });
  await Bun.write(file, layout({ ...meta, path }, body));
  written.push({ path, ...seo });
}

const byPlatform = (p: Platform) => builds.filter((b) => b.platform === p);
const rank = (b: Build) => {
  const channelWeight = b.channel === "snapshot" ? -1 : b.channel === "dev" ? 1 : 0;
  const freshWeight = { current: 0, behind: 1, outdated: 2, abandoned: 3 }[b.freshness];
  return channelWeight * 10 + freshWeight;
};
const sorted = (list: Build[]) =>
  [...list].sort((a, b) => rank(a) - rank(b) || b.version.localeCompare(a.version, undefined, { numeric: true }));

/**
 * The best build by a third-party maintainer: current, with video and Widevine working, and not
 * pinned to a CPU generation the visitor may not have.
 */
function maintained(platform: Platform, arch: Arch): Build | undefined {
  const cands = builds.filter(
    (b) => b.platform === platform && b.arch.includes(arch) && b.channel !== "snapshot",
  );
  const score = (b: Build) => {
    let s = 0;
    if (b.channel === "dev") s += 30;
    if (b.freshness === "behind") s += 8;
    if (b.freshness === "outdated") s += 40;
    if (b.freshness === "abandoned") s += 200;
    if (!b.proprietaryCodecs) s += 12;
    if (!b.widevine) s += 6;
    if (b.simd) s += 4;
    return s;
  };
  return [...cands].sort((a, b) => score(a) - score(b))[0];
}

/** Google's own build for this target. */
const official = (platform: Platform, arch: Arch): Build | undefined =>
  builds.find((b) => b.channel === "snapshot" && b.platform === platform && b.arch.includes(arch));

/**
 * What a visitor is offered for one machine: the main button first, then the second option.
 * Swap the two to lead with Google's own build instead; all the wording follows the build itself.
 */
function choices(platform: Platform, arch: Arch): Build[] {
  return [maintained(platform, arch), official(platform, arch)].filter((b): b is Build => !!b);
}

/** Reading order for a list: the main pick, then live builds, then snapshots, then ones that fell behind. */
function listed(list: Build[], pickId?: string): Build[] {
  const weight = (b: Build) =>
    b.id === pickId ? -1 : b.channel === "snapshot" ? 2 : { current: 0, behind: 1, outdated: 3, abandoned: 4 }[b.freshness];
  return [...list].sort(
    (a, b) => weight(a) - weight(b) || b.version.localeCompare(a.version, undefined, { numeric: true }),
  );
}

const archesFor = (p: Platform): Arch[] => {
  // The machine most visitors have comes first, because that is what shows when nothing is detected.
  const order: Arch[] =
    p === "macos" || p === "android" ? ["arm64", "x64", "arm32", "x86", "universal"] : ["x64", "arm64", "x86", "arm32", "universal"];
  const present = new Set(byPlatform(p).flatMap((b) => b.arch));
  return order.filter((a) => present.has(a));
};

// ============================================================ home

/** One line per need. A project missing from the data drops out, and an outdated one says so. */
const NEEDS = [
  {
    need: "Closest to Chrome",
    text: "Browser sign-in, sync and video codecs all work. Follows the Chrome stable release. 64-bit Windows only.",
    project: "hibbiki",
    cta: "Hibbiki Chromium",
  },
  {
    need: "Nothing sent to Google",
    text: "Google's web services are removed from the source code. That also means no sign-in, and no paid streaming unless you add Widevine yourself.",
    project: "ungoogled-chromium",
    cta: "ungoogled-chromium",
  },
  {
    need: "Privacy, with streaming",
    text: "The same Google removal, with the Widevine module kept in. Some paid services may still refuse to play.",
    project: "marmaduke-windows",
    cta: "Marmaduke ungoogled",
  },
  {
    need: "Speed",
    text: "Compiled for newer processors, with versions for older ones. Covers Windows, macOS, Linux and Android.",
    project: "thorium",
    cta: "Thorium",
  },
  {
    need: "Windows 7, 8, Vista or XP",
    text: "A recent Chromium engine carried back to versions of Windows that nothing else here supports.",
    project: "supermium",
    cta: "Supermium",
  },
];

function needsList(): string {
  return `<ul class="needs">${NEEDS.map((n) => {
    const b = builds.find((x) => x.project === n.project);
    if (!b) return "";
    return `<li><h3>${esc(n.need)}</h3><p>${esc(n.text)}</p>
<p class="to"><a href="${url(`/builds/${n.project}/`)}">${esc(n.cta)}</a>${
      b.freshness === "current" ? "" : `<small>${status(b)}, on version ${esc(b.version.split(".")[0])}</small>`
    }</p></li>`;
  }).join("")}</ul>`;
}

const faqList = (faq: { q: string; a: string }[]) =>
  `<div class="faq">${faq.map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join("")}</div>`;

/** Ticks the radio for the visitor's machine. Everything it can show is already on the page. */
const DETECT_SCRIPT = `
(function(){
  var ua=navigator.userAgent,p=navigator.platform||"",plat=null,arch=null,touched=false;
  function on(id){var e=document.getElementById(id);if(e)e.checked=true;}
  function show(){if(plat&&!touched){on("os-"+plat);on("arch-"+plat+"-"+arch);}}
  function reveal(id){var e=document.getElementById(id);if(e)e.hidden=false;}
  function unfold(){var e=location.hash&&document.getElementById(location.hash.slice(1));e=e&&e.closest(".row");e=e&&e.querySelector("details");if(e)e.open=true;}
  addEventListener("hashchange",unfold);unfold();
  document.addEventListener("change",function(){touched=true;});
  if(/iPhone|iPad|iPod/.test(ua)||(/^Mac/.test(p)&&navigator.maxTouchPoints>1)){reveal("on-ios");return;}
  if(/Android/i.test(ua)){plat="android";arch=/armv7|armeabi/i.test(ua)?"arm32":"arm64";}
  else if(/Win/i.test(p)||/Windows/i.test(ua)){plat="windows";arch=/ARM64/i.test(ua)?"arm64":/WOW64|Win64|x64|x86_64/i.test(ua)?"x64":"x86";
    if(/Windows NT [56]\\./.test(ua))reveal("on-old-windows");}
  else if(/Mac/i.test(p)||/Mac OS X/i.test(ua)){plat="macos";arch="x64";
    try{var g=document.createElement("canvas").getContext("webgl"),r=g&&g.getExtension("WEBGL_debug_renderer_info");
      if(r&&/Apple/.test(g.getParameter(r.UNMASKED_RENDERER_WEBGL)))arch="arm64";}catch(e){}}
  else if(/Linux|X11/i.test(p)||/Linux/i.test(ua)){plat="linux";arch=/aarch64|arm64/i.test(ua+p)?"arm64":/i[3-6]86/.test(ua+p)&&!/x86_64/.test(ua+p)?"x86":"x64";}
  show();
  var d=navigator.userAgentData;
  if(d&&d.getHighEntropyValues)d.getHighEntropyValues(["architecture","bitness"]).then(function(v){
    if(v.architecture==="arm")arch=v.bitness==="32"?"arm32":"arm64";
    else if(v.architecture==="x86")arch=v.bitness==="32"?"x86":"x64";
    show();}).catch(function(){});
})();`.trim();

/** For the two visitors the main button cannot help. Shown by the script, reachable without it. */
const DETECT_NOTES = `<div class="note" id="on-ios" hidden><p><b>There is no Chromium for iPhone or iPad.</b> Apple requires browsers on iOS to use its
own engine. <a href="${url("/docs/chromium-on-ios/")}">Why, and what you can do instead</a>.</p></div>
<div class="note" id="on-old-windows" hidden><p><b>This looks like an older version of Windows.</b> The main downloads here need Windows 10 or newer.
<a href="${url("/builds/supermium/")}">Supermium</a> is the one that runs on Windows XP, Vista, 7 and 8.
<a href="${url("/docs/chromium-on-old-windows/")}">What to know first</a>.</p></div>`;

const SNAPSHOT_SHORT =
  "The newest code, built automatically by Google and tested by nobody. No video codecs, no streaming DRM and no sign-in.";

function fileLine(b: Build): string {
  const d = mainDownload(b);
  return [fileLabel(b, d), bytes(d.size)].filter(Boolean).map(esc).join(", ");
}

/** What a build gives you, in a sentence built only from its own data. */
function saying(b: Build): string {
  if (b.channel === "snapshot") return SNAPSHOT_SHORT;
  const has = [
    b.proprietaryCodecs ? "video codecs" : "",
    b.widevine ? "the Widevine streaming module" : "",
    b.google === "sync" ? "browser sign-in" : "",
  ].filter(Boolean);
  const list = has.length > 1 ? `${has.slice(0, -1).join(", ")} and ${has.at(-1)}` : has[0];
  const lacks = b.google === "sync" ? "" : b.google === "ungoogled" ? " Google services, including sign-in, are removed." : " Browser sign-in is not available.";
  // "Current" is judged by major version, so this names the major and not the exact release.
  const what = b.channel === "stable" && b.freshness === "current" ? `Chromium ${b.milestone}, the current stable version` : `Chromium ${b.milestone}`;
  return `${what}${list ? `, with ${list}` : ""}.${lacks}`;
}

const needsAvx = (b: Build) => {
  const simd = mainDownload(b).simd ?? b.simd;
  return simd === "avx" || simd === "avx2" || simd === "avx512"
    ? ` Needs a processor with ${simd === "avx512" ? "AVX-512" : simd.toUpperCase()}${simd === "avx2" ? ", so roughly 2013 or newer" : ""}. Older processors need one of the other files.`
    : "";
};

function primaryChoice(b: Build): string {
  const d = mainDownload(b);
  const bad = b.freshness === "current" && b.channel !== "snapshot" ? "" : `${status(b)}. ${esc(b.channel === "snapshot" ? "" : statusWhy(b))} `;
  return `<div class="first">
<a class="btn xl" href="${esc(d.url)}" rel="noopener nofollow" download>Download Chromium for ${PLATFORM_LABEL[b.platform]}</a>
<p class="file"><b>${esc(b.projectName)}</b> <span>${esc(b.version)}</span></p>
<p class="file-meta quiet-p">${fileLine(b)}, released ${relDate(b.releasedAt)} by ${esc(b.maintainer)}.
<a href="${url(`/${b.platform}/#${esc(b.id)}`)}">${d.sha256 ? "Checksum and other files" : "Other files"}</a></p>
<p class="say">${bad}${esc(saying(b))}${needsAvx(b)}</p>
</div>`;
}

function secondChoice(b: Build): string {
  const d = mainDownload(b);
  const track = snapshots.find((t) => t.id === b.id);
  const snap = b.channel === "snapshot";
  return `<div class="second">
<h2>${snap ? "Or Google's own untested build" : `Or a maintained build: ${esc(b.projectName)}`}</h2>
<p>${snap || b.freshness === "current" ? "" : `${status(b)}. ${esc(statusWhy(b))} `}${esc(saying(b))}${needsAvx(b)}</p>
<a class="btn quiet" href="${esc(d.url)}" rel="noopener nofollow" download>Download ${snap ? "snapshot" : esc(b.projectName)} for ${PLATFORM_LABEL[b.platform]}</a>
<p class="quiet-p">${esc(b.version)}, ${fileLine(b)}, ${snap ? "built" : "released"} ${relDate(b.releasedAt)}.${
    track ? ` <a href="${url(`/chromium/${track.slug}/`)}">Older versions</a>` : ""
  }</p>
</div>`;
}

const STAY_CURRENT: Partial<Record<Platform, string>> = {
  windows: `Chromium does not update itself. <a href="${url("/docs/updating-chromium/")}">How to keep it current</a>, or let <a href="${url("/docs/chrlauncher/")}">chrlauncher</a> fetch new versions for you.`,
  macos: `Chromium does not update itself. <a href="${url("/docs/updating-chromium/")}">How to keep it current</a>. macOS blocks these apps the first time: <a href="${url("/docs/macos-unidentified-developer/")}">how to open one</a>.`,
  linux: `Your distribution probably packages Chromium, and that copy updates with your system. <a href="${url("/linux/packages/")}">Find yours</a>. These downloads <a href="${url("/docs/updating-chromium/")}">do not update themselves</a>.`,
  android: `These are installed by hand, not from the Play Store, so Android will ask you to allow it. They <a href="${url("/docs/updating-chromium/")}">do not update themselves</a>.`,
};

/** The download chooser. With one platform it only asks for the processor. */
function picker(platforms: Platform[], opts: { compare?: boolean } = {}): string {
  return switcher(
    platforms.map((p) => ({
      platform: p,
      arches: archesFor(p).flatMap((arch) => {
        const [first, second] = choices(p, arch);
        return first
          ? [{ arch, html: `<div class="choice">${primaryChoice(first)}${second ? secondChoice(second) : ""}</div>` }]
          : [];
      }),
      foot: `<p class="foot">${STAY_CURRENT[p] ?? ""}${
        opts.compare ? ` <br><a class="all" href="${url(`/${p}/`)}">Compare every ${PLATFORM_LABEL[p]} build</a>` : ""
      }</p>`,
    })),
  );
}

async function home() {
  const faq = [
    {
      q: "Is Chromium safe to download?",
      a: "Chromium itself is Google's open-source browser project and is safe. The risk is where you download a compiled build from. Every download on this site points straight at the maintainer's own release page or Google's storage. Where the publisher provides a SHA-256 checksum it is shown here, so you can check the file before running it. Google's own snapshots do not come with one.",
    },
    {
      q: "What is the difference between Chromium and Chrome?",
      a: "Chrome is Google's product built on top of Chromium. Chrome adds automatic updates, Widevine DRM, the proprietary H.264 and AAC codecs, crash reporting, and Google account integration. Chromium is the open-source core without those pieces, though many third-party builds add the codecs and Widevine back.",
    },
    {
      q: "Which Chromium build should I download?",
      a: "If you want something that behaves like Chrome with working sign-in and video, use Hibbiki's build on 64-bit Windows. If you want no contact with Google at all, use ungoogled-chromium. If you want privacy but also need the Widevine module for streaming, look at Marmaduke's ungoogled builds, and check how recent they are first. If you want maximum speed on a modern CPU, use Thorium.",
    },
    {
      q: "Does Chromium update itself?",
      a: "No. None of the builds listed here update themselves, so you have to install new versions yourself or use a package manager that does it for you. That is the single biggest practical difference from Chrome and the reason an outdated Chromium is a real security risk.",
    },
  ];

  const body = `
<div class="hero home">
  <h1>Download Chromium</h1>
  <p class="lede">The open-source browser that Chrome is built on. Every download comes straight from the people who build it.</p>
</div>
${DETECT_NOTES}
${picker(SWITCH_PLATFORMS, { compare: true })}

<h2>Or pick by what you need</h2>
${needsList()}
<p class="key">Other systems: <a href="${url("/linux/packages/")}">Linux distribution packages</a>, <a href="${url("/bsd/")}">BSD</a>,
<a href="${url("/chromeos/")}">ChromeOS</a>. Also: <a href="${url("/builds/")}">every build compared</a> and <a href="${url("/builds/#newest")}">the newest releases</a>.</p>

<h2>Common questions</h2>
${faqList(faq)}
<p class="stamp" style="margin-top:1.5rem">More in the <a href="${url("/docs/")}">guides</a>.</p>
${stamp(generatedAt, upstream.stable.version)}
<script>${DETECT_SCRIPT}</script>
`;

  await page(
    "/",
    {
      title: "Download Chromium - Windows, macOS, Linux and Android builds",
      description: SITE.description,
      schema: [faqSchema(faq)],
    },
    body,
    { changefreq: "daily", priority: "1.0" },
  );
}

// ============================================================ platform pages

const PLATFORM_INTRO: Record<string, string> = {
  windows: "Several people build Chromium for Windows. They differ in whether sign-in works, whether all video plays, and which processor you need.",
  macos: "Chromium for Mac comes as a disk image or a plain app. None of these builds are notarised by Apple, so the first launch takes an extra step.",
  linux: "Your distribution's own package is the easy choice. The builds here are for a newer version, an ungoogled build, or one tuned for your processor.",
  android: "Chromium for Android is a file you install yourself. There is no Play Store listing for these builds.",
};

/** Explains the only words in the list that carry colour, and what the plain ones mean. */
const TABLE_KEY = `<p class="key"><b>Outdated</b> means two or more major versions behind, so known security fixes are missing.
<b>Sign-in</b> is signing in to the browser itself to sync. <b>Open only</b> codecs means some web video will not play.
<b>Widevine</b> is what paid streaming needs, though some services still refuse. <a href="${url("/docs/which-chromium-build/")}">How the builds differ</a>.</p>`;

async function platformPage(p: Platform) {
  const list = sorted(byPlatform(p));
  const arches = archesFor(p);

  const sections = arches
    .map((a) => {
      const forArch = list.filter((b) => b.arch.includes(a));
      if (!forArch.length) return "";
      const pickId = choices(p, a)[0]?.id;
      const about = archNote(p, a);
      return `<h2 id="${a}">${PLATFORM_LABEL[p]} ${ARCH_LABEL[a]}</h2>
${about ? `<p class="quiet-p">${esc(about)}</p>` : ""}
${buildTable(listed(forArch, pickId))}`;
    })
    .join("");

  const body = `
<div class="hero">
  <h1>Chromium for ${PLATFORM_LABEL[p]}</h1>
  <p class="lede">${esc(PLATFORM_INTRO[p] ?? "")}</p>
</div>
${p === "windows" ? DETECT_NOTES : ""}
${picker([p])}
${sections}
${TABLE_KEY}
${
  p === "linux"
    ? `<h2>Install from your distribution instead</h2>
<p>A packaged Chromium updates with your system, which is the best reason to prefer it.
See <a href="${url("/linux/packages/")}">Chromium versions across ${distros.length} distribution packages</a>.</p>`
    : ""
}
<h2>Keeping it updated</h2>
<p>None of these builds update themselves. Chromium ships security fixes roughly every two weeks, so
a build more than a month old is worth replacing. See
<a href="${url("/docs/updating-chromium/")}">how to update Chromium</a>${
    p === "windows" ? `, set up <a href="${url("/docs/chrlauncher/")}">chrlauncher</a> to fetch new versions` : ""
  }, or <a href="${url("/feed.xml")}">subscribe to the release feed</a>.</p>
${stamp(generatedAt, upstream.stable.version)}
<script>${DETECT_SCRIPT}</script>
`;

  await page(
    `/${p}/`,
    {
      title: `Download Chromium for ${PLATFORM_LABEL[p]} - all builds compared`,
      description: `Every trusted Chromium build for ${PLATFORM_LABEL[p]}, with version, release date, SHA-256 checksums and direct download links. Updated automatically.`,
      crumbs: [{ label: "Home", href: "/" }, { label: PLATFORM_LABEL[p] }],
      schema: list.slice(0, 10).map(buildSchema),
    },
    body,
    { changefreq: "daily", priority: "0.9" },
  );
}

function archNote(p: Platform, a: Arch): string {
  if (a === "arm64" && p === "windows")
    return "For Windows on ARM devices such as the Surface Pro X and Snapdragon X laptops. An x64 build will run under emulation, but a native ARM64 build is considerably faster.";
  if (a === "arm64" && p === "macos")
    return "For Apple silicon (M1 and later). An Intel build runs under Rosetta 2, but the native build is faster and uses less battery.";
  if (a === "arm64" && p === "linux") return "For 64-bit ARM machines such as the Raspberry Pi 4 and 5 running a 64-bit OS.";
  if (a === "x86" && p === "windows")
    return "32-bit builds. You only need these on genuinely old hardware; any Windows installation from the last decade should use the 64-bit build.";
  if (a === "x86") return "32-bit builds, for older hardware only.";
  if (a === "arm32") return "For older 32-bit ARM devices. Google only publishes its Android snapshot in this form.";
  if (a === "arm64" && p === "android") return "For nearly every phone and tablet sold in recent years.";
  if (a === "x64" && p === "macos") return "For Intel Macs. These also run on Apple silicon through Rosetta 2.";
  return "";
}

/** Long-tail pages for the specific queries people actually type. */
async function archPage(p: Platform, a: Arch, slug: string, title: string, desc: string) {
  const list = sorted(byPlatform(p).filter((b) => b.arch.includes(a)));
  if (!list.length) return;
  const body = `
<div class="hero">
  <h1>${esc(title)}</h1>
  <p class="lede">${esc(desc)}</p>
</div>
<p class="quiet-p" style="margin:1rem 0 2.5rem">${esc(archNote(p, a))}</p>
${buildTable(listed(list, choices(p, a)[0]?.id), { pickId: choices(p, a)[0]?.id })}
${TABLE_KEY}
${stamp(generatedAt, upstream.stable.version)}
<h2>Other ${PLATFORM_LABEL[p]} builds</h2>
<p>See <a href="${url(`/${p}/`)}">every Chromium build for ${PLATFORM_LABEL[p]}</a>, including other architectures.</p>`;

  await page(
    `/${p}/${slug}/`,
    {
      title: `${title} - download`,
      description: desc,
      crumbs: [{ label: "Home", href: "/" }, { label: PLATFORM_LABEL[p], href: `/${p}/` }, { label: ARCH_SHORT[a] }],
      schema: list.slice(0, 6).map(buildSchema),
    },
    body,
    { changefreq: "daily", priority: "0.7" },
  );
}

// ============================================================ project pages

async function projectPages() {
  const groups = new Map<string, Build[]>();
  for (const b of builds) {
    const g = groups.get(b.project) ?? [];
    g.push(b);
    groups.set(b.project, g);
  }

  await page(
    "/builds/",
    {
      title: "Every Chromium build and fork, compared",
      description:
        "The maintained Chromium builds and forks worth knowing about: who makes each one, what they change, and which platforms they cover.",
      crumbs: [{ label: "Home", href: "/" }, { label: "Builds" }],
    },
    `<div class="hero"><h1>Chromium builds and forks</h1>
<p class="lede">Chromium has no official end-user download, so these are the people who compile it. Each one makes
different choices about Google integration, codecs and optimisation.</p></div>
${comparisonTable()}
<p class="quiet-p">None of these update themselves. A fuller explanation of each column is in
<a href="${url("/docs/which-chromium-build/")}">which Chromium build should I use</a>.</p>
<h2 id="newest">Newest releases</h2>
${newestReleases()}
<p class="stamp"><a href="${url("/feed.xml")}">Subscribe to the release feed</a> to be told when any of these update.</p>
${stamp(generatedAt, upstream.stable.version)}`,
    { changefreq: "weekly", priority: "0.8" },
  );

  for (const [id, list] of groups) {
    const first = list[0];
    const src = GITHUB_SOURCES.find((s) => s.id === id);
    const home = homepageFor(first);
    const platforms = [...new Set(list.map((b) => b.platform))];

    const hashed = list.some((b) => b.downloads.some((d) => d.sha256));
    const tracks = snapshots.filter((t) => list.some((b) => b.id === t.id));

    const body = `
<div class="hero">
  <h1>${esc(first.projectName)}</h1>
  <p class="lede">${esc(blurbFor(first) || (id === "chromium-snapshot" ? SNAPSHOT_SHORT : ""))}</p>
  <p class="stamp">Maintained by ${esc(first.maintainer)}. Latest is ${esc(first.version)}, ${
    first.channel === "snapshot" ? "built" : "released"
  } ${relDate(first.releasedAt)}.${
    first.freshness === "current" && first.channel !== "snapshot" ? "" : ` ${status(first)}. ${esc(statusWhy(first))}`
  }</p>
</div>
${
  first.notes.length
    ? `<div class="note"><p><b>Worth knowing</b></p><ul>${first.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul></div>`
    : ""
}
<h2>Downloads</h2>
${buildTable(byMachine(list), {
  by: "platform",
  extra: (b) => {
    const t = tracks.find((x) => x.id === b.id);
    return t ? ` <a href="${url(`/chromium/${t.slug}/`)}">Older versions</a>.` : "";
  },
})}
<h2>Where this comes from</h2>
<ul class="notes">
  <li>Source: <a href="${esc(first.sourceUrl)}" rel="noopener">${esc(first.sourceUrl.replace("https://", ""))}</a></li>
  ${home ? `<li>Project homepage: <a href="${esc(home)}" rel="noopener">${esc(home.replace("https://", ""))}</a></li>` : ""}
  <li>Latest release: <a href="${esc(first.releaseUrl)}" rel="noopener">release page and full file list</a></li>
  <li>Compare with others for ${platforms.map((p) => `<a href="${url(`/${p}/`)}">${PLATFORM_LABEL[p]}</a>`).join(", ")}</li>
</ul>
<p>Downloads on this page point straight at the publisher. Nothing is re-hosted here. ${
      hashed
        ? `The SHA-256 checksums shown come from the release itself, so you can
<a href="${url("/docs/verify-your-download/")}">verify what you downloaded</a>.`
        : "Google does not publish checksums for these files."
    }</p>
<p>It does not update itself. <a href="${url("/docs/updating-chromium/")}">How to keep it current</a>.</p>`;

    await page(
      `/builds/${id}/`,
      {
        title: `${first.projectName} - download and what it changes`,
        description:
          `${first.projectName} ${first.version}: ` +
          (blurbFor(first).slice(0, 120) ||
            `direct downloads for ${platforms.join(", ")}, with checksums and older versions.`),
        crumbs: [{ label: "Home", href: "/" }, { label: "Builds", href: "/builds/" }, { label: first.projectName }],
        schema: list.slice(0, 8).map(buildSchema),
      },
      body,
      { changefreq: "daily", priority: "0.8" },
    );
    void src;
  }
}

/** A project's own downloads, by system in the order the rest of the site uses. */
function byMachine(list: Build[]): Build[] {
  const p = (b: Build) => SWITCH_PLATFORMS.indexOf(b.platform);
  return [...list].sort((a, b) => p(a) - p(b) || archesFor(a.platform).indexOf(a.arch[0]) - archesFor(b.platform).indexOf(b.arch[0]));
}

function comparisonTable(): string {
  const projects = new Map<string, Build[]>();
  for (const b of builds) projects.set(b.project, [...(projects.get(b.project) ?? []), b]);
  return `<div class="tw" style="margin-top:2.5rem" tabindex="0" role="region" aria-label="Builds compared"><table>
<thead><tr><th>Build</th><th>Status</th><th>Latest</th><th>Systems</th><th>Sign-in</th><th>Video codecs</th><th>Streaming DRM</th></tr></thead>
<tbody>${[...projects.values()]
    .map((list) => ({ b: list[0], on: SWITCH_PLATFORMS.filter((p) => list.some((x) => x.platform === p)) }))
    .sort((x, y) => x.b.projectName.localeCompare(y.b.projectName))
    .map(
      ({ b, on }) => `<tr>
  <td class="nw"><a href="${url(`/builds/${b.project}/`)}">${esc(b.projectName)}</a><br><span class="quiet-p">${esc(taglineFor(b))}</span></td>
  <td>${status(b)}</td>
  <td class="nw">${esc(b.version)}</td>
  <td>${on.map((p) => PLATFORM_LABEL[p]).join(", ")}</td>
  <td>${fact(signIn(b))}</td>
  <td class="nw">${fact(codecs(b))}</td>
  <td>${fact(drm(b))}</td>
</tr>`,
    )
    .join("")}</tbody></table></div>`;
}

function newestReleases(): string {
  const rows = groupVariants(builds.filter((b) => b.channel !== "snapshot"))
    .map((g) => g[0])
    .sort((a, b) => new Date(b.releasedAt).getTime() - new Date(a.releasedAt).getTime())
    .slice(0, 12);
  return `<div class="tw" tabindex="0" role="region" aria-label="Newest releases"><table>
<thead><tr><th>Released</th><th>Build</th><th>Status</th><th>System</th><th>Version</th></tr></thead>
<tbody>${rows
    .map(
      (b) => `<tr><td class="nw">${shortDate(b.releasedAt)}</td><td class="nw"><a href="${url(`/builds/${b.project}/`)}">${esc(b.projectName)}</a></td>
<td>${status(b)}</td><td class="nw">${PLATFORM_LABEL[b.platform]} ${esc(machineLabel(b.platform, b.arch[0]))}</td><td>${esc(b.version)}</td></tr>`,
    )
    .join("")}</tbody></table></div>`;
}

// ============================================================ packages, bsd, chromeos

async function packagesPage() {
  const rows = (project: string) =>
    distros
      .filter((d) => d.project === project)
      .sort((a, b) => a.distro.localeCompare(b.distro))
      .map((d) => {
        const cmd = d.install;
        // Every row here is packaged; without a known command, name the package instead.
        return `<tr><td>${esc(d.distro)}</td><td>${
          d.version === "snap"
            ? "Snap (follows the Snap Store)"
            : d.version === "rolling"
              ? "Rolling (newest snapshot)"
              : `<code>${esc(d.version)}</code>`
        }</td><td class="wrap-cell">${cmd ? `<code>${esc(cmd)}</code>` : `Package <code>${esc(d.package)}</code>`}</td></tr>`;
      })
      .join("");

  const body = `
<div class="hero">
  <h1>Chromium in Linux distributions and package managers</h1>
  <p class="lede">Which Chromium version each distribution currently ships, and the one command that installs it.
  A packaged build updates with the rest of your system, which is why it is the right default on Linux.</p>
  ${stamp(generatedAt, upstream.stable.version)}
</div>
<div class="note"><p>Versions here are read automatically from
<a href="https://repology.org/project/chromium/versions" rel="noopener">Repology</a>, which tracks package
repositories directly. A distribution well behind the current release is normal for a stable release line, but
it does mean you are waiting on backported security fixes.</p></div>
<h2>Chromium</h2>
<div class="tw" tabindex="0" role="region" aria-label="Table"><table><thead><tr><th>Distribution</th><th>Version</th><th>Install</th></tr></thead><tbody>${rows(
    "chromium",
  )}</tbody></table></div>
<h2>ungoogled-chromium</h2>
<p>Fewer distributions package it, and it is more often community-maintained.
See <a href="${url("/builds/ungoogled-chromium/")}">the portable builds</a> if yours is missing or old.</p>
<div class="tw" tabindex="0" role="region" aria-label="Table"><table><thead><tr><th>Distribution</th><th>Version</th><th>Install</th></tr></thead><tbody>${rows(
    "ungoogled-chromium",
  )}</tbody></table></div>`;

  await page(
    "/linux/packages/",
    {
      title: "Chromium version in every Linux distribution",
      description:
        "Which version of Chromium and ungoogled-chromium each Linux distribution ships right now, with the install command for each. Updated automatically from Repology.",
      crumbs: [{ label: "Home", href: "/" }, { label: "Linux", href: "/linux/" }, { label: "Packages" }],
    },
    body,
    { changefreq: "daily", priority: "0.7" },
  );
}

async function bsdPage() {
  const bsd = distros.filter((d) => ["freebsd", "openbsd", "netbsd_pkgsrc_current"].includes(d.repo));
  await page(
    "/bsd/",
    {
      title: "Chromium for FreeBSD, OpenBSD and NetBSD",
      description:
        "How to install Chromium and ungoogled-chromium on FreeBSD, OpenBSD and NetBSD, with the version each ports tree currently carries.",
      crumbs: [{ label: "Home", href: "/" }, { label: "BSD" }],
    },
    `<div class="hero"><h1>Chromium for BSD</h1>
<p class="lede">There are no prebuilt third-party Chromium binaries for the BSDs. Every BSD gets Chromium through its
own ports tree or package system, which is the supported route and the one you should use.</p>
${stamp(generatedAt, upstream.stable.version)}</div>
<div class="tw" tabindex="0" role="region" aria-label="Table"><table><thead><tr><th>System</th><th>Package</th><th>Version</th><th>Install</th></tr></thead><tbody>
${
  bsd.length
    ? bsd
        .map(
          (d) =>
            `<tr><td>${esc(d.distro)}</td><td><code>${esc(d.package)}</code></td><td><code>${esc(
              d.version,
            )}</code></td><td class="wrap-cell"><code>${esc(
              d.install ?? "",
            )}</code></td></tr>`,
        )
        .join("")
    : '<tr><td colspan="4">Version data is temporarily unavailable.</td></tr>'
}
</tbody></table></div>
<h2>Notes</h2>
<ul class="notes">
<li>FreeBSD carries both <code>chromium</code> and <code>ungoogled-chromium</code> in ports.</li>
<li>OpenBSD applies its own security hardening to the port, so it can lag upstream by design.</li>
<li>Building from ports takes hours on modest hardware. Prefer the binary package where one exists.</li>
</ul>`,
    { changefreq: "weekly", priority: "0.5" },
  );
}

async function chromeosPage() {
  await page(
    "/chromeos/",
    {
      title: "Open-source ChromeOS builds",
      description:
        "Where to get open-source ChromeOS and ChromiumOS builds for ordinary PC hardware, and what each project actually gives you.",
      crumbs: [{ label: "Home", href: "/" }, { label: "ChromeOS" }],
    },
    `<div class="hero"><h1>ChromeOS and ChromiumOS builds</h1>
<p class="lede">ChromiumOS is the open-source operating system Google's ChromeOS is built from. Unlike the browser,
there is no continuously published binary you can simply download, so these projects fill the gap.</p></div>
<div class="note"><p>These are whole operating systems, not browsers. If you only want the browser, you want
<a href="${url("/linux/")}">Chromium for Linux</a> instead.</p></div>
<h2>Projects worth knowing</h2>
<ul class="links">
<li><a href="https://chromiumosbuilds.arnoldthebat.co.uk/" rel="noopener nofollow">ArnoldTheBat builds<small>Long-running special builds for generic PC hardware</small></a></li>
<li><a href="https://github.com/Alex313031/ChromeOS-Linux" rel="noopener nofollow">Alex313031 ChromeOS-Linux<small>ChromiumOS images with extra hardware support</small></a></li>
<li><a href="https://fydeos.io/" rel="noopener nofollow">FydeOS<small>A polished ChromiumOS derivative, partly commercial</small></a></li>
<li><a href="https://github.com/sebanc/brunch" rel="noopener nofollow">Brunch<small>Runs official ChromeOS recovery images on ordinary PCs</small></a></li>
<li><a href="https://www.google.com/chromebook/chromeos/flex/" rel="noopener nofollow">ChromeOS Flex<small>Google's own supported build for old PCs and Macs</small></a></li>
</ul>
<h2>Which one</h2>
<p>If you want something supported that simply works, use ChromeOS Flex, which is Google's own product
and gets real updates. Choose Brunch if you specifically need the Play Store and Android app support, since it runs
genuine ChromeOS images. The community ChromiumOS builds are the right pick when you want the fully open-source
system and are comfortable troubleshooting hardware support yourself.</p>
<p class="stamp" style="margin-top:2rem">These projects publish on their own schedules rather than through an API, so this page links to each
project rather than tracking individual image versions.</p>`,
    { changefreq: "monthly", priority: "0.4" },
  );
}

// ============================================================ docs

interface Doc {
  slug: string;
  title: string;
  description: string;
  order: number;
  group: string;
  html: string;
  faq?: { q: string; a: string }[];
}

async function loadDocs(): Promise<Doc[]> {
  const files = (await readdir("content/docs")).filter((f) => f.endsWith(".md"));
  const docs: Doc[] = [];
  for (const f of files) {
    const raw = await Bun.file(`content/docs/${f}`).text();
    const m = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
    if (!m) throw new Error(`${f}: missing frontmatter`);
    const meta: Record<string, string> = {};
    for (const line of m[1].split("\n")) {
      const i = line.indexOf(":");
      if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^["']|["']$/g, "");
    }
    const bodyMd = m[2];
    const faqMatch = bodyMd.match(/<!--faq\n([\s\S]*?)\n-->/);
    const faq = faqMatch
      ? faqMatch[1]
          .split("\n\n")
          .map((block) => {
            const [q, ...a] = block.split("\n");
            return { q: q.replace(/^Q:\s*/, ""), a: a.join(" ").replace(/^A:\s*/, "") };
          })
          .filter((x) => x.q && x.a)
      : undefined;
    docs.push({
      slug: f.replace(/\.md$/, ""),
      title: meta.title ?? f,
      description: meta.description ?? "",
      order: Number(meta.order ?? 99),
      group: meta.group ?? "Reference",
      html: await marked.parse(bodyMd.replace(/<!--faq\n[\s\S]*?\n-->/, "")),
      faq,
    });
  }
  return docs.sort((a, b) => a.order - b.order);
}

function rewriteLinks(html: string): string {
  // Docs are authored with site-root links; add the deploy base path and mark external links.
  return html
    .replace(/href="\/(?!\/)/g, `href="${SITE.base}/`)
    .replace(/<a href="(https?:\/\/[^"]+)"/g, '<a href="$1" rel="noopener"')
    .replace(/<table>/g, '<div class="tw" tabindex="0" role="region" aria-label="Table"><table>')
    .replace(/<\/table>/g, "</table></div>");
}

function headings(html: string): { id: string; text: string }[] {
  const out: { id: string; text: string }[] = [];
  for (const m of html.matchAll(/<h2[^>]*>(.*?)<\/h2>/g)) {
    const text = m[1].replace(/<[^>]+>/g, "");
    out.push({ id: text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""), text });
  }
  return out;
}

async function docsPages(docs: Doc[]) {
  const groups = new Map<string, Doc[]>();
  for (const d of docs) {
    const g = groups.get(d.group) ?? [];
    g.push(d);
    groups.set(d.group, g);
  }

  await page(
    "/docs/",
    {
      title: "Chromium guides - codecs, sync, flags and troubleshooting",
      description:
        "Plain explanations of how Chromium differs from Chrome: Google sync, Widevine DRM, video codecs, command-line flags, the profile directory, and how to keep a build updated.",
      crumbs: [{ label: "Home", href: "/" }, { label: "Guides" }],
    },
    `<div class="hero"><h1>Chromium guides</h1>
<p class="lede">Everything that is confusing about downloading and running Chromium, explained once and properly.</p></div>
${[...groups.entries()]
  .map(
    ([g, list]) =>
      `<h2>${esc(g)}</h2><ul class="links">${list
        .map((d) => `<li><a href="${url(`/docs/${d.slug}/`)}">${esc(d.title)}<small>${esc(d.description)}</small></a></li>`)
        .join("")}</ul>`,
  )
  .join("")}`,
    { changefreq: "weekly", priority: "0.7" },
  );

  for (const d of docs) {
    const hs = headings(d.html);
    let html = rewriteLinks(d.html);
    for (const h of hs) html = html.replace(`<h2>${h.text}</h2>`, `<h2 id="${h.id}">${h.text}</h2>`);

    const related = docs.filter((x) => x.slug !== d.slug && x.group === d.group).slice(0, 4);
    const body = `
<div class="hero"><h1>${esc(d.title)}</h1><p class="lede">${esc(d.description)}</p></div>
<div class="prose">
${hs.length > 2 ? `<nav class="toc"><b>On this page</b><ul>${hs.map((h) => `<li><a href="#${h.id}">${esc(h.text)}</a></li>`).join("")}</ul></nav>` : ""}
${html}
${d.faq?.length ? `<h2 id="common-questions">Common questions</h2>${faqList(d.faq)}` : ""}
${
  related.length
    ? `<h2 id="related">Related guides</h2><ul>${related
        .map((r) => `<li><a href="${url(`/docs/${r.slug}/`)}">${esc(r.title)}</a></li>`)
        .join("")}</ul>`
    : ""
}
</div>`;

    await page(
      `/docs/${d.slug}/`,
      {
        title: `${d.title} - Chromium`,
        description: d.description,
        crumbs: [{ label: "Home", href: "/" }, { label: "Guides", href: "/docs/" }, { label: d.title }],
        schema: [
          {
            "@type": "Article",
            headline: d.title,
            description: d.description,
            author: { "@type": "Organization", name: SITE.name },
            publisher: { "@type": "Organization", name: SITE.name },
            mainEntityOfPage: abs(`/docs/${d.slug}/`),
          },
          ...(d.faq ? [faqSchema(d.faq)] : []),
        ],
      },
      body,
      { changefreq: "monthly", priority: "0.6" },
    );
  }
}

// ============================================================ api, about, feeds

async function apiPages() {
  await mkdir(`${OUT}/api/v1`, { recursive: true });
  const compact = builds.map((b) => ({
    id: b.id,
    project: b.project,
    name: b.projectName,
    maintainer: b.maintainer,
    platform: b.platform,
    arch: b.arch,
    channel: b.channel,
    version: b.version,
    revision: b.revision,
    released: b.releasedAt,
    freshness: b.freshness,
    google: b.google,
    proprietary_codecs: b.proprietaryCodecs,
    hevc: b.hevc,
    widevine: b.widevine,
    simd: b.simd,
    page: abs(`/builds/${b.project}/`),
    release_notes: b.releaseUrl,
    downloads: b.downloads.map((d) => ({
      kind: d.kind,
      label: d.label,
      filename: d.filename,
      url: d.url,
      size: d.size,
      sha256: d.sha256,
      arch: d.arch,
      simd: d.simd,
    })),
  }));

  const write = (p: string, data: unknown) => Bun.write(`${OUT}${p}`, `${JSON.stringify(data, null, 2)}\n`);
  await write("/api/v1/builds.json", { generated_at: generatedAt, upstream, count: compact.length, builds: compact });
  await write("/api/v1/upstream.json", upstream);
  await write("/api/v1/distros.json", { generated_at: generatedAt, distros });
  await write("/api/v1/snapshots.json", { generated_at: generatedAt, snapshots });
  // Read back by the next fetch: settled snapshot rows are reused, and a source that fails keeps these rows.
  await write("/api/v1/manifest.json", manifest);
  for (const p of ["windows", "macos", "linux", "android"] as Platform[]) {
    await write(`/api/v1/${p}.json`, {
      generated_at: generatedAt,
      platform: p,
      builds: compact.filter((b) => b.platform === p),
    });
  }
  // Flat "newest per project+platform+arch" view, which is what an updater actually wants.
  await write("/api/v1/latest.json", {
    generated_at: generatedAt,
    stable: upstream.stable,
    latest: compact.map((b) => ({
      id: b.id,
      version: b.version,
      revision: b.revision,
      platform: b.platform,
      arch: b.arch[0],
      url: b.downloads.find((d) => d.kind === "installer")?.url ?? b.downloads[0]?.url,
      sha256: b.downloads.find((d) => d.kind === "installer")?.sha256 ?? b.downloads[0]?.sha256,
    })),
  });

  const ep = (p: string, what: string) =>
    `<tr><td><a href="${url(p)}"><code>${esc(p)}</code></a></td><td class="wrap-cell">${esc(what)}</td></tr>`;

  await page(
    "/api/",
    {
      title: "Chromium builds JSON API",
      description:
        "A free, no-key JSON API listing current Chromium builds for every platform, with versions, direct download URLs and SHA-256 checksums. Regenerated automatically.",
      crumbs: [{ label: "Home", href: "/" }, { label: "API" }],
    },
    `<div class="hero"><h1>JSON API</h1>
<p class="lede">Static JSON, no key, no rate limit, CORS-open. Regenerated on the same schedule as the site, so an
updater script can poll it directly.</p>${stamp(generatedAt, upstream.stable.version)}</div>
<h2>Endpoints</h2>
<div class="tw" tabindex="0" role="region" aria-label="Table"><table><thead><tr><th>Endpoint</th><th>Returns</th></tr></thead><tbody>
${ep("/api/v1/builds.json", "Every tracked build with all downloads, checksums and metadata.")}
${ep("/api/v1/latest.json", "One flat row per build with the preferred download URL. The best endpoint for an updater.")}
${ep("/api/v1/upstream.json", "Current upstream Chromium stable, beta, dev and canary versions with revisions.")}
${ep("/api/v1/windows.json", "Windows builds only.")}
${ep("/api/v1/macos.json", "macOS builds only.")}
${ep("/api/v1/linux.json", "Linux builds only.")}
${ep("/api/v1/android.json", "Android builds only.")}
${ep("/api/v1/distros.json", "Chromium version currently packaged by each Linux distribution.")}
${ep("/api/v1/snapshots.json", "Official Chromium snapshot history: the newest build and one build per major version, per platform.")}
</tbody></table></div>
<h2>Example</h2>
<pre><code># newest Windows x64 build that is level with upstream stable
curl -s ${esc(abs("/api/v1/windows.json"))} \\
  | jq -r '.builds[] | select(.arch[0]=="x64" and .freshness=="current")
           | "\\(.name) \\(.version) \\(.downloads[0].url)"'</code></pre>
<h2>Field notes</h2>
<ul class="notes">
<li><code>freshness</code> is derived by comparing the build's milestone against the upstream channel it
tracks (dev builds against dev, everything else against stable): <code>current</code>, <code>behind</code>
(one milestone), <code>outdated</code> (two or more), or <code>abandoned</code> (six or more with nothing
published in three months, or nothing published in a year).</li>
<li><code>sha256</code> comes from the release host itself, not computed here.</li>
<li><code>google</code> is one of <code>sync</code>, <code>nosync</code>, <code>ungoogled</code> or <code>raw</code>.</li>
<li>Download URLs point at the maintainer's release host. Nothing is proxied through this site.</li>
</ul>
<h2>Using it</h2>
<p>Please poll no more than hourly; the data only changes when a maintainer publishes. If you are
replacing a dead update endpoint in an existing tool, <code>latest.json</code> is the closest shape.
The generator is <a href="${SITE.repo}" rel="noopener">open source</a>, so you can also just run it yourself.</p>`,
    { changefreq: "weekly", priority: "0.6" },
  );
}

/**
 * chrlauncher fetches ChromiumUpdateUrl and parses the body as `key=value` pairs split on `;`,
 * reading `download`, `version` and `timestamp` (see henrypp/chrlauncher src/main.c). Its default
 * URL is a format string taking architecture then build type, so serving
 * `/api/chrlauncher/windows-%d-%s.txt` keeps arch and type switching working on a static host.
 *
 * The download must be an archive, not an installer: chrlauncher extracts it itself.
 */
const CHRLAUNCHER_TYPES: Record<string, { x64: string[]; x86: string[] }> = {
  "dev-official": { x64: ["snapshot-win-x64"], x86: ["snapshot-win-x86"] },
  "stable-codecs-sync": { x64: ["hibbiki-windows-x64"], x86: ["thorium-windows-x86", "snapshot-win-x86"] },
  "dev-nosync": { x64: ["robrich-windows-x64-avx2", "robrich-windows-x64-avx"], x86: ["snapshot-win-x86"] },
  // Woolyss split RobRich by CPU level, and existing chrlauncher.ini files still name these. Each one
  // only falls back to a lower instruction set, since a higher one will not start on that CPU.
  "dev-avx-nosync": { x64: ["robrich-windows-x64-avx"], x86: ["snapshot-win-x86"] },
  "dev-avx2-nosync": { x64: ["robrich-windows-x64-avx2", "robrich-windows-x64-avx"], x86: ["snapshot-win-x86"] },
  "dev-avx512-nosync": {
    x64: ["robrich-windows-x64-avx512", "robrich-windows-x64-avx2", "robrich-windows-x64-avx"],
    x86: ["snapshot-win-x86"],
  },
  "dev-codecs-sync": { x64: ["hibbiki-windows-x64"], x86: ["thorium-windows-x86"] },
  "dev-codecs-nosync": { x64: ["marmaduke-windows-x64", "thorium-windows-x64"], x86: ["thorium-windows-x86"] },
  "ungoogled-chromium": {
    x64: ["marmaduke-windows-x64", "ungoogled-chromium-windows-x64"],
    x86: ["ungoogled-chromium-windows-x86"],
  },
  // Convenience aliases for people setting this up fresh.
  stable: { x64: ["hibbiki-windows-x64"], x86: ["thorium-windows-x86"] },
  thorium: { x64: ["thorium-windows-x64"], x86: ["thorium-windows-x86"] },
};

async function chrlauncherEndpoints() {
  await mkdir(`${OUT}/api/chrlauncher`, { recursive: true });
  const rows: string[] = [];
  const fallbacks: string[] = [];

  for (const [type, arches] of Object.entries(CHRLAUNCHER_TYPES)) {
    for (const [archKey, bits] of [
      ["x64", 64],
      ["x86", 32],
    ] as const) {
      // chrlauncher unpacks the archive itself, so never hand it an installer. Where a build ships
      // per-CPU archives, take the one that starts on the most machines rather than whichever the
      // maintainer happened to upload first: an AVX-512 build fails to launch on most desktops.
      const usable = arches[archKey].flatMap((id) => {
        const b = builds.find((x) => x.id === id);
        const archive = b?.downloads
          .filter((d) => d.kind === "portable" || d.kind === "archive")
          .sort((x, y) => SIMD_PREFERENCE.indexOf(x.simd) - SIMD_PREFERENCE.indexOf(y.simd))[0];
        return b && archive ? [{ b, archive }] : [];
      });
      const file = `windows-${bits}-${type}.txt`;
      if (usable.length === 0) {
        note(`chrlauncher ${file}`, "no suitable archive build");
        continue;
      }
      // An auto-updater must not keep installing a build that has stopped receiving security
      // fixes, so a stalled preferred maintainer falls through to the next candidate. The
      // preference returns on its own once that maintainer catches up.
      let pick = usable.find((c) => c.b.freshness === "current" || c.b.freshness === "behind");
      if (!pick) {
        pick = usable.reduce((a, c) => (compareVersions(c.b.version, a.b.version) > 0 ? c : a));
        note(`chrlauncher ${file}`, `every candidate is outdated, serving the newest (${pick.b.version})`);
      }
      const { b: chosen, archive: dl } = pick;
      const preferred = usable[0].b;
      if (chosen !== preferred) {
        fallbacks.push(
          `<li><code>${esc(type)}</code> ${bits}-bit: ${esc(preferred.projectName)} is on ${esc(preferred.version)}, so this
serves ${esc(chosen.projectName)} for now.${
            preferred.widevine && !chosen.widevine
              ? " It has no Widevine, so Netflix and similar services will not play until the switch back."
              : ""
          }</li>`,
        );
      }
      const body =
        [
          `version=${chosen.version}`,
          `download=${dl.url}`,
          `timestamp=${Math.floor(new Date(chosen.releasedAt).getTime() / 1000)}`,
          ...(chosen.revision ? [`revision=${chosen.revision}`] : []),
          ...(dl.sha256 ? [`sha256=${dl.sha256}`] : []),
          `size=${dl.size ?? 0}`,
        ].join(";") + "\n";
      await Bun.write(`${OUT}/api/chrlauncher/${file}`, body);
      rows.push(
        `<tr><td><code>${esc(type)}</code></td><td>${bits}-bit</td><td>${esc(chosen.projectName)}</td><td><code>${esc(
          chosen.version,
        )}</code></td></tr>`,
      );
    }
  }

  await page(
    "/docs/chrlauncher/",
    {
      title: "chrlauncher setup: update URL and build types",
      description:
        "chrlauncher 2.7 gets its Chromium updates from this site by default. On 2.6 and older, one line in chrlauncher.ini switches it over. Every build type is listed.",
      crumbs: [{ label: "Home", href: "/" }, { label: "Guides", href: "/docs/" }, { label: "chrlauncher" }],
    },
    `<div class="hero"><h1>Setting up chrlauncher</h1>
<p class="lede">chrlauncher 2.7 and newer check this site for Chromium updates by default, so there is nothing to
set up. Version 2.6 and older still ask chromium.woolyss.com and need one line changed.</p></div>
<div class="prose">
<h2>On 2.7 or newer</h2>
<p>It works as installed. If you kept your old <code>chrlauncher.ini</code> when upgrading, check it for a
<code>ChromiumUpdateUrl</code> line that still points at woolyss, because that overrides the new default. Delete the
line, or set it as below.</p>

<h2>On 2.6 or older</h2>
<p>Either <a href="https://github.com/henrypp/chrlauncher/releases" rel="noopener">update chrlauncher</a>, or open
<code>chrlauncher.ini</code> next to <code>chrlauncher.exe</code> and set:</p>
<pre><code>ChromiumUpdateUrl=${esc(abs("/api/chrlauncher/windows-%d-%s.txt"))}</code></pre>
<p>Make sure the line does not start with a <code>#</code>, which would comment it out. chrlauncher fills in your
architecture and build type exactly as before, so <code>ChromiumType</code> keeps working.</p>

<h2>Why this works on a static site</h2>
<p>chrlauncher's update URL is a format string: it fills in the architecture and the configured build type,
then parses the response as <code>key=value</code> pairs separated by semicolons. Because those values land in
the path rather than a query string, every combination can be served as a plain file. Nothing dynamic is
involved, which is also why it cannot go down the way a single API endpoint can.</p>

<h2>Build types available</h2>
<p>Set <code>ChromiumType</code> in the same file. The original woolyss names all still work and point at
sensible current equivalents:</p>
<div class="tw" tabindex="0" role="region" aria-label="Table"><table><thead><tr><th>ChromiumType</th><th>Architecture</th><th>Now serves</th><th>Version</th></tr></thead>
<tbody>${rows.join("")}</tbody></table></div>
<p>Each type has a preferred maintainer. If that maintainer falls two or more major versions behind the
release channel it follows, the type serves the next build on its list until they catch up, because an auto-updater should not keep
installing a browser that no longer gets security fixes. The fallback can differ in features, and the type switches
back on its own once the preferred maintainer catches up.</p>
${fallbacks.length ? `<p>Falling back right now:</p><ul>${fallbacks.join("")}</ul>` : ""}

<h2>What the response looks like</h2>
<pre><code>$ curl ${esc(abs("/api/chrlauncher/windows-64-stable-codecs-sync.txt"))}
version=${esc(builds.find((b) => b.id === "hibbiki-windows-x64")?.version ?? "")};download=https://github.com/...;timestamp=...</code></pre>
<p>The <code>download</code> value always points at a portable archive rather than an installer, because
chrlauncher extracts the archive itself. <code>sha256</code> and <code>size</code> are extra fields older
clients ignore harmlessly.</p>

<h2>A note on trust</h2>
<p>This endpoint tells chrlauncher where to download from, and chrlauncher will install what it finds there.
Every URL served points at the maintainer's own GitHub release, and the files are regenerated automatically
from those releases several times a day. If you would rather not point an auto-updater at someone else's
server, the alternative is to check the <a href="/feed.xml">release feed</a> and update by hand.</p>

<h2>Other updaters</h2>
<p><a href="https://github.com/mkorthof/chrupd" rel="noopener">chrupd</a> reads GitHub release APIs directly
and never depended on woolyss, so it keeps working untouched. On Windows,
<a href="/docs/updating-chromium/">winget or Chocolatey</a> will also keep a Chromium build current without
any of this.</p>
</div>`,
    { changefreq: "weekly", priority: "0.7" },
  );
}

async function versionCheckerPage() {
  const script = `
(function(){
  var out=document.getElementById("ver-result");if(!out)return;
  var m=navigator.userAgent.match(/Chrom(?:e|ium)\\/(\\d+)\\.(\\d+)\\.(\\d+)\\.(\\d+)/);
  var stable=${JSON.stringify(upstream.stable.milestone)};
  var stableVer=${JSON.stringify(upstream.stable.version)};
  var box=document.createElement("div");
  if(!m){
    box.className="note";
    box.appendChild(el("p","This browser does not identify itself as Chrome or Chromium, so there is no version to compare."));
  } else {
    var mine=parseInt(m[1],10),gap=stable-mine;
    box.className="note";
    var p1=el("p","");
    var b=document.createElement("b");b.textContent="You are running version "+m[0].split("/")[1]+".";
    p1.appendChild(b);
    p1.appendChild(document.createTextNode(" The current Chromium stable release is "+stableVer+"."));
    box.appendChild(p1);
    var verdict=gap<=0
      ?"You are up to date. Nothing to do."
      :gap===1
      ?"You are one milestone behind. That is common for volunteer builds and usually acceptable, but you are missing the newest security fixes."
      :"You are "+gap+" milestones behind and missing published security fixes. You should update this build.";
    box.appendChild(el("p",verdict));
  }
  out.replaceChildren(box);
  function el(t,txt){var e=document.createElement(t);e.textContent=txt;return e;}
})();`.trim();

  await page(
    "/my-version/",
    {
      title: "What version of Chromium am I running?",
      description:
        "Check which Chromium version this browser is running, compare it against the current upstream stable release, and find out whether you are missing security fixes.",
      crumbs: [{ label: "Home", href: "/" }, { label: "My version" }],
    },
    `<div class="hero"><h1>What Chromium version am I running?</h1>
<p class="lede">Read from your browser locally and compared against the current upstream release. Nothing is
sent anywhere.</p></div>
<div id="ver-result"><div class="note"><p>Checking requires JavaScript. You can also open
<code>chrome://version</code> in your browser, which shows the same thing plus the revision it was built
from.</p></div></div>
<div class="prose">
<h2>What the comparison means</h2>
<p>Only the first number of a Chromium version, the milestone, matters for judging whether a build is current.
Chromium ships a new milestone roughly every four weeks and security fixes roughly every two.</p>
<ul>
<li><b>Same milestone as stable.</b> Current, with this cycle's security fixes.</li>
<li><b>One behind.</b> Normal for volunteer builds, which need patches rebased onto new source. Usually fine.</li>
<li><b>Two or more behind.</b> Missing at least a full cycle of published security fixes, in the program that
runs the most untrusted code on your machine.</li>
</ul>
<p>See <a href="${url("/docs/chromium-version-numbers/")}">how Chromium version numbers work</a> for the full
explanation, and <a href="${url("/docs/updating-chromium/")}">updating Chromium</a> for what to do about it.</p>
<h2>Finding out more about your build</h2>
<p>Open <code>chrome://version</code>. It shows the full version, the revision it was built from, the exact
command line the browser is running with, and your profile path. If you are not sure which build you have
installed, that page is the place to look.</p>
<h2>Current upstream versions</h2>
<div class="tw" tabindex="0" role="region" aria-label="Table"><table><thead><tr><th>Channel</th><th>Version</th><th>Revision</th></tr></thead><tbody>
<tr><td>Stable</td><td><code>${esc(upstream.stable.version)}</code></td><td><code>${esc(upstream.stable.revision)}</code></td></tr>
<tr><td>Beta</td><td><code>${esc(upstream.beta.version)}</code></td><td><code>${esc(upstream.beta.revision)}</code></td></tr>
<tr><td>Dev</td><td><code>${esc(upstream.dev.version)}</code></td><td><code>${esc(upstream.dev.revision)}</code></td></tr>
<tr><td>Canary</td><td><code>${esc(upstream.canary.version)}</code></td><td><code>${esc(upstream.canary.revision)}</code></td></tr>
</tbody></table></div>
<p class="stamp">Read automatically from Google's own version feed, ${shortDate(generatedAt)}. Also available as
<a href="${url("/api/v1/upstream.json")}">JSON</a>.</p>
</div>
<script>${script}</script>`,
    { changefreq: "daily", priority: "0.7" },
  );
}

async function aboutPage() {
  const sourceRows = [...new Set(builds.map((b) => b.sourceUrl))]
    .sort()
    .map((s) => `<li><a href="${esc(s)}" rel="noopener">${esc(s.replace("https://", ""))}</a></li>`)
    .join("");

  await page(
    "/about/",
    {
      title: "About this site",
      description:
        "What this site is, where its data comes from, and why it exists: an automatically updated index of trusted Chromium builds, with no tracking and nothing re-hosted.",
      crumbs: [{ label: "Home", href: "/" }, { label: "About" }],
    },
    `<div class="hero"><h1>About</h1>
<p class="lede">An automatically maintained index of trusted Chromium builds, built to replace a resource the
community is about to lose.</p></div>
<div class="prose">
<h2>Why this exists</h2>
<p>For nearly two decades <a href="https://chromium.woolyss.com/" rel="noopener">chromium.woolyss.com</a> was where
people went to find a Chromium build they could trust. Its maintainer announced it will shut down permanently on
31 August 2026. The builds themselves are fine, they all live on GitHub, but the thing that made them findable
was that one page. This site exists so that going away costs people less.</p>

<h2>How it works</h2>
<p>Nothing here is hand-maintained. A scheduled job reads each maintainer's release feed directly, along with
Google's own build and version services, and regenerates the whole site. That means the versions on this page were
not typed by anyone, and cannot quietly go stale the way a hand-curated list does.</p>
<p>Freshness labels are computed, not assigned. A build's milestone is compared against the current upstream
Chromium release on the channel it tracks, so "outdated" means measurably behind rather than somebody's
opinion. A build six or more versions behind that has also gone quiet for three months is tucked away as no
longer updated.</p>

<h2>What it does not do</h2>
<ul>
<li><b>Nothing is re-hosted.</b> Every download button points at the maintainer's own release host. This site never
sits between you and the binary, so it cannot tamper with one.</li>
<li><b>No analytics, no cookies, no trackers.</b> No third-party scripts of any kind. Nothing about your visit is
recorded here.</li>
<li><b>No ads and no sponsorships.</b> There is no ranking to buy.</li>
</ul>

<h2 id="what-gets-listed">What gets listed</h2>
<p>This is a curated list, not a catalogue of every Chromium build on GitHub. chrlauncher installs from this
site automatically, so a build listed here can end up on someone's machine without them ever looking at it. That
makes adding a build a trust decision, and the bar is deliberately high. A build needs:</p>
<ul>
<li><b>A track record.</b> Roughly a year or more of steady, timely releases.</li>
<li><b>Public source.</b> The patches and the build recipe live in the repository, not only the binaries.</li>
<li><b>A build you can trace.</b> Either releases produced by public CI with visible logs, or a maintainer with a
long, established history.</li>
<li><b>Real users.</b> Some community use beyond the maintainer.</li>
<li><b>Honesty about changes.</b> A clear account of what it adds or removes compared to upstream Chromium.</li>
</ul>
<p>A build that is not listed is not necessarily bad, often just young. Suggestions are welcome, and a build that
is not ready yet can be suggested again later.</p>

<h2>Verifying what you download</h2>
<p>Every checksum shown comes from the release host's own API rather than being computed here, so you can check a
file against its publisher without trusting this site. The
<a href="/docs/verify-your-download/">verification guide</a> walks through it on each platform.</p>

<h2>Sources</h2>
<p>Builds are read from these repositories and services:</p>
<ul>${sourceRows}
<li><a href="https://storage.googleapis.com/chromium-browser-snapshots/" rel="noopener">Chromium snapshot storage</a></li>
<li><a href="https://googlechromelabs.github.io/chrome-for-testing/" rel="noopener">Chrome for Testing version feed</a></li>
<li><a href="https://repology.org/" rel="noopener">Repology, for distribution package versions</a></li>
</ul>

<h2>Credit</h2>
<p>The maintainers listed here do the actual work: compiling, patching and publishing Chromium for free, on their
own time. This site only points at what they publish. If one of their builds is useful to you, the projects are
worth starring, reporting bugs to, and supporting.</p>
<p>Thanks are also owed to Jerry, who ran woolyss for nineteen years and set the standard this is trying to meet.</p>

<h2>Corrections</h2>
<p>If a build is mislabelled, or a maintainer would rather not be listed, open an issue on
<a href="${SITE.repo}" rel="noopener">the repository</a> and it will be fixed. To suggest a build, check it
against <a href="#what-gets-listed">what gets listed</a> first.</p>
</div>`,
    { changefreq: "monthly", priority: "0.4" },
  );
}

// ========================================================= official chromium

const SNAPSHOT_WARNING =
  "These are the raw output of Google's build bots, published for every commit and tested by nobody. " +
  "They do not update themselves, they cannot play H.264 or AAC video, and they have no Widevine, so most " +
  "streaming services will not work.";

function crrev(revision: string): string {
  return `https://crrev.com/${revision}`;
}

/** Facts a person needs to tell one snapshot from another, in the order they matter. */
function snapshotFacts(t: SnapshotTrack, r: SnapshotRelease): string {
  return `<dl class="facts">
<dt>Version</dt><dd>${esc(r.version)}</dd>
<dt>Built</dt><dd>${shortDate(r.builtAt)} (${relDate(r.builtAt)})</dd>
<dt>Revision</dt><dd><a href="${crrev(r.revision)}" rel="nofollow noopener">${esc(r.revision)}</a></dd>
<dt>Commit</dt><dd><a href="https://chromium.googlesource.com/chromium/src/+/${esc(r.commit)}" rel="nofollow noopener">${esc(r.commit.slice(0, 12))}</a></dd>
<dt>Size</dt><dd>${bytes(r.size)}</dd>
</dl>`;
}

function revisionRows(releases: SnapshotRelease[]): string {
  return `<div class="tw old" tabindex="0" role="region" aria-label="Older versions"><table>
<thead><tr><th>Version</th><th>Built</th><th>Revision</th><th><span class="sr">Download</span></th></tr></thead><tbody>
${releases
  .map(
    (r) => `<tr><td>${esc(r.version)}</td><td class="nw"><time datetime="${esc(r.builtAt)}">${shortDate(r.builtAt)}</time></td>
<td><a href="${crrev(r.revision)}" rel="nofollow noopener">${esc(r.revision)}</a></td>
<td><a href="${esc(r.url)}" rel="nofollow noopener">Download<span class="sr"> Chromium ${esc(r.version)}</span></a></td></tr>`,
  )
  .join("")}
</tbody></table></div>`;
}

const olderIntro = (t: SnapshotTrack) =>
  `One build per major version, newest first, back to Chromium ${esc(String(t.older.at(-1)?.milestone ?? ""))}. Useful when the current version broke something you need.`;

/** Google's Android file is a zip with the APK inside, which the target's own text glosses over. */
const requirementFor = (t: SnapshotTrack) =>
  t.platform === "android" ? "Android 10 or newer. The download is a zip. The browser inside it is apks/ChromePublic.apk." : t.requirement;

/** The download block for one target. */
function snapshotCard(t: SnapshotTrack, opts: { more?: boolean } = {}): string {
  const r = t.latest;
  return `<div class="choice"><div class="first">
<a class="btn xl" href="${esc(r.url)}" rel="nofollow noopener" download>Download for ${esc(t.title)}</a>
<p class="file"><b>Official Chromium snapshot</b> <span>${esc(r.version)}</span></p>
<p class="quiet-p">${esc(t.file.endsWith(".zip") ? "Zip archive" : "Archive")}, ${bytes(r.size)}</p>
<p class="say">${esc(requirementFor(t))}</p>
</div>
<div>${snapshotFacts(t, r)}
${opts.more ? `<p class="quiet-p" style="margin-top:1rem"><a href="${url(`/chromium/${t.slug}/`)}">How to install it, and ${t.older.length} older versions</a></p>` : ""}</div></div>`;
}

async function chromiumHub(tracks: SnapshotTrack[]) {
  const faq = [
    {
      q: "Is there an official Chromium download?",
      a: "There is no official Chromium installer for end users, and Google does not distribute one. What does exist is a per-commit build produced by Google's own build bots and published to their public storage bucket. That is what this page links to. It is genuinely from Google, but it is a developer artefact rather than a product: nothing about it has been release-tested.",
    },
    {
      q: "Why does video not play in the official Chromium build?",
      a: "H.264 and AAC are patent-encumbered, so Google does not compile them into the open-source build. Widevine, which streaming services require, is proprietary and is also absent. The practical result is that YouTube mostly works and Netflix does not. Third-party maintainers add these pieces back, which is the main reason their builds exist.",
    },
    {
      q: "Does the official Chromium build update itself?",
      a: "No. There is no updater of any kind, so the copy you download stays at the version you downloaded and keeps its security holes. You have to come back and replace it yourself. Because a new revision appears every few minutes, an official snapshot goes stale faster than any other build listed on this site.",
    },
    {
      q: "What is a Chromium revision number?",
      a: "It is the position of a commit in the Chromium main branch, counting from the first commit. Revision 1688518 is the 1,688,518th commit. Google names each snapshot folder after it, so a revision number identifies exactly one build, whereas a version number like 154.0.8031.0 covers hundreds of them.",
    },
  ];

  const body = `
<div class="hero">
  <h1>Official Chromium builds</h1>
  <p class="lede">The Chromium that Google's own bots build from every change, straight from Google's storage.
  <span class="st warn">Untested</span>, with no video codecs, no streaming DRM and no sign-in.</p>
</div>
${DETECT_NOTES}
${switcher(
  SWITCH_PLATFORMS.map((platform) => ({
    platform,
    arches: archesFor(platform).flatMap((arch) => {
      const t = tracks.find((x) => x.platform === platform && x.arch === arch);
      return t ? [{ arch, html: snapshotCard(t, { more: true }) }] : [];
    }),
  })).filter((x) => x.arches.length),
)}
<p class="foot">For everyday browsing, take <a href="${url("/")}">a maintained build</a> instead. They are made by
volunteers from the same source, with the missing pieces added back.</p>

<h2>Every platform</h2>
<p>Google builds each of these separately, so their revision numbers differ.</p>
<ul class="links">
${tracks
  .map(
    (t) => `<li><a href="${url(`/chromium/${t.slug}/`)}">${esc(t.title)}<small>${esc(t.latest.version)}, revision ${esc(t.latest.revision)}, ${shortDate(t.latest.builtAt)}</small></a></li>`,
  )
  .join("")}
</ul>

<h2>How this differs from Chrome</h2>
<p>Chrome is built from this same source, then has the pieces added that make it a product:
automatic updates, the licensed H.264 and AAC codecs, Widevine for streaming DRM, crash reporting and
Google account integration. Strip those out and you have what is on this page.
<a href="${url("/docs/chromium-vs-chrome/")}">The full comparison</a> goes through each one.</p>

<h2>Keeping it up to date</h2>
<p>Nothing here updates itself, and a build a month old is a build with a month of published
security fixes missing. Either check back and replace it by hand, or install a maintained build through a
package manager that updates it for you.
<a href="${url("/docs/updating-chromium/")}">How to update Chromium</a> covers both.</p>

<h2>Other kinds of Chromium build</h2>
${needsList()}

<h2>Common questions</h2>
${faqList(faq)}
<p class="stamp" style="margin-top:1.5rem"><a href="${url("/builds/chromium-snapshot/")}">More about the snapshot build</a></p>
${stamp(generatedAt, upstream.stable.version)}
<script>${DETECT_SCRIPT}</script>
`;

  await page(
    "/chromium/",
    {
      title: "Official Chromium Builds - direct from Google's build bots",
      description:
        "Download the official Chromium build for Windows, macOS, Linux and Android, straight from Google's own storage. Latest revision plus the full recent history, updated automatically.",
      crumbs: [{ label: "Home", href: "/" }, { label: "Official Chromium" }],
      schema: [faqSchema(faq)],
    },
    body,
    { changefreq: "hourly", priority: "0.9" },
  );
}

async function chromiumPlatformPage(t: SnapshotTrack, tracks: SnapshotTrack[]) {
  const others = tracks.filter((x) => x.slug !== t.slug);
  const r = t.latest;
  const body = `
<div class="hero">
  <h1>Official Chromium for ${esc(t.title)}</h1>
  <p class="lede">Revision ${esc(r.revision)}, built ${shortDate(r.builtAt)} by Google's build bots and
  published unmodified.</p>
</div>

<div class="note"><p><b class="st warn">Untested developer build.</b> ${esc(SNAPSHOT_WARNING)}
<a href="${url(`/${t.platform}/`)}">See the maintained ${PLATFORM_LABEL[t.platform]} builds</a> if you want one
that plays ordinary web video.</p></div>

${snapshotCard(t)}

<h2>Installing it</h2>
<p>${esc(INSTALL_NOTE[t.platform])}</p>

${t.older.length ? `<h2>Older versions</h2><p>${olderIntro(t)}</p>${revisionRows(t.older)}` : ""}

<h2>Other platforms</h2>
<ul class="links">
${others
  .map(
    (o) => `<li><a href="${url(`/chromium/${o.slug}/`)}">${esc(o.title)}<small>${esc(o.latest.version)}, ${shortDate(o.latest.builtAt)}</small></a></li>`,
  )
  .join("")}
</ul>
<p style="margin-top:2rem"><a href="${url("/chromium/")}">All official Chromium builds</a></p>
`;

  await page(
    `/chromium/${t.slug}/`,
    {
      title: `Official Chromium for ${t.title} - ${r.version}`,
      description:
        `Download the official Chromium build for ${t.title}, version ${r.version}, revision ${r.revision}. ` +
        `Direct from Google's storage, with the ${t.older.length} previous revisions.`,
      crumbs: [
        { label: "Home", href: "/" },
        { label: "Official Chromium", href: "/chromium/" },
        { label: t.title },
      ],
      schema: [
        {
          "@type": "SoftwareApplication",
          name: `Chromium for ${t.title}`,
          applicationCategory: "BrowserApplication",
          operatingSystem: PLATFORM_LABEL[t.platform],
          softwareVersion: r.version,
          datePublished: r.builtAt,
          downloadUrl: r.url,
          fileSize: String(r.size),
          author: { "@type": "Organization", name: "The Chromium Authors" },
          offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        },
      ],
    },
    body,
    { changefreq: "hourly", priority: "0.8" },
  );
}

const INSTALL_NOTE: Record<string, string> = {
  windows:
    "Unzip the archive anywhere you like and run chrome.exe from inside it. There is no installer and nothing is written to the registry, so deleting the folder removes it completely. Windows SmartScreen will warn you the first time because these builds are not code-signed.",
  macos:
    "Unzip the archive and drag Chromium out of it. The build is not notarised by Apple, so a double-click is refused: right-click the app and choose Open, then confirm once. After that it launches normally.",
  linux:
    "Unzip the archive and run the chrome binary inside it. If it refuses to start, you are usually missing a shared library your distribution ships separately, and the error names it. Your package manager's own chromium package is the easier option unless you specifically need this revision.",
  android:
    "The download is a zip. Extract it and open ChromePublic.apk from the apks folder. Android blocks installing an APK until you allow it for the app you open it from, which it prompts you to do the first time. This build does not go through the Play Store, so it never updates on its own.",
};

async function feeds() {
  const recent = [...builds]
    .filter((b) => b.channel !== "snapshot")
    .sort((a, b) => new Date(b.releasedAt).getTime() - new Date(a.releasedAt).getTime())
    .slice(0, 40);

  const atom = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>${esc(SITE.name)} - new Chromium releases</title>
  <subtitle>New builds as maintainers publish them.</subtitle>
  <link href="${abs("/feed.xml")}" rel="self"/>
  <link href="${SITE.origin}${url("/")}"/>
  <id>${SITE.origin}${url("/")}</id>
  <updated>${new Date(generatedAt).toISOString()}</updated>
${recent
  .map(
    (b) => `  <entry>
    <title>${esc(`${b.projectName} ${b.version} for ${PLATFORM_LABEL[b.platform]} ${ARCH_SHORT[b.arch[0]]}`)}</title>
    <link href="${abs(`/builds/${b.project}/`)}"/>
    <id>tag:${SITE.origin.replace(/^https?:\/\//, "")},2026:${esc(b.id)}:${esc(b.version)}</id>
    <updated>${new Date(b.releasedAt).toISOString()}</updated>
    <summary>${esc(`${b.projectName} ${b.version} by ${b.maintainer}. ${blurbFor(b)}`.trim())}</summary>
  </entry>`,
  )
  .join("\n")}
</feed>`;
  await Bun.write(`${OUT}/feed.xml`, atom);

  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.w3.org/1999/sitemap/0.9" xmlns:x="http://www.sitemaps.org/schemas/sitemap/0.9">
${written
  .map(
    (w) => `  <url><loc>${abs(w.path)}</loc><lastmod>${generatedAt.slice(0, 10)}</lastmod><changefreq>${
      w.changefreq
    }</changefreq><priority>${w.priority}</priority></url>`,
  )
  .join("\n")}
</urlset>`.replace('xmlns="http://www.w3.org/1999/sitemap/0.9" xmlns:x="http://www.sitemaps.org/schemas/sitemap/0.9"', 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"');
  await Bun.write(`${OUT}/sitemap.xml`, sitemap);

  await Bun.write(
    `${OUT}/robots.txt`,
    `User-agent: *
Allow: /

Sitemap: ${abs("/sitemap.xml")}
`,
  );

  // llms.txt: a plain-text map for AI search crawlers, which increasingly answer these queries.
  await Bun.write(
    `${OUT}/llms.txt`,
    `# ${SITE.name}

> ${SITE.description}

An automatically generated index of trusted Chromium browser builds. Nothing is re-hosted: every
download link points at the maintainer's own release page. Versions and checksums are read directly
from each publisher's API and regenerated several times a day.

## Downloads
${(["windows", "macos", "linux", "android"] as Platform[])
  .map((p) => `- [Chromium for ${PLATFORM_LABEL[p]}](${abs(`/${p}/`)}): every tracked build, with checksums.`)
  .join("\n")}
- [BSD](${abs("/bsd/")}): FreeBSD, OpenBSD and NetBSD ports.
- [Linux distribution packages](${abs("/linux/packages/")}): the Chromium version each distro ships.

## Builds and forks
${[...new Set(builds.map((b) => b.project))]
  .map((id) => {
    const b = builds.find((x) => x.project === id)!;
    const gist = blurbFor(b).split(".")[0] || `${b.projectName} ${b.version} for ${b.platform}`;
    return `- [${b.projectName}](${abs(`/builds/${id}/`)}): ${gist}.`;
  })
  .join("\n")}

## Guides
- [Which Chromium build should I use?](${abs("/docs/which-chromium-build/")})
- [Chromium vs Chrome](${abs("/docs/chromium-vs-chrome/")})
- [Verify your download](${abs("/docs/verify-your-download/")})
- [All guides](${abs("/docs/")})

## Data
- [JSON API](${abs("/api/")}): free, no key, CORS-open.
- [builds.json](${abs("/api/v1/builds.json")}): every build with checksums and download URLs.
- [Atom feed](${abs("/feed.xml")}): new releases.
`,
  );

  // The real Chromium mark, copied unmodified from the source tree; see assets/README.md.
  await Bun.write(`${OUT}/favicon.svg`, await Bun.file("assets/chromium-logo.svg").text());

  await Bun.write(
    `${OUT}/404.html`,
    layout(
      {
        title: "Page not found",
        description:
          "That page does not exist on Chromium Builds. Jump to the Windows, macOS, Linux or Android download pages, or the guides.",
        path: "/404.html",
      },
      `<div class="hero"><h1>Page not found</h1>
<p class="lede">That page does not exist. It may have been renamed when the site regenerated.</p></div>
<ul class="links">
<li><a href="${url("/")}">Home<small>Start here</small></a></li>
<li><a href="${url("/windows/")}">Windows<small>All Windows builds</small></a></li>
<li><a href="${url("/macos/")}">macOS<small>All macOS builds</small></a></li>
<li><a href="${url("/linux/")}">Linux<small>All Linux builds</small></a></li>
<li><a href="${url("/docs/")}">Guides<small>How the builds differ</small></a></li>
</ul>`,
    ),
  );

  // Keep GitHub Pages from running the output through Jekyll.
  await Bun.write(`${OUT}/.nojekyll`, "");

  // Pages reads the custom domain from this file on every deploy, so the generator owns it.
  const host = new URL(SITE.origin).hostname;
  if (!host.endsWith("github.io") && !SITE.base) await Bun.write(`${OUT}/CNAME`, `${host}\n`);
}

// ============================================================ run

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

const docs = await loadDocs();
await home();
for (const p of ["windows", "macos", "linux", "android"] as Platform[]) await platformPage(p);
await archPage("windows", "arm64", "arm64", "Chromium for Windows on ARM (ARM64)", "Native ARM64 Chromium builds for Windows on ARM devices, including Snapdragon X laptops and the Surface Pro X.");
await archPage("windows", "x86", "32-bit", "Chromium for 32-bit Windows", "32-bit Chromium builds for older Windows PCs, including the last releases that supported 32-bit systems.");
await archPage("macos", "arm64", "apple-silicon", "Chromium for Apple Silicon Macs", "Native ARM64 Chromium builds for M1, M2, M3 and M4 Macs, plus what to do about Apple's unidentified developer warning.");
await archPage("macos", "x64", "intel", "Chromium for Intel Macs", "Chromium builds for Intel-based Macs, which also run on Apple silicon through Rosetta 2.");
await archPage("linux", "arm64", "arm64", "Chromium for ARM64 Linux", "Chromium builds for 64-bit ARM Linux machines, including the Raspberry Pi 4 and 5.");
if (snapshots.length) {
  await chromiumHub(snapshots);
  for (const t of snapshots) await chromiumPlatformPage(t, snapshots);
} else note("chromium pages", "no snapshot history in the manifest, skipped /chromium/");
await projectPages();
await packagesPage();
await bsdPage();
await chromeosPage();
await docsPages(docs);
await apiPages();
await chrlauncherEndpoints();
await versionCheckerPage();
await aboutPage();
await feeds();

if (warnings.length) {
  console.warn(`\n${warnings.length} warning(s):`);
  for (const w of warnings) console.warn(`  ! ${w}`);
}
console.log(`built ${written.length} pages into ${OUT}/`);
console.log(`  ${builds.length} builds, ${distros.length} distro packages, ${docs.length} guides`);

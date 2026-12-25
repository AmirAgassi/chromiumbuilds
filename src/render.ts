import { GITHUB_SOURCES, SNAPSHOT_META } from "./sources";
import type { Arch, Build, Download, Freshness, Platform, Simd } from "./types";
import { abs, bytes, esc, relDate, shortDate, url } from "./site";

export const PLATFORM_LABEL: Record<Platform, string> = {
  windows: "Windows",
  macos: "macOS",
  linux: "Linux",
  android: "Android",
  bsd: "BSD",
  chromeos: "ChromeOS",
};

export const ARCH_LABEL: Record<Arch, string> = {
  x64: "64-bit (x86-64)",
  arm64: "ARM64",
  x86: "32-bit (x86)",
  arm32: "ARM 32-bit",
  universal: "Universal",
};

export const ARCH_SHORT: Record<Arch, string> = {
  x64: "x64",
  arm64: "ARM64",
  x86: "32-bit",
  arm32: "ARM32",
  universal: "Universal",
};

const FRESHNESS: Record<Freshness, { label: string; cls: string; why: string }> = {
  current: { label: "Current", cls: "", why: "Level with the latest Chromium release on its channel." },
  behind: {
    label: "One version behind",
    cls: "warn",
    why: "One major version behind its channel. Usually fine, but it is missing the newest security fixes.",
  },
  outdated: {
    label: "Outdated",
    cls: "bad",
    why: "Two or more major versions behind its channel. It is missing known security fixes.",
  },
  abandoned: {
    label: "No longer updated",
    cls: "bad",
    why: "Far behind with nothing published in three months, or nothing published for over a year. It is missing known security fixes.",
  },
};

export function blurbFor(build: Build): string {
  if (build.project === "chromium-snapshot") return SNAPSHOT_META.blurb;
  return GITHUB_SOURCES.find((s) => s.id === build.project)?.blurb ?? "";
}

export function homepageFor(build: Build): string | undefined {
  return GITHUB_SOURCES.find((s) => s.id === build.project)?.homepage;
}

/** AVX2 is what Thorium itself recommends; anything newer narrows which CPUs can run it. */
export const SIMD_PREFERENCE: (Simd | undefined)[] = [undefined, "avx2", "avx", "sse4", "sse3", "avx512"];

const SIMD_LABEL: Record<Simd, string> = { sse3: "SSE3", sse4: "SSE4", avx: "AVX", avx2: "AVX2", avx512: "AVX-512" };

/** The few words that tell one project from another in a list. Projects not named here just go without. */
const TAGLINE: Record<string, string> = {
  "chromium-snapshot": "Google's newest build, untested",
  hibbiki: "The closest to Chrome",
  "ungoogled-chromium": "Google services removed",
  "ungoogled-chromium-macos": "Google services removed",
  "ungoogled-chromium-linux": "Google services removed",
  "marmaduke-windows": "Google services removed, Widevine kept",
  "marmaduke-macos": "Google services removed, Widevine kept",
  "marmaduke-linux": "Google services removed, Widevine kept",
  "marmaduke-android": "Google services removed, Bromite patches",
  robrich: "Development channel, for newer processors",
  thorium: "Tuned for speed",
  supermium: "Runs on Windows XP, Vista, 7 and 8",
};
export const taglineFor = (b: Build) => TAGLINE[b.project] ?? "";

/** The architecture in the words a visitor would use for their own machine. */
export function machineLabel(p: Platform, a: Arch): string {
  if (p === "macos") return a === "arm64" ? "Apple silicon" : a === "x64" ? "Intel" : ARCH_SHORT[a];
  if (p === "android") return a === "arm64" ? "64-bit" : a === "arm32" ? "32-bit" : ARCH_SHORT[a];
  return { x64: "64-bit", arm64: "ARM", x86: "32-bit", arm32: "ARM 32-bit", universal: "Universal" }[a];
}

/** The one file a build's main button points at. */
export const mainDownload = (b: Build): Download => b.downloads.find((d) => d.recommended) ?? b.downloads[0];

/** "Installer (AVX2)": the file type, always with the CPU level when the file needs one. */
export function fileLabel(b: Build, d: Download): string {
  const simd = d.simd ?? b.simd;
  return simd && !/AVX|SSE/i.test(d.label) ? `${d.label} (${SIMD_LABEL[simd]})` : d.label;
}

/** Problems carry colour and words; a build in good order is plain text. */
export function status(b: Build): string {
  if (b.channel === "snapshot") return '<span class="st warn">Untested</span>';
  const f = FRESHNESS[b.freshness];
  return `<span class="st ${f.cls}">${f.label}</span>`;
}

export const statusWhy = (b: Build): string =>
  b.channel === "snapshot" ? "Built automatically from the newest code. Nobody has tested it." : FRESHNESS[b.freshness].why;

export const signIn = (b: Build) => (b.google === "sync" ? "Yes" : b.google === "ungoogled" ? "Removed" : "No");
export const codecs = (b: Build) => (b.proprietaryCodecs ? (b.hevc ? "H.264, H.265" : "H.264") : "Open only");
export const drm = (b: Build) => (b.widevine ? "Widevine" : "None");
/** A missing feature is set back rather than coloured: it is a trade-off, not a fault. */
export const fact = (v: string) => (/^(No|None|Removed|Open only)$/.test(v) ? `<span class="off">${v}</span>` : v);

/** Same project, same machine, different CPU level: one entry, led by the variant most machines can run. */
export function groupVariants(list: Build[]): Build[][] {
  const groups = new Map<string, Build[]>();
  for (const b of list) {
    const key = `${b.project}|${b.platform}|${b.arch.join()}`;
    groups.set(key, [...(groups.get(key) ?? []), b]);
  }
  return [...groups.values()].map((g) =>
    g.sort((x, y) => SIMD_PREFERENCE.indexOf(x.simd) - SIMD_PREFERENCE.indexOf(y.simd)),
  );
}

function fileRow(b: Build, d: Download): string {
  return `<li><a href="${esc(d.url)}" rel="noopener nofollow" download>${esc(fileLabel(b, d))}</a> <span class="size">${bytes(d.size)}</span>
<span class="fn">${esc(d.filename)}</span>
${d.sha256 ? `<span class="sha"><span>SHA-256</span> <code>${esc(d.sha256)}</code></span>` : `<span class="sha">No checksum is published for this file.</span>`}</li>`;
}

/** Everything about an entry that is not needed to compare it: every file, checksum, note and link. */
function entryDetails(group: Build[], extra = ""): string {
  const lead = group[0];
  const files = group.reduce((n, b) => n + b.downloads.length, 0);
  const hashed = group.some((b) => b.downloads.some((d) => d.sha256));
  const label = `${files > 1 ? `${files} files` : "Details"}${hashed ? ", checksums" : ""} and notes`;
  const notes = [...new Set(group.flatMap((b) => b.notes))];
  return `<details class="more"><summary>${label}<span class="sr"> for ${esc(lead.projectName)}</span></summary><div class="panel">
<div class="files">${group
    .map(
      (b) => `${
        group.length > 1
          ? `<p class="lbl">${esc(b.simd ? SIMD_LABEL[b.simd] : "Standard")}, version ${esc(b.version)}, ${relDate(b.releasedAt)}.
<a href="${esc(b.releaseUrl)}" rel="noopener">Release page</a></p>`
          : ""
      }<ul>${b.downloads.map((d) => fileRow(b, d)).join("")}</ul>`,
    )
    .join("")}</div>
<div class="about">
${lead.freshness === "current" && lead.channel !== "snapshot" ? "" : `<p>${status(lead)}. ${esc(statusWhy(lead))}</p>`}
${blurbFor(lead) ? `<p>${esc(blurbFor(lead))}</p>` : ""}
${notes.length ? `<ul>${notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}
<p>Maintained by ${esc(lead.maintainer)}. <a href="${esc(lead.releaseUrl)}" rel="noopener">Release page</a>,
<a href="${esc(lead.sourceUrl)}" rel="noopener">source</a>, <a href="${url(`/builds/${lead.project}/`)}">more about it</a>.${extra}</p>
</div></div></details>`;
}

/** One entry. `by: "platform"` names the row after the machine, for pages about a single project. */
function row(group: Build[], opts: { pickId?: string; by?: "platform"; extra?: (b: Build) => string }): string {
  const b = group[0];
  const d = mainDownload(b);
  const target = `${PLATFORM_LABEL[b.platform]} ${machineLabel(b.platform, b.arch[0])}`;
  const name = opts.by === "platform" ? target : b.projectName;
  const channel = b.channel === "snapshot" || b.channel === "stable" ? "" : `, ${b.channel}`;
  return `<li class="row" id="${esc(b.id)}">
${group.slice(1).map((v) => `<span class="anchor" id="${esc(v.id)}"></span>`).join("")}
<div class="name"><h3>${opts.by === "platform" ? esc(name) : `<a href="${url(`/builds/${b.project}/`)}">${esc(name)}</a>`}</h3>
${opts.by !== "platform" && taglineFor(b) ? `<p>${esc(taglineFor(b))}</p>` : ""}</div>
<dl>
<div class="v"><dt>Version</dt><dd>${esc(b.version)}<small>${relDate(b.releasedAt)}${channel}</small></dd></div>
<div><dt>Sign-in</dt><dd>${fact(signIn(b))}</dd></div>
<div><dt>Video codecs</dt><dd>${fact(codecs(b))}</dd></div>
<div><dt>Streaming DRM</dt><dd>${fact(drm(b))}</dd></div>
<div class="s"><dt>Status</dt><dd>${status(b)}</dd></div>
</dl>
<div class="get"><a class="btn${b.id === opts.pickId ? "" : " quiet"}" href="${esc(d.url)}" rel="noopener nofollow" download>Download<span class="sr"> ${esc(
    b.projectName,
  )} ${esc(b.version)} for ${esc(target)}</span></a>
<small>${esc(fileLabel(b, d))}${d.size ? `, ${bytes(d.size)}` : ""}</small></div>
${entryDetails(group, opts.extra?.(b))}
</li>`;
}

/** The comparison list. Column labels repeat inside each row, so it reads the same stacked on a phone. */
export function buildTable(
  builds: Build[],
  opts: { pickId?: string; by?: "platform"; extra?: (b: Build) => string } = {},
): string {
  if (builds.length === 0) return "<p>No builds are currently published for this target.</p>";
  const rows = (list: Build[]) => `<div class="cmp"><div class="cols" aria-hidden="true"><span>${
    opts.by === "platform" ? "System" : "Build"
  }</span><span>Version</span><span>Sign-in</span><span>Video codecs</span><span>Streaming DRM</span><span>Status</span></div>
<ul>${groupVariants(list).map((g) => row(g, opts)).join("")}</ul></div>`;
  // A dead build stays reachable for anyone who needs it, but is not offered alongside live ones.
  const live = builds.filter((b) => b.freshness !== "abandoned");
  const dead = builds.filter((b) => b.freshness === "abandoned");
  return `${live.length ? rows(live) : "<p>Every build for this target has stopped updating.</p>"}${
    dead.length
      ? `<details class="more dead"><summary>${dead.length} build${dead.length > 1 ? "s" : ""} no longer updated</summary>${rows(dead)}</details>`
      : ""
  }`;
}

// ------------------------------------------------------------ system switcher

export const SWITCH_PLATFORMS: Platform[] = ["windows", "macos", "linux", "android"];
const SWITCH_ARCHES: Arch[] = ["x64", "arm64", "x86", "arm32", "universal"];

/**
 * Radios placed before what they control, so picking a system works with plain CSS and no script.
 * The script in build.ts only ticks the radio matching the visitor's machine.
 */
export function switcher(systems: { platform: Platform; arches: { arch: Arch; html: string }[]; foot?: string }[]): string {
  const tabs = (name: string, legend: string, items: { id: string; label: string }[], panels: string, cls = "") =>
    items.length > 1
      ? `<fieldset class="switch${cls}"><legend class="sr">${legend}</legend>
${items.map((x, i) => `<input type="radio" name="${name}" id="${x.id}" autocomplete="off"${i ? "" : " checked"}>`).join("")}
<div class="tabs">${items.map((x) => `<label for="${x.id}">${esc(x.label)}</label>`).join("")}</div>
${panels}</fieldset>`
      : panels;
  const system = (s: (typeof systems)[number]) =>
    tabs(
      `arch-${s.platform}`,
      `${PLATFORM_LABEL[s.platform]} processor type`,
      s.arches.map(({ arch }) => ({
        id: `arch-${s.platform}-${arch}`,
        label:
          machineLabel(s.platform, arch) +
          (arch === "x64" && s.platform === "windows" ? " (most PCs)" : arch === "arm64" && s.platform === "macos" ? " (M1 or newer)" : ""),
      })),
      s.arches.map((x) => `<div${s.arches.length > 1 ? ` class="pane pane-${s.platform}-${x.arch}"` : ""}>${x.html}</div>`).join(""),
      " arch",
    ) + (s.foot ?? "");
  return systems.length > 1
    ? `<div class="picker">${tabs(
        "os",
        "Your system",
        systems.map((s) => ({ id: `os-${s.platform}`, label: PLATFORM_LABEL[s.platform] })),
        systems.map((s) => `<div class="pane pane-${s.platform}">${system(s)}</div>`).join(""),
      )}</div>`
    : `<div class="picker">${systems.map(system).join("")}</div>`;
}

/** Shows the pane and marks the tab for whichever radio is ticked. */
export const SWITCH_CSS = (() => {
  const keys = SWITCH_PLATFORMS.flatMap((p) => [
    [`os-${p}`, `pane-${p}`],
    ...SWITCH_ARCHES.map((a) => [`arch-${p}-${a}`, `pane-${p}-${a}`]),
  ]);
  const each = (f: (id: string, pane: string) => string) => keys.map(([id, pane]) => f(id, pane)).join(",");
  return `.switch>.pane{display:none}
${each((id, pane) => `#${id}:checked~.${pane}`)}{display:block}
${each((id) => `#${id}:checked~.tabs [for=${id}]`)}{background:var(--bg);color:var(--fg);box-shadow:0 0 0 1px var(--line)}
${each((id) => `.arch>#${id}:checked~.tabs [for=${id}]`)}{background:var(--soft);box-shadow:none}
${each((id) => `#${id}:focus-visible~.tabs [for=${id}]`)}{outline:2px solid var(--link);outline-offset:2px}`;
})();

/** schema.org SoftwareApplication for a build, so search engines can show version and platform. */
export function buildSchema(build: Build): Record<string, unknown> {
  const osMap: Record<Platform, string> = {
    windows: "Windows",
    macos: "macOS",
    linux: "Linux",
    android: "Android",
    bsd: "BSD",
    chromeos: "ChromeOS",
  };
  return {
    "@type": "SoftwareApplication",
    name: `${build.projectName} ${build.version} for ${PLATFORM_LABEL[build.platform]} ${ARCH_SHORT[build.arch[0]]}`,
    applicationCategory: "BrowserApplication",
    operatingSystem: osMap[build.platform],
    softwareVersion: build.version,
    datePublished: build.releasedAt.slice(0, 10),
    downloadUrl: build.downloads[0]?.url,
    installUrl: abs(`/builds/${build.project}/`),
    author: { "@type": "Person", name: build.maintainer },
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    isAccessibleForFree: true,
    license: "https://chromium.googlesource.com/chromium/src/+/main/LICENSE",
  };
}

export function faqSchema(items: { q: string; a: string }[]): Record<string, unknown> {
  return {
    "@type": "FAQPage",
    mainEntity: items.map((i) => ({
      "@type": "Question",
      name: i.q,
      acceptedAnswer: { "@type": "Answer", text: i.a },
    })),
  };
}

export function stamp(generatedAt: string, stableVersion: string): string {
  return `<p class="stamp">Checked automatically ${shortDate(generatedAt)}. Latest Chromium stable is ${esc(
    stableVersion,
  )}.</p>`;
}

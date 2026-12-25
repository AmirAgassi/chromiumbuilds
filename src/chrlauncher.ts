/**
 * What each chrlauncher build type serves, and the checks on it. chrlauncher installs whatever these
 * files point at without asking, so the rules live here on their own where they can be tested.
 */
import { compareVersions, simdFromTag } from "./fetch";
import { GITHUB_SOURCES, SNAPSHOT_SOURCES } from "./sources";
import type { Build, Download, Simd } from "./types";

type ArchKey = "x64" | "x86";
export const CHRLAUNCHER_ARCHES: readonly (readonly [ArchKey, 64 | 32])[] = [
  ["x64", 64],
  ["x86", 32],
];

/** Build ids per type, preferred first. */
export const CHRLAUNCHER_TYPES: Record<string, Record<ArchKey, string[]>> = {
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

/** AVX2 is what Thorium itself recommends; anything newer narrows which CPUs can run it. */
const SIMD_PREFERENCE: (Simd | undefined)[] = [undefined, "avx2", "avx", "sse4", "sse3", "avx512"];

export interface ChrlauncherPick {
  build: Build;
  archive: Download;
  /** First choice for this type. Differs from `build` while a fallback is in effect. */
  preferred: Build;
  /** Every candidate is outdated, so this is only the newest of them. */
  stale: boolean;
}

export function pickBuild(builds: Build[], candidates: string[]): ChrlauncherPick | undefined {
  // chrlauncher unpacks the archive itself, so never hand it an installer. Where a build ships
  // per-CPU archives, take the one that starts on the most machines rather than whichever the
  // maintainer happened to upload first: an AVX-512 build fails to launch on most desktops.
  const usable = candidates.flatMap((id) => {
    const build = builds.find((x) => x.id === id);
    const archive = build?.downloads
      .filter((d) => d.kind === "portable" || d.kind === "archive")
      .sort((x, y) => SIMD_PREFERENCE.indexOf(x.simd) - SIMD_PREFERENCE.indexOf(y.simd))[0];
    return build && archive ? [{ build, archive }] : [];
  });
  if (usable.length === 0) return undefined;
  // An auto-updater must not keep installing a build that has stopped receiving security
  // fixes, so a stalled preferred maintainer falls through to the next candidate. The
  // preference returns on its own once that maintainer catches up.
  const fresh = usable.find((c) => c.build.freshness === "current" || c.build.freshness === "behind");
  const pick = fresh ?? usable.reduce((a, c) => (compareVersions(c.build.version, a.build.version) > 0 ? c : a));
  return { ...pick, preferred: usable[0].build, stale: !fresh };
}

/** `key=value` pairs split on `;`, exactly as chrlauncher parses them. */
export function endpointBody({ build, archive }: Pick<ChrlauncherPick, "build" | "archive">): string {
  return (
    [
      `version=${build.version}`,
      `download=${archive.url}`,
      `timestamp=${Math.floor(new Date(build.releasedAt).getTime() / 1000)}`,
      ...(build.revision ? [`revision=${build.revision}`] : []),
      ...(archive.sha256 ? [`sha256=${archive.sha256}`] : []),
      `size=${archive.size ?? 0}`,
    ].join(";") + "\n"
  );
}

export function parseEndpoint(body: string): Record<string, string> {
  return Object.fromEntries(
    body
      .trim()
      .split(";")
      .map((pair) => {
        const i = pair.indexOf("=");
        return [pair.slice(0, i), pair.slice(i + 1)];
      }),
  );
}

/** Whether `url` is an archive this build id could have produced: right project, architecture and CPU level. */
function urlBelongsTo(id: string, url: string): boolean {
  const snap = SNAPSHOT_SOURCES.find((s) => s.id === id);
  if (snap) {
    const base = `https://storage.googleapis.com/chromium-browser-snapshots/${snap.bucketPlatform}/`;
    return url.startsWith(base) && /^\d+$/.test(url.slice(base.length).split("/")[0]) && url.endsWith(`/${snap.file}`) && url.slice(base.length).split("/").length === 2;
  }
  return GITHUB_SOURCES.some((src) =>
    src.assets.some((rule) => {
      if (rule.platform !== "windows" || (rule.kind !== "portable" && rule.kind !== "archive")) return false;
      const stem = `${src.id.endsWith("-windows") ? src.id : `${src.id}-windows`}-${rule.arch}`;
      const base = `https://github.com/${src.repo}/releases/download/`;
      if (!url.startsWith(base)) return false;
      const [tag, asset, ...extra] = url.slice(base.length).split("/");
      if (!asset || extra.length > 0 || !rule.re.test(asset)) return false;
      const simd = src.multiTag ? simdFromTag(tag) : undefined;
      return id === `${stem}${simd ? `-${simd}` : ""}`;
    }),
  );
}

/** The candidate a file's download comes from, or undefined if this type may not serve it. */
export function candidateFor(file: string, url: string): string | undefined {
  const m = file.match(/^windows-(64|32)-(.+)\.txt$/);
  const candidates = m && CHRLAUNCHER_TYPES[m[2]]?.[m[1] === "64" ? "x64" : "x86"];
  return candidates ? candidates.find((id) => urlBelongsTo(id, url)) : undefined;
}

export type Verdict = { action: "ship" } | { action: "hold" | "drop"; reason: string };

/**
 * Compare a freshly built file with the one being served now.
 * hold: keep serving the live file. drop: serve nothing, because neither copy is safe. chrlauncher then
 * finds no update, which beats installing the wrong thing.
 */
export function judge(file: string, next: string | undefined, live: string | undefined, liveResolves: boolean): Verdict {
  const from = (body?: string) => {
    if (!body) return undefined;
    const kv = parseEndpoint(body);
    const id = /^\d+\.\d+\.\d+\.\d+$/.test(kv.version ?? "") ? candidateFor(file, kv.download ?? "") : undefined;
    return id ? { id, version: kv.version } : undefined;
  };
  const now = from(next);
  const before = from(live);
  if (!now) {
    const reason = next ? `not a download this type may serve: ${next.trim().slice(0, 200)}` : "the new build no longer produces it";
    return { action: before && liveResolves ? "hold" : "drop", reason };
  }
  // Switching candidates can lower the version on purpose. The same candidate going backwards is a
  // mistake, unless the maintainer pulled the newer release, in which case its download is gone.
  if (before && before.id === now.id && compareVersions(now.version, before.version) < 0 && liveResolves)
    return { action: "hold", reason: `version went backwards, ${before.version} to ${now.version}` };
  return { action: "ship" };
}

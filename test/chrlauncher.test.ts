import { describe, expect, test } from "bun:test";
import { CHRLAUNCHER_TYPES, candidateFor, endpointBody, judge, parseEndpoint, pickBuild } from "../src/chrlauncher";
import type { Build, Download } from "../src/types";

const dl = (url: string, kind: Download["kind"], extra: Partial<Download> = {}): Download => ({
  kind, url, label: kind, filename: url.split("/").pop()!, arch: "x64", ...extra,
});
const build = (id: string, version: string, freshness: Build["freshness"], downloads: Download[]) =>
  ({ id, version, freshness, downloads, releasedAt: "2026-12-20T18:43:01Z" }) as Build;

const HIB = (v: string) => `https://github.com/Hibbiki/chromium-win64/releases/download/v${v}-r1739869/chrome.7z`;
const MAR = "https://github.com/macchrome/winchrome/releases/download/v1/x.7z";
const UNG = "https://github.com/ungoogled-software/ungoogled-chromium-windows/releases/download/159/x.zip";
const RR = (cpu: string) => `https://github.com/RobRich999/Chromium_Clang/releases/download/v159.0.8136.0-r1732321-win64-${cpu}/chrome.zip`;
const FILE = "windows-64-stable-codecs-sync.txt";
const body = (version: string, download: string) => `version=${version};download=${download};timestamp=1797792181;size=1\n`;

describe("picking", () => {
  const ids = CHRLAUNCHER_TYPES["ungoogled-chromium"].x64;
  const marmaduke = (f: Build["freshness"]) => build("marmaduke-windows-x64", "156.0.8078.84", f, [dl(MAR, "portable")]);
  const ungoogled = (f: Build["freshness"]) => build("ungoogled-chromium-windows-x64", "159.0.8154.112", f, [dl(UNG, "portable")]);

  test("the preferred maintainer is served while current or one behind", () => {
    for (const f of ["current", "behind"] as const)
      expect(pickBuild([ungoogled("current"), marmaduke(f)], ids)?.build.id).toBe("marmaduke-windows-x64");
  });
  test("a stalled maintainer falls through to the next", () => {
    const pick = pickBuild([ungoogled("current"), marmaduke("outdated")], ids);
    expect(pick?.build.id).toBe("ungoogled-chromium-windows-x64");
    expect(pick?.preferred.id).toBe("marmaduke-windows-x64");
  });
  test("with every candidate outdated, the newest is served and flagged", () => {
    expect(pickBuild([ungoogled("outdated"), marmaduke("outdated")], ids)).toMatchObject({ stale: true, build: { version: "159.0.8154.112" } });
  });
  test("an installer is never served, and the most compatible CPU variant wins", () => {
    const b = build("thorium-windows-x64", "159.0.8154.74", "current", [
      dl("https://e/setup.exe", "installer", { simd: "avx2" }),
      dl("https://e/avx512.zip", "portable", { simd: "avx512" }),
      dl("https://e/avx2.zip", "portable", { simd: "avx2" }),
    ]);
    expect(pickBuild([b], ["thorium-windows-x64"])?.archive.url).toBe("https://e/avx2.zip");
    expect(pickBuild([{ ...b, downloads: b.downloads.slice(0, 1) }], ["thorium-windows-x64"])).toBeUndefined();
  });
  test("a CPU-specific type never offers a higher instruction set", () => {
    const level = (id: string) => ["avx", "avx2", "avx512"].indexOf(id.split("-").pop()!);
    for (const cpu of ["avx", "avx2", "avx512"])
      for (const id of CHRLAUNCHER_TYPES[`dev-${cpu}-nosync`].x64) expect(level(id)).toBeLessThanOrEqual(level(cpu));
  });
  test("the file parses back to what went in", () => {
    const b = build("hibbiki-windows-x64", "159.0.8154.113", "current", []);
    const kv = parseEndpoint(endpointBody({ build: b, archive: dl(HIB("159.0.8154.113"), "portable", { size: 7, sha256: "ab" }) }));
    expect(kv).toEqual({ version: "159.0.8154.113", download: HIB("159.0.8154.113"), timestamp: "1797792181", sha256: "ab", size: "7" });
  });
});

describe("which downloads a type may serve", () => {
  test("its own maintainers, and nothing else", () => {
    expect(candidateFor(FILE, HIB("159.0.8154.113"))).toBe("hibbiki-windows-x64");
    for (const bad of [
      "https://evil.example/chrome.7z",
      "http://github.com/Hibbiki/chromium-win64/releases/download/v1/chrome.7z",
      "https://github.com/Hibbiki/chromium-win64-evil/releases/download/v1/chrome.7z",
      "https://github.com/Hibbiki/chromium-win64/releases/download/v1/mini_installer.exe",
      "https://github.com/Hibbiki/chromium-win64/releases/download/../../../../evil/x/chrome.7z",
      UNG,
      "",
    ]) expect(candidateFor(FILE, bad)).toBeUndefined();
  });
  test("architecture and CPU level have to match", () => {
    const thorium32 = "https://github.com/gz83/thorium/releases/download/M159.0.8154.74/Thorium_WIN32_SSE2_159.0.8154.74.zip";
    expect(candidateFor("windows-32-thorium.txt", thorium32)).toBe("thorium-windows-x86");
    expect(candidateFor("windows-64-thorium.txt", thorium32)).toBeUndefined();
    expect(candidateFor("windows-64-dev-avx-nosync.txt", RR("avx"))).toBe("robrich-windows-x64-avx");
    expect(candidateFor("windows-64-dev-avx-nosync.txt", RR("avx512"))).toBeUndefined();
  });
  test("official snapshots come from the right bucket", () => {
    const snap = (dir: string) => `https://storage.googleapis.com/chromium-browser-snapshots/${dir}/1782361/chrome-win.zip`;
    expect(candidateFor("windows-64-dev-official.txt", snap("Win_x64"))).toBe("snapshot-win-x64");
    expect(candidateFor("windows-64-dev-official.txt", snap("Win"))).toBeUndefined();
  });
});

describe("compared with the live file", () => {
  const old = body("159.0.8154.59", HIB("159.0.8154.59"));
  const good = body("159.0.8154.113", HIB("159.0.8154.113"));
  const evil = body("160.0.1.1", "https://evil.example/chrome.7z");

  test("an update, an unchanged file and a new type all ship", () => {
    expect(judge(FILE, good, old, true).action).toBe("ship");
    expect(judge(FILE, good, good, false).action).toBe("ship");
    expect(judge(FILE, good, undefined, false).action).toBe("ship");
  });
  test("going backwards is held, unless the newer release was pulled", () => {
    expect(judge(FILE, old, good, true).action).toBe("hold");
    expect(judge(FILE, old, good, false).action).toBe("ship");
  });
  test("switching maintainer may lower the version", () => {
    const f = "windows-64-dev-avx512-nosync.txt";
    expect(judge(f, body("158.0.1.1", RR("avx2")), body("159.0.8136.0", RR("avx512")), true).action).toBe("ship");
  });
  test("a wrong or missing file keeps the live one, or is dropped when there is no good one", () => {
    expect(judge(FILE, evil, good, true).action).toBe("hold");
    expect(judge(FILE, undefined, good, true).action).toBe("hold");
    expect(judge(FILE, evil, undefined, false).action).toBe("drop");
    expect(judge(FILE, evil, evil, true).action).toBe("drop");
    expect(judge(FILE, undefined, good, false).action).toBe("drop");
  });
});

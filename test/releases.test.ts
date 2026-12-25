import { expect, test } from "bun:test";
import { compareVersions, freshness, parseVersion, selectBuilds } from "../src/fetch";
import type { GhRelease } from "../src/fetch";
import { GITHUB_SOURCES } from "../src/sources";
import type { Upstream } from "../src/types";

const channel = (milestone: number) => ({ version: `${milestone}.0.1.1`, milestone, revision: "1" });
const upstream: Upstream = { stable: channel(159), beta: channel(160), dev: channel(162), canary: channel(162), fetchedAt: "" };
const source = (id: string) => GITHUB_SOURCES.find((s) => s.id === id)!;
const release = (repo: string, tag: string, name: string, files: string[], extra: Partial<GhRelease> = {}): GhRelease => ({
  tag_name: tag,
  name,
  body: null,
  draft: false,
  prerelease: false,
  published_at: new Date().toISOString(),
  html_url: `https://github.com/${repo}/releases/tag/${tag}`,
  assets: files.map((f) => ({ name: f, size: 1, browser_download_url: `https://github.com/${repo}/releases/download/${tag}/${f}` })),
  ...extra,
});
const hibbiki = (tag: string, extra?: Partial<GhRelease>) =>
  release("Hibbiki/chromium-win64", tag, tag, ["chrome.7z", "mini_installer.exe"], extra);
const supermium = (tag: string, name: string) =>
  release("win32ss/supermium", tag, name, ["supermium_150_64_setup.exe", "supermium_150_32_setup.exe"]);

test("versions compare by number, not as text", () => {
  expect(compareVersions("159.0.8154.113", "159.0.8154.59")).toBeGreaterThan(0);
  expect(compareVersions("99.0.1.1", "100.0.1.1")).toBeLessThan(0);
  expect(compareVersions("159.0.8154.59", "159.0.8154.59")).toBe(0);
});

test("a version needs four parts, and the first candidate that has one wins", () => {
  expect(parseVersion("v150-r350", "Release 150.7871.289 R3.50")).toBeNull();
  expect(parseVersion("v150-r4", "Release 150.0.7871.323 R4")).toBe("150.0.7871.323");
  expect(parseVersion("v156.8078.84-M156.0.8078.84-r1706539-Win64")).toBe("156.0.8078.84");
});

test("the newest version is used even when GitHub lists an older one first (Hibbiki, Dec 2026)", () => {
  const list = [hibbiki("v159.0.8154.59-r1739869"), hibbiki("v159.0.8154.113-r1739869"), hibbiki("v159.0.8154.108-r1739869")];
  expect(selectBuilds(source("hibbiki"), list, upstream).map((b) => b.version)).toEqual(["159.0.8154.113"]);
});

test("a release with an unreadable version falls back to the one before it (issue #13)", () => {
  const list = [supermium("v150-r350", "Release 150.7871.289 R3.50"), supermium("v150-r3", "Release 150.0.7871.289 R3")];
  const builds = selectBuilds(source("supermium"), list, upstream);
  expect(builds.map((b) => b.arch[0]).sort()).toEqual(["x64", "x86"]);
  expect(builds.every((b) => b.version === "150.0.7871.289")).toBe(true);
});

test("a release whose files are still uploading falls back too", () => {
  const partial = release("Hibbiki/chromium-win64", "v160.0.1.1-r1", "", ["notes.txt"]);
  for (const newest of [hibbiki("v160.0.1.1-r1", { assets: [] }), partial])
    expect(selectBuilds(source("hibbiki"), [newest, hibbiki("v159.0.8154.113-r1739869")], upstream)[0]?.version).toBe("159.0.8154.113");
});

test("drafts are never used, and a prerelease only when nothing else exists", () => {
  const draft = hibbiki("v161.0.1.1-r1", { draft: true });
  const pre = hibbiki("v160.0.1.1-r1", { prerelease: true });
  const normal = hibbiki("v159.0.8154.113-r1739869");
  expect(selectBuilds(source("hibbiki"), [draft, pre, normal], upstream)[0].version).toBe("159.0.8154.113");
  expect(selectBuilds(source("hibbiki"), [draft, pre], upstream)[0].version).toBe("160.0.1.1");
  expect(selectBuilds(source("hibbiki"), [draft], upstream)).toEqual([]);
});

test("RobRich keeps the newest build of each CPU variant and platform", () => {
  const rr = (tag: string, file: string) => release("RobRich999/Chromium_Clang", tag, tag, [file]);
  const builds = selectBuilds(
    source("robrich"),
    [
      rr("v159.0.8136.0-r1732321-win64-avx512", "chrome.zip"),
      rr("v159.0.8136.0-r1732321-win64-avx2", "chrome.zip"),
      rr("v155.0.8051.0-r1695130-win64-avx2", "chrome.zip"),
      rr("v159.0.8134.0-r1731901-linux64-deb-avx2", "chromium.deb"),
    ],
    upstream,
  );
  expect(Object.fromEntries(builds.map((b) => [b.id, b.version]))).toEqual({
    "robrich-windows-x64-avx512": "159.0.8136.0",
    "robrich-windows-x64-avx2": "159.0.8136.0",
    "robrich-linux-x64-avx2": "159.0.8134.0",
  });
});

test("freshness counts majors behind, and needs both age and distance to call a build dead", () => {
  expect(freshness(159, 159, 5)).toBe("current");
  expect(freshness(158, 159, 5)).toBe("behind");
  expect(freshness(157, 159, 5)).toBe("outdated");
  expect(freshness(150, 159, 1)).toBe("outdated"); // Supermium: far behind on purpose, shipped yesterday
  expect(freshness(148, 159, 160)).toBe("abandoned");
  expect(freshness(159, 159, 366)).toBe("abandoned");
});

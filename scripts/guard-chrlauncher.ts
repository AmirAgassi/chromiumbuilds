/**
 * Runs after the build. A chrlauncher file that looks wrong next to the one being served now is replaced
 * by the live one, or removed if that is no good either, so one bad pick cannot reach auto-updating users
 * or hold back the rest of the site. --strict (the daily check) fails if that happened, so somebody finds out.
 */
import { rm } from "node:fs/promises";
import { CHRLAUNCHER_ARCHES, CHRLAUNCHER_TYPES, judge, parseEndpoint } from "../src/chrlauncher";

const LIVE = process.env.LIVE_CHRLAUNCHER ?? "https://chromiumbuilds.org/api/chrlauncher";
const DIR = "dist/api/chrlauncher";
const strict = process.argv.includes("--strict");
const get = (url: string, method = "GET") => fetch(url, { method, signal: AbortSignal.timeout(20_000) });

const files = Object.keys(CHRLAUNCHER_TYPES).flatMap((type) => CHRLAUNCHER_ARCHES.map(([, bits]) => `windows-${bits}-${type}.txt`));
const outcomes = await Promise.all(
  files.map(async (file) => {
    const built = Bun.file(`${DIR}/${file}`);
    const next = (await built.exists()) ? await built.text() : undefined;
    let live: string | undefined;
    try {
      const res = await get(`${LIVE}/${file}`);
      if (res.ok) live = await res.text();
      else if (res.status !== 404) console.warn(`  ! ${file}: live copy returned ${res.status}, checked on its own`);
    } catch (e) {
      console.warn(`  ! ${file}: live copy unreachable (${(e as Error).message}), checked on its own`);
    }
    if (!next && !live) return "ship"; // never served, and still nothing to serve
    // Only a definite 404 or 410 means a release was pulled. Anything else leaves the live file trusted.
    let resolves = false;
    if (live && live !== next) {
      const url = parseEndpoint(live).download ?? "";
      resolves = await get(url, "HEAD").then((r) => r.status !== 404 && r.status !== 410, () => true);
    }
    const verdict = judge(file, next, live, resolves);
    if (verdict.action === "ship") return "ship";
    if (verdict.action === "hold") await Bun.write(`${DIR}/${file}`, live as string);
    else await rm(`${DIR}/${file}`, { force: true });
    const what = verdict.action === "hold" ? "kept the live file" : "removed, nothing safe to serve";
    console.error(`::${verdict.action === "hold" ? "warning" : "error"}::${file}: ${what}, ${verdict.reason}`);
    return verdict.action;
  }),
);
const count = (a: string) => outcomes.filter((o) => o === a).length;
console.log(`chrlauncher files: ${count("ship")} ok, ${count("hold")} held back, ${count("drop")} removed`);
process.exit(strict && count("ship") < outcomes.length ? 1 : 0);

// Apply only to the upstream checkout, before tsc. Reject source drift instead
// of silently shipping the official GitHub feed on Linux arm64 again.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";

const target = "packages/desktop/src/features/app-update-feed.ts";
const source = readFileSync(target, "utf8");
const repo = process.env.GITHUB_REPOSITORY;
assert.match(repo ?? "", /^[\w.-]+\/[\w.-]+$/);
const [owner, name] = repo.split("/");
assert.notEqual(repo.toLowerCase(), "getpaseo/paseo");
const anchor = '  const isNightly = releaseChannel === "nightly";\n' +
  '  updater.setFeedURL({ provider: "github", ...REPOSITORY });';
assert.equal(source.split(anchor).length, 2, "Review upstream feed configuration before building");
assert.equal(source.match(/\.setFeedURL\s*\(/g)?.length, 1, "Unexpected number of feed assignments");
const patch = `  const isNightly = releaseChannel === "nightly";
  // Modified by ${repo}: only stable Linux arm64 uses the unofficial feed.
  const repository =
    !isNightly && process.platform === "linux" && process.arch === "arm64"
      ? { owner: "${owner}", repo: "${name}" }
      : REPOSITORY;
  updater.setFeedURL({ provider: "github", ...repository });`;
writeFileSync(target, source.replace(anchor, patch));
console.log("Stable Linux arm64 feed:", repo);

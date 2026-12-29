// Run from the upstream packages/desktop directory, using its locked ASAR reader.
// The code under test (including DebUpdater) comes from the *finished package*.
// Substitute GitHub's HTTP responses, not the provider or its URL construction.
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const { createRequire } = require("node:module");
const { tmpdir } = require("node:os");
const path = require("node:path");

const asar = createRequire(path.resolve("package.json"))("@electron/asar");
const [resources, release] = process.argv.slice(2).map(p => path.resolve(p));
const repo = process.env.GITHUB_REPOSITORY;
const version = process.env.TAG.slice(1);
const file = `Paseo-${version}-arm64.deb`;
const deb = path.join(release, file);
const manifest = "latest-linux-arm64.yml";
const base = `/${repo}/releases`;
const prefix = `${base}/download/v${version}/`;
const read = p => fs.readFileSync(p, "utf8");
const work = fs.mkdtempSync(path.join(tmpdir(), "check-paseo-"));

function loadApp() {
  const archive = path.join(resources, "app.asar");
  // Unpacked native binaries for other platforms may be pruned from a deb.
  // Extract the packed JS/JSON only, never run Electron or an installer.
  for (const entry of asar.listPackage(archive)) {
    if (!/^\/(dist\/features\/|node_modules\/|package\.json$)/.test(entry) ||
        !/\.(c?js|json)$/.test(entry)) continue;
    const name = entry.slice(1);
    const dest = path.resolve(work, name);
    assert(dest.startsWith(work + path.sep));
    const stat = asar.statFile(archive, name, false);
    if (stat.files || stat.unpacked || stat.link) continue;
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, asar.extractFile(archive, name));
  }
  const app = createRequire(path.join(work, "package.json"));
  assert.equal(app("./package.json").version, version);
  assert(app.resolve("electron-updater").startsWith(work + path.sep));
  const runtime = read(path.join(work, "dist/features/auto-updater.js"));
  assert.match(runtime, /configureAppUpdateFeed\)?\(\w+\.autoUpdater, input\.releaseChannel\)/);
  assert.doesNotMatch(runtime, /\.setFeedURL\s*\(/);
  return app;
}

async function main() {
  assert.equal(process.platform, "linux");
  assert.equal(process.arch, "arm64");
  assert.equal(read(path.join(resources, "package-type")).trim(), "deb");
  const app = loadApp();
  const { configureAppUpdateFeed } = app("./dist/features/app-update-feed.js");
  const { DebUpdater } = app("electron-updater");
  const yaml = read(path.join(release, manifest));
  const hash = createHash("sha512").update(fs.readFileSync(deb)).digest("base64");

  for (const current of ["0.0.0", version]) {
    const cache = fs.mkdtempSync(path.join(work, "profile-"));
    const updater = new DebUpdater(null, {
      name: "Paseo", version: current, isPackaged: true,
      appUpdateConfigPath: path.join(resources, "app-update.yml"),
      baseCachePath: cache, userDataPath: cache,
      whenReady: async () => {}, onQuit() {}, quit: assert.fail, relaunch: assert.fail,
    });
    updater.logger = null;
    updater.autoDownload = false;
    updater.autoInstallOnAppQuit = false;
    const requests = [];
    updater.httpExecutor = {
      async request({ protocol, hostname, path: url }) {
        assert.equal(protocol, "https:");
        assert.equal(hostname, "github.com");
        const route = url.split("?")[0];
        requests.push(route);
        if (route === base + ".atom") {
          return `<feed><entry><title>Paseo</title><link href="https://github.com${base}/tag/v${version}"/><content>test</content></entry></feed>`;
        }
        if (route === base + "/latest") return JSON.stringify({ tag_name: "v" + version });
        if (route === prefix + manifest) return yaml;
        assert.fail("Unexpected GitHub request: " + route);
      },
      async download(url, dest, options) {
        assert.equal(url.href, "https://github.com" + prefix + file);
        assert.equal(options.sha512, hash);
        requests.push(url.pathname);
        fs.copyFileSync(deb, dest);
      },
    };
    // Check a fresh stable launch and a switch back from Nightly.
    if (current === version) {
      configureAppUpdateFeed(updater, "nightly");
      assert.equal(updater.channel, "nightly");
      assert.equal(updater.allowPrerelease, true);
      assert.equal((await updater.clientPromise).basePath, "/getpaseo/paseo/releases");
    }
    configureAppUpdateFeed(updater, "stable");
    assert.equal(updater.channel, "latest");
    assert.equal(updater.allowPrerelease, false);
    assert.equal(updater.allowDowngrade, false);
    const result = await updater.checkForUpdates();
    assert.equal(result.updateInfo.version, version);
    assert.equal(result.isUpdateAvailable, current !== version);
    const expected = [base + ".atom", base + "/latest", prefix + manifest];
    if (current !== version) {
      const [cached] = await updater.downloadUpdate();
      expected.push(prefix + file);
      assert.equal(fs.statSync(cached).size, fs.statSync(deb).size);
    }
    assert.deepEqual(requests, expected);
    console.log("PASS", current, "->", version, requests);
  }
}

main().catch(e => { console.error(e); process.exitCode = 1; })
  .finally(() => fs.rmSync(work, { recursive: true, force: true }));

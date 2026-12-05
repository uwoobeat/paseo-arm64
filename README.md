# paseo-arm64

Unofficial Linux **arm64** `.deb` builds of [Paseo](https://github.com/getpaseo/paseo), with an
update feed that makes the desktop app's built-in update check work on arm64 Linux.

## Why this exists

Upstream releases only an amd64 `.deb` and an x86_64 AppImage for Linux. On an arm64 Linux
desktop, `electron-updater` looks for `latest-linux-arm64.yml`, which upstream does not
publish. Paseo treats the missing file as "no update", so the app always reports that it is
up to date.

This repository builds each upstream stable release natively on a GitHub arm64 runner and
publishes the `.deb` together with `latest-linux-arm64.yml`. The build bakes this repository
into the app's update feed (`-c.publish.owner` / `-c.publish.repo`), so an installed build
sees new releases from here.

## How it works

- `.github/workflows/build.yml` runs every six hours and on demand.
- It finds the latest stable upstream release, skips it if a release with the same tag
  already exists here, and otherwise checks out upstream at that tag and runs
  `npm run build:desktop -- --publish never --linux deb --arm64` with the feed overridden.
- The upstream packaged-app smoke test runs under Xvfb as part of the build.
- Before publishing, the workflow checks package name, version, architecture, the baked
  feed and the SHA-512 in the feed file, then attests build provenance.
- The release is created as a draft, filled with assets, then published, so the feed is
  never visible half-uploaded.

## Install and verify

Download `Paseo-<version>-arm64.deb` from the latest release.

```sh
gh attestation verify Paseo-<version>-arm64.deb -R uwoobeat/paseo-arm64
sudo dpkg -i Paseo-<version>-arm64.deb
```

`dpkg` performs no signature check and neither does the in-app updater beyond the SHA-512
in the feed file, which comes from the same release. Treat this repository as part of your
trust base and verify attestations when installing by hand.

## Not official

This is a personal rebuild, not a Paseo release. Report Paseo bugs upstream. Paseo is
licensed under Apache-2.0 (copy attached to every release as `LICENSE-paseo.txt`). The files
in this repository (workflow and README) are under Apache-2.0 as well.

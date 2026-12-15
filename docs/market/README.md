# Gacha Hub 0.1.0 release and dshmarket checklist

[English guide](../../README.md) · [中文索引](../../README.zh.md) ·
[Catalog entry draft](Altermoe__dsh-gacha-hub.yml)

## First release

The proposed tag is `v0.1.0`. The package version in [package.json](../../package.json) is also
used in UIGF exports. Keep the tag, package and release notes on the same version.

### Release notes draft

Gacha Hub 0.1.0 brings Genshin Impact and Honkai: Star Rail history to the DSH Web sidebar.
Import UIGF 4.0–4.2 files, group accounts by player, search individual pulls and back up full
histories as UIGF 4.2. The charts show monthly totals, banner shares, 5-star intervals and
estimated losses on event banners. Missing records can affect those estimates.

The public package works with files. Miyoushe sign-in and refresh from either source require
an encrypted adapter that is excluded from the package.

### Check the candidate

From a clean checkout of the intended commit on `main`, use Node.js ≥24.22.3 and pnpm 12.16.1.

```sh
pnpm install --frozen-lockfile
node scripts/check-login-blobs.mjs
pnpm run check
pnpm pack --dry-run
pnpm pack --out dsh-gacha-hub.tgz
tar -tzf dsh-gacha-hub.tgz
```

- Verify the package includes the Host, Client and `./mihoyo` entries, declarations,
  `cordis.patch.yml`, locales, both guides, the icons, screenshots and asset notices.
  The only file under `login/` should be `LICENSE.TeyvatGuide`.
- In a test Web profile, check installation of the tarball, opening the sidebar as owner,
  importing each game, reimporting without duplicates and exporting both histories separately.
  Use synthetic UIDs. Verify the panel still shows the records after a restart.
- When publishing, attach the prebuilt `dsh-gacha-hub.tgz` to the matching GitHub Release.
  For npm, verify the registry's `latest` version, repository URL and downloadable tarball
  before documenting the registry install command. The package's `prepublishOnly` runs the
  encrypted-blob check and the project checks. The commands above only build and inspect files.

## Catalog submission

[dsh-market](https://github.com/dsh-market/dsh-market#submit-your-plugin) reads its catalog from
[awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/blob/main/contributing.md).
The [Model Logos entry](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/blob/main/data/plugins/Altermoe__dsh-model-logos.yml)
shows the same single-file format.

1. Confirm the public repository is at least one day old, has the `dsh-plugin` topic and serves
   the [PNG icon](../../assets/icon-180.png) and every [screenshot](../../screenshots.json)
   on its default branch. Keep 1–8 relative image paths in the desired display order.
2. Check that the intended install source works. npm discovery uses the package's `repository`
   field. For a GitHub-only release, a fixed `tarball` URL can be added after its asset is live,
   e.g. `https://github.com/Altermoe/dsh-gacha-hub/releases/download/v0.1.0/dsh-gacha-hub.tgz`.
   Update that URL for each new tag if using a fixed asset.
3. Copy [the draft](Altermoe__dsh-gacha-hub.yml) to
   `data/plugins/Altermoe__dsh-gacha-hub.yml` in **awesome-dsh-plugin**. Submit that file alone.
   The `fun` category groups games and entertainment. Keep the bilingual description focused
   on the public build. Leave the generated READMEs untouched.
4. After the upstream entry merges, check the rebuilt card in both languages and open the
   screenshot gallery. Future card copy changes go through the upstream YAML. Screenshot
   updates come from this repository.

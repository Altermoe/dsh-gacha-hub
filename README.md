# Gacha Hub

English · [简体中文索引](README.zh.md)

Gacha Hub puts **Genshin Impact** Wishes and **Honkai: Star Rail** Warps in the right sidebar of
[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH) Web. Import a UIGF file
to see how many pulls you spent on each banner, how far apart your 5-stars were, and which ones
were featured. Keep multiple accounts together or narrow the view to one player or UID.

**The public build uses UIGF files.** You can import, search, chart and export your history without
signing in to a game. Miyoushe sign-in and both refresh options in the toolbar require a private
adapter. The package excludes it and a public clone contains only encrypted copies.

![Genshin Impact charts with pulls by banner, estimated loss rates and a timeline of event 5-stars](docs/preview-charts.png)

[Star Rail draw records in dark mode](docs/preview-history.png) ·
[Two-game overview in Chinese](docs/preview-overview.png). All screenshots use sample data.

## Installation

Use DSH Web **`^0.3.0-rc.1`** and Node.js **24.22.3** or later.
The commands below use the profile name `web`. Replace it with the name of the profile you run.

### From GitHub

The first release targets **0.1.0**. Until it is published, you can install from source
with pnpm **12.16.1** available on the Host.

```sh
dsh plugin --profile web add github:Altermoe/dsh-gacha-hub
```

A Git install runs the plugin's build on your machine. If pnpm asks for build approval, review the
source and approve only the package key it reports, then retry. You can pin the source by appending
`#<commit-sha>` to the GitHub specifier.
[DSH's guide to source installs](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.3.0-rc.1/docs/user/develop/basic/publish.md#installing-from-github-the-build-script-catch)

### From a checkout

```sh
git clone https://github.com/Altermoe/dsh-gacha-hub.git
cd dsh-gacha-hub
pnpm install --frozen-lockfile
dsh plugin --profile web add "link:$PWD"
```

The install step builds the Host and Client entries. You can also enter the absolute path to the
built checkout under **Plugins → Add plugin** in DSH Web. After a CLI install, restart the profile
and reload the browser tab. Open a session, expand the right sidebar and choose **Gacha Hub**
from the start page or **More tools**.

## Import and export

1. Choose **Genshin** or **Star Rail**, click **Import** and open a
   [UIGF](https://uigf.org/) JSON file in version 4.0, 4.1 or 4.2.
2. Check the counts of new, duplicate and invalid records for each UID. Select the accounts to
   merge, assign new accounts to a player if needed, then choose **Import selected accounts**.
   Reimporting a file skips record IDs already stored for that account.
3. If the file contains both games, import it once from each game page. Genshin reads `hk4e`
   and Star Rail reads `hkrpg`.
4. To back up one game, choose **Export**, select its accounts and click **Download UIGF**.
   The v4.2 file contains the full saved history for those UIDs, even when the view is filtered.
   Player assignments and aliases stay on the Host.

## Accounts and records

- **Overview** compares pulls across games for the selected player. The monthly chart covers the
  six months ending with the latest record. The resource estimate uses 160 Primogems or Stellar Jade
  per pull, including pulls made with free tickets.
- **User management** groups accounts under local player names. Reassign a player's accounts before
  removing that player. **Game account management** lets you change an alias or delete an account.
  Deleting an account also deletes its saved draws. Export a backup first.
- **Draw records** lets you search by item name, item ID or record ID, filter by banner or rarity,
  and sort by date or rarity. Choose **All accounts** or a specific UID to change the scope of
  both records and charts.

## Reading the charts

**Charts → Event 5-star history** shows the number of pulls between 5-stars. A leading **≥**
marks a partial interval. Choose a banner period by version, featured items and dates, or check
**Losses only**. Filters change the visible rows. The calculation still uses the full history
across periods for each account and pity group.

The **estimated 5-star loss rate** is the number of off-banner results divided by the number of
non-guaranteed results with a known outcome. For example, a loss, a guaranteed featured pull
and a regular featured pull give **1 loss in 2 chances (50%)**. Guaranteed pulls and unknown
outcomes are excluded. The first visible 5-star in each group is assumed to be non-guaranteed,
so gaps in a file can affect the estimate.

- In Genshin, both character event banners share pity. Each uses its own featured list.
  Either featured weapon counts as a win. The records contain no personal target for a weapon
  or Chronicled Wish.
- In Star Rail, the Warp ID distinguishes simultaneous banners. Character, Light Cone and their
  collaboration banners have separate pity groups.

[Banner schedules and item tables](assets/banners/README.md) ship with the plugin. An update can
identify older records without changing the saved draws or their UIGF export.

## Storage and settings

DSH Host stores records, aliases and player assignments in the `gacha_hub` storage domain.
The plugin accepts archive requests only from the DSH owner. UIGF files include UIDs and timestamps.
Keep backups private. For a bug report, open **Logs** and review the diagnostic JSON before sharing
it. Logs are held in memory and reset when the plugin reloads.

Under **Plugins → Gacha Hub**, open the included Gacha Hub component to edit preferences.
Changes apply to the open panel.

| Setting        | Default    | Effect                                                                 |
| -------------- | ---------- | ---------------------------------------------------------------------- |
| `defaultPage`  | `overview` | Start on `overview`, `genshin` or `star-rail` until you choose a page. |
| `historyLimit` | `6`        | Show 1–50 entries per page in draw records and the 5-star timeline.    |

## Development

Use the [checkout steps](#from-a-checkout) through `pnpm install --frozen-lockfile`. Building and
testing require neither a DSH profile nor a decryption key.

```sh
pnpm run dev          # Vite Client updates and a TypeScript Host watcher
pnpm run check        # formatting, lint, types, Node tests and a production build
pnpm pack --dry-run   # rebuild and inspect the public package
```

The Host entry is `lib/index.js` and the Web entry is `lib/client.js`. Both are generated.
The package also exports `dsh-gacha-hub/mihoyo` for integrations. Online history requests need
the private adapter.

[Architecture](https://github.com/Altermoe/dsh-gacha-hub/blob/main/docs/ARCHITECTURE.md) ·
[Development guide in Chinese](https://github.com/Altermoe/dsh-gacha-hub/blob/main/docs/DEVELOPMENT.zh.md) ·
[Release and dshmarket checklist](https://github.com/Altermoe/dsh-gacha-hub/tree/main/docs/market) ·
[Commit conventions](https://github.com/Altermoe/dsh-gacha-hub/blob/main/docs/COMMIT_CONVENTION.md)

## License and credits

Gacha Hub code is available under the [MIT license](LICENSE). See the
[TeyvatGuide notice](login/LICENSE.TeyvatGuide) for its attribution.
Game artwork and trademarks belong to their respective owners. See the credits for the
[game icons](assets/game-icons/README.md), [Genshin items](assets/draw-items/genshin/COPYRIGHT.md)
and [Star Rail items](assets/draw-items/star-rail/COPYRIGHT.md).

# 崩坏：星穹铁道五星跃迁排期

`star-rail.json` 首份快照覆盖 1.0 至 4.7，包括角色活动、光锥活动、角色联动和光锥联动跃迁。
从 [BWIKI 历史跃迁](https://wiki.biligame.com/sr/历史跃迁)和[版本新增内容](https://wiki.biligame.com/sr/版本新增内容)
取得开池版本号、阵容和时间，按开池日期与 `items.json` 中的中文名交叉匹配
[Star Rail Station 公开配置](https://starrailstation.com/api/v1/warp_config)中的卡池 ID 和五星 UP 物品 ID。
公开配置中的时间仅用于区分同一物品的多次复刻，统计边界以排期为准。

- `pools` 按 `gacha_type` 列出同一时段的 UP。`gachaIds` 将每个 `gacha_id` 映射到该池的单个 UP。
  例如[3.4 第二期](https://bbs.4399.cn/thread-view-tid-49845583)的流萤、镜流、刃各有独立 ID，
  即使[自选非 UP 名单](https://www.hoyolab.com/article/45275874)与同期阵容重叠，也能区分抽取目标。
  [4.7 的阿哈](https://www.hoyolab.com/article/47618004)覆盖两期复刻，分别记录各自的起止时间。
- 时间包含首尾。无时区的边界使用服务器当地时间。版本首期用更新日 UTC+8 06:00 作为匹配下界，
  覆盖[提前开服](https://www.3dmgame.com/news/202304/3867930.html)的记录。
  [4.2](https://www.hoyolab.com/article/44742273) 和 [4.5](https://www.hoyolab.com/article/46449452)
  在更新日凌晨结束的排期使用 UTC+8，以免跨服换版时重叠。
- [3.4](https://honkai-star-rail.fandom.com/wiki/Excalibur_Excelsior/2025-07-11) 和
  [4.4](https://www.hoyolab.com/article/45851903) 两批联动从各服开池日 12:00 起长期开放。
  跨版本时沿用开池版本号。快照仅收录至 4.7 活动跃迁截止时间 2026-12-22 15:00，联动实际结束时间待官方公布。

更新时先核对新版本公告和长期联动状态，更新 `items.json` 与 `scripts/sync-star-rail-banners.mjs`
的 `through`，再运行 `node scripts/sync-star-rail-banners.mjs`。脚本在找不到唯一对应的卡池或遗漏卡池时停止。
检查 Git 差异，尤其是跨版本的时区和并行复刻，再运行 `pnpm run check`。

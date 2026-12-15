# 五星活动池资源

- [原神](genshin.md)和[崩铁](star-rail.md)分别维护排期与来源。每条排期用字符串 `version` 标明开池版本，
  用精确到秒的 `start` 和 `end` 标明起止时刻。可选字段 `imageUrl` 预留给卡池主题图的 CDN 地址，当前不提供或加载图片。
  带 UTC 偏移的边界按绝对时间匹配，无偏移的边界按各服当地时间匹配。
  `pools` 以游戏原始卡池类型为键，值为该时段的五星 UP 物品 ID 列表。崩铁另用 `gachaIds` 标明每个跃迁池的 UP。
- `items.json` 以游戏和物品 ID 为键，保存可抽取五星的中英文名，供匹配和展示。数据来自 Project Yatta 的
  [原神角色](https://gi.yatta.moe/api/v2/chs/avatar?v=7.3)、[武器](https://gi.yatta.moe/api/v2/chs/weapon?v=7.3)、
  [崩铁角色](https://sr.yatta.moe/api/v2/cn/avatar?v=4.7)与[光锥](https://sr.yatta.moe/api/v2/cn/equipment?v=4.7)图鉴。
  物品名称和游戏内容归原权利人所有。即使新版图标尚未收录，也能按物品 ID 匹配排期。

## 更新

1. 在仓库中核对新版本公告，更新 `scripts/sync-banner-items.mjs` 的图鉴版本和崩铁同步脚本的排期截止时间。
   两款游戏的特殊时间、补录和长期池处理见各自来源说明。
2. 执行 `pnpm run banners:sync`，依次生成物品表和两个游戏的排期。联网只在运行维护脚本时需要，
   无需登录、账号信息或抽卡记录。
3. 核对变更，特别是同期开启的复刻、跨版本的时间和新增物品 ID。执行 `pnpm run check` 和
   `pnpm pack --dry-run`，确保排期校验和构建通过，包中保留数据与来源说明。

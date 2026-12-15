# 原神五星活动祈愿排期

`genshin.json` 从 [Snap.Metadata 的祈愿记录](https://github.com/DGP-Studio/Snap.Metadata/blob/2a835bc5a438480c8bb0b04902f01a9bdd070509/Genshin/CHS/GachaEvent.json)
提取开池版本号（`Version`）、活动起止时间、祈愿类型和五星 UP 物品 ID。首份快照覆盖 1.0 至 7.2，额外按
[7.3 第一期官方公告](https://www.hoyolab.com/article/47788145) 和
[更新维护预告](https://genshin.hoyoverse.com/zh-tw/news/detail/168312) 补至 2027-01-05。
新增物品 ID 来自 Yatta 的[角色](https://gi.yatta.moe/api/v2/en/avatar?v=7.3)和[武器](https://gi.yatta.moe/api/v2/en/weapon?v=7.3)目录。
各期的五星 UP 和双角色池顺序另与 [BWIKI 往期祈愿](https://wiki.biligame.com/ys/往期祈愿)交叉核对。

- 时间精确到秒，包含首尾。按服务器当地时间换池的边界不带时区，公告只列到结束分钟时包含这分钟的最后一秒。
  版本首期采用数据源标记的全球维护开始时刻作为匹配下界（UTC+8），便于匹配提前开服后的记录。
  [2.6 延期公告](https://genshin.hoyoverse.com/zh-tw/news/detail/21045)明确了全球统一的结束时间，也保留时区。
- `301` 与 `400` 各自记录对应的五星 UP，按[官方保底规则](https://support.hoyoverse.com/hc/en-us/articles/50333940684953-How-does-the-Wish-guarantee-system-work)
  共享保底。`302` 列出两把五星 UP 武器，无法从记录还原玩家的定轨选择。1.3 角色和武器换池时间不同，分别存储。
  集录祈愿的目标也由玩家指定，不列入这份排期。

在仓库根目录运行 `node scripts/sync-genshin-banners.mjs` 从上游更新。也可在命令末尾传入
`2a835bc5a438480c8bb0b04902f01a9bdd070509` 复现初始快照。更新时对照官方公告核对日期、
双角色池顺序和武器 ID，检查 Git 差异并运行 `pnpm run check`。上游收录 7.3 第一期后，脚本自动使用上游数据。

## Snap.Metadata 许可

```text
MIT License

Copyright (c) 2022 DGP Studio

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

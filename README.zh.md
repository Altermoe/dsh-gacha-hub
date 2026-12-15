# Gacha Hub 中文索引

[English · 主文档](README.md) · 简体中文

在 DeepSeek Harness（DSH）Web 右侧边栏管理《原神》祈愿与《崩坏：星穹铁道》跃迁记录。
可按玩家或 UID 查看抽数、卡池分布、五星出货间隔和小保底歪率。

**公开版通过 UIGF 文件读写记录，无需登录游戏。** 截图中的米游社登录、在线刷新和从客户端刷新功能
需要私有适配器。发布包不含该适配器，公开仓库内的副本已加密。

![使用示例数据展示两款游戏的抽数、月度趋势和资源折合](docs/preview-overview.png)

[原神活动池五星历程](docs/preview-charts.png) · [崩铁抽卡记录](docs/preview-history.png)

## 快速开始

首版计划为 **0.1.0**。源码安装需要 DSH Web `^0.3.0-rc.1`、Node.js 24.22.3 或更高版本和 pnpm 12.16.1。
将示例中的 `web` 换成你正在使用的 profile 名称。

```sh
dsh plugin --profile web add github:Altermoe/dsh-gacha-hub
```

源码安装会在本机构建。如 pnpm 提示需要许可，请先核对源码，仅允许提示中对应的包执行构建，再重试。
也可以[从本地仓库链接](README.md#from-a-checkout)。

1. 用 CLI 安装后重启 DSH 并刷新页面。打开会话，在右侧边栏的开始页或**更多工具**中选择 **Gacha Hub**。
2. 进入**原神**或**崩铁**，点击**导入**，选择 UIGF 4.0–4.2 JSON 文件。核对各 UID 的新增、重复和无效条数后确认。
   包含两款游戏的文件需分别导入，已有记录按 ID 去重。
3. 在**抽卡记录**中搜索物品或筛选卡池，在**图表**中查看五星历程。点击**导出**可按游戏备份所选账号的完整 UIGF v4.2 记录。

## 文档索引

| 想了解的内容                 | 入口                                                                                                                                                                                                                                                                      |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 安装方式、版本要求与构建许可 | [安装说明](README.md#installation)                                                                                                                                                                                                                                        |
| 导入预览、账号选择与完整备份 | [UIGF 文件读写](README.md#import-and-export) · [UIGF 规范](https://uigf.org/zh/standards/uigf.html)                                                                                                                                                                       |
| 玩家归属、别名与筛选         | [账号和记录](README.md#accounts-and-records)                                                                                                                                                                                                                              |
| 小保底歪率与跨期出货间隔     | [图表解读](README.md#reading-the-charts) · [中文计算规则](https://github.com/Altermoe/dsh-gacha-hub/blob/main/docs/ARCHITECTURE.md#排期匹配与歪率)                                                                                                                        |
| 排期覆盖范围与来源           | [原神](assets/banners/genshin.md) · [崩铁](assets/banners/star-rail.md) · [更新方法](assets/banners/README.md)                                                                                                                                                            |
| 数据保存、日志、默认页和分页 | [存储与设置](README.md#storage-and-settings)                                                                                                                                                                                                                              |
| 本地开发与协作               | [开发指南](https://github.com/Altermoe/dsh-gacha-hub/blob/main/docs/DEVELOPMENT.zh.md) · [架构说明](https://github.com/Altermoe/dsh-gacha-hub/blob/main/docs/ARCHITECTURE.md) · [提交规范](https://github.com/Altermoe/dsh-gacha-hub/blob/main/docs/COMMIT_CONVENTION.md) |
| 发版与市场收录               | [dshmarket 准备清单及双语条目](https://github.com/Altermoe/dsh-gacha-hub/tree/main/docs/market)                                                                                                                                                                           |
| 代码许可和美术资源           | [MIT](LICENSE) · [TeyvatGuide](login/LICENSE.TeyvatGuide) · [游戏图标](assets/game-icons/README.md) · [原神物品](assets/draw-items/genshin/COPYRIGHT.md) · [崩铁物品](assets/draw-items/star-rail/COPYRIGHT.md)                                                           |

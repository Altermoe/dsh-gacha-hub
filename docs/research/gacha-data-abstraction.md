# 抽卡数据抽象与 UIGF 接入调研

- 状态：待评审
- 日期：2026-11-23
- 范围：仅调研，不包含代码实现
- 结论：建议增加一层**薄的领域规范化层（canonical model）+ 协议编解码器（codec）**；UIGF 只作为边界协议，不作为内部模型或数据库 schema。

## 1. 问题

Gacha Hub 的定位是“抽卡 Hub”，但当前仓库只有无副作用的插件骨架。需要先回答两个架构问题：

1. 是否为抽卡数据再做一层抽象，以便接入不同游戏？
2. 米哈游系已有社区数据协议 UIGF，应该扩展 UIGF，还是在 UIGF 之上再包一层？

这里的“抽象”至少有三层含义，必须分开讨论：

- **交换格式**：文件/JSON 长什么样，例如 UIGF、SRGF、WWGF。
- **领域模型**：应用内部如何表达账号、卡池、抽取记录、物品、来源。
- **持久化模型**：数据库/存储里如何建表、如何去重、如何迁移。

UIGF 解决的是第一层。它不能自动解决第二、三层。

## 2. 结论摘要

1. **需要加一层，但只加一层薄的 canonical 层。** 统一“记录”的公共字段和来源信息；不统一各游戏的保底、概率、卡池排期规则。
2. **UIGF 放在边界。** 导入时由 `uigf@4.2` codec 解码为 canonical 记录；导出米哈游数据时仍输出纯 UIGF，保证互操作。
3. **不要扩展 UIGF 来塞其他游戏。** UIGF 没有标准扩展机制；加 `wuwa` 等键只会得到私有方言，其他消费者不会识别，也无法用于认证。
4. **不要做“通用抽卡引擎”。** 各游戏的保底、50/50、命定值、邦布池等规则差异大且随版本变化；规则应留在 per-game 模块，按版本参数化。
5. **互操作导出与完整备份分开。** 互操作文件只带标准字段；完整备份使用自有 envelope 或 zip，不污染 UIGF。

方案对比：

| 方案                                 | 判断     | 原因                                               |
| ------------------------------------ | -------- | -------------------------------------------------- |
| 直接把 UIGF 当内部模型/数据库 schema | 不推荐   | UIGF 是交换格式；外部版本断代会直接变成内部迁移    |
| 扩展 UIGF，增加其他游戏键            | 不推荐   | 没有标准扩展语义；其他消费者不识别，认证不覆盖     |
| 在 UIGF 外再套一个 JSON 壳           | 不够     | 只解决封装，不解决卡池、物品、时间语义差异         |
| canonical 记录 + 协议 codec          | **推荐** | 多一层映射，但边界清晰；新游戏只加 codec，不动核心 |
| 通用保底/概率引擎                    | 暂缓     | 规则差异大且持续变化，过度抽象风险最高             |

## 3. UIGF 的现状与边界

### 3.1 当前版本与结构

截至 2026-11，[UIGF v4.2](https://uigf.org/zh/standards/uigf.html) 是当前版本。顶层结构为：

```text
info
hk4e[]        # 原神
hkrpg[]       # 崩坏：星穹铁道
nap[]         # 绝区零
hk4e_ugc[]    # 千星奇域
```

每个游戏数组的元素包含 `uid`、`timezone`、`lang`、`list`。这看起来像“多游戏统一格式”，但实际上是**把几套不同的记录形状放进一个容器**，字段语义并没有统一：

- `gacha_type` 枚举因游戏而异：原神 `100/200/301/302/400/500`，星铁 `1/2/11/12/21/22`，绝区零 `1/2/3/5`。
- 原神多一个 `uigf_gacha_type`，把 `gacha_type=400` 归并到 `301/302` 才能计算保底。这是 UIGF 为保底分组引入的协议字段，见 [UIGF v2.4 说明](https://uigf.org/zh/standards/uigf-legacy-v2.4.html)。
- 千星奇域段使用 `item_name`、`op_gacha_type`、`schedule_id`，与 `hk4e` 的 `name`、`gacha_type` 不同。
- 原神记录没有 `gacha_id`；星铁和绝区零有。
- `item_id`、`count`、`rank_type`、`id` 都是字符串；`id` 最长 19 位数字，不能安全地用 JavaScript `number` 表示。
- `time` 是本地时间字符串（`YYYY-MM-DD HH:mm:ss`）加时区偏移，不是 UTC 时间戳。
- 规范没有定义 `list` 的排序、批次、保底状态、货币成本、卡池时间表；导入方不能假设文件顺序就是抽取顺序。
- UIGF v4.0 起与 v3.0 及更低版本、SRGF v1.0 **不向下兼容**，见 [UIGF v4.0 归档页](https://uigf.org/zh/standards/uigf-legacy-v4.0.html)。

### 3.2 认证与生态

- 对某款游戏声称支持 UIGF v4.0+，必须**同时实现导入和导出**，并链接到 UIGF-Org；只有导入或只有导出不符合认证要求。
- 合作项目登记的游戏范围目前是原神、星铁、绝区零（见 [UIGF-Org README](https://github.com/UIGF-org/UIGF-org.github.io/blob/main/README.md)）。
- UIGF-Org 按数据域拆分标准：抽卡是 UIGF，成就是 [UIAF](https://uigf.org/zh/standards/uiaf.html)，并没有做一个大一统的“米哈游数据模型”。
- [UIGF API](https://uigf.org/zh/api.html) 的物品字典目前只覆盖原神和星铁；绝区零、鸣潮需要另找目录源。

这些事实说明：UIGF 是优秀的**互操作边界**，但它的设计目标是“让不同应用交换抽卡记录”，不是“给所有游戏提供统一领域模型”。

## 4. 为什么不能直接拿 UIGF 当内部模型

1. **它是容器联合，不是规范化模型。** 即使只做米哈游系，`hk4e`、`hkrpg`、`nap`、`hk4e_ugc` 的记录形状也不同；统计、UI、存储仍然要按游戏分支。把分支放进 codec，比放进每个消费者好。
2. **它丢失了领域需要的信息。** 没有卡池名称/排期、没有保底状态、没有批次、没有抽取顺序保证；原神还没有 `gacha_id`。做保底分析时，这些都需要另建目录或推导。
3. **它把外部版本风险引入内部。** v4 对 v3/SRGF 是破坏性变更；v4.1 增加星铁卡池类型，v4.2 增加千星奇域。如果数据库存的是 UIGF DTO，每次标准升级都是一次内部迁移。
4. **多账号模型不同。** v3 是单个 `info.uid`；v4.2 是每个游戏一个数组，数组里可以有多账号。内部模型必须从第一天支持多账号，否则导入 v4.2 多账号文件会丢数据。
5. **它只覆盖米哈游系。** 当前 schema 与认证范围都只到米哈游系；拿它当 Hub 的核心模型，接第二个厂商时必然要改核心。

## 5. 为什么不建议扩展 UIGF

UIGF 没有定义扩展字段、命名空间或协商机制。可以在 JSON 中加 `"wuwa": [...]`，但：

- 其他 UIGF 消费者不会读取，也不会在导出时保留；
- schema 即使不拒绝未知键，也不代表语义被标准认可；
- 不能声称这是 UIGF，认证也不会覆盖；
- 如果 UIGF-Org 未来加入同名键，私有方言会与标准冲突。

除非目标是推动 UIGF-Org 把非米哈游游戏纳入标准（远超一个插件的范围），否则“扩展 UIGF”只会得到一个私有 fork。

可以借鉴 UIGF 的**信封形状**（`info` + 分游戏数组 + 扁平 `list`）设计自己的备份格式，但不要复用它的名字和语义。

## 6. 其他游戏的现实：比 UIGF 更碎片化

鸣潮是相对成熟的例子，但已经出现多种变体：

| 语义     | UIGF（原神）          | WWGF / 鸣潮社区格式                                               |
| -------- | --------------------- | ----------------------------------------------------------------- |
| 卡池类型 | `gacha_type` 数字枚举 | `gacha_type` 是本地化名称，如“角色活动唤取”                       |
| 物品 ID  | `item_id` 字符串      | `item_id` 字符串，或 `resourceId` 整数                            |
| 稀有度   | `rank_type` 字符串    | `rank_type` 字符串，或 `qualityLevel` 整数                        |
| 时间     | 本地时间 + `timezone` | 本地时间 + `region_time_zone`；部分变体 `export_timestamp` 是毫秒 |
| 版本字段 | `info.version`        | `wwgf_version`，或 `version`                                      |

具体可见：

- [Yunzai-Kuro-Plugin 的 WWGF 结构](https://deepwiki.com/TomyJan/Yunzai-Kuro-Plugin/3.4-gacha-records)：WWGF 使用 `info` + `list`，`gacha_type` 是本地化池名，`wwgf_version` 为 `v0.1b`；不同鸣潮工具变体还存在时间戳单位等差异。
- [WutheringWavesUID 的多格式模型](https://deepwiki.com/tyql688/WutheringWavesUID/7.2-gacha-data-models)：同一游戏存在 WWGF、Waves-Plugin、WWUIDGacha 几套字段名、单位、池名映射，导入时靠 `export_app` 和结构探测区分。
- [GachaHaven](https://www.gachahaven.com/wuthering/tools/convene-history)：官方 UIGF v4.2 没有列鸣潮，第三方工具仍然解析“非官方 UIGF”或 CSV。

其他游戏更分散：有的只有工具自定义 JSON/CSV，有的只有社区 API，有的甚至没有可导出的历史记录。因此，“统一记录”和“统一协议”必须分开：前者是内部模型，后者是每个游戏/社区各自的 codec。

## 7. 推荐架构

### 7.1 分层

```text
UI / tools
   │  只读 read model
   ▼
application        import / merge / export / analyze
   │
   ▼
domain             Account · PullRecord · PoolRef · ItemRef · Provenance
   ▲
   │  decode / encode
protocols          uigf@4.2 · uigf@3 · srgf@1 · wwgf@0.1b
   ▲
   │  池映射、保底规则、物品目录
games              hk4e · hkrpg · nap · wuwa
   │
   ▼
storage            canonical records + import batches + raw
```

推荐的目录边界（按 [ARCHITECTURE.md](../ARCHITECTURE.md) 的分层方向，但不必一次建全）：

```text
src/
├── domain/            # Account、PullRecord、PoolRef、ItemRef、Provenance
├── protocols/
│   ├── uigf/v4.ts     # detect / validate / decode / encode
│   ├── uigf/v3.ts
│   ├── srgf/v1.ts
│   └── wwgf/v0_1b.ts
├── games/
│   ├── hk4e/          # 池映射、保底规则、目录钩子
│   ├── hkrpg/
│   ├── nap/
│   └── wuwa/
├── application/       # 导入、合并、导出、统计编排
└── infrastructure/    # DSH storage、HTTP、credentials
```

### 7.2 Canonical 记录草案

目标是**最小可用**：只固化 UI、统计、去重真正需要的字段；游戏特有字段放在 `native`，不要为了“统一”而丢掉。

```ts
type GameId = 'hk4e' | 'hkrpg' | 'nap' | 'hk4e_ugc' | 'wuwa'

interface PullRecord {
  game: GameId
  accountId: string // 内部账号键：game + region + uid
  sourceId?: string // UIGF id / WWGF id，始终 string
  pool: {
    kind: string // 游戏内规范化池类型，如 'character-event'
    nativeType: string // 原始 gacha_type / cardPoolType
    pityGroup?: string // UIGF uigf_gacha_type 等
    bannerId?: string // gacha_id；原神通常没有
  }
  item: { id: string; rarity?: number; kind?: string }
  count: number
  time: { local: string; tzOffsetMinutes: number; instant?: string }
  order: number // 同一时间戳内的稳定顺序
  provenance: { codec: string; version: string; batchId: string }
  native?: Record<string, unknown> // 游戏特有字段，避免硬塞进公共模型
}
```

说明：

- `accountId` 是内部键，不直接等于 UID；账号表负责维护 `game + region + uid` 的唯一性。
- `sourceId` 可能缺失；缺失时用内容哈希 + 同时间戳序号兜底去重。
- `pool.kind` 是**游戏内**规范化枚举，不追求跨游戏等价；跨游戏统计先按 `game` 分组。
- `item.rarity` 归一为整数，但不同游戏的稀有度刻度可能不同，文档中需注明该游戏的刻度。
- `time.local` 保留原始字符串，`instant` 仅为可选的派生值；不能只存 UTC。
- `native` 是逃生舱，不是核心字段的垃圾袋；只有第二个消费者需要时才提升为公共字段。

### 7.3 Codec 契约

```ts
interface GachaCodec {
  id: string
  detect(doc: unknown): boolean
  decode(doc: unknown): {
    accounts: Account[]
    pulls: PullRecord[]
    warnings: Warning[]
  }
  encode?(input: ExportInput): unknown
}
```

边界规则：

- `domain` 不 import `protocols`；`protocols` 不做业务判断。
- codec 负责探测、schema 校验、字段映射、类型转换和警告；不负责保底计算。
- `games/` 放池类型映射、保底规则、物品目录；全部纯函数，按游戏版本化。
- `application` 编排导入、合并、导出、统计；`infrastructure` 接 DSH storage、HTTP、credentials。
- UI 和统计只读 canonical/read model，不接触 UIGF DTO。
- 未知游戏段/未知卡池保留原始数据并警告，不要整体拒绝一个文件。

### 7.4 存储与去重

建议三张逻辑表：

| 表               | 作用                                                 |
| ---------------- | ---------------------------------------------------- |
| `accounts`       | `game + region + uid` 唯一键、显示名、时区、可选区服 |
| `pulls`          | canonical 记录；`native_json` 保存游戏特有字段       |
| `import_batches` | 原始 JSON、checksum、codec/version、导入时间、警告   |

关键约束：

- 去重键：`(game, account_id, source_id)`；没有 `source_id` 时用内容哈希 + 同时间戳序号。
- `source_id` 以 TEXT 存储；禁止把 19 位 ID 解析为 `number`。
- `time.local` + `tz_offset_minutes` + 可选 `instant` 同时保存，保证可回写。
- 原始导入文件保留在 `import_batches`，便于重放、审计和协议升级后的重新解码。
- DSH 侧优先使用 `ctx.storageDomain` 做带 schema 版本的类型化持久化；不要为此新增 Session 事件，也不要直接写用户 profile。具体 API 以 `engines.dsh` 对应运行时为准。

### 7.5 导出策略

导出分为两种模式，不要混在一起：

1. **互操作导出**
   - 米哈游：输出纯 UIGF v4.2，导出前做 JSON Schema 校验。
   - 鸣潮：输出纯 WWGF 或目标工具认可的格式；是否支持导出取决于目标工具，不强行套 UIGF。
   - 只带标准字段；不添加私有扩展。

2. **完整备份**
   - 自有 envelope（例如 `gacha-hub/1`）或 zip + manifest。
   - 内含 canonical 数据、原始文件和导入批次信息；不指望其他应用读取。
   - 如果必须单文件，可以让 envelope 内嵌一个合法的 `uigf` 子树，但明确它是备份格式，不是 UIGF。

若要声称支持 UIGF，按游戏同时提供导入和导出，并在应用内链接 uigf.org；只做导入时，文案应写“支持导入 UIGF v4.2”，不要写“支持 UIGF”。

## 8. 落地顺序

1. **写 ADR/边界文档**：确认 canonical 是内部唯一写模型，UIGF 只做 codec；确认互操作导出与完整备份分离。
2. **收集 golden fixtures**：UIGF v4.2 四个游戏段、v3.0、SRGF v1.0、WWGF/WWUID 变体；覆盖多账号、空列表、未知卡池、19 位 ID。
3. **实现最小 canonical v1 + UIGF v4.2 codec**：先跑通米哈游的导入/导出、schema 校验、去重、多账号。
4. **接 DSH storage domain**：accounts/pulls/import_batches，做 schema 版本与迁移；不要先做 UI。
5. **加游戏模块**：池类型映射 → 统计 → 保底规则；规则按游戏/版本参数化，不写死全局公式。
6. **确认第二个厂商再扩 codec**：鸣潮先做 WWGF 导入；导出是否支持取决于目标工具。

**决策门槛**：如果未来 6–12 个月只做米哈游、只做导入展示，可以暂缓完整 canonical 层，只写 UIGF codec + 一个最小 `PullRecord`；但不要把 UIGF DTO 直接当数据库 schema。等第二个协议出现再扩展，成本仍然可控。

## 9. 风险与易错点

- **19 位 `id` 精度**：`JSON.parse` 会丢失超过 `Number.MAX_SAFE_INTEGER` 的整数精度；导入时校验字符串，遇到不安全数字直接报错，或使用无损解析。
- **时间不要只存 UTC，也不要统一转 UTC+8**：保留原始 `local` 字符串、偏移和可选 `instant`；否则无法原样回写，全球服玩家还会看到偏移。
- **不要相信 UIGF `list` 的顺序**：保底分析按 `(local time, sourceId)` 排序，同时间戳用 `order` 兜底，并标记歧义。
- **不要把 `name` 当身份**：`name` 随 `lang` 变化；`item_id` 才是身份。UIGF API 目前只提供原神/星铁的物品字典，绝区零/鸣潮需要另找目录源。
- **不要存 authkey**：抓取链接里的 authkey 是短时凭据，放 DSH credentials，不进 `PullRecord`、不进导出、不进日志。
- **UID + 完整抽卡历史是个人数据**：日志脱敏，导出时提示，错误信息不要带整条记录。
- **不要做“通用保底引擎”**：原神、星铁、绝区零、鸣潮的保底、50/50、命定值、邦布池规则都不同且随版本变化；`games/*/pity.ts` 按规则版本计算，派生结果可缓存但不可当事实源。
- **避免过度抽象**：不要为游戏建动态插件系统，不要提前统一概率/货币/卡池排期；先统一记录，再按需求扩展。

## 10. 待评审决策点

1. **未来 12 个月的游戏范围**：只做米哈游系，还是确定要接鸣潮/其他厂商？这决定 canonical 层现在做还是等第二个协议出现再做。
2. **产品能力**：只做导入、展示与归档，还是要做跨游戏统计、保底分析、多来源合并？后者需要 canonical 层和游戏规则模块。
3. **UIGF 认证**：是否以 UIGF-Org 合作项目为目标？如果是，需要为每个声称支持的游戏同时实现导入和导出。
4. **完整备份格式**：zip（每协议一个文件 + manifest）还是单文件自有 envelope？前者实现简单、互操作清晰；后者便携但需要自己维护 schema。
5. **依赖选择**：UIGF 校验用 JSON Schema 库（如 Ajv），还是手写 type guard？前者标准、但增加运行时依赖；后者轻量、但需要自己维护校验逻辑。

## 11. 参考资料

- [UIGF v4.2 标准](https://uigf.org/zh/standards/uigf.html)
- [UIGF v4.0（破坏性变更说明）](https://uigf.org/zh/standards/uigf-legacy-v4.0.html)
- [SRGF v1.0（已废弃，仅作旧格式导入参考）](https://uigf.org/zh/standards/srgf.html)
- [UIGF v2.4（`uigf_gacha_type` 与保底分组）](https://uigf.org/zh/standards/uigf-legacy-v2.4.html)
- [UIGF-Org 合作项目要求（导入+导出、游戏范围）](https://github.com/UIGF-org/UIGF-org.github.io/blob/main/README.md)
- [UIAF（成就标准，UIGF-Org 的另一个数据域）](https://uigf.org/zh/standards/uiaf.html)
- [UIGF API（物品字典范围）](https://uigf.org/zh/api.html)
- [WWGF/鸣潮记录结构](https://deepwiki.com/TomyJan/Yunzai-Kuro-Plugin/3.4-gacha-records)
- [WutheringWavesUID 多格式模型](https://deepwiki.com/tyql688/WutheringWavesUID/7.2-gacha-data-models)
- [GachaHaven：UIGF 官方未列鸣潮](https://www.gachahaven.com/wuthering/tools/convene-history)
- [TeyvatGuide 的 UIGF 版本分支实现](https://deepwiki.com/BTMuli/TeyvatGuide/9.2-uigf-standard-implementation)

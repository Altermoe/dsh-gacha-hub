# 架构说明

## 当前边界

Gacha Hub 是一个独立的 DSH Host 插件 bundle。`cordis.patch.yml` 将插件行 `gacha-hub`
指向包入口。Host 入口 `src/index.ts` 定义侧栏默认页和历史条数的运行时配置。
Client 入口 `src/client/index.tsx` 注册右侧边栏入口、`sidebar.right.pane.tab` 内容和插件管理器的配置页。
配置页使用 DSH 提供的写入接口，示例记录、导入状态与账号变更均由 Client 管理。
面板采用数据优先布局：顶部紧凑操作栏集中玩家归属与同步、导入、导出、账号管理等全局操作，
这些操作的面板通过 DSH Modal 以弹窗打开，并复用 DSH 提供的弹窗交互；内容区只保留与抽卡记录
直接相关的筛选、指标与图表；当前页面由左侧导航的激活项标识。

## Hub 与游戏模块的职责

2026-11-23 采纳按游戏维护数据模型的方案，取代调研中的通用 `PullRecord` 草案。Hub 的公共
API 限于 UI 扩展点。某款游戏调整社区格式或卡池规则时，由该游戏模块适配。

- **Hub** 提供游戏入口、当前游戏的内容区，以及「导入」「导出」按钮和各自的扩展菜单。内容区
  可用 DSH Client 的 `keyed` Slot 按游戏标识切换视图，菜单可用 `list` Slot 展示当前游戏注册的操作。
- **游戏模块** 注册自己的页面和实际支持的操作，自行定义记录模型与存储结构，负责账号识别、
  文件读写、增量导入与去重、数据迁移，以及卡池统计和保底计算。

### 导入与导出

原神与崩坏：星穹铁道（崩铁）选用 UIGF 作为交换格式，两个模块可复用文件读写代码。鸣潮和
明日方舟：终末地分别按各自社区约定选择格式，由对应模块与目标工具验证互操作性。

导入和导出以玩家当前选择的游戏为范围。例如，一份 UIGF v4.2 文件同时含有原神的 `hk4e` 段和
崩铁的 `hkrpg` 段。从原神页导入时，原神模块只处理 `hk4e`，结果应显示本次新增的原神记录数，
并提示玩家可前往崩铁页导入同一文件。UIGF 允许应用按游戏选择读写的数据段。[UIGF v4.2 规范](https://uigf.org/zh/standards/uigf.html)

### 跨游戏统计

首版在同一面板中按游戏展示统计。具体功能需要比较同一指标时，再约定该指标的统计口径。
例如「各游戏本月抽数」需要约定按哪个时区划分自然月、一次十连如何计数。各游戏模块按此口径
返回汇总值，Hub 用这些数值绘图，抽卡明细由游戏模块管理。

总览指标、玩家与游戏账号的关联、导入预览和分阶段验收见 [UI/UX 开发计划](./UI_UX_PLAN.md)。

## 分层方向

`src/index.ts` 是 Host 组合根，后续配置和生命周期资源在此接入。接入游戏时，可在对应模块内按需拆分领域规则
（`domain`）、用例编排（`application`）和存储或外部接口适配（`infrastructure`）。
导入和导出按钮只触发对应的用例，文件解析与记录合并可以独立于界面测试。

核心规则应保持可独立测试，不依赖 DOM 或完整 DSH
Host。涉及随机抽取时，将随机源作为依赖注入，以便测试边界、保底和可重复性；不要在领域模块中散布
`Math.random()`。

## DSH 集成原则

- 以当前安装版本的运行时检查和源码为准，确认 Context、Service、Event 和 Client Slot API。
- 所有注册归属于插件 Context，卸载时必须释放。
- 会话事实以 DSH Session 日志为准；插件缓存应可重建。
- 需要 UI 时，新增 Client 入口、声明 `dsh.client`，通过 Slot 注册组件，并复用 Host 主题 token。
- 需要配置时，导出 Cordis `Config` schema，并在 `cordis.patch.yml` 仅声明安全默认值。
- 需要持久化时，先选定当前 DSH 支持的存储服务；不要直接写用户 profile 或创造不可重放的 Session 事件。

## 构建与发布

TypeScript 使用 NodeNext ESM 解析。`tsconfig.json` 检查源码、测试和提交配置，`tsconfig.build.json`
将 Host 入口和米游社请求服务编译到 `lib/`。Vite 将 Client 入口打包为 DSH ModuleLoader 可装载的
`lib/client.js`，React 与 DSH 平台模块（含弹窗所在的 `@deepseek-ai/dsh-client-ui-primitives`）由
DSH Web 提供。Vite dev 成功重建后更新链接下的 Client 产物，DSH 接手已打开页面上的插件替换。`package.json` 导出 Host、Client 和请求服务入口，以及插件 patch、语言和图标资源。

`lib/` 是生成物，不提交到 Git。打包前由 `prepack` 自动清理并重建；`files` 白名单控制发布内容。

## 质量保障

- Node.js 内置测试运行器 + tsx：执行 TypeScript 单元测试。
- TypeScript：严格类型检查和声明生成。
- Oxlint 检查 JavaScript、TypeScript 和 React 代码，Oxfmt 统一源码和文档格式。
- Husky 的 `pre-commit` 通过 lint-staged 格式化暂存文件，对暂存源码运行 Oxlint，并检查项目类型。
  `commit-msg` 校验提交格式。
- GitHub Actions：在干净环境执行安装、完整检查和打包清单检查。

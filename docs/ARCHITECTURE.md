# 架构说明

## 当前边界

Gacha Hub 是一个独立的 DSH Host 插件 bundle。`cordis.patch.yml` 将插件行 `gacha-hub`
指向包入口。Host 入口 `src/index.ts` 定义侧栏默认页和历史条数的运行时配置。
Client 入口 `src/client/index.tsx` 注册右侧边栏入口、`sidebar.right.pane.tab` 内容和插件管理器的配置页。
配置页使用 DSH 提供的写入接口。Host 通过 DSH 的 `connection.rpc` 提供 `/gacha-hub` 通道，
仅接受 owner 请求。档案由 `ctx.storageDomain` 的 `gacha_hub` 域负责，Client 读取档案并呈现统计。
导航和主内容区使用插件主题的分层背景。主内容区顶部提供账号选择、增量刷新、全量刷新、导入、导出和账号管理。
游戏页的账号选择器显示米游社头像、别名和完整 UID。总览显示用户筛选器，右侧按钮打开用户管理。导入、导出和两个管理面板通过 Radix Dialog 打开，
焦点陷阱、Esc 关闭与遮罩行为对齐 DSH。

游戏详情通过 Radix Tabs 切换抽卡记录和图表。两页共用游戏和账号范围。Client 对记录执行搜索、筛选、排序和分页，
使用 `historyLimit` 作为每页条数。图表按整个账号范围汇总抽数、五星抽数、卡池分布和小保底歪率。
五星历程沿用该分页设置，切池和「只看歪的记录」仅改变历程列表。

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

当前读入 UIGF 4.0–4.2，导出 v4.2。导入预览按 UID 显示新增、重复和无效记录数，确认后把所选
账号合并到 Host 存档。原始记录 ID 始终按字符串比较。记录时间规范化为 UTC，导出时恢复为档案
时区对应的当地时间。

导入和导出以玩家当前选择的游戏为范围。例如，一份 UIGF v4.2 文件同时含有原神的 `hk4e` 段和
崩铁的 `hkrpg` 段。从原神页导入时，原神模块只处理 `hk4e`，结果应显示本次新增的原神记录数，
并提示玩家可前往崩铁页导入同一文件。UIGF 允许应用按游戏选择读写的数据段。[UIGF v4.2 规范](https://uigf.org/zh/standards/uigf.html)

### 排期匹配与歪率

[`assets/banners/`](../assets/banners/README.md) 按游戏保存活动时间、原始池号和五星 UP 的物品 ID，
另存五星中英文名称。Vite 将 JSON 内联到 Client，运行时离线读取。`src/client/items.ts` 复用图标名称索引，
缺少物品 ID 时按本地化名称匹配。UIGF 缺少星级时，`getDraws` 只在展示副本里补充能确认的五星。
排期、当期 UP 和判定结果均由 Client 查询或派生，存档、RPC 和导出格式保持不变。

`src/client/banners.ts` 按原始池号和 UTC 抽取时间匹配排期。带时区的边界代表全球同一时刻，
其他边界以服务器当地时间为准。根据 UID 识别美服（UTC−5）、欧服（UTC+1）、国服及其他亚洲服务器（UTC+8），
无法识别时回退到档案时区。原神 `301` 和 `400` 分别查找 UP，统计时共用保底组。崩铁按 `gacha_id`
核对具体的活动跃迁，ID 与时间、类型冲突或出现多个候选时保留未知状态。

`src/client/chart-stats.ts` 将记录按时间和原始长整数 ID 从旧到新排列，按账号和保底组分别计算。
初始按小保底估算，五星非当期 UP 记为歪，歪后的下一次五星 UP 记为大保底。大保底后恢复小保底。
无法确认的五星会中断保底推断，下一次 UP 可确认命中但无法区分大小保底。星级与物品均无法识别时，
出货间隔也从下一条记录重新计数。首段及中断后的间隔用下界表示。连续歪或超过保底上限的间隔标为未知。
歪率只统计可判定的小保底。

原神武器池以两把 UP 为目标，捕获明光按实际出货统计，集录祈愿缺少个人目标，无法判断。
崩铁活动和联动的角色、光锥各有独立保底组。参考[原神保底规则](https://support.hoyoverse.com/hc/en-us/articles/50333940684953-How-does-the-Wish-guarantee-system-work)、
[捕获明光](https://www.hoyolab.com/article/32168979)、[集录祈愿](https://genshin.hoyoverse.com/en/news/detail/122695)、
[崩铁保底规则](https://support.hoyoverse.com/hc/en-us/articles/50913710696217-How-does-the-pity-system-work-for-different-banners-and-reruns)和[联动公告](https://www.hoyoverse.com/en-us/news/165197)。

### 用户、游戏账户与归属

「用户」是用来在总览聚合统计的本地档案。总览可看全部用户、指定用户或有待分配的账户。「游戏账户」按游戏和完整 UID 识别。
每个游戏账户的「归属」指向一个用户或处于未归属状态。用户管理跨游戏显示账户，可添加、重命名用户和调整归属。
移除用户前需要先分配其账户。内置用户「我」保留为空字符串，旧档案中的具名归属作为原用户 ID 继续使用。
`gacha_hub` 的 v2 存储域兼容 v1 账号记录，新增独立的 `users` 表。用户重命名保留 ID，调整归属保留账户的抽卡记录和凭证。
登录或导入新账户时可选择归属，已有账户沿用保存的归属。

### 游戏账户管理与刷新

账号管理器按游戏列出当前范围内的账号。卡片显示米游社头像、别名和完整 UID，可就地编辑别名。列表末尾的
「添加账号」卡片提供米游社扫码、短信验证码和 Cookie 登录。原神和崩铁页面发起的登录只列出当前游戏的角色，总览可选择两款游戏的
角色。Host 以短期流程 ID 管理三种方式，RPC 仅接受 owner 请求，返回二维码、挑战、登录状态或已验证的
国服角色。用户确认保存后，Host 在 DSH 的 `credentials` 服务按认证提供方和米游社账号 ID 保存一份授权，
其中包括登录凭证及已验证的游戏角色。游戏通过提供方映射共享登录。另一个游戏页面可以用已有授权查询并选择角色。
通过扫码、验证码或 Cookie 登录已有角色时，Host 更新米游社凭证和角色列表，保留该角色的本地档案。
角色档案以游戏和完整 UID 为键，UIGF 和档案 RPC 只包含业务数据。

打开账号管理器时，Client 优先使用一分钟内的凭证状态。点击状态可立即重新检测。检测失败时可选择认证方式，
Host 核对登录返回的游戏和 UID 后才更新凭证。账号管理器和主内容区的账号选择器共用头像，只有未命中绑定时才通过
`account-avatars` RPC 查询公开资料。账号卡片上的「刷新信息」立即重新查询头像，并尝试更新同一 URL 的图片内容。
暂时无法确认头像时保留已有绑定。删除确认后，Host 移除对应游戏角色的本地档案及抽卡记录，Client 清除其头像绑定，
共享登录可继续用于同一米游社账号绑定的角色。

头像绑定以游戏和完整 UID 为键，在同源 `localStorage` 中使用带 `version` 和 `checkedAt` 的独立记录。
有头像的绑定沿用到主动刷新或重新登录，确认无头像的绑定十分钟后可重新查询。图片按 URL 去重，在 OPFS 的
`dsh-gacha-hub/images-v1` 目录中保存，单张上限为 2 MiB，最多保留 64 张。浏览器不支持 OPFS、存储受限或
图片服务器拒绝 CORS 时，仍可用原始地址显示头像。登录二维码和验证码资源随登录流程使用。

绑定格式和图片格式分别版本化。兼容升级沿用原格式，新增格式时先读取旧版记录，再按新格式写入，旧版 Client
遇到更高版本的绑定记录时保留该记录。头像缓存可由公开资料重建，凭证、抽卡档案和 UIGF 的存储各自独立。

刷新按钮的主操作按游戏和 UID 查找米游社授权，向游戏服务申请该角色的临时历史访问权限。两个按钮的下拉菜单提供「从客户端刷新」，
分别按增量和全量范围读取。Host 从原神或崩铁的抽卡历史缓存取得临时访问权限，并向游戏服务核对所选 UID。
游戏目录可由游戏日志定位，也可在确认刷新时填写。缓存授权只在 Host 的刷新任务中使用。

两种来源都按卡池从最新页向前读取，
增量遇到该卡池上次成功查询的最新记录 ID 即结束该池。仅有导入历史的卡池采用本地最新记录 ID，全量读到空页。每页都核对角色 UID 和游标。
抽卡授权和分页请求在同一进程共用限速队列，最多每秒启动一次请求。服务端限流时，队列遵守冷却时间并有限重试。
各池成功后，刷新与 UIGF 导入、账号编辑共用写入队列，按最新档案去重并更新成功时间。
DSH 通过独立的 Cordis 作用域提供凭证服务。卸载它会取消依赖米游社凭证的请求。客户端刷新沿用 Host 作用域。

刷新请求由面板持有。关闭弹窗后，对应的工具栏按钮显示进行中，可再次打开进度。面板通过
`refresh-progress` RPC 按请求 ID 读取授权、卡池分页和保存阶段。手动取消在进入保存前中断请求，已读取的部分记录不会写入档案。
进度只保存在当前 Host 实例的运行中任务里，刷新结束后清理。

本地链接开发时，Client 和 Host 分别热更新。新版 Client 连接尚未提供登录接口的旧版 Host 时，账号管理器
保留账号编辑，并提示重新加载 Gacha Hub 的 Host 组件。刷新启动前会检查进度接口，并在接口缺失时给出同样的提示。

`src/login.ts` 声明登录流程契约。`login/private/` 的登录、客户端缓存读取、抽卡请求实现和对应测试由 git-crypt 在 Git 索引和历史中加密，
解锁后的工作树保留明文。`src/host/login-provider.ts` 直接从已解锁的 checkout 加载适配器，密钥由 Git 工具
使用。公开包、Client bundle 和源映射均排除该目录。公开构建、打包和测试可在锁定的 checkout 中运行。

### 诊断日志

侧边栏底部的「日志」打开诊断面板。复现问题后可刷新列表，复制 JSON 提供给 AI。`/gacha-hub` 的
`diagnostic-log` RPC 只接受 owner 请求，读取日志在档案服务打开失败时仍可用。

`src/host/operations.ts` 为每个业务 RPC 定义操作句柄，集中声明输入校验、执行逻辑和诊断所需的固定枚举字段。
Host 为每次调用记录操作名、开始时间、耗时和结果，上游 HTTP 请求使用同一个 `operationId` 关联到调用。
每次 HTTP 尝试独立记录方法、接口标识、可用的 HTTP 状态码和业务返回码。登录、刷新和 UIGF 操作共用这条追踪链路。

诊断日志按开始顺序保留最近 100 次操作和 400 次请求，存放在当前 Host 插件实例的内存中，重新加载插件后从空日志开始。
记录字段限于诊断元数据，过滤账号 UID、凭证、文件内容、请求 URL、请求与响应正文以及原始异常文本。

### 跨游戏统计

首版在同一面板中按游戏展示统计。具体功能需要比较同一指标时，再约定该指标的统计口径。
例如「各游戏本月抽数」需要约定按哪个时区划分自然月、一次十连如何计数。各游戏模块按此口径
返回汇总值，Hub 用这些数值绘图，抽卡明细由游戏模块管理。

总览指标、玩家与游戏账号的关联、导入预览和分阶段验收见 [UI/UX 开发计划](./UI_UX_PLAN.md)。

## 分层方向

`src/index.ts` 是 Host 组合根，等待 Web 传输和存储服务就绪后注册 RPC，并在卸载时取消请求和关闭档案。接入游戏时，可在对应模块内按需拆分领域规则
（`domain`）、用例编排（`application`）和存储或外部接口适配（`infrastructure`）。
导入和导出按钮只触发对应的用例，文件解析与记录合并可以独立于界面测试。

核心规则应保持可独立测试，不依赖 DOM 或完整 DSH
Host。涉及随机抽取时，将随机源作为依赖注入，以便测试边界、保底和可重复性；不要在领域模块中散布
`Math.random()`。

## DSH 集成原则

- 以当前安装版本的运行时检查和源码为准，确认 Context、Service、Event 和 Client Slot API。
- 所有注册归属于插件 Context，卸载时必须释放。
- 会话事实以 DSH Session 日志为准；插件缓存应可重建。
- 需要 UI 时，新增 Client 入口、声明 `dsh.client`，通过 Slot 注册组件，并复用插件的主题与控件。
- 不 import 任何 Harness Client 包。控件用 Radix 原语自行组合，行为（对话框焦点与 Escape、
  下拉菜单键盘操作、复选框语义）与宿主一致。
- 需要配置时，导出 Cordis `Config` schema，并在 `cordis.patch.yml` 仅声明安全默认值。
- 需要持久化时，先选定当前 DSH 支持的存储服务；不要直接写用户 profile 或创造不可重放的 Session 事件。

## 界面技术方案

2026-11-25 起，面板视觉采用「UnoCSS 工具类 + Radix 原语」的扁平圆角方案，替代原先 987 行的
手写 `panel.css`。目标是让插件在 DSH 内看起来像宿主的一部分，同时不依赖宿主 Client 包的内部实现。

- **主题**：`src/client/styles/theme.css` 在每个 `.gh-scope` 上定义插件自有的 `--gh-*` token。
  DSH 在文档根设置标准 `color-scheme`，插件用 CSS `light-dark()` 读取当前模式。主操作和导航、筛选的选中态共用
  DSH 的中性主色（浅色 `#0f1115`，深色 `#f9fafb`）。成功、警告、错误使用状态色，图表和图例单独按游戏区分灰阶。
- **工具类**：`uno.config.ts` 用 `preset-wind4` 将语义工具类映射到上述 token，并以 `gh-*` shortcuts 组合控件样式。
  控件到面板按用途选用 4、8、12、16、20、28px 圆角。支持 `corner-shape` 的浏览器使用 DSH 的平滑曲线，头像与圆点保留正圆。
- **原语**：对话框、下拉菜单、单选列表、复选框和 tooltip 来自 Radix UI。插件不 import
  `@deepseek-ai/dsh-client-ui-primitives` 等 Harness Client 包，避免宿主内部改动直接击穿面板。
- **CSS 边界**：面板、配置页和挂到 body 的 Radix 浮层各自带有 `.gh-scope`。`src/client/styles/base.css`
  管理作用域内的浏览器默认样式、焦点环与浮层动画。UnoCSS 在
  `:root/:host` 上生成的主题变量会在注入前改绑到 `.gh-scope`，避免 `--spacing`、`--text-*-fontSize`
  这类通用变量泄漏给宿主或其他插件。样式在 `apply()` 中注入一次，插件卸载时移除；不放宽全局
  reset，也不改宿主 DOM。
- **构建产物**：Client 入口把样式作为字符串内联进 `lib/client.js`；Vite 只 external `react`、
  `react/jsx-runtime`、`react-dom`（均在 DSH 平台模块表内，devDependencies 固定为 React 19.3.1
  与宿主一致），其余依赖打进插件 bundle。`tests/client-build.test.ts` 校验 external 清单与样式内联，
  `tests/client-styles.test.ts` 校验主题变量作用域和「不 import Harness Client 包」。

## 构建与发布

TypeScript 使用 NodeNext ESM 解析。`tsconfig.json` 检查源码、测试和提交配置，`tsconfig.build.json`
将 Host 入口和米游社请求服务编译到 `lib/`。Vite 将 Client 入口打包为 DSH ModuleLoader 可装载的
`lib/client.js`，React 与 `react-dom` 由 DSH Web 的平台模块表提供，Radix 原语按需打进插件自己的
Client 产物。Vite dev 成功重建后更新链接下的 Client 产物，DSH 接手已打开页面上的插件替换。`package.json` 导出 Host、Client 和请求服务入口，以及插件 patch、语言和图标资源。

`lib/` 是生成物，不提交到 Git。`prepack` 在临时目录构建后原地更新 `lib/` 并移除过期产物，保留 DSH Host
对目录和现有文件的监听。`files` 白名单控制发布内容。

## 质量保障

- Node.js 内置测试运行器 + tsx：执行 TypeScript 单元测试。
- TypeScript：严格类型检查和声明生成。
- Oxlint 检查 JavaScript、TypeScript 和 React 代码，Oxfmt 统一源码和文档格式。
- Husky 的 `pre-commit` 通过 lint-staged 格式化暂存文件，对暂存源码运行 Oxlint，并检查项目类型。
  `commit-msg` 校验提交格式。
- GitHub Actions：在干净环境执行安装、完整检查和打包清单检查。

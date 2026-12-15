# Gacha Hub

一个聚合的抽卡二游可视化统计面板，以 DeepSeek Harness（DSH）插件的形式运行。

Gacha Hub 在 DSH Web 右侧面板管理原神和崩坏：星穹铁道（崩铁）的抽卡历史，支持导入和导出
UIGF 文件。抽卡记录、账号别名和玩家归属由 DSH Host 保存，重新打开面板后仍可查看。

## 项目目标

把分散在多款二次元抽卡游戏、多个账号中的抽卡记录聚合到同一个 DSH 面板，用可视化统计呈现抽取
历史、稀有度与出货分布、时间趋势和保底进度。具体目标：

- **聚合**：在同一面板中按游戏管理多个账号、增量导入记录，并按具体指标对比数据。
- **可视化**：把原始记录转化为直观的图表与指标，让玩家不必手工整理就能看清自己的抽卡情况。
- **可扩展**：各游戏模块向 Hub 注册页面和导入、导出操作，自行维护记录格式、存储和抽卡规则。

游戏模块与 Hub 的职责、导入导出策略和跨游戏统计的边界见[架构说明](docs/ARCHITECTURE.md)。

## 环境要求

- Node.js 24.22.3 或更高版本
- pnpm 12.16.1（见 `packageManager` 字段）
- DSH `^0.3.0-rc.1`

## 快速开始

```bash
pnpm install
pnpm run check
```

`pnpm install` 会通过 Husky 安装本地 Git hooks。`pnpm run check`
依次运行 Oxfmt 格式检查、Oxlint 静态检查、TypeScript 类型检查、单元测试和构建。

| 命令                           | 用途                                                 |
| ------------------------------ | ---------------------------------------------------- |
| `pnpm run build`               | 生成 `lib/index.js` 和 `lib/client.js`               |
| `pnpm run dev`                 | 启动 Vite dev 并监听 Host 源码，供本地链接热更新     |
| `pnpm run test`                | 使用 Node.js 内置测试运行器执行 `tests/**/*.test.ts` |
| `pnpm run test:coverage`       | 执行测试并输出覆盖率                                 |
| `pnpm run typecheck`           | 检查源码、测试和提交配置的类型                       |
| `pnpm run lint`                | 使用 Oxlint 检查源码                                 |
| `pnpm run format`              | 使用 Oxfmt 格式化工作区文件                          |
| `pnpm run format:check`        | 检查格式，不修改文件                                 |
| `pnpm run banners:sync`        | 联网更新本地五星物品表和两款游戏的卡池排期           |
| `pnpm run check`               | 提交前完整验证                                       |
| `pnpm commit <type> <subject>` | 用传统类型生成 Gitmoji 提交                          |

## 目录结构

```text
.
├── .github/workflows/     # 持续集成
├── .husky/                # 提交前检查与提交信息校验
├── .vscode/               # 推荐的编辑器设置
├── assets/                # 游戏图标、抽卡图标、卡池排期和来源说明
├── docs/                  # 架构和提交规范
├── locale/                # 插件元数据和面板的中英文文案
├── scripts/               # 本地开发辅助脚本
├── src/                   # Host 存档与文件处理、Client 面板
├── tests/                 # Node.js 单元测试
├── commitlint.config.ts   # Gitmoji + Conventional Commits 校验
├── cordis.patch.yml       # DSH 插件装载声明
├── icon.svg               # 原创插件图标
├── package.json           # 包导出、DSH bundle 和开发脚本
├── tsconfig.build.json    # 发布构建配置
├── uno.config.ts          # UnoCSS 主题映射与 gh-* 组件 shortcuts
├── vite.config.mjs        # Client 构建和本地链接热更新
└── tsconfig.json          # 源码与测试的严格类型检查
```

## 插件开发约定

- `src/index.ts` 导出 Host 入口及配置 schema。`src/client/index.tsx` 通过插件 `Context` 注册面板。
- 优先使用 DSH 已提供的服务、事件和扩展点，不直接修改 DSH 安装目录或用户 profile。
- 新增运行时代码时，同步更新 `package.json` 的 `files` 和 `exports`；新增 UI 时再声明 `dsh.client`。
- 用户可见文本放入 `locale/`，不要硬编码到运行时逻辑中。
- 面板样式使用 UnoCSS（`preset-wind4`）和 Radix UI。`src/client/styles/theme.css` 集中定义插件的
  `--gh-*` 颜色、圆角、阴影与动效，依据文档的 `color-scheme` 自动切换明暗。调整控件外观时，在
  `uno.config.ts` 的 `gh-*` shortcuts 中使用对应的语义工具类。
- 不要 import 任何 Harness Client 包（例如 `@deepseek-ai/dsh-client-ui-primitives`）；控件行为由
  Radix 原语提供，并保持与 DSH 一致的外观、焦点环、键盘操作和 Escape 关闭行为。
- 对外行为需要测试；纯函数优先于依赖完整 Host 的测试。
- 不把密钥、令牌或个人数据写入仓库、日志、测试快照或提交信息。

## 安装到 DSH

先在 WSL 中运行 `pnpm run build`。在 DSH Web 的**插件 → 添加插件**中输入此仓库的绝对路径，
安装并启用 Gacha Hub。也可以从仓库目录通过 CLI 链接本地 bundle。

```bash
dsh plugin --profile web add "link:$PWD"
```

打开一个会话，展开右侧边栏，在开始页或**更多工具**中选择 **Gacha Hub**。

1. 从左侧进入**原神**或**崩铁**，点击**导入**，打开 UIGF 4.0–4.2 JSON 文件并确认要写入的 UID。
   导入时按原始记录 ID 去重。**导出**按所选账号下载完整的 UIGF v4.2 历史。[UIGF 规范](https://uigf.org/zh/standards/uigf.html)
2. 在**账号管理器**查看米游社头像和凭证状态，点击编辑按钮修改别名，留空时显示 UID。点击状态可重新检测凭证。
   删除前需确认移除对应账号的本地档案和抽卡记录。列表末尾的**添加账号**卡片提供米游社扫码、短信验证码和
   Cookie 登录。任选一款游戏登录并保存国服角色后，在另一款游戏的同一菜单中
   选择**使用已登录的米游社账号**即可添加已绑定角色。已有档案的 UID 与授权角色匹配时，可直接刷新。
   Cookie 登录需要 `stoken`、`mid` 和账号 ID。旧版只保存角色档案，升级后首次在线刷新需要登录一次。
3. 点击**增量刷新**或**全量刷新**，选定角色并确认。也可以打开任一按钮的下拉菜单，选择**从客户端刷新**，
   使用该按钮对应的刷新范围。增量按卡池从最新一页读到上次同步的位置，只有导入记录时以本地最近一抽为准，
   首次同步会获取全部可查记录。全量遍历游戏服务仍提供的历史，保留此前从 UIGF 导入的旧记录。
   刷新窗口显示已完成的卡池数、正在读取的卡池和页码。关闭窗口后，刷新继续运行，对应的刷新按钮会显示进行中，
   点击可重新查看进度。保存前可通过窗口内的**取消刷新**停止任务。成功后面板会显示新增和重复抽数。
4. 在游戏页切换**抽卡记录**和**图表**。抽卡记录显示已收录的图标（原神角色与武器、崩铁角色与光锥；
   记录缺少物品 ID 时按本地化物品名称匹配），原神武器在没有专属图标时按武器类型显示兜底图标；
   支持按物品名称、物品 ID 或记录 ID 搜索，按卡池和星级筛选，按时间或星级排序。活动池记录会显示当期五星 UP。
   **图表**展示当前账号范围内的卡池占比、抽数、五星数和小保底歪率。「活动池五星历程」默认显示全部排期。
   可按版本号、当期 UP 和起止日期选择有五星记录的排期，也可同时勾选「只看歪的记录」。
   切换卡池会恢复全部排期。筛选只影响历程列表，出货间隔和保底仍按完整记录跨期计算。

从客户端刷新前，请在游戏里用对应账号打开一次抽卡历史。DSH Host 尝试通过游戏日志定位安装目录。也可以在刷新窗口填入
Host 可访问的游戏安装目录或游戏数据目录，WSL 中可填 Windows 盘符路径或 `/mnt/` 下的路径。

DSH Web 的 `connection`、`webServer` 和 `storageDomain` 服务为面板提供传输和存档。
米游社登录和刷新需要 DSH 的 `credentials` 服务。两种刷新来源都需要下文的已解锁适配器。

### 歪率怎么看

活动池抽到的五星不在该池当期 UP 列表内，记为「歪」。**小保底歪率 = 歪的次数 ÷（歪的次数 + 没歪的次数）**。
例如连续抽到非 UP、保底 UP、普通 UP，歪率为 1 ÷ 2 = 50%。各账号分别推算保底，再按卡池汇总次数。
每组首个可见五星按小保底估算，缺失的历史可能影响结果。大保底和无法判定的结果不参与计算，没有样本显示「—」。

- 原神两个角色活动池共享保底，按各自 UP 判断。武器池任一当期 UP 都算命中。记录中没有个人定轨选择，
  因此无法计算偏离指定武器或集录目标的比例。
- 崩铁按具体跃迁池 ID 区分同期 UP。角色、光锥、联动角色、联动光锥各自统计。两款游戏的常驻和新手池只参与抽数分布。

排期和物品表随插件离线提供，不写入档案或 UIGF。更换排期后，旧记录也会重新匹配。当前收录范围、数据来源和更新方法见
[原神排期](assets/banners/genshin.md)、[崩铁排期](assets/banners/star-rail.md)和[资源说明](assets/banners/README.md)。

### 热更新开发

本地链接安装后，DSH 实际加载的是本仓库的 `lib/`。改完源码后另开一个终端运行：

```bash
pnpm run dev
```

该脚本启动 Vite dev，同时用 `tsc --watch` 重建 Host 入口。只开发 Client 时，可单独运行
`pnpm exec vite dev`，在已经链接插件的 DSH Web 中查看面板。

- **Client 改动**：Vite 监听组件、样式、共享偏好和语言文件。成功重建后，Vite 更新 `lib/client.js`，
  DSH Client HMR 在已打开的页面替换这个插件。替换会重置面板内的 React 状态。
- **Host 改动**：profile 的 `hmr` 行需要监听本仓库的 `lib/`。未配置时，保存后可在**插件**页把该行关闭再开启，或用 `plugin_manager` 的 `set_plugin` 触发一次重组。

在 profile 的 `cordis.patch.yml`（`$DSH_PROFILE_DIR/cordis.patch.yml`）中加入下面片段，路径按本机
checkout 调整：

```yaml
- id: hmr
  config:
    root:
      - /absolute/path/to/dsh-gacha-hub/lib
```

通过 DSH Web 的**添加插件**安装会立即组装配置；用 CLI 安装后需重启 DSH。首次安装或重启后刷新一次
已打开的页面，让页面载入新的插件清单；此后 Client 改动走热替换。

### 运行时配置

插件使用 schema 默认值启动，无需设置环境变量。启用后，在**插件 → Gacha Hub → 包含的组件 → Gacha Hub**中
修改配置并保存。已打开的面板会收到更新。

| 字段           | 默认值     | 可选值和效果                                                               |
| -------------- | ---------- | -------------------------------------------------------------------------- |
| `defaultPage`  | `overview` | `overview`、`genshin` 或 `star-rail`。面板在手动选择页面之前使用这个设置。 |
| `historyLimit` | `6`        | `1` 到 `50` 的整数。控制游戏详情中抽卡记录的每页条数。                     |

## 米游社请求服务

`dsh-gacha-hub/mihoyo` 导出 `createMihoyoService`，保留扫码、角色查询和历史请求接口。
Host 通过私有适配器为选定的原神或崩铁国服角色获取临时抽卡授权。两款游戏和所有角色共用一个请求队列，
抽卡授权及分页请求的启动间隔至少一秒。遇到限流时遵守服务端指定的等待时间，每次请求最多重试两次。

### 加密登录与抽卡适配器

`login/private/` 由 git-crypt 管理。解锁后的工作树保留可直接编辑的 Node ESM 源码，`git add` 会将文件
加密后写入 Git 索引。公开包和未解锁的克隆可以使用 UIGF 导入、导出及账号编辑。要启用米游社登录和抽卡刷新，
让 DSH Host 链接已解锁的仓库。Host 启动时直接加载工作树中的适配器。

安装 [git-crypt](https://www.agwa.name/projects/git-crypt/)。从团队的密钥管理器取得本仓库的对称密钥，
在权限受限的临时文件中提供给 `git-crypt unlock`。解锁后可删除临时文件，正常编辑、测试和提交。

```bash
git-crypt unlock /absolute/path/to/temporary-key
pnpm run build
pnpm run typecheck:login-private
pnpm run test:login-private
git-crypt status -e
```

`pnpm run typecheck:login-private` 使用 TypeScript 严格模式检查已解锁的私有 `.mjs` 实现和测试中的 JSDoc 类型。

维护者可在已解锁的克隆中用 `git-crypt export-key` 将密钥导出到仓库外的权限受限临时文件，再放入团队
指定的密钥管理器。普通 GitHub Actions 检查直接验证 Git blob 的加密格式。需要测试私有适配器时，可让
受信的独立任务通过 [OIDC](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-cloud-providers) 从选定的密钥管理器临时取得密钥，解锁后运行私有测试。

适配器对接契约见 [`src/host/login-provider.ts`](src/host/login-provider.ts)，版权及许可见
[TeyvatGuide 的 MIT 许可](login/LICENSE.TeyvatGuide)。

## 提交规范

采用 [Gitmoji](https://gitmoji.dev/specification) 表达提交意图，并支持传统 Conventional
Commits 类型作为扩展。提交信息由 `commit-msg` hook 强制校验。

```text
🎉 chore: initialize plugin project
✨ feat(gacha): add draw history
🐛 fix: handle empty pool
:memo: docs: update architecture
```

传统类型也可以直接输入，但推荐显式 Gitmoji：

```text
feat: add draw history
chore(build): update toolchain
```

完整映射、全部官方 Gitmoji 和示例见 [提交规范](docs/COMMIT_CONVENTION.md)。

## 分支与协作

- 默认分支为 `main`。
- 功能开发使用短生命周期分支，保持提交原子化。
- 提交前运行 `pnpm run check`；不要以 `--no-verify` 绕过检查。
- AI 协作边界和验证要求见 [AGENTS.md](AGENTS.md)。

## 许可证

项目代码采用 [MIT](LICENSE) 许可。游戏图片的版权归其开发商所有，详见[导航图标资源说明](assets/game-icons/README.md)
及[原神抽卡图标版权声明](assets/draw-items/genshin/COPYRIGHT.md)。

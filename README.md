# Gacha Hub

一个聚合的抽卡二游可视化统计面板，以 DeepSeek Harness（DSH）插件的形式运行。

> **当前状态**：仓库仍处于脚手架阶段，只有无副作用的 Host 插件入口；抽卡记录导入、统计、界面和
> 持久化均未实现，也没有已验证的游戏支持列表。下文描述的是项目目标，不是现有功能。

## 项目目标

把分散在多款二次元抽卡游戏、多个账号中的抽卡记录聚合到同一个 DSH 面板，用可视化统计呈现抽取
历史、稀有度与出货分布、时间趋势和保底进度。具体目标：

- **聚合**：统一接入不同游戏的抽卡记录格式，支持多账号与增量导入，在同一面板中按游戏查看或
  对比数据。
- **可视化**：把原始记录转化为直观的图表与指标，让玩家不必手工整理就能看清自己的抽卡情况。
- **可扩展**：按游戏保留各自的卡池、概率和保底规则，只统一记录模型与展示层；接入新游戏或新
  数据来源时，只增加对应的编解码与规则模块。

实现顺序和模块边界见[架构说明](docs/ARCHITECTURE.md)。数据格式、多游戏接入和导出策略仍在
调研，尚未形成最终决策。

## 环境要求

- Node.js 24.22.3 或更高版本
- pnpm 11.28.5（见 `packageManager` 字段）
- DSH `^0.2.3-alpha.2`

## 快速开始

```bash
pnpm install
pnpm run check
```

`pnpm install` 会通过 Husky 安装本地 Git hooks。`pnpm run check`
依次执行格式检查、TypeScript 类型检查、单元测试和构建。

| 命令                           | 用途                                                 |
| ------------------------------ | ---------------------------------------------------- |
| `pnpm run build`               | 将 `src/` 编译到 `lib/`，生成声明文件和 source map   |
| `pnpm run test`                | 使用 Node.js 内置测试运行器执行 `tests/**/*.test.ts` |
| `pnpm run test:coverage`       | 执行测试并输出覆盖率                                 |
| `pnpm run typecheck`           | 检查源码、测试和提交配置的类型                       |
| `pnpm run format`              | 格式化工作区文件                                     |
| `pnpm run format:check`        | 检查格式，不修改文件                                 |
| `pnpm run check`               | 提交前完整验证                                       |
| `pnpm commit <type> <subject>` | 用传统类型生成 Gitmoji 提交                          |

## 目录结构

```text
.
├── .github/workflows/     # 持续集成
├── .husky/                # 提交前检查与提交信息校验
├── .vscode/               # 推荐的编辑器设置
├── docs/                  # 架构和提交规范
├── locale/                # DSH 插件管理器的中英文元数据
├── scripts/               # 本地开发辅助脚本
├── src/                   # Host 插件入口及后续领域代码
├── tests/                 # Node.js 单元测试
├── commitlint.config.ts   # Gitmoji + Conventional Commits 校验
├── cordis.patch.yml       # DSH 插件装载声明
├── icon.svg               # 原创插件图标
├── package.json           # 包导出、DSH bundle 和开发脚本
├── tsconfig.build.json    # 发布构建配置
└── tsconfig.json          # 源码与测试的严格类型检查
```

## 插件开发约定

- `src/index.ts` 导出 `apply(ctx, config)`；新增资源必须注册到插件 `Context` 的生命周期中。
- 优先使用 DSH 已提供的服务、事件和扩展点，不直接修改 DSH 安装目录或用户 profile。
- 新增运行时代码时，同步更新 `package.json` 的 `files` 和 `exports`；新增 UI 时再声明 `dsh.client`。
- 用户可见文本放入 `locale/`，不要硬编码到运行时逻辑中。
- 对外行为需要测试；纯函数优先于依赖完整 Host 的测试。
- 不把密钥、令牌或个人数据写入仓库、日志、测试快照或提交信息。

## 安装到 DSH

本次仅初始化项目，没有修改当前 DSH profile。构建后，在 DSH 的 **Plugins → Add plugin**
中选择本目录即可安装本地 bundle；安装和启用会改变当前 profile，请按需操作。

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

[MIT](LICENSE)

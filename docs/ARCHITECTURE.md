# 架构说明

## 当前边界

Gacha Hub 是一个独立的 DSH Host 插件 bundle。`cordis.patch.yml` 将插件行 `gacha-hub`
指向包入口，`src/index.ts` 是唯一的 Host 入口。当前 `apply()`
不注册服务、工具、事件或 UI，因此安装基础包不会提供实际抽卡能力。

## 分层方向

功能确定后，按职责逐步拆分，而不是一次性创建空模块：

```text
src/
├── index.ts          # 组合根：读取配置、注册生命周期资源
├── domain/           # 卡池、抽取、保底等纯业务规则（需要时创建）
├── application/      # 用例编排、输入校验和事务边界（需要时创建）
└── infrastructure/   # DSH 服务、存储和外部接口适配（需要时创建）
```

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
仅编译 `src/` 到 `lib/`。`package.json`
将包根导出到编译后的入口，同时导出插件 patch、语言和图标资源。

`lib/` 是生成物，不提交到 Git。打包前由 `prepack` 自动清理并重建；`files` 白名单控制发布内容。

## 质量保障

- Node.js 内置测试运行器 + tsx：执行 TypeScript 单元测试。
- TypeScript：严格类型检查和声明生成。
- Prettier + lint-staged：仅格式化暂存文件。
- Husky：`pre-commit` 检查暂存内容，`commit-msg` 校验提交格式。
- GitHub Actions：在干净环境执行安装、完整检查和打包清单检查。

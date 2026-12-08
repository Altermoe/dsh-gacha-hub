# AI 协作指南

本文件面向在本仓库工作的 AI 编码代理。先阅读 `README.md`、`docs/ARCHITECTURE.md` 和
`docs/COMMIT_CONVENTION.md`，再开始修改。

## 项目现状

- 这是独立版本的 DSH Host 插件 bundle，不是 DSH 主仓库的 workspace package。
- 当前提供 DSH Web 右侧面板、两款游戏的链接同步和 UIGF 文件读写，Host 入口注册 RPC 并管理档案。
- 运行入口为编译后的 `lib/index.js`，装载声明为 `cordis.patch.yml`。
- 目标 DSH 版本由 `package.json` 的 `engines.dsh` 声明；升级前核对实际运行版本和对应 API。

## 工作方式

1. 开发前确认 Git 基线。检查当前分支和工作区状态，并确认 `HEAD` 包含目标基线的最新提交。
   目标基线以用户指定为准，未指定时使用当前分支的上游。若 `HEAD` 落后于基线、与基线分叉，
   或无法确认基线，先说明情况并等待用户确认后再修改。
2. 先读相关源码、测试和配置，再做范围最小的修改；不要覆盖用户未提交的改动。
3. 将需求拆成可验证的小步骤。复杂任务维护任务清单，完成一项立即标记。
4. 使用仓库锁定的 pnpm 和依赖版本；不要无需求地引入框架、全局安装工具或切换包管理器。
5. 对 DSH
   API 不确定时，先查当前安装版本的文档、运行时检查接口或对应源码，不凭记忆编造服务、事件、Slot 或 Config。
6. 未经用户明确要求，不安装/启用插件、不修改 DSH profile、不推送远端、不创建定时任务。
7. 不执行破坏性 Git 操作，不提交 `.env`、凭据、缓存、构建产物或无关文件。

## 加密代码

- 增改 `login/private/` 前确认工作树已用 git-crypt 解锁。需要密钥时，使用已登录的 Infisical CLI，从自托管实例的
  `dsh-gacha-hub` 项目（slug `dsh-gacha-hub-m-r1z`）、`dev` 环境、根目录 `/` 读取
  `DSH_GACHA_HUB_GIT_CRYPT_KEY_B64`。具体命令查 CLI 帮助或 [Infisical 官方文档](https://infisical.com/docs/cli/overview)。
- 将 Base64 值解码后用于解锁。临时密钥文件应放在仓库外、限制权限并在使用后删除。严禁将密钥或其 Base64 值
  写入仓库、日志或聊天。提交前确认 Git 索引中的私有文件已加密。

## 代码约定

- 使用 TypeScript 严格模式、ESM 和显式 `.js` 相对导入后缀。
- 优先小型纯函数和清晰模块边界；避免提前抽象和无关重构。
- Cordis 资源通过 `ctx.effect()`、`ctx.on()` 等生命周期 API 注册，确保卸载可清理。
- 新增可选服务时使用声明式注入；不要假设所有 profile 都安装了某个服务。
- 不新增自定义 Session 事件类型；需要持久化时先确认当前 DSH 的存储 API。
- UI 必须作为 DSH Client slot 中的组件实现，使用插件自有的 `--gh-*` 主题 token 对齐 DSH 视觉；不要引入 iframe 或直接操作 Host
  DOM。样式采用 UnoCSS 工具类与 Radix 原语（见 `docs/ARCHITECTURE.md` 的界面技术方案），不要
  import Harness Client 包。
- 用户可见文案同步维护 `locale/en.json` 与 `locale/zh.json`。
- 修改包入口、运行资源或文档时，检查 `exports`、`files` 和 `dsh.bundle.patch` 是否仍完整。

## 测试与交付

- 行为变更必须添加或更新测试；优先使用 Node.js 内置测试运行器，不引入重复测试框架。
- 开发完成后必须运行 `pnpm run check`。若修改打包内容，再运行 `pnpm pack --dry-run` 检查文件清单。
  所有适用的门禁检查通过后，按 `docs/COMMIT_CONVENTION.md` 自动提交本次改动。
- 验证失败时先定位原因，不通过删除测试、放宽类型或跳过 hooks 来制造通过。
- 最终说明实际修改、执行过的验证、未验证的部分和提交哈希；不要夸大结果。
- 提交遵循 Gitmoji 规范，默认分支为 `main`；不要改写已发布历史。

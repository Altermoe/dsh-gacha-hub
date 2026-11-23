# 提交规范

本项目以 [Gitmoji 规范](https://gitmoji.dev/specification)
的 emoji/shortcode 表达提交意图，并扩展支持传统 Conventional Commits 类型。Commitlint 配置位于
`commitlint.config.ts`，官方 Gitmoji 列表来自锁定的 `gitmojis`
包，不维护一份容易过期的手工校验列表。

## 格式

推荐格式：

```text
<gitmoji> [type](scope)!: subject

[optional body]

[optional footer]
```

- `gitmoji`：官方 Unicode emoji 或 `:shortcode:`，必填。
- `type`：可选的传统类型，如 `feat`、`fix`、`chore`。
- `scope`：可选的影响范围，使用小写 kebab-case。
- `!`：可选的破坏性变更标记；必须在 footer 中写 `BREAKING CHANGE: ...`。
- `subject`：简短、明确的中文或英文说明，首行最多 100 字符。
- body 和 footer 与标题之间保留空行，每行最多 100 字符。

示例：

```text
🎉 chore: initialize plugin project
✨ feat(gacha): add draw history
🐛 fix(pool): reject empty pools
:memo: docs: document persistence boundaries
♻️ refactor!: separate draw policy from storage

BREAKING CHANGE: draw policies now receive an explicit random source.
```

为兼容已有工具和肌肉记忆，也接受不带 emoji 的传统格式：

```text
feat: add draw history
fix(pool): reject empty pools
chore: update development dependencies
```

不支持 `gitmoji` 与 `type` 的随意组合：若提供
`type`，必须是下表中的传统类型；若使用其他官方 Gitmoji，则直接写 subject，例如
`🔒️ protect credential storage`。

## 传统类型映射

`pnpm commit <type> <subject>` 会自动生成带 Gitmoji 和传统类型的标题。例如
`pnpm commit feat "add draw history"` 生成 `✨ feat: add draw history`。

| 类型       | Gitmoji                    | 用途                   |
| ---------- | -------------------------- | ---------------------- |
| `feat`     | ✨ `:sparkles:`            | 新功能                 |
| `fix`      | 🐛 `:bug:`                 | 缺陷修复               |
| `docs`     | 📝 `:memo:`                | 文档                   |
| `style`    | 🎨 `:art:`                 | 格式与结构，不改变行为 |
| `refactor` | ♻️ `:recycle:`             | 重构                   |
| `perf`     | ⚡️ `:zap:`                 | 性能优化               |
| `test`     | ✅ `:white_check_mark:`    | 测试                   |
| `build`    | 📦 `:package:`             | 构建系统或产物         |
| `ci`       | 👷 `:construction_worker:` | 持续集成               |
| `chore`    | 🔧 `:wrench:`              | 配置、维护和其他杂项   |
| `revert`   | ⏪️ `:rewind:`              | 回退变更               |

依赖升级可用 `⬆️ build: upgrade dependencies`，新增依赖可用
`➕ build: add ...`；这些官方 Gitmoji 能表达比传统类型更具体的意图。

## 官方 Gitmoji 速查

下表对应 `gitmojis@3.15.0`。完整语义以 [gitmoji.dev](https://gitmoji.dev/) 为准。

| Emoji | Shortcode                     | 意图                     |
| ----- | ----------------------------- | ------------------------ |
| 🎨    | `:art:`                       | 改进代码结构或格式       |
| ⚡️    | `:zap:`                       | 性能优化                 |
| 🔥    | `:fire:`                      | 删除代码或文件           |
| 🐛    | `:bug:`                       | 修复缺陷                 |
| 🚑️    | `:ambulance:`                 | 紧急修复                 |
| ✨    | `:sparkles:`                  | 新功能                   |
| 📝    | `:memo:`                      | 文档                     |
| 🚀    | `:rocket:`                    | 部署                     |
| 💄    | `:lipstick:`                  | UI 和样式                |
| 🎉    | `:tada:`                      | 项目初始化               |
| ✅    | `:white_check_mark:`          | 测试                     |
| 🔒️    | `:lock:`                      | 安全或隐私修复           |
| 🔐    | `:closed_lock_with_key:`      | 密钥相关变更             |
| 🔖    | `:bookmark:`                  | 发布或版本标签           |
| 🚨    | `:rotating_light:`            | 修复编译器或 linter 警告 |
| 🚧    | `:construction:`              | 进行中的工作             |
| 💚    | `:green_heart:`               | 修复 CI                  |
| ⬇️    | `:arrow_down:`                | 降级依赖                 |
| ⬆️    | `:arrow_up:`                  | 升级依赖                 |
| 📌    | `:pushpin:`                   | 固定依赖版本             |
| 👷    | `:construction_worker:`       | CI 构建系统              |
| 📈    | `:chart_with_upwards_trend:`  | 分析或追踪               |
| ♻️    | `:recycle:`                   | 重构                     |
| ➕    | `:heavy_plus_sign:`           | 新增依赖                 |
| ➖    | `:heavy_minus_sign:`          | 移除依赖                 |
| 🔧    | `:wrench:`                    | 配置文件                 |
| 🔨    | `:hammer:`                    | 开发脚本                 |
| 🌐    | `:globe_with_meridians:`      | 国际化和本地化           |
| ✏️    | `:pencil2:`                   | 修正笔误                 |
| 💩    | `:poop:`                      | 待改进的临时代码         |
| ⏪️    | `:rewind:`                    | 回退                     |
| 🔀    | `:twisted_rightwards_arrows:` | 合并分支                 |
| 📦️    | `:package:`                   | 编译文件或包             |
| 👽️    | `:alien:`                     | 适配外部 API 变化        |
| 🚚    | `:truck:`                     | 移动或重命名资源         |
| 📄    | `:page_facing_up:`            | 许可证                   |
| 💥    | `:boom:`                      | 破坏性变更               |
| 🍱    | `:bento:`                     | 资源文件                 |
| ♿️    | `:wheelchair:`                | 无障碍                   |
| 💡    | `:bulb:`                      | 源码注释                 |
| 🍻    | `:beers:`                     | 临时代码                 |
| 💬    | `:speech_balloon:`            | 文本和字面量             |
| 🗃️    | `:card_file_box:`             | 数据库                   |
| 🔊    | `:loud_sound:`                | 新增或更新日志           |
| 🔇    | `:mute:`                      | 移除日志                 |
| 👥    | `:busts_in_silhouette:`       | 贡献者                   |
| 🚸    | `:children_crossing:`         | 用户体验和易用性         |
| 🏗️    | `:building_construction:`     | 架构调整                 |
| 📱    | `:iphone:`                    | 响应式设计               |
| 🤡    | `:clown_face:`                | Mock                     |
| 🥚    | `:egg:`                       | 彩蛋                     |
| 🙈    | `:see_no_evil:`               | `.gitignore`             |
| 📸    | `:camera_flash:`              | 快照                     |
| ⚗️    | `:alembic:`                   | 实验                     |
| 🔍️    | `:mag:`                       | SEO                      |
| 🏷️    | `:label:`                     | 类型                     |
| 🌱    | `:seedling:`                  | 种子文件                 |
| 🚩    | `:triangular_flag_on_post:`   | 功能开关                 |
| 🥅    | `:goal_net:`                  | 错误捕获                 |
| 💫    | `:dizzy:`                     | 动画和过渡               |
| 🗑️    | `:wastebasket:`               | 废弃代码                 |
| 🛂    | `:passport_control:`          | 授权、角色和权限         |
| 🩹    | `:adhesive_bandage:`          | 非关键简单修复           |
| 🧐    | `:monocle_face:`              | 数据探索                 |
| ⚰️    | `:coffin:`                    | 死代码                   |
| 🧪    | `:test_tube:`                 | 新增失败测试             |
| 👔    | `:necktie:`                   | 业务逻辑                 |
| 🩺    | `:stethoscope:`               | 健康检查                 |
| 🧱    | `:bricks:`                    | 基础设施                 |
| 🧑‍💻    | `:technologist:`              | 开发者体验               |
| 💸    | `:money_with_wings:`          | 赞助或资金基础设施       |
| 🧵    | `:thread:`                    | 多线程或并发             |
| 🦺    | `:safety_vest:`               | 校验                     |
| ✈️    | `:airplane:`                  | 离线支持                 |

## 本地校验

```bash
# 校验一条标准输入中的提交信息
printf '🎉 chore: initialize plugin project\n' | pnpm exec commitlint

# 校验最近一条提交
pnpm exec commitlint --from HEAD~1 --to HEAD
```

Git 自动生成的 merge、revert 等提交保留 Commitlint 默认豁免。不要使用 `git commit --no-verify`
绕过团队约定。

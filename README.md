# DeepSeek Harness Agent Replay

[English](README.en.md) | 简体中文

<p align="center">
  <img src="docs/assets/hero.zh-CN.svg" alt="Agent Replay 将 Harness 会话转换为可回放时间线和脱敏的独立 HTML" width="100%" />
</p>

<p align="center">
  <a href="https://github.com/forrestsweet/dsh-agent-replay/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/forrestsweet/dsh-agent-replay/ci.yml?branch=main&style=flat-square" /></a>
  <a href="https://github.com/forrestsweet/dsh-agent-replay/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/forrestsweet/dsh-agent-replay?style=flat-square&logo=github" /></a>
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-2f7d4a?style=flat-square" /></a>
  <a href="https://github.com/topics/dsh-plugin"><img alt="DeepSeek Harness plugin" src="https://img.shields.io/badge/DeepSeek_Harness-plugin-4176e6?style=flat-square" /></a>
  <a href="https://forrestsweet.github.io/dsh-agent-replay/"><img alt="合成数据在线演示" src="https://img.shields.io/badge/demo-synthetic-6956e5?style=flat-square" /></a>
</p>

**回放 Agent 真正做过的事情，再导出一个更适合分享的版本。** Agent Replay 为 DeepSeek Harness 增加原生的 **回放** 标签页，把真实会话中的消息、模型回复、工具调用、命令、错误和耗时转换为可搜索时间线，并可导出为独立 HTML 回放或 Markdown 转录。

## 10 秒看懂

[**打开可交互的合成数据演示 →**](https://forrestsweet.github.io/dsh-agent-replay/)

公开演示无需安装，也不会发起 API 请求。页面明确标注为合成数据，只包含虚构事件；它由插件随附的同一份独立 HTML 渲染器生成，并在 Codex（OpenAI）协助下整理完成。

[**打开本地处理的 Agent Replay Studio →**](https://forrestsweet.github.io/dsh-agent-replay/studio.html)

Studio 不需要安装 Harness 插件，可打开本地 JSON、粘贴 JSON 或载入合成样本，选择轮次后预览并下载 HTML、Markdown 或可重新打开的脱敏快照。文件处理只发生在当前浏览器标签页，页面 CSP 禁止网络连接；支持 `agent-replay/v1` 快照和 `dsh-turn-export` JSON。它同样明确披露 Codex（OpenAI）协助，不把自动生成内容伪装成人类写作。

| 回放真实会话 | 生成适合分享的脱敏版本 |
| --- | --- |
| ![DeepSeek Harness 中的回放标签页](docs/assets/replay.png) | ![带隐私摘要和 HTML 导出的分享页](docs/assets/share.png) |

1. 打开任意非空 Harness 会话，选择 **回放**。
2. 搜索、筛选、检查事件，或按记录时间播放。
3. 选择 **生成分享页**，挑选要包含的轮次，检查最终脱敏预览，再导出独立 `.html` 或 `.md`。

## 为什么需要它

Harness 已经内置了很优秀的开发诊断界面 **Trajectory（轨迹）**。Agent Replay 不替代它，而是补齐分享与沟通这一层：

| | Harness Trajectory | Agent Replay |
| --- | --- | --- |
| 主要目标 | 检查和调试完整事件账本 | 回放并讲清楚一次会话 |
| 主要读者 | Agent 开发者 | 团队成员、维护者、文档读者 |
| 数据 | 原始请求、用量、耗时和事件细节 | 经过选择的消息、工具、命令、错误和耗时 |
| 分享方式 | 产品内诊断 | 脱敏、独立的可交互 HTML 或 Markdown |
| 隐私边界 | 完整本地诊断上下文 | 排除系统事件；脱敏常见路径和密钥 |

## 功能

- 原生、会话级 `conversation.view` 标签页
- 完全使用 Harness 真实快照：消息、工具、命令、错误、时间戳与耗时
- 1×、2×、4× 记录时间回放
- 搜索、类型筛选、详情检查、复制和加载更早历史
- 选择性轮次导出：默认只选最新一轮，并保留每轮的用户消息与最后一条公开助手回答
- 工具/命令/错误轨迹和图片附件占位必须明确手动勾选
- 导出前展示最终脱敏转录预览，覆盖标题、事件信息、路径和链接
- 无需安装的本地处理 Studio：支持文件、粘贴和合成样本，提供轮次选择、精确预览、复制与三种本地下载
- 插件和 Studio 均可导出可重新打开的脱敏快照 JSON，并在序列化时再次过滤与脱敏
- 独立 HTML 导出：Trajectory 风格事件账本、概览轨道、详情检查器、深色模式，无运行时依赖
- 独立 HTML 工具栏始终显示可见的 `AI-assisted` 披露标识
- 独立 Markdown 导出：所有会话来源文本都置于动态代码围栏中，内嵌 HTML、图片和链接只按字面文本显示
- 严格离线的 HTML 内容安全策略、无外部资源、无具备联网能力的运行时 API
- 分享时排除系统/上下文事件与助手隐藏推理
- 自动脱敏 macOS、Linux、Windows（含 JSON 转义反斜杠）与 WSL 用户路径
- 自动脱敏常见提供商 Token、JWT、PEM 私钥、Bearer/Basic 凭据、URL 用户信息和查询凭据，以及带前缀、引号或 JSON 键的敏感赋值
- 中英文 UI，跟随 Harness 当前语言
- 复用 Harness 官方组件、语义 Token、尺寸、交互状态、图标与明暗色行为

## 安装

### 从预构建 Release 安装包安装（推荐）

要求：Node.js `^24.22.3` 或 `>=26.13.1`，以及 DeepSeek Harness `0.4.0-rc.2`。

发布包已包含编译后的宿主端和客户端文件，安装时不会执行 `prepare` 构建，也不需要配置 `allowBuilds`：

```bash
curl -fLO https://github.com/forrestsweet/dsh-agent-replay/releases/download/v0.6.0/dsh-agent-replay-0.6.0.tgz
curl -fLO https://github.com/forrestsweet/dsh-agent-replay/releases/download/v0.6.0/dsh-agent-replay-0.6.0.tgz.sha256
shasum -a 256 -c dsh-agent-replay-0.6.0.tgz.sha256
dsh plugin --profile web add ./dsh-agent-replay-0.6.0.tgz
dsh web
```

Linux 上可用 `sha256sum -c dsh-agent-replay-0.6.0.tgz.sha256` 校验。升级时请改用对应版本 Release 页中的文件名和链接。

### 从源码安装

要求：Node.js `^24.22.3` 或 `>=26.13.1`、pnpm，以及 DeepSeek Harness `0.4.0-rc.2`。

```bash
git clone https://github.com/forrestsweet/dsh-agent-replay.git
cd dsh-agent-replay
pnpm install
pnpm check
dsh plugin --profile web add .
dsh web
```

打开非空会话，在「对话」和「轨迹」旁选择 **回放**。

### 从 GitHub 源码直接安装

```bash
dsh plugin --profile web add github:forrestsweet/dsh-agent-replay#<完整-commit-SHA>
```

Git 依赖会执行本仓库的 `prepare` 构建。pnpm 10 及以上版本（包括本次验证所用的 pnpm 11.25）会在 profile 的 `pnpm-workspace.yaml` 未明确允许构建时拒绝首次安装。请先固定并检查完整 commit SHA。首次 `add` 会失败，并由 `dsh` 打印当前 pnpm 版本所需的精确 `allowBuilds` 键；核对对应源码后，将该键原样加入 `dsh` 打印的 profile `pnpm-workspace.yaml`，例如：

```yaml
allowBuilds:
  'dsh-agent-replay@https://codeload.github.com/forrestsweet/dsh-agent-replay/tar.gz/<完整-commit-SHA>': true
```

然后重新运行同一条 `add` 命令。该授权等于允许这个精确版本的包在安装时于本机执行构建脚本；不要允许未审阅的分支或标签，也不要顺带放开其他包。细节见 Harness 官方[插件发布指南](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/develop/basic/publish.zh.md#从-github-安装构建脚本这道坎)。

### 移除

```bash
dsh plugin --profile web remove dsh-agent-replay
```

## 隐私模型

Agent Replay 运行在 Harness Web 客户端中，只读取浏览器里已经存在的会话快照，不上传会话内容，也不需要额外模型密钥。

导出 HTML 前会：

- 排除系统/上下文事件以及尚未完成的实时事件；
- 只导出你明确选择的轮次，默认选择最新一轮；
- 默认只包含每个所选轮次的用户消息和最后一条公开助手回答，绝不导出隐藏推理；
- 工具/命令/错误轨迹以及 `[Image attachment]` 占位必须明确手动勾选；
- 不会读取或嵌入附件文件内容；插件只拿到 Harness 快照暴露的占位标记；
- 在导出前预览将被写入文件的实际标题与转录；
- 替换 `/Users/<name>`、`/home/<name>`、`/mnt/<drive>/Users/<name>` 和
  `C:\\Users\\<name>` 路径前缀，包括 JSON 字符串中的双反斜杠形式；
- 脱敏常见开发与 AI 平台 Token、JWT、PEM 私钥、Bearer/Basic 认证、URL
  凭据，以及带前缀、引号或 JSON 键形式的敏感赋值。

独立 HTML 使用严格内容安全策略，只包含内联样式/脚本与 data URI 图标。Markdown 正文放在动态长度代码围栏中，因此内嵌 HTML、远程图片和链接只按字面文本显示。

自动脱敏是安全网，不是绝对保证。公开发布前请人工检查导出文件。若发现脱敏绕过，请按 [SECURITY.md](SECURITY.md) 私下报告，不要创建公开 Issue。

## 开发

```bash
pnpm install
pnpm typecheck
pnpm test
pnpm build
pnpm demo:build
npm pack --dry-run --ignore-scripts
```

项目结构：

- `src/index.ts`：Harness 宿主端 bundle 入口。
- `src/client/index.tsx`：注册回放视图并渲染会话数据。
- `src/privacy.ts`：经过独立测试的公开事件选择与脱敏逻辑。
- `src/import.ts`：解析、限额、白名单过滤快照与 `dsh-turn-export` JSON，并生成可重新打开的脱敏快照。
- `src/share.ts`：准备脱敏导出内容、渲染供插件与公开演示共用的独立 HTML，并生成带安全围栏的 Markdown 转录。
- `src/studio/`：离线 Agent Replay Studio 的页面、样式与浏览器端交互逻辑。
- `scripts/build-demo.mjs`：生成明确标注为合成数据的演示、Studio 页面，并写入 `site/`。
- `cordis.patch.yml`：将插件组合进 Harness profile。

UI 明确跟随 DeepSeek Harness 的 `ui-trajectory` 与 `ui-primitives`。贡献代码应优先复用 Harness 官方组件和 `--dsw-*` 语义 Token，不另造一套视觉系统。

## 兼容性

当前版本面向 DeepSeek Harness `0.4.0-rc.2`，并使用同一版本的客户端、会话控制器与 Trajectory 包验证。它采用 0.4 的视图根布局契约，不再依赖已移除的 composer overlay 标记。Harness 仍处于 1.0 之前，客户端 slot 或快照契约可能变化。兼容问题请同时提供 Harness 与插件版本。

欢迎提交 Issue 和 PR。请先阅读 [CONTRIBUTING.md](CONTRIBUTING.md)，版本记录见 [CHANGELOG.md](CHANGELOG.md)。

## 许可证

[MIT](LICENSE) © Agent Replay contributors.

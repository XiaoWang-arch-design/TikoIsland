# 汐岛的助手状态

## 先用内置读取

1. 打开汐岛，进入「助手」，选择「开启助手状态」。也可以在「设置 → 胶囊」或「设置 → 数据」启用。
2. 在自己的助手里运行短任务，回到汐岛观察。通常几秒内更新一次。
3. 若出现「等待确认」，请回到相应助手操作。在汐岛中不会接受、拒绝或代答任何请求。
4. 可随时在数据设置关闭，或通过隐私模式、锁屏、临时隐藏暂停读取。

## 查看并行任务

多项任务可按阶段筛选，超过六项可滚动。

「设置 → 胶囊 → 表情动作」可为工作、思考、等待、完成、出错和空闲独立选动作。每个标签只列出对应动作，选择后立即保存。只有来源明确上报思考时才启用思考动作，停止状态使用空闲动作。选择「减少动态」会保留静态图案。

默认按会话分行，等待中的任务排在前面。每行展示来源、阶段、动作类别和用时。「全部助手」切回六类来源概览。临时编号用于区分同一来源的任务，重新启动后可能变化。

右键进入「胶囊」可试三种显示方式。「并排」保留计时与音乐入口，点图标直接进相应卡片。「助手优先」把空间留给助手。「低调」让进行中的普通任务缩到计时或音乐旁边。等待确认和刚出错的任务仍会优先出现。

同一优先级的任务默认每 5 秒轮换，可选 3 秒、8 秒或关闭。开启「减少动态」或系统降低动画时停止轮换。工作指示器包括 Clawd 像素表情、水母、音浪、颜文字与圆点。计时优先使用任务的开始事件，缺失时根据首次检测到的进度估算，含等待时间。

**会话名默认隐藏**。仅开启「Codex 会话名」后，线程才从 Codex 主目录 `session_index.jsonl` 的末尾 512 KiB 匹配 `thread_name`，传给窗口的标题最多 60 个字符。没有匹配就继续用来源和编号。名称本身可能含私人信息，分享前可单独隐藏标题。关闭「AI 助手状态」同时关闭标题显示。

## 六类本机来源

汐岛参考 Agent Island 的六类来源。运行时不依赖 Agent Island，也不要求修改原有客户端。只在当前 Windows 用户授权开启后扫描。默认的 `~` 指用户主目录。

| 助手 | 使用的本地数据 | 识别方式 |
| --- | --- | --- |
| Codex | `$CODEX_HOME/sessions/YYYY/MM/DD/*.jsonl`，默认 `~/.codex` | 轮询今昨两天并监听旧会话续写，有限回查更早的目录。识别思考、编辑、命令、等待输入、结束等事件 |
| Claude Code | `$CLAUDE_CONFIG_DIR/projects/*/*.jsonl`，默认 `~/.claude` | 检查最近消息和工具类型，跳过带有 T3 启动标志或旁支标志的记录 |
| T3 Code | `~/.t3/userdata/statev2.sqlite` | 编排运行、最近步骤、会话状态 |
| Antigravity | `~/.gemini/antigravity/conversation_summaries.db` 和 `antigravity-cli` 对应文件 | 状态字段、活跃标志和修改时间 |
| DeepSeek Harness | `~/.dsh/storages/session_projcache/sessions` 和 `~/.dsh/sessions` | 任务缓存与受大小限制的 v4 Zstandard 日志 |
| ZCode | `~/.zcode/cli/db/db.sqlite` 和 `~/.zcode/v2/tasks-index.sqlite` | 最近会话、工具状态与任务索引 |

每次按来源最多读取最近 24 份活跃的 Codex 或 Claude 日志。只读 JSONL 末尾 512 KiB，缺少完整事件或开始标记时可回查到末尾 2 MiB。日志行里可能含对话，解析后只保留来源、状态、操作类别、临时编号与时间。SQLite 以只读方式打开，禁止扩展加载。任务状态传回应用，不展示目录、提示词和正文。应用内不存储会话副本，也不会发送给歌词服务。

**可能的误差**　无日志、文件被锁、目录迁移、会话过久、WSL 或远程主机写入其他路径、客户端数据格式更新时，都可能显示空闲。进行中状态约 12 分钟没有更新后过期，等待状态约 30 分钟，完成等结果约 3 分钟。收起时，结束或错误提示保留约 10 秒。任务列表保留最近的结束记录。汇总状态不适合作为自动执行操作的依据。

## 可选的状态事件

仅当本地日志无法准确反映等待确认时，再考虑配置。下面的配置**不会被汐岛自动安装**。汐岛无需钩子也能运行。

- 先查看 [Codex hooks](https://developers.openai.com/codex/hooks/) 或 [Claude Code hooks](https://code.claude.com/docs/en/hooks) 与当前版本的事件支持。确认自己的客户端支持本机命令钩子。
- 阅读随附的 `status.ps1`。它只接受固定的客户端名和事件名，不解析标准输入，不输出决定，也不调用网络。脚本会覆盖该客户端上一条状态信号，写入 `%LOCALAPPDATA%\TikoIsland\signals\codex.json` 或 `claude.json`。同一客户端并行多会话时，信号仅代表最新事件。
- 将脚本复制到自己控制的固定目录。以下示例使用 `C:\Tools\TikoIsland\status.ps1`，请改为实际路径。单文件应用的内部解包目录在退出时就会消失。
- 如果执行策略或组织策略不允许脚本执行，保留默认的内置读取即可。无需放宽执行策略或关闭保护。

### 示例

Codex 用户配置为 `%CODEX_HOME%\hooks.json`，未设置环境变量时通常为 `%USERPROFILE%\.codex\hooks.json`。下例包含任务开始、权限等待、工具返回与完成。已有配置时，合并相应事件下的数组，保留原有钩子与其他键。避免重复注册。

```json
{
  "hooks": {
    "UserPromptSubmit": [
      {"hooks": [{"type":"command","command":"powershell.exe -NoProfile -NonInteractive -File \"C:/Tools/TikoIsland/status.ps1\" -Source codex -Event UserPromptSubmit","timeout":3}]}
    ],
    "PermissionRequest": [
      {"hooks": [{"type":"command","command":"powershell.exe -NoProfile -NonInteractive -File \"C:/Tools/TikoIsland/status.ps1\" -Source codex -Event PermissionRequest","timeout":3}]}
    ],
    "PostToolUse": [
      {"hooks": [{"type":"command","command":"powershell.exe -NoProfile -NonInteractive -File \"C:/Tools/TikoIsland/status.ps1\" -Source codex -Event PostToolUse","timeout":3}]}
    ],
    "Stop": [
      {"hooks": [{"type":"command","command":"powershell.exe -NoProfile -NonInteractive -File \"C:/Tools/TikoIsland/status.ps1\" -Source codex -Event Stop","timeout":3}]}
    ]
  }
}
```

Codex 在运行新增或变更的本地命令前需要审阅信任。CLI 可通过 `/hooks` 检查定义和来源。仅信任自己核实过的本机脚本与路径。

Claude Code 可把对应的 `hooks` 合并到用户配置 `%USERPROFILE%\.claude\settings.json`，将每一处 `-Source codex` 换为 `-Source claude`。按客户端实际支持的事件注册，先保存原配置。命令钩子会启动一个 PowerShell 进程，频繁的工具事件可能增加开销，可以只注册需要的事件。

### 移除和隐私

关闭汐岛的开关会终止读取工作线程。外部钩子由客户端启动，若要一并停用，请从助手配置中移除自己添加的命令，重新加载客户端配置，确认后可移除脚本和对应的信号文件。不要删除其他钩子、助手日志或配置文件。

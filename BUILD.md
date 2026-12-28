# 从源码构建 Tiko Island

## 准备环境

- 使用 x64 Windows，推荐 Windows 11。原生背景模糊需要系统合成支持。
- 安装 Node.js 22.16 或更高版本及 npm，建议使用 Node.js 24。
- 安装 Rust 稳定工具链。使用 `x86_64-pc-windows-msvc` 时还需要 Visual Studio 的 C++ 桌面生成工具和 Windows SDK。也可以使用已配置好链接器的 Windows GNU 工具链。
- 首次构建需要下载 npm、Cargo、Electron 和打包工具依赖。保留仓库里的两份锁文件。构建脚本会从 `native/target/release` 读取原生程序，若设置了全局 `CARGO_TARGET_DIR`，请在当前终端将它指向本项目的 `native/target`。

## 构建便携版

在源码根目录打开 PowerShell，执行以下命令。

```powershell
npm ci
npm run dist
```

`npm run dist` 先执行类型检查、Node 测试和 Rust 常规测试，随后构建原生组件、Electron 界面和便携版。打包脚本按清单收集运行时文件，检查原生程序哈希，启用 ASAR 完整性验证。默认只生成本地文件，不签名，也不自动上传。

| 路径 | 内容 |
| --- | --- |
| `build/` | 主进程、预加载脚本、助手工作线程和渲染页 |
| `native/target/release/tiko-surface.exe` | Windows 原生适配器 |
| `release/win-unpacked/Tiko Island.exe` | 解包版入口，运行时需保留同目录的依赖文件 |
| `release/Tiko-Island-0.1.1-win-x64.exe` | 单文件便携版 |
| `release/SHA256SUMS.txt` | 当前构建生成的便携文件名和 SHA-256 |

如需核对本地构建产物，可将以下命令的输出和同一次构建的校验文件比较。不同构建时间或工具链可能产生不同的哈希值。

```powershell
Get-FileHash -LiteralPath '.\release\Tiko-Island-0.1.1-win-x64.exe' -Algorithm SHA256
Get-Content -LiteralPath '.\release\SHA256SUMS.txt'
```

## 开发与检查

汐岛默认使用低内存模式，保留 Windows 系统模糊。可以从「设置 → 交互」关闭此选项并重启以恢复 WebGL 2。渲染模式在进程启动时选定，切换设置不会中断当前计时。下表的 `--software-rendering` 参数优先级更高，供排查系统合成和图形驱动问题时使用。

| 命令 | 用途 |
| --- | --- |
| `npm start` | 编译后运行开发版，与便携版共用当前用户的汐岛设置 |
| `npm start -- --software-rendering` | 关闭 GPU 加速、WebGL 和原生模糊 |
| `npm start -- --no-native-glass` | 只关闭原生模糊 |
| `npm run typecheck` | 检查 TypeScript 类型 |
| `npm test` | 运行 Node 测试，需要的临时文件由测试代码创建 |
| `npm run test:native` | 运行常规 Rust 测试 |
| `npm run check` | 检查类型，运行两组常规测试并构建原生组件和界面 |
| `node scripts/package.mjs --dir` | 在已完成构建后只生成解包目录 |

如需单独检查 Windows 媒体会话，请在能使用系统媒体接口的交互式桌面执行下列命令。该检查会创建一个短暂的静音媒体会话，核对自身标识后只对该会话发送控制请求。

```powershell
cargo test --locked --manifest-path native/Cargo.toml --bin tiko-surface media::fixture::owned_session -- --ignored --nocapture
```

## 常见问题

- 若 Electron 运行时缺失，请检查网络和 npm 的安装脚本设置。依赖目录完整时，可执行 `node node_modules/electron/install.js` 重新获取锁定版本。
- 若文件被占用，请先从托盘退出正在运行的同目录版本。若安全软件提示风险，请停止运行并记录文件哈希与告警内容。
- 若原生服务不可用，请确认解包目录中的 `resources/native/tiko-surface.exe` 完整，再进入「设置 → 交互」重新连接。时钟和专注计时可独立使用。

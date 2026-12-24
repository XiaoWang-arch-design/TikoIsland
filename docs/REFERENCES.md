# Design references and notices

Tiko Island has its own Electron interface, renderer and Rust adapter. The Windows interop patterns, SMTC behaviour and on-disk status formats were reviewed against the following implementations.

- [Agent Island](https://github.com/Catabaka/agent-island), MIT. The v0.2.0 local status formats, event semantics and T3 deduplication informed the six status adapters.
- [Tiko Drop](https://github.com/XiaoWang-arch-design/TikoDrop), MIT. Local v1.1.0 timer and pinning interactions informed the desktop workflow.

The source tree includes the applicable notices under docs/licenses. The package includes the Rust crate and Lucide notices under resources/licenses and Electron's own license files. No commercial album covers or audio are included.

## Visual assets

- The character animations come from [Clawd 400 by 风花叶](https://github.com/khiqwq/clawd-400) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), via the [Agent Island pixel assets](https://github.com/Catabaka/agent-island/tree/dd6ea3117ab0f2cfdc0e2c750077d3675ae74054/src/assets/clawd). Agent Island cropped and downsampled the originals. Tiko Island packages a subset unchanged and groups them according to the supplied UI references. See [the clip list and preparation notes](licenses/clawd.md).
- The Claude and OpenAI paths, T3 Code and Antigravity icons come from [Agent Island](https://github.com/Catabaka/agent-island/tree/dd6ea3117ab0f2cfdc0e2c750077d3675ae74054/src) under its MIT notice. DeepSeek uses the [Lobe Icons path](https://github.com/lobehub/lobe-icons/blob/master/packages/static-svg/icons/deepseek.svg) with a dark fill, see [MIT notice](licenses/lobe-icons.txt). The ZCode mark is drawn to match the supplied reference. Brands and marks identify their corresponding products.

## Optional lyric sources

Automatic matching queries [NetEase Cloud Music](https://music.163.com/), [QQ Music](https://y.qq.com/), [Kugou Music](https://www.kugou.com/) and [LRCLIB](https://lrclib.net/docs.txt) as needed. The app uses public song metadata and synchronized LRC responses. The service interfaces may change. No third-party lyrics, user accounts or service credentials are included in the distribution.

## Interface documentation

- [Windows host backdrop brush](https://learn.microsoft.com/uwp/api/windows.ui.composition.compositor.createhostbackdropbrush)
- [Windows media sessions](https://learn.microsoft.com/uwp/api/windows.media.control.globalsystemmediatransportcontrolssessionmanager)
- [Electron BrowserWindow](https://www.electronjs.org/docs/latest/api/browser-window)
- [LRCLIB](https://lrclib.net/docs.txt)
- [Codex hooks](https://developers.openai.com/codex/hooks/)
- [Claude Code hooks](https://code.claude.com/docs/en/hooks)

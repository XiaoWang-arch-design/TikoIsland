Source: https://github.com/Catabaka/agent-island/tree/dd6ea3117ab0f2cfdc0e2c750077d3675ae74054/src/assets/clawd

Tiko Island bundles the following 29 clips without additional changes to the files. The grouping and display sizes are specific to Tiko Island. The preparation notes below refer to Agent Island.

# Clawd pixel animations

The GIFs in this folder are from **Clawd 400** by 风花叶 ([khiqwq/clawd-400](https://github.com/khiqwq/clawd-400), <https://khiqwq.github.io/clawd-400/>). They are licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

**Changes made:**

- Each animation was cropped to its bounding box across all frames.
- Each was stored at native resolution: one file pixel per art pixel, downsampled 12× from the 480×480 originals by sampling block centres.
- Alpha was made binary, and each animation was given a single shared palette.

Frames and frame timing are otherwise unchanged, and every frame is checked pixel-exact by `scripts/build-clawd.py`. 

| File | Used for | Upstream | Name |
|---|---|---|---|
| `doze.gif` | idle | `023_read_doze` | Dozing over a book / 看书打瞌睡 |
| `coffee.gif` | idle | `020_desk_coffee` | Coffee at the desk / 书桌喝咖啡 |
| `tea.gif` | idle | `035_tea_sip` | Sip of tea / 抿一口茶 |
| `vibe.gif` | idle | `007_vibe_nod` | Headphone nod / 戴耳机点头 |
| `bubbles.gif` | idle | `032_bubble_wand` | Blowing bubbles / 吹泡泡 |
| `laptop.gif` | running | `173_dev_laptop_front` | Laptop typing (front) / 笔记本打字 |
| `desk_typing.gif` | running | `018_desk_typing` | Typing at the desk / 书桌打字 |
| `coffee_code.gif` | running | `186_dev_coffee_to_code` | Coffee in, code out / 咖啡变代码 |
| `wrench.gif` | running | `191_dev_wrench_gear` | Tool use: wrench / 扳手拧齿轮 |
| `keyboard_smash.gif` | running | `187_dev_keyboard_smash` | Keyboard smash / 暴躁砸键盘 |
| `desk_think.gif` | thinking | `019_desk_think` | Thinking at the desk / 书桌前思考 |
| `rubber_duck.gif` | thinking | `184_dev_rubber_duck` | Rubber duck debugging / 小黄鸭调试 |
| `idea.gif` | thinking | `036_idea_bulb` | Idea! / 灵光一闪 |
| `thinking.gif` | thinking | `190_dev_thinking` | Thinking... / 思考中 |
| `hourglass.gif` | waiting | `189_dev_hourglass` | Hourglass wait / 沙漏等待 |
| `tapping.gif` | waiting | `093_emo_impatient` | Impatient tapping / 不耐烦 |
| `confused.gif` | waiting | `101_emo_confused` | Confused head tilt / 一脸问号 |
| `microwave.gif` | waiting | `133_life_microwave_wait` | Microwave countdown / 等微波炉 |
| `pretty_please.gif` | waiting | `087_emo_pretty_please` | Pretty please / 可怜巴巴 |
| `happy_skip.gif` | done | `055_emo_happy_skip` | Happy skip / 蹦蹦跳跳 |
| `victory.gif` | done | `056_emo_victory_dance` | Victory dance / 胜利之舞 |
| `thumbs_up.gif` | done | `062_emo_thumbs_up` | Thumbs up / 点个赞 |
| `ship_it.gif` | done | `196_dev_ship_it` | Ship it! / 打包发货 |
| `lgtm.gif` | done | `193_dev_lgtm` | LGTM stamp / 盖章通过 |
| `dizzy.gif` | error | `100_emo_dizzy` | Dizzy / 晕头转向 |
| `this_is_fine.gif` | error | `185_dev_this_is_fine` | This is fine / 服务器着火没事 |
| `facepalm.gif` | error | `107_emo_facepalm` | Facepalm / 捂脸无语 |
| `sob.gif` | error | `086_emo_sob_fountain` | Sobbing fountains / 嚎啕大哭 |
| `panic.gif` | error | `098_emo_panic_circles` | Panic circles / 慌得团团转 |

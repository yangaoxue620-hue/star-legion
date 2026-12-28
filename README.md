# 星途军团 V5.1.1 · 触控优化版

**直接玩**　解压后双击 [星途军团-V5.1.1.html](星途军团-V5.1.1.html)。无需安装依赖。点数学进阶、选学段，再点对应的挑战按钮。操作和种子规则见 [先读我](先读我.txt)。

## V5.1.1 变更

12 月 28 日 09:38，玩家在实体手机上体验线上 V5.1.0 时反馈，选完学段后找不到重选入口，暂停后立即前进容易撞门。原版在本机 Chrome 触控模拟下再次点“数学进阶”可以改选，未复现完全锁死。原版点击继续后约 0.19 秒已经前进。

- 首页挑战按钮旁和设置顶部增加“切换学段”，标明当前学段。再次点“数学进阶”也能改选。取消会回到原页面，保留种子和选择。切换仅限主菜单，不动进行中的一局与各学段成绩。
- 继续按钮、空格、P 和 Esc 都先倒数 3、2、1。期间赛道、战斗和题目时钟冻结。点题板数字、左右按钮，或用方向键、滚轮预选车道。最后一次选择在计时结束后、首次判定前生效。没有预选时保留原位置和移动目标。
- 再次暂停或切到后台会取消倒数并清空预选。返回前台需要重新按继续。重开直接开始新一局。矮横屏的暂停按钮排成一行。倒数复用原护盾短音，三首原配乐、美术和题库均沿用上版。

V5.1.1 已通过 50 项单测、200 万题审计、19 屏幕尺寸与 1,900 题板、网页和离线五路线回归、触控/键盘倒计时、旧缓存升级及小学原速断网通关。详细证据见 [验收报告](验收/验收报告.md)。V5.1.0 已有用户实体手机测试反馈；用户于北京时间 2026 年 12 月 28 日 10:24 明确确认 V5.1.1 线上手机实测通过。具体手机型号、浏览器和逐项实测数据未提供。 未单独核验实体 Safari。旧版材料仅供追溯。


## 重建和预览

在本目录打开终端。Windows 上本次使用 Node.js 24.16.0 和 Python 3.14.4，不需运行 npm install。游戏构建使用随包提供的 17 张 WebP 和三首 MP3。

```powershell
node tools/build.mjs
node tools/stage.mjs
node tools/serve.mjs
```

第一条重建单文件。第二条把它原样写入 `static-v5.1.1/index.html`，目录外另有 SHA-256。第三条只在本机回环地址启动分文件源码预览，按终端显示的地址访问，按 Ctrl+C 停止。直接双击源码 `index.html` 会跳转到同目录的完整单文件。只有通过本地服务访问时才会读取 ES 模块。修改代码后须先重建单文件。

静态站点只有一个自包含的 `index.html`，没有上传、统计或联网依赖。本版于北京时间 2026 年 12 月 28 日 10:01:58 正式上线：https://game.lexvoc.com/ 。线上入口实际下载的 HTML 与本地单文件 SHA-256 一致。文件系统复制可能保留更旧的修改时间。若将来在测试服务器上替换入口，建议让根入口每次重新验证内容，使用正确的 ETag 或更新修改时间。仅比较 Last-Modified 且入口时间倒退时，浏览器可能仍得到旧的 304 响应。源码预览服务按内容计算 ETag。

## 工程导航

| 位置 | 内容 |
| --- | --- |
| `index.html`、`css/style.css` | 首页、五张选段卡片、HUD、暂停、错题回顾和横竖屏样式 |
| `src/main.js`、`src/resumeClock.js`、`src/menuSeed.js`、`src/menus.js` | 触摸和键鼠、时钟、开局、抽签、选择、设置与独立纪录 |
| `src/courseBank.js`、`src/mathQuestions.js` | 四个新学段和原 V5 综合题库 |
| `src/mathRun.js`、`src/mathHud.js`、`src/simulation.js` | 题门、反馈、读题时间、战斗和结算 |
| `assets`、`art-source`、`music-source` | WebP 与 MP3 运行资源、PNG 原画与提示词、原配乐生成脚本 |
| `tools`、`tests` | 打包与检查脚本、独立数学验算、回归样本和 Chrome 自动化 |
| `验收`、`发行信息.json` | 验收资料可在复核后放入，发行信息包含构建哈希与打包时间 |

## 本地纪录

普通和无尽沿用 `star_legion_runner_best_v1`。综合沿用 `star_legion_math_v5`。四条新路线分别使用 `star_legion_math_v51_primary`、`star_legion_math_v51_junior`、`star_legion_math_v51_senior` 和 `star_legion_math_v51_college`。每条纪录保存最高综合得分、最多答对题数及通关次数，三个值独立统计。上次选择由 `star_legion_grade_v51` 保存，声音、画面和读题偏好沿用旧键。随机抽签只在会话存储里记最近一次自动值，不存手填文本。若存储不可用，游戏仍可运行，纪录仅在当前页面内保留。

浏览器只在相同存储空间内共享纪录。不同端口、站点、浏览器用户配置和不同的 file 文件路径可能隔离数据。没有跨站或跨文件读取旧存档的功能。

## 重跑验收

```powershell
node --test tests/*.test.mjs
node tests/question-audit.mjs 20000
```

浏览器测试使用新的临时配置。请将以下两个变量指向本机实际程序路径。未设置 `LEGION_QA` 时，日志和截图写到 `test-artifacts`。测试使用 Node 的原生 WebSocket，缓存对照还使用 Python 的本机 HTTP 服务。

```powershell
$env:CHROME = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
$env:PYTHON = (Get-Command python.exe).Source
node tests/mobile-smoke.mjs
node tests/mobile-layout.mjs
node tests/education-browser.mjs
node tests/viewport.mjs
node tests/swipe-tap.mjs
node tests/resilience.mjs
node tests/cache-upgrade.mjs
node tests/cache-upgrade.mjs --v510
node tests/real-time.mjs
```

`real-time.mjs` 逐条原速通关，运行时间较长。可在命令后单独写 `primary`、`junior`、`senior`、`college` 或 `classic`。其余界面测试会按游戏固定步长推进部分路程，请区分这两类证据。Chrome 进程静音输出，检测通过 Web Audio 解码、左右声道电平和场景状态完成。

## 打包与独立复核

在可信的、未修改过的发行工程根目录运行以下命令。使用 Python 3.11 以上，建议采用本次构建环境，复核脚本还会调用 Node 24 与 Chrome。两个目标目录分别使用空目录和不存在的新目录。

```powershell
python -B tools/release.py release
python -B tools/verify_release.py release verify
```

打包程序读取 `发行信息.json` 中的基线，生成两份 ZIP、单文件、静态候选、交付校验和包内清单。复核脚本会执行本地可信包内的代码，检查 ZIP 的 CRC 和逐文件双哈希，移出预制 HTML 再重建，并从最小输入目录再做一次受限构建。最后重新打包和比较，运行单元测试和五个断网入口。`--no-browser` 可仅复核构建与文件。不同 Python 和 zlib 版本可能影响 ZIP 压缩字节。

继续开发时在新的副本中改动源码和版本号，重新测试，并用新版本的实测信息替换旧验收基线。不要把此处的验收结果当成改版后的通过证明。

更多资料见 [数学模式设计](数学模式设计.md)、[美术与来源](美术与来源.md)、[AI 协作说明](AI协作说明.md) 和 [随附许可](LICENSE.txt)。

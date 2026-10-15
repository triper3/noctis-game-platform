# 边境纪元聚落预览版正式分发

2026-10-15（Asia/Shanghai）。用户已体验并明确批准独立私有GitHub及正式游戏平台发布。原生游戏版本保持 **0.2.0-preview.1**，平台应用升级 **0.10.0 / Sites16**；本次分发此前受测成品，没有重导出或重建游戏。

[正式介绍与下载页](https://games.soldavia-demo.com/#/games/frontier-era)提供Windows ZIP。完整解压FrontierEra目录后运行「开始边境纪元.cmd」；「预览精修聚落.cmd」进入住宅与农田样片，「打开地图与规则创作台.cmd」编辑独立草稿。无需安装Godot、Blender或林间来信启动器。普通存档在成品旁 `UserData/v2/saves`，创作草稿及试玩在独立 `UserData/Creator`；本包不含任何玩家数据。游戏在玩家Windows电脑运行，正式下载不依赖作者电脑开机，不是浏览器Godot或云GPU串流。

## 固定发行身份

| 对象 | 实际版本与来源 |
| --- | --- |
| 原生私有源码 | `triper3/frontier-era`，发行源 `a6821e0601714693e1c5954ce62c6ddd3054b263`，固定标签 `v0.2.0-preview.1` |
| 原生GitHub Release | [聚落预览版](https://github.com/triper3/frontier-era/releases/tag/v0.2.0-preview.1)，ID413469027，2026-10-15 14:05:05发布；私有附件不替代公众Sites下载 |
| 原生源码CI | [run38688432216](https://github.com/triper3/frontier-era/actions/runs/38688432216)，实际success；只验headless源码，不编译Windows或自动部署 |
| 平台私有源码 | `triper3/noctis-game-platform`，发行源/固定 `v0.10.0` 为 `819f85e654b8b104142ad545cc1417b27b227d54` |
| 平台源码CI | [Validate platform #26](https://github.com/triper3/noctis-game-platform/actions/runs/38689087227)，build job及11个步骤实际success |
| 主Sites | `appgprj_6abf9b28123c8191b75bb8e1b9c59dcd`，Sites16，2026-10-15 14:08:54实际succeeded，audience public |
| 新资源卷F | [固定公开来源](https://noctis-frontier-download-f.xiaoandy16.chatgpt.site)，`appgprj_6ad064f9d7e8819189f8514b2d5a9c21`，Sites1，2026-10-15 13:59:36实际succeeded；源码 `711052f11dae5375b732e9df74f16fcea41e88a0` |

后续文档提交与私有main可能向前，不改变这些发行源、已发布标签或成品。主站saved ID为 `appgprj_6abf9b28123c8191b75bb8e1b9c59dcd~appgver_4ba5fdc43b288191afb5b22ce4604c94`，deployment ID为 `appgdep_6ad06de4c8d08191a623273404777185`。域名/provider/SSL均active，未更改DNS。

主站完整云归档110文件/96,921,600字节，content hash `sha256:53869251bd4c73386547e4d69c7640fa55a32c250c802d913238f9c14d340abf`。F提供7个公开文件，完整云归档8文件/56,719,360字节，content hash `sha256:111d4aa4b08528a1955675a5935baaa45f6e65a0c108d70de53a04f9d41d1bf2`。这两个Sites独立发布，GitHub CI不是自动部署，也没有跨站原子事务或已接通的一键回退。旧Sites15、森林A–E和旧标签保留。

## 成品与传输契约

ZIP为 `FrontierEra-0.2.0-preview.1-Windows.zip`，**56,694,332字节**，SHA256：

`15a4d2b222a987a1313f96a51fc9cea14f9fef74d363cd7ad25b5f03bcd99391`

包内14成员包含受测11文件、FILES.json、发行说明和RELEASE_INFO.json。EXE为128,094,744字节，SHA256 `2ad7fd12ed2b9f998f55840f74648ed3e4892b737c9c57282abcaf220a59185c`。六份许可通知随包提供；原生82项生产源码/资源的工作目录及发行Git blob均已核对字节一致。用户存档、日志、软件安装、缓存和美术源不进入玩家ZIP；可编辑Blender源在私有源码仓库保留。

同源清单为 `downloads/frontier-era/releases/v0.2.0-preview.1/manifest.json`。三片均由固定卷F提供，路径为该目录下的ZIP名称加 `.part001..003`：

| 片 | 字节 | SHA256 |
| --- | ---: | --- |
| 001 | 20,971,520 | `978b683ca8c8147c6b22a1679a401ce292b891e1a512af12012220da92f3fcc9` |
| 002 | 20,971,520 | `f23bbfa0c6a277f80f3767ff927e62b02ad6b5ebae8d9c4353b3561b4c99309c` |
| 003 | 14,751,292 | `d86630b20edec153d835c17ff0e172e2fe3463a4f09f44a5a677455b500e026c` |

下载协议为独立 `noctis-frontier-download-v1`。复用既有桥的固定origin/Window/nonce/requestId/路径/长度和SHA校验，子卷同源取片后转移ArrayBuffer；清单不能指定任意服务器或命令。普通Blob路径验证完整ZIP，支持的文件writer路径也使用增量整包SHA；取消时清理会话、iframe及writer。两条保存路径的实际测试范围分别记录，不把自动hash sink称为人工系统保存对话框。

现有NoctisLauncher是森林专用，继续只接受 `noctis-games://launch/forest-letters?version=0.2.0`。本次没有新增Frontier的操作系统启动URI、启动协议注册或安装器，也没有写HKCU或改森林启动器；上方独立协议仅指网页下载桥的消息协议。

## 实际验证与限制

正式Edge `browser-public-blob-final` 为 **16/16、OS0**：1920桌面、390/320手机视口无横向溢出，四张实际引擎原图解码，三次精确HTTP200和三份真实子卷ArrayBuffer，浏览器实际Blob下载事件56,694,332字节/完整SHA，下载物14成员CRC和无UserData均通过。下载frame清理为0，浏览器finally关闭。0个pageerror；古庙既有1条shader precision warning保留。

手机是视口模拟，只看介绍；没有实体手机、协议唤起、安装器执行、净机或本批下载物原生启动验收。旧森林0.1/0.2清单、启动器身份与古庙标题/canvas烟测通过；没有重下森林完整游戏或重玩古庙十关。另用两份历史Git基线逐对象核对两森林清单、两启动器EXE/清单、主片013/037及全部7个古庙GLB，共15项字节相同；这是Git对象证明，不冒充全森林分片HTTP复验。

此前原生受测成品有58/58 GUT、928断言、正常12594tick/20.99仿真分钟与1009命令帧独立回放一致、聚落升级15/15和创作台27/27等独立证据。本次没有再运行游戏或重新测GPU。精修仅覆盖建造者、住宅、农田和自然景物，其余单位/建筑仍原型；既有100单位夹具全帧P95 4.635ms，但Sim P95 4.257ms未过2ms，探索揭图有长帧，整体budget=false。人工完整对局/听感、净机和30分钟稳定性仍未验收，不宣称AAA或稳定60FPS。

本轮**不发布**2026-10-15《林间来信》河岸、月相与四季候选；正式森林仍为10月13日0.2及原37片，另一个原生工程的本地记录和存档保持。

## 保留的失败与证据入口

- 主站首轮archive上传连接失败，原Sites15继续服务；保持相同源和归档后重试成功保存、发布Sites16。
- Sites插件自动由1.0.0更新到1.0.1，旧脚本路径消失导致F首轮打包失败；读取当前技能并沿正式helper重试后成功。
- 官方npm.cmd曾错误解析项目本地npm-prefix/npm-cli；改用E盘任务专属shim指向已有D盘Node/npm，未改全局环境或安装新软件。
- GitHub首次创建请求出现SSL UNEXPECTED_EOF；先查仓库存在状态再重试，只创建一个私有仓库，没有改TLS/安全设置。

本地证据为 `output/frontier-release/cloud-release-progress.json`、`platform-ci-verification.json`、`browser-public-blob-final/report.json` 和 `teardown.json`；原生发行/附件/SHA证明位于独立工程 `output/release-20261015`。Local→F及正式浏览器的两份实际QA下载文件各56,694,332字节/SHA15a4仍保留，没有删除或移动；原report的retainedZipCopy:false只表示没有额外saveAs副本，不表示临时下载已清理，审计见 `download-artifact-preservation.json`。这些文件不是回退备份。本任务owned Vite已正常Ctrl+C退出，PID/4177监听为0，owned Edge为0；EBUSY开发watcher及首次teardown写入失败按原证明保留，不称产品下载失败。没有操作其他服务或用户窗口、删除/回收站或新增本地回退ZIP。

发布沿用已授权的[官方Sites技能](C:/Users/38327/.codex/plugins/cache/openai-curated-remote/sites/1.0.1/skills/sites/SKILL.md)及其源码/归档流程。下载参考[MDN postMessage](https://developer.mozilla.org/en-US/docs/Web/API/Window/postMessage)、[FileSaver.js（MIT，仅设计参考）](https://github.com/eligrey/FileSaver.js)；增量SHA使用固定`@noble/hashes`2.4.0/MIT。软件与素材流程继续免费，源码私有、成品公开；GitHub的版本历史和已保存的云归档用于版本引用，没有新增本地回退备份。

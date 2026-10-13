# 林间来信 v0.2 发行契约

原生游戏版本0.2.0，平台应用版本0.9.0。2026-10-13用户已预览并明确授权推送GitHub及正式网址发行；本文是源码与路径约定，实际发布结果、云端版本和验证范围另记 `PROJECT_STATUS.md` 与发行证据，不由本文件推定已经上线。

## 2026-10-13 正式发行结果

《林间来信》0.2.0与平台0.9.0已正式公开发行。主站 [games.soldavia-demo.com](https://games.soldavia-demo.com/#/games/forest-letters) 为Sites15，部署 `appgdep_6acdc5d75e7c8191b8cbe1a0931f861d` 于2026-10-13 13:47:19（Asia/Shanghai）实际succeeded；正式源码与`v0.9.0`固定为 `3465f328c23b9b01cf4b8dabaee99a73fb2221de`。后续本段文档提交只更新源码说明，不移动标签、不重新发布主站。

新C/D/E资源卷各为Sites1并实际succeeded，各有完整云archive17文件/251,688,960字节；三卷的固定源码提交分别为C `a5cefdf3cf7bce0479d79e6393ffc54e5784cf86`、D `142a5d8fd05447950a46ce4734075899d12f1eae`、E `03ce25a9bde450fb8ee2e1118292d436de535029`。主站完整云archive97文件/95,508,480字节，公开dist96文件/95,430,338字节。旧Sites14、旧A/B、0.1下载和旧标签保留；未改DNS或仓库private属性。

正式Edge定向UI14项通过，包括桌面与390/320手机布局、实际成品原图、启动器真实点击下载事件及2,235,392字节/MZ/SHA256 `cd93d18922ea57c3bc1348e6b2410e365a7ebdc81009b0668c5885ec78d5f7c3`、旧古庙标题与canvas；保留1条既有shader precision warning，不称全程零warning或十关重玩。

正式Edge实际37片全部HTTP200，36跨源桥ArrayBuffer与主站037合计767,505,477字节、完整SHA256 `96b40890911ef2d8f014d2291d3b8cca1ff65c340345a82c3fb8918901af9ecf`通过。此次采用明确的自动FileSystemAccess兼容增量hash sink，未另存大ZIP，不能冒充人工系统保存对话框或磁盘ZIP/CRC。原脚本整体false保留，原因是额外错误要求页面所有iframe为0；独立fresh页在任何下载前已实际存在1个Cloudflare about:blank iframe（`__CF$cv$params`及`/cdn-cgi/challenge-platform/scripts/jsd/main.js`），应用固定title下载frame为0。原完成时未保存剩余frame身份，因此不单独宣称实测完成后managed-frame为0；应用finally清理的源码与fresh补验分别记录，不为修QA重复下载整包。

独立原生HTTPS审计44/45对象通过，031仍失败且12个失败尝试保留；它不覆盖或否定独立浏览器完整流的成功，也不改称直接HTTP全过。已编译启动器7项运输检查独立通过：四固定来源001/013/025/037实际75,445,317字节及4份缓存复用；完整ZIP只本地只读SHA，未再次下载37片、未测031、安装/协议注册或UE链。完整原生功能/画质/性能边界仍以原生发行报告为准。

## 版本与启动入口

- 游戏：`downloads/forest-letters/releases/v0.2.0/manifest.json`，分片使用同目录 `ForestLetters-Windows-v0.2.0.zip.partNNN`。
- 启动器：`downloads/noctis/releases/v0.2.0/launcher-manifest.json` 与 `NoctisLauncherSetup.exe`；schemaVersion1、version0.2.0，保留实际字节大小和SHA256验证。
- 唯一新启动URI：`noctis-games://launch/forest-letters?version=0.2.0`。新页面不调用旧的无版本URI。旧0.1启动器严格拒绝query，因此旧版玩家需安装新版启动器升级，避免误开旧0.1游戏。
- 游戏清单保持schema1/status ready，但新版必须使用独立版本路径与新建Sites固定资源卷。源码注册固定origin/桥路径及版本布局；清单不能提供任意origin或command。
- 旧0.1根游戏清单、25片路径、旧root启动器两文件及A/B资源卷保持。新包不覆盖旧路径、不移动旧标签，也不把旧包重标0.2。

## 平台变更与验证边界

平台同步默认目录JSON/fallback，并只升级逐字段等同旧0.8内置森林条目的记录，个人编辑、收藏和新增槽位保留。古庙游戏及其IDs、存档、资源和入口保留。

页面介绍v0.2的坐姿/活动对话、跳跃、水流/湖面/快艇、昼夜天气和新来信。三张新原图来自实际Windows成品的 `LivingWater-20261013-130427` 自动夹具，保留界面与原图，来源字节证据为本地 `output/release02/screenshot-source-proof.json`；本批是真正cooked实机截图，但不是人工全程录像。人物动物仍为原型，不承诺3A画质或稳定60FPS。

源码单元检查与真实成品、公开网络、iframe嵌入及安装/协议/运行链分别记录。旧0.1的真实25片/520,978,681字节SHA契约仍运行，但不得作为新0.2发行包字节验证。实际ZIP为767,505,477字节，SHA256 `96b40890911ef2d8f014d2291d3b8cca1ff65c340345a82c3fb8918901af9ecf`，37片：前36片20MiB，末037为12,530,757字节。固定新卷C001–012、D013–024、E025–036，主平台同源037不带volume。C/D/E已由Sites实际创建，固定origin分别为 `https://noctis-forest-download-c.xiaoandy16.chatgpt.site`、`https://noctis-forest-download-d.xiaoandy16.chatgpt.site`、`https://noctis-forest-download-e.xiaoandy16.chatgpt.site`；源码首次冻结时资源卷刚创建；最终C/D/E Sites1与主站Sites15已实际部署，发行结果及验证边界见上节。

## 公开发行顺序

核对原生新cooked成品及ZIP字节 → 制作新启动器 → 生成真实版本清单与分片 → 创建/公开并部署新的固定资源卷 → HTTP与逐片SHA验证 → 发布引用它们的主平台 → 真实浏览器完整下载/启动器文件/旧古庙定向回归。资源卷和主站是独立版本，不是原子事务；旧A/B云端版本保留，正式运行不依赖个人电脑开机。

沿用原创iframe桥及已核许可的参考思路，未新增复制依赖。安全依据：[MDN postMessage](https://developer.mozilla.org/en-US/docs/Web/API/Window/postMessage)、[Transferable objects](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Transferable_objects) 与 [Microsoft iframe-bridge（MIT，仅组织思路）](https://github.com/microsoft/iframe-bridge)。本轮是已有发行链的适配，未新增美术软件或付费服务。

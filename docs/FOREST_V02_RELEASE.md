# 林间来信 v0.2 发行契约

原生游戏版本0.2.0，平台应用版本0.9.0。2026-10-13用户已预览并明确授权推送GitHub及正式网址发行；本文是源码与路径约定，实际发布结果、云端版本和验证范围另记 `PROJECT_STATUS.md` 与发行证据，不由本文件推定已经上线。

## 版本与启动入口

- 游戏：`downloads/forest-letters/releases/v0.2.0/manifest.json`，分片使用同目录 `ForestLetters-Windows-v0.2.0.zip.partNNN`。
- 启动器：`downloads/noctis/releases/v0.2.0/launcher-manifest.json` 与 `NoctisLauncherSetup.exe`；schemaVersion1、version0.2.0，保留实际字节大小和SHA256验证。
- 唯一新启动URI：`noctis-games://launch/forest-letters?version=0.2.0`。新页面不调用旧的无版本URI。旧0.1启动器严格拒绝query，因此旧版玩家需安装新版启动器升级，避免误开旧0.1游戏。
- 游戏清单保持schema1/status ready，但新版必须使用独立版本路径与新建Sites固定资源卷。源码注册固定origin/桥路径及版本布局；清单不能提供任意origin或command。
- 旧0.1根游戏清单、25片路径、旧root启动器两文件及A/B资源卷保持。新包不覆盖旧路径、不移动旧标签，也不把旧包重标0.2。

## 平台变更与验证边界

平台同步默认目录JSON/fallback，并只升级逐字段等同旧0.8内置森林条目的记录，个人编辑、收藏和新增槽位保留。古庙游戏及其IDs、存档、资源和入口保留。

页面介绍v0.2的坐姿/活动对话、跳跃、水流/湖面/快艇、昼夜天气和新来信。三张新原图来自实际Windows成品的 `LivingWater-20261013-130427` 自动夹具，保留界面与原图，来源字节证据为本地 `output/release02/screenshot-source-proof.json`；本批是真正cooked实机截图，但不是人工全程录像。人物动物仍为原型，不承诺3A画质或稳定60FPS。

源码单元检查与真实成品、公开网络、iframe嵌入及安装/协议/运行链分别记录。旧0.1的真实25片/520,978,681字节SHA契约仍运行，但不得作为新0.2发行包字节验证。实际ZIP为767,505,477字节，SHA256 `96b40890911ef2d8f014d2291d3b8cca1ff65c340345a82c3fb8918901af9ecf`，37片：前36片20MiB，末037为12,530,757字节。固定新卷C001–012、D013–024、E025–036，主平台同源037不带volume。C/D/E已由Sites实际创建，固定origin分别为 `https://noctis-forest-download-c.xiaoandy16.chatgpt.site`、`https://noctis-forest-download-d.xiaoandy16.chatgpt.site`、`https://noctis-forest-download-e.xiaoandy16.chatgpt.site`；本源码文档冻结时资源卷刚创建，是否公开部署、云端版本及HTTP验证以独立实际发行证据为准。

## 公开发行顺序

核对原生新cooked成品及ZIP字节 → 制作新启动器 → 生成真实版本清单与分片 → 创建/公开并部署新的固定资源卷 → HTTP与逐片SHA验证 → 发布引用它们的主平台 → 真实浏览器完整下载/启动器文件/旧古庙定向回归。资源卷和主站是独立版本，不是原子事务；旧A/B云端版本保留，正式运行不依赖个人电脑开机。

沿用原创iframe桥及已核许可的参考思路，未新增复制依赖。安全依据：[MDN postMessage](https://developer.mozilla.org/en-US/docs/Web/API/Window/postMessage)、[Transferable objects](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Transferable_objects) 与 [Microsoft iframe-bridge（MIT，仅组织思路）](https://github.com/microsoft/iframe-bridge)。本轮是已有发行链的适配，未新增美术软件或付费服务。

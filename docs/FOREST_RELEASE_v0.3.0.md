# 林间来信 0.3 / NOCTIS 0.11 分发记录

2026-10-20 用户明确要求发布到既有网站。主站沿用 `appgprj_6abf9b28123c8191b75bb8e1b9c59dcd`、`https://games.soldavia-demo.com` 与 public audience；不改 DNS。原生源码仓继续 private。本文先记录已完成的发行准备，实际云端版本/公开验收见后续发布回执，不能把本文或 GitHub CI 当作已发布。

## 发行合同

原生不可移动标签 `v0.3.0` 指向 `61b9f4e817427df053a299fdb5f52be8c47e8e33`，源码 CI #10 / run39351137939 completed success。实际 Windows 成品 `Windows-v0.3.0-v3` 内层EXE SHA `71d165e257db3a8caddb9d9f8718cc54d64338a340f4e3b5f4fd583247c94d17`。原生源码/默认开局/实际验收边界详见私有原生 `Docs/RELEASE_v0.3.0.md`。

新 ZIP 2,138,423,307 B / SHA256 `757e4a29c08863f3636ece6a601991a252778601761241a6e8cbf413d019431b`，102 × 最多20MiB片段。G–N各12片、O97–101、主站102；实际102片重组SHA通过，每卷公开文件有精确allowlist并小于256MiB展开限制。版本化清单 `downloads/forest-letters/releases/v0.3.0/manifest.json`。旧0.1根清单/25片、0.2版本清单/37片及A–E源不替换，边境F与古庙不变。

新版启动器 2,286,080 B / SHA256 `35c7298a3039b14943ce292ac32b01de92d03dda0442cadb50fd0ebac60e395e`，版本化入口 `downloads/noctis/releases/v0.3.0/`。主URI精确为 `noctis-games://launch/forest-letters?version=0.3.0`。旧0.1/0.2已安装游戏只按内嵌旧文件清单、旧安装记录与受控路径验证启动，不扫描任意路径或调用旧启动器。使用独立0.3存档目录，合法0.2双槽优先复制且不覆盖新版已有槽。旧两个发行启动器字节保留。

浏览器直接写盘同时逐片与增量整包 SHA 校验，512MiB普通内存上限保持。复用已安装的 `@noble/hashes` 2.4.0、MIT，官方参考 https://github.com/paulmillr/noble-hashes ，没有新增依赖或安装工具。

## 实测范围

原生 cooked 功能70/0、NullRHI导航6/0、RHI导航6/0、田野动物/材质/毛发/月光/星空/控制台599/0分别记录；不相加成完整质量门。发布默认启用升级内容，保持Day0/06:00、阿岚原故事解锁和正常操作，预览快捷键不默认开放。普通解压包根bootstrap无QA或内容预览开关确认LivingWorld03/schema2/gen0/Day0/06:00、异步导航true与2048 tile，限时正常退出。

启动器81/0离线检查，实际完整ZIP解压64/64并逐项SHA通过。不包括HKCU安装、OS协议到游戏全链或净机安装，不把纯值/夹具测试写成这些验收。

平台主检查153/0、素材工作台4/0、TypeScript/Vite及素材构建通过；原古庙大chunk提示保持。最终实际Edge本地专项14/14：桌面1920、手机390/320、三张新成品截图、真实安装器下载MZ/完整大小/SHA、旧0.1清单及古庙标题canvas。初次导航超时和复制旧QA脚本的旧URI断言失败保留，修正脚本后独立补验；不是发布后HTTP全片或实体手机验收。

截图从 `Countryside-20261020-085154` 真实cooked原图逐字节复制，来源与SHA见本地 `output/release03/screenshots.json`；使用自动测试视角/时刻，没有生成或修饰图片。人物/动物来源按实际Epic/CC BY4/CC0/OFL条款随包保留，不把整体游戏写成CC0。

完整照片级与稳定60仍未通过；最终新构建未做新30分钟性能验收，旧V5 P95 18.23ms超过16.7ms。首次资源准备可能卡顿，手机APK继续暂停。

## 发布进行中

写入本记录时，新资源源仓正在同步，主站尚未切换，正式仍平台0.10.0/Sites16与游戏0.2。待资源卷保存、云归档、部署和公开字节验证完成后，主站最后发布0.11.0。多个Sites独立发布，没有原子自动部署或一键回退；不依赖个人电脑开机提供正式下载。各尝试/失败/补验保留于 `output/release03`。

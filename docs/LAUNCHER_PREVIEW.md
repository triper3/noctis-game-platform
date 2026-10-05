# 林间来信网页启动器候选

用户于2026-10-05预览后批准当前候选源码提交；正式平台仍为0.8.0 / Sites14。本文件不代表云端发布、Windows安装或系统协议链已经通过。后续质量样板继续先预览，再由用户批准推送与发布。

## 前端契约

- 固定原生入口为 `noctis-games://launch/forest-letters`，不从URL、清单或用户输入拼接目录、参数、命令。普通点击/键盘Enter直接交给浏览器的原生链接导航；网页只显示“已发出打开请求”，不通过失焦或等待时间判定安装与启动成功。
- 小安装程序为 `downloads/noctis/NoctisLauncherSetup.exe`；清单为同源 `downloads/noctis/launcher-manifest.json`。schemaVersion1、statusready、version、fileName、path、bytes、sha256必需；文件名/相对路径固定、大小2字节至64MiB。Root生成真实安装程序与清单，前端不制造ready。
- 前端读取清单并HEAD核对实际文件可用，HTML/JSON占位返回和已声明的错误长度会被拒绝。点击下载后只获取这个小安装程序，实际长度、MZ签名与SHA256通过后才触发普通浏览器下载；支持取消和失败重试。主流程不再在浏览器拼接整个游戏。
- Windows桌面有“下载启动器 / 已安装，启动游戏”。手机与其他系统只显示介绍及实际截图。网页不调用registerProtocolHandler，不注册Windows协议、不要求常驻本地HTTP服务。
- 原完整ZIP流程保留在折叠备用入口，25片技术说明再折叠。原完整游戏成品字节与原生游戏不改，不为这次前端验证重复下载整个ZIP。

## 本地候选预览

仅 `VITE_LOCAL_REVIEW=launcher-20261005` 且主机精确为localhost或127.0.0.1时显示“本地候选预览 · 尚未发布”。该标记不激活安装或伪造ready。独立构建到忽略目录 `output/launcher-preview-20261005/dist-review`，不覆盖正式dist。Root负责启动4178服务和让用户预览。

批准的现有game-ui-ux与Playwright继续使用，复用已装Edge和Playwright runtime，不下载安装软件或修改注册表。新的QA证据放 `output/launcher-preview-20261005`。真实安装文件的浏览器下载、大小/SHA、键盘与响应布局可测；URI点击测试会在QA页面阻止外部启动并记录固定href，不伪称系统安装/协议/UE启动链验证。

## 借鉴与许可

只采用设计思路，无源码复制或新增依赖：

- [Microsoft Windows URI activation](https://learn.microsoft.com/en-us/windows/apps/develop/launch/handle-uri-activation-dotnet)：浏览器导航与Windows原生协议处理的职责边界。
- [Microsoft WindowsAppSDK Samples](https://github.com/microsoft/WindowsAppSDK-Samples)，[MIT许可](https://github.com/microsoft/WindowsAppSDK-Samples/blob/main/LICENSE)：只读参考activation模式，本前端不引入AppSDK或复制其实现。
- [MDN anchor](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/a)：原生链接导航、键盘Enter与普通下载。
- [MDN SubtleCrypto digest](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/digest)：在安全上下文校验小安装文件SHA256。

本机小范围检查：`node --experimental-strip-types --test src/forest/launcher-client.test.ts`、`tsc -b`与候选Vite构建；实际预览证据以QA报告为准。

## 2026-10-05 本地验收

预览保留在 [本地候选页面](http://127.0.0.1:4178/#/games/forest-letters)。仅本地构建，正式dist的index.html哈希前后保持`c27974302f7eb5ee853ca48a0d342a34e4fb65c03e6194f4badbc312bc0a3b65`；未推送或发布。

- 辅助函数12/12、准备态5/5通过；取消与损坏响应使用Playwright临时route，原始服务器文件未修改。此两项负例针对先前e16候选，不冒充最终二进制的独立重复测试。
- 最终候选安装程序2,220,544字节，SHA256`8286f4a61007c743f0012bd6372a58764b071c837047a49284850114d19b1749`。真实普通浏览器download事件、completion无错误、saveAs与完整SHA通过，证据`output/launcher-preview-20261005/final-download-diagnostic-report.json`。安装程序未执行。
- 最终页面7/7通过：桌面1440×900、手机390×844、三张1440×900实机图的contain完整显示、折叠备用入口、平台卡片打开与返回、固定URI鼠标与键盘请求。下载项复用上述已完成实际浏览器证据，未再下载。URI测试仅在QA页面捕获并阻止外部默认导航，不是Windows协议注册/UE启动链验收。手机为浏览器尺寸模拟，没有实体手机测试。
- 最终console无error/warning、无pageerror；3条Edge lazy-image info保留。1次安装文件HEAD的`net::ERR_ABORTED`也保留，实际ready核对与GET下载均通过，不宣称零网络失败。
- 原QA定位不准确引起的30秒工具超时/kernel reset、旧profile两次final saveAs时browser关闭，以及首轮截图等待原站Google字体7秒超时，均保留在独立报告。改用新的独立QA profile完成实际下载，没有修改浏览器安全配置、清除profile或删除文件；未确定旧profile关闭的根因。
- `final-browser-qa-report.json`为最终页面报告，`teardown-report.json`实际核验owned Edge与QA脚本剩余0；本轮pages/context/browser正常关闭。Root持有4178服务PID5084仍监听，供用户预览；缓存、下载和旧失败证据保留。

截图为同目录`desktop-final-launcher.png`、`mobile-final-introduction.png`、`desktop-final-hero.png`、`mobile-final-hero.png`和两张`*-final-gallery.png`。准备态与负例截图继续保留。用户认可前不推送或发布，也不把预览可下载等同于已安装。

## 已打开页面的旧清单修复

2026-10-05 用户真实预览页仍显示先前e16安装程序SHA，但4178服务已提供最终8286文件。原实现只在页面挂载时读取清单；后台更新候选文件后点击下载，会按旧2,220,032字节检查新2,220,544字节响应，错误地显示“启动器文件尚未准备好”。实时服务HEAD和GET实际均200、application/octet-stream，GET大小与8286完整SHA匹配。此前新页面验收未覆盖已打开页面跨候选更新，此缺口保留。

现在`prepareLauncher`在挂载和每一次点击时重新以no-store读取固定同源清单，保持16KiB上限、JSON/schema/path验证与实际HEAD检查。点击取得最新清单后更新页面信息，并用该次清单校验实际GET的大小、MZ文件头和SHA。准备或下载出错后再次点击会重新准备，不复用失败结果；取消、重复点击和离开页面的abort继续保留。没有放宽实际校验、修改安装文件或服务。

针对单元测试16/16和TypeScript通过，新增同版本旧快照→新文件、准备失败后的重新读取、无效/过大清单拒绝与准备阶段取消。Root负责候选重新构建和真实Edge回归，记录在`output/launcher-stale-fix-20261005`；本段不把单元模拟视为真实浏览器通过。参考[MDN Request.cache](https://developer.mozilla.org/en-US/docs/Web/API/Request/cache)的no-store网络读取语义，没有复制代码或增加依赖。

Root已完成133/133标准检查、TypeScript与独立候选构建；真实Edge专项7/7通过。页面挂载阶段临时route模拟原用户的e16清单与HEAD，点击后恢复实际HTTP，未经刷新取得当前8286文件，download事件/failure=null/saveAs/2,220,544B/完整SHA通过，DOM同步最新清单。另一GET仅在内存翻转byte100，实际大小保持，校验失败且没有新增download事件；错误可重试，手机390×844无Windows入口，pageerror0。实际服务器EXE/清单不改。证据`browser-qa-report.json`及图审`stale-recovered.png`均在上述独立目录；本次不重复原生整包或UE验收。

用户实际IAB页先读到e16与报错，刷新点击后真实文件已保存到`E:\Users\38327\Downloads\NoctisLauncherSetup.exe`，21:16:26写入、大小/SHA8286一致；CUA的download事件API仍30秒超时，作为工具边界保留，不能称该API成功。用户原tab随后再次刷新到已构建修复版。只有本地预览更新，正式站、EXE和游戏包字节、Git HEAD、云端版本均不变。owned专项Edge/Node实际剩余0，4178/PID5084继续供用户审核；未执行安装或注册HKCU。

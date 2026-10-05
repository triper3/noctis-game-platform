# 林间来信：Windows下载分发

记录时间：2026-10-05，Asia/Shanghai。本文描述两卷Sites静态资产与iframe桥的架构和验证要求。每轮实际云端版本与结果以本地 PROJECT_STATUS.md、output/deployment/forest-live-proof.json 和浏览器报告为准；本文不作为实时部署台账。原生游戏为独立Windows成品，网页提供介绍与下载，不在浏览器运行UE，也不是云端串流。

## 产物和站点

原生工程位于`E:\UnrealProjects\ForestLetters`，私有源码为`triper3/forest-letters`。最终Development成品经过独立cooked夹具75项/32阶段、0失败及四张选定场景画面复核；这不等于听感、净机、真实全屏失焦、人工全流程或长期性能通过。本方案不改用Shipping、不缩减美术或改变成品字节。

| 字段 | 固定值 |
| --- | --- |
| ZIP | `ForestLetters-Windows-v0.1.0.zip` |
| ZIP大小 | 520,978,681字节 |
| ZIP SHA256 | `9170979bffdfa26e2b129230e550968ae44ee555b284d339e2a3a957521f859b` |
| 分片 | 001–025；前24片各20,971,520字节，末片17,662,201字节 |
| 本地源 | `E:\UnrealProjects\ForestLetters\Builds\Distribution\v0.1.0`；平台`public/downloads/forest-letters`保留实际片段与清单 |
| 平台 | `https://games.soldavia-demo.com`；原始站`https://noctis-games.xiaoandy16.chatgpt.site` |
| 卷A | `appgprj_6ac35539e0dc81918abdb159b56bc110`；`https://noctis-forest-download-a.xiaoandy16.chatgpt.site`；001–013，272,629,760字节 |
| 卷B | `appgprj_6ac3555a91488191a46b20194ceabaa5`；`https://noctis-forest-download-b.xiaoandy16.chatgpt.site`；014–025，248,348,921字节 |

A/B已创建并设置public audience，配置入口为`/download-bridge.html`。这里的URL为已配置来源，不表示已发布或HTTP可用。两卷与主平台继续使用Sites，不迁移托管商或更改现有DNS；公开传输文件不改变NOCTIS与ForestLetters源码私有属性。

`vite.config.ts`的生产构建保留图片、音频、模型与下载清单，排除`downloads/forest-letters/ForestLetters-Windows-v<version>.zip.partNNN`大分片；开发模式仍可读取本地public素材。两个卷只提供自己的分片、桥和发行说明，不能把每卷来源包重新包含完整25片。卷的本地制作目录是`E:\UnrealProjects\ForestLetters\Builds\Hosting\v0.1.0\volume-a`和`volume-b`，发布文件在各自`dist`，它们是本轮传输用途的产物，不是新增本地回退包。

## 清单与数据流

平台同源读取`downloads/forest-letters/manifest.json`，先在256KiB边界内读取并验证schema1/status ready、版本、文件名、总大小、连续index、固定path、各片大小与SHA。`ready`表示本地字节已经核对，不是公开托管状态。版本0.1.0的25片必须全部使用文件卷映射：1–13为`a`、14–25为`b`；清单不能提供任意origin或桥地址。

`src/forest/download-manifest.ts`固定两个HTTPS origin和`/download-bridge.html`，`src/forest/download-bridge.ts`为每次用户下载建立独立会话，顺序复用各卷iframe。父页面不跨源fetch分片：子iframe在自己的origin读取自己的白名单文件，再把ArrayBuffer传回父页面。因此不依赖文件`Access-Control-Allow-Origin`头，也不使用SharedArrayBuffer或COOP/COEP共享内存桥。这不会绕过访问权限；文件卷本身必须公开且允许被平台嵌入。

父端iframe隐藏、不可聚焦、`sandbox="allow-scripts allow-same-origin"`，使用`referrerPolicy="no-referrer"`。正式HTTP仍需验证Sites返回的CSP/frame-ancestors、X-Frame-Options、脚本类型与静态文件响应，不能由本地源码推导云端嵌入一定成功。

协议固定为`noctis-forest-download-v1`：hello/ready建立会话，fetch/part读取片段，cancel取消当前请求，error报告有限长度错误。两侧都使用精确targetOrigin，不发送到`*`。

| 校验 | 父端 | 子卷 |
| --- | --- | --- |
| Window与origin | event.source必须是该iframe.contentWindow，event.origin必须等于固定卷origin | event.source必须是window.parent，event.origin必须在固定父白名单 |
| 会话 | protocol、volume、随机nonce与当前会话一致 | hello固定origin/nonce；随后消息必须匹配，nonce为UUID或32位hex |
| 请求 | hello响应匹配helloId；片段响应匹配唯一pending requestId | requestId必须为UUID；同卷只允许一个active读取，拒绝近期重复编号 |
| 文件 | path/index/volume来自验证后的清单；返回path/bytes与当前片一致 | path必须存在于编译时固定白名单，bytes必须与固定记录一致，URL必须是自身精确origin/path，无query/hash |
| 字节 | ArrayBuffer类型、实际长度与清单一致且≤20MiB，随后核对SHA256 | HTTP200；若含content-length必须精确一致；流累计严格不超该片字节，结束长度一致并先验SHA256 |

子卷固定父origin白名单只有以下四项，不按后缀、子域名或端口通配：

- `https://games.soldavia-demo.com`
- `https://noctis-games.xiaoandy16.chatgpt.site`
- `http://127.0.0.1:4177`
- `http://localhost:4177`

后两项供本地QA使用，仍要求父Window、nonce、requestId及固定文件白名单。它们不是正式托管，不要求用户启动本机服务器。源码侧白名单是桥协议限制，不是让公开片段变成私密文件的权限机制。

## 大小、保存与取消

每片最大20MiB，子端预分配清单规定的Uint8Array并逐块检查，禁止无界response.arrayBuffer读取。子端使用同源fetch、`credentials:"omit"`、`redirect:"error"`，验证最终响应路径；完成后用`postMessage` transfer列表转移ArrayBuffer所有权，发送端的原buffer不再可用。传输不转换为base64或巨大字符串。

平台对每片再次SHA256验证后才写入或保留。支持`showSaveFilePicker`时在原点击手势内请求目标文件，顺序写入；该路径完成条件为每片SHA/长度通过和writer.close，并没有再次读回完整磁盘ZIP计算全包SHA。普通下载路径保留片段、合成Blob并检查完整ZIP SHA，再触发浏览器保存。普通合成允许总大小至512MiB，清单总大小最高4GiB的支持仅可用于流式保存；单片20MiB边界不表示普通下载整包只占20MiB内存，不承诺全浏览器内存峰值。

握手超时30秒，单片请求与子端fetch超时180秒。取消/页面卸载时父端AbortSignal终止会话；有pending请求时发送相同requestId的cancel，清理iframe、计时器、消息监听和挂起Promise。子端只取消匹配active requestId，使用AbortController停止fetch；pagehide也停止active读取。cancel没有ACK，父端不等待ACK而释放浏览上下文。保存writer发生失败时abort；普通路径未完成不触发ZIP保存。重试使用新会话，没有跨会话断点续传功能。实际浏览器覆盖范围由每轮报告单独列出。

## 验证与发布边界

原始同源本地Edge完整25片下载与完整重试通过，`output/forest-qa/download-ready-ui-report.json`记录7/7，`download-zip-audit.json`记录实际520,978,681字节ZIP的SHA与52项解压/CRC通过。该浏览器证据来自localhost4177，不是新跨源iframe桥，也不是云端下载通过；系统保存对话框/FileSystemAccess真实写盘与实体手机未测，下载物未另行提取启动。Windows成品直接运行具有独立原生工程证据。

两卷`artifact-check.json`为本地status pass：A13片、B12片，源字节/大小/SHA匹配。各卷`local-qa-report.json`另记录11项Node VM协议合同通过：真实20MiB片SHA与ArrayBuffer传输、非法origin/source/nonce/path/bytes拒绝、单active与重放、超界流取消、错SHA拒绝、cancel/pagehide，以及25本地片重组为上述完整ZIP SHA。报告的`networkPerformed:false`和`browserEmbedVerified:false`明确没有云端网络或真实嵌入；VM合同不是浏览器实际传输与保存。正式发布必须另保留以下实际证据：

1. 每卷成功部署记录、公开audience和固定origin；桥HTML/JS与25片正式HTTP、类型、大小和逐片SHA。
2. 正式父平台嵌入两卷，完成真实25片下载、实际保存ZIP的完整SHA/CRC；不能只检查按钮或单个片段。
3. 新桥取消、超时/错误、损坏字节拒绝与未改完整重试；错误Window/origin/nonce/requestId/path/bytes消息不应推进下载。
4. 实际云端源码引用、平台与A/B三个版本的对应关系；旧古庙及平台入口仍可访问。

主平台、A、B是三个独立发布，没有自动跨站原子事务或自动一键回退。更新先保留旧云端资源卷版本及对应清单，再部署并核对新卷，最后发布引用它们的主平台；恢复时也须协调三个版本。GitHub历史、标签、CI成功以及创建public项目都不能代替已验证的自动发布/回退。本文不授权删除旧卷、分片、本地证据或已有文件。

## 失败记录与参考

Sites11因锁文件npm镜像依赖源被判private/unsupported失败。80项resolved只把npmmirror主机换为registry.npmjs.org，版本、integrity及依赖树不变；官方精确版本metadata.integrity与tarball HTTP200逐项核对，证据为`output/forest-qa/registry-source-proof.json`。

Sites12对应平台源码`0a5cd98887301c0f66991762e07be951d2f86ef0`，Cloudflare Sandbox Worker处理含完整520,978,681字节发行资源的网站archive时失败500：`Cannot create a string longer than 0x1fffffe8 chars`。这里是archive处理字符串上限，不是原生游戏或ZIP CRC失败，也不是ZIP字节数本身超过512MiB。分卷方案保留失败历史，不改变包体来掩盖问题。

本桥为原创实现，没有安装桥接依赖或复制示例源码。设计只读参考以下主来源：

- [MDN Window.postMessage](https://developer.mozilla.org/en-US/docs/Web/API/Window/postMessage)：精确targetOrigin、检查event.origin与event.source、核对消息结构。
- [MDN Transferable objects](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Transferable_objects)：ArrayBuffer所有权转移及发送端detachment。
- [Microsoft iframe-bridge](https://github.com/microsoft/iframe-bridge)，原仓库[MIT许可](https://github.com/microsoft/iframe-bridge/blob/main/LICENSE)：仅借鉴iframe请求/响应组织思路，未引入其包、代码或其测试通过结论；原许可不覆盖本游戏引擎与美术。

游戏包保留中文使用说明、开始CMD、完整Noto OFL和CC0作者来源；这些许可不覆盖整套UE运行时。资产与原生QA范围见私有ForestLetters工程的`Docs/ART_SOURCES.md`与`Docs/RELEASE_VALIDATION.md`。

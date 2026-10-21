# 林间来信 Windows 0.5.0

2026-10-21，Asia/Shanghai。用户已明确授权推送与更新网站。本轮已实际发布并完成验收：游戏0.5.0、平台0.13.0 / Sites20，启动器继续0.5.0。正式入口 https://games.soldavia-demo.com/#/games/forest-letters 。精确云回执见 RELEASE_v0.5.0-cloud-progress.json。

0.5 延续已接受的 Living05 V2：修复 Lumen 缓存曝光与实时天空捕获不一致、控制台调时后的旧日程目标、路径切角和门廊台阶卡住；四伙伴共71段情感与情境离线中文合成对白，按场景选择并减少近期重复。原有9段动物录音、小屋日程、四季、故事与存档保留。Qwen3-TTS 的 Apache 2.0 许可与 NOTICE 随包保留。

## 正式成品与验证

- 成品 `Builds/Windows-v0.5.0-v3`，接受记录 `Saved/Reports/Windows-v0.5.0-v3-accepted.json`；2,755个冻结输入。EXE SHA256 `55c6b9d7b312751f76048f3b83805ef7e480e393b1e04087f262a43527faef62`。
- UAT 250.91秒、OS0；真实 cooked 导航/曝光65/0、对白54/0、引擎声音20/0、默认玩法与存档70/0，四组分别记录，不相加。普通玩法没有预览跳时/传送参数。七组源码契约通过。
- V1/V2 编译失败记录保留；V3修复匿名全局 Extent 名称与UE unity构建局部变量冲突。并未把失败尝试写成通过。
- 本地10个CMD入口已绑定正式05成品，实际从无关工作目录经CMD --inspect 10/0。预览仍使用 Saved/Preview/Living05，旧存档未移动或覆盖。
- 自动声音PCM与对白变化检查不等同全部台词人工听感验收。完整口型、净机/HKCU/桌面协议全链和全场景稳定60未验收；当前性能预算检查未通过。

## 冻结分发合同

完整ZIP 2,146,853,242B，103片，SHA256 `495dd9d4b85b39b6a3ee965ab75fe4441e1f059857eda5690df1577ac5871b60`。71文件清单13,216B，SHA256 `0995d82731b7bcc8157a0c5dc953921a7a6bb8850c6ed8fa69362a437d2d7d5f`。已逐成员CRC/SHA与分片组合SHA验证。

从0.4升级改变14项、复用57项。虚拟增量ZIP 2,067,971,893B、99片、SHA256 `afcb85741ef2ff3b3d9d7cafc5b9a8d4d9d545338f1b650bc19798e0be7c4904`；98片与新完整包相同，另有12,762,933B尾片。玩家更新仍需约2.07GB，不是只下载尾片；没有容器内部二进制差分，也没有生成第二个完整增量ZIP。

Y、Z、AA至AF各12片；AG承载97至103片及增量尾片。所有新05二进制均在九个固定资源卷，主站仅保留清单、许可等元数据。先部署并校验资源卷，再发布签名更新服务，最后更新主站；多站独立操作，没有原子部署或一键自动回退。旧0.1至0.4的不可变路径、旧资源卷与边境纪元保持。

继续复用启动器0.5.0，2,438,144B，SHA256 `df8d66bb13bf258385a858d12d968ed4839f52e50a1dd04b549fb4bf77ec1685`。固定URI `noctis-games://launch/forest-letters?version=0.5.0`。已有0.5启动器可直接检查更新；旧启动器先升级。生产私钥继续保存在原有云端环境，不读取、不打包、不另建本地私钥。

GitHub两仓保持private，源码CI不编译UE、不自动部署。18个旧tag对象实际核对不变；新不可移动tag v0.5.0固定c6ab393f，新平台v0.13.0-publish固定实际Sites20源c2bc01c6。归集规则继续按 Docs/STORAGE_MAINTENANCE.md；同盘移动释放0，由用户手动删除CleanupReady。

## 公开发行与实际更新验收

主站Sites20于2026-10-21 21:47:33（Asia/Shanghai）部署succeeded，实际发布源c2bc01c6859ca26da14d769582ab85dd229eadb0，部署appgdep_6ad8c26aa5a08191b4c32c2d977f381b。完整云归档130文件/134,522,880B，SHA256 e39432286cb91cfd4f92218d50228eafd77569955e4b83c02c2c2efdc6ebac45。Y/Z/AA–AG九卷各Sites1与更新Worker Sites2均完整云归档、部署succeeded；Worker环境revision1和原有云端私钥保持，实际生产签名05通过。所有版本ID、部署ID和归档SHA在云进度JSON。

正式自定义域名和原始域名实际浏览器均显示0.5、71段对白与正确URI；完整包折叠说明显示103片和冻结SHA。两个正式域名实际保存启动器，MZ/2,438,144B/SHA df8d66bb13bf258385a858d12d968ed4839f52e50a1dd04b549fb4bf77ec1685一致，0控制台错误/警告。公开主站保留和新增资源24项最终通过：21项raw字节相等，3份HTML仅多出已精确隔离的Cloudflare脚本，原文每字节不变；首轮2连接失败及定向补验分别保留，不称24份raw相等。

独立测试根的真实原生0.4→0.5安装OS0/pass：生产签名绑定71成员逐项SHA，57文件独立复用；2个预置非个人双槽字节不变且旧槽保留。87片来自先前原生预取，安装本轮12个实际GET/251,658,240B，全部重新按签名/SHA核对；不是99个全新GET。首次同一根签名检查遇到预取操作锁，独立根补验成功，失败记录保留。

完整包独立流式校验OS0/pass：98片复用经上述签名安装绑定的原生缓存，另5个实际GET/91,644,282B；跨预取、安装与完整校验的真实HTTP回执覆盖全部103片，整包2,146,853,242B/SHA495dd9d4b85b39b6a3ee965ab75fe4441e1f059857eda5690df1577ac5871b60通过，未另存2GB ZIP。九卷真实iframe代表片各20MiB、合计188,743,680B通过，父页是允许的本地QA来源；AG首轮timeout后定向成功，不当作正式主站父页完整2GB下载实测。

Azure归档上传300秒超时和Sites接口中断保留；最终使用精确同提交远端构建保存完整云归档。AB第一次Cloudflare Sandbox部署失败，同一版本重试后succeeded。所有临时发布仓Git路由/postBuffer/SSL backend配置已恢复原值；未改系统DNS、全局代理或关闭证书验证。

本轮发行GitHub Release419626372（原生v0.5.0）与419626431（平台v0.13.0-publish）已创建，各0二进制附件；游戏资源托管在Sites。此后的验证工具/交接文档提交不会移动标签或重新部署主站。

## 存储收尾

三批合计1,942文件/41,683,148,827B移至E:\CleanupReady，实际释放0。最终批次E:\CleanupReady\2026-10-21-215626-forest05-final-d1189ccb，独立迁后复核0源剩余/0目标差异，3,401项源输入/当前成品/存档/入口/保留资源SHA不变。旧正式04、本地V2、验证安装运行文件、上传归档、生成dist/下载缓存及239个旧未跟踪分片已归集；当前正式05、全部源码与发布仓.git、许可、所有真实/预览/QA存档、声音模型和venv、活跃DDC及必要QA/失败证据保留。模型环境总数/字节不变，两个pip check通过。硬链接按逻辑字节计数，不能等同手动删除后精确物理释放量。

修复素材工作台每次构建复制约5.65GB旧游戏下载文件的问题；当前构建98文件/64,501,188B，95素材SHA相等且无downloads目录。每轮仍须盘点整个项目历史积累并依验证和依赖归集；不要盲目重复日期固定的清理脚本。精确前后占用、三个批次和CleanupReady当前总量见云进度JSON storage及Saved/Reports/Release05/storage-final.json。

本地证据：Saved/Reports/Release05/acceptance-final.json、cloud-final.json、public-bridges-final.json、final-collection-postmove.json；原生安装/完整包JSON保留在Builds/R04QA各独立根。上述范围不扩展为全句人工听感、完整口型、净机/HKCU/OS协议全链或稳定60验证。

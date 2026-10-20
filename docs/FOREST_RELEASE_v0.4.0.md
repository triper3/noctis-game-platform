# 林间来信0.4与平台0.12发行记录

2026-10-20 23:00（Asia/Shanghai）更新。用户批准接通正式更新、提交推送并发布；平台0.12.0 / Sites19已于22:51:59部署succeeded，正式站103片组合整包SHA与15/15页面烟测通过，本轮发行验收完成。旧下载公开复核为13/14 HTTP原始字节完全一致；剩余0.3许可HTML的原2,909B与云归档保持，线上仅多出CDN注入的938B脚本，精确差异核验通过，不能称14/14 raw相等。旧013首轮连接失败证据保留，定向重试HTTP200/大小/SHA通过。下列本地准备、源码CI、真实原生安装与公开HTTP范围分别记录。

主站实际发布源为`50552441b41e636fe7c574e81fafbd8bcca8ea24`，Sites版本ID `appgprj_6abf9b28123c8191b75bb8e1b9c59dcd~appgver_00c255875b3c8191823496b1faa6038d`，成功部署ID `appgdep_6ad77ff7d3248191aa80317adfac428a`（2026-10-20T14:51:59.214446Z）。完整云归档125文件/134,461,440B，SHA256 `752e24c6520c26cc282bfc0ca2ca26647da40b276b41c6032cafdb531b9926b7`，云文件`file_00000000d3e081f4b451824802a9e756`；实际入口为 https://games.soldavia-demo.com/#/games/forest-letters 。Sites18/aa97是未部署准备快照，保留且不充当实际发行源。

505只在此前平台源上调整`.gitattributes`与5份JSON的raw CRLF字节，确保Linux/Windows checkout不改变不可变下载内容；45份下载索引SHA及旧正式14份下载本地raw字节核对通过，原UI/dist字节未变。私有GitHub main与本地HEAD505一致，[CI #32/run39441813752](https://github.com/triper3/noctis-game-platform/actions/runs/39441813752) completed success，build job12步全部success；证据`output/release04/github-byte-pin-verification.json`。原生交付源`704348d4ecbd8176dc790f9d7f03d2764348e4d1`/CI13成功，146冻结cook输入无变化；功能实现源7f22302/CI12与旧发行标签继续保留，源码CI不编译UE或自动部署。

本轮不可移动发行引用已实际推送：原生tag v0.4.0 → 704348d4ecbd8176dc790f9d7f03d2764348e4d1 / 私有GitHub Release418525045（2026-10-20T14:55:56Z）；平台tag v0.12.0-publish → 50552441b41e636fe7c574e81fafbd8bcca8ea24 / 私有Release418525075（14:55:58Z），两Release均0个二进制附件。后续交接文档提交不移动这两个tag、不重新发布Sites。

发行引用证据：原生Saved/Reports/Release04-github-releases.json；GitHub Release用于源码版本引用，二进制由Sites正式下载渠道提供。

P–X九个新资源卷均已保存完整云归档并以Sites1部署succeeded。P–W每卷17文件/251,688,960B，X为13文件/131,686,400B（包括独立增量尾片）；九卷真实iframe代表完整片9/9、188,743,680B核对通过，证据`output/release04/public-bridges/final-proof.json`。这9个代表片单独记录，不扩大解释为整包证明。随后原生full批次OS0，校验103片组合2,139,911,630B及前述整包SHA通过；该批次仅新增5个实际GET/84,702,670B，其余98片为此前已验证缓存，证据原生Builds/R04QA/public-full-a/package-verify-20261020-225215-138ced2a.json。独立Saved/Reports/Release04-public-http-provenance.json聚合四个delta批次与full的5次新GET，实际覆盖103片逐项HTTP200来源/大小/SHA；不宣称单次103个全新GET。正式Edge页面15/15通过，回执output/release04/browser-public-final/report.json；旧下载13份完整HTTP raw大小/SHA相等，另1份0.3许可HTML仅有明确的CDN脚本注入，原2,909B内容/归档与938B新增script精确diff通过；证据output/release04/public-final-qa.json、legacy03-notices-cdn-diff.json，原013首轮连接失败与定向200/SHA补验分别保留，不记为14/14 raw相等。

独立签名Worker源`1242673d49bfdcdc884ea4f84ba7c650a198a349`，Sites1/env revision1已部署succeeded，公开服务 https://noctis-game-updates.xiaoandy16.chatgpt.site ，生产签名检查通过。原生启动器实际0.3→0.4增量安装亦通过：54项独立复用、67成员安装校验及存档迁移；87片先经真实原生HTTP预取、签名检查后复验命中缓存，随后获取剩余12片。证据为原生`Builds/R04QA/public-delta-a/production-install-20261020-223156-1b9a6656.json`、`Saved/Reports/Release04-production-install-exit.json`。这不是未使用缓存的99片重下、净机或HKCU/桌面协议全链验收。

本轮92份已替代闲置中转/3,952,493,248B已逐项源路径消失、目标大小及SHA核验归集至 E:\CleanupReady\2026-10-20-225900-forest04-final-738461de；同盘移动未释放容量，等待用户手动删除，无回收站或永久删除。完整审计为原生Saved/Reports/2026-10-20-225900-forest04-final-738461de-complete.json，独立迁后复核Saved/Reports/Release04-final-collection-postmove-audit.json。旧主站准备归档补充候选继续保留，未加入此次92份。 冻结92项计划SHA仍为d066a5c5bade0331814cbbe3929e02c84f23f6572fb283f1fcd0434ce7917d18；先独立Verify，再按相同SHA执行Apply，两个OS码均0。当前正式04/旧03/V2、完整最终云源与归档、素材制作源/许可/存档及必要QA/失败证据保留；没有永久删除或新增本地回退包。精确逐站状态见原生`Docs/RELEASE_v0.4.0-cloud-progress.json`。

本轮原生版本0.4.0、平台0.12.0、启动器0.5.0。四位伙伴共17段中文合成语音，牛、绿头鸭和欧洲红胸鸲共9段真实录音选段；音频在制作时离线生成/编辑，玩家无需模型或配音软件。原有世界和剧情继续保留；暂无完整口型，人工听感、完整照片级与全部场景稳定60仍未验收。

完整ZIP为`ForestLetters-Windows-v0.4.0.zip`，2,139,911,630B，SHA256 `59a0b07ee459e2074618e1056f1d777780b3040b7089d290a42f9f8ba9b27099`，103片。新资源卷P–W各12片，X97–102，主站103片816,590B。全部新Sites身份与来源取自原生`Docs/DOWNLOAD_HOSTING-v0.4.0.json`；主站仍用现有`appgprj_6abf9b28123c8191b75bb8e1b9c59dcd`，未迁移主站或旧卷。

完整下载入口为`downloads/forest-letters/releases/v0.4.0/manifest.json`；启动器为`downloads/noctis/releases/v0.5.0/`，网页协议精确指向`noctis-games://launch/forest-letters?version=0.4.0`。最终冻结启动器为原生`production-05-r3/NoctisLauncherSetup.exe`，2,438,144B，SHA256 `df8d66bb13bf258385a858d12d968ed4839f52e50a1dd04b549fb4bf77ec1685`，已与新公开路径逐字节SHA核对。旧版玩家先换一次具备更新能力的新版启动器，此后从本机入口游玩、检查并安装游戏与启动器更新。首次运行选择“安装/升级启动器”及根目录，只准备小启动器、协议与桌面入口；随后自动检查当前签名0.4，再点击“下载并更新游戏”，不必先下载0.3。真实HKCU/桌面与净机全链仍需独立验收，不将网页小EXE下载等同安装成功。

更新按签名清单校验已有文件。最终目标67项中54项可复用、13项需改变；资源包内容变化时仍下载整个发生改变的文件，不是引擎资源内部的二进制差分，不能说只更新约13MB声音。大资源文件会令本次下载量仍接近完整ZIP。初装与不符合基线的安装使用全包回退，旧玩家存档独立保留并按发行契约迁移。

增量与完整包拥有独立的大小和整包SHA。增量前98片复用新完整包中的同字节资源，只有独立第99尾片追加到X卷；准确尾片路径/字节/SHA取自真实工具输出，并通过`forest-volume.mjs --extra-assets`提供显式allowlist。额外资源不改变完整ZIP清单、旧下载桥或旧卷；X的公开`release-extras.json`单独列出附加项，始终核查240MiB载荷及256MiB展开预算。

发布准备先比较Git与文件合同，再决定需要提交和承载的内容。Git只记录变更的源码、公共固定合同和主站小文件；本轮完整04的独立资源放入新P–X卷，老A–O及边境F不重发。完整04与其文件级增量的98片拥有相同字节和SHA，增量直接引用这些新完整包分片，X只额外增加5,828,751B尾片。这减少同一次发行中重复承载的资源，并不代表04的98片复用老03分片，也不代表玩家只下载这一个尾片：更新玩家仍须获取增量合同要求且本机缓存中缺失的分片，本次增量2,061,037,711B。

Sites单站保存/部署仍以该站完整`dist`归档为单位。Git差异提交、分批源码传输检查点、玩家端文件级增量及同字节分片复用是不同层次，不能声称Sites只上传改变文件，或云端已提供未验证的跨发行去重。正式操作由根任务逐卷保存/部署、公开校验新卷与签名Worker后最后切换主站；单站之间没有原子事务，Git标签/CI也不是一键自动发布或回退。现有旧卷和旧版本入口保留，不因此新增本地回退包。

更新服务为独立Sites Worker，主站继续静态托管。Worker只签构建时嵌入的固定发行模板，私钥仅为Sites运行时secret，七天有效期随实际云请求续签，不需要用户电脑开机。生产签名与一次实际原生文件级安装已通过，服务身份、环境revision与精确部署证据见上方及云进度回执；尚未验收的净机和桌面协议范围继续保留。

旧0.1/0.2/0.3完整清单、原启动器、A–O卷及边境F保持原路径、字节与版本，不重发旧卷。网站三张森林实机图仍标注来自0.3，保留原始画面，不将其当作0.4声音或更新功能的视觉证明。古庙本体和边境纪元未修改，Android继续暂停。

本地主要变更为`src/forest/launcher-client.ts`、`download-manifest.ts`、`ForestLanding.tsx`及目录迁移；`tools/distribution/forest-volume.mjs`保留02/03支持并新增04和X尾片allowlist；`vite.config.ts`严格排除独立卷的完整/增量片，仅保留四代主站尾片。新旧下载及实际浏览器检查分别记录，不把一次构建或某一代表片校验扩大为完整原生安装、净机、全包重新下载或自动发布验收。

本地准备验证：平台155/155单元检查、额外资源allowlist的3/3检查及TypeScript/Vite构建通过。P–X九个authoring卷已分别构建并再次核对源与成品的大小/SHA、公开文件白名单和容量预算；真实九卷加主站尾片依序读取103片，整包2,139,911,630B及上述SHA一致。回执为原生`Builds/Hosting/v0.4.0/all-volumes-byte-audit.json`与各卷`artifact-check.json`，平台日志在`output/release04/volume-builds/`；此时均为本地证明，未替代公开HTTP或浏览器验证。新0.5本地下载清单已按r3冻结置为`ready`；此前未发布r2公开路径重复文件与`preparing`清单已核验移动至独立QA目录，审计`output/release04/final-launcher-staging.json`，原生r2源及全部旧正式下载路径保留。

根任务核实普通0.4功能批次`FunctionalPreview-20261020-170304`实际70通过/0失败、OS0、111.68秒；此前带预览参数的65/0批次独立保留，不合并计数。该功能检查不代表净机安装、人工听感或长期稳定帧率验收。

最终r3网页候选已重新TypeScript/Vite构建，实际`dist`只含四代主站尾片013/037/102/103，最终启动器大小及SHA一致。独立owned Edge本地检查15/15通过：1920桌面、390/320触屏视口无横向溢出，三张0.3原图真实解码、旧0.1/0.2/0.3清单仍可读取、精确0.4 URI只检查未激活、真实点击保存2,438,144B新启动器并核对MZ/SHA/GET200，以及旧古庙标题canvas烟测。0个pageerror、1条既有Three.js precision警告保留。回执`output/release04/browser-final-r3-local/report.json`与截图；QA浏览器已关闭，owned4177服务正常Ctrl-C结束且实查无监听。未执行安装包、注册协议、写HKCU、下载完整游戏或替用户打开游戏，仍不是正式站验证或净机验收。

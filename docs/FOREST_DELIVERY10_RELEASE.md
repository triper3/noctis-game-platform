# 林间来信下载通道10：已发布

2026-10-28T01:33:02.929195+08:00。用户已明确批准创建下载仓、推送和更新网站，源码保持私有，下载端只保留最新版。已完成上线与下述范围的验证；**Sites历史归档未物理删除**，不能声称云端物理副本只剩一份。

正式网站：[林间来信](https://games.soldavia-demo.com/#/games/forest-letters)。游戏仍是已发行0.5.0，本轮发布启动器0.7.0、平台0.14.0 / Sites22及更新Worker Sites3。本地09性能和美术预览没有作为新游戏发布。

| 项目 | 实际发布记录 |
|---|---|
| 主站 | Sites22，源`da2b1019233dba6f56258ddeb611cb575f9b5cc6`，部署`appgdep_6ae0d0c6860c8191a850fee348a689c5` succeeded |
| 更新服务 | Sites3，源`4682b8523c718d278bd697184c479b847953bc29`，部署`appgdep_6ae0cc7d13e48191babd9e9968e47832` succeeded，原签名环境revision1 |
| 下载仓 | [triper3/forest-letters-downloads](https://github.com/triper3/forest-letters-downloads/releases/tag/v0.5.0)，Release425663722，107资产/2,162,127,034B，全部GitHub大小/摘要核对通过 |
| 启动器 | 2,472,448B，SHA`99c5e4a66ce06a5e2cd744d8a0876bed0e8acf2ab2d58c2924eaf501a3500026` |
| 完整游戏 | 2,146,853,242B/103片，SHA`495dd9d4b85b39b6a3ee965ab75fe4441e1f059857eda5690df1577ac5871b60` |

两个产品源码仓`triper3/forest-letters`和`triper3/noctis-game-platform`仍为private。公开下载仓只有发行文件、公开清单与通用转存/校验配置，没有游戏或网站实现源码、私钥或存档。只新增`launcher-v0.7.0`（9a58db1）与`v0.14.0-publish`（da2b101）引用；既有游戏发行引用不移动。后续文档和验收修正不替换Sites22的发行源，也不重发主站。

## 实际验证

- 云端转存复用已上传分片，剩余公开源分片转存并逐项验SHA后发布；成功Actions运行40537063337，任务122秒。本次复用原公开资源，新版本首次上传不能据此保证同样时长。使用公开仓标准Ubuntu运行器，无Actions制品或缓存上传、无R2订阅。
- 独立运行40537913208实际从GitHub/CDN读回完整103片，整包SHA通过，耗时44.19秒，未另存整包ZIP；这是云端链路，不是玩家电脑速度承诺。
- 旧0.5启动器真实验证新生产签名并下载/校验0.7安装包。新0.7从公网Github读取第1、52、103片，最终SHA全部相等；第1片保留1MiB前缀后收到206，仅续传剩余19,922,944B。
- 正式浏览器页面显示游戏0.5和启动器0.7，实际安装包读取、大小/MZ/SHA校验通过并请求浏览器保存。未执行系统安装、HKCU/桌面协议注册或净机至游戏完整链；未做整包浏览器保存。
- 网页169/0、代理22/0、上传器14/0；原生签名/跳转21/0、本机TCP续传19/0、更新32/0、增量20/0、路由21/0，各自独立范围。原生和平台云CI22/38均成功；首次平台CI37因旧测试仍读取退役分片失败，已改为固定历史清单摘要及“旧包不得再进入当前发布目录”的合同，保留失败记录。
- 1600×900无边框修正保留；实际本地09窗口/客户区均1600×900。新启动器按当前桌面尺寸生成启动参数。未重cook正式0.5包，也未把本轮当作新画质或稳定60验收。

## 最新版与历史归档的边界

下载仓当前仅有0.5一个正式游戏Release，含最新版完整片及复用98片的升级差分。0.4→0.5仍约2.068GB文件级增量；本地容器二进制差分预览尚未接入正式签名更新。

32个旧资源卷均发布了只有3个小文件的新归档，所有部署succeeded；逐个真实HTTP核对退役元数据和旧包URL均通过。原主站29个旧分片也已退出当前发布内容。F边境资源卷、玩家已有游戏和存档未列入退役。

**Sites旧版本归档与源Git历史仍在云端保留，当前工具没有物理删除历史归档的能力。** 本轮实现“当前下载通道只提供最新版”，没有实现跨托管服务物理只剩一份；源码历史保留也不表示只有一个物理副本。没有为此新增本地回退ZIP或更改R2/DNS/安全设置。多站独立发布，没有原子事务或GitHub一键UE云构建/发布/回退承诺。浏览器代理CORS范围仍限正式自定义主站域名。

## 本地归集

主站旧分片29项/560,454,566B移到`E:\CleanupReady\2026-10-28-delivery10-primary-old-c69026b3`，逐项源消失/大小/SHA核对通过；首份汇总误写0B已在独立验证中纠正，原记录保留。32发布源的旧dist此前已归集，故本次资源卷退役没有再次搬移二进制。

最终临时归档、生成dist和完成的QA下载178文件/334,222,869B移到`E:\CleanupReady\2026-10-28-forest-delivery10-published-4f56e933`，独立复核0源剩余/0差异，772存档和当前成品EXE保持。收尾清理盘点：原生72,786,582,163→72,535,581,943B，平台3,565,063,335→3,482,615,958B；期间新增报告另计。CleanupReady在01:30盘点895,189,693B。所有同E盘移动实际释放0，用户手动删除，未操作回收站或永久删除。

当前05/07/08/09成品、正式启动器、本地独立存档、源/Content/可编辑源/许可、所有源.git、声音环境和暖缓存保留。原始未完成发布目录与其历史未强制改写；对M/S及未提交的T/U/W/X工作副本使用与云端一致的现有bounded发布目录，来源选择证据保留。

精确回执：`Saved/Reports/Delivery10/published-acceptance.json`、`sites-publication.json`、`github-published.json`、`github-retention.json`、`retirement-cloud-complete.json`、`retirement-verified.json`、`public-full-http.json`、`public-native-legacy05.json`、`public-native-current07.json`、`live-web-proof.json`、`published-collection-verified.json`和`publication-storage-final.json`。SourceCI后续文档提交需按实际结果另记。

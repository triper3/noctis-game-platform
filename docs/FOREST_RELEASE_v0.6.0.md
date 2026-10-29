# 林间来信0.6与平台0.15正式发布

2026-10-29（Asia/Shanghai）。[正式入口](https://games.soldavia-demo.com/#/games/forest-letters)已上线游戏0.6.0、启动器0.7.0、平台0.15.0/Sites23；更新签名Worker4部署succeeded。用户已授权完成剩余源码推送和旧包清理，源码保持私有，闲置文件按原规则移至E:/CleanupReady。

## 发行引用与托管

平台发行源`6d00ee0de528a1437be24a1a1fca34693a599957`，CI40成功，固定注释标签`v0.15.0-publish`、私有Release427466939（0附件）。原生发行源`a3c3b8eee32949669c875521541cf3e7e51b05b4`，CI24/run40818868012成功，固定`v0.6.0`、私有Release427474733（0附件）。两仓继续private；文档收尾提交不移动这些标签、不重发Sites23或Worker4。GitHub源码CI不编译UE，不等于GitHub一键部署/回退。

主站部署`appgdep_6ae2c6423a308191bc55ade9c1195b97`，固定上述平台源；已保存156文件/93,614,080B完整云端归档，SHA256 `1518912e1b6e6140da222e86836e619a11d63e03d5bc726070085052469d877a`。Worker4源`90bb4f21481a12ccaf8abe0d38f1383e042c1d58`、部署`appgdep_6ae2c398c2ec819191d181f9cce7d8f3`，环境revision1保持，生产私钥仅由原云环境使用，本地未读取或打包。主站、Worker和下载仓分别部署，没有原子切换事务；未开通R2、未新增插件/skills/付费服务、未改DNS或安全设置。

## 当前下载与实际公开验证

网站171项测试通过，使用三张未修饰的真实0.6同成品自动QA原图。正式07启动器2,472,448B/SHA256 `99c5e4a66ce06a5e2cd744d8a0876bed0e8acf2ab2d58c2924eaf501a3500026`由现有网站小包直链提供。

游戏公开Release426795364保留161资产/3,308,742,646B。完整ZIP3,306,215,058B、158片，SHA256 `7b53a0c8e22f0b2b62928b01e1c44563d3c8ea3acb509ab8bb71c9a7ce0bad3d`；本次完整更新约3.31GB，未上线HDiff或仅改变成员的增量。库存60个相同成员不代表仅下载改变的19个成员。合法05双槽只在06存档目录为空时复制，旧档保留；真实生产07安装79成员SHA、旧双槽复制及已有06双槽不覆盖、旧05读取新生产签名均分别通过。

独立云端完整158片组合SHA通过，57.3秒仅为云环境观测。正式主站43项发布资源实读为41项raw相等、2个HTML仅精确增加938B Cloudflare JSD片段；Worker四个4096B真实Range均HTTP206，范围/字节/CORS正确。原始Site域本轮仅补测通道JSON，未等同全部43项；不宣称浏览器整包保存、净机或HKCU协议完整链路。详细证据在原生`Docs/RELEASE06_PUBLIC_QA.md`及`Saved/Reports/Release06/public-resource-verification.json`。

## 游戏QA真实边界

0.6为独立V3，5,080输入和57成品SHA保持，104张同成品图逐张复核。普通开局75/0、山谷47/0、居民368/0、语音54/0、声音20/0各自OS0；导航65/66、门灯195/196原始失败保留，以两项reviewed exceptions限定准入，`allNativeAggregatesPassed=false`。莫梨手动开门方向存在真实窄时序限制，不能称其向内开门覆盖通过。

正常默认balanced真实启用DLSS、无插帧；1080p短测森林P95 19.808ms、山谷16.620ms，不代表全场景稳定60。山壁、建筑植被、现代衣装及地图标签仍需完善；userArtApproval/photographicAcceptance/stable60Accepted仍false，完整IK/口型、全句人工听感没有验收。原始错误与专项失败未改写。

## 旧云包退役与本地归集

云端run40819968905已实际删除旧05 Release425663722的107附件/2,162,127,034B，独立GET确认旧0/新161且新包不变。三个旧05校验workflow停用；公开仓README维护提交`e6e5a4c7db44feb407db877e1779b5d08db94775`读回一致，源码未公开。旧Release/tag、源Git历史和所有Sites历史归档仍保留，未物理删除Sites历史，不承诺所有云存储只剩一份。

<!-- FOREST_RELEASE06_STORAGE_FINAL -->
本地旧包及闲置负载归集已完成，并通过独立迁后复核。批次`E:\CleanupReady\2026-10-29-125548-forest-release06-d8cabafc`，实际负载1,085文件/45,093,866,101逻辑字节；原路径撤出、目标大小及SHA逐项通过，独立复核`success=true`、`failures=[]`。本批含三份审计/说明共1,088文件/45,097,210,184B。

独立核对6,690项保护数据SHA：当前V3原57成品、SourceAssets的5,818文件、815项保存数据；原804保存基线全部包含且SHA保持，额外11项为保存数据文本，不能把815称为815个存档槽。Voice04为35,770文件/2,405,556,345B，Voice05为43,361文件/10,155,010,087B，前后数量/体积及pip检查保持，两环境pip均退出0。源码、编辑源、许可、Git历史、全部保存数据、声音环境、暖缓存及必要QA/失败证据保留。

Plan中484项具有多个硬链接，候选共有827个唯一FileID；逻辑字节不等于物理占用或可释放量。同E盘移动实际释放0，由用户手动删除；未操作回收站或永久删除，不新增本地回退包。

归集前与13:25:05+08收尾盘点：原生110,869,323,385→66,029,289,377B（收尾36,986文件），平台3,837,065,276→3,586,586,415B（13,060文件）。全局CleanupReady此时1,516文件/46,055,496,509B，含其他项目同期批次；不能用其任务启动差值冒充本次归集量。这些是实际盘点时点，末次在文档/Git收尾写入前，后续少量报告与Git对象不在该时点内，目录差额也不替代逐项迁移审计量。

完整回执：`collection-complete.json`、`collection-postmove-verified.json`和`storage-final.json`位于原生Saved/Reports/Release06；独立证据SHA256 `6997d2cfc6d8d7871582d8c19a0e58c4a25ba306c04b60fa9b011dfef2342cd7`。本批归集文件仍在CleanupReady等待用户手动删除，归集不等于腾空E盘。
<!-- /FOREST_RELEASE06_STORAGE_FINAL -->

# 古庙十关实体机关与机械门

更新：2026-10-04。本文记录0.7.0实体机关运行时、实际GLB、Blender与浏览器验证，源码与部署分别记录。13份必需浏览器结果及四次独立门体回放通过：原流程跨e94/897，第一/二门补图使用897，第三/六门及最终水路、恢复、触屏使用ff。正式版本以项目交接和实际云端发布记录为准，不从源码或测试推定上线。

本轮使用用户已批准的 `author-game-levels` 与 `create-game-vfx`，沿用免费 Blender 建模流程。地面行走仍为 y=0，眼高 1.65m，玩家碰撞半径 0.32m；高处机械件只作非行走结构。所有机关、交互、简化碰撞和导航按稳定 ID 分层连接。

## 当前问题与采用范围

旧渲染把多数控件做成绕中心排列的相同 `rune_stone`，只有第三关使用镜面；步骤完成主要增加通向中央机关的光束。普通热点还按中文名称正则选择石碑、灯、镜等通用模型。十关门统一由两片石门横向滑开。第五关窗外的环境流水一直存在，与排淤和连接三段渠没有状态联系。

本轮用每关独立的装置、实际部件和不同机械开门方式取代上述通用反馈。既有16件物品已经有独立 ID，但刻度石的轮廓相近、四个碎片共用同一断口；新的美术可改轮廓、材质、嵌入方式和图标，不删改其 ID。移除通用的重复三石控件，不把环境氛围晶石误当成谜题输入。

## 存档与状态边界

继续使用 `noctis.temple.progress.v1` 和 schema2：`levelId / inspected / collected / mechanism / solved / cleared / hintsUsed / sceneSteps`。十关、30个步骤、16个物品、热点及控件 ID、输入长度、数组顺序和值域全部保留。本轮纯模块不创建新的存档字段。

- `sceneSteps` 表示已经通过的一次验证。排淤、校零、采集脉冲等完成后，可以继续改变当前机关输入；历史检查点不撤销。
- `mechanism` 表示当前输入。镜角、渠形、秤重、符灯、壁画槽必须按照当前值恢复，不能用步骤数量替代实际输入。
- `collected` 表示拥有物品，安装不消费。装配位置显示同一物品的安装模型，背包保持原有 ID；不得添加额外奖励或再次拾取。
- `solved` 表示谜题正确且三步骤完整，并触发机械门解锁和开启动画；`cleared` 表示动画完成后已选择通过门。机械开门的时间线与当前碰撞属于临时运行时状态。
- 第一次加载/回访直接恢复目标姿态，不重新发奖励、放成功音效或喷一次性粒子。后续只对新的状态差异播放动作。
- 重置清除本关临时动画并恢复初态；切关释放运行时引用、动态材质和特效。不要释放其他模板实例仍借用的共享模型资源。

## 纯模块接口

`src/temple/three/mechanics-state.ts` 导出：

```ts
deriveRoomVisualState(levelId, room): RoomVisualState
deriveMechanicalState(levelOrId, room): RoomVisualState // 同一接口的兼容入口
getMechanicalConfig(levelId): MechanicalConfig
deriveWaterConnectivity(values, preferredRoute = 'forward'): WaterConnectivity
gateTimeline(durationSeconds, elapsedSeconds): { progress, passable, finished }
deriveGateTimeline // gateTimeline的别名
```

`RoomVisualState` 包含本关 `checkpoints / checkpointCount`、当前输入副本 `values / controlValues`、按控件 ID 索引的 `dialAngles`（弧度）、`selectedItems / weightTotal`、`lamps`、保留重复符号的 `sequencePrefix / sequenceMatchedPrefix`、`installedSlots / installedItems`、门名称/秒数/逻辑状态，以及仅第五关存在的 `water`。

`sequencePrefix` 是当前全部输入，不是自动修正后的答案；`sequenceMatchedPrefix` 才是从第一声开始连续正确的长度。选择和联灯按集合显示，排列和转盘按槽位显示。安装槽只有检查点和物品拥有状态都满足时才显示物件，纯投影不会凭空补出缺失物品。

| 关卡 | 固定安装槽 |
| --- | --- |
| 1 | `key-lock → gate-key`，完成 `insert-key` |
| 2 | `resonance-seat → resonance-stone`，完成 `mount-resonance` |
| 3 | `focus-seat → focus-crystal`，完成 `seat-crystal` |
| 4 | `weight-one/two/three/five` 各槽，按当前秤盘选择显示 |
| 5 | `valve-wheel → water-wheel`，完成 `fit-wheel` |
| 6 | `light-seat → light-core`，完成 `socket-core` |
| 7 | `chart-clamp → star-chart`，完成 `mount-chart` |
| 8 | `fire-seat → ritual-flint`，完成 `place-flint` |
| 9 | `slot-1…slot-4`，各自按当前碎片输入显示；`empty` 为空槽 |
| 10 | `heart-seat → echo-seal`，完成 `mount-seal` |

`MechanicalConfig` 提供 `gateName / gateDuration`，以及 `gate.name / gate.duration / gate.phases` 和每步骤的待执行/完成文案。配置深度冻结，防止一关运行时污染其他关卡。纯投影的结果数组与源存档分离。

## 十关动作、当前输入和可见反馈

| 关 | 三个稳定步骤及实体反馈 | 机关输入与物品 |
| --- | --- | --- |
| 1 | `turn-guardian` 手掌落下；`sweep-sand` 砂层退开；`insert-key` 钥匙进入锁孔、锁舌退出 | 无旋钮；物品 `gate-key`；三步骤完成后启动石锁 |
| 2 | `mount-resonance` 球形共鸣石进入座心；`trace-mural` 浮雕四段显露；`attune-rings` 三环相位同步并扣锁 | 四声 `dawn,feather,star,feather`；`resonance-stone` |
| 3 | `seat-crystal` 晶核装入光源；`calibrate-compass` 地刻和镜座基准对齐；`trace-beam` 光闸升起、光路穿过三镜 | `east,south,west`；镜二联动镜三一格；`focus-crystal` |
| 4 | `release-scale` 拔出运输销；`zero-scale` 六重时刻度校零；`latch-scale` 七重压入门锁秤销 | 先 `weight-one+weight-five`，再 `weight-two+weight-five`；可用一、二、三、五重石，刻度和轮廓清晰 |
| 5 | `fit-wheel` 铜轮套入空轴；`flush-outlet` 逆流卷走淤砂、出水口保持清通；`release-water` 主阀旋开、水逐段进入压力槽 | 先 `left,straight,right`，再 `right,straight,left`；`water-wheel` |
| 6 | `socket-core` 晶核固定、罩壳闭合；`record-pulse` 日河脉冲进入记忆窗口；`seal-light` 日月终图封存 | 先集合 `sun,river`，再集合 `sun,moon`；触碰翻转自身与右邻；`light-core` |
| 7 | `mount-chart` 星图夹入轴心；`release-axis` 北标对齐、运输锁退出；`lock-orbit` 三圈到位、轴心锁扣闭合 | `north,east,south`；内带中、中带外；`star-chart` 为卷边纸页 |
| 8 | `place-flint` 燧石进入火座；`bless-embers` 月种双焰形成祝祷银纹；`bind-fire` 四盆各有实体火源并合拢门印 | 先 `moon,seed`，再补 `sun,star`；`ritual-flint` 为有熔光裂缝的燧石 |
| 9 | `brace-mural` 支架展开；`fix-foundation` 前两槽固定、金缝形成；`press-memory` 四块压合、接缝封闭 | 先 `shard-star,shard-rain,empty,empty`，再星雨树门；四种不同断口、不同图案碎片 |
| 10 | `mount-seal` 印章进入环心；`store-journey` 前三声进入记忆槽；`wake-heart` 五环锁定、机械心启动 | 先 `dawn,feather,star`，再补 `moon,gate`；`echo-seal` 为双面浮雕金属印章 |

实体动作已经接入世界画面。成功且 `changed=true` 的拾取与步骤动作自动收起面板后展示实际部件变化，失败继续保留缺失条件提示；重复已完成动作不重播。模型通过稳定ID和extras映射控制，不再依据中文名称正则猜测。完整观感仍以对应构建的实际试玩为准。

## 第五关实际水路

`WATER_TOPOLOGY` 按本轮 Blender 作者和运行时协商的 Three.js 局部坐标定义。北为 -Z，南为 +Z；三个渠座中心 X 为 `[-0.8, 0, 0.8]`、Y为0.82、Z为0；水面Y为0.84，端口相对中心偏移0.36m，邻座端口间固定桥段长0.08m。四条进出水引渠延伸到Z±0.72。

渠形是独立的直渠/竖渠/弯渠部件藏显，不能只旋转同一块符石。各座弯渠的实际端口不同：

| 渠座 | `straight` | `vertical` | `right` | `left` |
| --- | --- | --- | --- | --- |
| 1，X=-0.8 | 西↔东 | 北↔南 | 北↔东 | 南↔东 |
| 2，X=0 | 西↔东 | 北↔南 | 北↔东 | 西↔南 |
| 3，X=0.8 | 西↔东 | 北↔南 | 西↔北 | 西↔南 |

- 正向：源 `(-0.8,0.84,-0.72)` → 1号北口/right → 2号straight → 3号left/南口 → 门锁压力槽 `(0.8,0.84,0.72)`。
- 反向：源 `(0.8,0.84,-0.72)` → 3号北口/right → 2号straight反向 → 1号left/南口 → 排砂槽 `(-0.8,0.84,0.72)`。
- `connectedSegments` 固定为世界顺序 `[channel-1,channel-2,channel-3]`，从所选真实供水端连续判断；反向遍历次序为3→2→1。`firstBreak` 为世界座号的0-based索引，未断为null。
- `points` 只包含源与已经连续连通的前缀，不跨越断点，也不会补画远端看似相通的渠段。两组正确排列均通过真实端口及0.08m桥段校验；64种合法排列只有这两组完整贯通。
- `wheelInstalled` 取安装槽，`flushed` 永久记录排淤检查点，`valveOpen` 记录开主阀动作。逆路＋已排淤＋已装轮时 `flowMode=reverse/direction=-1`；正路＋主阀已开＋已装轮时 `forward/+1`；断路或尚未操作阀门时 `stopped/0`。
- 排淤之后改管形，不会让星砂重新堆回出水口。主阀打开后再错调渠形，检查点仍在，但实际水流停止；不能凭“步骤已完成”继续跨断口送水。

新GLB的渠形 `centerline` extras使用同一Three.js Y-up局部坐标。导出回导必须核对真实端口、桥段、方向与两个正确排列，不能只验证节点名字。

## 机械门、碰撞与进入下一关

| 关 | 门名 | 秒数 | 主要运动 |
| --- | --- | --- | --- |
| 1 | 苔痕齿锁门 | 4.6 | 三锁舌退回，侧铰链展开厚门 |
| 2 | 三盘共鸣门 | 4.8 | 三门盘分别收入三个门龛 |
| 3 | 棱镜虹膜门 | 4.5 | 六枚棱镜闸片径向退开并扭转 |
| 4 | 配重升闸门 | 5.2 | 配重落下、链轮带竖闸升起 |
| 5 | 月水压闸门 | 5.6 | 水压活塞退锁，圆闸侧旋 |
| 6 | 四符折栅门 | 4.8 | 四栅依次折入门侧 |
| 7 | 星仪滚盘门 | 5.4 | 巨型盘沿平轨滚入侧龛 |
| 8 | 四象祭翼门 | 5.2 | 锁链松脱、祭翼收入门楣 |
| 9 | 神谕拼片门 | 5.4 | 门板分片退入上下凹槽 |
| 10 | 星渊螺旋归门 | 6.0 | 五齿环咬合，八螺旋闸瓣退入环槽 |

门过程分为release 0–28%、movement 28–92%、settle 92–100%，各关有不同反馈文案。时间单位为秒；`gateTimeline`在全部运动和限位完成后才返回 `passable=true / finished=true`，负时间或非有限时钟不能使门提前开放。

不能直接用存档 `solved=true` 撤掉刚开始运动的门碰撞。门的4.5–6秒运动完整结束后，玩家再选择通过；普通换关过场为450毫秒，减弱动态可跳过换关等待，不能用此过场代替门的机械时序。当前运行时按 `solved → opening → finished/passable → openDoor/cleared → enter` 管理；门肩始终为实体，门口保持平地，完全开启时验证至少可容纳半径0.32m玩家的真实通道。读档或回访已solved关卡直接snap终态并放行，不重新等待六秒或播放奖励；动画进度不写入存档，刷新不会重新派发奖励。保留第一人称鼠标锁定的过场策略；禁止自动传送绕过关闭门。

## 资产与运行时合同

门使用 `g01…g10` 命名前缀，装置使用 `d01…d10`。可动叶片、锁舌、轴、手掌、镜框、阀轮、秤臂、罩壳、灯和槽位必须是独立节点，保留extras中的角色/控件/安装槽映射。26个非物品场景道具按本轮资产清单制作；16个物品ID不变。

动态件不得加入 `bakeStatic` 或静态BVH合批。静态外壳继续合批，动态交互件参与实时LOS，光束、水面和粒子明确为视觉对象、不遮挡交互射线。热点与简化碰撞共享作者变换；不从装饰自动猜出可行走区域。

运行时按事件调用纯投影，不每帧复制整个room。`syncState`更新目标，`update(dt)`只推进已存在部件，不分配临时材质或几何。首次恢复snap，后续diff动作。暂停和后台冻结时间；减弱动态直接保留可辨认的终态、去掉反复闪烁/震荡，低画质也保留结构、阀门状态和连接断点。

现有VFX池上限继续保留：low为320粒子/6环/2束，medium为800/12/4，high为1440/18/6。不能让门动画、正确连接或步骤完成依赖是否还有粒子/光束空槽。各新增效果必须指定所有者、触发、持续时间、上限、清理方式及减弱动态替代。

## 参考、许可与实际复用

根代理先行研究官方Three.js固定提交 `2bebd158c15d46deb3d772cd400cc6b64f3d908d`：

- [Three.js关键帧动画示例](https://github.com/mrdoob/three.js/blob/2bebd158c15d46deb3d772cd400cc6b64f3d908d/examples/webgl_animation_keyframes.html)、[AnimationMixer源码](https://github.com/mrdoob/three.js/blob/2bebd158c15d46deb3d772cd400cc6b64f3d908d/src/animation/AnimationMixer.js)：参考显式对象动画状态与更新生命周期，当前纯模块不引入AnimationMixer或复制源码；运行时按本项目独立部件控制合同实现。
- [Water2源码](https://github.com/mrdoob/three.js/blob/2bebd158c15d46deb3d772cd400cc6b64f3d908d/examples/jsm/objects/Water2.js)：参考水流方向、可控时间与材质状态。本轮端口拓扑与水路状态算法为本项目独立实现，未复制Water2材质源码或引入新水引擎。

Three.js为MIT，项目继续保留 `public/licenses/THREE.txt` 的完整通知。

根代理另核对 [emanuelghdev/the-dim-room](https://github.com/emanuelghdev/the-dim-room)，MIT，固定源码提交 `7da441f515c59608d5cfd1a459c39d08ef25e03b`（2025-07-20）：[MyPuerta.js](https://github.com/emanuelghdev/the-dim-room/blob/7da441f515c59608d5cfd1a459c39d08ef25e03b/objects/MyPuerta.js) 与 [MyCajaFuertePuerta.js](https://github.com/emanuelghdev/the-dim-room/blob/7da441f515c59608d5cfd1a459c39d08ef25e03b/objects/MyCajaFuertePuerta.js)。只参考门框、门叶、锁栓分离，以及按实际模型更新包围盒的思路，未复制源码、模型或旧OBJ依赖；不将工程的代码许可当作资产转载授权。

新模型与机械状态实现为本项目原创；本轮不新增软件或未获批准的skills。

## 验证结果与边界

已完成 `mechanics-state.test.ts` 的9项独立检查：十门配置及阶段覆盖、两组真实水口连接和桥长、64排列排除错误连通、断点连续前缀、调用现有model后排淤/校零/脉冲检查点保持、转盘/重复序列/排列恢复、十关恢复不改变存档或发奖、完整开门前碰撞不可放行。严格TypeScript单独检查无错误。

最终 `mechanics-kit.glb` 为8,667,656字节、243,658三角面，SHA256 `ff5207b5b4fb23afefaca51ec20030fd812b9300937e977a0dcac8dbc893a48d`。Blender534项回导全部通过，报告为 `output/blender/temple-mechanics/validation.json`；包含十门净口、完整父级坐标、30个组装水渠上方射线、1.65m眼高视线及L渠内角壁净水流角核对。主自动测试107项（9纯状态、12运行时夹具、7实际GLB CPU契约），另4项素材工作台测试、主站/工作台两套构建通过。

`mechanical-assets.test.ts` 的7项实际GLB CPU验证已按上述最终hash全部重跑通过，严格TypeScript/noUnused检查通过。`glb-cpu-fixture.ts` 读取实际JSON/BIN、索引、完整父级TRS和extras构造Three对象，直接运行本项目 `createMechanicalStage`；不启动Blender、WebGL或纹理加载。测试输出记录实际读取字节的hash，避免导出期间用旧时间戳冒充新模型验证。

- 十门关闭时实际三角占据中央通道，运行时完整打开后净空；使用世界Y-up的通道盒 `x±0.65m / y0.05…2.1m / 门面z-0.15…+0.30m`，以逐三角SAT相交核对，不能把圆弧外包框当作实体。
- 第六关使用实际三角核验新门框与四折叶在0/25/50/75/100%阶段分离，旧门框与已开折叶相交作为负对照；开后侧叶继续按真实网格包围盒提供实体碰撞，中央2.8m开口可通行。
- 30个步骤逐一隔离比较，至少改变实际网格的世界变换或安装物可见性；读档姿态一致，不改存档、不重复发奖。
- 12个真实渠形的口位、水面高度与渠底几何吻合，两段桥为0.08m。组装后的完整第五关装置逐个选中12渠形，30个中心线/端口上方首射线必须命中真实渠底，Y为0.79…0.83m，低于0.84m水面；端口重合处仅允许已验证的真实水路入口/桥段低位底面，不跳过桌面或接受任意节点名称。四个重量同时选中时都有可见安装网格；释放运行时不释放共享GLB几何。
- 独立中央刻架和拾取支架移至主装置旁，按实际模型足印、建筑、合法A*终点及第一条射线命中核对可达。第三关旧框架重叠布局没有合法视线，负对照明确失败；不豁免墙壁或将命中主装置误当成命中独立目标。第五关只移动渠图刻架，取水轮、出水口、实际管网和设备坐标不变。

历史模型分别保留：e94 SHA256 `e94b5634f846de15f61732e313ff8bcca8b9916631ff61271476d20bc34b93e4` 为487项Blender检查，完整台面顶0.915m遮住槽内水面；组装首射线负对照全部30点先命中台面。897 SHA256 `897ac5c79af415ac07bda279d9d1c79898f259cd7c6cfaade8d082059b4eaa02` 为521项检查，将桌面顶降到0.815m、石帽顶降到0.805m，但L渠内角墙仍占流角。最终ff再裁短六种L渠十二条内角壁端部0.125m，保留槽底、外壁、端口和管网中心线。三包均为8,667,656字节；897→ff的其他71根模板几何/变换/材料逐值一致，16遗物图标几何签名和字节不变并复用。`water-deck-negative-control.json/.log` 与 `water-deck-positive-control.json/.log` 保留各自遮水修复边界；初始五张Blender场景渲染属于e94，不表述为最终ff水渠的画面。

浏览器原十关正常流程完成10门、30步骤和16遗物；第1–8关使用e94、第9–10关使用897；第1–2关JS为 `C6aFI3ov`，第3–9关 `Drt_U2TR`，第10关 `HjASTT92`。独立重置回放的第一、二门使用897，第三、六门使用最终ff，四份均通过；原生鼠标在动画中段及完全开启后瞄准门体，截图无暂停遮挡，碰撞只在运动完全结束后移除。原十关未在最终ff全部从头作答，相同JS名称也不能倒推模型字节相同。

13份必需浏览器结果全部通过：原跨e94/897的十关流程，以及最终ff的水路逆流/断路/正流三状态专项、十关存档恢复和320×700/390×844/844×390原生双指触屏。水路专项仅用正常菜单重置第五关，再实际完成拾取、三步骤、解谜与进入六关；其他rooms及解锁记录保持。恢复直接呈现开门终态、三个检查点及当前输入，没有重复奖励；结局刷新先用地图进入已cleared十关并对比完整存档。手机模拟同时行走/环顾、菜单及暂停子面板B/H返回均验证，不声明实体手机性能。

最终ff水路侧视补充检查14项全部通过：实际A/W行走与原生鼠标环顾获得站立侧视及完整管网取景；另用M地图逐关打开B背包，十张独立截图核验累计16张256×256 PNG解码、当前房间collected ID与图源一致。背包继续当前房间语义；不是将16件全部放进同一页面。巡回后实际回到第五关，等待本关诊断更新，确认正流三渠与全部rooms/解锁历史保持。早期在保存已回第五关时过早取到第十关诊断的两项失败仍保留，最终通过来自真实重跑，未放宽终态合同。

原始runner失败保留：隐藏预载标题、空存档假设、锁定时DOM点击、碎片交换收敛、结局当前关假设、背包单关数量假设和过早取样等；未确定原因的引导暂停不作事后归因。第三关实际LOS遮挡与水面/流角几何缺陷有独立负对照和最终修正。聚合记录pageerror为0，浏览器日志保留2次字体连接关闭、2条ANGLE精度warning，结果JSON另记录1条console error；事件来源重叠不合计，不称全程零告警。原始结果和 `final-report.json` 在忽略的 `output/playwright/mechanics-20261004/`。

534项Blender、107项主测试（含9纯状态/12运行时/7实际GLB）与4项素材工作台检查验证几何、状态和资源合同，不能单独证明浏览器最终观感或实体手机性能。水路专项须通过实际地图/暂停菜单仅重置第五关后完成拾取、三步骤、解谜与过门；已解机关不接受修改输入，不能把重置重玩表述为无奖励回访。恢复检查须对比完整存档、实际开门姿态和十关重访；结局刷新要先正常地图进入已cleared第10关。最终浏览器与云端发布各依其原始证据记录；后续重新导出GLB须按新hash重跑实际资产验证。

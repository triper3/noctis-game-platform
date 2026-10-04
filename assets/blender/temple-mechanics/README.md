# 古庙十关机械资产（Blender 原创）

本目录保存可编辑源 `mechanics.blend` 与实际导出清单 `mechanics-kit.manifest.json`。网页消费 `public/models/temple-mechanics/mechanics-kit.glb` 和 `public/images/temple-mechanics/items/<item-id>.png`，玩家电脑不需要 Blender。

复用现有免费 Blender 4.5.12 LTS；没有新软件、付费插件、下载模型或复制第三方机关代码。几何与图标为本项目原创制作；PBR 石灰岩贴图只读复用本项目原 cinematic 材质。新材料统一使用 `Mechanic ` 前缀，避免旧建筑调色逻辑影响金属、银纹和水渠。旧模型、源文件与旧图标保留。

## 重建与真实回导

在项目根目录使用既有 `npm run blender:mechanics:build` / `npm run blender:mechanics:validate`，或运行：

```powershell
& 'D:\blender\blender-4.5.12-windows-x64\blender-4.5.12-windows-x64\blender.exe' --background --factory-startup --python-exit-code 1 --python tools/blender/build_temple_mechanics.py -- --skip-render
& 'D:\blender\blender-4.5.12-windows-x64\blender-4.5.12-windows-x64\blender.exe' --background --factory-startup --python-exit-code 1 --python tools/blender/validate_temple_mechanics.py
& 'D:\blender\blender-4.5.12-windows-x64\blender-4.5.12-windows-x64\blender.exe' --background --factory-startup --python-exit-code 1 --python tools/blender/build_temple_mechanics.py -- --render-only
```

按顺序只运行一个 Blender 后台。最后一步使用保存的同一 `.blend` 以 Cycles CPU 渲染证明图与 16 张透明图标，不重新生成几何。构建清单记录 GLB / 源文件的实际字节、SHA256、三角数、材料数及根节点尺寸；回导结果在 `output/blender/temple-mechanics/validation.json`，证明图位于同一输出目录。输出报告不是回退归档。

当前成品已实际通过 534 项 Blender 回导检查：72 个根模板、GLB 8,667,656 字节 / 243,658 三角 / 14 材料 / 3 张嵌入贴图、16 张 256×256 透明图标合计 751,861 字节。源 `.blend` 为 3,717,333 字节。最终 GLB SHA256 为 `ff5207b5b4fb23afefaca51ec20030fd812b9300937e977a0dcac8dbc893a48d`；源为 `b4ab68e3f470c33420656e9789fde5c51978822ae19ed45bc84273d1580dbf54`。该检查确认模型、图标与作者合同；浏览器交互、性能和正式发布由项目单独验证，不能由 Blender 检查结果代替。

最后两次修复只改变第 5 关设备：先降低两块桌面，再裁短六种 L 渠共十二条内角壁的转角端部 .125m，使其终端停在距转角 .112m 的位置，不横穿水流中心线。保留槽底、外壁、端口、水路路径和原端部倒角，使用 `--refresh-contract` 在已保存的 Blender 源中精准移动网格并重新导出；完整构建脚本生成同样的端部。实际 GLB 的前后逐模板几何、变换和材料签名确认其他 71 个模板完全相同。16 张遗物图标未重复渲染，清单保留它们原始渲染模型 / 源的 hash，并用 `icon_reuse` 中的真实遗物几何签名证明可继续使用；不能把旧图标的渲染 hash 写成新整包 hash。

旧五张 Blender 证明图对应修复前候选，尚未重新渲染。修复后的实际组装和纵向射线数据见 `validation.json`；修复前 487 项报告为 `validation-before-water-surface-fix.json`，只证明当时已有检查，不覆盖桌面遮挡。其后的 521 项报告为 `validation-before-water-corner-fix-521.json`，未覆盖弯渠内壁穿流；新增检查对旧 `897ac5…` 模型实际产生十二条失败纵向射线，负对照保留为 `validation-water-corner-negative-897.json`（517 项后按预期停止）。新 `ff5207…` 模型十二条全部净空。转角检查最初一次函数引用错误及微小铰轴重复修正导致的失败日志也保留，最终已消除，不能把它们混称几何负对照或最终通过。

## 72 个模板与运动合同

十关各有 `gate_01..10`、`device_01..10`、`base_01..10`；26 个独立线索物件使用 `prop_XX_<hotspot-id>`；16 个强化遗物仍使用既有 item ID，保持存档标识稳定。模板原点位于地面，单位米，glTF / Three.js 为 Y-up、正 Z 为正面。Blender 原生场景为 Z-up。

新门只包含内侧门叶与传动件；旧 `cinematic_gate` 保留作为高位建筑拱框。门的通路合同宽 2.8m、高至少 4.1m，不增加步梯。真实回导验证包含闭门眼高遮挡，以及完全开启后 x ±1.4m、0.20–3.25m 高度的实际几何射线净空。

| 关 | 独特主体动作 | 稳定运动节点前缀 / 主体 |
| --- | --- | --- |
| 01 | 横闩退开、凸轮转动、双侧铰链旋门 | `g01_latch`、`g01_cam`、`g01_leaf_l/r` |
| 02 | 三盘先自转，分别向上 / 左 / 右撤出 | `g02_disc_0..2`、`g02_ring_0..2` |
| 03 | 六棱镜瓣先扭转再沿径向退开 | `g03_iris_x/y_0..5`、`g03_lock_iris_0..5` |
| 04 | 解闩、配重降落、链轮带动竖升栅 | `g04_latch`、`counterweight`、`chainwheel`、`portcullis` |
| 05 | 阀轮、浮筒与活塞传动，单圆水闸侧轴旋开 | `g05_valve`、`float`、`piston`、`slab` |
| 06 | 四继电件解锁，四片百叶折转并侧收 | `g06_relay_0..3`、`shutter_slide_0..3`、`shutter_0..3` |
| 07 | 三轨环解开，单巨大圆盘沿平轨横滚 | `g07_orbit_lift/orbit_0..2`、`disc_slide`、`disc_roll` |
| 08 | 祭瓣与封印解开，四片祭翼上折 | `g08_petals_0..3`、`seal`、`wing_0..3` |
| 09 | 四锁栓先退出，四拼片分列上下撤离 | `g09_lock_0..3`、`panel_0..3` |
| 10 | 五记忆环转合抬升，八扇瓣旋转并向外围退出 | `g10_ring_lift/ring_0..4`、`spiral_x/y_0..7`、`segment_0..7` |

每个真实运动 Empty 的 glTF extras 包含 `motion_kind`（translation / rotation）、`motion_axis`（Three.js x / y / z）、`motion_amount`（米 / 弧度）与 `motion_start/end`（归一化阶段）。运行时基于原始 local transform 插值，嵌套 pivot 表达复合动作；GLB 是闭合静态 rig，**没有 baked AnimationClip**。阶段时长、音效、碰撞解锁与保存状态由运行时代码管理。

设备运动件另带 `state_step` 或 `state_control`；`state_role` 区分拨盘、灯、挂盘、记忆环与安装槽。安装节点记录 `installed_item_id`、`install_step`、`installed_scale`。第 4 关两只真实悬盘都隶属 `d04_beam`，每盘有两个固定插槽 `d04_weight_slot_0..3`，比例 .72，可展示全部四枚错误或正确选择。第 3 关实际光学部件带局部 `beam_anchor_local`；这是作者指定的四段端点光路，不是法线物理反射模拟。

## 第 5 关有形水网

`device_05` 世界锚点为 [0,0,-2.8]。三个明渠中心局部 x 为 −.8 / 0 / .8，水面 Y=.84，端口距中心 .36，固定桥长 .08m。每段包含 straight / vertical / right / left 四种有底有壁几何；运行时只显示当前渠形。`centerline` 表示真实槽中心线，渠形相对子段，其余固定水路相对设备根。

设备额外桌面中心 Y=.76、厚 .11m、顶高 .815m，石质底座上盖中心 Y=.73、厚 .15m、顶高 .805m，都低于真实槽底约 .826–.827m 和水面 .84m。验证读取完整组装设备及当前渠形的真实网格矩阵，覆盖 12 种单段选项、正向与反向布局共 30 条向下射线；同时从主体碰撞外的可达位置，以 1.65m 玩家眼高检验正反两布局的水面视线。单独槽底存在不能代替整机可见性。

纵向验证另外覆盖三个湾的 left / right 六种 L 渠，每种两个真实中心线段，共十二条水高 .84m 的完整组装射线；起止端各内缩 .005m 后，第一实体命中必须为空。这能检出槽壁横穿拐角的错误，不能仅凭段中点或相邻端口相等推断整段流道净空。

| 方向 | 渠形 | 物理端口 |
| --- | --- | --- |
| 正向送水 | right / straight / left | 左段 N → 三段 W/E 连通 → 右段 S |
| 反向排淤 | left / straight / right | 右段 N → 三段反向连通 → 左段 S |

N 对应 Three.js −Z，S 为 +Z。`network_paths_json` 包含 `forward_supply`、`forward_delivery`、`reverse_supply`、`reverse_return` 四条完整管路，从池底 wheel 热点经中央三渠、outlet 热点到门前水压槽。铜管有真实内壁与孔口，玻璃观察段保留透明材质；接合使用留孔环套，不使用堵住管心的实体球。

储水节点 `d05_water_forward/reverse` 的 `water_bounds` 格式为 [centerX,minY,centerZ,width,maxFillHeight,depth]；水面由 .55 升至 .80m，浮筒初始 .63m、运动 .22m。中心明渠水由运行时沿实际连通前缀显示；实体液体包与有限水滴沿作者管路移动，不宣称完整流体模拟。

根 `footprint_width/depth/center_x/center_z` 来自实际 0–1.8m 人高几何。`d05_pipeline` 的高架网络通过 `navigation_role=overhead-route` 排除主体碰撞范围，远端竖管使用已有热点 / 门的占地；不能把整个跨房管网 bbox 当成机关阻挡。远端可点击节点继承 `interaction_hotspot=wheel/outlet`，其余主渠保持机关交互。

## 遗物与许可边界

四砝码为圆形提钮、双侧矩形、三角锥、五棱高冠四种轮廓；四神谕碎片有独立断口轮廓和星 / 雨 / 树 / 门实物纹样。16 张透明 PNG 从对应的新模型渲染，不用旧图冒充新网格。既有背包容器形象保留。

这是 Blender 原创美术资产及可重复制作源。旧参考工程仅用于其他开发任务的原理研读，本套未复制其模型或源码。原有项目许可证与第三方鸣谢仍按原文件维护，本目录不新增外部素材许可义务。

# Blender 设计与建模工作流

2026-10-03 已在本机执行完整的建模、导出、渲染及回导检查。当前项目采用 Blender CLI + Python 脚本连接：Codex 可调用本机 Blender 创建或修改模型、导出网页资源；**没有安装或宣称 Blender MCP 服务已经在线**。工作流不会修改 Codex 全局 MCP 配置，也不会开启网络控制端口。

## 已验证的本机 Blender

- 现有版本：Blender **4.5.12 LTS**，构建 hash `84afd5f785f7`。
- 可执行文件：`D:\blender\blender-4.5.12-windows-x64\blender-4.5.12-windows-x64\blender.exe`。
- 已执行 `--version`、后台 Python 建模、Cycles 渲染及 glTF 导出/导入；没有重新安装软件或更改全局 PATH。
- 本机路径保存在 `tools/blender/blender.local`，该文件由已有 `*.local` 忽略规则排除；换电脑时设置 `BLENDER_EXE` 或传入 `-Executable`，也可让脚本搜索常用安装目录。

官方参考：[4.5 LTS](https://www.blender.org/releases/4-5/)、[命令行参数](https://docs.blender.org/manual/en/4.5/advanced/command_line/arguments.html)、[glTF 导出](https://docs.blender.org/manual/en/4.5/addons/import_export/scene_gltf2.html)、[透明 Film](https://docs.blender.org/manual/en/4.5/render/eevee/render_settings/film.html)。项目利用官方 `--background`、`--python` 和 `--python-exit-code` 接口，异常会令脚本失败，而不是把生成失败当作成功。

## 运行

在项目根目录打开 PowerShell：

```powershell
# 重建门廊石钥、源文件、网页模型和透明物品图
.\建模与渲染.ps1 -Mode Build

# 导入实际导出的 GLB，检查网格、材质、物品 ID 和图片透明度
.\建模与渲染.ps1 -Mode Validate

# 打开模型源文件，进行交互设计和建模
.\建模与渲染.ps1 -Mode Open

# 其他安装位置
.\建模与渲染.ps1 -Mode Build -Executable 'C:\Program Files\Blender Foundation\Blender 4.5\blender.exe'
```

上述Build/Validate/Open与 `打开Blender.cmd` 对应保留的首枚石钥。新的三维古庙使用独立World入口：

```powershell
npm run blender:world:build
npm run blender:world:validate
powershell -NoProfile -ExecutionPolicy Bypass -File tools/blender/run-blender.ps1 -Mode WorldOpen
```

`run-blender.ps1` 的 `WorldBuild` / `WorldValidate` / `WorldOpen` 分别生成、回导检查和打开 `assets/blender/temple3d/temple-world.blend`。根目录 `建模与渲染.ps1` 的旧参数仍只接受Build/Validate/Open，不将World参数传给这个旧包装器。

后台生成不需要Blender窗口打开；正式网站只使用已发布的静态资源，不依赖本机Blender、Python、电脑开机或本地服务器。

## 0.5.0 第一人称建筑源

使用独立Cinematic入口，不覆盖0.4角色/遗物或旧石钥：

```powershell
npm run blender:cinematic:build
npm run blender:cinematic:validate
powershell -NoProfile -ExecutionPolicy Bypass -File tools/blender/run-blender.ps1 -Mode CinematicOpen
```

也可双击 `打开第一人称神庙.cmd`。源文件 `assets/blender/temple-cinematic/temple-cinematic.blend` 打开在实际眼高庭院视图；模板collection保留但在证明场景中隐藏，可在Outliner启用编辑。制作脚本为 `build_temple_cinematic.py`，回导脚本为 `validate_temple_cinematic.py`。

新GLB为 `public/models/temple-cinematic/environment-kit.glb`，7,123,360B / 98,864三角面 / 18独立模板 / 9共享材质，SHA256 `03723d58473e501bd4d6b1b390e10acaf48d4090b25e7bdb6f1c88878bfd4aec`。包含凹槽柱身、莨苕柱冠、独立滑动门扉、天象浮雕、拱券、分层藤蔓/蕨类和星仪；颜色1024²、法线/粗糙度512²为原创石材图片，GLB自包含。真实回导56项检查通过，坐标/占地/门叶/拱券/贴图和有限几何均检查；报告及眼高Cycles渲染位于忽略的 `output/blender/temple-cinematic/`。详见该源目录README与manifest。

默认导出保留具体叶片、折叠中脊、藤枝与茎；移除每叶重复的毫米级管线以减少网页成本。极近景制作可显式加 `--fine-leaf-veins` 重建，该选项不是正式游戏默认。门框开口3.3m、独立门叶滑动±1.8m；柱脚占地1.1m、柱高7.5m。上方装饰与外景不改变地面导航，第一人称镜头眼高1.65m。重建会替换此生成器自己的具名产物，手工编辑先同步脚本再执行。

## 0.4.0 三维古庙源资产

源码0.4.0将十关实际置入Three.js环境，建筑、角色、机关、遗物与背包均为Blender制作的GLB。54项自动检查、真实模型回导、浏览器十关通关与手机交互已通过；云端发布独立执行，准确版本记录见本地 `PROJECT_STATUS.md`。玩法见 [三维古庙](TEMPLE_3D.md)。

| 文件 | 实际内容 | 大小 / 三角面 |
| --- | --- | ---: |
| `public/models/temple3d/environment-kit.glb` | 20个独立模板，包括真正四层书架、方尖碑、古镜、天平、星盘、双门与建筑 | 2,784,200 B / 59,522 |
| `public/models/temple3d/traveler.glb` | 原创阿斯特，16骨骼、1个skin、Idle/Walk真实动画 | 607,164 B / 13,716 |
| `public/models/temple3d/relic-kit.glb` | 16个独立物品ID根节点、可辨识不同形体和纹样 | 287,660 B / 9,780 |
| `public/models/temple3d/backpack.glb` | 皮背包、铜扣、卷轴和水壶 | 32,840 B / 992 |

四GLB合计3,711,864 B（3.54 MiB），均自包含、未压缩。人物/道具/背包的19张透明PNG合计1,192,462 B；三张实际石墙贴图合计1,131,907 B。环境模板复用，并在游戏渲染器按材质合并静态几何；模型总面数不等于每帧场景面数或实际draw call，帧率结论以浏览器QA为准。

源场景按角色、建筑、遗物、背包分collection，默认打开角色；启用对应collection可编辑其他资产。制作脚本为 `tools/blender/build_temple_world.py`，实际验证脚本为 `validate_temple_world.py`。角色由Blender作者脚本建立自定义16骨骼与顶点权重，采用适合网页的简化骨架；已有Rigify验证工具仍可复用，没有把Rigify测试人体当成最终角色。

真实回导已验证四份GLB、稳定节点名和19张图片的RGBA/透明背景。角色Walk帧1到7让9,253个顶点产生超过5mm的实际变形，最大位移约0.334m；不是仅给静态模型添加动作名称。模型站立高度范围为0.011–1.813m。坐标契约为glTF Y-up、+Z朝前、1单位1米，模板根节点位于地面原点；门叶有独立 `door_left` / `door_right`。

全部网格、骨骼和动画原创；石墙颜色/法线/粗糙度来自现有Material Maker MIT图的真实导出，已复制到正式public路径并保留 `public/textures/temple3d/ATTRIBUTION.txt`。模型不引用忽略的本地output路径。来源、契约和哈希另见 `assets/blender/temple3d/README.md` 与manifest。

## 0.7.0独立机械包

```powershell
npm run blender:mechanics:build
npm run blender:mechanics:validate
```

双击根目录 `打开机关模型.cmd` 打开 `assets/blender/temple-mechanics/mechanics.blend`。生成器为 `tools/blender/build_temple_mechanics.py`，回导检查为 `validate_temple_mechanics.py`，游戏模型为 `public/models/temple-mechanics/mechanics-kit.glb`。保留原人物、建筑和遗物源，新增文件在本项目独立目录。

机械包按 `gate_01…10 / device_01…10 / base_01…10 / prop_<关号>_<热点ID>` 提供模板。活动轴携带 Three.js Y-up 的旋转/平移轴、幅度、时间段及步骤/控件绑定。GLB 导出关闭姿态；浏览器对这些实际 Blender 枢轴插值，**不是烘焙动画片段**。供排水管路提供作者定义的中心线，运行时水面与固定数量液体粒子沿连通路绘制，不使用流体物理解算。实际制作数据、回导与试玩结论见 [实体机关设计](MECHANICAL_DESIGN.md) 和项目交接记录。

## 保留的0.3.0首个资产：门廊石钥

这枚钥匙用于第一关的 `gate-key` 遗物。设计为灰色石质门环、不对称锁齿、金色门形嵌纹和细小磨损缝；模型、雕饰、灯光和相机全部由 Blender 创建，不借用外部模型或纹理。

| 文件 | 用途 | 本次大小 |
| --- | --- | ---: |
| `tools/blender/build_stone_key.py` | 可复用的参数化建模与渲染脚本 | — |
| `tools/blender/validate_stone_key.py` | 实际 GLB 回导和透明图检查 | — |
| `assets/blender/temple-stone-key.blend` | 完整可编辑源场景，包含灯光/相机/材质 | 110,730 B |
| `assets/blender/stone-key.manifest.json` | 物品 ID、生成参数与素材来源记录 | — |
| `public/models/temple/stone-key.glb` | 已烘入几何修改器的网页 PBR 模型 | 77,940 B |
| `public/images/temple/stone-key.png` | 0.3.0固定视点版本使用的512×512透明RGBA图 | 159,319 B |

回导检查：20 个网格、1,574 个顶点、2,472 个三角面、3 个材质；导出文件不含灯光或相机，各网格保留稳定 `asset_id=gate-key`。图片实际包含透明背景与不透明钥匙，不是黑底图片。512×512、48 次采样的 Cycles 渲染已目视检查。

这份旧GLB使用glTF支持的基础色、金属度和粗糙度；细小程序化石材凹凸仅用于Blender渲染，未声称已烘焙到模型。0.3.0采用其渲染图；0.4.0使用独立 `temple3d` 模型与新物品图，原资产和制作入口保留，不覆盖旧版美术记录。

## 后续美术规则

免费扩展制作流程已接入 Krita、Material Maker 1.7 官方源码 API + Godot 4.7、Blender 自带 Rigify，以及独立 Three.js GLB/PBR 工作台。新下载软件在 E 盘，使用 `创作工具.cmd` 或 `npm run creative:validate`；实际导出、转换、骨骼生成和浏览器检查见 [全免费制作流程](FREE_CREATIVE_WORKFLOW.md)。现有 Blender 安装继续复用。

- 今后涉及物品、机关、建筑、场景结构、灯光或三维设计时，优先在 Blender 创建/调整，保留 `.blend` 源与可重复生成脚本，再导出网页需要的 GLB 或渲染图。
- 需要概念图、纹理或声音时可以结合其他工具，按素材许可记录来源；现有 imagegen 场景和封面没有在本轮冒充 Blender 重建。
- 稳定物品 ID 与存档含义保持一致；改模型外观不改变游戏 ID。
- 本地生成器仅作为制作工具。源文件和脚本随 GitHub 保存，静态成品随 Sites 发布，浏览器不调用本机软件。
- Build会重新生成石钥成品，WorldBuild会重新生成三维古庙的具名源/成品；手工编辑后先把设计同步到生成脚本，再重建，避免覆盖手工成果。脚本关闭`.blend1`保存副本，源历史使用GitHub管理，不新增本地回退备份。

第五/十关使用独立低窗台水廊变体，中央窗台0.85m，经实际几何射线与回导检查；玩家可在侧窗边观察外围流水。原高窗保持不变。

# 全免费美术制作工具

用户要求本项目工具和素材采购费用为0元。使用官方免费发行版、开源软件以及公开免费的许可素材，不使用付费订阅、付费插件或限时试用作为制作前提。

## 工具与连接方式

| 工具 | 位置/作用 | 接入方式 |
| --- | --- | --- |
| Blender 4.5.12 LTS | 复用现有 D 盘安装，建模、雕刻、布光和渲染 | CLI/Python，见 `BLENDER_WORKFLOW.md` |
| Rigify / 人物骨骼 | 已有Blender自带Rigify，检查入口保留；阿斯特采用网页专用16骨骼 | Rigify测试已实际生成；0.4.0角色已另行制作真实蒙皮与Idle/Walk动画 |
| Krita 5.3.4 | `E:\创作工具\Krita-5.3.4`，二维贴图、符文、笔刷绘制 | CLI 导入/导出、可编辑文件；官网便携 ZIP 免费 |
| Material Maker 1.7 | `E:\创作工具\MaterialMaker-1.7`，程序化 PBR 材质 | 便携编辑器、可编辑 `.ptex`；批处理用官方源码 API + Godot 4.7 |
| Godot 4.7 stable | `E:\创作工具\Godot-4.7` | 免费运行器，运行 Material Maker 源码的批量材质导出 |
| Three.js | 项目E盘`node_modules`，素材工作台与三维古庙 | Vite构建、GLB/PBR/骨骼加载；0.4.0游戏按需加载实际环境/人物/特效 |

**这是已配置的本机制作流程，不是在线MCP服务。** 浏览器正式游戏只使用发布后的静态成品，不调用本机软件。0.4.0已实际制作建筑、人物、16件遗物与背包；其网格、权重、动画与渲染均由Blender完成。Krita人工绘画的入口保留，本次没有把尚未绘制的Krita纹理称为已完成。

下载的软件包保存在 `E:\创作工具\downloads`，校验及来源在 `tools/creative/krita/download-manifest.json`、`tools/creative/material-maker/download-manifest.json`。安装包是软件安装资源，不是游戏发布回退备份；软件主体不提交到 GitHub。

Krita 明确使用 `--resource-location` 保存大部分笔刷/资源到 E 盘。Windows 的已知文件夹机制可能仍将少量配置或日志放到 C 盘用户目录；没有移动、删除这些文件，也未修改系统 PATH、默认文件关联或全局环境。

Material Maker 原版 EXE 的批量导出在本机发生访问冲突。实际可用的批处理采用官方 1.7 源码和 Godot 4.7，等待初始化后调用材质 API；已重复导出六张512×512贴图，哈希一致。原版桌面编辑器保留，不能把批处理绕过方案描述为原版 CLI 已修复。详见 `tools/creative/material-maker/README.md`。

## 统一入口

双击项目根目录 `创作工具.cmd`，选择 Blender、Krita、Material Maker、网页预览、状态或完整验证。菜单是用户主动操作入口；后台检查采用隐藏批处理。

```powershell
npm run creative:status   # 查看安装与连接记录
npm run creative:rigify   # 真正生成一个 Rigify 检查源场景
npm run creative:validate # Krita 导出、材质检查、Blender导入/导出、预览构建
npm run asset:dev         # 本机预览 http://127.0.0.1:5193/
npm run asset:test        # 路径与清单边界测试
npm run asset:build       # 生成独立制作预览到 output/creative-tools/preview
npm run asset:preview     # 预览该独立构建产物
npm run blender:world:build    # 构建真正的古庙建筑、人物、遗物和渲染图
npm run blender:world:validate # 实际回导GLB，验证动画变形和19张透明PNG
```

预览只监听 `127.0.0.1:5193`，不是正式游戏网址；关闭制作窗口可停服务，重新执行命令可再开启。

Krita 导出自己绘制的纹理：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File tools/creative/krita/run-krita.ps1 `
  -Mode Export -InputFile 'E:\我的素材\门纹.kra' -OutputFile 'E:\我的素材\门纹.png'
```

源文件和输出文件都使用明确路径，已有输出不会被批处理覆盖。`KRITA_EXE`、`MATERIAL_MAKER_EXE` 与 `BLENDER_EXE` 可用于其他安装位置；不需要修改全局 PATH。

重新导出 Material Maker 材质时指定空目录：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File tools/creative/material-maker/run-material-maker.ps1 `
  -Mode Export -OutputDirectory 'E:\我的素材\新石材'
```

`MATERIAL_MAKER_EXE` 选择桌面编辑器；批处理运行器和源码位置读取下载记录的 `validated` 项。

## 制作与浏览器检查

1. 在 Blender 中确定人物、道具或建筑的结构，保留可编辑 `.blend` 和设计脚本。
2. 用 Blender Texture Paint/Krita 绘制需要人工控制的细节；用 Material Maker 节点制作石材、金属、木纹等材质。Material Maker 的三维绘制属于实验性功能，主要采用其程序材质能力。
3. 材质导出以 `albedo`、`normal`、`roughness`、`metallic`、`ao`、`height` 的 JSON 映射记录，保留原文件名和来源许可。Blender 将四张数据 EXR 以 Raw 转换为网页 PNG，保留原 EXR；实际渲染样板连接颜色、法线、粗糙度和金属度，AO/高度加载并保留。网页工作台读取六张贴图，法线与高度同时存在时优先显示法线；高度不会改变网格轮廓。
4. 网页工作台默认读取保留的`public/models/temple/stone-key.glb`。可旋转、缩放、调整曝光、检查线框/法线；换成`/models/temple3d/traveler.glb`可检查真实Idle/Walk动作。石钥没有动画，不显示虚假动作。
5. 只读路径 `/creative-materials/` 对应 `output/creative-tools/material-maker`。填 `/creative-materials/maps.json` 可检查导出材质球；同时填写 GLB 路径可临时替换预览材质，不修改模型源和线上成品。

GLB 示例地址：`http://127.0.0.1:5193/?model=/models/temple/stone-key.glb`。
人物示例地址：`http://127.0.0.1:5193/?model=/models/temple3d/traveler.glb`。
材质球示例地址：`http://127.0.0.1:5193/?maps=/creative-materials/maps.json`。

工作台读取同源、自包含、未压缩 GLB；模型超过64MiB应先优化。DRACO/KTX2压缩资产需将匹配解码器另行加入制作流程后再使用，不能把保留扩展类型当作已经验证支持。

`output/creative-tools`是技术检查样板和预览，不是发布回退归档。工具链Blender验证每次生成独立时间目录；已有转换PNG经过来源和内容哈希检查后复用，已改动的PNG/清单拒绝覆盖。样板不自动进入public。三维古庙WorldBuild则明确生成正式资源目录下的项目原创成品，保留可编辑源、来源和真实回导报告；该入口与工具链样板验证不同。

## 已制作的三维古庙

0.4.0源码包含20个建筑/环境模板、原创16骨骼角色、16种遗物、实际背包，以及19张透明渲染图。四GLB合计3.54MiB，选定三张石材PBR贴图已从实际MM导出复制到`public/textures/temple3d/`，GLB不依赖本地output。角色Walk回导后的骨骼变形、所有物品模型/图片与源文件已验证；这是原创风格化美术，未称为写实AAA人物。

游戏使用这些资源构造十座具体三维殿堂，支持地面行走、碰撞和近距离探索，谜题要求安装道具与中间机关状态。制作细节见 [Blender工作流](BLENDER_WORKFLOW.md)，玩法、控制、资源预算见 [三维古庙](TEMPLE_3D.md)。54项自动检查、真实模型回导、浏览器十关通关和手机交互已通过；网站部署与工具制作/GitHub源码推送是独立操作，实际发布提交及结果见本地 `PROJECT_STATUS.md`。

## 免费素材与许可

0.5.0另外制作独立第一人称雕花建筑/植物套件，眼高1.65m，实际水景、天空和后期在Three.js验证；使用 `blender:cinematic:build/validate` 与 `打开第一人称神庙.cmd`，源与正式资源位于该项目自己的 `temple-cinematic` 目录。原人物/遗物源与上述工具安装继续复用，未新增付费工具或skills。详见 [Blender工作流](BLENDER_WORKFLOW.md) 与 [环境氛围](CINEMATIC_ATMOSPHERE.md)。

- [Blender](https://code.blender.org/2019/06/blender-is-free-software/) 免费开源，可用于商业创作。
- [Krita 官网下载](https://krita.org/en/download/)免费；[许可](https://krita.org/en/about/license/)允许商业创作。商店支持版并非本项目使用版本。
- [Material Maker](https://rodzilla.itch.io/material-maker)可选择0美元下载，[源代码 MIT](https://github.com/RodZill4/material-maker/blob/master/LICENSE.md)；程序许可与额外下载素材的许可分别核对。
- [Three.js MIT](https://github.com/mrdoob/three.js/blob/dev/LICENSE)；项目保留依赖许可。
- [Godot MIT](https://godotengine.org/license/)；运行器免费，原安装目录保留许可证。
- [Poly Haven](https://polyhaven.com/license)、[ambientCG](https://docs.ambientcg.com/license/)公开免费资源采用CC0。手动下载素材并保留来源，不把付费支持插件、提前访问或整个库同步当作已接入。

软件授权和上述选定免费素材采购可以为0元；实际制作仍需要时间和现有硬件，不承诺托管、算力或账号额度无限免费。

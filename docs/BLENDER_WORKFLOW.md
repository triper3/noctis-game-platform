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

也可双击 `打开Blender.cmd` 打开可编辑模型。后台生成不需要 Blender 窗口打开；正式网站只使用已发布的静态资源，不依赖本机 Blender、Python、电脑开机或本地服务器。

## 首个实际资产：门廊石钥

这枚钥匙用于第一关的 `gate-key` 遗物。设计为灰色石质门环、不对称锁齿、金色门形嵌纹和细小磨损缝；模型、雕饰、灯光和相机全部由 Blender 创建，不借用外部模型或纹理。

| 文件 | 用途 | 本次大小 |
| --- | --- | ---: |
| `tools/blender/build_stone_key.py` | 可复用的参数化建模与渲染脚本 | — |
| `tools/blender/validate_stone_key.py` | 实际 GLB 回导和透明图检查 | — |
| `assets/blender/temple-stone-key.blend` | 完整可编辑源场景，包含灯光/相机/材质 | 110,730 B |
| `assets/blender/stone-key.manifest.json` | 物品 ID、生成参数与素材来源记录 | — |
| `public/models/temple/stone-key.glb` | 已烘入几何修改器的网页 PBR 模型 | 77,940 B |
| `public/images/temple/stone-key.png` | 当前 2D 游戏使用的 512×512 透明 RGBA 图 | 159,319 B |

回导检查：20 个网格、1,574 个顶点、2,472 个三角面、3 个材质；导出文件不含灯光或相机，各网格保留稳定 `asset_id=gate-key`。图片实际包含透明背景与不透明钥匙，不是黑底图片。512×512、48 次采样的 Cycles 渲染已目视检查。

GLB 使用 glTF 支持的基础色、金属度和粗糙度；细小程序化石材凹凸仅用于 Blender 渲染，未声称已烘焙到模型。当前游戏仍是固定视点 2D 探索，采用 Blender 渲染图；保留 GLB 供后续三维检视或场景制作，不能把保留模型描述成全游戏已经三维化。

## 后续美术规则

免费扩展制作流程已接入 Krita、Material Maker 1.7 官方源码 API + Godot 4.7、Blender 自带 Rigify，以及独立 Three.js GLB/PBR 工作台。新下载软件在 E 盘，使用 `创作工具.cmd` 或 `npm run creative:validate`；实际导出、转换、骨骼生成和浏览器检查见 [全免费制作流程](FREE_CREATIVE_WORKFLOW.md)。现有 Blender 安装继续复用。

- 今后涉及物品、机关、建筑、场景结构、灯光或三维设计时，优先在 Blender 创建/调整，保留 `.blend` 源与可重复生成脚本，再导出网页需要的 GLB 或渲染图。
- 需要概念图、纹理或声音时可以结合其他工具，按素材许可记录来源；现有 imagegen 场景和封面没有在本轮冒充 Blender 重建。
- 稳定物品 ID 与存档含义保持一致；改模型外观不改变游戏 ID。
- 本地生成器仅作为制作工具。源文件和脚本随 GitHub 保存，静态成品随 Sites 发布，浏览器不调用本机软件。
- Build 会重新生成列出的石钥成品；对模型手工编辑后，先将设计同步到生成脚本，再重建，避免意外覆盖手工成果。脚本关闭 `.blend1` 保存副本，源历史使用 GitHub 管理，不新增本地回退备份。

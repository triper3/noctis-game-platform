# Material Maker 免费材质工作流

所有软件、安装包和用户数据均位于 E 盘。软件与示例源采用 MIT 许可；完整许可在本目录 `LICENSE-MATERIAL-MAKER.md`，软件安装目录也保留原版文件。

## 已验证的连接

- 材质编辑器：Material Maker 1.7 官方便携 EXE。
- 批量导出：官方 Material Maker 1.7 源码 + 官方 Godot 4.7，通过 `load_gen` / `export_material` API 调用。`export-deferred.gd` 等待渲染器初始化，再生成 512×512 的 Blender PBR 贴图。
- 本机官方 1.5 / 1.6 / 1.7 EXE 的原生 `--export-material` 都出现 Windows 访问冲突；没有把它们描述为修复或通过。它们与下载包保留作软件兼容记录，不是游戏平台回退备份。
- 这是一条经过实际导出的 CLI/API 工作流，没有安装或声称在线 MCP。

```powershell
# 验证已导出的六张贴图与记录的 SHA256
.\tools\creative\material-maker\run-material-maker.ps1 -Mode Validate

# 打开可编辑石墙材质源（交互软件窗口）
.\tools\creative\material-maker\run-material-maker.ps1 -Mode Open

# 再次真实导出，选一个空目录，保留已有贴图
.\tools\creative\material-maker\run-material-maker.ps1 -Mode Export -OutputDirectory .\output\creative-tools\material-maker-new
```

Windows PowerShell 5.1 与 PowerShell 7 均可使用；中文路径脚本使用 UTF-8 BOM，读取 JSON 显式使用 UTF-8。软件绝对路径可在 `download-manifest.json` 中查看。`MATERIAL_MAKER_EXE` 只选择 GUI 程序，实际导出运行器和源码项目按该清单的 `validated` 项配置。

## 示例与资产

`temple-stone-wall.ptex` 是官方 1.7 Windows 包自带的 `examples/stone_wall.ptex`，原始 source commit、Git blob、许可证与 SHA256 记录在清单中。官方工程源为 [RodZill4/material-maker](https://github.com/RodZill4/material-maker)，CLI文档为 [Command line arguments](https://rodzill4.github.io/material-maker/doc/command_line.html)。

默认产物在 `output/creative-tools/material-maker/`，不直接改游戏正式资源：

| PBR 输入 | 文件 | 色彩空间 |
|---|---|---|
| 基础颜色 | `temple-stone-wall_albedo.png` | sRGB |
| 法线 | `temple-stone-wall_normal.png` | Non-Color，OpenGL |
| 粗糙度 | `temple-stone-wall_rough.exr` | Non-Color |
| 金属度 | `temple-stone-wall_metal.exr` | Non-Color |
| 环境遮蔽 | `temple-stone-wall_occlusion.exr` | Non-Color |
| 高度 | `temple-stone-wall_displace.exr` | Non-Color |

`pbr-manifest.json` 提供语义与文件名映射；`export-manifest.json` 保留运行命令、实际工具、源与所有贴图校验值，PNG/EXR均保留。网页所需格式由项目 Blender/资产转换流程消费，不需要玩家安装这些制作软件。

## 源码运行说明

只在下载的源码工作副本中启用一处可重复的小补丁：`prepare-source.ps1` 让 Steam 初始化在子进程设置 `NOCTIS_DISABLE_STEAM=1` 时跳过；它不修改原始 ZIP，不需要 Steam 账号，不改全局环境变量。APPDATA/LOCALAPPDATA 也只对子进程改到 E 盘并在结束后恢复。

脚本在导出完成后停止 Material Maker 渲染线程。上游引擎退出仍会记录 `ObjectDB instances were leaked` / `resources still in use at exit` 的清理提示；已验证导出退出码 0、贴图完整且重复运行哈希相同，未把日志说成零错误或零警告。

没有增加全局 PATH、网络端口、常驻服务、自动更新任务或新的云端部署。安装包的官方 GitHub Release digest 均已核对；源码 ZIP 没有发布方 digest，因此只记录官方标签/commit和本地 SHA256，不把本地 hash 冒充签名验证。

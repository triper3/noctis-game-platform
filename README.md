# NOCTIS 夜航

深色风格的个人游戏平台，预留游戏作品位，随时添加自己的新世界。

当前已接入第一个可玩的游戏 **《星渊回响 · 古庙之门》**：在异世界神庙中点击探索、收集遗物、破解机关，逐步穿过十道门。另两款“林间来信”“边境纪元”仍为规划中槽位。三款作品各有独立 imagegen 场景封面。

正式游戏入口：https://games.soldavia-demo.com/#/play/stellar-echo 。操作与关卡说明见 [古庙探索指南](docs/TEMPLE_GUIDE.md)，GitHub 工程借鉴记录见 [参考说明](docs/REFERENCE_NOTES.md)。

## 本地启动

需要 Node.js 22.12+ 或 24 LTS（当前开发环境为 Node.js 24）。在本目录运行：

```powershell
npm ci
npm run dev
```

打开 http://127.0.0.1:4173/ 。Windows 也可以双击 `启动平台.cmd`；首次运行会安装依赖。请通过开发服务器访问，不要直接双击 `index.html`。端口被占用时应复用已经启动的平台，或者停止旧服务后再启动。

```powershell
npm test       # 数据校验、存储与备份测试
npm run build # TypeScript 检查与生产构建
npm run preview # 预览 dist，需要先停止占用 4173 的开发服务
```

## 已有功能

- 响应式游戏大厅、精选作品、游戏库、分类和搜索。
- 收藏与待上线游戏列表。
- 添加、编辑和删除游戏槽位，自定义名称、简介、类型、封面、主题色、精选及开发状态。
- “可游玩”槽位通过安全的新窗口打开游戏地址；未完成作品不显示虚假启动入口。
- 配置导出与导入，导入替换前确认。
- 原生弹窗的键盘操作、Esc 关闭、焦点恢复、减少动画设置。
- 十关古庙探索：独立背景、探索热点、背包、手记、分层提示、可重试机关、关卡地图、通关结局与独立浏览器存档。
- 三段神庙配乐随探索阶段切换，支持淡入淡出、静音和音量。点击开始游戏或音乐按钮后播放；游戏暂停或页面进入后台时暂停。音乐设置中可查看来源鸣谢。
- Blender 设计/建模工作流已接入：门廊石钥在 Blender 建模、渲染并导出 GLB，透明渲染图用于第一关物品与背包。

## 数据存放方式

首次打开读取 `public/data/games.json`。浏览器中编辑的槽位及收藏存入当前来源的 `localStorage`；这是个人本地管理界面，**没有账户系统、服务器数据库或跨设备同步**，也不是受权限保护的线上管理员后台。

管理游戏库 → 导出配置，可下载完整目录。需要让默认游戏库随项目更新时：

1. 将导出的 JSON 内容写入 `public/data/games.json`。
2. 同步 `src/catalog.ts` 中的 `DEFAULT_GAMES` 离线回退数据；测试会检查两者一致。
3. 运行测试与构建，提交到 GitHub，再单独发布相同源提交对应的 Sites 构建。已有本地编辑的浏览器仍优先读取自己的目录；本次会升级完全未修改的旧内置槽位，修改过的条目保留原样，可通过“导入配置”主动更新。

收藏与目录分开存储，配置备份仅含游戏槽位，不含个人收藏。正常使用请定期导出配置；清除站点数据或更换浏览器会影响本地保存内容。

## 加入新游戏

详见 [游戏接入说明](docs/GAME_INTEGRATION.md)。支持：

- 独立网页游戏：填写 `https://...` 完整地址。
- 同一项目中的静态游戏：放入 `public/games/<slug>/`，启动地址填写 `games/<slug>/index.html`。

## 工程与 GitHub

设计与建模优先用 Blender。双击 `打开Blender.cmd` 打开石钥源场景；`npm run blender:build` 重新建模/渲染/导出，`npm run blender:validate` 回导检验模型与透明图片。使用现有本机 Blender 或 `BLENDER_EXE` 指定路径，浏览器玩家不需要安装 Blender。当前为已验证的 CLI/Python 连接；详细说明见 [Blender 工作流](docs/BLENDER_WORKFLOW.md)。

本项目制作工具和素材选型要求全免费。新增 Krita、Material Maker 的 E 盘官方便携安装与命令行入口，启用 Blender 自带 Rigify，并增加独立 Three.js 素材工作台。双击 `创作工具.cmd` 进入统一菜单；`npm run creative:status` 查看连接，`npm run creative:validate` 检查制作流程，`npm run asset:dev` 在 `127.0.0.1:5193` 检查 GLB/材质。软件安装文件不进入 Git，工作台不改变现有游戏玩法，也未配置为在线 MCP。详见 [全免费制作流程](docs/FREE_CREATIVE_WORKFLOW.md)。

- React + TypeScript + Vite，图标使用 Lucide。
- `src/App.tsx`：页面、交互和槽位编辑。
- `src/catalog.ts`：校验、存储、导入导出、默认回退。
- `src/styles.css`：响应式主题和样式。
- `src/temple/`：古庙游戏界面、十关数据与防御性存档/动作引擎；游戏按需加载。
- `public/audio/temple/`：三首已核对授权的场景音乐与公开鸣谢，见 [音乐来源](docs/AUDIO_SOURCES.md)。音乐与声音偏好不混入游戏进度，清空旅程不会清空音量设置。
- `assets/blender/`、`tools/blender/`：Blender 源场景、构建/渲染与验证脚本。`public/models/temple/stone-key.glb` 供后续三维使用；当前网页展示该模型的透明渲染图。
- `public/images/covers/` 与 `public/images/temple/`：三张独立封面和十张关卡背景；精确提示词与元数据见 [外庭素材](docs/ARTWORK_OUTER.md) 和 [内殿素材](docs/ARTWORK_INNER.md)。
- `public/images/noctis-portal.png`：内置 imagegen 生成的背景，提示词见 [素材记录](docs/ARTWORK.md)。
- `.github/workflows/ci.yml`：提交和 PR 自动运行测试、类型检查与构建。
- 私有源码仓库：https://github.com/triper3/noctis-game-platform

GitHub 仓库保持私有；网站通过 Sites 独立托管，公开访问地址为 `https://games.soldavia-demo.com/`。托管身份与静态目录配置保存在 `.openai/hosting.json`，生产构建产物为 `dist/`。网站运行不需要本地电脑开机。

线上默认游戏库随发布版本提供；访客自己添加的槽位和收藏仍保存在各自浏览器，不会修改所有访客看到的默认内容。更换设备时可导出/导入目录，跨设备自动同步尚未实现。

源码提交到 GitHub 会运行 CI，但不会自动发布到 Sites；更新线上内容需要另外发布相同源提交对应的构建。默认无登录服务、支付、用户数据采集或外部游戏。页面字体优先尝试 Google Fonts，网络不可达时自动使用本机字体。

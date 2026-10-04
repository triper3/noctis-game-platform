# NOCTIS 夜航

深色风格的个人游戏平台，预留游戏作品位，随时添加自己的新世界。

第一个游戏 **《星渊回响 · 古庙之门》** 在源码 **0.6.0** 中采用满窗口的第一人称探索界面：以旅人的视线走进十座古庙，转身观察真实雕花柱廊、藤蔓、月光水景与星云穹幕，寻找实体遗物、完成分阶段机关并穿过十道门。目标、步骤和辅助步行收进按需打开的探索指引，景物占据整个游玩画面。另两款“林间来信”“边境纪元”仍为规划中槽位。三款作品各有独立 imagegen 场景封面。

正式游戏入口：https://games.soldavia-demo.com/#/play/stellar-echo 。操作与关卡说明见 [古庙探索指南](docs/TEMPLE_GUIDE.md)，GitHub 工程借鉴记录见 [参考说明](docs/REFERENCE_NOTES.md)。

**当前源码版本0.6.0。** 79项主自动检查通过；桌面全屏、面板快捷键、首关实际通关与存档刷新，以及390×844/844×390触屏模拟的行走、环顾和面板布局已验证。本轮沿用此前已通过56项Blender回导检查的建筑资产，没有重新建模或导出。准确构建边界、验证限制及部署提交见 [三维古庙说明](docs/TEMPLE_3D.md) 与本地协作文件 `PROJECT_STATUS.md`；源码版本不等于已经上线。天空与水景见 [环境氛围](docs/CINEMATIC_ATMOSPHERE.md)。

## 本地启动

需要 Node.js 22.12+ 或 24 LTS（当前开发环境为 Node.js 24）。在本目录运行：

```powershell
npm ci
npm run dev
```

打开 http://127.0.0.1:4173/ 。Windows 也可以双击 `启动平台.cmd`；首次运行会安装依赖。请通过开发服务器访问，不要直接双击 `index.html`。端口被占用时应复用已经启动的平台，或者停止旧服务后再启动。

```powershell
npm test       # 目录、存档、十关动作、平面寻路与特效检查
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
- 十座真实三维古庙：外庭、壁画厅、镜庭、衡殿、水廊、藏书室、观测室、祭殿、神谕前室与星渊核心；有可行走地面、建筑/装置实体、碰撞与近距离交互。
- 始终铺满浏览器窗口的游戏画面；开始按钮尝试进入浏览器原生全屏，未获允许时继续满窗口游玩。F或暂停菜单可切换原生全屏，退出原生全屏后仍铺满窗口。
- 第一人称视线：WASD/方向键行走、鼠标锁定或拖动环顾、准星/E近距探索。桌面HUD保留章节与五个面板图标，H/B/J/M分别打开探索指引/背包/手记/地图，同键收起；Esc关闭面板或暂停，原生鼠标锁定意外解除时自动暂停。
- H探索指引包含本关目标、三个装置步骤、分层提示、探索点与辅助步行。仅打开面板不会消耗提示，须主动点击获取；辅助步行沿真实A*路线靠近目标。手机保留章节、菜单、行走按钮和近距探索入口，右手拖动画面环顾，所有面板从菜单进入。
- 依据原插画重新制作18种Blender建筑/植物模板：凹槽柱身、莨苕柱冠、天象雕花墙、独立双门、拱券、石材PBR与具体叶片。全方向天空、星云、天光散射、水波与焦散随关卡变化；华丽画质增加环境遮蔽，流畅画质减少后期及装饰特效。
- 原创行者阿斯特：兜帽、披风、五官、肩甲、靴扣和具体背包；16骨骼、真实蒙皮与Idle/Walk动画。16件遗物有独立模型和透明物品图，背包展示具体形象。
- 分阶段谜题包括显露/安装道具、校零再配重、排淤再导水、保存两种联灯状态、联动镜阵/星盘及分段记忆；背包、手记、分层提示、地图、结局和浏览器存档保留。
- 拾取汇聚粒子、发光符阵、机关光束、门封印与穿门效果；暂停菜单提供流畅/均衡/华丽画质、减弱动态和操作说明，也可进入背包、手记、地图、指引与音乐设置，关闭这些子面板后回到暂停菜单。
- 三段神庙配乐随探索阶段切换，支持淡入淡出、静音和音量。点击开始游戏或音乐按钮后播放；游戏暂停或页面进入后台时暂停。音乐设置中可查看来源鸣谢。
- 三维人物、建筑、机关、遗物与背包由免费Blender工作流真实建模/渲染/导出，保留可编辑源；石墙使用真实Material Maker PBR贴图。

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

设计与建模优先用 Blender。`npm run blender:cinematic:build` / `blender:cinematic:validate` 制作及回导第一人称建筑，双击 `打开第一人称神庙.cmd` 编辑其独立源。`npm run blender:world:build` / `blender:world:validate` 保留角色、遗物及原建筑入口，`打开神庙模型.cmd` 打开该源；`打开Blender.cmd`、`blender:build` / `blender:validate` 保留首枚石钥。使用现有本机Blender或 `BLENDER_EXE` 指定路径，浏览器玩家不需要安装Blender。连接为CLI/Python，详见 [Blender工作流](docs/BLENDER_WORKFLOW.md)。

本项目制作工具和素材选型要求全免费。复用E盘Krita、Material Maker/Godot与现有D盘Blender，自带Rigify的生成验证入口保留；当前阿斯特采用为网页设计的16骨骼。双击 `创作工具.cmd` 进入菜单；`creative:status` 查看连接，`creative:validate` 检查工具链，`asset:dev` 在 `127.0.0.1:5193` 单独检查GLB/材质。Three.js同时用于游戏中的实际三维渲染。软件安装文件不进入Git，未配置在线MCP，详见 [全免费制作流程](docs/FREE_CREATIVE_WORKFLOW.md)。

- React + TypeScript + Vite，图标使用 Lucide。
- `src/App.tsx`：页面、交互和槽位编辑。
- `src/catalog.ts`：校验、存储、导入导出、默认回退。
- `src/styles.css`：响应式主题和样式。
- `src/temple/`：游戏界面、十关分阶段谜题、空间布局、防御性存档/动作引擎；`three/`负责角色/环境加载、平面寻路、碰撞、镜头与特效，游戏按需加载。
- `src/temple/mini-game-ui.css`、`game-shortcuts.ts`：满窗口界面、安全区与移动菜单、H/B/J/M/F/Esc面板快捷键；键盘规则由独立测试验证。
- `public/audio/temple/`：三首已核对授权的场景音乐与公开鸣谢，见 [音乐来源](docs/AUDIO_SOURCES.md)。音乐与声音偏好不混入游戏进度，清空旅程不会清空音量设置。
- `assets/blender/temple3d/`、`tools/blender/build_temple_world.py`：可编辑三维源、模型清单与制作脚本；`public/models/temple3d/`为四份GLB，`public/images/temple/items/`为16件道具、背包及人物的透明渲染图。原`temple/stone-key.glb`和石钥脚本保留。
- `public/textures/temple3d/`：真正烘焙的石材颜色/法线/粗糙度贴图与MIT公开许可通知。
- `public/images/covers/` 与 `public/images/temple/`：三张独立封面和十张关卡背景；精确提示词与元数据见 [外庭素材](docs/ARTWORK_OUTER.md) 和 [内殿素材](docs/ARTWORK_INNER.md)。
- `public/images/noctis-portal.png`：内置 imagegen 生成的背景，提示词见 [素材记录](docs/ARTWORK.md)。
- `.github/workflows/ci.yml`：提交和 PR 自动运行测试、类型检查与构建。
- 私有源码仓库：https://github.com/triper3/noctis-game-platform

GitHub 仓库保持私有；网站通过 Sites 独立托管，公开访问地址为 `https://games.soldavia-demo.com/`。托管身份与静态目录配置保存在 `.openai/hosting.json`，生产构建产物为 `dist/`。网站运行不需要本地电脑开机。

线上默认游戏库随发布版本提供；访客自己添加的槽位和收藏仍保存在各自浏览器，不会修改所有访客看到的默认内容。更换设备时可导出/导入目录，跨设备自动同步尚未实现。

源码提交到 GitHub 会运行 CI，但不会自动发布到 Sites；更新线上内容需要另外发布相同源提交对应的构建。默认无登录服务、支付、用户数据采集或外部游戏。页面字体优先尝试 Google Fonts，网络不可达时自动使用本机字体。

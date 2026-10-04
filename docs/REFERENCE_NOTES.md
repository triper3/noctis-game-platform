# 古庙探索游戏参考记录

首次研究：2026-10-03；第一人称、满窗口界面、鼠标捕获与实体机关追加研究：2026-10-04。通过用户指定的 GitHub 插件阅读公开工程资料，借鉴点击探索的组织方式、存档边界及控制界面实践。当前「星渊回响 · 古庙之门」的关卡故事、机关配置、状态转换、界面和测试为本项目原创实现。

## 2026-10-04 实体机关、水路与十种机械门（0.7.0）

- [Three.js 官方关键帧示例](https://github.com/mrdoob/three.js/blob/2bebd158c15d46deb3d772cd400cc6b64f3d908d/examples/webgl_animation_keyframes.html) 与 [Water2](https://github.com/mrdoob/three.js/blob/2bebd158c15d46deb3d772cd400cc6b64f3d908d/examples/jsm/objects/Water2.js)，固定提交 `2bebd158c15d46deb3d772cd400cc6b64f3d908d`，MIT。借鉴时间推进、流动相位和表面视觉分层；本轮通过 Blender 枢轴参数控制实体门，没有复制示例代码、外部场景或水贴图。
- [the-dim-room 门叶](https://github.com/emanuelghdev/the-dim-room/blob/7da441f515c59608d5cfd1a459c39d08ef25e03b/objects/MyPuerta.js) 与 [保险柜门机构](https://github.com/emanuelghdev/the-dim-room/blob/7da441f515c59608d5cfd1a459c39d08ef25e03b/objects/MyCajaFuertePuerta.js)，固定提交 `7da441f515c59608d5cfd1a459c39d08ef25e03b`，MIT。借鉴门框、门叶、铰链与锁栓分离，以及按实际模型维护边界。该项目使用旧 OBJ/MTL 与内置 Three.js，未引入其旧依赖、源代码或模型，也未克隆整仓库。

用户批准使用已安装免费的 `author-game-levels` 与 `create-game-vfx`；继续复用现有 Blender 和满窗口输入工作流，未下载软件或技能。新模型、管路、装置、门与物品由本项目 Blender 脚本制作。镜庭专属光路按真实部件端点显示，不宣称真实镜面光学求解；水路按实体端口、连续前缀和管线绘制，不宣称流体物理模拟。检查点与当前输入分开，避免排淤之后重新调整时把历史完成状态误当成当前连通状态。制作源、回导与实际试玩见 [实体机关设计](MECHANICAL_DESIGN.md)。

## 实际参考资料

工程：[tzachshabtay/pointlesh](https://github.com/tzachshabtay/pointlesh)，默认分支 `main`。这是 TypeScript 点选冒险工具集，README 介绍场景热点、可复用实体、手记、地图与存档；游戏专属谜题仍由普通 TypeScript 定义。

| 已研读文件 | 提供的参考 | 本项目的采用方式 |
| --- | --- | --- |
| [README.md](https://github.com/tzachshabtay/pointlesh/blob/main/README.md) | 场景内热点、物品交互、地图与手记；游戏规则和呈现由应用定义。 | 把十关的场景热点、物品、碑文与机关集中成声明式配置，同时提供场景按钮与文字探索列表。 |
| [packages/core/src/behaviors.ts](https://github.com/tzachshabtay/pointlesh/blob/main/packages/core/src/behaviors.ts) | 行为绑定使用稳定 ID 和 JSON 属性，执行回调留在代码；派发前先验证绑定。 | 存档仅保存热点/物品/控件 IDs 与纯状态；动作通过本项目的 typed action 函数，检查物件存在、值域与前置条件后转换状态。 |
| [packages/core/src/save.ts](https://github.com/tzachshabtay/pointlesh/blob/main/packages/core/src/save.ts) | 存储适配器可注入测试；存档含游戏/版本标识，加载返回经验证的独立候选，不直接改动正在运行的游戏；读写失败具有明确反馈。 | 使用本游戏独立 localStorage key 和 schema 版本；先解析、校验并复制有效状态再交给 UI；内存存储适配器验证保存失败、原文保留与恢复。 |
| [LICENSE](https://github.com/tzachshabtay/pointlesh/blob/main/LICENSE) | MIT 许可，版权人为 Tzach Shabtay（2026）。 | 本次只研读架构与实践，没有复制源码或第三方美术。若后续纳入该工程代码或实质片段，应保留其版权与 MIT 许可，并另行检查具体素材许可。 |

研读时的文件 blob SHA：`behaviors.ts` 为 `ed415d603085503c10a00c7a821a6bef54a9767c`，`save.ts` 为 `a7a722d3f5f63f49ffd2b690efd26f4d69084c84`。这些记录用于识别参考版本，源码链接未来可能随上游更新。

## 本项目的实现范围

0.2–0.3版本采用React固定视点探索，0.4转为Three.js三维场景，0.5采用第一人称眼高视线和实际平面寻路，0.6.0将目标与工具收进按需面板并让场景始终铺满窗口。未引入Pointlesh、Phaser或上游设计器；原来的稳定热点ID与十关TypeScript状态机继续驱动机关，实际交互还校验空间距离与视线遮挡。没有拉取Pointlesh完整工程，没有将其列为依赖，也没有下载其背景、角色、声音等素材。

本项目存档没有沿用上游的格式、校验和或迁移代码。自己的 schema 检查当前层是否解锁、关卡引用是否完整、物品是否有来源、重复 IDs、机关合法值与完成状态是否一致。损坏原文与上一份有效状态分别保留；存储失败不会报告为保存成功。浏览器单次 localStorage 写入的原子替换，是这里保护旧主存档的基础。

十关美术采用本项目独立生成的异世界古庙场景，素材来源与提示词应按实际生成记录维护。公开仓库的代码许可不能自动视作美术、音乐或其他资产的使用授权。

## 2026-10-04 第一人称与插画环境复现

本轮先通过用户指定GitHub插件搜索并读取相近实现，再为现有Three.js项目设计控制和渲染。主要参考：

| 实际研读资料 | 核对内容与采用范围 |
| --- | --- |
| [Three.js PointerLockControls](https://github.com/mrdoob/three.js/blob/2bebd158c15d46deb3d772cd400cc6b64f3d908d/examples/jsm/controls/PointerLockControls.js) | YXZ旋转、俯仰限制与原生鼠标锁定；本项目独立实现相机、移动、失焦释放、触屏和交互契约，没有引入额外FPS引擎。 |
| [Three.js SSAO示例](https://github.com/mrdoob/three.js/blob/2bebd158c15d46deb3d772cd400cc6b64f3d908d/examples/webgl_postprocessing_ssao.html)、[GTAO示例](https://github.com/mrdoob/three.js/blob/2bebd158c15d46deb3d772cd400cc6b64f3d908d/examples/webgl_postprocessing_gtao.html) | 比较深度/法线预处理和环境遮蔽成本；实际采用已有Three.js SSAOPass，华丽档使用降采样、12采样核，并排除天空、水面和透明特效，其他档关闭该Pass。没有声称使用GTAO或光线追踪。 |
| [mvysny/threejs-3dmaze](https://github.com/mvysny/threejs-3dmaze)、[game.js](https://github.com/mvysny/threejs-3dmaze/blob/master/game.js) | 研读第一人称迷宫的逻辑/显示边界与移动思路；本项目保留自己的导航与机关引擎。根目录未找到LICENSE，因此仅作为思路参考，没有复制该工程代码、模型或贴图。 |
| [Three.js PointerLockControls文档](https://threejs.org/docs/pages/PointerLockControls.html)、[SSAOPass文档](https://threejs.org/docs/pages/SSAOPass.html) | 核对浏览器控制接口和现有WebGL后期适配；使用本项目已安装的Three.js 0.186.1，没有迁移到WebGPU。 |
| [Blender glTF手册](https://docs.blender.org/manual/en/4.5/addons/import_export/scene_gltf2.html) | 核对PBR图片导出与坐标；新原创网格保留可编辑源、稳定节点与真实嵌入材质。 |

Three.js研读固定提交为 `2bebd158c15d46deb3d772cd400cc6b64f3d908d`；迷宫 `game.js` blob为 `0ebcbe36f8bade048b81b6315f91e15252e02243`，README blob为 `1f37423205045057ba6654a9044a3cadc3372374`。天空/水景的官方参考另见 [环境氛围](CINEMATIC_ATMOSPHERE.md)。Three.js为MIT；正式资源 `public/licenses/THREE.txt` 保留完整版权及许可通知。

原插画仅作为美术方向。雕花建筑、双门、藤蔓与蕨类由项目Blender脚本原创制作；天空、星云、流水和散射为独立实时视觉实现。没有下载未授权资产，也没有把平面室内图片包围玩家来代替真实环境。本轮复用现有免费软件与依赖，未下载或安装新skills。

完整浏览器试玩发现细节合批后，原生Mesh.raycast会逐面扫描，每次近距视线和标签检测带来明显CPU成本。追加研读 [gkjohnson/three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh) README、package.json与LICENSE；采用MIT包0.9.15，声明peer `three >=0.159.0`，与本项目0.186.1满足版本要求并通过实际构建。只给本关静态合批网格添加MeshBVH及局部acceleratedRaycast，使用firstHitOnly；没有覆写全局Mesh原型或修改动画网格。实体先筛选，准星保持10Hz更新，输入交互立即重新检查，切关释放加速树。正式资源 `public/licenses/THREE-MESH-BVH.txt` 保留Garrett Johnson版权及MIT全文。这是代码依赖，未安装skills。

## 2026-10-04 满窗口小游戏界面（0.6.0）

本轮通过用户指定GitHub插件读取官方示例，再核对MDN的原生全屏契约。借鉴范围是锁定/解锁时菜单可见状态和浏览器能力边界；面板、快捷键、返回暂停上下文及满窗口布局由本项目独立实现，没有复制示例源码。

| 实际研读资料 | 核对内容与采用范围 |
| --- | --- |
| [Three.js pointerlock示例](https://github.com/mrdoob/three.js/blob/bae834d3558321fd3b38200735eebfb6acb5e149/examples/misc_controls_pointerlock.html) | GitHub记录的最近修改为2026-05-09；只借鉴lock/unlock时切换菜单可见状态。游玩中意外释放锁定自动暂停，主动打开工具面板造成的解锁不再额外暂停。固定提交便于追溯；Three.js的MIT完整通知继续保留于`public/licenses/THREE.txt`。 |
| [MDN Element.requestFullscreen](https://developer.mozilla.org/en-US/docs/Web/API/Element/requestFullscreen) | 原生全屏依赖用户激活与浏览器允许。开始按钮在同步点击内直接请求游戏根节点全屏，F/菜单允许重试；拒绝或缺少API时仍保持viewport满窗口。 |
| [MDN Fullscreen API](https://developer.mozilla.org/en-US/docs/Web/API/Fullscreen_API)、[全屏指南](https://developer.mozilla.org/en-US/docs/Web/API/Fullscreen_API/Guide) | 用fullscreenchange和fullscreenElement跟踪真实浏览器状态，退出原生全屏不恢复旧页面卡片尺寸；浏览器主动退出原生全屏时，世界画面进入暂停；F或菜单主动切换不额外暂停。 |

使用用户明确批准的已安装`game-ui-ux`技能检查HUD、安全区、键盘面板与移动入口；没有下载或安装新技能、软件及依赖。79项主自动检查通过；此前56项Blender回导是资产制作阶段的验证，本轮没有重建资产。0.6.0已验证桌面满窗口/原生全屏、快捷键、焦点、首关实际解谜过门与存档，以及390×844/844×390触屏模拟的行走、环顾和面板。候选构建与最后反馈计数调整后的构建分别记录；长触屏runner一次菜单等待超时与分段重测成功均保留，不推定产品原因。详情与实体手机、原生Esc工具边界见`TEMPLE_3D.md`。正式发布以实际部署结果记录，不从源码版本推定已经上线。

## 2026-10-04 鼠标捕获与继续探索（0.6.1）

针对开始后仍需按住鼠标才能环顾的问题，继续研读官方Pointer Lock资料，明确用户激活、全屏调用顺序与默认解锁手势。采用方式为本项目独立的输入与面板生命周期修正，没有复制官方示例源码。

| 实际研读资料 | 核对内容与采用范围 |
| --- | --- |
| [Three.js pointerlock示例](https://github.com/mrdoob/three.js/blob/bae834d3558321fd3b38200735eebfb6acb5e149/examples/misc_controls_pointerlock.html) | 继续使用最近修改为2026-05-09的固定提交，参考用户点击进入控制及lock/unlock时菜单可见状态。Three.js为MIT，现有`public/licenses/THREE.txt`保留完整通知；仅研读，没有复制源码。 |
| [MDN Pointer Lock API](https://developer.mozilla.org/en-US/docs/Web/API/Pointer_Lock_API) | 锁定后隐藏光标，通过mousemove的movementX/movementY连续控制视线；浏览器默认解锁后再次请求需要新的用户操作。开始、关闭按钮、对应面板快捷键和继续探索提供申请入口，Esc关闭不会立即抢回鼠标；拒绝或不支持时保留右键拖动。 |
| [MDN requestPointerLock安全要求](https://developer.mozilla.org/en-US/docs/Web/API/Element/requestPointerLock#security) | 同一用户手势内同时申请Pointer Lock和全屏时，先请求Pointer Lock，再请求全屏，避免全屏消耗瞬时用户激活。标题预加载同一场景，ready后同步启用输入，再按此顺序调用；不等待音乐或异步加载后才申请。 |

面板主动打开释放鼠标，实际关闭按钮或对应工具快捷键返回世界时重新申请；从暂停进入的子面板先回到暂停，继续探索才申请。Esc关闭等待下一次点击。浏览器提供`requestPointerLock`时，未锁定canvas的mouse输入分支首次左键仅捕获，成功后的下一次左键才交互；API不支持时保留拖动与单击交互。穿门暂禁移动并保留既有锁定，粗指针触控不自动申请鼠标锁定；开始和面板关闭的自动申请按fine指针分类判断。

沿用此前已获用户批准的`game-ui-ux`与免费制作流程，没有新增技能安装、软件、依赖或模型资产。79项主自动检查与生产构建通过，候选`Clz-Yc4_`有52项浏览器检查通过：桌面20项、首关真实通关与穿门20项、NotAllowedError锁定回退6项、触屏6项。追加诊断发现旧全屏CSS优先级令手机场景少98px；仅修正场景选择器优先级后的最终`index-BNztR7S0`/`TempleGame-BbRUByRM`/`TempleGame-CtN7U0mE`另通过22项桌面核心与手机竖横屏原生全屏、触摸复核。原始失败与诊断仍保留；浏览器最小化/调用中失焦的锁定解除及暂停须按实际控制边界判断，不直接归为产品缺陷。具体证据范围见`TEMPLE_3D.md`。0.6.0试玩和此前56项Blender回导各自保留原验证边界，两轮74项不表述为最终CSS构建全部关卡重测或已经发布。

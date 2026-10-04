# 古庙探索游戏参考记录

研究日期：2026-10-03。通过用户指定的 GitHub 插件阅读公开工程资料，借鉴点击探索的组织方式与存档边界。当前「星渊回响 · 古庙之门」的关卡故事、机关配置、状态转换、界面和测试为本项目原创实现。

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

0.2–0.3版本采用React固定视点探索，0.4转为Three.js三维场景，0.5采用第一人称眼高视线和实际平面寻路。未引入Pointlesh、Phaser或上游设计器；原来的稳定热点ID与十关TypeScript状态机继续驱动机关，实际交互还校验空间距离与视线遮挡。没有拉取Pointlesh完整工程，没有将其列为依赖，也没有下载其背景、角色、声音等素材。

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

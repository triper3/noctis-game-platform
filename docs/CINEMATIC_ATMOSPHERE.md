# 三维古庙的天空、天光与水景

2026-10-04：参考本项目原始 `room-01/05/07/10.webp` 等十关插画的场景特征重新设计三维环境氛围。实际建筑、道具与可行走空间仍来自 Blender 网格；这些氛围着色器不替代实体场景，也不改变存档或导航。

`src/temple/three/cinematic-environment.ts` 的 `createCinematicEnvironment(scene, roomGroup, camera, level, spatial, templates?)` 返回视觉group、config、update、setOptions、setPaused、stats和dispose。每关新建并加入roomGroup，换关前dispose；逐帧传入实际可执行dt，暂停与后台传0或setPaused(true)。低/中/高画质分别64/156/280粒子、1/2/3天光锥；减弱动态最多40粒子且冻结天空、波纹、雾与微粒时间。单关最多18个附加可绘制对象，不新增反射渲染目标或额外场景重绘。模块独立拥有并释放几何、材质及自己的SpotLight shadow，不触碰Blender共用资产。

原插画的复现重点：第一关灰石藤蔓外庭的明亮天空和晨光；第二关金色壁画余晖；第三关冷色镜厅；第四关琥珀衡量殿；第五关蓝色流动水渠和月光；第六关绿色萤火藏书殿；第七关遍布星系的穹顶；第八关祭火；第九关顶棚破裂后透入白金色天光的神谕；第十关紫蓝宇宙核心。天空为全方向程序化穹幕，星云银河、月轮、日光与云层均实时着色生成；没有把平面室内插画映射到玩家四周来冒充可转身的三维空间。

## 灯源与边界

唯一新增集中光源来自屋顶4.8米采光口，圆形散射源中心 `[0,max(12,height),-2]`、半径2.2米。建筑必须保留该开口，来源为可见天空/月光/星冠；可见散射源、天光锥与SpotLight属于同一sourceGroup。配置显式记录emitterId/lightId/坐标/颜色/强度/距离/occlusion/fallback。这是通过开口的世界天光；其余世界填充另由主渲染器管理，不把环境照明说成来自某个没有模型的火把。天光锥是有固定预算的视觉散射近似，不是实时体积光线追踪。

第五与第十关水渠在房间行走边界之外，宽3米，内岸保持x=±(width/2+0.05)，与路线之间留出间隙。0.5.1将这两关的独立栏杆降低至0.8米，并向外延伸水渠，使站立视线能越过0.85米高、0.72米厚的实体窗台观察远岸水面；其他房间仍保留原栏杆。高处瀑布仅属于外围装饰。焦散位于边界内侧墙面上；低画质关闭瀑布和侧雾，保留清晰水色与波纹。没有新增坑、桥、台阶或需要攀爬的路线。

## GitHub官方参考与许可

通过用户指定GitHub插件实际研读以下Three.js官方源码：

- [Sky.js](https://github.com/mrdoob/three.js/blob/dev/examples/jsm/objects/Sky.js)：背面天空几何、相机远平面投影、线性色彩→tone mapping→输出色彩处理。这里的日夜天空、星群及银河为项目独立着色器，未引入完整Preetham散射实现。
- [Water.js](https://github.com/mrdoob/three.js/blob/dev/examples/jsm/objects/Water.js)：多个不同速度波纹、Schlick Fresnel、视角对水面颜色的影响。本作以独立数学波纹和程序化高光复现，避免官方水面每帧需要额外镜像场景渲染的开销；没有把模拟高光说成真实倒影。
- [SSAOPass.js](https://github.com/mrdoob/three.js/blob/dev/examples/jsm/postprocessing/SSAOPass.js)：核对多渲染目标与深度/法线处理成本。氛围模块本身不添加后期；主渲染器在华丽档使用独立TempleOcclusionPass的12样本半分辨率SSAO，排除visualOnly装饰，其他档关闭。
- [Three.js LICENSE](https://github.com/mrdoob/three.js/blob/dev/LICENSE)：MIT，Copyright © 2010–2026 three.js authors；正式资源 `public/licenses/THREE.txt` 保留完整通知。氛围模块没有第三方纹理、商业资产或订阅要求；交互检测另采用免费MIT的BVH库，见 [参考说明](REFERENCE_NOTES.md)。

配置与生命周期测试：`node --experimental-strip-types --test src/temple/three/cinematic-config.test.ts`。实际shader编译、第一人称转身、各关视觉接缝、画质差异与性能由完整游戏浏览器验证。

# 点选探索游戏参考记录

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

本作采用 React 固定视点探索，不引入 Pointlesh、Phaser、人物导航、多边形走路区域或其设计器服务。热点使用场景百分比坐标，另有等效文字按钮；十关机关由纯 TypeScript 状态机驱动。没有拉取 Pointlesh 完整工程，没有将其列为依赖，也没有下载其背景、角色、声音等素材。

本项目存档没有沿用上游的格式、校验和或迁移代码。自己的 schema 检查当前层是否解锁、关卡引用是否完整、物品是否有来源、重复 IDs、机关合法值与完成状态是否一致。损坏原文与上一份有效状态分别保留；存储失败不会报告为保存成功。浏览器单次 localStorage 写入的原子替换，是这里保护旧主存档的基础。

十关美术采用本项目独立生成的异世界古庙场景，素材来源与提示词应按实际生成记录维护。公开仓库的代码许可不能自动视作美术、音乐或其他资产的使用授权。

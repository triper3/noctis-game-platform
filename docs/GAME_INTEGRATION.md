# 游戏接入

## 在界面里添加

1. 点击“添加槽位”，填写名称、游戏类型与简介。
2. 游戏尚未完成时，状态选“规划中”或“开发中”，启动地址可留空。
3. 开发完成后，填写游戏地址并将状态切换为“可游玩”。
4. 在游戏详情中点击“开始游戏”，游戏会在新标签页打开。

界面编辑保存于当前浏览器。它不会直接改动源代码或写入 GitHub；要共享默认目录，请导出 JSON 并更新 `public/data/games.json`。

## 项目内游戏

静态 HTML、Canvas、Three.js、WebGL 等游戏可放在：

```text
public/games/my-first-game/
  index.html
  assets/
```

槽位启动地址填写 `games/my-first-game/index.html`，不要以 `/` 开头，这样平台部署在子目录时仍可使用。游戏自身资源也应使用相对路径。Unity、Godot 等 Web 导出如需要特殊 MIME、压缩头或跨源隔离，应在最终托管环境单独配置并验证。

## 独立部署的游戏

填写完整 `https://` 地址即可。平台不嵌入不受控 iframe，也不要求游戏分享管理权限。网络链接只允许 http/https；拒绝脚本、data URL、含账号密码的链接和协议相对地址。

## 配置格式

```json
{
  "version": 1,
  "games": [
    {
      "id": "my-first-game",
      "title": "我的第一个游戏",
      "subtitle": "A NEW ADVENTURE",
      "description": "游戏简介",
      "genre": "探索冒险",
      "status": "planned",
      "theme": "violet",
      "cover": "",
      "launchUrl": "",
      "featured": true
    }
  ]
}
```

所有字段都必须存在，允许空白的文本字段使用空字符串。`id` 唯一，由字母、数字、连字符、下划线组成，以字母或数字开头，最长 64 字符。

| 字段      | 可选值或说明                                              |
| --------- | --------------------------------------------------------- |
| genre     | 探索冒险、休闲治愈、策略模拟、动作挑战、其他              |
| status    | planned（规划中）、development（开发中）、ready（可游玩） |
| theme     | violet、amber、emerald、blue                              |
| cover     | 空字符串使用默认背景；也可填写本地相对路径或网络图片 URL  |
| launchUrl | ready 状态必填，支持相对路径或 http/https 地址            |
| featured  | 是否加入首页精选；多个精选可翻页；无精选则展示前三款      |

最多 1000 个槽位，JSON 最大 8 MiB。导入会完整校验后再替换，不会悄悄丢弃错误条目。第三方封面不保证长期可用；重要素材建议放在 `public/images/` 内。

## 保存与恢复

- 目录键：`noctis.catalog.v1`。
- 收藏键：`noctis.favorites.v1`。
- 导入配置会替换当前目录，确认框提供“先导出备份”。
- 数据损坏或浏览器存储被禁用时显示提示；保存失败不会显示成功。
- 浏览器中的更改不是线上全局后台。需要多设备同步或公开平台时，再接入后端与权限管理。

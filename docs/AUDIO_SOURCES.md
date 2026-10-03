# 古庙背景音乐来源

核对日期：2026-10-03（Asia/Shanghai）。三首均来自作者在 OpenGameArt 发布的作品页，已核对该页明确标注的许可证及 Creative Commons 原始许可说明。正式资源随静态网站提供，不在游玩时依赖音乐站点、第三方播放器或个人电脑。

## 场景映射

| 游戏阶段 | 曲目与作者 | 许可 | 项目文件 | 原曲时长 |
| --- | --- | --- | --- | --- |
| 第 1–4 关：外庭、壁画、镜庭、衡量殿 | Ancient Temple — Alexandr Zhelanov | CC BY 4.0 | `public/audio/temple/outer-sanctum.mp3` | 96.75 秒 |
| 第 5–8 关：汲月水廊、萤火藏室、星盘穹顶、无声祭殿 | Nautilus — poinl | CC0 1.0 | `public/audio/temple/sunken-halls.mp3` | 216.14 秒 |
| 第 9–10 关：破碎神谕、星渊之心 | Another space background track（归档名 ObservingTheStar）— yd | CC0 1.0 | `public/audio/temple/stellar-heart.mp3` | 134.43 秒 |

选曲依据作者给出的主题与标签：第一首定位为神秘古庙的冒险序曲，第二首围绕水下氛围，第三首标注 astral、magical、holy、star、relaxing、loop。项目据此把音乐变化对应到由外庭、地下水廊到星渊核心的旅程。已做完整解码及响度/峰值分析；这份记录不把客观分析写成已人工试听。

## 来源与署名

**Ancient Temple / Alexandr Zhelanov**

- [作者发布页](https://opengameart.org/content/ancient-temple)
- [原始 Ogg 下载](https://opengameart.org/sites/default/files/Ancient%20Temple.ogg)
- 作者在该页提供的[频道链接](https://www.youtube.com/channel/UCxmng6_DMIayDwkiWGVzVRQ)
- [CC BY 4.0 说明](https://creativecommons.org/licenses/by/4.0/)及[完整法律文本](https://creativecommons.org/licenses/by/4.0/legalcode)
- CC BY 4.0 允许复制、再分发与改编，包括商用；项目保留作者、曲名、作品来源、许可链接与处理说明。游戏的音乐鸣谢应可访问，并链接公开的 `audio/temple/ATTRIBUTION.txt`。不暗示作者为本项目背书，不对音乐施加额外权利限制。

**Nautilus / poinl**

- [作者发布页](https://opengameart.org/content/nautilus)
- [原始 MP3 下载](https://opengameart.org/sites/default/files/ambient2%28Nautilus%29_4.mp3)
- [CC0 1.0 说明](https://creativecommons.org/publicdomain/zero/1.0/)及[完整法律文本](https://creativecommons.org/publicdomain/zero/1.0/legalcode)
- 发布页标注 CC0；允许复制、修改与再分发，包括商用。无需强制署名，项目仍保留作者和来源。

**Another space background track / yd**

- [作者发布页](https://opengameart.org/content/another-space-background-track)
- [作者提供的 ZIP 下载](https://opengameart.org/sites/default/files/ObservingTheStar.zip)
- 从 ZIP 提取 `ObservingTheStar.ogg`；归档中的 LMMS 源工程 `ObservingTheStar.mmpz` 未用于网站。
- [CC0 1.0 说明](https://creativecommons.org/publicdomain/zero/1.0/)及[完整法律文本](https://creativecommons.org/publicdomain/zero/1.0/legalcode)
- 发布页标注 CC0；允许复制、修改与再分发，包括商用。无需强制署名，项目仍保留作者和来源。

完整可公开分发的英文署名与修改说明见 [ATTRIBUTION.txt](../public/audio/temple/ATTRIBUTION.txt)。音乐许可证独立于私有源码仓库和项目其他美术资产。

## 处理与验证

- 三首均保留完整音乐与时长，未重新编曲、节选、变速或添加配器。
- 使用 FFmpeg 7.1：两遍测量 `loudnorm`，目标 -22 LUFS、true peak 上限 -3 dBTP、LRA 参数 11；转为 MP3 128 kb/s、44.1 kHz、立体声，并填写曲名和作者 ID3 元数据。
- 实测输出综合响度分别为 -22.44、-22.44、-22.55 LUFS；真峰值分别为 -12.58、-5.95、-3.44 dBTP，无超满幅峰值。播放器还可整体调低音量。
- 每个正式文件用 FFmpeg 完整解码至空输出，返回 0、错误日志为空，确认未截断或损坏。MP3 为网页音频兼容格式，播放器交互、暂停、切曲与移动端播放需随界面单独实测。
- 正式音频共 **7,160,417 字节（约 7.16 MB / 6.83 MiB）**，共约 7 分 27 秒；按当前场景载入而非首屏一次加载全部曲目，可控制首屏网络开销。
- 原始下载、临时音频处理工具和检测 JSON 存于被 Git 忽略的 `output/audio-source/`、`output/tools/audio-python/`，仅为本次资产处理资料，非回退备份或线上运行依赖。正式资源为上表三个 MP3 和署名文本。

### 正式文件校验

| 文件 | 字节数 | SHA-256 |
| --- | ---: | --- |
| `outer-sanctum.mp3` | 1,549,054 | `5a36681d5bfb62bf233493b040c28b45cbc418b5c04748f3b70f0d47eec5bb5f` |
| `sunken-halls.mp3` | 3,459,172 | `569eac1f8062cfd3975c854aab994e3609a8bf5a0fb078246d4133f4ab0baa65` |
| `stellar-heart.mp3` | 2,152,191 | `0ec607193ff7982300505416960ed061bfb4addb5d109277330fb64849e85309` |

### 原始来源校验

| 下载或提取文件 | SHA-256 |
| --- | --- |
| `Ancient Temple.ogg` | `d8ac921e4184ee98df0672078ab8f58844d4f0fc26d775869b105c9786dee20e` |
| `ambient2(Nautilus)_4.mp3` | `4c08892bf92c2cd57b9b8d37295b12d6de4c3f7e74c1c421dff26415e7e4c14f` |
| `ObservingTheStar.zip` | `295ecdc6daa96c0101a022d3a09314fc6ed86342ffee7387e8e9854ace3f8a30` |
| 归档中的 `ObservingTheStar.ogg` | `d208059cbe7b21154a9b7844d98ac9ad754617a5a321c5e507d203a907abe665` |

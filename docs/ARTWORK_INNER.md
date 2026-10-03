# 星渊回响 · 内殿场景美术

生成日期：2026-10-03（Asia/Shanghai）。

使用内置 `image_gen` 工具，按 `imagegen` 技能，6 个场景各调用一次生成独立完整环境。未使用 CLI/API 或拼图分割。所有图片均是无人物、无 UI、无文字的异世界银灰古庙环境。围绕中央出口、左右可探索装饰与平坦前景构图，从月蓝水廊、晶萤藏室、星图穹顶、肃穆祭殿、破碎神谕逐步深入至宇宙核心。

源图复制至本项目 `output/imagegen/room-05.png` 至 `room-10.png`（被 Git 忽略），原始内置工具输出留在 `$CODEX_HOME/generated_images/01a10055-4f45-79a0-9c16-484bca41a417/`。上线文件为 `public/images/temple/room-05.webp` 至 `room-10.webp`。仅用 Pillow 转为 RGB 并 WebP 压缩：quality=84，method=6；没有裁剪、调色或拼接。

| 关卡 | 场景 | 尺寸 | WebP 字节 |
| --- | --- | --- | ---: |
| 05 | 汲月水廊 | 1672 × 941 | 297200 |
| 06 | 萤火藏室 | 1672 × 941 | 215860 |
| 07 | 星盘穹顶 | 1672 × 941 | 407064 |
| 08 | 无声祭殿 | 1536 × 1024 | 243520 |
| 09 | 破碎神谕 | 1672 × 941 | 253002 |
| 10 | 星渊之心 | 1672 × 941 | 317984 |

各资产均已检查实际生成图，确认风格、出口、独立场景特征和前景；WebP 解码及尺寸通过检查。视觉上不同的关卡设计不是共用图片色相变换。

## 精确生成提示词

### 05 · 汲月水廊

- 文件：`public/images/temple/room-05.webp`。
- 工具原图：`exec-4c648467-95cf-4aa2-8026-931bcd4a5af3.png`。

```text
Use case: stylized-concept. Asset type: single full-screen exploration game environment background, chapter 05 'Moonwater Corridor' inside an ancient otherworldly temple. Create one standalone wide cinematic painterly scene, 16:9 landscape, preferably 1536x1024 or larger. Front-facing one-point perspective at standing eye height. Same civilization throughout: ancient silver-grey basalt and pale carved stone, restrained bronze mechanisms, intricate geometric sacred engravings. Here the temple narrows into an elegant deep corridor with two shallow moon-blue water channels along the left and right. Distinct readable water routing mechanisms and rounded sluice basins on both sides around x20% and x80%, y55%. A grand sealed bronze stone doorway at center x50% y42%. Rippling blue reflected moonlight, a narrow shaft of lunar light from roof, delicate mist. Foreground and route to doorway are continuous FLAT DRY WALKABLE STONE FLOOR, no giant staircase or bottomless foreground. Rich architectural depth and worn realism, lush beautiful controlled palette, enough ambient light for visible puzzle details. No people, characters, UI, HUD, interface, letters, text, captions, watermark, collage, contact sheet or panels. Single complete room illustration, not a puzzle diagram.
```

### 06 · 萤火藏室

- 文件：`public/images/temple/room-06.webp`。
- 工具原图：`exec-4293f037-fac9-4422-adcf-812bedcad484.png`。

```text
Use case: stylized-concept. Asset type: single wide background for an exploration puzzle game, room 06 'Firefly Archive' deep inside an otherworldly ancient temple. Make one distinct complete room illustration in 16:9 landscape, 1536x1024 or larger if possible. Cinematic painterly game environment, one-point front perspective at standing height. Architecture belongs to the same ancient silver-grey stone civilization with pale carvings and restrained bronze, but scene is a SEALED INTIMATE ARCHIVE CHAMBER, rectangular sculpted walls rather than another corridor. Countless softly glowing emerald crystalline fireflies hang in still air between stone archive shelves. On left and right around x20% and x80% y55%, weathered tablets and mineral archive monoliths sit on low plinths, abstract etched geometry without readable writing. A wide low ancient geometric gameboard inset in the mid-floor, very subtle green glow. A sealed silver-grey arch doorway at center x50% y42%, small crystal niches around frame. Flat unobstructed stone foreground floor and continuous walkable route. Quiet secret magical atmosphere, green crystal light balanced by warm soft wall lamps, visible tactile details, enough brightness to read scene. No people, figures, UI, HUD, labels, words, letters, captions, watermarks, collage, contact sheet, frame borders, panels. One standalone beautiful environment.
```

### 07 · 星盘穹顶

- 文件：`public/images/temple/room-07.webp`。
- 工具原图：`exec-dc5d1611-6f2b-4274-8042-947843558f61.png`。

```text
Use case: stylized-concept. Asset type: single full scene puzzle exploration videogame background, chapter 07 'Star Chart Dome' in an ancient otherworldly temple. Produce one standalone cinematic painterly 16:9 landscape room artwork, 1536x1024 or above. Front-facing one-point perspective. Same civilization: weathered silver-grey stone, pale carvings, fine bronze and gold geometric detail. UNIQUE LARGE DOMED ASTRONOMICAL SANCTUARY. A huge vaulted dome across upper half carved with intricate celestial maps and constellations, no readable text. Golden celestial rings arch overhead, thousands of deep blue stars suspended in dome. A large elegant armillary sphere at left midground x20% y55% and engraved astronomical astrolabe instrument at right x80% y55%, both on ancient stone stands, matching practical interactive points. Sealed silver-black double doorway at center x50% y42%, rim glowing faintly with star-patterned gold. Open FLAT silver stone foreground floor, a broad continuous straight walkway to doorway. Blue star illumination interwoven with muted gold, gently magical observatory feeling, detailed but clear architecture, never too dark. No people, characters, UI, HUD, captions, letters, logos, readable writing, watermark, collage, contact sheet, panels. This must have genuinely different spatial design than a corridor or archive room.
```

### 08 · 无声祭殿

- 文件：`public/images/temple/room-08.webp`。
- 工具原图：`exec-b26dda21-95cd-4f54-a390-7236ba94cd2d.png`。

```text
Use case: stylized-concept. Asset type: single fullscreen exploration game background, room 08 'Silent Sanctuary', deep otherworldly ancient temple. One standalone wide 16:9 cinematic painterly videogame environment, 1536x1024 or above, front-facing one-point perspective at standing height. An austere monumental SQUARE ritual hall, ancient grey-silver stone architecture, dark aged copper sacred geometric ornaments, imposing tall fluted pillars and heavy stone lintels. Unique quiet ritual composition. Very tall narrow central double door at x50% y42%, its stone surface covered in circular geometric sacred seals and dark copper lines; a thin red ember pulse on seal. On left and right around x20% and x80% y55%, substantial copper ceremonial braziers glow with calm small orange flame above low silver stone altar tables. Muted deep red cloth bands hanging high between pillars, not a lavish palace. Heavy solemn atmosphere, fine ash motes, respectful and mysterious, NO blood, no horror violence. Flat continuous silver-grey stone floor in foreground with spare engraved ritual channels, broad open clear walking area toward exit. Materials and details readable with gentle ambient stone light and fire reflection, not crushing black. No people, characters, UI, HUD, letters, writing, captions, logos, watermark, collage or panels. Not a hue shift of a previous environment: strong closed square ritual hall geometry.
```

### 09 · 破碎神谕

- 文件：`public/images/temple/room-09.webp`。
- 工具原图：`exec-2d48aeaf-4f0e-4e4a-8709-26035c80e9d8.png`。

```text
Use case: stylized-concept. Asset type: single full-room environment background for exploration puzzle videogame, room 09 'Broken Oracle' at the innermost part of an otherworldly ancient temple. Create ONE standalone cinematic painterly landscape 16:9 composition, at least 1536x1024 resolution. Front-facing one-point perspective at standing eye level. Same old civilization of silver-grey carved stone and precise thin gold ornament. DISTINCT RUINED ORACLE CHAMBER: a cavernous deep square hall with a gigantic fractured ancient stone guardian STATUE integrated into far wall beside central door, just an inanimate ruined sculpture, not a living person. Its faceless sculpted head and circular divine seal have cracked into marble and white-gold stone fragments. Many small pale fragments hang suspended far above the walking floor like a frozen magical memory. Heavy closed grey stone gateway at center x50% y42% with a fragmented geometric halo above. Left and right x20% and x80% y55% have low relic plinths holding broken pale gold sacred geometric seal pieces. Clear FLAT uninterrupted foreground stone floor and broad walkable route toward door, no obstacle piles at feet, no foreground pit, no staircase spanning scene. Pearly white and muted gold light, dust shafts from broken high roof, hints of blue magic, ancient mysterious collapse but calm and very readable details. No humans, playable character, HUD, UI, letters, text, captions, logo, watermark, collage, panels or contact sheet. Make this its own spatial scene, not simply recolored ritual hall.
```

### 10 · 星渊之心

- 文件：`public/images/temple/room-10.webp`。
- 工具原图：`exec-73706472-d3bc-4d44-8cdc-70362c11fc81.png`。

```text
Use case: stylized-concept. Asset type: final chapter fullscreen environment background for exploration game, room 10 'Heart of the Star Abyss', the deepest secret of an ancient otherworldly temple. Create ONE stunning standalone wide 16:9 cinematic painterly game environment, at least 1536x1024 if possible. Front-facing one-point perspective, majestic and richly detailed but readable. Ancient silver-grey and pearl stone civilization, restrained gold celestial engraving. UNIQUE EPIC INNERMOST SANCTUM: enormous stone ribs frame an impossible luminous cosmic core behind the central sacred gate. A tall sealed sacred door / celestial seal stands at center x50% y42%, surrounded by concentric starlit rings and fine golden orbital arcs; immense blue-violet star nebula and distant galaxies shimmer behind it like a contained cosmic well. No giant hole in foreground: a continuous wide FLAT polished silver stone exploration floor occupies bottom half, clear walkway to seal. Left and right x20% and x80% y55% have paired low ancient relic plinths, pale starstones and subtle energy channels. Architecture gradually opens into cosmic depth above and behind while preserving tangible stone temple floor and portals. White gold starlight, ethereal deep blue and violet, luminous sacred awe, high ambient readability, final discovery feeling. No living people, characters, UI, HUD, labels, text, captions, logo, watermark, collage, panels or contact sheet. Separate complete room, no split views, avoid conventional sci-fi metal laboratory.
```



# NOCTIS 封面与外层神庙场景资产

生成日期：2026-10-03（Asia/Shanghai）。

使用 `imagegen` 技能的 **built-in image_gen** 模式。7 个主题分别调用工具独立生成，未使用 API/CLI，未通过拼图、换色或代码绘图替代。原始 PNG 已复制到项目 `output/imagegen/`（Git 忽略）；正式 WebP 在 `public/images/`，只进行 RGB 转换与 WebP 压缩，未进行内容编辑。工具输出约 16:9、1672 像素宽，全部保留原始构图。

## 资产清单

| 主题 | 正式文件 | 尺寸 | 字节 | WebP quality | 场景要点 |
| --- | --- | --- | --- | --- | --- |
| 星渊回响 | `public/images/covers/stellar-echo.webp` | 1672×941 | 489142 | 88 | 古庙实体入口、星渊、银蓝考古探索 |
| 林间来信 | `public/images/covers/forest-letters.webp` | 1672×941 | 486104 | 84 | 晨光森林、树根木屋、邮筒信件与小径 |
| 边境纪元 | `public/images/covers/frontier-era.webp` | 1672×941 | 431852 | 88 | 夕照荒原、城堡群、商队与遥远山脉 |
| 苔痕门廊 | `public/images/temple/room-01.webp` | 1672×940 | 429086 | 88 | 露天入口、左碑铭、右供台、中央闭门 |
| 壁画回廊 | `public/images/temple/room-02.webp` | 1672×941 | 388440 | 88 | 室内拱廊、左天体壁画、右符文台、中央闭门 |
| 镜光庭 | `public/images/temple/room-03.webp` | 1672×941 | 352216 | 88 | 透天月光、左镜柱、右晶光台、中央圆門 |
| 衡量殿 | `public/images/temple/room-04.webp` | 1672×941 | 371332 | 88 | 左天平、右石秤砣、中央沉重门 |

## 构图与质检

三张封面分别采用星渊古庙、晨光森林木屋、荒原边城的独立题材和构图。四个神庙房间延续灰银石材与天体纹样，由露天苔痕入口进入壁画拱廊、镜光庭与厚重衡量殿。每张均检查中央闭门、左/右探索区域、地面层次、可读亮度及无人物/文字/UI。建议热点以中央门约 (50%,42%)、左右物体约 (20%,55%) 和 (80%,55%) 为初始值，最终以游戏实际呈现为准。

## 原图与生成提示词

### 星渊回响

原图：`output/imagegen/stellar-echo.png`。

```text
Use case: stylized-concept. Asset type: premium game library cover, wide 16:9 cinematic illustration, high detail 2048x1152. Primary request: 星渊回响 / Stellar Echo, an archaeological exploration of an otherworldly ancient temple on the edge of a vast distant star abyss. Scene: silver grey carved stone entrance built into a sheer crystalline mountain, enormous weathered arch, stair path arriving at a sealed ancient doorway, strange astronomical carvings without actual writing. Above and beyond the mountain a deep starry sky opening into a distant galaxy chasm, luminous pale blue silver stars and nebula reflected in stone. The temple is real architecture, not a generic glowing portal ring. Composition: wide atmospheric landscape, temple slightly right of center, layered foreground rubble and ancient carved stones, distant cosmic vista with depth, sophisticated and readable when shown as a card. Style: meticulous painterly cinematic environment concept art, realistic stone texture, luminous controlled silver blue lighting, bright enough to read detail. No people, no monsters, no text, no watermark, no user interface, no collage.
```

### 林间来信

原图：`output/imagegen/forest-letters.png`。

```text
Use case: stylized-concept. Asset type: premium cozy game library cover, wide landscape 16:9, 2048x1152 high detail. Primary request: 林间来信 / Letters in the Forest, a quiet magical woodland where old letters await discovery. Scene: lush mossy forest in soft morning light, giant twisting roots cradle a small timber cottage tucked into the base of an ancient tree, weathered red-brown wooden mailbox with a sealed cream envelope peeking out sits beside a winding footpath, ferns, wildflowers, dew, charming worn stone stepping stones. The mailbox and cottage are clear recognizable story anchors and the forest path leads toward them. Composition: low gentle eye-level wide view with strong layered depth, foreground ferns and path, tree-root house in middle distance, mailbox left foreground; warm honey shafts of sun and soft green atmosphere, calm and inviting. Style: polished painterly cinematic illustration for a premium gentle adventure game, richly detailed natural textures, subtle fantasy, no people, no animals, no text or lettering anywhere, no watermark, no interface, no collage. Must be compositionally and thematically distinct from a blue cosmic temple cover.
```

### 边境纪元

原图：`output/imagegen/frontier-era.png`。

```text
Use case: stylized-concept. Asset type: premium strategy game library cover, wide 16:9 cinematic landscape, 2048x1152 high detail. Primary request: 边境纪元 / Frontier Era, a frontier civilization expanding across an immense wilderness. Scene: broad ochre grassland and dry rocky plains, a fortified stone castle settlement on a ridge with square watchtowers, timber roofs, defensive walls and distant banner poles without symbols, a road crossing the vast foreground carrying a tiny caravan of closed wagons far below, very small to emphasize scale. Far mountain ranges and dramatic clouds recede to the horizon. Composition: elevated epic panorama, fortress occupies middle left, winding caravan route foreground across the frame, immense open land and mountain horizon right. Lighting: golden setting sunlight on pale sandstone battlements, amber grass, mauve distant peaks, luminous dusk sky; heroic strategy and rebuilding mood. Style: intricate cinematic environment concept illustration, sophisticated realistic materials and atmospheric depth, clear and readable card image. No foreground people, no faces, no text, no watermark, no UI, no collage, no cosmic portal. Distinct from forest cottage and ancient cosmic temple in architecture, scale and framing.
```

### 苔痕门廊

原图：`output/imagegen/room-01.png`。

```text
Use case: stylized-concept. Asset type: interactive exploration puzzle game room background, standalone wide 16:9 environment image, high detail 2048x1152. Primary request: Room 01 苔痕门廊 / Moss Vestibule, the shallow outer entrance of an otherworldly ancient temple. Visual style: polished cinematic environment illustration, subtle painterly realism, silver-grey weathered stone architecture from one forgotten astronomical civilization, motifs of circles, stars and constellations as abstract carved ornaments, no readable writing. Scene: a partly open-air stone vestibule under a broken barrel arch, morning sky visible above with climbing ivy, moss along bases, gentle shafts of light, flat tiled floor and a few fallen leaves. Straight-on symmetrical perspective from standing height, wide clear readable view. CENTRAL FEATURE: one substantial sealed stone door centered at x50 percent, with its center at y42 percent, door is visibly closed and occupies upper-middle frame. LEFT exploration feature: a carved freestanding stone inscription slab with abstract worn symbols around x20 percent y55 percent. RIGHT exploration feature: a low offering altar bowl with a small glinting crystal around x80 percent y55 percent. Ground should be flat and easy to navigate with ample clear foreground. Distinct layers of foreground floor, side features, locked central door, sky above; not an empty generic hallway. Ambient colors muted moss green and pale grey, bright readable detail, enchanting archaeological mystery. No people, no animals, no statues resembling people, no text, no numbers, no UI, no borders, no watermark, no collage. This is one single room background.
```

### 壁画回廊

原图：`output/imagegen/room-02.png`。

```text
Use case: stylized-concept. Asset type: interactive exploration puzzle game room background, single standalone wide 16:9 image, 2048x1152 high detail. Primary request: Room 02 壁画回廊 / Mural Gallery, one chamber deeper inside the same otherworldly ancient temple. Environment: silver-grey carved stone of a forgotten astronomical civilization, circular celestial ornament repeated from the outer moss entrance, now enclosed vaulted gallery, slender stone ribs above, weathered wall murals showing abstract sun, moon, wave and star emblems as pictorial carved motifs, no readable writing. Straight-on perspective from standing eye level, flat tiled foreground floor, clean central sightline. CENTRAL FEATURE: substantial sealed grey stone ancient door at x50 percent with door center y42 percent, small circular lock panel, door entirely closed. LEFT exploration feature around x20 percent y55 percent: large illuminated relief mural panel with pictorial sun/moon/star motifs and an old small stone ledge. RIGHT exploration feature around x80 percent y55 percent: short column with a round rune-selection disk on top, illuminated by amber light. Mood: warm torchlike wall lighting and soft shafts entering high wall slits, luminous grey stone, faint dust, enigmatic museum-like archaeological depth, still bright enough to read all features. No moss garden or outdoor vista; each room should be distinct architectural progression. Style: meticulous cinematic environment concept illustration, realistic tactile stone, subtly painterly, very readable layers, ancient fantasy. No people, no characters, no humanoid statues, no text, no numbers, no UI, no watermark, no collage. Flat safe clear floor, no obstacles blocking door.
```

### 镜光庭

原图：`output/imagegen/room-03.png`。

```text
Use case: stylized-concept. Asset type: interactive exploration puzzle game room background, one standalone wide 16:9 cinematic environment, high detail 2048x1152. Primary request: Room 03 镜光庭 / Courtyard of Reflected Moonlight, a distinct inner courtyard chamber in the same otherworldly ancient temple. Architecture: silver-grey finely carved stone, forgotten astronomical civilization, circular star ornament, tall colonnade and roof opening showing a luminous moon and faint starry deep-blue sky. Straight-on eye-level perspective with clear flat tiled floor in the foreground. CENTRAL FEATURE: round sealed stone door set inside an ornate circular arch centered at x50 percent with door center around y42 percent, subtle silver seams, visibly closed. LEFT exploration feature around x20 percent y55 percent: a slender pedestal holding an angled silver mirror disk framed in stone, catches an elegant narrow ray of moonlight. RIGHT exploration feature around x80 percent y55 percent: a low crystal receiver altar, pale blue luminous faceted crystal in a carved dish. Thin moonlight shafts cross the courtyard toward the receiver, subtle reflections on polished floor but no deep water. Temple is deeper and cleaner than outer moss area, architectural composition dramatically distinct from the warm mural hallway. Style: polished richly detailed cinematic environment illustration, restrained painterly realism and tactile stone, luminous silver-blue moonlight balanced with soft ambient light so all interaction objects remain visible. No people, no humanoid statues, no animals, no text, no readable letters, no numbers, no UI, no watermark, no borders, no collage. Foreground floor clear and flat.
```

### 衡量殿

原图：`output/imagegen/room-04.png`。

```text
Use case: stylized-concept. Asset type: interactive exploration puzzle game room background, one single standalone wide 16:9 environment, 2048x1152 high detail. Primary request: Room 04 衡量殿 / Hall of Balance, a deeper ceremonial chamber within the same otherworldly ancient temple. Scene: monumental enclosed silver-grey stone hall, massive square columns, ribbed arched vault above, circular astronomical inlays and abstract stone ornament from a forgotten star civilization. Flat clear tiled floor, a large symmetrical central vista. CENTRAL FEATURE: very heavy closed double stone door at x50 percent with door center around y42 percent, ornate recessed lintel, locking beam and balance-themed symmetrical carvings. LEFT exploration feature around x20 percent y55 percent: clear freestanding ancient balance scale, two suspended shallow metal bowls on a bronze-grey crossbar standing on an engraved low stone table, elegant silhouette visibly identifiable. RIGHT exploration feature around x80 percent y55 percent: stone pedestal with three smooth geometric stone weights of different sizes, unmistakable objects for a weighing puzzle. A broad clear gap between side puzzle props and the door. Lighting: warm amber oil braziers balanced with cool soft silver light from a high narrow ceiling opening, calm monumental sacred interior, rich stone detail visible everywhere, no black corners. Style: exquisite cinematic environment illustration, subtly painterly realism, tactile aged stone and bronze, sense of descending into an older more solemn section. Distinct from moonlit mirror court and mural gallery: solid architecture, balance props, imposing thick door. No people, no humanoid statues, no text, no readable symbols or numbers, no UI, no watermark, no borders, no collage. Ground clear and flat.
```



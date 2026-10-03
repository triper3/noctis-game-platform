export type MechanismKind =
  | "key"
  | "sequence"
  | "dials"
  | "selection"
  | "toggle"
  | "arrangement";

export interface TempleOption {
  value: string;
  label: string;
}

export interface TempleControl {
  id: string;
  label: string;
  options?: TempleOption[];
}

export interface TempleItem {
  id: string;
  name: string;
  description: string;
}

export interface TempleHotspot {
  id: string;
  label: string;
  x: number;
  y: number;
  description: string;
  item?: TempleItem;
}

export interface TempleMechanism {
  kind: MechanismKind;
  title: string;
  description: string;
  controls: TempleControl[];
  options: TempleOption[];
  initial: string[];
  solution: string[];
  requiredItems: string[];
  length?: number;
  /** 按下一个符印时翻转的灯，包括它自己。灯状态用点亮的 option ID 表示。 */
  toggleLinks?: Record<string, string[]>;
}

export interface TempleLevel {
  id: number;
  title: string;
  subtitle: string;
  story: string;
  objective: string;
  background: string;
  hotspots: TempleHotspot[];
  mechanism: TempleMechanism;
  hints: string[];
}

const option = (value: string, label: string): TempleOption => ({ value, label });
const item = (id: string, name: string, description: string): TempleItem => ({ id, name, description });
const directions = [option("north", "北 ↑"), option("east", "东 →"), option("south", "南 ↓"), option("west", "西 ←")];
const runes = [option("dawn", "晨光 ◇"), option("feather", "羽翼 ≋"), option("star", "星辰 ✦"), option("moon", "弯月 ☾")];

/** 原创十层关卡。所有决定性线索都有文字对应，不依赖色觉、音效或倒计时。 */
export const TEMPLE_LEVELS: TempleLevel[] = [
  {
    id: 1,
    title: "苔痕门廊",
    subtitle: "外环 · 晨光尚在",
    story: "异界的双月还未落下。苔痕爬过荒废门廊，风把薄沙留在无面守像脚边。你拾到的旧手记写着：神庙不拒绝旅人，只拒绝不肯观察的人。",
    objective: "寻找门钥，唤醒第一道锁。",
    background: "/images/temple/room-01.webp",
    hotspots: [
      { id: "guardian", label: "无面守像", x: 20, y: 48, description: "守像的手掌向下，指向脚边的残砂。底座刻着：『遗落之钥，藏在守望者脚下。』" },
      { id: "sand", label: "脚边残砂", x: 25, y: 78, description: "扫开薄沙，一枚带门形凹槽的石钥露了出来。", item: item("gate-key", "门廊石钥", "守像脚边找到的石钥，齿纹与门锁一致。") },
      { id: "diary", label: "旅人手记", x: 76, y: 74, description: "『先看周围，再取物。随身物品会记录在背包中。不要勉强推门，机关松开后通路才会出现。』" },
      { id: "lock", label: "门旁刻痕", x: 67, y: 48, description: "锁面是一道竖立的门形纹。它需要一把有相同齿纹的石钥。" },
    ],
    mechanism: { kind: "key", title: "门形石锁", description: "将背包中的门廊石钥嵌入石锁。", controls: [], options: [], initial: [], solution: [], requiredItems: ["gate-key"] },
    hints: ["守像的视线和手掌都指向脚下。", "探索『脚边残砂』，然后收取石钥。", "拿到门廊石钥后，点击『启动机关』，再打开门。"],
  },
  {
    id: 2,
    title: "壁画回廊",
    subtitle: "第一进 · 羽影与星纹",
    story: "门后是绘满旧日故事的回廊。异界植物从墙根石缝里抽出银白枝条，三圈符文等待一次久违的回应。",
    objective: "装上共鸣石，按壁画顺序触碰符文。",
    background: "/images/temple/room-02.webp",
    hotspots: [
      { id: "mural", label: "起源壁画", x: 22, y: 38, description: "壁画从左向右：晨光升起，羽翼张开，一颗星落入掌心。碑文提醒：『读画须顺着日光。』" },
      { id: "socket", label: "空置石座", x: 54, y: 73, description: "符文石座中心缺少一枚圆形共鸣石。" },
      { id: "root", label: "银枝根部", x: 78, y: 77, description: "根须托着一枚圆石，表面随着你的呼吸轻轻振动。", item: item("resonance-stone", "共鸣石", "嵌入石座后，符文才会回应触碰。") },
      { id: "inscription", label: "庭院碑文", x: 80, y: 39, description: "『三次触碰组成一段记忆。若顺序错了，清空符文再试；神庙从不收走重来的机会。』" },
    ],
    mechanism: { kind: "sequence", title: "三环符文", description: "按顺序触碰三个符文。可以清空后重试。", controls: runes.map((entry) => ({ id: entry.value, label: entry.label })), options: runes, initial: [], solution: ["dawn", "feather", "star"], requiredItems: ["resonance-stone"], length: 3 },
    hints: ["起源壁画给出了从左向右的三段变化。", "先从银枝根部收取共鸣石，再观察晨光、羽翼、星辰。", "依次按『晨光 → 羽翼 → 星辰』，然后启动机关。"],
  },
  {
    id: 3,
    title: "镜光庭",
    subtitle: "第二进 · 日光最后的转折",
    story: "斜光穿过穹顶裂缝，在三面古镜之间游走。这里是阳光能抵达的最后一座厅堂；再往里，只有神庙自己的光。",
    objective: "拾取聚光晶，按方位线索转动三面镜。",
    background: "/images/temple/room-03.webp",
    hotspots: [
      { id: "floor", label: "方位地刻", x: 49, y: 82, description: "地刻标注北↑、东→、南↓、西←。所有镜面都按这张地图的方位转动。" },
      { id: "poem", label: "折光铭文", x: 20, y: 41, description: "『第一镜望日升之地（东），第二镜迎南方落水，第三镜守日隐之地（西）。』" },
      { id: "crystal", label: "裂缝晶簇", x: 82, y: 60, description: "碎裂晶簇里留着一颗完整的透明晶核。", item: item("focus-crystal", "聚光晶", "可以聚拢散射的日光，使镜阵有力开启门锁。") },
      { id: "frame", label: "镜阵框架", x: 56, y: 45, description: "三面镜从左到右编号一、二、三。转动后不会消耗晶核，可以随时改正方向。" },
    ],
    mechanism: { kind: "dials", title: "三镜折光阵", description: "分别转动一、二、三号镜。方位以地刻为准。", controls: [1, 2, 3].map((number) => ({ id: `mirror-${number}`, label: `${number} 号镜`, options: directions })), options: [], initial: ["north", "north", "north"], solution: ["east", "south", "west"], requiredItems: ["focus-crystal"] },
    hints: ["方位地刻定义了四个方向，折光铭文定义了三面镜。", "先收取聚光晶；日升是东，日隐是西。", "一号镜东，二号镜南，三号镜西。"],
  },
  {
    id: 4,
    title: "衡量殿",
    subtitle: "下层入口 · 石之尺度",
    story: "殿堂的光沉成琥珀，巨大秤盘挡在通往深处的入口。四枚刻度石被留下，像是在等待一位愿意衡量的访客。",
    objective: "收取合适的刻度石，以两枚石凑出七重。",
    background: "/images/temple/room-04.webp",
    hotspots: [
      { id: "stone-one", label: "一重刻度石", x: 18, y: 75, description: "石面刻着『一』。", item: item("weight-one", "一重石", "重量 1。可以放入或取回秤盘。") },
      { id: "stone-two", label: "二重刻度石", x: 34, y: 78, description: "石面刻着『二』。", item: item("weight-two", "二重石", "重量 2。可以放入或取回秤盘。") },
      { id: "stone-three", label: "三重刻度石", x: 65, y: 78, description: "石面刻着『三』。", item: item("weight-three", "三重石", "重量 3。可以放入或取回秤盘。") },
      { id: "stone-five", label: "五重刻度石", x: 81, y: 75, description: "石面刻着『五』。", item: item("weight-five", "五重石", "重量 5。可以放入或取回秤盘。") },
      { id: "scale", label: "秤盘律文", x: 49, y: 36, description: "『七重方可平衡，双石方可应门。』你需要恰好两枚刻度石，合计重量七。" },
    ],
    mechanism: { kind: "selection", title: "双石衡盘", description: "点击刻度石放入或取回。只承认背包中已拾取的石头。", controls: [option("weight-one", "一重 · 1"), option("weight-two", "二重 · 2"), option("weight-three", "三重 · 3"), option("weight-five", "五重 · 5")].map((entry) => ({ id: entry.value, label: entry.label })), options: [option("weight-one", "一重 · 1"), option("weight-two", "二重 · 2"), option("weight-three", "三重 · 3"), option("weight-five", "五重 · 5")], initial: [], solution: ["weight-two", "weight-five"], requiredItems: ["weight-two", "weight-five"] },
    hints: ["律文同时限定了总重量与石头数量。", "从 1、2、3、5 中选两枚，只有一组能凑成 7。", "收取并选择二重石和五重石，其他石头取回。"],
  },
  {
    id: 5,
    title: "汲月水廊",
    subtitle: "地下第一层 · 水声初现",
    story: "厅廊延伸向地下，日光消失。汲来的月光凝在水面，悬浮水滴照亮断开的石渠，像一段被遗忘的句子。门锁连接着干涸的终点。",
    objective: "找回阀轮，接通三段石渠。",
    background: "/images/temple/room-05.webp",
    hotspots: [
      { id: "map", label: "水路浮雕", x: 19, y: 37, description: "浮雕写着：『入口向右转，中央平行走，出口向左转。』三段渠从左到右编号一、二、三。" },
      { id: "wheel", label: "池底阀轮", x: 27, y: 80, description: "浅池中有一只完整的阀轮，仍能转动。", item: item("water-wheel", "石渠阀轮", "装回机关后，可以让悬停的水重新流动。") },
      { id: "outlet", label: "门前出水口", x: 77, y: 72, description: "出水口连接门锁。只有水从入口流完整条渠，它才会响应。" },
      { id: "channels", label: "三段石渠", x: 50, y: 65, description: "渠形可在横渠、竖渠、右弯和左弯之间转动。文字形状与浮雕一一对应。" },
    ],
    mechanism: { kind: "dials", title: "三段导水渠", description: "按浮雕设置三段渠形，再旋开阀轮。", controls: [1, 2, 3].map((number) => ({ id: `channel-${number}`, label: `${number} 段渠`, options: [option("straight", "横渠 ━"), option("vertical", "竖渠 ┃"), option("right", "向右弯 ┏"), option("left", "向左弯 ┓")] })), options: [], initial: ["vertical", "vertical", "vertical"], solution: ["right", "straight", "left"], requiredItems: ["water-wheel"] },
    hints: ["水路浮雕写出了每一段该用的形状。", "池底的阀轮必须先收取，渠段顺序从左到右。", "一段向右弯，二段横渠，三段向左弯。"],
  },
  {
    id: 6,
    title: "萤火藏室",
    subtitle: "地下第二层 · 无日之光",
    story: "神庙的藏光室没有窗，萤火般的微光浮在书架之间。四盏符灯围住沉寂的光核，按动一盏，邻灯也会改变。门边的碑石留下了明确的点亮规则。",
    objective: "收取棱光核，只留下日、月两盏亮灯。",
    background: "/images/temple/room-06.webp",
    hotspots: [
      { id: "rule", label: "联灯规则", x: 19, y: 43, description: "『触一符，自己与右邻同时翻转。』灯按日 → 河 → 月 → 山 → 日的环序相连。亮的熄灭，暗的点亮。" },
      { id: "target", label: "光库碑石", x: 79, y: 40, description: "『日月守门，山河沉眠。』目标：日与月点亮，河与山熄灭。" },
      { id: "prism", label: "棱光核", x: 50, y: 78, description: "一颗无色棱光核落在座下，没有它，符灯只能闪烁。", item: item("light-core", "棱光核", "令符灯的亮暗能够稳定维持。") },
      { id: "reset", label: "归暗刻印", x: 77, y: 74, description: "刻印写着：『迷途可归暗，光不会耗尽。』点击清空机关，可以让四灯全部熄灭。" },
    ],
    mechanism: { kind: "toggle", title: "四符联灯", description: "每次按下符印，自身与环序右邻灯同时翻转。目标日月亮、山河暗。", controls: [option("sun", "日"), option("river", "河"), option("moon", "月"), option("mountain", "山")].map((entry) => ({ id: entry.value, label: entry.label })), options: [option("sun", "日"), option("river", "河"), option("moon", "月"), option("mountain", "山")], initial: [], solution: ["sun", "moon"], requiredItems: ["light-core"], toggleLinks: { sun: ["sun", "river"], river: ["river", "moon"], moon: ["moon", "mountain"], mountain: ["mountain", "sun"] } },
    hints: ["点亮目标写在光库碑石；一次触碰会改变两盏灯。", "先清空为全暗。按日会亮日河，再按河会熄河、亮月。", "收取棱光核；全暗时依次按日、河，就会只剩日月点亮。"],
  },
  {
    id: 7,
    title: "星盘穹顶",
    subtitle: "深层观测室 · 天穹在下",
    story: "平整石面映着倒悬的星海，穹顶展示另一片世界的天图。古老观测仪将三重星盘锁在门前，导航书页在异界微风中缓缓飘动。",
    objective: "拾取星图页，让内、中、外盘对齐航向。",
    background: "/images/temple/room-07.webp",
    hotspots: [
      { id: "chart", label: "漂浮星图", x: 22, y: 58, description: "星图页写着三个航向：内盘北，中盘东，外盘南。", item: item("star-chart", "航向星图", "标明三重盘的航向，安装于星盘中心。") },
      { id: "north", label: "北向石标", x: 49, y: 27, description: "石标写着『北↑、东→、南↓、西←』。这里的倒悬星空不改变仪盘方位。" },
      { id: "axis", label: "观测仪轴心", x: 52, y: 62, description: "轴心上有一处扁平纸页槽。三重盘分别标注『内』『中』『外』。" },
      { id: "scribe", label: "观测者石简", x: 81, y: 72, description: "『莫循星海旋转，只循图上航向。』星空运动只是异界景象，不需要等待任何时机。" },
    ],
    mechanism: { kind: "dials", title: "三重航向盘", description: "按航向星图转动内盘、中盘、外盘。", controls: ["inner", "middle", "outer"].map((id, index) => ({ id, label: ["内盘", "中盘", "外盘"][index], options: directions })), options: [], initial: ["west", "west", "west"], solution: ["north", "east", "south"], requiredItems: ["star-chart"] },
    hints: ["漂浮星图写出三个盘各自的航向。", "收取星图页，内、中、外是从中心向外的盘。", "内盘北，中盘东，外盘南。"],
  },
  {
    id: 8,
    title: "无声祭殿",
    subtitle: "核心外环 · 生命的次序",
    story: "四只冷却的祭盆围绕无声祭台。这里没有灼人的烈火，只有被封在石中的记忆之焰。祭诗描绘着月潮、种子、白昼与归来的星。",
    objective: "找到引火石，按祭诗顺序唤醒四盆圣火。",
    background: "/images/temple/room-08.webp",
    hotspots: [
      { id: "poem", label: "祭殿诗文", x: 21, y: 38, description: "『月潮先退，种子初醒，白昼来到，群星归宁。』四段祭诗就是点火顺序。" },
      { id: "flint", label: "无烬引火石", x: 76, y: 77, description: "祭台侧面藏着一枚不会耗尽的引火石。", item: item("ritual-flint", "无烬引火石", "唤醒记忆之焰；尝试失败也不会被消耗。") },
      { id: "basins", label: "四象祭盆", x: 47, y: 61, description: "祭盆分别刻月、种、日、星。火焰不会伤害访客，也没有时间限制。" },
      { id: "margin", label: "祭台旁注", x: 82, y: 43, description: "『错序可熄，重念可明。』可清空已经输入的次序，再重新点火。" },
    ],
    mechanism: { kind: "sequence", title: "四象圣火", description: "按祭诗顺序点燃四个象征。选满四次后启动机关。", controls: [option("moon", "月潮 ☾"), option("seed", "种子 ❖"), option("sun", "白昼 ◇"), option("star", "群星 ✦")].map((entry) => ({ id: entry.value, label: entry.label })), options: [option("moon", "月潮 ☾"), option("seed", "种子 ❖"), option("sun", "白昼 ◇"), option("star", "群星 ✦")], initial: [], solution: ["moon", "seed", "sun", "star"], requiredItems: ["ritual-flint"], length: 4 },
    hints: ["祭诗共有四段，分别指向一个祭盆。", "收取引火石，按照月潮、种子、白昼、群星的先后次序。", "依次按月潮 → 种子 → 白昼 → 群星。"],
  },
  {
    id: 9,
    title: "破碎神谕",
    subtitle: "核心前室 · 被打散的故事",
    story: "古庙深处的神谕壁画被一道光痕分开。四块碎片散落在平整石面，却仍能讲述故事：星落成雨，雨养成树，树环成门。",
    objective: "收齐四块记忆碎片，复原从左到右的壁画。",
    background: "/images/temple/room-09.webp",
    hotspots: [
      { id: "star-shard", label: "星纹碎片", x: 19, y: 74, description: "一块画着坠落星辰的碎片。", item: item("shard-star", "星纹碎片", "故事的第一幕，星坠成雨。") },
      { id: "rain-shard", label: "雨纹碎片", x: 36, y: 81, description: "一块画着落雨的碎片。", item: item("shard-rain", "雨纹碎片", "故事的第二幕，雨水落向大地。") },
      { id: "tree-shard", label: "树纹碎片", x: 66, y: 81, description: "一块画着向上生长树木的碎片。", item: item("shard-tree", "树纹碎片", "故事的第三幕，树受雨滋养。") },
      { id: "gate-shard", label: "门纹碎片", x: 82, y: 73, description: "一块画着树枝古门的碎片。", item: item("shard-gate", "门纹碎片", "故事的终幕，树抱成门。") },
      { id: "story", label: "壁画叙文", x: 49, y: 31, description: "『从左到右：星坠成雨，雨润成树，树抱古门。』四个卡槽只能用已收取的碎片；转错了仍可取回。" },
    ],
    mechanism: { kind: "arrangement", title: "四幕记忆壁画", description: "从左到右为四个卡槽。点击循环选择已收取的碎片；每块只占一槽，选到别槽的碎片会自动交换。", controls: [1, 2, 3, 4].map((number) => ({ id: `slot-${number}`, label: `第 ${number} 幕`, options: [option("empty", "空槽"), option("shard-gate", "门"), option("shard-tree", "树"), option("shard-rain", "雨"), option("shard-star", "星")] })), options: [], initial: ["empty", "empty", "empty", "empty"], solution: ["shard-star", "shard-rain", "shard-tree", "shard-gate"], requiredItems: ["shard-star", "shard-rain", "shard-tree", "shard-gate"] },
    hints: ["碎片上的图案与壁画叙文一一对应。", "先收齐四块碎片，叙文从左往右讲述星、雨、树、门。", "第一幕星，第二幕雨，第三幕树，第四幕门。"],
  },
  {
    id: 10,
    title: "星渊之心",
    subtitle: "最深处 · 回声归门",
    story: "最后一道门悬浮在无垠星渊之上。所有墙壁都化为记忆的回声。你终于明白，神庙没有藏起出口；它在等待你带着观察与理解走到这里。",
    objective: "拾取回声印，按最后的叙文回应五段记忆。",
    background: "/images/temple/room-10.webp",
    hotspots: [
      { id: "echo", label: "回声叙文", x: 20, y: 38, description: "『晨光唤醒羽翼，羽翼引来星辰，星辰照亮弯月，弯月指向归门。』五个词的先后顺序就是最后的回应。" },
      { id: "seal", label: "悬浮回声印", x: 48, y: 76, description: "一枚刻着足迹的回声印漂浮在你掌边，等待一位完成旅途的人。", item: item("echo-seal", "回声印", "记录这次深入古庙的旅程，可以唤醒归门。") },
      { id: "ring", label: "归门五环", x: 76, y: 41, description: "五环承认晨光、羽翼、星辰、弯月和归门。它们以文字标注，也能静默响应；无需听见声音。" },
      { id: "return", label: "旅途留痕", x: 80, y: 75, description: "『越过归门，记忆仍在。可从关卡地图重访每一层；重置某层不会抹掉后面的解锁记录。』" },
    ],
    mechanism: { kind: "sequence", title: "五环最终回声", description: "按回声叙文回应五个符号。完成后打开归门。", controls: [...runes, option("gate", "归门 ▯")].map((entry) => ({ id: entry.value, label: entry.label })), options: [...runes, option("gate", "归门 ▯")], initial: [], solution: ["dawn", "feather", "star", "moon", "gate"], requiredItems: ["echo-seal"], length: 5 },
    hints: ["回声叙文将五个记忆词串成一条路径。", "收取回声印。每一句的后一个词，就是下一次要按的符号。", "晨光 → 羽翼 → 星辰 → 弯月 → 归门，启动机关后打开最后一道门。"],
  },
];

export function getTempleLevel(levelId: number): TempleLevel {
  const level = TEMPLE_LEVELS.find((entry) => entry.id === levelId);
  if (!level) throw new Error("关卡不存在。");
  return level;
}

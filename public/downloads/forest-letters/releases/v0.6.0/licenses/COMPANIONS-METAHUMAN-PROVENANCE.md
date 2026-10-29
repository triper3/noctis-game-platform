# 伙伴人物制作来源

阿岚/arlan：已安装Epic Victor；周叔/zhou：Bruce；莫梨/molina：Celeste。脸部DNA、RigLogic、人体、皮肤眼睛、发片、服装基础与technical动作遵守Epic/Unreal条款，非CC0、非全原创人体。

各自独立的Fitting保存实际UE组装体、衣装、idle/walk FBX；Fieldwear保存Blender可编辑源、正式导出及材质清单；Interactions保存当前动作源、FBX与逐样本数据。上游官方Core Data继续由现有授权安装提供，不将其复制成通用素材包。

衣装复用本工程林恩已验证的制作算法，按每个人的真实骨架、皮肤和服装表面重新拟合，包含连续肩片、表面权重转移、独立颜色与装备。两张原创512数据法线来自同工程林恩材质源，复制到各自输出；不改原源文件。

19身体动作由4段Epic原地技术循环与15段Blender手工互动构成。新源通过目标参考骨架保持真实骨长，以源动作旋转和自制手脚接触烘焙；不是FBX换名或新录制真人动捕。表情使用2段Epic表演来源、当前人物RigLogic和情境/注视混合，没有配音口型。

Scripts/companions/derived记录每个实际执行的派生脚本及原模板SHA；制作使用现有Blender4.5.12、UE5.8.1和CLI/Python/FBX桥，不是MCP。所有旧失败源与报告保留；是否完成以Docs/COMPANIONS_PROGRESS_20261016.md和实际cooked验收为准。

当前运行衣装为三人各自 `Fieldwear/v2`，肩片与马甲共用连接环顶点，修复v1近景断开的肩缝。12:43人物候选动作源为 `Interactions/v3`，19段Action均保存Fake User并在独立Blender进程复开验证。动作Blend内的v1衣装只是制作参考；成品使用独立v2服装。周叔v3清单中部分已验证且骨架相同的互动FBX仍引用v2文件，清单记录真实路径与字节，没有假称全部重新导出或删除历史版本。

当前摆手修正为各自 `Interactions/v4`，保留旧动作源并新增连续greet/gesture/talk的持久Action和三FBX，其他动作引用旧文件清单；林恩对应独立v6。由本工程自制脚本离线制作，无新动作素材/真人动捕、许可变更或额外运行时解算。

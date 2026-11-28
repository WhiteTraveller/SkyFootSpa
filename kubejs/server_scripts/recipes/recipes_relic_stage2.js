// priority: 10
// ============================================================
// 第二阶段位置芯片遗物合成配方（每个配方粉末组合唯一）
// ------------------------------------------------------------
// 镜像第一章骨架，核心材料替换：精密构件→高级电子元件、黄铜板→钢板
// 全部芯片为位置芯片：⚪/🔵 需上下相邻槽位为空，🟣 需上下左右全空
//
// 普通 ×3（2 高级电子元件）3×3 shaped：
//   R S R
//   E X E      R=红石, S=钢板, E=高级电子元件
//   R Y R      单效果芯片 X=Y=主题粉（仿第一章留白/余地）
//
// 高级 ×3（4 高级电子元件）3×3 shaped：
//   E S E
//   X Y Z      4 高级电子元件 + 2 钢板 + 中间行 3 种粉末
//   E S E      双效果芯片：主效果粉×2 + 副效果粉×1
//
// 稀有 ×2（无法合成，仅通过特殊渠道获得）
//
// 粉末主题映射：满意度→金粉(G)、金钱→铜粉(C)、体力→铁粉(I)
// ============================================================

ServerEvents.recipes(event => {
    let G = '#forge:dusts/gold'      // 满意度主题
    let C = '#forge:dusts/copper'    // 金钱主题
    let I = '#forge:dusts/iron'      // 体力主题
    let RED   = 'minecraft:redstone'
    let STEEL = '#forge:plates/steel'                          // 钢板
    let ELEC  = 'immersiveengineering:component_electronic_adv' // 高级电子元件

    // -------- ① 普通 ×3（2 高级电子元件，单效果 X=Y=主题粉，组合唯一） --------
    let commonChips = [
        { id: 'marguerite:spacious_chip_toe',   X: C, Y: C, theme: '疏朗 金钱+2（上下需空）→ 铜+铜' },
        { id: 'marguerite:stretch_chip_sole',   X: G, Y: G, theme: '舒展 满意+2（上下需空）→ 金+金' },
        { id: 'marguerite:relax_chip_center',   X: I, Y: I, theme: '松弛 体力-20（上下需空）→ 铁+铁' }
    ]
    for (let i = 0; i < commonChips.length; i++) {
        let c = commonChips[i]
        try {
            event.shaped(c.id, [
                'RSR',
                'EXE',
                'RYR'
            ], {
                R: RED,
                S: STEEL,
                E: ELEC,
                X: c.X,
                Y: c.Y
            }).id('kubejs:relic_recipe_' + c.id.split(':')[1])
            console.log('[RELIC-RECIPE] 普通: ' + c.id + '  (' + c.theme + ')')
        } catch (e) {
            console.log('[RELIC-RECIPE] 失败 ' + c.id + ': ' + e)
        }
    }

    // -------- ② 高级 ×3（4 高级电子元件，中间行三粉组合唯一） --------
    // 双效果芯片：主效果粉×2 + 副效果粉×1，每配方组合唯一
    let uncommonChips = [
        { id: 'marguerite:lucid_chip_heel',     X: C, Y: C, Z: G, theme: '通透 金钱+2/满意+1（上下需空）→ 铜/铜/金' },
        { id: 'marguerite:airy_chip_all',       X: I, Y: I, Z: G, theme: '轻盈 体力-25/满意+1（上下需空）→ 铁/铁/金' },
        { id: 'marguerite:calm_chip_toe',       X: C, Y: C, Z: I, theme: '从容 金钱+1/体力-15（上下需空）→ 铜/铜/铁' }
    ]
    for (let i = 0; i < uncommonChips.length; i++) {
        let c = uncommonChips[i]
        try {
            event.shaped(c.id, [
                'ESE',
                'XYZ',
                'ESE'
            ], {
                S: STEEL,
                E: ELEC,
                X: c.X,
                Y: c.Y,
                Z: c.Z
            }).id('kubejs:relic_recipe_' + c.id.split(':')[1])
            console.log('[RELIC-RECIPE] 高级: ' + c.id + '  (' + c.theme + ')')
        } catch (e) {
            console.log('[RELIC-RECIPE] 失败 ' + c.id + ': ' + e)
        }
    }

    // -------- ③ 稀有 ×2（不注册合成，仅通过特殊渠道获得） --------
    // 孤高 / 遗世 —— 不提供合成配方

    console.log('[RELIC-RECIPE] 第二阶段 6 个可合成芯片配方注册完成（稀有 2 个不可合成）')
})

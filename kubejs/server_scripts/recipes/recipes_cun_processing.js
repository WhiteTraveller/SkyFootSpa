// priority: 5
// ============================================================
// 第二章：皴块进阶处理线配方
// ------------------------------------------------------------
// 产线流程：
//   ① 皴块 + 水(1000mb) → [动力搅拌(加热)] → 洗脚水(1000mb) + 洗净的皴块
//   ② 洗净的皴块 → [黄铜/进阶黄铜筛网] → 四倍铁矿粒 + 其余矿粒 + 煤炭(30%/45%) + 红石粉(30%×2)
//   ④ 赛特斯石英 → [石磨/粉碎轮] → 赛特斯石英粉（供强力去灰水等）
//   ⑤ 红石 + 魔力粉 → [动力搅拌] → 赛特斯石英粉×2
// ============================================================

ServerEvents.recipes(event => {
    // ========== ① 动力搅拌(加热)：皴块 + 水 → 洗脚水 + 洗净皴块 ==========
    if (event.recipes && event.recipes.create && typeof event.recipes.create.mixing === 'function') {
        try {
            event.recipes.create.mixing(
                // 输出：洗脚水(1000mb) + 洗净的皴块(1个)
                [
                    Fluid.of('kubejs:foot_water', 1000),
                    Item.of('marguerite:cleaned_cun_block')
                ],
                // 输入：皴块(1个) + 水(1000mb)
                [
                    Item.of('marguerite:cun_block'),
                    Fluid.of('minecraft:water', 1000)
                ]
            ).heated().id('kubejs:cun_block_wash_heated')
            console.log('[CUN-PROC] ① 加热水洗搅拌配方已注册: 皴块+水 → 洗脚水+洗净皴块')
        } catch (e) {
            console.log('[CUN-PROC] ① 水洗搅拌配方注册失败: ' + e)
        }
    } else {
        console.log('[CUN-PROC] ① Create mixing API 不可用，跳过')
    }

    // ========== ② 洗净皴块筛网配方 ==========
    // 只有黄铜筛网和进阶黄铜筛网（线筛网不能筛洗净皴块）
    // 基础矿粒产出同皴块，铁矿粒再二倍（count 6→12），额外产出煤炭与红石粉(30%×2)
    let cleanedCunBaseChances = {
        iron: 0.40, copper: 0.40, zinc: 0.40, gold: 0.20, quartz: 0.20
    }
    let cleanedCunMeshes = [
        { mesh: 'createsifter:brass_mesh',          mult: 1.50, idTag: 'brass',          coalChance: 0.30 },
        { mesh: 'createsifter:advanced_brass_mesh', mult: 2.25, idTag: 'advanced_brass', coalChance: 0.45 }
    ]
    for (let i = 0; i < cleanedCunMeshes.length; i++) {
        let m = cleanedCunMeshes[i]
        try {
            event.custom({
                type: 'createsifter:sifting',
                ingredients: [
                    { item: 'marguerite:cleaned_cun_block' },
                    { item: m.mesh }
                ],
                processingTime: 500,
                results: [
                    // 出铁二倍：同筛网下皴块出 6 粒
                    { chance: +(cleanedCunBaseChances.iron   * m.mult).toFixed(4), item: 'minecraft:iron_nugget',   count: 12 },
                    { chance: +(cleanedCunBaseChances.copper * m.mult).toFixed(4), item: 'create:copper_nugget',     count: 3 },
                    { chance: +(cleanedCunBaseChances.zinc   * m.mult).toFixed(4), item: 'create:zinc_nugget',       count: 3 },
                    { chance: +(cleanedCunBaseChances.gold   * m.mult).toFixed(4), item: 'minecraft:gold_nugget',   count: 3 },
                    { chance: +(cleanedCunBaseChances.quartz * m.mult).toFixed(4), item: 'minecraft:quartz',         count: 3 },
                    { chance: m.coalChance,                                         item: 'minecraft:coal',           count: 1 },
                    { chance: 0.30,                                                 item: 'minecraft:redstone',       count: 2 }
                ]
            }).id('kubejs:sift_cleaned_cun_block_' + m.idTag)
            console.log('[CUN-PROC] ② 洗净皴块筛网配方已注册: ' + m.mesh + ' (煤炭 ' + (m.coalChance * 100) + '%)')
        } catch (e) {
            console.log('[CUN-PROC] ② 洗净皴块筛网配方注册失败 (' + m.mesh + '): ' + e)
        }
    }

    // ========== ④ 赛特斯石英晶体 → 赛特斯石英粉（石磨 / 粉碎轮）==========
    // 供第二章泡脚水「强力去灰水」（草灰水 + 赛特斯石英粉）等使用
    if (event.recipes && event.recipes.create) {
        try {
            if (typeof event.recipes.create.milling === 'function') {
                event.recipes.create.milling('ae2:certus_quartz_dust', 'ae2:certus_quartz_crystal')
                    .id('kubejs:milling_certus_quartz_to_dust')
            }
            if (typeof event.recipes.create.crushing === 'function') {
                event.recipes.create.crushing('ae2:certus_quartz_dust', 'ae2:certus_quartz_crystal')
                    .id('kubejs:crushing_certus_quartz_to_dust')
            }
            console.log('[CUN-PROC] ④ 赛特斯石英粉碎配方已注册: 晶体 → 粉（石磨 / 粉碎轮）')
        } catch (e) {
            console.log('[CUN-PROC] ④ 赛特斯石英粉碎配方注册失败: ' + e)
        }
    }

    // ========== ⑤ 动力搅拌：红石 + 魔力粉 → 赛特斯石英粉×2 ==========
    if (event.recipes && event.recipes.create && typeof event.recipes.create.mixing === 'function') {
        try {
            event.recipes.create.mixing(
                // 输出：赛特斯石英粉 ×2
                [
                    Item.of('ae2:certus_quartz_dust', 2)
                ],
                // 输入：红石(1个) + 魔力粉(1个)
                [
                    Item.of('minecraft:redstone'),
                    Item.of('marguerite:magic_dust')
                ]
            ).id('kubejs:mixing_certus_quartz_dust_from_redstone_magic')
            console.log('[CUN-PROC] ⑤ 搅拌配方已注册: 红石+魔力粉 → 赛特斯石英粉×2')
        } catch (e) {
            console.log('[CUN-PROC] ⑤ 搅拌配方注册失败: ' + e)
        }
    } else {
        console.log('[CUN-PROC] ⑤ Create mixing API 不可用，跳过')
    }

    console.log('[CUN-PROC] 第二章皴处理线配方注册完成')
})

// priority: 5
// ============================================================
// 顾客信仰物品（人 / 鬼 / 妖精）
// ------------------------------------------------------------
// 高满意度结算（玩家服务部分 sat > 60）按下落对应信仰替代下界之星：
//   ningen/tsukikou → human_faith，oni → oni_faith，yousei → fairy_faith
// 未映射类别（稀客/Boss/妖怪凭证等）仍落下界之星。
// 掉落逻辑：server_scripts/pathfinder/sleep.js、pfMaidService.js
// 贴图：下界之星剪影 + 金/红/绿配色变体（assets/marguerite/textures/item/）
// ============================================================

StartupEvents.registry("item", event => {
    try {
        let human = event.create("marguerite:human_faith")
            .displayName("§6人顾客信仰")
            .maxStackSize(64)
            .glow(true)
            .tooltip("§7人类顾客满意时凝结的信仰")
            .tooltip("§8高满意度结算掉落")
        try { human.rarity("epic") } catch (e) { }
        console.log("[FAITH] 已注册物品: marguerite:human_faith")
    } catch (e) {
        console.log("[FAITH] 人顾客信仰注册失败: " + e)
    }

    try {
        let oni = event.create("marguerite:oni_faith")
            .displayName("§c鬼顾客信仰")
            .maxStackSize(64)
            .glow(true)
            .tooltip("§7鬼族顾客满意时凝结的信仰")
            .tooltip("§8高满意度结算掉落")
        try { oni.rarity("epic") } catch (e) { }
        console.log("[FAITH] 已注册物品: marguerite:oni_faith")
    } catch (e) {
        console.log("[FAITH] 鬼顾客信仰注册失败: " + e)
    }

    try {
        let fairy = event.create("marguerite:fairy_faith")
            .displayName("§a妖精顾客信仰")
            .maxStackSize(64)
            .glow(true)
            .tooltip("§7妖精顾客满意时凝结的信仰")
            .tooltip("§8高满意度结算掉落")
        try { fairy.rarity("epic") } catch (e) { }
        console.log("[FAITH] 已注册物品: marguerite:fairy_faith")
    } catch (e) {
        console.log("[FAITH] 妖精顾客信仰注册失败: " + e)
    }
})

// 顾客类别 → 信仰物品映射（月球人视为人类分支）
global.pfCustomerFaith = {
    ningen: 'marguerite:human_faith',
    tsukikou: 'marguerite:human_faith',
    oni: 'marguerite:oni_faith',
    yousei: 'marguerite:fairy_faith'
}
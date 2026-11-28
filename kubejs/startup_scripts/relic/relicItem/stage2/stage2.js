// priority: 9
// 阶段二：红雾异变 —— 8 个位置芯片遗物（仿照第一章 Ⅴ/Ⅵ 的位置判定）
// 大多数：上方与下方相邻槽位均为空才生效（⚪×3 + 🔵×3）
// 更强的：上下左右相邻槽位均为空才生效（🟣×2，无法合成）
// 位置即代价：全部为纯增益效果，不附加满意度/体力副作用
//   普通 ⚪ ×3 - 2 个高级电子元件合成
//   高级 🔵 ×3 - 4 个高级电子元件合成
//   稀有 🟣 ×2 - 无法合成，仅通过特殊渠道获取
// 引导网格仅判定格标红（该格被占用则不生效），其余格无色、保留默认底色
global.relicRegister.currentStage = 2

// 描述片段拼装（正值绿色，负值红色；体力消耗方向相反：+体力红色、-体力绿色）
function descMoney(n) {
    return Text.gray("所有手法金钱").append(n >= 0 ? Text.green("+" + n) : Text.red("" + n))
}
function descSat(n) {
    return Text.gray(" 满意度").append(n >= 0 ? Text.green("+" + n) : Text.red("" + n))
}
function descStamina(n) {
    return Text.gray(" 体力消耗").append(n > 0 ? Text.red("+" + n) : Text.green("" + n))
}

// 统一应用"所有部位" 金钱/满意度/体力消耗
function applyAll(player, i, name, money, sat, stamina) {
    if (money   !== 0) global.modifyAllMoney      (player, name + i, money)
    if (sat     !== 0) global.modifyAllSat        (player, name + i, sat)
    if (stamina !== 0) global.modifyAllStaminaCost(player, name + i, stamina)
}

// 判定某槽位是否为"真实空位"：在边界内、不是背包镶板、且没有物品。
// 背包镶板视为"不存在"，不算空位（与第一章 countEmptyInSlots 约定一致）。
function isSlotEmpty(curiosAll, idx) {
    if (idx < 0 || idx >= curiosAll.getSlots()) return false
    let stack = curiosAll.getStackInSlot(idx)
    if (global.isSpacePanelId('' + stack.getId())) return false
    return stack.isEmpty()
}

// 背包列数：玩家 9 列、女仆 6 列，两者均为 6 行，故 列数 = 总槽位 / 6。
// 这样位置芯片在玩家与女仆（含 maid_stats 6×6 沙盘）下都按正确网格判定相邻格。
function backpackCols(curiosAll) {
    return (curiosAll.getSlots() / 6) | 0
}

// 上下相邻槽位均为空（越界不算空，与第一章判定一致）
function upDownEmpty(curiosAll, i, cols) {
    return isSlotEmpty(curiosAll, (i - cols) | 0) && isSlotEmpty(curiosAll, (i + cols) | 0)
}

// 左右相邻槽位均为空；列边界外不算空，且防止 i±1 跨行环绕到上一行/下一行
function leftRightEmpty(curiosAll, i, cols) {
    let col = (i % cols) | 0
    if (col <= 0 || col >= cols - 1) return false
    return isSlotEmpty(curiosAll, (i - 1) | 0) && isSlotEmpty(curiosAll, (i + 1) | 0)
}

// 上下左右相邻槽位均为空
function crossEmpty(curiosAll, i, cols) {
    return upDownEmpty(curiosAll, i, cols) && leftRightEmpty(curiosAll, i, cols)
}

// ==================== 普通 ⚪ ×3（2 高级电子元件合成，上下空） ====================

// 1. 疏朗 — 金钱+2；上下相邻槽位均为空才生效
global.relicRegister.register(function(relic) {
    relic.setName("spacious_chip_toe")
        .setNameZH("进阶芯片：Ⅰ")
        .setTexture("chip_lv2_pt1.png")
        .setDescription(descMoney(2))
        .setSpecialDescription(Text.gray("仅当").append(Text.yellow("上下相邻槽位均为空")).append(Text.gray("时生效，否则无效果")))
        .setStory("疏朗型芯片：上下各留一格空隙，财路透气，小费自然多上两分。")
        .setTags([])
        .setGuideTexture([
            Text.of("█"),
            Text.of("█").append(Text.of(" █")).append(Text.red(" █")),
            Text.of("█"),
            Text.of("█").append(Text.of(" █")).append(Text.red(" █")),
            Text.of("█"),
        ])
        .setRarity(global.raritys.common)
        .setOnLoad(function(player, i) {
            if (!player || !player.persistentData) return
            let curiosAll = global.getCuriosAll(player)
            let cols = backpackCols(curiosAll)
            if (upDownEmpty(curiosAll, i, cols)) {
                applyAll(player, i, relic.nameZH, 2.0, 0, 0)
            }
        })
        .setPool(global.relicPool.common)
})

// 2. 舒展 — 满意度+2；上下相邻槽位均为空才生效
global.relicRegister.register(function(relic) {
    relic.setName("stretch_chip_sole")
        .setNameZH("进阶芯片：Ⅱ")
        .setTexture("chip_lv2_pt2.png")
        .setDescription(descSat(2))
        .setSpecialDescription(Text.gray("仅当").append(Text.yellow("上下相邻槽位均为空")).append(Text.gray("时生效，否则无效果")))
        .setStory("舒展型芯片：上下留出舒展的余地，心境开阔，顾客也跟着满意。")
        .setTags([])
        .setGuideTexture([
            Text.of("█"),
            Text.of("█").append(Text.of(" █")).append(Text.red(" █")),
            Text.of("█"),
            Text.of("█").append(Text.of(" █")).append(Text.red(" █")),
            Text.of("█"),
        ])
        .setRarity(global.raritys.common)
        .setOnLoad(function(player, i) {
            if (!player || !player.persistentData) return
            let curiosAll = global.getCuriosAll(player)
            let cols = backpackCols(curiosAll)
            if (upDownEmpty(curiosAll, i, cols)) {
                applyAll(player, i, relic.nameZH, 0, 2.0, 0)
            }
        })
        .setPool(global.relicPool.common)
})

// 3. 松弛 — 体力消耗-20；上下相邻槽位均为空才生效
global.relicRegister.register(function(relic) {
    relic.setName("relax_chip_center")
        .setNameZH("进阶芯片：Ⅲ")
        .setTexture("chip_lv2_pt3.png")
        .setDescription(descStamina(-20))
        .setSpecialDescription(Text.gray("仅当").append(Text.yellow("上下相邻槽位均为空")).append(Text.gray("时生效，否则无效果")))
        .setStory("松弛型芯片：上下空空荡荡，紧绷的力气松下来，手法也轻快了。")
        .setTags([])
        .setGuideTexture([
            Text.of("█"),
            Text.of("█").append(Text.of(" █")).append(Text.red(" █")),
            Text.of("█"),
            Text.of("█").append(Text.of(" █")).append(Text.red(" █")),
            Text.of("█"),
        ])
        .setRarity(global.raritys.common)
        .setOnLoad(function(player, i) {
            if (!player || !player.persistentData) return
            let curiosAll = global.getCuriosAll(player)
            let cols = backpackCols(curiosAll)
            if (upDownEmpty(curiosAll, i, cols)) {
                applyAll(player, i, relic.nameZH, 0, 0, -20.0)
            }
        })
        .setPool(global.relicPool.common)
})

// ==================== 高级 🔵 ×3（4 高级电子元件合成，上下空） ====================

// 4. 通透 — 金钱+2、满意度+1；上下相邻槽位均为空才生效
global.relicRegister.register(function(relic) {
    relic.setName("lucid_chip_heel")
        .setNameZH("进阶芯片：Ⅳ")
        .setTexture("chip_lv2_pt4.png")
        .setDescription(descMoney(2).append(descSat(1)))
        .setSpecialDescription(Text.gray("仅当").append(Text.yellow("上下相邻槽位均为空")).append(Text.gray("时生效，否则无效果")))
        .setStory("通透型芯片：上下贯通无遮无挡，思路一通透，钱和口碑一起涨。")
        .setTags([])
        .setGuideTexture([
            Text.of("█"),
            Text.of("█").append(Text.of(" █")).append(Text.red(" █")),
            Text.of("█"),
            Text.of("█").append(Text.of(" █")).append(Text.red(" █")),
            Text.of("█"),
        ])
        .setRarity(global.raritys.uncommon)
        .setOnLoad(function(player, i) {
            if (!player || !player.persistentData) return
            let curiosAll = global.getCuriosAll(player)
            let cols = backpackCols(curiosAll)
            if (upDownEmpty(curiosAll, i, cols)) {
                applyAll(player, i, relic.nameZH, 2.0, 1.0, 0)
            }
        })
        .setPool(global.relicPool.common)
})

// 5. 轻盈 — 体力消耗-25、满意度+1；上下相邻槽位均为空才生效
global.relicRegister.register(function(relic) {
    relic.setName("airy_chip_all")
        .setNameZH("进阶芯片：Ⅴ")
        .setTexture("chip_lv2_pt5.png")
        .setDescription(descStamina(-25).append(descSat(1)))
        .setSpecialDescription(Text.gray("仅当").append(Text.yellow("上下相邻槽位均为空")).append(Text.gray("时生效，否则无效果")))
        .setStory("轻盈型芯片：上下无牵无挂，手上轻盈，顾客也觉出几分轻松。")
        .setTags([])
        .setGuideTexture([
            Text.of("█"),
            Text.of("█").append(Text.of(" █")).append(Text.red(" █")),
            Text.of("█"),
            Text.of("█").append(Text.of(" █")).append(Text.red(" █")),
            Text.of("█"),
        ])
        .setRarity(global.raritys.uncommon)
        .setOnLoad(function(player, i) {
            if (!player || !player.persistentData) return
            let curiosAll = global.getCuriosAll(player)
            let cols = backpackCols(curiosAll)
            if (upDownEmpty(curiosAll, i, cols)) {
                applyAll(player, i, relic.nameZH, 0, 1.0, -25.0)
            }
        })
        .setPool(global.relicPool.common)
})

// 6. 从容 — 金钱+1、体力消耗-15；上下相邻槽位均为空才生效
global.relicRegister.register(function(relic) {
    relic.setName("calm_chip_toe")
        .setNameZH("进阶芯片：Ⅵ")
        .setTexture("chip_lv2_pt1.png")
        .setDescription(descMoney(1).append(descStamina(-15)))
        .setSpecialDescription(Text.gray("仅当").append(Text.yellow("上下相邻槽位均为空")).append(Text.gray("时生效，否则无效果")))
        .setStory("从容型芯片：上下留白，不赶不抢，钱慢慢赚，力气慢慢省。")
        .setTags([])
        .setGuideTexture([
            Text.of("█"),
            Text.of("█").append(Text.of(" █")).append(Text.red(" █")),
            Text.of("█"),
            Text.of("█").append(Text.of(" █")).append(Text.red(" █")),
            Text.of("█"),
        ])
        .setRarity(global.raritys.uncommon)
        .setOnLoad(function(player, i) {
            if (!player || !player.persistentData) return
            let curiosAll = global.getCuriosAll(player)
            let cols = backpackCols(curiosAll)
            if (upDownEmpty(curiosAll, i, cols)) {
                applyAll(player, i, relic.nameZH, 1.0, 0, -15.0)
            }
        })
        .setPool(global.relicPool.common)
})

// ==================== 稀有 🟣 ×2（无法合成，上下左右全空） ====================

// 7. 孤高 — 金钱+3、满意度+1；上下左右相邻槽位均为空才生效
global.relicRegister.register(function(relic) {
    relic.setName("lofty_chip_center")
        .setNameZH("进阶芯片：Ⅶ")
        .setTexture("chip_lv2_pt3.png")
        .setDescription(descMoney(3).append(descSat(1)))
        .setSpecialDescription(Text.gray("仅当").append(Text.yellow("上下左右相邻槽位均为空")).append(Text.gray("时生效，否则无效果")))
        .setStory("孤高型稀世之作：四方皆空、独居一格，锋芒毕露，收益与口碑俱佳。")
        .setTags([])
        .setGuideTexture([
            Text.of("█"),
            Text.of("█").append(Text.of(" █")).append(Text.red(" █")),
            Text.of("█").append(Text.red(" █")).append(Text.of(" █")).append(Text.red(" █")),
            Text.of("█").append(Text.of(" █")).append(Text.red(" █")),
            Text.of("█"),
        ])
        .setRarity(global.raritys.rare)
        .setOnLoad(function(player, i) {
            if (!player || !player.persistentData) return
            let curiosAll = global.getCuriosAll(player)
            let cols = backpackCols(curiosAll)
            if (crossEmpty(curiosAll, i, cols)) {
                applyAll(player, i, relic.nameZH, 3.0, 1.0, 0)
            }
        })
        .setPool(global.relicPool.common)
})

// 8. 遗世 — 满意度+3、体力消耗-15；上下左右相邻槽位均为空才生效
global.relicRegister.register(function(relic) {
    relic.setName("hermit_chip_all")
        .setNameZH("进阶芯片：Ⅷ")
        .setTexture("chip_lv2_pt5.png")
        .setDescription(descSat(3).append(descStamina(-15)))
        .setSpecialDescription(Text.gray("仅当").append(Text.yellow("上下左右相邻槽位均为空")).append(Text.gray("时生效，否则无效果")))
        .setStory("遗世型稀世之作：上下左右不沾一物，遗世独立，体验与省力双双登峰。")
        .setTags([])
        .setGuideTexture([
            Text.of("█"),
            Text.of("█").append(Text.of(" █")).append(Text.red(" █")),
            Text.of("█").append(Text.red(" █")).append(Text.of(" █")).append(Text.red(" █")),
            Text.of("█").append(Text.of(" █")).append(Text.red(" █")),
            Text.of("█"),
        ])
        .setRarity(global.raritys.rare)
        .setOnLoad(function(player, i) {
            if (!player || !player.persistentData) return
            let curiosAll = global.getCuriosAll(player)
            let cols = backpackCols(curiosAll)
            if (crossEmpty(curiosAll, i, cols)) {
                applyAll(player, i, relic.nameZH, 0, 3.0, -15.0)
            }
        })
        .setPool(global.relicPool.common)
})

// priority: 5
// ============================================================
// 第二章：魔力粉产线配方
// ------------------------------------------------------------
// 富魔洗脚水(1000mb) → [动力搅拌(加热)] → 魔力粉(1个) + 洗脚水(1000mb)
//
// 旧「富魔植物油→悬浊液」链（搅拌/IE搅拌/高效化学/含盐植物油回收）
// 已按需求删除；中间流体注册仍保留在 startup_scripts/fluid/fuma_plantoil.js。
// ============================================================

ServerEvents.recipes(event => {
    // ========== 动力搅拌(加热)：富魔洗脚水 → 魔力粉 + 洗脚水 ==========
    event.recipes.create.mixing(
        // 输出：魔力粉(物品) + 洗脚水(流体)
        [
            Item.of('marguerite:magic_dust'),
            Fluid.of('kubejs:foot_water', 1000)
        ],
        // 输入：富魔洗脚水 1000mb
        [
            Fluid.of('kubejs:fuma_foot_water', 1000)
        ]
    ).heated().id('kubejs:fuma_foot_water_heated_magic_dust')
})
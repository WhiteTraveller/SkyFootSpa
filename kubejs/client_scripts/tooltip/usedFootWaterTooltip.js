// ============================================================
// 洗脚水 / 富魔洗脚水桶 Tooltip（CLIENT）
// ------------------------------------------------------------
// 右键饮用逻辑见 server_scripts/stamina/foot_water_drink.js
// ============================================================

ItemEvents.tooltip(event => {
    event.addAdvanced("kubejs:foot_water_bucket", (stack, advanced, text) => {
        text.add("§7右键饮用")
        text.add("§8反胃 III 10秒")
    })

    event.addAdvanced("kubejs:fuma_foot_water_bucket", (stack, advanced, text) => {
        text.add("§7右键饮用")
        text.add("§a恢复 300 体力")
        text.add("§8反胃 III 10秒")
    })
})
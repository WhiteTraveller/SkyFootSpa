// priority: 8
// ============================================================
// "洗脚水"流体注册（已被使用过的泡脚水）
// ------------------------------------------------------------
// 当床旁 Create 工作盆中的任意已注册泡脚水完成倒计时，
// 将 1000mb 的泡脚水转换为 1000mb 的本流体。
// 此流体仅作为"已使用"的产物标记，不挂任何泡脚效果。
//
// 富魔洗脚水：妖怪/妖精顾客泡脚产生的废水变体，
// 与普通洗脚水共享同一 tag 和配方。
//
// 含油洗脚水：鬼族(oni)顾客泡脚产生的废水变体（第三章石油线）。
// 剧情设定为鬼族当年在血池干活被"腌入味"、如今从脚上搓下的石油，
// 经 CDG 分馏塔分馏出 洗脚水(1000mb) + 原油(100mb)，不并入通用废水桶 tag。
//
// 饮用：普通/富魔洗脚水桶配置了牛奶式 DRINK 动画（32 tick），
// 右键启动使用动作见 server_scripts/stamina/foot_water_drink.js，
// 喝完结算（反胃 III 10s；富魔额外 +300 体力）在下方 finishUsing 回调。
// ============================================================

let UseAnim = Java.loadClass('net.minecraft.world.item.UseAnim')
let MobEffects = Java.loadClass('net.minecraft.world.effect.MobEffects')
let MobEffectInstance = Java.loadClass('net.minecraft.world.effect.MobEffectInstance')
let ItemUtils = Java.loadClass('net.minecraft.world.item.ItemUtils')
let PlayerClass = Java.loadClass('net.minecraft.world.entity.player.Player')

// 喝完结算（双端执行，效果仅服务端）；返还空桶同原版牛奶
function footWaterDrinkFinish(stack, level, entity, isFuma) {
    if (!level.isClientSide()) {
        entity.addEffect(new MobEffectInstance(MobEffects.CONFUSION, 200, 2))
        if (isFuma && typeof global.pfRestoreStamina === 'function') {
            global.pfRestoreStamina(entity, 300)
        }
    }
    if (entity instanceof PlayerClass) {
        return ItemUtils.createFilledResult(stack, entity, Item.of('minecraft:bucket'))
    }
    stack.shrink(1)
    return stack
}

StartupEvents.registry("fluid", event => {
    // --- 普通洗脚水（人类/神明顾客产出） ---
    try {
        let builder = event.create('foot_water')
            .displayName('§8洗脚水')
            .bucketColor(0x6B4A2E)
            .thinTexture(0x6B4A2E)
            .stillTexture('minecraft:block/water_still')
            .flowingTexture('minecraft:block/water_flow')
        try { builder.textColor(0x6B4A2E) } catch (e) { }
        builder.bucketItem
            .useAnimation(UseAnim.DRINK)
            .useDuration(function (stack) { return 32 })
            .finishUsing(function (stack, level, entity) {
                return footWaterDrinkFinish(stack, level, entity, false)
            })
        console.log('[USED-FOOT-WATER] 已注册流体 kubejs:foot_water')
    } catch (e) {
        console.log('[USED-FOOT-WATER] 注册失败: ' + e)
    }

    // --- 富魔洗脚水（妖怪/妖精顾客产出） ---
    try {
        let builder = event.create('fuma_foot_water')
            .displayName('§5富魔洗脚水')
            .bucketColor(0x7B2D8B)
            .thinTexture(0x7B2D8B)
            .stillTexture('minecraft:block/water_still')
            .flowingTexture('minecraft:block/water_flow')
        try { builder.textColor(0x7B2D8B) } catch (e) { }
        builder.bucketItem
            .useAnimation(UseAnim.DRINK)
            .useDuration(function (stack) { return 32 })
            .finishUsing(function (stack, level, entity) {
                return footWaterDrinkFinish(stack, level, entity, true)
            })
        console.log('[USED-FOOT-WATER] 已注册流体 kubejs:fuma_foot_water')
    } catch (e) {
        console.log('[USED-FOOT-WATER] 富魔洗脚水注册失败: ' + e)
    }

    // --- 含油洗脚水（鬼族 oni 顾客产出，第三章石油线） ---
    try {
        let builder = event.create('oil_foot_water')
            .displayName('§8含油洗脚水')
            .bucketColor(0x2A2118)
            .thinTexture(0x2A2118)
            .stillTexture('minecraft:block/water_still')
            .flowingTexture('minecraft:block/water_flow')
        try { builder.textColor(0x2A2118) } catch (e) { }
        console.log('[USED-FOOT-WATER] 已注册流体 kubejs:oil_foot_water')
    } catch (e) {
        console.log('[USED-FOOT-WATER] 含油洗脚水注册失败: ' + e)
    }
})

// 常量导出，供服务端脚本引用
global.pfUsedFootWater = {
    FLUID_ID: 'kubejs:foot_water',
    BUCKET_ID: 'kubejs:foot_water_bucket',
    FUMA_FLUID_ID: 'kubejs:fuma_foot_water',
    FUMA_BUCKET_ID: 'kubejs:fuma_foot_water_bucket',
    OIL_FLUID_ID: 'kubejs:oil_foot_water',
    OIL_BUCKET_ID: 'kubejs:oil_foot_water_bucket',
    REQUIRED_AMOUNT: 1000
}

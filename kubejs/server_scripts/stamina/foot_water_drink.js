// ============================================================
// 洗脚水 / 富魔洗脚水 · 右键饮用
// ------------------------------------------------------------
// 依赖：global.pfUsedFootWater (startup_scripts/fluid/soakwater/usedFootWater.js)
// 依赖：global.pfRestoreStamina (server_scripts/stamina.js)
// 普通洗脚水：5s 反胃 III
// 富魔洗脚水：5s 反胃 III + 恢复 300 体力
// 饮用后返还空桶；event.cancel() 阻止桶放置流体（会抛 EventExit，必须最后调用）
// ============================================================

ItemEvents.rightClicked(event => {
    let player = event.getPlayer()
    if (!player) return
    if (player.getLevel().isClientSide()) return

    let item = event.getItem()
    if (!item) return
    let itemId = "" + item.getId()
    let cfg = global.pfUsedFootWater
    if (!cfg) return

    let isFuma = itemId === cfg.FUMA_BUCKET_ID
    if (itemId !== cfg.BUCKET_ID && !isFuma) return

    // 消耗桶并返还空桶
    if (!player.isCreative()) {
        item.shrink(1)
        player.give(Item.of('minecraft:bucket'))
    }

    // 反胃 III 5s（amplifier 2 = 等级 III）
    try {
        let server = player.getLevel().getServer()
        server.runCommandSilent('effect give ' + player.getUsername() + ' minecraft:nausea 5 2')
    } catch (e) { console.log('[FOOT-WATER-DRINK] 反胃效果失败: ' + e) }

    if (isFuma) {
        if (typeof global.pfRestoreStamina === 'function') {
            global.pfRestoreStamina(player, 300)
        }
        player.tell(Text.lightPurple("§5🫧 饮下富魔洗脚水 §7- 恢复 §a300 §7体力 §8| §5反胃 5s"))
    } else {
        player.tell(Text.gray("§8🫧 饮下洗脚水 §8| §5反胃 5s"))
    }

    try { player.addItemCooldown(item.getItem(), 10) } catch (e) { }
    event.cancel()
})
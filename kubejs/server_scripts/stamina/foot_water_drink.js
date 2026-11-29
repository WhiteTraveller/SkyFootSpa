// ============================================================
// 洗脚水 / 富魔洗脚水 · 右键饮用（牛奶式饮用动画）
// ------------------------------------------------------------
// 桶的 DRINK 动画 / 32 tick 使用时长 / 喝完结算回调配置在
// startup_scripts/fluid/soakwater/usedFootWater.js 的 bucketItem 上。
// 这里只负责右键时启动使用动作（startUsingItem），
// event.cancel() 阻止桶倒出流体（会抛 EventExit，必须最后调用）。
// 对准方块右键仍走 BucketItem.useOn 正常放置流体，不受影响。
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
    if (itemId !== cfg.BUCKET_ID && itemId !== cfg.FUMA_BUCKET_ID) return

    player.startUsingItem(event.getHand())
    event.cancel()
})
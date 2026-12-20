// /kill 和其他模组的直接移除可能绕过生成器，此时下一 tick 已取不到实体。
// 只处理真正销毁的服务端顾客。卸载区块、退出存档和切换维度都不是挑战失败。
ForgeEvents.onEvent('net.minecraftforge.event.entity.EntityLeaveLevelEvent', event => {
    let level = event.getLevel()
    if (level.isClientSide() || !global.pfBossManager) return
    let ent = event.getEntity()
    if (ent.type != global.pfConstants.PF_ENTITY_TYPE) return
    let reason = ent.getRemovalReason()
    if (reason && reason.shouldDestroy()) {
        global.pfBossManager.pfRefundTicket(ent, level, '挑战中断')
    }
})

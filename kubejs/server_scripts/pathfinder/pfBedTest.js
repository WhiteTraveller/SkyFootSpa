// priority: 0
// 正式店铺床位管理，仅管理员可用。
function pfBedCommand(ctx, action) {
    let player = ctx.source.player
    if (!player) return 0
    let level = player.level
    if (action === 'help') {
        player.tell('[PF-BED] region / scan / status / list / highlight / guests')
        return 1
    }
    let base = global.pfShopLayout.base
    let be = global.pfShopManager.pfShopGetBE(level, base[0], base[1], base[2])
    if (!be || level.getBlock(base[0], base[1], base[2]).id !== 'kubejs:pathfinder_block') {
        player.tell('未找到固定生成器，请核对坐标及维度。')
        return 0
    }
    if (action === 'region') {
        let b = global.pfShopRegion.bounds(global.pfShopLayout.base)
        player.tell('[PF-BED] 生成器 ' + global.pfShopLayout.base.join(',') +
            ' 区域 X=' + b.minX + '..' + b.maxX + ' Z=' + b.minZ + '..' + b.maxZ + ' Y=' + b.y)
        return 1
    }

    let shop = global.pfShopManager
    if (!shop.pfShopGetIsOpen(be) && !shop.pfShopGetSpawnedUuids(be).length) {
        player.tell('[PF-BED] 店铺未营业，暂无登记顾客。')
        return 0
    }
    global.pfLive.inspect(level, be, player, action)
    return 1
}

ServerEvents.commandRegistry(event => {
    let cmd = event.commands
    let root = cmd.literal('pfbed').requires(src => src.hasPermission(2))
        .executes(ctx => pfBedCommand(ctx, 'help'))
    let actions = ['region','scan','status','list','highlight','guests']
    actions.forEach(action => {
        root.then(cmd.literal(action).executes(ctx => pfBedCommand(ctx, action)))
    })
    event.register(root)
})

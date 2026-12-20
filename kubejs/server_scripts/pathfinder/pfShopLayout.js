// priority: 12
// 固定世界坐标。所有导航点都是相对生成器的 [dx, dz]，脚部高度和生成器相同。
global.pfShopLayout = {
    base: [52, 96, 49],
    spawn: [0, 1],
    entryOutside: [-2, 2], entryInside: [-2, 4],
    exitInside: [-4, 4], exitOutside: [-4, 2],
    destroyer: [-6, 0]
}

ServerEvents.tags('block', event => {
    event.add('create:non_movable', 'kubejs:pathfinder_block')
    event.add('mekanism:cardboard_blacklist', 'kubejs:pathfinder_block')
    event.add('mekanism:miner_blacklist', 'kubejs:pathfinder_block')
})

// 固定店铺的生成器即使在创造模式下也不允许手挖。
BlockEvents.broken('kubejs:pathfinder_block', event => {
    let b = global.pfShopLayout.base
    let p = event.block.pos
    if (p.getX() === b[0] && p.getY() === b[1] && p.getZ() === b[2]) event.cancel()
})

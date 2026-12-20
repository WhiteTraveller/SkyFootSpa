// priority: 11
// 每个营业会话独立持有一张床表。按床头键合并扫描结果，预订不依赖顾客是否已到床边。
function pfRegionBounds(base) {
    let minX = (Math.floor(base[0] / 16) - 1) * 16
    let minZ = Math.floor(base[2] / 16) * 16
    return { minX: minX, maxX: minX + 47, minZ: minZ, maxZ: minZ + 31, y: base[1] }
}

function pfRegionTable(level, origin) {
    let base = origin || global.pfShopLayout.base
    return { level: level, bounds: pfRegionBounds(base), beds: [], owners: {} }
}

function pfRegionRefresh(table) {
    let bounds = table.bounds
    let bm = global.pfBedManager
    let old = {}
    for (let i = 0; i < table.beds.length; i++) old[bm.pfBedKey(table.beds[i])] = table.beds[i]
    let beds = []
    let owners = {}
    for (let x = bounds.minX; x <= bounds.maxX; x++) {
        // 最南一排可以是床尾，不能是北向床头。
        for (let z = bounds.minZ; z < bounds.maxZ; z++) {
            let y = bounds.y
            if (('' + table.level.getBlock(x, y, z).id).indexOf('_bed') < 0) continue
            let bed = { blockX: x, blockY: y, blockZ: z, footX: x, footY: y, footZ: z + 1,
                x: x + 0.5, z: z + 0.5, yaw: 180, state: 'FREE', ownerUuid: '', used: false }
            if (!bm.pfIsBedIntact(table.level, bed)) continue
            let prior = old[bm.pfBedKey(bed)]
            if (prior && prior.ownerUuid) {
                bed = prior
                owners[bed.ownerUuid] = bed
            } else if (bm.pfIsBedOccupied(table.level, bed, null)) {
                bed.state = 'EXTERNAL'
                bed.used = true
            }
            beds.push(bed)
        }
    }
    table.beds = beds
    table.owners = owners
    return beds
}

function pfRegionReserve(table, bed, uuid) {
    if (!uuid || table.owners[uuid] || table.beds.indexOf(bed) < 0 || bed.used) return false
    let bm = global.pfBedManager
    if (!bm.pfIsBedIntact(table.level, bed) || bm.pfIsBedOccupied(table.level, bed, null)) return false
    bed.ownerUuid = uuid
    bed.used = true
    bed.state = 'RESERVED'
    table.owners[uuid] = bed
    return true
}

function pfRegionOccupy(table, uuid) {
    let bed = table.owners[uuid]
    if (!bed || bed.state !== 'RESERVED' || !global.pfBedManager.pfIsBedIntact(table.level, bed)) return false
    bed.state = 'OCCUPIED'
    return true
}

function pfRegionRelease(table, uuid) {
    let bed = table.owners[uuid]
    if (!bed || bed.ownerUuid !== uuid) return false
    delete table.owners[uuid]
    bed.used = false
    bed.ownerUuid = ''
    bed.state = 'FREE'
    return true
}

global.pfShopRegion = {
    bounds: pfRegionBounds, create: pfRegionTable, refresh: pfRegionRefresh,
    reserve: pfRegionReserve, occupy: pfRegionOccupy, release: pfRegionRelease
}

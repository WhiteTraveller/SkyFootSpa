// priority: 10
// ============================================================
// 开店状态头顶显示模块
// 在寻路方块上方生成 minecraft:text_display 实体，显示「开店中/未开店」，
// 原版实体自动同步给所有玩家。
// 实体 UUID 存于方块 BE persistentData（pfDisplayUuid，写入后 setChanged 标脏）；
// pathfinderTick 每 40 tick 调 pfDisplayEnsure 保证实体存在（被 kill/丢失后自动重建）；
// 玩家破坏寻路方块时移除对应显示实体。
// ============================================================

let $PFDispAABB = Java.loadClass('net.minecraft.world.phys.AABB')

let PF_DISPLAY_ENTITY_TYPE = "minecraft:text_display"
let PF_DISPLAY_DY = 1.3

function pfDisplayText(isOpen) {
    return isOpen
        ? '{"text":"开店中","color":"green","bold":true}'
        : '{"text":"未开店","color":"gray"}'
}

// 按 UUID 取本方块绑定的显示实体；不存在或已死亡返回 null
function pfDisplayGet(level, be) {
    let uuid = "" + be.persistentData.getString("pfDisplayUuid")
    if (uuid) {
        let ent = null
        try { ent = level.getEntity(uuid) } catch (e) { ent = null }
        if (ent && ent.isAlive()) return ent
    }
    return null
}

// 在方块上方小范围内查找已属于本方块的显示实体（UUID 丢失时回收复用，避免重复生成）
function pfDisplayFindStray(level, x, y, z) {
    let box = new $PFDispAABB(x - 0.5, y + 0.5, z - 0.5, x + 1.5, y + 3, z + 1.5)
    let ents = level.getEntitiesWithin(box)
    for (let i = 0; i < ents.length; i++) {
        let ent = ents[i]
        if (("" + ent.type) !== PF_DISPLAY_ENTITY_TYPE) continue
        let pd = ent.persistentData
        if ((pd.getInt("pfShopDisplay") | 0) !== 1) continue
        if ((pd.getInt("pfDisplayBaseX") | 0) === (x | 0) &&
            (pd.getInt("pfDisplayBaseY") | 0) === (y | 0) &&
            (pd.getInt("pfDisplayBaseZ") | 0) === (z | 0)) return ent
    }
    return null
}

function pfDisplaySpawn(level, be) {
    let pos = be.getBlockPos()
    let x = pos.getX() | 0
    let y = pos.getY() | 0
    let z = pos.getZ() | 0
    let isOpen = global.pfShopManager.pfShopGetIsOpen(be)
    let ent = level.createEntity(PF_DISPLAY_ENTITY_TYPE)
    ent.setPositionAndRotation(x + 0.5, y + PF_DISPLAY_DY, z + 0.5, 0, 0)
    ent.mergeNbt({
        Invulnerable: 1,
        PersistenceRequired: 1,
        NoGravity: 1,
        billboard: "center",
        text: pfDisplayText(isOpen)
    })
    ent.spawn()
    ent.persistentData.putInt("pfShopDisplay", 1)
    ent.persistentData.putInt("pfDisplayBaseX", x)
    ent.persistentData.putInt("pfDisplayBaseY", y)
    ent.persistentData.putInt("pfDisplayBaseZ", z)
    be.persistentData.putString("pfDisplayUuid", "" + ent.getUuid())
    be.setChanged()
    console.log("[PF-DISPLAY] 生成开店状态显示 pos=(" + x + "," + y + "," + z + ") isOpen=" + isOpen)
    return ent
}

// 定时存在性保证：实体丢失则重建；UUID 丢失但实体还在则重新绑定
function pfDisplayEnsure(level, be) {
    if (!be) return
    if (pfDisplayGet(level, be)) return
    let pos = be.getBlockPos()
    let stray = pfDisplayFindStray(level, pos.getX(), pos.getY(), pos.getZ())
    if (stray) {
        be.persistentData.putString("pfDisplayUuid", "" + stray.getUuid())
        be.setChanged()
        stray.mergeNbt({ text: pfDisplayText(global.pfShopManager.pfShopGetIsOpen(be)) })
        return
    }
    pfDisplaySpawn(level, be)
}

// 开店/关店状态变化时更新文案（pfShopSetIsOpen 调用）
function pfDisplayUpdate(level, be) {
    if (!be) return
    let ent = pfDisplayGet(level, be)
    if (!ent) {
        pfDisplayEnsure(level, be)
        return
    }
    ent.mergeNbt({ text: pfDisplayText(global.pfShopManager.pfShopGetIsOpen(be)) })
}

// 移除指定方块对应的显示实体（破坏方块时 BE 已不可用，按坐标匹配）
function pfDisplayRemove(level, x, y, z) {
    let box = new $PFDispAABB(x - 0.5, y + 0.5, z - 0.5, x + 1.5, y + 3, z + 1.5)
    let ents = level.getEntitiesWithin(box)
    for (let i = 0; i < ents.length; i++) {
        let ent = ents[i]
        if (("" + ent.type) !== PF_DISPLAY_ENTITY_TYPE) continue
        let pd = ent.persistentData
        if ((pd.getInt("pfShopDisplay") | 0) !== 1) continue
        if ((pd.getInt("pfDisplayBaseX") | 0) === (x | 0) &&
            (pd.getInt("pfDisplayBaseY") | 0) === (y | 0) &&
            (pd.getInt("pfDisplayBaseZ") | 0) === (z | 0)) {
            ent.kill()
            console.log("[PF-DISPLAY] 方块被破坏，移除开店状态显示 pos=(" + x + "," + y + "," + z + ")")
        }
    }
}

BlockEvents.broken("kubejs:pathfinder_block", event => {
    try {
        let pos = event.block.pos
        pfDisplayRemove(event.level, pos.getX() | 0, pos.getY() | 0, pos.getZ() | 0)
    } catch (e) {
        console.log("[PF-DISPLAY] 移除头顶显示失败: " + e)
    }
})

global.pfShopDisplay = {
    pfDisplayEnsure: pfDisplayEnsure,
    pfDisplayUpdate: pfDisplayUpdate,
    pfDisplayRemove: pfDisplayRemove
}

console.log("[PF-DISPLAY] 开店状态头顶显示模块已加载")
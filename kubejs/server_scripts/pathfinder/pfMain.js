// priority: 10
// 正式顾客按所属生成器的 UUID 登记表驱动。阶段 2 行走、3 服务；导航阶段 0..2 入店、3..5 离店。
const PF_LIVE_UUID = Java.loadClass('java.util.UUID')
const pfLiveRuns = {}

function pfLiveOwned(m, base) {
    let pd = m.persistentData
    return pd.getInt('pfShopBaseX') === base.x && pd.getInt('pfShopBaseY') === base.y &&
        pd.getInt('pfShopBaseZ') === base.z && pd.getInt('pfPhase') > 0
}

function pfLiveGet(level, id) {
    return level.getEntity(PF_LIVE_UUID.fromString(id))
}

function pfLiveClose(level, be) {
    let shop = global.pfShopManager
    let base = shop.pfShopGetBase(be)
    let ids = shop.pfShopGetSpawnedUuids(be)
    let count = 0
    for (let i = 0; i < ids.length; i++) {
        let m = pfLiveGet(level, ids[i])
        delete pfLiveRuns[ids[i]]
        if (!m || !m.isAlive() || !pfLiveOwned(m, base)) continue
        global.pfBossManager.pfRefundTicket(m, level, '关店')
        if (global.pfEntityData.pfGetPhase(m) === 3) m.stopSleeping()
        global.pfEntityData.pfSetPhase(m, 0)
        level.spawnParticles("minecraft:poof", false, m.getX(), m.getY() + 1, m.getZ(), 0.5, 1, 0.5, 30, 0)
        m.discard()
        count++
    }
    return count
}

function pfLiveEnd(r, reason) {
    if (r.mob.isAlive()) {
        global.pfBossManager.pfRefundTicket(r.mob, r.level, r.stage >= 3 ? '未完成挑战离店' : reason)
        if (r.stage === 5) r.level.spawnParticles('minecraft:poof', false,
            r.mob.getX(), r.mob.getY() + 1, r.mob.getZ(), 0.4, 0.6, 0.4, 20, 0)
        global.pfEntityData.pfSetPhase(r.mob, 0)
        r.mob.discard()
    }
    console.log('[PF-LIVE] ' + r.id + ' ' + reason)
}

function pfLiveArrive(r) {
    let m = r.mob
    let owner = '' + m.persistentData.getString('pfBedOwnerUuid')
    if (owner !== r.id || !global.pfBedManager.pfIsBedIntact(r.level, r.bed)) {
        return pfLiveEnd(r, '预订失效')
    }
    m.setNoGravity(true)
    global.pfSleepManager.pfStartSleep(m, r.level, r.bed, Math.max(1, r.level.getServer().getTickCount()))
}

function pfLiveRun(m, level, base, id) {
    let pd = m.persistentData
    let bed = global.pfEntityData.pfGetBedInfo(m)
    bed.x = bed.blockX + 0.5
    bed.z = bed.blockZ + 0.5
    return { id: id, level: level, mob: m, bed: bed,
        route: global.pfNavigation.route(bed, [base.x, base.y, base.z]),
        stage: pd.getInt('pfNavStage'), ticks: 0, tries: 0,
        crossed: pd.getInt('pfCrossed') === 1, exitTicks: pd.getInt('pfExitTicks'),
        exitBlocked: pd.getInt('pfExitBlocked') === 1, end: pfLiveEnd, arrive: pfLiveArrive }
}

function pfLiveAdvance(m, level, base, id, tick, reservations) {
    let data = global.pfEntityData
    let pd = m.persistentData
    if (data.pfGetPhase(m) === 3) {
        global.pfSoakManager.pfProcessSoaking(m, tick)
        let result = global.pfSleepManager.pfProcessSleeping(m, level, tick)
        if (result.shouldWakeUp && m.isAlive() && data.pfGetPhase(m) === 3) global.pfSleepManager.pfWakeUp(m, level)
        return
    }

    let r = pfLiveRuns[id]
    if (!r || r.mob !== m) r = pfLiveRuns[id] = pfLiveRun(m, level, base, id)
    if (r.stage <= 2) {
        if (!global.pfBedManager.pfIsBedIntact(level, r.bed)) {
            global.pfSleepManager.pfDismissBrokenBedCustomer(m, level, '在途拆床')
            return
        }
        if (reservations[id] !== global.pfBedManager.pfBedKey(r.bed)) return pfLiveEnd(r, '床位绑定失效')
    }
    // 下床后先让实体完成落地，再一次性检查右门。
    let pending = pd.getInt('pfExitPending')
    if (pending > 0) {
        pd.putInt('pfExitPending', pending - 1)
        if (pending > 1) return
        r.beginExit = true
    }
    let prevStage = r.stage
    let prevCrossed = r.crossed
    global.pfNavigation.tick(r)
    if (!m.isAlive()) return
    if (prevStage !== r.stage) pd.putInt('pfNavStage', r.stage)
    if (prevCrossed !== r.crossed) pd.putInt('pfCrossed', r.crossed ? 1 : 0)
    if (r.exitTicks >= 0) {
        pd.putInt('pfExitTicks', r.exitTicks)
        pd.putInt('pfExitBlocked', r.exitBlocked ? 1 : 0)
    }
}

function pfLiveTick(level, be, tick) {
    let shop = global.pfShopManager
    let ids = shop.pfShopGetSpawnedUuids(be)
    if (!ids.length) return
    let base = shop.pfShopGetBase(be)
    let kept = []
    let reservations = {}
    let beds = global.pfBedManager.pfParseBeds(shop.pfShopGetBedList(be))
    for (let i = 0; i < beds.length; i++) {
        if (beds[i].ownerUuid) reservations[beds[i].ownerUuid] = global.pfBedManager.pfBedKey(beds[i])
    }
    for (let i = 0; i < ids.length; i++) {
        let id = ids[i]
        let m = pfLiveGet(level, id)
        if (m && m.isAlive() && pfLiveOwned(m, base)) {
            pfLiveAdvance(m, level, base, id, tick, reservations)
            if (m.isAlive()) {
                kept.push(id)
                continue
            }
        }
        delete pfLiveRuns[id]
        if (reservations[id]) shop.pfShopReleaseBed(level, base.x, base.y, base.z, reservations[id], id)
    }
    if (kept.length !== ids.length) shop.pfShopSetSpawnedUuids(be, kept)
}

function pfLiveInspect(level, be, player, action) {
    let shop = global.pfShopManager
    let b = shop.pfShopGetBase(be)
    let beds = action === 'scan' ? shop.pfShopRefreshBeds(level, b.x, b.y, b.z)
        : global.pfBedManager.pfParseBeds(shop.pfShopGetBedList(be))
    let ids = shop.pfShopGetSpawnedUuids(be)
    let free = 0, reserved = 0, serving = 0, leaving = 0
    let names = ['左门外', '左门内', '前往床旁', '右门内', '右门外', '销毁器']
    for (let i = 0; i < ids.length; i++) {
        let m = pfLiveGet(level, ids[i])
        if (!m) continue
        let pd = m.persistentData
        let stage = pd.getInt('pfNavStage')
        if (stage >= 3) leaving++
        if (action === 'guests') {
            let state = pd.getInt('pfPhase') === 3 ? '服务中' : names[stage]
            if (pd.getInt('pfExitBlocked')) state = '受阻待删除'
            player.tell(ids[i] + ' ' + state + ' ' + (stage < 3 ?
                global.pfBedManager.pfBedKey(global.pfEntityData.pfGetBedInfo(m)) :
                '剩余 ' + pd.getInt('pfExitTicks') + ' tick'))
        }
    }
    for (let i = 0; i < beds.length; i++) {
        let bed = beds[i]
        let owner = bed.ownerUuid ? pfLiveGet(level, bed.ownerUuid) : null
        let state = '空闲'
        if (!bed.used) free++
        else if (owner && global.pfEntityData.pfGetPhase(owner) === 3) { serving++; state = '服务' }
        else { reserved++; state = '预订' }
        if (action === 'list') player.tell(global.pfBedManager.pfBedKey(bed) + ' ' + state + ' ' + bed.ownerUuid)
    }
    if (action === 'highlight') global.pfBedManager.pfHighlightBeds(level, beds)
    player.tell('[PF-LIVE] 总床=' + beds.length + ' 空闲=' + free + ' 预订=' + reserved +
        ' 服务=' + serving + ' 离店=' + leaving)
}

global.pfLive = {
    get: pfLiveGet,
    inspect: pfLiveInspect,
    close: pfLiveClose,
    resetRun: function (id) { delete pfLiveRuns[id] }
}

global.pathfinderTick = function (be) {
    let level = be.getLevel()
    let tick = level.getServer().getTickCount()
    if (!global.pfShopManager.pfShopAnchor(be)) {
        if (global.pfShopManager.pfShopGetIsOpen(be)) global.pfShopManager.pfCloseShop(level, be, '生成器位置变更')
        return
    }
    global.pfShopManager.pfShopTick(level, be)
    pfLiveTick(level, be, tick)
    if (global.pfShopDisplay && tick % 40 === 0) global.pfShopDisplay.pfDisplayEnsure(level, be)
}

console.log('[PF-LIVE] v7 正式营业导航已加载')

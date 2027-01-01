// priority: 10
// ============================================================
// 睡眠管理模块
// 躺床、起床、睡眠状态管理
// ------------------------------------------------------------
// 时间状态规范（参照 pfSoakManager 范式）：
//   - 所有睡眠相关时间状态以"秒/计数"为单位独立存储于实体 persistentData
//   - 不依赖 server.getTickCount() 差值，避免跨重启失效
//   - 关键字段：
//       * pfSleepSubTick    : 0~19 秒内 tick 计数器，每 tick +1，到 20 触发"秒事件"
//       * pfSleepSeconds    : 已睡累计秒数，秒事件 +1
//       * pfSleepInitTicks  : 0~60 前 60 tick 设置睡姿计数器，每 tick +1，封顶 60
//   - 这些字段都存实体 persistentData，跨重启保留
// ============================================================

// 重置秒驱动相关字段（开始睡眠时调用）
function pfResetSleepSubTick(ent) {
    ent.persistentData.putInt("pfSleepSubTick", 0)
    ent.persistentData.putInt("pfSleepSeconds", 0)
    ent.persistentData.putInt("pfSleepInitTicks", 0)
}

function pfGetCustomerShopBase(ent) {
    return {
        x: ent.persistentData.getInt("pfShopBaseX") | 0,
        y: ent.persistentData.getInt("pfShopBaseY") | 0,
        z: ent.persistentData.getInt("pfShopBaseZ") | 0
    }
}

function pfNotifyBrokenBedPlayers(level, base) {
    if (!level || !base) return
    let players = level.getPlayers()
    let message = "§c床位被破坏，1位顾客已离场，本次服务未结算。"
    for (let i = 0; i < players.size(); i++) {
        let player = players.get(i)
        let px = player.getX(), py = player.getY(), pz = player.getZ()
        if (px < base.x - global.pfConstants.GRID_HALF - 5 ||
            px > base.x + global.pfConstants.GRID_HALF + 5 ||
            py < base.y - 5 || py > base.y + 10 ||
            pz < base.z - global.pfConstants.GRID_HALF - 5 ||
            pz > base.z + global.pfConstants.GRID_HALF + 5) continue
        player.tell(message)
    }
}

// 开始睡眠
function pfStartSleep(ent, level, bedPos, currTick) {
    let cx = ent.getX()
    let cz = ent.getZ()
    let entY = ent.getY()
    
    // 保存睡眠前位置
    global.pfEntityData.pfSetBeforeSleepPos(ent, cx, entY, cz)
    global.pfEntityData.pfSetSleepStartTick(ent, currTick)
    global.pfEntityData.pfSetHasSlept(ent, true)
    global.pfEntityData.pfSetPhase(ent, 3)
    global.pfEntityData.pfSetBedInfo(ent, bedPos)
    
    // 重置秒驱动字段（独立于 currTick）
    pfResetSleepSubTick(ent)
    
    // 设置实体位置到床上
    ent.setPositionAndRotation(bedPos.x, bedPos.blockY + 0.2, bedPos.z, bedPos.yaw, 0)
    
    console.log("[PF-SLEEP] 开始睡眠: bedPos=(" + bedPos.blockX + "," + bedPos.blockY + "," + bedPos.blockZ + ")")
    
    // 调用睡眠开始回调（定义在 sleep.js）
    if (typeof global.pfOnStartSleep === "function") {
        global.pfOnStartSleep(ent, level, bedPos, currTick)
    }
}

// 处理睡眠中的实体（每tick调用）
// 设计：完全按"秒/计数"驱动；不依赖 currTick - sleepStart 差值，跨重启友好
function pfProcessSleeping(ent, level, currTick) {
    let sleepStart = global.pfEntityData.pfGetSleepStartTick(ent)
    if (sleepStart <= 0) {
        return { shouldWakeUp: false, sleepDuration: 0 }
    }
    
    let bedPos = global.pfEntityData.pfGetBedInfo(ent)
    let server = level.getServer()
    let uuid = "" + ent.getUuid()

    // TNT、活塞等外部改方块没有玩家破坏事件；每 tick 检查一次，避免原先最多等一秒才提示。
    if (global.pfBedManager && global.pfBedManager.pfIsBedIntact &&
        !global.pfBedManager.pfIsBedIntact(level, bedPos)) {
        let shopBase = pfGetCustomerShopBase(ent)
        let dismissed = pfDismissBrokenBedCustomer(ent, level, "床位结构失效")
        if (dismissed) pfNotifyBrokenBedPlayers(level, shopBase)
        return {
            shouldWakeUp: false,
            sleepDuration: (ent.persistentData.getInt("pfSleepSeconds") | 0) * 20,
            dismissed: dismissed
        }
    }
    
    // ---- 前 60 tick 设置睡姿 NBT 与朝向（独立计数器，不依赖差值） ----
    let initTicks = (ent.persistentData.getInt("pfSleepInitTicks") | 0)
    if (initTicks < 60) {
        let cmd = "data merge entity " + uuid + " {SleepingX:" + bedPos.blockX + ",SleepingY:" + bedPos.blockY + ",SleepingZ:" + bedPos.blockZ + "}"
        if (initTicks === 0) {
            console.log("[PF-SLEEP] 设置躺姿 uuid=" + uuid + " bedPos=(" + bedPos.blockX + "," + bedPos.blockY + "," + bedPos.blockZ + ") yaw=" + bedPos.yaw)
        }
        server.runCommandSilent(cmd)
        ent.setYaw(bedPos.yaw)
        ent.persistentData.putInt("pfSleepInitTicks", initTicks + 1)
    }
    
    // ---- 秒驱动：pfSleepSubTick (0~19) → pfSleepSeconds ----
    let subTick = (ent.persistentData.getInt("pfSleepSubTick") | 0) + 1
    let sleepSeconds = (ent.persistentData.getInt("pfSleepSeconds") | 0)
    let secondTriggered = false
    
    if (subTick >= 20) {
        ent.persistentData.putInt("pfSleepSubTick", 0)
        sleepSeconds = sleepSeconds + 1
        ent.persistentData.putInt("pfSleepSeconds", sleepSeconds)
        secondTriggered = true
    } else {
        ent.persistentData.putInt("pfSleepSubTick", subTick)
    }
    
    // ---- 秒事件：同步倒计时 + 驱动 basin 自动泡脚 ----
    if (secondTriggered) {
        // 倒计时显示：从 10 秒倒数到 0
        let remainingSeconds = 10 - sleepSeconds
        if (remainingSeconds < 0) remainingSeconds = 0
        if (remainingSeconds > 10) remainingSeconds = 10
        global.pfNbtSync.pfSyncCountdown(ent, remainingSeconds)
        
        // 床旁 Create Basin 自动泡脚：每秒驱动一次倒计时
        try {
            if (global.pfBasinSoakManager) {
                global.pfBasinSoakManager.pfTickBasinSoak(ent, level, sleepSeconds * 20)
            }
        } catch (e) {
            console.log("[PF-SLEEP] basin soak tick 异常: " + e)
        }

        // Boss 挑战倒计时：每秒 -1 并同步手持NBT，归零则超时失败（下床 + 返还召唤券）
        let bossId = '' + ent.persistentData.getString('pfBossId')
        if (bossId && bossId.length > 0) {
            let bossTimeLeft = (ent.persistentData.getInt('pfBossTimeLeft') | 0) - 1
            if (bossTimeLeft < 0) bossTimeLeft = 0
            ent.persistentData.putInt('pfBossTimeLeft', bossTimeLeft)
            global.pfNbtSync.pfSyncBossTimeLeft(ent, bossTimeLeft)
            if (bossTimeLeft <= 0) {
                global.pfBossManager.pfBossFail(ent, level, 'timeout')
                return { shouldWakeUp: false, sleepDuration: sleepSeconds * 20 }
            }
        }
    }
    
    // ---- 调用接口检测是否应该起床 ----
    // 传入秒数换算的伪 sleepDuration 仅用于兼容旧签名
    let sleepDurationLike = sleepSeconds * 20
    let shouldWakeUp = false
    if (typeof global.pfShouldWakeUp === "function") {
        shouldWakeUp = global.pfShouldWakeUp(ent, level, bedPos, sleepDurationLike)
    }
    
    return { shouldWakeUp: shouldWakeUp, sleepDuration: sleepDurationLike }
}

// 只在床边找站立点。Y 取地面上表面，并补偿地毯厚度；不能把跳跃中的高度原样带回离店。
function pfStandBesideBed(ent, level, bed) {
    let previous = global.pfEntityData.pfGetBeforeSleepPos(ent)
    let offsets = [[0,-1],[-1,0],[1,0],[-1,1],[1,1],[0,2],[-1,-1],[1,-1],[-1,2],[1,2]]
    let candidates = [{ x: Math.floor(previous.x), z: Math.floor(previous.z) }]
    for (let i = 0; i < offsets.length; i++) {
        candidates.push({ x: bed.blockX + offsets[i][0], z: bed.blockZ + offsets[i][1] })
    }
    for (let i = 0; i < candidates.length; i++) {
        let x = candidates[i].x + 0.5
        let z = candidates[i].z + 0.5
        let y = bed.blockY
        if (Math.abs(x - bed.blockX - 0.5) > 2 || Math.abs(z - bed.blockZ - 0.5) > 2) continue
        let block = '' + level.getBlock(candidates[i].x, y, candidates[i].z).id
        if (block.indexOf('_bed') >= 0) continue
        if (/^minecraft:.*_carpet$/.test(block)) y += 1 / 16
        let body = new AABB.of(x - 0.31, y, z - 0.31, x + 0.31, y + 1.8, z + 0.31)
        let floor = new AABB.of(x - 0.2, y - 0.1, z - 0.2, x + 0.2, y, z + 0.2)
        if (!level.noCollision(ent, body) || level.noCollision(ent, floor)) continue
        ent.setPositionAndRotation(x, y, z, 0, 0)
        ent.setOnGround(true)
        return true
    }
    return false
}

// 正常结算、羽毛及 Boss 失败共用同一出口。
function pfWakeUp(ent, level) {
    if (!ent.isAlive() || global.pfEntityData.pfGetPhase(ent) !== 3) return
    let bedPos = global.pfEntityData.pfGetBedInfo(ent)
    let uuid = "" + ent.getUuid()
    
    console.log("[PF-SLEEP] 起床 uuid=" + uuid)
    
    // 直接调用 stopSleeping() 方法
    ent.stopSleeping()
    
    // 同时用命令移除NBT
    let server = level.getServer()
    server.runCommandSilent("data remove entity " + uuid + " SleepingX")
    server.runCommandSilent("data remove entity " + uuid + " SleepingY")
    server.runCommandSilent("data remove entity " + uuid + " SleepingZ")
    
    let data = global.pfEntityData
    let pd = ent.persistentData
    let base = pfGetCustomerShopBase(ent)
    data.pfSetSleepStartTick(ent, 0)
    pfResetSleepSubTick(ent)
    data.pfSetPhase(ent, 2)
    global.pfShopManager.pfShopReleaseBed(level, base.x, base.y, base.z,
        global.pfBedManager.pfBedKey(bedPos), uuid)
    pd.putString('pfBedOwnerUuid', '')
    pd.putInt('pfNavStage', 3)
    pd.putInt('pfCrossed', 0)
    global.pfLive.resetRun(uuid)
    let standing = pfStandBesideBed(ent, level, bedPos)
    ent.setNoGravity(false)
    ent.setNoAi(!standing)
    pd.putInt('pfExitPending', standing ? 3 : 0)
    pd.putInt('pfExitBlocked', standing ? 0 : 1)
    pd.putInt('pfExitTicks', standing ? -1 : 100)
    console.log('[PF-LIVE] 已下床释放 ' + uuid + ' 站位=' + standing)
}

// 床因任意原因被破坏或移动时的异常送客。
// 与正常 pfWakeUp 不同：不恢复路线、不结算、不掉落奖励，直接结束本次服务。
function pfDismissBrokenBedCustomer(ent, level, reason) {
    if (!ent || !ent.isAlive()) {
        console.log("[DEBUG-BEDBREAK] dismiss stop: entity missing or dead")
        return false
    }
    if ((ent.persistentData.getInt("pfBrokenBedDismissed") | 0) === 1) {
        console.log("[DEBUG-BEDBREAK] dismiss stop: already handled uuid=" + ent.getUuid())
        return false
    }

    ent.persistentData.putInt("pfBrokenBedDismissed", 1)
    global.pfBossManager.pfRefundTicket(ent, level, '床位被破坏')
    let uuid = "" + ent.getUuid()
    let bedPos = global.pfEntityData.pfGetBedInfo(ent)
    console.log("[DEBUG-BEDBREAK] dismiss begin uuid=" + uuid +
        " bed=(" + bedPos.blockX + "," + bedPos.blockY + "," + bedPos.blockZ + ")")

    try { ent.stopSleeping() } catch (e) {}

    let server = level.getServer()
    try {
        server.runCommandSilent("data remove entity " + uuid + " SleepingX")
        server.runCommandSilent("data remove entity " + uuid + " SleepingY")
        server.runCommandSilent("data remove entity " + uuid + " SleepingZ")
    } catch (e) {}

    // 先释放并移除失效床位，再删除实体；店铺已经关门时失败也不阻止送客。
    if (bedPos && global.pfShopManager) {
        let base = pfGetCustomerShopBase(ent)
        let bedKey = global.pfBedManager.pfBedKey(bedPos)
        try {
            if (global.pfShopManager.pfShopReleaseBed) {
                global.pfShopManager.pfShopReleaseBed(level, base.x, base.y, base.z, bedKey, uuid)
            }
        } catch (e) {}
        try {
            if (global.pfShopManager.pfShopRemoveBedAt) {
                global.pfShopManager.pfShopRemoveBedAt(level, base.x, base.y, base.z, bedKey)
            }
        } catch (e) {}
    }

    ent.persistentData.putInt("pfSleepSubTick", 0)
    ent.persistentData.putInt("pfSleepSeconds", 0)
    ent.persistentData.putInt("pfSleepInitTicks", 0)
    ent.persistentData.putInt("pfSleepStartTick", 0)
    ent.persistentData.putString("pfBedOwnerUuid", "")
    global.pfEntityData.pfSetFromQueueWait(ent, false)

    // 先同步非睡眠阶段，使客户端脚部 UI 在 discard 前即可关闭。
    try { global.pfEntityData.pfSetPhase(ent, 0) } catch (e) {
        ent.persistentData.putInt("pfPhase", 0)
    }

    try {
        level.spawnParticles("minecraft:poof", false,
            ent.getX(), ent.getY() + 1, ent.getZ(), 0.5, 1, 0.5, 30, 0)
    } catch (e) {}
    console.log("[PF-SLEEP] 床位被破坏，顾客离场 uuid=" + uuid + " reason=" + (reason || "床位被破坏"))
    ent.discard()
    console.log("[DEBUG-BEDBREAK] discard called uuid=" + uuid + " aliveAfter=" + ent.isAlive())
    return true
}

// 导出到全局
global.pfSleepManager = {
    pfStartSleep: pfStartSleep,
    pfProcessSleeping: pfProcessSleeping,
    pfWakeUp: pfWakeUp,
    pfDismissBrokenBedCustomer: pfDismissBrokenBedCustomer,
    pfResetSleepSubTick: pfResetSleepSubTick
}

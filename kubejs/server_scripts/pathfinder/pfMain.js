// priority: 10
// ============================================================
// 主入口模块
// 整合所有模块，提供global.pathfinderTick主循环
// ============================================================

/**
 * 寻路系统每 tick 驱动入口，由 pathfinder_block 方块实体调用
 * @param {$BlockEntity_} entity  触发方块的方块实体对象
 */
global.pathfinderTick = function (entity) {
    let level = entity.getLevel()
    let pos = entity.getBlockPos()
    let currentTick = level.getServer().getTickCount()
    
    // ---- 开店定时生成处理 ----
    if (global.pfShopManager) {
        // 把触发方块的 BlockEntity 传入，pfShopTick 从其 NBT 读写持久化状态
        global.pfShopManager.pfShopTick(level, entity)
    }
    
    // ---- 头顶开店状态显示：定时保证实体存在（丢失/被kill后自动重建） ----
    if (global.pfShopDisplay && (currentTick % 40) === 0) {
        global.pfShopDisplay.pfDisplayEnsure(level, entity)
    }
    
    // 收集所有实体
    let entities = global.pfMovement.pfCollectEntities(level, pos)
    let walkers = entities.walkers
    let sleepers = entities.sleepers
    let waiters = entities.waiters
    let queueWaiters = entities.queueWaiters
    
    // ---- 处理固定排队区等待中的实体 ----
    for (let i = 0; i < queueWaiters.length; i++) {
        let ent = queueWaiters[i]
        
        // 防止重复处理
        let lastTick = global.pfEntityData.pfGetLastTick(ent)
        let currTick = (currentTick | 0)
        if (lastTick != 0 && lastTick == currTick) continue
        global.pfEntityData.pfSetLastTick(ent, currTick)
        
        // 检查是否已经上过床
        if (global.pfEntityData.pfHasSlept(ent)) {
            global.pfEntityData.pfSetPhase(ent, 2)
            console.log("[PF] 排队区等待：已上过床，继续行走")
            continue
        }
        
        // 获取当前路径进度
        let time = global.pfEntityData.pfGetTime(ent)
        let routeStr = global.pfEntityData.pfGetRoute(ent)
        let routeChars = routeStr.split('')
        
        // 获取店铺统一床位表；旧实体列表仅作为兼容回退。
        let allBeds = []
        let shopManager = global.pfShopManager
        let shopBase = {
            x: ent.persistentData.getInt("pfShopBaseX") | 0,
            y: ent.persistentData.getInt("pfShopBaseY") | 0,
            z: ent.persistentData.getInt("pfShopBaseZ") | 0
        }
        let shopBe = shopManager && shopManager.pfShopGetBE
            ? shopManager.pfShopGetBE(level, shopBase.x, shopBase.y, shopBase.z) : null
        if (shopBe && shopManager.pfShopGetBedList) {
            allBeds = global.pfBedManager.pfParseBeds(shopManager.pfShopGetBedList(shopBe))
        } else {
            allBeds = global.pfBedManager.pfParseBeds(global.pfEntityData.pfGetBedList(ent))
        }
        
        // 计算当前位置
        let currPos = global.pfMovement.pfCalcCurrentPos(ent)
        
        // 查找后面路径旁的空床
        let foundEmptyBed = null
        for (let b = 0; b < allBeds.length; b++) {
            let bed = allBeds[b]
            let dx = bed.x - currPos.x
            let dz = bed.z - currPos.z
            let dist = Math.sqrt(dx * dx + dz * dz)
            if (dist > 200 || bed.used) continue
            if (shopBe && shopManager.pfShopReserveBed) {
                let reserved = shopManager.pfShopReserveBed(level, shopBase.x, shopBase.y, shopBase.z,
                    global.pfBedManager.pfBedKey(bed), "" + ent.getUuid())
                if (!reserved) continue
                foundEmptyBed = reserved
            } else if (!global.pfBedManager.pfIsBedOccupied(level, bed, ent)) {
                foundEmptyBed = bed
            }
            if (foundEmptyBed !== null) break
        }
        
        if (foundEmptyBed !== null) {
            // 保存睡眠前位置
            global.pfEntityData.pfSetBeforeSleepPos(ent, currPos.x, ent.getY(), currPos.z)
            global.pfEntityData.pfSetSleepStartTick(ent, currTick)
            global.pfEntityData.pfSetHasSlept(ent, true)
            global.pfEntityData.pfSetPhase(ent, 3)
            global.pfEntityData.pfSetBedInfo(ent, foundEmptyBed)
            ent.persistentData.putString("pfBedOwnerUuid", "" + ent.getUuid())
            global.pfEntityData.pfSetFromQueueWait(ent, true)
            global.pfEntityData.pfSetWaitPos(ent, currPos.x, ent.getY(), currPos.z)
            
            // 重置秒驱动字段（独立于 currTick，跨重启友好）
            if (global.pfSleepManager && typeof global.pfSleepManager.pfResetSleepSubTick === 'function') {
                global.pfSleepManager.pfResetSleepSubTick(ent)
            }
            
            ent.setPositionAndRotation(foundEmptyBed.x, foundEmptyBed.blockY + 0.2, foundEmptyBed.z, foundEmptyBed.yaw, 0)
            console.log("[PF-SLEEP] 排队区等待后躺床: bedPos=(" + foundEmptyBed.blockX + "," + foundEmptyBed.blockY + "," + foundEmptyBed.blockZ + ")")
            
            // 调用睡眠开始回调
            if (typeof global.pfOnStartSleep === "function") {
                global.pfOnStartSleep(ent, level, foundEmptyBed, currTick)
            }
        }
    }
    
    // ---- 处理躺床中的实体 ----
    for (let i = 0; i < sleepers.length; i++) {
        let ent = sleepers[i]
        
        // 防止重复处理
        let lastTick = global.pfEntityData.pfGetLastTick(ent)
        let currTick = (currentTick | 0)
        if (lastTick != 0 && lastTick == currTick) continue
        global.pfEntityData.pfSetLastTick(ent, currTick)
        
        // 处理泡脚倒计时
        global.pfSoakManager.pfProcessSoaking(ent, currTick)
        
        // 处理睡眠逻辑
        let sleepResult = global.pfSleepManager.pfProcessSleeping(ent, level, currTick)

        // 床被 TNT、活塞等方式破坏时，睡眠处理会直接送客。
        // 立即从本 tick 的列表移除，避免后续排队信息继续引用已 discard 的实体。
        if (sleepResult.dismissed) {
            sleepers.splice(i, 1)
            i--
            continue
        }
        
        if (sleepResult.shouldWakeUp) {
            global.pfSleepManager.pfWakeUp(ent, level)
        }
    }
    
    // ---- 构建排队信息 ----
    let allWalkerInfos = []
    allWalkerInfos = allWalkerInfos.concat(global.pfMovement.pfBuildWalkerInfos(walkers))
    allWalkerInfos = allWalkerInfos.concat(global.pfMovement.pfBuildWalkerInfos(waiters))
    allWalkerInfos = allWalkerInfos.concat(global.pfMovement.pfBuildWalkerInfos(sleepers))
    allWalkerInfos = allWalkerInfos.concat(global.pfMovement.pfBuildWalkerInfos(queueWaiters))
    
    // ---- 处理行走的实体 ----
    for (let i = 0; i < walkers.length; i++) {
        let ent = walkers[i]
        
        // 防止重复处理
        let lastTick = global.pfEntityData.pfGetLastTick(ent)
        let currTick = (currentTick | 0)
        if (lastTick != 0 && lastTick == currTick) continue
        global.pfEntityData.pfSetLastTick(ent, currTick)
        
        // 清除残留的睡眠NBT
        global.pfMovement.pfClearSleepNbt(ent, level)

        // 排队区可能就在起始路径格，移动前也要检查一次。
        let currentPathPos = global.pfMovement.pfCalcCurrentPos(ent)
        let queuePos = global.pfEntityData.pfGetQueuePos(ent)
        let startDx = currentPathPos.x - queuePos.x
        let startDz = currentPathPos.z - queuePos.z
        if (Math.sqrt(startDx * startDx + startDz * startDz) < 0.5 &&
            !global.pfEntityData.pfHasSlept(ent)) {
            global.pfEntityData.pfSetWaitPos(ent, currentPathPos.x, ent.getY(), currentPathPos.z)
            global.pfEntityData.pfSetPhase(ent, 5)
            console.log("[PF] 起始位置就是固定排队区，进入等待状态 pos=(" +
                currentPathPos.x.toFixed(1) + "," + currentPathPos.z.toFixed(1) + ")")
            continue
        }
        
        // 检查排队
        let myInfo = {
            ent: ent,
            progress: global.pfEntityData.pfGetTime(ent) * 10 + global.pfEntityData.pfGetSubStep(ent),
            x: ent.getX(),
            z: ent.getZ()
        }
        if (global.pfMovement.pfCheckQueue(myInfo, allWalkerInfos)) {
            continue
        }
        
        // 执行移动
        let moveResult = global.pfMovement.pfMoveStep(ent, level)
        if (moveResult.finished) {
            continue
        }
        
        // 检查是否到达固定排队区（在pfMoveStep的sub===0时）
        let sub = global.pfEntityData.pfGetSubStep(ent)
        if (sub === 0) {
            let currPos = global.pfMovement.pfCalcCurrentPos(ent)
        let arrivedQueuePos = global.pfEntityData.pfGetQueuePos(ent)
        let dx = currPos.x - arrivedQueuePos.x
        let dz = currPos.z - arrivedQueuePos.z
        let distToQueue = Math.sqrt(dx * dx + dz * dz)

            if (distToQueue < 0.5 && !global.pfEntityData.pfHasSlept(ent)) {
                global.pfEntityData.pfSetWaitPos(ent, currPos.x, ent.getY(), currPos.z)
                global.pfEntityData.pfSetPhase(ent, 5)
                console.log("[PF] 到达固定排队区，进入等待状态 pos=(" + currPos.x.toFixed(1) + "," + currPos.z.toFixed(1) + ")")
            }
        }
    }
}

console.log("[PF-MAIN] pathfinder模块已加载")

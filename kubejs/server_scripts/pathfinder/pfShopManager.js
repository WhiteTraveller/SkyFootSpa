// priority: 10
// ============================================================
// 开店管理模块
// 状态全部持久化在触发的 pathfinder_block 方块实体 persistentData 中：
//   pfShopIsOpen        (int 0/1)
//   pfShopTickCounter   (int) 累计 tick 计数器，达到 PF_SPAWN_INTERVAL 即触发判定
//   pfShopPlayerUuid    (string) 开店玩家 UUID
//   pfShopBaseX/Y/Z   生成器固定坐标
//   pfShopSpawnedUuids  (string) 已生成顾客 UUID，逗号分隔
//   pfShopBedList       (string) 合法床位表，含坐标、占用状态和 ownerUuid
//   pfShopBedCount      (int)    当前合法床总数
// 不再使用 global.pfShopState 作为状态源（仅保留空对象做兼容防御）
// 不再使用 server.getTickCount() 差值（跨重启会失效）
// ============================================================

// MC时间常量
let PF_DAY_END = 12000    // 白天结束（日落开始）
let PF_SPAWN_INTERVAL = 100  // 每100 tick（5秒）判定一次
// 旧地狱维度：dimension_type fixed_time=18000 恒为夜晚，故开店无视昼夜、不自动关店
let PF_OLD_HELL_DIM = 'marguerite:old_hell'
// 兼容防御：旧代码若仍读 global.pfShopState.isOpen，给个安全空对象
global.pfShopState = { isOpen: false, spawnedEntities: [] }

// BlockPos 用于 level.getBlockEntity（KubeJS LevelJS 仅接受 BlockPos）
let PF_SHOP_BlockPos = Java.loadClass('net.minecraft.core.BlockPos')

// ========== BlockEntity NBT 读写工具 ==========

function pfShopGetBE(level, baseX, baseY, baseZ) {
    try {
        return level.getBlockEntity(new PF_SHOP_BlockPos(baseX | 0, baseY | 0, baseZ | 0))
    } catch (e) {
        return null
    }
}

// 绑定坐标独立于开关店字段。搬运工具即使保留了 NBT，也不能把经营范围带走。
function pfShopAnchor(be) {
    let p = be.getBlockPos()
    let key = [p.getX(), p.getY(), p.getZ()].join(',')
    let saved = '' + be.persistentData.getString('pfShopAnchor')
    if (saved) return saved === key
    be.persistentData.putString('pfShopAnchor', key)
    be.setChanged()
    return true
}

function pfShopGetIsOpen(be) {
    if (!be) return false
    return (be.persistentData.getInt("pfShopIsOpen") | 0) === 1
}

function pfShopSetIsOpen(be, isOpen) {
    if (!be) return
    be.persistentData.putInt("pfShopIsOpen", isOpen ? 1 : 0)
    // persistentData 只在区块标脏后才会写盘，不标脏跨重启/区块卸载会丢开店状态
    be.setChanged()
    if (global.pfShopDisplay) {
        global.pfShopDisplay.pfDisplayUpdate(be.getLevel(), be)
    }
}

function pfShopGetTickCounter(be) {
    return (be.persistentData.getInt("pfShopTickCounter") | 0)
}

function pfShopSetTickCounter(be, n) {
    be.persistentData.putInt("pfShopTickCounter", n | 0)
}

function pfShopGetPlayerUuid(be) {
    return "" + be.persistentData.getString("pfShopPlayerUuid")
}

function pfShopSetPlayerUuid(be, uuid) {
    be.persistentData.putString("pfShopPlayerUuid", "" + (uuid || ""))
}

function pfShopGetBase(be) {
    return {
        x: (be.persistentData.getInt("pfShopBaseX") | 0),
        y: (be.persistentData.getInt("pfShopBaseY") | 0),
        z: (be.persistentData.getInt("pfShopBaseZ") | 0)
    }
}

function pfShopSetBase(be, x, y, z) {
    be.persistentData.putInt("pfShopBaseX", x | 0)
    be.persistentData.putInt("pfShopBaseY", y | 0)
    be.persistentData.putInt("pfShopBaseZ", z | 0)
}

function pfShopGetSpawnedUuids(be) {
    let s = "" + be.persistentData.getString("pfShopSpawnedUuids")
    if (!s) return []
    let arr = s.split(",")
    let out = []
    for (let i = 0; i < arr.length; i++) {
        if (arr[i] && arr[i].length > 0) out.push(arr[i])
    }
    return out
}

function pfShopSetSpawnedUuids(be, arr) {
    be.persistentData.putString("pfShopSpawnedUuids", (arr || []).join(","))
    be.setChanged()
}

function pfShopGetBedList(be) {
    return "" + be.persistentData.getString("pfShopBedList")
}

function pfShopGetBedCount(be) {
    return be ? (be.persistentData.getInt("pfShopBedCount") | 0) : 0
}

function pfShopSetBedList(be, bedListStr) {
    be.persistentData.putString("pfShopBedList", bedListStr || "")
    let beds = global.pfBedManager ? global.pfBedManager.pfParseBeds(bedListStr || "") : []
    be.persistentData.putInt("pfShopBedCount", beds.length)
    be.setChanged()
}

function pfShopRefreshBeds(level, baseX, baseY, baseZ) {
    let be = pfShopGetBE(level, baseX, baseY, baseZ)
    if (!be) return []
    let table = global.pfShopRegion.create(level, [baseX, baseY, baseZ])
    let previous = pfShopGetBedList(be)
    let ids = pfShopGetSpawnedUuids(be)
    table.beds = global.pfBedManager.pfParseBeds(previous).filter(b => b.used && ids.indexOf(b.ownerUuid) >= 0)
    let beds = global.pfShopRegion.refresh(table)
    let updated = global.pfBedManager.pfSerializeBeds(beds)
    if (previous !== updated) pfShopSetBedList(be, updated)
    return beds
}

function pfShopReserveBed(level, baseX, baseY, baseZ, bedKey, ownerUuid) {
    let be = pfShopGetBE(level, baseX, baseY, baseZ)
    if (!be || !global.pfBedManager) return null
    let beds = global.pfBedManager.pfParseBeds(pfShopGetBedList(be))
    for (let i = 0; i < beds.length; i++) {
        if (global.pfBedManager.pfBedKey(beds[i]) !== bedKey) continue
        if (beds[i].used) return null
        // 床位表可能在关店时被清空，而正在服务中的实体仍然存在。
        // 锁床前再次检查世界实体，防止新顾客与旧顾客重叠上床。
        if (global.pfBedManager.pfIsBedOccupied(level, beds[i], null)) return null
        beds[i].used = true
        beds[i].ownerUuid = "" + ownerUuid
        pfShopSetBedList(be, global.pfBedManager.pfSerializeBeds(beds))
        return beds[i]
    }
    return null
}

function pfShopReleaseBed(level, baseX, baseY, baseZ, bedKey, ownerUuid) {
    let be = pfShopGetBE(level, baseX, baseY, baseZ)
    if (!be || !global.pfBedManager) return false
    let beds = global.pfBedManager.pfParseBeds(pfShopGetBedList(be))
    for (let i = 0; i < beds.length; i++) {
        if (global.pfBedManager.pfBedKey(beds[i]) !== bedKey) continue
        if (beds[i].ownerUuid !== ("" + ownerUuid)) return false
        beds[i].used = false
        beds[i].ownerUuid = ""
        pfShopSetBedList(be, global.pfBedManager.pfSerializeBeds(beds))
        return true
    }
    return false
}

// 从店铺持久化床位表中移除已经被破坏的床。
// bedKey 使用床头坐标；即使床位当前没有占用者，也应删除失效条目。
function pfShopRemoveBedAt(level, baseX, baseY, baseZ, bedKey) {
    let be = pfShopGetBE(level, baseX, baseY, baseZ)
    if (!be || !global.pfBedManager) return false
    let beds = global.pfBedManager.pfParseBeds(pfShopGetBedList(be))
    let kept = []
    let removed = false
    for (let i = 0; i < beds.length; i++) {
        if (global.pfBedManager.pfBedKey(beds[i]) === bedKey) {
            removed = true
        } else {
            kept.push(beds[i])
        }
    }
    if (removed) {
        pfShopSetBedList(be, global.pfBedManager.pfSerializeBeds(kept))
        console.log("[PF-BED] 移除已破坏床位: " + bedKey)
    }
    return removed
}

function pfShopAddSpawnedUuid(be, uuid) {
    let arr = pfShopGetSpawnedUuids(be)
    if (arr.indexOf("" + uuid) >= 0) return
    arr.push("" + uuid)
    pfShopSetSpawnedUuids(be, arr)
}

// 通过寻路方块坐标取 BE 并判断是否开店（提供给 voucher/boss 等模块）
function pfShopIsOpenAt(level, baseX, baseY, baseZ) {
    let be = pfShopGetBE(level, baseX, baseY, baseZ)
    if (!be) return false
    return pfShopGetIsOpen(be)
}

// 通过寻路方块坐标取 BE 并追加生成的顾客 uuid（提供给 voucher/boss 等模块）
function pfShopAddSpawnedAt(level, baseX, baseY, baseZ, uuid) {
    let be = pfShopGetBE(level, baseX, baseY, baseZ)
    if (!be) return false
    if (!pfShopGetIsOpen(be)) return false
    pfShopAddSpawnedUuid(be, uuid)
    return true
}

/**
 * 检查当前是否为白天
 */
function pfIsDaytime(level) {
    let dayTime = level.getDayTime() % 24000
    return dayTime >= 0 && dayTime < PF_DAY_END
}

// 取维度干净 ID（兼容 ResourceKey[minecraft:dimension / ns:path] 格式）
function pfDimId(level) {
    let d = '' + level.getDimension()
    let s = d.indexOf(' / ')
    if (s >= 0) {
        d = d.substring(s + 3)
        if (d.charAt(d.length - 1) === ']') d = d.substring(0, d.length - 1)
    }
    return d
}

// 是否旧地狱维度（fixed_time 恒夜，开店无视昼夜、不自动关店）
function pfIsOldHell(level) {
    return pfDimId(level) === PF_OLD_HELL_DIM
}

// 营业期间和单独召唤共用登记表，重新开店不能覆盖已预订的床。
function pfOpenShop(player, level, baseX, baseY, baseZ) {
    let be = pfShopGetBE(level, baseX, baseY, baseZ)
    if (!be) {
        console.log("[PF-SHOP] 开店失败：找不到寻路方块实体 at (" + baseX + "," + baseY + "," + baseZ + ")")
        if (player) player.tell("§c开店失败：寻路方块异常")
        return
    }
    pfShopSetIsOpen(be, true)
    pfShopSetTickCounter(be, 0)
    pfShopSetPlayerUuid(be, "" + player.getUuid())
    pfShopSetBase(be, baseX, baseY, baseZ)
    let shopBeds = pfShopRefreshBeds(level, baseX, baseY, baseZ)
    if (global.pfBedManager && global.pfBedManager.pfHighlightBeds) {
        global.pfBedManager.pfHighlightBeds(level, shopBeds)
    }

    player.tell("§a☀ 开店成功！每5秒将判定是否有顾客光临")
    player.tell("§b有效床位数量：§e" + shopBeds.length + "§b 张")
    player.tell("§7日落后将自动关店，也可再次右键手动关店")
    console.log("[PF-SHOP] 开店 player=" + player.getName().getString() +
        " base=(" + baseX + "," + baseY + "," + baseZ + ")")
}

/**
 * 关店：清除本店全部登记顾客；可由 BE 或 baseX/Y/Z 触发
 * 调用形式：
 *   pfCloseShop(level, beOrUndefined, reason)
 *   pfCloseShop(level, {x,y,z}, reason)
 *   pfCloseShop(level, reason)        // 旧签名兼容（无 BE 上下文则跳过）
 */
function pfCloseShop(level, beOrPosOrReason, reasonMaybe) {
    let be = null
    let reason = ""
    if (typeof beOrPosOrReason === "string") {
        // 旧签名 pfCloseShop(level, reason) - 无方块上下文，无法找到具体 BE，跳过实体清理
        reason = beOrPosOrReason
        console.log("[PF-SHOP] 关店调用缺少方块上下文，跳过统一清理。reason=" + reason)
        return
    } else if (beOrPosOrReason && typeof beOrPosOrReason.persistentData !== "undefined") {
        be = beOrPosOrReason
        reason = reasonMaybe || ""
    } else if (beOrPosOrReason && typeof beOrPosOrReason.x !== "undefined") {
        be = pfShopGetBE(level, beOrPosOrReason.x, beOrPosOrReason.y, beOrPosOrReason.z)
        reason = reasonMaybe || ""
    }
    if (!be) {
        console.log("[PF-SHOP] 关店失败：未取到方块实体")
        return
    }

    pfShopSetIsOpen(be, false)
    let removedCount = global.pfLive.close(level, be)
    be.persistentData.putString('pfSpawnIssue', '')
    pfShopSetSpawnedUuids(be, [])
    pfShopSetBedList(be, "")
    pfShopSetTickCounter(be, 0)

    let playerUuid = pfShopGetPlayerUuid(be)
    if (playerUuid) {
        try {
            let p = level.getPlayerByUUID(playerUuid)
            if (p) p.tell(reason + " §7清除了 " + removedCount + " 位顾客")
        } catch (e) {}
    }
    console.log("[PF-SHOP] 关店: " + reason + ", 清除" + removedCount + "个实体")
}

function pfShopHasRareOnRoute(level, be, rareId) {
    let base = pfShopGetBase(be)
    let entities = level.getEntities()
    for (let i = 0; i < entities.size(); i++) {
        let ent = entities.get(i)
        if (!ent.isAlive()) continue
        let pd = ent.persistentData
        if (("" + pd.getString("pfRareId")) !== rareId) continue
        if ((pd.getInt("pfShopBaseX") | 0) === base.x &&
            (pd.getInt("pfShopBaseY") | 0) === base.y &&
            (pd.getInt("pfShopBaseZ") | 0) === base.z) return true
    }
    return false
}

/**
 * 在本店路径起点生成一位稀客（自然生成与茶水召唤共用）
 * @returns 生成的实体，失败返回 null
 */
function pfShopSpawnRare(level, be, rareDef, player, manual) {
    let base = pfShopGetBase(be)
    console.log("[PF-SHOP] ★稀客光临: " + rareDef.name + "(" + rareDef.id + "), 模型: " + rareDef.model + ", 维度: " + level.getDimension())
    try {
        let walker = global.pfEntitySpawner.pfSpawnWalker(
            level, base.x, base.y, base.z,
            player, rareDef.model, null, !manual, '', rareDef
        )
        if (!walker) return null
        // 稀客不参与种族评价系统（与 Boss 一致，置空类别）
        walker.persistentData.putString('pfCustomerCategory', '')
        // 读取本方块已存储的该稀客好感度，作为本次服务的快照（结算掉落档位按“更新前好感度”判定）
        let affection = global.pfRareAffection.pfGetBeAffection(be, rareDef.id)
        walker.persistentData.putInt('pfRareAffSnapshot', affection)
        // 头顶名牌：上一行爱心（好感度），下一行 ★稀客 + 名字
        global.pfRareAffection.pfApplyRareNameTag(walker, rareDef, affection)
        if (player) {
            let hearts = global.pfCustomerTypes.pfRareHeartsText(affection)
            player.tell('§d★ 稀客 §e' + rareDef.name + ' §d光临了本店！' + hearts + ' §7好感度 ' + affection)
            player.tell('§7需求是普通顾客的 §e1.5 §7倍，好好招待可提升好感度！')
        }
        return walker
    } catch (e) {
        console.log("[PF-SHOP] 生成稀客失败: " + e)
        return null
    }
}

/**
 * 开店tick处理 - 由 pfMain 每 tick 调用，传入触发方块的 BE
 * 计数器满 PF_SPAWN_INTERVAL 即判定一次
 */
function pfShopTick(level, entity) {
    if (!entity) return
    let be = entity
    if (!pfShopGetIsOpen(be)) return

    // 累计计数（持久化），不依赖 server.getTickCount() 差值
    let counter = pfShopGetTickCounter(be) + 1
    if (counter < PF_SPAWN_INTERVAL) {
        pfShopSetTickCounter(be, counter)
        return
    }
    pfShopSetTickCounter(be, 0)

    // 判定1: 是否为晚上（旧地狱维度 fixed_time 恒夜，无视昼夜、不自动关店）
    if (!pfIsOldHell(level) && !pfIsDaytime(level)) {
        pfCloseShop(level, be, "天黑了，自动关店！")
        return
    }

    // 取开店玩家
    let playerUuid = pfShopGetPlayerUuid(be)
    let player = null
    if (playerUuid) {
        try { player = level.getPlayerByUUID(playerUuid) } catch (e) { player = null }
    }

    // 判定2: 满床时暂停生成。
    let base = pfShopGetBase(be)
    let beds = pfShopRefreshBeds(level, base.x, base.y, base.z)
    if (!beds.some(b => !b.used)) return

    // 判定3: 稀客判定（默认 10% 概率，可配置）：命中则生成当前维度稀客池中的一位，否则走普通顾客抽取
    let rareDef = global.pfCustomerTypes.pfTryRollRare(level)

    if (rareDef) {
        // 已在本店路径上的稀客不重复生成（茶水召唤与自然生成共用此约束）
        if (pfShopHasRareOnRoute(level, be, rareDef.id)) return
        pfShopSpawnRare(level, be, rareDef, player)
        return
    }

    // 普通顾客抽取（按店铺所在维度过滤可生成类别）
    let result = global.pfCustomerTypes.pfRollCustomer(player, level)
    if (result === null) return

    console.log("[PF-SHOP] 抽中顾客类别: " + result.name + "(" + result.category + "), 模型: " + result.model + ", 维度: " + level.getDimension())

    try {
        let walker = global.pfEntitySpawner.pfSpawnWalker(
            level, base.x, base.y, base.z,
            player, result.model, null, true, result.category
        )
        if (!walker) return
        walker.persistentData.putString('pfCustomerCategory', result.category)
        // 头顶名牌：显示种族名
        walker.setCustomName(Text.of(result.name || '顾客'))
        walker.setCustomNameVisible(true)
        // 自动开店不再发送“××类顾客来了！”，只保留 pfSpawnWalker 内部的顾客话语广播
    } catch (e) {
        console.log("[PF-SHOP] 生成顾客失败: " + e)
    }
}

// 导出到全局
global.pfShopManager = {
    pfIsDaytime: pfIsDaytime,
    pfIsOldHell: pfIsOldHell,
    pfOpenShop: pfOpenShop,
    pfCloseShop: pfCloseShop,
    pfShopTick: pfShopTick,
    // 持久化访问 API（提供给 voucher/boss 等模块使用）
    pfShopIsOpenAt: pfShopIsOpenAt,
    pfShopAddSpawnedAt: pfShopAddSpawnedAt,
    pfShopGetIsOpen: pfShopGetIsOpen,
    pfShopAnchor: pfShopAnchor,
    pfShopAddSpawnedUuid: pfShopAddSpawnedUuid,
    pfShopGetBE: pfShopGetBE,
    pfShopGetBedList: pfShopGetBedList,
    pfShopGetSpawnedUuids: pfShopGetSpawnedUuids,
    pfShopSetSpawnedUuids: pfShopSetSpawnedUuids,
    pfShopGetBedCount: pfShopGetBedCount,
    pfShopSetBedList: pfShopSetBedList,
    pfShopRefreshBeds: pfShopRefreshBeds,
    pfShopReserveBed: pfShopReserveBed,
    pfShopReleaseBed: pfShopReleaseBed,
    pfShopRemoveBedAt: pfShopRemoveBedAt,
    // 稀客（茶水召唤使用）
    pfDimId: pfDimId,
    pfShopGetBase: pfShopGetBase,
    pfShopSetBase: pfShopSetBase,
    pfShopHasRareOnRoute: pfShopHasRareOnRoute,
    pfShopSpawnRare: pfShopSpawnRare
}

console.log("[PF-SHOP] 开店管理模块已加载")

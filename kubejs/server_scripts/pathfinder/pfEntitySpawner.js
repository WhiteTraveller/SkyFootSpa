// priority: 10
// ============================================================
// 实体生成模块
// 生成女仆实体并初始化数据
// ============================================================

// 生成寻路实体
// customerCategory: 可选，顾客种族key（用于需求范围配置）
// rareDef: 可选，稀客定义（global.pfCustomerTypes.PF_RARE_BY_DIMENSION 池内对象），应用稀客需求倍率并写入 pfRareId
function pfSpawnIssue(be, player, silent, why) {
    let last = '' + be.persistentData.getString('pfSpawnIssue')
    if (player && (!silent || last !== why)) {
        player.tell(why ? '§c[足道屿] ' + why + '，未生成顾客。' : '§a[足道屿] 通道恢复，继续营业。')
    }
    be.persistentData.putString('pfSpawnIssue', why)
    return null
}

function pfSpawnWalker(level, baseX, baseY, baseZ, player, modelOverride, bossDef, silent, customerCategory, rareDef) {
    let shop = global.pfShopManager
    let be = shop.pfShopGetBE(level, baseX, baseY, baseZ)
    if (!be || !shop.pfShopAnchor(be)) return null
    let base = [baseX, baseY, baseZ]
    shop.pfShopSetBase(be, baseX, baseY, baseZ)
    let beds = silent ? global.pfBedManager.pfParseBeds(shop.pfShopGetBedList(be))
        : shop.pfShopRefreshBeds(level, baseX, baseY, baseZ)
    let bed = null
    for (let i = 0; i < beds.length; i++) {
        if (!beds[i].used) { bed = beds[i]; break }
    }
    if (!bed) return pfSpawnIssue(be, player, silent, '无空床')
    let route = global.pfNavigation.route(bed, base)
    let end = route[5].pos
    if (level.getBlock(end.x, end.y, end.z).id != 'minecraft:yellow_carpet') {
        return pfSpawnIssue(be, player, silent, '销毁器位置缺少黄色地毯')
    }
    let walker = level.createEntity(global.pfConstants.PF_ENTITY_TYPE)
    // 随机选择模型
    let randomModel = modelOverride || (global.getRandomMaidModel ? global.getRandomMaidModel() : "touhou_little_maid:hakurei_reimu")
    console.log("[PF] 生成女仆，随机模型: " + randomModel)
    
    // 设置NBT
    walker.mergeNbt({
        NoAI: 0, Invulnerable: 1, PersistenceRequired: 1, NoGravity: 0,
        DeathLootTable: 'entities/empty', ModelId: randomModel
    })
    walker.setNoAi(false)
    let why = global.pfNavigation.entry(level, walker, route, base)
    if (why) return pfSpawnIssue(be, player, silent, why)
    let spawnX = walker.getX()
    let spawnZ = walker.getZ()
    let uuid = '' + walker.getUuid()
    let key = global.pfBedManager.pfBedKey(bed)
    let data = global.pfEntityData
    walker.setMainHandItem(Item.of(global.pfConstants.SYNC_ITEM_ID, { pfPhase: 2 }))
    data.pfSetPhase(walker, 2)
    data.pfSetBedInfo(walker, bed)
    walker.persistentData.putString('pfBedOwnerUuid', uuid)
    walker.persistentData.putInt('pfNativeCustomer', 1)
    walker.persistentData.putInt('pfNavStage', 0)
    walker.persistentData.putInt('pfExitTicks', -1)

    // 把寻路方块坐标 + 开店玩家 UUID 持久化到实体本身，
    // 用于跨重启后从实体反查触发店铺与玩家上下文
    walker.persistentData.putInt("pfShopBaseX", baseX | 0)
    walker.persistentData.putInt("pfShopBaseY", baseY | 0)
    walker.persistentData.putInt("pfShopBaseZ", baseZ | 0)
    if (player) {
        walker.persistentData.putString("pfSpawnerPlayerUuid", "" + player.getUuid())
    }
    
    // 生成需求清单：Boss 按注册的每部位范围随机，普通顾客按种族配置的范围随机
    let demandList
    if (bossDef && bossDef.demandRanges) {
        demandList = {}
        for (let i = 0; i < global.pfConstants.PF_DEMAND_TYPES.length; i++) {
            let type = global.pfConstants.PF_DEMAND_TYPES[i]
            let range = bossDef.demandRanges[type] || [6, 12]
            let min = range[0] | 0
            let max = range[1] | 0
            if (max < min) max = min
            demandList[type] = min + Math.floor(Math.random() * (max - min + 1))
        }
        console.log("[PF-BOSS] 需求范围随机: " + JSON.stringify(demandList))
    } else {
        demandList = global.pfEntityData.pfGenerateDemandList(customerCategory)
    }
    // 稀客需求倍率：每部位次数 × PF_RARE_DEMAND_MULTIPLIER（默认 1.5，四舍五入取整）
    if (rareDef) {
        let mul = global.pfCustomerTypes.PF_RARE_DEMAND_MULTIPLIER || 1
        for (let key in demandList) {
            demandList[key] = Math.round(demandList[key] * mul)
        }
        console.log("[PF-RARE] 稀客需求倍率x" + mul + " 应用后: " + JSON.stringify(demandList))
    }
    console.log("[PF-DATA] 生成需求清单: " + JSON.stringify(demandList))
    // 检查玩家是否设置了跳过泡脚
    let skipSoak = false
    if (player && global.pfGetSetting) {
        skipSoak = global.pfGetSetting(player, 'pfSkipSoak') === 1
    }
    if (skipSoak) {
        console.log("[PF-DATA] 玩家设置跳过泡脚，直接标记pfSoakDone=1")
    }
    global.pfNbtSync.pfSyncDemandList(walker, demandList, skipSoak)
    
    // Boss 标识写入 persistentData（供满意度倍率查询）
    if (bossDef && bossDef.id) {
        walker.persistentData.putString('pfBossId', bossDef.id)
        // 面板静态字段同步到手持物品NBT，供客户端脚部UI顶部Boss面板读取
        global.pfNbtSync.pfSyncBossInfo(walker, bossDef.id, bossDef.satisfactionMultiplier, bossDef.satisfactionTarget)
        console.log("[PF-BOSS] 实体标记 pfBossId=" + bossDef.id)
    }
    
    // 稀客标识写入 persistentData（供后续查询/奖励扩展）
    if (rareDef && rareDef.id) {
        walker.persistentData.putString('pfRareId', rareDef.id)
        console.log("[PF-RARE] 实体标记 pfRareId=" + rareDef.id)
    }
    
    // 验证存储结果
    let verifyItem = walker.getMainHandItem()
    if (verifyItem && verifyItem.id === global.pfConstants.SYNC_ITEM_ID) {
        console.log("[PF-DATA] 存储验证 - 脚背=" + verifyItem.nbt.getInt('pfDemandJiaobei') +
            ", 脚掌=" + verifyItem.nbt.getInt('pfDemandJiaozhang') +
            ", 脚后跟=" + verifyItem.nbt.getInt('pfDemandJiaogen') +
            ", 脚趾=" + verifyItem.nbt.getInt('pfDemandJiaozhi') +
            ", 脚心=" + verifyItem.nbt.getInt('pfDemandJiaoxin'))
    } else {
        return pfSpawnIssue(be, player, silent, '需求同步物品初始化失败')
    }
    
    if (!shop.pfShopReserveBed(level, baseX, baseY, baseZ, key, uuid)) {
        return pfSpawnIssue(be, player, silent, '床位已变化')
    }
    let registered = false
    try {
        walker.spawn()
        if (!level.getEntity(walker.getUuid())) return pfSpawnIssue(be, player, silent, '实体加入世界失败')
        shop.pfShopAddSpawnedUuid(be, uuid)
        registered = true
    } finally {
        if (!registered) {
            shop.pfShopReleaseBed(level, baseX, baseY, baseZ, key, uuid)
            if (walker.isAlive()) walker.discard()
        }
    }
    if (silent && be.persistentData.getString('pfSpawnIssue')) pfSpawnIssue(be, player, true, '')
    console.log('[PF-LIVE] 预订 ' + key + ' uuid=' + uuid)
    level.spawnParticles("minecraft:poof", false, spawnX, baseY + 1, spawnZ, 0.5, 1, 0.5, 50, 0)
    // 自动开店场景传 silent=true，跳过状态栏提示，只保留顾客话语广播
    if (!silent) {
        player.setStatusMessage('§a顾客已出发，床头 ' + key)
    }

    // 顾客生成后向 100 格内玩家广播话语
    try {
        let lines = [
            "今天天气不错，我来看看。",
            "这家店看起来蛮不错的，好期待~",
            "听说这家洗脚店的手艺很棒呢。",
            "走了一天的路，正好脚酸。",
            "嗯哼，老板看起来很专业。",
            "希望能有舒服的服务。",
            "终于有一家像样的店了。",
            "这家店人气挺旺的呀。",
            "诶，这里就是传说中的洗脚名店？",
            "我可是慕名而来哦~"
        ]
        let line = lines[Math.floor(Math.random() * lines.length)]
        let msg = "§e顾客：§f" + line
        let cx = baseX + 0.5
        let cy = baseY + 0.5
        let cz = baseZ + 0.5
        let players = level.getPlayers()
        let radius = 100
        let radiusSq = radius * radius
        for (let i = 0; i < players.size(); i++) {
            let p = players.get(i)
            let dx = p.x - cx
            let dy = p.y - cy
            let dz = p.z - cz
            if (dx * dx + dy * dy + dz * dz <= radiusSq) {
                p.tell(msg)
            }
        }
    } catch (e) { console.log("[PF-SPAWN] 顾客话语广播失败: " + e) }

    return walker
}

// 导出到全局
global.pfEntitySpawner = {
    pfSpawnWalker: pfSpawnWalker
}

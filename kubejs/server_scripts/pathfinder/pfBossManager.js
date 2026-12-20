// priority: 9
// ============================================================
// Boss 顾客管理模块 (服务端)
// ------------------------------------------------------------
// 入口：pfBlockHandler.js 在检测到玩家手持 boss triggerItem 时，
// 调用 pfSpawnBossOnRoute 生成单个 boss 顾客。
// Boss 触发不会改变 pfShopState.isOpen 状态；
// 生成器统一登记 Boss，营业时随关店清理。
// ============================================================

function pfSpawnBossOnRoute(player, level, baseX, baseY, baseZ, bossDef) {
    if (!bossDef) return
    try {
        // 走 pfEntitySpawner 主流程，通过 bossDef 参数走 boss 分支
        // （需求范围随机 + pfBossId 写入 persistentData）
        let walker = global.pfEntitySpawner.pfSpawnWalker(
            level, baseX, baseY, baseZ, player, bossDef.model, bossDef
        )
        if (!walker) return null

        // Boss 不参与常规顾客类别评价系统（pfShouldWakeUp 里根据 category 判断）
        walker.persistentData.putString('pfCustomerCategory', '')
        // 头顶名牌：显示 Boss 名
        walker.setCustomName(Text.of(bossDef.name || '顾客'))
        walker.setCustomNameVisible(true)

        // 提示玩家
        player.tell('§4⚡⚡⚡ ' + bossDef.name + ' §4来了！')
        if (bossDef.hint && bossDef.hint.length > 0) {
            player.tell(bossDef.hint)
        }
        player.tell('§7满意度倍率 §ex' + bossDef.satisfactionMultiplier.toFixed(2) +
            ' §7| 目标 §e' + bossDef.satisfactionTarget + '% §7| 限时 §e' + bossDef.time + 's')

        // 红色粒子特效
        level.spawnParticles("minecraft:flame", false, baseX + 0.5, baseY + 1.2, baseZ + 0.5, 0.8, 1.5, 0.8, 80, 0)

        console.log("[BOSS] 生成 boss=" + bossDef.id +
            ", 玩家=" + player.getName().getString() +
            ", uuid=" + walker.getUuid())
        return walker
    } catch (e) {
        console.log("[BOSS] 生成失败: " + e)
        player.tell('§c[Boss] 召唤失败：' + e)
    }
}

// 召唤者可能已换维度。按全服在线列表查找，离线时沿用原来的操作者兜底。
const PF_BOSS_UUID = Java.loadClass('java.util.UUID')
function pfBossFindPlayer(ent, level) {
    let players = level.getServer().getPlayerList()
    let spawnerUuid = '' + ent.persistentData.getString('pfSpawnerPlayerUuid')
    let spawner = spawnerUuid ? players.getPlayer(PF_BOSS_UUID.fromString(spawnerUuid)) : null
    if (spawner) return spawner
    let item = ent.getMainHandItem()
    if (item && item.id === global.pfConstants.SYNC_ITEM_ID && item.nbt) {
        let actionUuid = '' + item.nbt.getString('pfActionPlayerUuid')
        if (actionUuid) return players.getPlayer(PF_BOSS_UUID.fromString(actionUuid))
    }
    return null
}

// 挑战成功或已退过券时记录为空。清场、拆床、离店和实体移除事件可重复进入。
function pfRefundTicket(ent, level, reason) {
    let pd = ent.persistentData
    let ticket = '' + pd.getString('pfBossPendingTicket')
    if (!ticket) return
    let target = pfBossFindPlayer(ent, level)
    pd.putString('pfBossPendingTicket', '')
    try {
        if (target) {
            target.give(Item.of(ticket))
        } else {
            // 使用实体所在维度，避免旧地狱的邀请函掉在主世界。
            let cmd = 'execute in ' + global.pfShopManager.pfDimId(level) + ' run summon item ' +
                ent.x + ' ' + (ent.y + 1) + ' ' + ent.z + ' {Item:{id:"' + ticket + '",Count:1b}}'
            if (!level.getServer().runCommandSilent(cmd)) throw Error('邀请函掉落失败')
        }
    } catch (e) {
        pd.putString('pfBossPendingTicket', ticket)
        console.log('[BOSS] 返券失败 uuid=' + ent.getUuid() + ' ' + e)
        return
    }
    console.log('[BOSS] 已返还邀请函 uuid=' + ent.getUuid() + ' item=' + ticket + ' reason=' + reason)
    if (target) target.tell('§e[Boss] ' + reason + '，邀请函已返还。')
}

// Boss 挑战失败：自动下床（不结算、不发奖励），返还召唤券并提示。
// reason: 'timeout'（倒计时归零）| 'satisfaction'（需求清零但满意度未达标）
// 由 pfProcessSleeping（超时）与 pfShouldWakeUp（满意度未达标）调用；pfBossFailed 防重复处理。
function pfBossFail(ent, level, reason) {
    if (!ent || !ent.isAlive()) return
    if ((ent.persistentData.getInt('pfBossFailed') | 0) === 1) return
    ent.persistentData.putInt('pfBossFailed', 1)

    let bossId = '' + ent.persistentData.getString('pfBossId')
    console.log('[BOSS] 挑战失败 uuid=' + ent.getUuid() + ' boss=' + bossId + ' reason=' + reason)

    // 下床：与羽毛送客一致，从右门离店，不结算
    global.pfSleepManager.pfWakeUp(ent, level)

    let bossDef = global.bossRegister && global.bossRegister.byId ? global.bossRegister.byId[bossId] : null
    let reasonText = reason === 'timeout' ? '时间耗尽' : '满意度未达标'
    let message = '§c' + (bossDef ? bossDef.name : 'Boss') + ' §c挑战失败（' + reasonText + '）'
    if (ent.persistentData.getString('pfBossPendingTicket')) {
        pfRefundTicket(ent, level, message)
    } else {
        let target = pfBossFindPlayer(ent, level)
        if (target) target.tell(message)
    }
    try {
        level.spawnParticles('minecraft:angry_villager', false, ent.x, ent.y + 1, ent.z, 0.6, 0.8, 0.6, 20, 0.05)
    } catch (e) {}
}

// Boss 考核成就：挑战成功时授予对应自定义进度（kubejs/data/marguerite/advancements/boss_challenge/）。
// 进度为 minecraft:impossible 触发器，只能由命令授予；until 连带父级 root 一起授予（各 boss 为叶子，不会误发子级）。
// 授予对象为完成考核的玩家（pfActionPlayerUuid）；未配置对应成就文件的 boss 命令会静默失败并记日志。
function pfBossGrantAdvancement(level, bossId, player) {
    if (!bossId || !player) return
    let advId = 'marguerite:boss_challenge/' + bossId
    let name = player.getName().getString()
    try {
        level.getServer().runCommandSilent('advancement grant ' + name + ' until ' + advId)
        console.log('[BOSS] 考核成就授予 ' + advId + ' → ' + name)
    } catch (e) {
        console.log('[BOSS] 考核成就授予失败 ' + advId + ': ' + e)
    }
}

// ===== 导出到全局 =====
global.pfBossManager = {
    pfSpawnBossOnRoute: pfSpawnBossOnRoute,
    pfRefundTicket: pfRefundTicket,
    pfBossFail: pfBossFail,
    pfBossGrantAdvancement: pfBossGrantAdvancement
}

console.log("[BOSS-MGR] Boss 管理模块已加载")

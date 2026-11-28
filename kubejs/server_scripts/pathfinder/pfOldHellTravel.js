// ============================================================
// 旧地狱往返传送模块
// ------------------------------------------------------------
// 入口：
//   · global.pfOldHellTravel.pfUnlock(player, level, blockPos)
//     —— pfBlockHandler.js：手持地狱通行证右键寻路方块时调用
//   · global.pfOldHellTravel.pfTravel(player, level, be, dim, x, y, z)
//     —— pfConfigUiHandler.js：配置界面「进入旧地狱/返回主世界」按钮
// 数据（全部持久化在寻路方块 BE persistentData）：
//   pfHellPass   (int 0/1)   主世界方块是否已用通行证解锁
//   pfHomeX/Y/Z  (double)    解锁时玩家站位（仅主世界方块），返回落点
//   pfLinkDim    (string)    对侧寻路方块维度
//   pfLinkX/Y/Z  (int)       对侧寻路方块坐标
// 规则：
//   · 主世界 → 旧地狱：需 pfHellPass=1。首次传送把玩家送到 (x, 80, z)
//     东侧一格，再放置 old_hell 结构，使结构内寻路方块（偏移 79,11,71）
//     恰好落在 (x, 80, z)——x/z 与主世界方块一致，y=80 与 /oldhell 命令
//     一致；随后双方块互写 pfLink*。已绑定则直接传送，绝不重复放置结构。
//   · 旧地狱 → 主世界：按 pfLink* 返回解锁时站位；未绑定时按同一 x/z 列
//     扫描主世界寻路方块补绑定（兼容手动放置的旧地狱建筑）。
// ============================================================

let PF_OH_BLOCKPOS = Java.loadClass('net.minecraft.core.BlockPos')
let PF_OH_RESLOC = Java.loadClass('net.minecraft.resources.ResourceLocation')

let PF_OH_OLD_HELL = 'marguerite:old_hell'
let PF_OH_OVERWORLD = 'minecraft:overworld'
let PF_OH_TP_Y = 80                    // 与 old_hell_tp.js 的 /oldhell 命令一致
let PF_OH_STRUCT_ID = 'marguerite:old_hell'
// old_hell.nbt（100×67×100）内寻路方块偏移，解析结构 NBT 实测
let PF_OH_PF_OFFSET_X = 79
let PF_OH_PF_OFFSET_Y = 11
let PF_OH_PF_OFFSET_Z = 71
let PF_OH_SIZE_X = 100
let PF_OH_SIZE_Z = 100
// 玩家落点：寻路方块东侧一格（结构内该处脚下石头、身上两格空气）
let PF_OH_STAND_DX = 1.5
let PF_OH_STAND_DZ = 0.5

function pfOhGetLevel(player, dimId) {
    try {
        return player.server.getLevel(new PF_OH_RESLOC(dimId))
    } catch (e) {
        console.log('[PF-OLD-HELL] 获取维度失败 ' + dimId + ': ' + e)
        return null
    }
}

function pfOhReadLink(be) {
    let dim = '' + be.persistentData.getString('pfLinkDim')
    if (!dim || dim.length === 0) return null
    return {
        dim: dim,
        x: be.persistentData.getInt('pfLinkX') | 0,
        y: be.persistentData.getInt('pfLinkY') | 0,
        z: be.persistentData.getInt('pfLinkZ') | 0
    }
}

function pfOhWriteLink(be, dim, x, y, z) {
    be.persistentData.putString('pfLinkDim', dim)
    be.persistentData.putInt('pfLinkX', x | 0)
    be.persistentData.putInt('pfLinkY', y | 0)
    be.persistentData.putInt('pfLinkZ', z | 0)
    // persistentData 只在区块被标脏后才会写盘；跨维度传送会卸载区块，不标脏数据即丢
    be.setChanged()
}

// 跨维度传送（execute in 切维度，runCommandSilent 默认主世界上下文）
function pfOhTp(player, dimId, x, y, z) {
    let cmd = 'execute in ' + dimId + ' run tp ' + player.username + ' ' + x + ' ' + y + ' ' + z
    let result = player.server.runCommandSilent(cmd)
    return result > 0
}

// 返回主世界落点：优先解锁时记录的站位，否则站在主世界寻路方块顶上
function pfOhHomePos(owBe, link) {
    if (owBe && owBe.persistentData.contains('pfHomeX')) {
        return {
            x: owBe.persistentData.getDouble('pfHomeX'),
            y: owBe.persistentData.getDouble('pfHomeY'),
            z: owBe.persistentData.getDouble('pfHomeZ')
        }
    }
    return { x: link.x + 0.5, y: link.y + 1, z: link.z + 0.5 }
}

// 强制加载结构覆盖的区块（跨维度刚传送时区块未必就绪，place template 不落空）
function pfOhLoadChunks(level, ox, oz) {
    let cx0 = ox >> 4
    let cx1 = (ox + PF_OH_SIZE_X - 1) >> 4
    let cz0 = oz >> 4
    let cz1 = (oz + PF_OH_SIZE_Z - 1) >> 4
    for (let cx = cx0; cx <= cx1; cx++) {
        for (let cz = cz0; cz <= cz1; cz++) {
            level.getChunk(cx, cz)
        }
    }
}

// ---------- 通行证解锁（pfBlockHandler 调用） ----------

function pfUnlock(player, level, blockPos) {
    let dim = global.pfShopManager.pfDimId(level)
    if (dim !== PF_OH_OVERWORLD) {
        player.tell('§c[地狱通行证] 只能在主世界的寻路触发器上使用')
        return
    }
    let be = global.pfShopManager.pfShopGetBE(level, blockPos.getX(), blockPos.getY(), blockPos.getZ())
    if (!be) {
        player.tell('§c[地狱通行证] 未找到寻路方块实体')
        return
    }
    if (be.persistentData.getInt('pfHellPass') === 1) {
        player.tell('§7[地狱通行证] 此寻路触发器已解锁，无需重复使用')
        return
    }
    if (!player.isCreative()) {
        player.getMainHandItem().shrink(1)
    }
    be.persistentData.putInt('pfHellPass', 1)
    // 记录解锁时玩家站位，作为从旧地狱返回的落点
    be.persistentData.putDouble('pfHomeX', player.x)
    be.persistentData.putDouble('pfHomeY', player.y)
    be.persistentData.putDouble('pfHomeZ', player.z)
    be.setChanged()
    player.tell('§6[地狱通行证] §a已解锁此寻路触发器的旧地狱传送！Shift 右键打开配置界面即可进入')
    console.log('[PF-OLD-HELL] 通行证解锁方块 dim=' + dim +
        ' pos=' + blockPos.getX() + ',' + blockPos.getY() + ',' + blockPos.getZ())
}

// ---------- 配置界面按钮入口 ----------

function pfTravel(player, level, be, dim, x, y, z) {
    if (dim === PF_OH_OVERWORLD) {
        pfGoOldHell(player, be, x, y, z)
    } else if (dim === PF_OH_OLD_HELL) {
        pfReturnOverworld(player, be, x, y, z)
    } else {
        player.tell('§c[旧地狱] 只能在主世界或旧地狱的寻路触发器上使用此按钮')
    }
}

// ---------- 主世界 → 旧地狱 ----------

function pfGoOldHell(player, be, x, y, z) {
    if (be.persistentData.getInt('pfHellPass') !== 1) {
        player.tell('§c[旧地狱] 此寻路触发器尚未解锁：手持§6地狱通行证§c右键此方块')
        return
    }
    let oldHell = pfOhGetLevel(player, PF_OH_OLD_HELL)
    if (!oldHell) {
        player.tell('§c[旧地狱] 维度未加载，请先 /reload 或重进世界')
        return
    }

    let link = pfOhReadLink(be)
    if (link) {
        // 已绑定：直接传送，绝不重复放置结构（避免覆盖玩家对建筑的改造）
        player.sendData('pathfinder_config_close_ui', {})
        if (!pfOhTp(player, link.dim, link.x + PF_OH_STAND_DX, link.y, link.z + PF_OH_STAND_DZ)) {
            player.tell('§c[旧地狱] 传送失败')
            return
        }
        player.tell('§6[旧地狱] §a已传送到旧地狱')
        return
    }

    // 首次：目标与主世界方块同 x/z，y 取 /oldhell 命令的 80
    let tx = x | 0
    let ty = PF_OH_TP_Y
    let tz = z | 0
    let targetId = '' + oldHell.getBlock(tx, ty, tz).id
    if (targetId !== 'kubejs:pathfinder_block') {
        // 先传送玩家，再放置结构（同一 tick 内完成，玩家不会窒息）
        player.sendData('pathfinder_config_close_ui', {})
        if (!pfOhTp(player, PF_OH_OLD_HELL, tx + PF_OH_STAND_DX, ty, tz + PF_OH_STAND_DZ)) {
            player.tell('§c[旧地狱] 传送失败：维度 marguerite:old_hell 可能未加载')
            return
        }
        let ox = tx - PF_OH_PF_OFFSET_X
        let oy = ty - PF_OH_PF_OFFSET_Y
        let oz = tz - PF_OH_PF_OFFSET_Z
        pfOhLoadChunks(oldHell, ox, oz)
        let cmd = 'execute in ' + PF_OH_OLD_HELL + ' run place template ' + PF_OH_STRUCT_ID + ' ' + ox + ' ' + oy + ' ' + oz
        console.log('[PF-OLD-HELL] 放置命令: ' + cmd)
        let result = player.server.runCommandSilent(cmd)
        if (result <= 0) {
            // 放置失败：送回主世界站位，避免玩家被石头包裹
            let home = pfOhHomePos(be, { x: x | 0, y: y | 0, z: z | 0 })
            pfOhTp(player, PF_OH_OVERWORLD, home.x, home.y, home.z)
            player.tell('§c[旧地狱] 建筑放置失败：结构模板 ' + PF_OH_STRUCT_ID + ' 可能未加载，请先 /reload 或重进世界')
            return
        }
    }

    // 双方块互记对侧坐标（结构自带的旧 pfShop* NBT 为关店状态，开店时会被 pfOpenShop 重置）
    let newBe = oldHell.getBlockEntity(new PF_OH_BLOCKPOS(tx | 0, ty | 0, tz | 0))
    if (!newBe) {
        player.tell('§c[旧地狱] 建筑已放置，但未找到寻路方块实体，请重试')
        return
    }
    pfOhWriteLink(be, PF_OH_OLD_HELL, tx, ty, tz)
    pfOhWriteLink(newBe, PF_OH_OVERWORLD, x, y, z)
    player.tell('§6[旧地狱] §a已生成旧地狱建筑并绑定往返坐标！')
    console.log('[PF-OLD-HELL] 首次创建并绑定 主世界(' + x + ',' + y + ',' + z + ') <-> 旧地狱(' + tx + ',' + ty + ',' + tz + ')')
}

// ---------- 旧地狱 → 主世界 ----------

function pfReturnOverworld(player, be, x, y, z) {
    let overworld = pfOhGetLevel(player, PF_OH_OVERWORLD)
    if (!overworld) {
        player.tell('§c[旧地狱] 主世界维度未加载')
        return
    }
    let link = pfOhReadLink(be)
    if (!link) {
        // 未绑定（如手动放置的建筑）：按同一 x/z 列扫描主世界寻路方块补绑定
        let foundY = null
        for (let sy = -64; sy <= 319; sy++) {
            if (('' + overworld.getBlock(x, sy, z).id) === 'kubejs:pathfinder_block') {
                foundY = sy
                break
            }
        }
        if (foundY === null) {
            player.tell('§c[旧地狱] 未找到对应的主世界寻路触发器（需与本方块同一 x/z）')
            return
        }
        link = { dim: PF_OH_OVERWORLD, x: x | 0, y: foundY | 0, z: z | 0 }
        pfOhWriteLink(be, PF_OH_OVERWORLD, link.x, link.y, link.z)
        let owBeScan = overworld.getBlockEntity(new PF_OH_BLOCKPOS(link.x | 0, link.y | 0, link.z | 0))
        if (owBeScan) {
            pfOhWriteLink(owBeScan, PF_OH_OLD_HELL, x, y, z)
        }
        console.log('[PF-OLD-HELL] 回程补绑定 旧地狱(' + x + ',' + y + ',' + z + ') <-> 主世界(' + link.x + ',' + link.y + ',' + link.z + ')')
    }
    let owBe = overworld.getBlockEntity(new PF_OH_BLOCKPOS(link.x | 0, link.y | 0, link.z | 0))
    let home = pfOhHomePos(owBe, link)
    player.sendData('pathfinder_config_close_ui', {})
    if (!pfOhTp(player, PF_OH_OVERWORLD, home.x, home.y, home.z)) {
        player.tell('§c[旧地狱] 传送失败')
        return
    }
    player.tell('§6[旧地狱] §a已返回主世界')
}

global.pfOldHellTravel = {
    pfUnlock: pfUnlock,
    pfTravel: pfTravel
}

console.log('[PF-OLD-HELL] 旧地狱往返传送模块已加载')
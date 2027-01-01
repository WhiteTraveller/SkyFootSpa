// priority: 10
// ============================================================
// 方块事件处理模块
//
// 开店方块配置界面交接说明：
// 1. 普通右键继续执行原有开店/关店、预约凭证和 Boss 触发逻辑。
// 2. Shift+右键只打开配置界面，不得进入开店/关店流程。
// 3. 界面文件为 apricity/kubejs/pathfinder_config.html，资源路径传给
//    ApricityUI 时使用 "kubejs/pathfinder_config.html"。
// 4. ApricityUI-forge 1.2.2-hotfix1 的服务端容器打开方式是：
//    ApricityUI.menu(player, path).bind(function(binding){ ... })
//    不要改回 openScreen(player, path, null)，该重载不存在。
// 5. 配置界面是真实容器 Screen：blockEntity(方块坐标,27) 绑定开店方块自身的
//    9x3 持久库存，player() 显示玩家背包，可双向点击/拖拽/shift-click 移动物品。
//    HTML 容器 id 必须为 block_entity / player，
//    与绑定方法一一对应，否则槽位退化成展示型（看得见点不动）。
// ============================================================

const PF_CONFIG_INVENTORY_SIZE = 27

BlockEvents.rightClicked("kubejs:pathfinder_block", event => {
    console.log("[PF] 右键触发方块")
    if (event.hand != "main_hand") return

    let player = event.player
    let blockPos = event.block.pos
    let level = event.level

    // 手持地狱通行证：右键（含 Shift）一律走解锁交互，优先于开店/关店/配置界面。
    // 注意：event.cancel() 会抛 EventExit 立即终止整个处理器，必须放在最后调用。
    let passHand = player.getMainHandItem()
    let passHandId = passHand && passHand.id ? '' + passHand.id : ''
    if (global.HELL_PASS_ITEM && passHandId === global.HELL_PASS_ITEM.id) {
        if (global.pfOldHellTravel) {
            global.pfOldHellTravel.pfUnlock(player, level, blockPos)
        }
        event.cancel()
        return
    }

    // Shift+右键只打开配置界面（真实容器 Screen），不触发开店/关店流程。
    if (player.isCrouching()) {
        let ApricityUIPathfinder = Java.loadClass("com.sighs.apricityui.ApricityUI")
        let cfgX = blockPos.getX() | 0
        let cfgY = blockPos.getY() | 0
        let cfgZ = blockPos.getZ() | 0

        // 容量契约：方块注册、服务端绑定和 HTML size 固定为 27 格。
        // 多名玩家打开同一方块时直接共享这个服务端 Container，由原版菜单同步槽位变化；
        // 不为每个玩家复制库存，避免并发关闭时互相覆盖。
        // 不要在 Rhino 脚本中调用 inventory.kjs$getSlots() 等 Java 内部接口：
        // KubeJS 会把 inventory 暴露成物品列表视图，调用这些方法会让右键事件直接报错。

        // 记住当前配置的方块上下文，供“稀客好感度”按钮读取（好感度按方块存储）
        try {
            player.persistentData.putInt('pfCfgX', cfgX)
            player.persistentData.putInt('pfCfgY', cfgY)
            player.persistentData.putInt('pfCfgZ', cfgZ)
            player.persistentData.putString('pfCfgDim', global.pfRareAffection.pfAffDimId(level))
        } catch (e) { console.log("[PF] 记录配置方块上下文失败: " + e) }
        // 服务端容器 API：menu(...).bind(fn) 立即解析数据源并打开真实容器 Screen。
        // blockEntity(blockPos, 27) → HTML 容器 id=block_entity（方块自身的 9x3 持久库存）；
        // player() → HTML 容器 id=player（玩家背包）。blockEntity 先绑定成为 primary，
        // 决定 shift-click 主方向（背包 <-> 配置库存）。
        ApricityUIPathfinder.menu(player, "kubejs/pathfinder_config.html").bind(function (binding) {
            binding.blockEntity(blockPos, PF_CONFIG_INVENTORY_SIZE).player()
        })
        console.log("[PF] 打开开店方块配置界面, 坐标=" + cfgX + "," + cfgY + "," + cfgZ)
        event.cancel()
        return
    }
    // 预约凭证检测：手持 voucher_* 时走凭证分支（无视昼夜）
    let voucherCategory = null
    let mainHand = player.getMainHandItem()
    let mainHandId = mainHand && mainHand.id ? '' + mainHand.id : ''
    if (mainHandId.indexOf('marguerite:voucher_') === 0) {
        voucherCategory = mainHandId.replace('marguerite:voucher_', '')
    }

    // Boss 触发检测：手持 boss triggerItem 时走 boss 分支
    let bossDef = null
    if (!voucherCategory && mainHandId && global.bossRegister && global.bossRegister.byTriggerItem) {
        bossDef = global.bossRegister.byTriggerItem[mainHandId] || null
    }

    // 非 voucher / boss 模式下，已开店则手动关店
    // 状态持久化在被点击方块自身的 BlockEntity NBT 中
    if (!bossDef && !voucherCategory) {
        let be = level.getBlockEntity(blockPos)
        if (be && global.pfShopManager.pfShopGetIsOpen(be)) {
            global.pfShopManager.pfCloseShop(level, be, "手动关店")
            return
        }
    }

    // 白天检测（boss/开店需白天；voucher 绕过；旧地狱维度 fixed_time 恒夜，无视昼夜）
    if (!voucherCategory && !global.pfShopManager.pfIsOldHell(level) && !global.pfShopManager.pfIsDaytime(level)) {
        player.tell("§c🌙 现在是晚上，无法" + (bossDef ? "召唤 Boss" : "开店") + "！请等到白天")
        return
    }

    let baseX = blockPos.getX() | 0
    let baseY = blockPos.getY() | 0
    let baseZ = blockPos.getZ() | 0

    let generator = level.getBlockEntity(blockPos)
    if (!generator || !global.pfShopManager.pfShopAnchor(generator)) {
        player.tell('§c生成器已偏离绑定坐标，请恢复原位。')
        return
    }
    if (voucherCategory || bossDef) {
        if (voucherCategory && (!global.pfVoucherManager || typeof global.pfVoucherManager.pfSpawnVoucherCustomer !== 'function')) {
            player.tell("§c[预约] 管理模块未加载！")
            return
        }
        if (bossDef && (!global.pfBossManager || typeof global.pfBossManager.pfSpawnBossOnRoute !== 'function')) {
            player.tell("§c[Boss] 管理模块未加载！")
            return
        }
        let walker = voucherCategory
            ? global.pfVoucherManager.pfSpawnVoucherCustomer(player, level, baseX, baseY, baseZ, voucherCategory)
            : global.pfBossManager.pfSpawnBossOnRoute(player, level, baseX, baseY, baseZ, bossDef)
        if (walker && !player.isCreative()) {
            mainHand.setCount(mainHand.getCount() - 1)
            // 只有实际扣掉的邀请函才可返还，预约凭证不参与。
            if (bossDef) walker.persistentData.putString('pfBossPendingTicket', mainHandId)
        }
        return
    }
    let end = global.pfNavigation.point(global.pfShopLayout.destroyer, [baseX, baseY, baseZ])
    if (level.getBlock(end.x, end.y, end.z).id != 'minecraft:yellow_carpet') {
        player.tell('§c缺少黄色地毯销毁器 ' + [end.x, end.y, end.z].join(','))
        return
    }
    global.pfShopManager.pfOpenShop(player, level, baseX, baseY, baseZ)
})

console.log("[PF-BLOCK] 方块事件处理器已加载")

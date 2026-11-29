// priority: 5
// ============================================================
// 地狱通行证注册（marguerite:hell_pass）
// ------------------------------------------------------------
// 手持通行证右键主世界的寻路触发器（含 Shift）：消耗 1 个（创造免），
// 解锁该方块的旧地狱传送。解锁标记与往返绑定坐标持久化在方块实体
// persistentData（pfHellPass / pfHome* / pfLink*）。
// 解锁与传送逻辑：server_scripts/pathfinder/pfOldHellTravel.js
// ============================================================

global.HELL_PASS_ITEM = {
    id: "marguerite:hell_pass"
}

StartupEvents.registry("item", event => {
    try {
        event.create("marguerite:hell_pass")
            .displayName("§6地狱通行证")
            .maxStackSize(16)
            .tooltip("§7右键主世界的寻路触发器，解锁该方块的旧地狱传送")
            .tooltip("§8解锁后 Shift 右键打开配置界面，点击「进入旧地狱」即可往返")
            .texture("marguerite:item/hell_pass")
        console.log("[HELL-PASS] 已注册物品: marguerite:hell_pass")
    } catch (e) {
        console.log("[HELL-PASS] 物品注册失败: " + e)
    }
})
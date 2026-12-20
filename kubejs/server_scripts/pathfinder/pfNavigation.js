// priority: 9
// 正式顾客分段导航。排查轨迹时可临时开启文件末尾的 debug。
const pfNavLayout = global.pfShopLayout
function pfNavPoint(offset, base) {
    let b = base || pfNavLayout.base
    return { x: b[0] + offset[0], y: b[1], z: b[2] + offset[1] }
}

function pfNavRoute(bed, base) {
    let c = pfNavLayout
    let a = pfNavPoint(c.entryOutside, base)
    let b = pfNavPoint(c.entryInside, base)
    let d = pfNavPoint(c.exitInside, base)
    let e = pfNavPoint(c.exitOutside, base)
    return [
        { name: '左门外', pos: a },
        { name: '左门内', pos: b, gate: a },
        { name: '床旁', pos: { x: bed.blockX, y: bed.blockY, z: bed.blockZ } },
        { name: '右门内', pos: d },
        { name: '右门外', pos: e, gate: d },
        { name: '黄色地毯', pos: pfNavPoint(c.destroyer, base) }
    ]
}

function pfNavPath(mob, p, reach) {
    return mob.getNavigation().createPath(p.x, p.y, p.z, reach || 0)
}

// 床头有碰撞箱，寻路时允许在相邻格结束。用碰撞射线排除隔墙触发。
function pfNavVisible(r, p) {
    let Clip = Java.loadClass('net.minecraft.world.level.ClipContext')
    let BlockMode = Java.loadClass('net.minecraft.world.level.ClipContext$Block')
    let FluidMode = Java.loadClass('net.minecraft.world.level.ClipContext$Fluid')
    let Vec = Java.loadClass('net.minecraft.world.phys.Vec3')
    let target = new Vec(p.x + 0.5, p.y + 0.65, p.z + 0.5)
    let hit = r.level.clip(new Clip(r.mob.getEyePosition(), target, BlockMode.COLLIDER, FluidMode.NONE, r.mob))
    return ('' + hit.getType()) === 'MISS'
}

// 两格间的通道只接受经过中间门洞的路径，防止另一扇门造成假阳性。
function pfNavCrosses(path, from, to) {
    if (!path || !path.canReach()) return false
    for (let i = 0; i < path.getNodeCount(); i++) {
        let n = path.getNodePos(i)
        if (n.getX() === (from.x + to.x) / 2 && n.getZ() === (from.z + to.z) / 2
            && n.getY() === from.y) return true
    }
    return false
}

// 原生路径仍必须有指定门洞节点。实际行走按相邻 tick 的线段与门中心平面的交点判断。
function pfNavGateSample(m) {
    return { x: m.getX(), y: m.getY(), z: m.getZ() }
}

function pfNavCheckPassage(r, step) {
    let a = r.gateSample
    let b = pfNavGateSample(r.mob)
    r.gateSample = b
    if (!a) return
    let from = step.gate, to = step.pos
    let plane = (from.z + to.z) / 2 + 0.5
    let dz = b.z - a.z
    if (dz * (to.z - from.z) <= 0) return
    let fraction = (plane - a.z) / dz
    if (fraction < 0 || fraction > 1) return
    let x = a.x + fraction * (b.x - a.x)
    let y = a.y + fraction * (b.y - a.y)
    let offset = Math.abs(x - (from.x + 0.5))
    // 两门中心相隔 2 格，各放宽到 0.9 格，正中仍留 0.2 格不归属任何门。
    r.crossed = offset <= 0.9 && Math.floor(y) === to.y
    pfNavExitLog(r, (r.crossed ? '进入门洞' : '偏离门洞') +
        ' 交点X=' + x.toFixed(3) + ' 偏差=' + offset.toFixed(3))
}

function pfNavReport(r, message) {
    console.log('[PF-LIVE] ' + r.id + ' ' + message)
}

function pfNavEnd(r, reason) {
    r.end(r, reason)
}

function pfNavStatus(r) {
    let m = r.mob
    let t = r.route[r.stage]
    if (r.exitBlocked) return '右门不可达，原地等待删除，剩余=' + r.exitTicks + ' tick'
    return '目标=' + t.name + ' (' + t.pos.x + ',' + t.pos.y + ',' + t.pos.z +
        ') 当前位置=' + m.getX().toFixed(2) + ',' + m.getY().toFixed(2) + ',' + m.getZ().toFixed(2) +
        ' 导航结束=' + m.getNavigation().isDone() + ' 尝试次数=' + r.tries +
        (r.exitTicks >= 0 ? ' 离店剩余=' + r.exitTicks + ' tick' : '')
}

// 仅在实体加入世界前定位。地毯占据脚部方块底部 1/16 格，路径仍按方块坐标计算。
function pfNavLeg(level, m, from, to, label) {
    let id = '' + level.getBlock(from.x, from.y, from.z).id
    let y = from.y + (/^minecraft:.*_carpet$/.test(id) ? 1 / 16 : 0)
    m.setPositionAndRotation(from.x + 0.5, y, from.z + 0.5, 0, 0)
    m.setOnGround(true)
    let clear = level.noCollision(m, m.getBoundingBox())
    let path = clear ? pfNavPath(m, to) : null
    if (global.pfNavigation.debug) {
        let nodes = []
        for (let i = 0; path && i < path.getNodeCount(); i++) {
            let p = path.getNodePos(i)
            nodes.push(p.getX() + ',' + p.getY() + ',' + p.getZ())
        }
        console.log('[PF-NAV] ' + label + ' 脚下=' + id + ' 站立Y=' + y +
            ' 无碰撞=' + clear + ' 可达=' + !!(path && path.canReach()) + ' 节点=' + nodes.join(' -> '))
    }
    return { clear: clear, path: path }
}

function pfNavEntry(level, m, route, base) {
    let s = pfNavPoint(pfNavLayout.spawn, base)
    // 尚未加入世界，用同一只实体在两段起点分别做原生路径预检。
    let a = route[0].pos
    let inside = route[1].pos
    let gate = pfNavLeg(level, m, a, inside, '穿左门')
    let through = pfNavCrosses(gate.path, a, inside)
    let approach = pfNavLeg(level, m, s, a, '出生点到门外')
    let reason = ''
    if (!approach.clear) reason = '出生点碰撞'
    else if (!approach.path || !approach.path.canReach()) reason = '无法到达左门外'
    else if (!gate.clear) reason = '左门外站立位置碰撞'
    else if (!gate.path || !gate.path.canReach()) reason = '左门外到门内没有完整路径'
    else if (!through) reason = '路径绕开了左门洞'
    return reason
}

// 下床时分段检查。仅凭“能到右门外”会把从左门绕行也算作成功。
function pfNavExitProblem(r) {
    let inside = r.route[3].pos
    let outside = r.route[4].pos
    let approach = pfNavPath(r.mob, inside)
    if (!approach || !approach.canReach()) return '床旁到右门内不可达'
    let gateZ = (inside.z + outside.z) / 2
    for (let i = 0; i < approach.getNodeCount(); i++) {
        if (approach.getNodePos(i).getZ() <= gateZ) return '到右门内的路径绕出了店铺'
    }
    // 用未加入世界的临时实体探测门洞，避免移动实际顾客。
    let probe = r.level.createEntity('touhou_little_maid:maid')
    let gate = pfNavLeg(r.level, probe, inside, outside, '穿右门')
    if (!gate.clear) return '右门内站位被挡'
    if (!pfNavCrosses(gate.path, inside, outside)) return '无法穿过右门洞'
    return ''
}

// 床头上方可能有树叶或屋顶，先导航至床侧的地面。每次至多尝试一个侧面和原床头。
// 只允许去床阶段分段走；入口、出口及销毁器仍要求完整路径。
function pfNavBedLeg(r, bed) {
    let offsets = [[0,-1],[-1,0],[1,0],[-1,1],[1,1]]
    let side = r.bedSide === undefined ? r.tries % offsets.length : r.bedSide
    let off = offsets[side]
    let target = { x: bed.x + off[0], y: bed.y, z: bed.z + off[1] }
    let m = r.mob
    let adjacent = pfNavPath(m, target, 0)
    if (adjacent && adjacent.canReach() && adjacent.getNodeCount() > 1) {
        let end = adjacent.getNodePos(adjacent.getNodeCount() - 1)
        if (end.getX() === target.x && end.getY() === target.y && end.getZ() === target.z) {
            r.bedSide = side
            return adjacent
        }
    }
    r.bedSide = undefined
    let direct = pfNavPath(m, bed, 1)
    if (direct && direct.canReach() && direct.getNodeCount() > 1) return direct
    let best = null
    let dx = m.getX() - bed.x - 0.5
    let dz = m.getZ() - bed.z - 0.5
    let limit = Math.sqrt(dx * dx + dz * dz) - 0.5
    let paths = [adjacent, direct]
    for (let i = 0; i < paths.length; i++) {
        let candidate = paths[i]
        if (!candidate || candidate.getNodeCount() < 2) continue
        let end = candidate.getNodePos(candidate.getNodeCount() - 1)
        let x = end.getX() - bed.x
        let z = end.getZ() - bed.z
        let distance = Math.sqrt(x * x + z * z)
        if (distance < limit) {
            best = candidate
            limit = distance
        }
    }
    return best
}

// 只读正式离店状态，复用本次实际提交的路径，不额外调用 createPath。
function pfNavExitLog(r, event, path, valid, moved) {
    if (!global.pfNavigation.debug || r.stage < 3 || r.traceFailed) return
    try {
        let m = r.mob, b = r.bed, t = r.route[r.stage], p = t.pos
        let dx = m.getX() - p.x - 0.5, dz = m.getZ() - p.z - 0.5
        let detail = ''
        if (event === '寻路') {
            let count = path ? path.getNodeCount() : 0, nodes = []
            for (let i = 0; i < count; i++) {
                if (i === 10 && count > 11) { nodes.push('...'); i = count - 1 }
                let n = path.getNodePos(i)
                nodes.push([n.getX(), n.getY(), n.getZ()].join(','))
            }
            let reason = !path ? '无路径' : !path.canReach() ? '不完整' :
                !valid ? '绕开门洞' : !moved ? '启动失败' : '已启动'
            detail = ' 判定=' + reason + ' moveTo=' + (valid ? !!moved : '未调用') +
                ' 节点=' + (nodes.join(' -> ') || '无')
        }
        if (r.stage === 5) detail += ' 终点方块=' + r.level.getBlock(p.x,p.y,p.z).id
        console.log('[PF-EXIT] ' + r.id + ' ' + event + ' 床=' + [b.blockX,b.blockY,b.blockZ].join(',') +
            ' 目标=' + t.name + ' 段tick=' + r.ticks + ' 剩余=' + r.exitTicks +
            ' 位置=' + [m.getX().toFixed(3),m.getY().toFixed(3),m.getZ().toFixed(3)].join(',') +
            ' 水平距离=' + Math.sqrt(dx*dx+dz*dz).toFixed(3) + ' 已穿门=' + !!r.crossed +
            ' 导航结束=' + m.getNavigation().isDone() + ' 尝试=' + r.tries + detail)
    } catch (e) {
        r.traceFailed = true
        console.log('[PF-EXIT] ' + r.id + ' 诊断读取失败 ' + e)
    }
}
console.log('[PF-EXIT] v7.2 穿门轨迹检测已加载')

function pfNavTick(r) {
    let m = r.mob
    if (!m.isAlive()) return pfNavEnd(r, '顾客已移除或卸载。')
    let nav = m.getNavigation()
    if (r.exitTicks >= 0 && --r.exitTicks <= 0) {
        pfNavExitLog(r, r.exitBlocked ? '受阻到期' : '离店超时')
        return pfNavEnd(r, r.exitBlocked ? '出口受阻，5 秒到期，已清除。' : '离店超时，已清除。')
    }
    if (r.exitBlocked) return
    if (r.beginExit) {
        r.beginExit = false
        m.setNoAi(false)
        r.stage = 3
        r.ticks = r.tries = 0
        let problem = pfNavExitProblem(r)
        if (problem) {
            nav.stop()
            m.setNoAi(true)
            r.exitBlocked = true
            r.exitTicks = 100
            return pfNavReport(r, problem + '，停止移动，5 秒后清除。')
        }
        r.exitTicks = 1200
        pfNavReport(r, '服务结束，前往右门内，开始离店倒计时。')
    }
    let step = r.route[r.stage]
    let p = step.pos
    let dx = m.getX() - p.x - 0.5
    let dz = m.getZ() - p.z - 0.5
    let near = dx * dx + dz * dz <= (r.stage === 2 ? 4 : 0.25) && Math.abs(m.getY() - p.y) < 0.8
    if (step.gate && !r.crossed) pfNavCheckPassage(r, step)
    if (global.pfNavigation.debug && r.stage === 4 && r.ticks < 12) pfNavExitLog(r, '穿门轨迹')
    if (near && (!step.gate || r.crossed) && (r.stage !== 2 || pfNavVisible(r, p))) {
        r.waiting = false
        nav.stop()
        if (r.stage === 5 && r.level.getBlock(p.x, p.y, p.z).id != 'minecraft:yellow_carpet') {
            if (!r.loggedMissingCarpet) pfNavReport(r, '缺少黄色地毯，等待恢复或超时清除。')
            r.loggedMissingCarpet = true
            return
        }
        pfNavExitLog(r, '到达')
        if (global.pfNavigation.debug) pfNavReport(r, '到达 ' + pfNavStatus(r))
        if (r.stage === 5) return pfNavEnd(r, '通过，已抵达黄色地毯并销毁。')
        if (r.stage === 2) {
            m.setNoAi(true)
            return r.arrive(r)
        }
        r.stage++
        r.gateSample = r.route[r.stage].gate ? pfNavGateSample(m) : null
        r.ticks = r.tries = 0
        r.crossed = false
        return
    }
    // 每秒重新要求原目标，观察女仆自身 Brain 是否打断导航。绝不传送。
    // 刚加入世界时地面导航可能尚不可用。保留 AI 和物理更新，不能在首次失败后冻结实体。
    let elapsed = r.ticks++
    if (elapsed % 20 !== 0 && !(r.stage === 0 && r.waiting && elapsed === 2)) {
        if (r.waiting) nav.stop()
        return
    }
    let path = r.stage === 2 ? pfNavBedLeg(r, p) : pfNavPath(m, p, 0)
    let valid = path && (r.stage === 2 || path.canReach()) &&
        (!step.gate || r.crossed || pfNavCrosses(path, step.gate, p))
    let moved = valid && nav.moveTo(path, 1.0)
    if (!moved) nav.stop()
    let recovered = r.waiting && moved
    r.waiting = !moved
    r.tries++
    if (global.pfNavigation.debug && r.stage >= 3 && (r.tries <= 2 || r.tries % 5 === 0 || recovered || r.lastExitMove !== !!moved)) {
        pfNavExitLog(r, '寻路', path, valid, moved)
        r.lastExitMove = !!moved
    }
}

global.pfNavigation = {
    debug: false,
    point: pfNavPoint, route: pfNavRoute, entry: pfNavEntry, tick: pfNavTick, status: pfNavStatus
}

// node tests/pf-live.test.cjs — exercise the actual shop, spawn, navigation, sleep, NBT and settlement scripts.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const root = path.resolve(__dirname, '../kubejs/server_scripts/pathfinder')
let refunds = 0, clock = 0, night = false, blocked = false, detour = false, nextId = 0, click, held, fail = false
const entities = new Map(), blocks = new Map(), packets = {}, rewards = [], messages = []
const pos = (x,y,z)=>({getX:()=>x,getY:()=>y,getZ:()=>z})
function tag(values={}) {
    return Object.assign({
        getInt(k){return this[k]||0}, getString(k){return this[k]||''}, getFloat(k){return this[k]||0},
        putInt(k,v){this[k]=v}, putFloat(k,v){this[k]=v}, putString(k,v){this[k]=v},
        merge(n){Object.assign(this,n)}
    },values)
}
function item(id,nbt) {
    return {id,nbt:tag(nbt),count:1,getCount(){return this.count},setCount(v){this.count=v},
        withNBT(n){return item(id,n)}}
}
const server={getTickCount:()=>clock,runCommandSilent:()=>1,
    getPlayerList:()=>({getPlayer:id=>level.getPlayerByUUID(id)})}
function maid(){
    const id='mob-'+ ++nextId
    const nav={stop(){},isDone:()=>false,moveTo:()=>true,
        createPath(x,y,z){return {canReach:()=>!blocked,getNodeCount:()=>1,
            getNodePos:()=>pos(detour?49:x,y,x===48&&z===53?53:52)}}}
    return {persistentData:tag(),getUuid:()=>id,getNavigation:()=>nav,mergeNbt(){},setNoAi(v){this.noAI=v},
        setNoGravity(v){this.noGravity=v},setOnGround(){},setYaw(){},getEyePosition(){},stopSleeping(){},
        getX(){return this.x},getY(){return this.y},getZ(){return this.z},getBoundingBox(){return {}},
        setPositionAndRotation(x,y,z){Object.assign(this,{x,y,z})},
        setMainHandItem(v){this.hand=v},getMainHandItem(){return this.hand},
        setCustomName(){},setCustomNameVisible(){},spawn(){if(!fail)entities.set(id,this)},
        isAlive:()=>entities.has(id),discard(){entities.delete(id)}}
}
const level={getDimension:()=> 'minecraft:overworld',getDayTime:()=>night?13000:1000,
    getServer:()=>server,getBlockEntity:()=>be,getPlayerByUUID:()=>player,
    getEntity:id=>id==='owner'?player:entities.get(id),getPlayers:()=>({size:()=>0}),
    getEntities:()=>({size:()=>entities.size,get:i=>[...entities.values()][i]}),
    createEntity:maid,getEntitiesWithin:()=>[],spawnParticles(){},clip:()=>({getType:()=> 'MISS'}),
    noCollision:(m,b)=>!b.floor,getBlock:(x,y,z)=>blocks.get([x,y,z].join())||{id:'minecraft:air'}}
const be={persistentData:tag(),getLevel:()=>level,getBlockPos:()=>pos(52,96,49),setChanged(){}}
const player={level,getUuid:()=> 'owner',getName:()=>({getString:()=> 'owner'}),isCreative:()=>false,
    isCrouching:()=>false,getMainHandItem:()=>held,tell:s=>messages.push(s),setStatusMessage(){},getUsername:()=> 'owner',give(it){if(it.id==='ticket')refunds++}}
const boss={id:'boss',triggerItemId:'ticket',name:'B',model:'b',satisfactionMultiplier:1,satisfactionTarget:60,time:10}
const customer={category:'a',name:'A',model:'a'}
const rare={name:'R',model:'r',id:'rare'}
const g={pfCustomerTypes:{PF_CUSTOMER_TYPES:{a:customer},pfTryRollRare:()=>null,pfRollCustomer:()=>customer,
    PF_DEMAND_DEFAULT_RANGES:{'脚掌':[2,2]},pfPickModel:()=> 'a',pfRareFind:()=>rare,pfRareHeartsText:()=>''},
    pfRareAffection:{pfGetBeAffection:()=>3,pfApplyRareNameTag(){}},pfSoakManager:{pfProcessSoaking(){}},
    pfCoinQueue:{enqueueCoins:(l,x,y,z,n)=>rewards.push(n)},bossRegister:{byId:{boss},byTriggerItem:{ticket:boss}},
    foodRegister:{getFood:()=>({demands:{},rareGuests:['rare'],repeatChance:1})}}
const exitLogs=[],commands=[]
const ctx={global:g,Item:{of:item},Text:{of:x=>x},console:{log:s=>{if(s.includes('[PF-EXIT]'))exitLogs.push(s);if(/生成失败|生成顾客失败|生成稀客失败/.test(s))throw Error(s)}},
    Java:{loadClass:()=>class{static fromString(id){return id}}}, AABB:{of:function(x,y,z,a,b){this.floor=b-y<0.2}},
    BlockEvents:{rightClicked:(id,f)=>click=f,broken(){},placed(){}},PlayerEvents:{loggedOut(){}},
    NetworkEvents:{dataReceived:(name,f)=>packets[name]=f},ServerEvents:{tags(){},tick(){},commandRegistry(f){f({commands:{literal(name){
        commands.push(name);return {requires(){return this},executes(){return this},then(){return this}}
    }},register(){}})}}}
for(const name of ['pfShopLayout','pfShopRegion','pfConstants','pfNavigation','pfBedManager','pfShopManager',
    'pfEntityData','pfNbtSync','pfEntitySpawner','pfMain','pfSleepManager','sleep','pfNetworkHandler','pfBossManager',
    'pfVoucherManager','pfBlockHandler','pfBedTest']){
    vm.runInNewContext(fs.readFileSync(path.join(root,name+'.js'),'utf8'),{...ctx},{filename:name})
}
assert.deepEqual(commands,['pfbed','region','scan','status','list','highlight','guests'])
assert.equal(g.pfNavigation.debug,false)
g.pfNetworkHandler.setupNetworkHandlers()
function bed(x,z){
    for(let n=0;n<2;n++)blocks.set([x,96,z+n].join(),{id:'minecraft:white_bed',
        getProperties:()=>({get:k=>k==='part'?(n?'foot':'head'):'north'})})
}
function use(id='minecraft:air'){
    held=item(id)
    click({level,player,hand:'main_hand',block:{pos:be.getBlockPos()}})
    return held.count
}
function step(n=1){while(n-->0){clock++;g.pathfinderTick(be)}}
function at(m,x,z){m.x=x+.5;m.z=z+.5;step()}
function arrive(m,x,z){
    at(m,50,51);at(m,50,52);at(m,50,53);at(m,x,z-1)
    assert.equal(m.hand.nbt.pfPhase,3);assert(m.noAI && m.noGravity)
    assert.equal(m.hand.nbt.pfDemandJiaozhang,2)
}
function list(){return g.pfBedManager.pfParseBeds(g.pfShopManager.pfShopGetBedList(be))}
function all(){return [...entities.values()]}
const voucher='marguerite:voucher_a'
blocks.set('46,96,49',{id:'minecraft:yellow_carpet'})
bed(51,55)
use();step(99);assert.equal(entities.size,0)
blocked=true;step(101);assert.equal(entities.size,0)
assert.equal(messages.filter(s=>s.includes('无法到达左门外')).length,1)
blocked=false;fail=true;step(100);assert(!list()[0].used)
fail=false;step(100);const first=all()[0];assert(first)
step(100);assert.equal(entities.size,1);assert.equal(list()[0].ownerUuid,first.getUuid())
assert.equal(use(voucher),1);assert.equal(use('ticket'),1)
assert(!exitLogs.some(s=>s.includes('寻路 床=')))
g.pfNavigation.debug=true
arrive(first,51,55);step(25);assert.equal(first.hand.nbt.pfPhase,3)
const helper={...player,getUuid:()=> 'helper',getMainHandItem:()=>helper.tea}
function tea(m){
    helper.tea=item('tea')
    const ownerCount=held.count
    packets.foot_serve_food({player:helper,data:{entityUuid:m.getUuid()}})
    assert.equal(held.count,ownerCount)
    return helper.tea.count
}
assert.equal(tea(first),1)
for(const [id,key] of [[voucher,'pfVoucherManager'],['ticket','pfBossManager']]){
    const saved=g[key];delete g[key]
    assert.equal(use(id),1);assert.match(messages.at(-1),/管理模块未加载/)
    g[key]=saved
}
Object.assign(first.hand.nbt,{pfDemandJiaozhang:0,pfDemandJiaogen:0,pfDemandJiaozhi:0,pfDemandJiaoxin:0,pfMoney:17})
step();assert.deepEqual(rewards,[17]);assert(!list()[0].used);assert(!first.noGravity)
assert.equal(use(voucher),0)
let second=all()[1];step(3)
// Replay the observed right-door trajectory from bed 60,96,55.
for(const [x,z] of [[48.300,53.128],[48.300,53.235],[48.765,53.415],
    [49.139,53.048],[49.161,52.404],[48.889,51.664]]){
    Object.assign(first,{x,y:96.063,z});step()
}
assert.equal(first.persistentData.pfNavStage,5)
assert(exitLogs.some(s=>s.includes('进入门洞 交点X=49.158')))
at(first,46,49)
assert(!first.isAlive());assert.equal(list()[0].ownerUuid,second.getUuid())
assert(exitLogs.some(s=>s.includes(first.getUuid()+' 进入门洞') && s.includes('床=51,96,55')))
assert(exitLogs.some(s=>s.includes('终点方块=minecraft:yellow_carpet')))
blocks.delete('51,96,56');step();assert(!second.isAlive())
bed(79,75);assert.equal(use('ticket'),0);let b=all()[0];arrive(b,79,75)
assert.equal(b.hand.nbt.pfBossId,'boss')
g.pfGetSetting=(p,key)=>key==='pfSkipSoak' && p===player ? 1 : 0
level.getPlayerByUUID=id=>id==='owner'?player:null
bed(56,78);assert.equal(tea(b),0);assert.equal(all()[1].persistentData.pfRareId,'rare')
assert.equal(all()[1].persistentData.pfSpawnerPlayerUuid,'owner')
assert.equal(all()[1].hand.nbt.pfSoakDone,1)
const registered=g.pfShopManager.pfShopGetSpawnedUuids(be)
g.pfShopManager.pfShopSetSpawnedUuids(be,[])
assert(g.pfShopManager.pfShopHasRareOnRoute(level,be,'rare'))
g.pfShopManager.pfShopSetSpawnedUuids(be,registered)
all()[1].discard();step()
level.getPlayerByUUID=()=>null
assert.equal(tea(b),0)
assert.equal(all()[1].persistentData.pfSpawnerPlayerUuid,'helper')
assert.equal(all()[1].hand.nbt.pfSoakDone,0)
level.getPlayerByUUID=()=>player
delete g.pfGetSetting
use();assert.equal(entities.size,0);assert.deepEqual(rewards,[17])
assert.equal(refunds,1,'manual close must return the serving Boss ticket')
use();step(100);let third=all()[0];arrive(third,56,78)
detour=true;held=item('minecraft:feather')
packets.foot_click_demand({player,data:{entityUuid:third.getUuid()}})
step(3)
assert.equal(third.persistentData.pfExitTicks,100);assert(third.noAI)
step(99);assert(third.isAlive());step();assert(!third.isAlive())
assert(exitLogs.some(s=>s.includes(third.getUuid()+' 受阻到期')))
night=true;step();assert(g.pfShopManager.pfShopGetIsOpen(be))
step(99);assert.equal(entities.size,0);assert(!g.pfShopManager.pfShopGetIsOpen(be))
assert.deepEqual(rewards,[17])
night=false;detour=false
// A valid preflight followed by a real route that misses the door.
assert.equal(use(voucher),0)
const stuck=all()[0];arrive(stuck,56,78)
held=item('minecraft:feather')
packets.foot_click_demand({player,data:{entityUuid:stuck.getUuid()}})
step(3);at(stuck,48,53);detour=true
step(1200);detour=false
assert(!stuck.isAlive())
const trace=exitLogs.filter(s=>s.includes(stuck.getUuid()+' '))
assert(trace.some(s=>s.includes('判定=绕开门洞') && s.includes('moveTo=未调用')))
assert.equal(trace.filter(s=>s.includes('穿门轨迹')).length,12)
assert(trace.some(s=>s.includes('离店超时') && s.includes('目标=右门外')))
assert(trace.length<35 && !exitLogs.some(s=>s.includes('诊断读取失败')))
// Cross an entire doorway between ticks, with both endpoints outside the doorway cell.
function passage(stage,x,z0,z1,y=96){
    const mob=maid(), route=g.pfNavigation.route({blockX:60,blockY:96,blockZ:55})
    const r={mob,route,stage,bed:{},exitTicks:1200,ticks:0,tries:0,level}
    entities.set(mob.getUuid(),mob)
    Object.assign(mob,{x,y,z:z0})
    g.pfNavigation.tick(r)
    mob.z=z1
    g.pfNavigation.tick(r)
    mob.discard()
    return !!r.crossed || r.stage===stage+1
}
assert(passage(4,49.35,53.2,51.6))
assert(passage(1,49.65,51.7,53.3))
assert(!passage(4,49.5,53.2,51.6))
assert(!passage(4,50.5,53.2,51.6))
assert(!passage(1,48.5,51.7,53.3))
assert(!passage(4,48.5,51.6,53.2))
assert(!passage(4,48.5,53.2,51.6,97))
// Closed shop vouchers remain usable without enabling automatic generation.
g.pfNavigation.debug=false
const logCount=exitLogs.length
const beforeTimeout=refunds
assert.equal(use('ticket'),0)
let timeout=all()[0];arrive(timeout,56,78);step(200)
assert.equal(refunds,beforeTimeout+1);assert.equal(timeout.hand.nbt.pfPhase,2);assert.equal(list()[0].used,false)
step(3);at(timeout,48,53);at(timeout,48,52);at(timeout,48,51);at(timeout,46,49)
assert.equal(refunds,beforeTimeout+1,'timeout then exit must not refund twice')
assert.equal(exitLogs.length,logCount)
assert.equal(entities.size,0)
assert.equal(use(voucher),0);let resting=all()[0];arrive(resting,56,78)
blocks.delete('56,96,79');step();assert.equal(entities.size,0)
assert.deepEqual(rewards,[17])
// Exercise the registered right-click handler. Only a successful challenge consumes the ticket.
bed(56,78)
function invite(onBed=true){
    assert.equal(use('ticket'),player.isCreative()?1:0)
    const m=all().at(-1)
    if(onBed)arrive(m,56,78)
    return m
}
function settle(m,sat){
    Object.assign(m.hand.nbt,{pfDemandJiaozhang:0,pfDemandJiaogen:0,pfDemandJiaozhi:0,
        pfDemandJiaoxin:0,pfMoney:21,pfSatisfaction:sat})
    step()
}
// BOS-11: night close while serving. BOS-12: manual close on the way to the bed.
// Cross both states with both close triggers so the same ticket cannot be refunded twice.
for(const onBed of [false,true])for(const auto of [false,true]){
    const before=refunds
    use()
    const m=invite(onBed)
    if(onBed){
        assert(m.persistentData.pfBossTimeLeft>0)
    }else{
        for(const z of [51,52,53])at(m,50,z)
        assert.equal(m.persistentData.pfPhase,2)
        assert.equal(m.persistentData.pfNavStage,2)
        assert.equal(m.persistentData.getInt('pfBossTimeLeft'),0)
    }
    assert.equal(list()[0].ownerUuid,m.getUuid())
    if(auto){
        night=true
        step(99-be.persistentData.getInt('pfShopTickCounter'))
        assert(m.isAlive()&&g.pfShopManager.pfShopGetIsOpen(be))
    }
    assert.equal(refunds,before)
    if(auto){step();night=false}else use()
    assert(!m.isAlive()&&!g.pfShopManager.pfShopGetIsOpen(be))
    assert.equal(g.pfShopManager.pfShopGetSpawnedUuids(be).length,0)
    assert.equal(list().length,0)
    assert.equal(refunds,before+1,'close onBed='+onBed+' auto='+auto)
    g.pfShopManager.pfCloseShop(level,be,'repeat')
    assert.equal(refunds,before+1,'repeated close')
}
console.log('PASS BOS-11 and BOS-12: one invitation per unfinished Boss, no duplicate refund')
for(const onBed of [false,true]){
    const before=refunds,m=invite(onBed)
    blocks.delete('56,96,79');step(2)
    assert(!m.isAlive());assert.equal(refunds,before+1)
    bed(56,78)
}
const cancelStart=refunds
const cancelled=invite()
held=item('minecraft:feather')
for(let i=0;i<2;i++)packets.foot_click_demand({player,data:{entityUuid:cancelled.getUuid()}})
detour=true;step(103);detour=false
assert(!cancelled.isAlive());assert.equal(refunds,cancelStart+1,'feather and blocked exit')
const lost=invite(false)
g.pfShopManager.pfShopSetBedList(be,'');step()
assert(!lost.isAlive());assert.equal(refunds,cancelStart+2,'reservation invalidated')
use()
const failed=invite()
settle(failed,59);assert.equal(refunds,cancelStart+3)
use();assert.equal(refunds,cancelStart+3,'failure then close')
player.isCreative=()=>true
use();invite(false);use()
settle(invite(),0);g.pfShopManager.pfCloseShop(level,be,'creative')
player.isCreative=()=>false
assert.equal(refunds,cancelStart+3,'unpaid Boss must not mint a ticket')
assert.deepEqual(rewards,[17])
use()
const winner=invite()
settle(winner,60)
assert.deepEqual(rewards,[17,21])
night=true;step(100);night=false
assert(!winner.isAlive());assert.equal(refunds,cancelStart+3,'closing during successful exit')
// Forge also sees ordinary discard(). Its callback may run after the entity left the UUID index.
let leave
vm.runInNewContext(fs.readFileSync(path.join(root,'../../startup_scripts/boss/bossRemoval.js'),'utf8'),
    {global:g,ForgeEvents:{onEvent(name,fn){
        assert.equal(name,'net.minecraftforge.event.entity.EntityLeaveLevelEvent');leave=fn
    }}})
function removed(m,destroy=true,client=false){
    m.type=g.pfConstants.PF_ENTITY_TYPE
    m.getRemovalReason=()=>({shouldDestroy:()=>destroy})
    leave({getLevel:()=>({...level,isClientSide:()=>client}),getEntity:()=>m})
}
const removalStart=refunds
for(const m of [winner,failed,timeout,cancelled,lost])removed(m)
const killed=invite(false)
removed(killed,false);removed(killed,true,true)
assert.equal(refunds,removalStart,'unload, client cleanup and repeated removal do not refund')
killed.discard();removed(killed);removed(killed);step()
assert.equal(refunds,removalStart+1,'external removal before arrival')
// Multiple summoners, reload during service and fallback when neither player is online.
const gifts=[],drops=[]
const playerList=server.getPlayerList,runCommand=server.runCommandSilent
server.getPlayerList=()=>({getPlayer:id=>id==='guest'?{give:it=>gifts.push(it.id),tell(){}}:null})
server.runCommandSilent=s=>{if(s.includes('summon item'))drops.push(s);return 1}
g.bossRegister.byTriggerItem.other={...boss,id:'other',triggerItemId:'other'}
use()
const guest={...player,getUuid:()=> 'guest',getMainHandItem:()=>held}
held=item('other')
click({level,player:guest,hand:'main_hand',block:{pos:be.getBlockPos()}})
assert.equal(held.count,0)
const guestBoss=all()[0]
const fallback=invite(false)
fallback.hand.nbt.pfActionPlayerUuid='guest'
vm.runInNewContext(fs.readFileSync(path.join(root,'pfBossManager.js'),'utf8'),{...ctx})
use();removed(guestBoss);removed(fallback)
assert.deepEqual(gifts,['other','ticket'])
const offline=invite(false)
g.pfShopManager.pfCloseShop(level,be,'offline')
removed(offline);assert.equal(drops.length,1)
assert.match(drops[0],/execute in minecraft:overworld run summon item .*id:"ticket",Count:1b/)
server.getPlayerList=playerList;server.runCommandSilent=runCommand
be.getBlockPos=()=>pos(53,96,49);use();assert(!g.pfShopManager.pfShopGetIsOpen(be))
console.log('PASS live shop, entry, reservations, cancellation, service, single payout, reuse, voucher, Boss, tea, exit and closing')

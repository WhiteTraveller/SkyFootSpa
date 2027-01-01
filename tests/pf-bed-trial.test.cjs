// node tests/pf-bed-trial.test.cjs  (no Minecraft process required)
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const path = require('node:path')
const root = path.resolve(__dirname, '../kubejs/server_scripts/pathfinder')
const entities = new Map(), blocks = new Map()
let serial = 0, obstructed = false
function put(x,y,z,id,part,facing) {
    blocks.set([x,y,z].join(), {id, getProperties:()=>({get:key=>({part,facing})[key]})})
}
function bed(x,z,y=96,facing='north'){
    put(x,y,z,'minecraft:white_bed','head',facing)
    put(x,y,z+1,'minecraft:white_bed','foot',facing)
}
function pos(x,y,z){return {getX:()=>x,getY:()=>y,getZ:()=>z}}
const level = {
    getBlock(x,y,z){return blocks.get([x,y,z].join()) || {id:'minecraft:air'}},
    getEntitiesWithin(){return []}, getEntity(id){return entities.get(id)},
    noCollision(m, box){assert.equal(m,box);return true}, clip(){return {getType:()=> 'MISS'}},
    createEntity(){
        let id = 'test-'+ ++serial
        let nav = {
            createPath(x,y,z){
                let m = entities.get(id)
                if (m && m.airborne) return null
                if (m && m.leg) return {canReach:()=>false, getNodeCount:()=>2,
                    getNodePos:()=>pos(m.leg[0],96,m.leg[1])}
                return {canReach:()=> !obstructed, getNodeCount:()=>1,
                    getNodePos:()=>pos(x,y,x===48&&z===53?53:52)}
            },
            moveTo(){entities.get(id).moving=true;return true}, isDone(){return false}, stop(){if(entities.has(id))entities.get(id).moving=false}
        }
        return {getUuid:()=>id, getNavigation:()=>nav, getBoundingBox(){return this},
            getEyePosition(){},setOnGround(){},mergeNbt(){},addTag(){},setNoAi(v){this.frozen=v},
            setPositionAndRotation(x,y,z){this.x=x;this.y=y;this.z=z},
            getX(){return this.x},getY(){return this.y},getZ(){return this.z},
            spawn(){entities.set(id,this)}, isAlive:()=>entities.has(id),discard(){entities.delete(id)}}
    }
}
const ctx={global:{}, AABB:{of:function(){}}, console:{log(){}},ServerEvents:{tags(){}},
    BlockEvents:{broken(){},placed(){}},Java:{loadClass:()=>class {}}}
for(const name of ['pfShopLayout','pfShopRegion','pfBedManager','pfNavigation']){
    vm.runInNewContext(fs.readFileSync(path.join(root,name+'.js'),'utf8'),ctx,{filename:name})
}
put(52,96,49,'kubejs:pathfinder_block')
put(46,96,49,'minecraft:yellow_carpet')
put(50,96,51,'minecraft:red_carpet')
let region=ctx.global.pfShopRegion
assert.equal(region.bounds([-1,96,-17]).minX,-32)
assert.equal(region.bounds([-1,96,-17]).minZ,-32)
assert.equal(region.bounds(ctx.global.pfShopLayout.base).maxX,79);assert.equal(region.bounds(ctx.global.pfShopLayout.base).maxZ,79)
bed(32,48);bed(79,78);bed(79,79);bed(31,50);bed(40,55,97);bed(45,54,96,'south')
assert.equal(region.refresh(region.create(level)).length,1)
bed(79,78)
let table=region.create(level)
let beds=region.refresh(table)
assert.equal(beds.length,2)
assert(region.reserve(table,beds[0],'first'))
assert(!region.reserve(table,beds[0],'other'))
assert(!region.reserve(table,beds[1],'first'))
region.refresh(table)
assert.equal(table.owners.first,beds[0])
assert(region.occupy(table,'first'))
assert(region.release(table,'first'))
assert(region.reserve(table,beds[0],'second'))
assert(!region.release(table,'first'))
assert.equal(beds[0].ownerUuid,'second')

const nav=ctx.global.pfNavigation
function start(x,z){
    const mob=level.createEntity(),bed={blockX:x,blockY:96,blockZ:z}
    const route=nav.route(bed)
    assert(!nav.entry(level,mob,route))
    mob.spawn()
    return {mob,route,level,bed,stage:0,ticks:0,tries:0,exitTicks:-1}
}
function step(r,n=1){while(n-->0)nav.tick(r)}
function at(r,x,z){r.mob.x=x+.5;r.mob.z=z+.5;step(r)}
const first=start(51,55)
first.mob.airborne=true;step(first)
assert(!first.mob.frozen && !first.mob.moving)
first.mob.airborne=false;step(first,2);assert(first.mob.moving)
obstructed=true;step(first,18);assert(!first.mob.moving && !first.mob.frozen)
obstructed=false;step(first,20);assert(first.mob.moving)
for(const r of [start(56,78),start(79,75)]){
    at(r,50,51);at(r,50,52);at(r,50,53)
    r.mob.leg=[56,65];step(r);assert(r.mob.moving)
    r.mob.leg=[48,49];step(r,20);assert(!r.mob.moving)
}
console.log('PASS region boundaries, reservation isolation, airborne retry and partial paths')

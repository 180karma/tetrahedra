// Run with node tools/check-fleet.cjs. Use the same hull builders and LOD selector as the renderer.
const fs=require('node:fs'),assert=require('node:assert/strict');
const src=fs.readFileSync(__dirname+'/../index.html','utf8').replace(/\r/g,'');
for(const block of src.matchAll(/<script>([\s\S]*?)<\/script>/g))new Function(block[1]);
function cut(a,b){
  const start=src.indexOf(a),end=src.indexOf(b,start+1);
  assert(start>=0&&end>start,a);
  return src.slice(start,end);
}
const gen=cut('const FLEET_CELL=','// A hollow annulus')+
  cut('let CB=new ArrayBuffer','const ASTEROID_LODS=')+
  cut('const shAdd=','function emitBarrel(')+
  cut('function emitBarrel(','\n}')+'\n}'+
  cut('const SMAT=','\n')+
  cut('function mulberry32','\n')+
  cut('function emitShipRing','// Minimum 3D distance');
new Function('assert','const isTouch=false,GPU_LOW=false;'+gen+`
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const batches=Array.from({length:FLEET_KITS},(_,i)=>{
  cbo=0;
  emitFleetKit(i>>1,i&1);
  return {data:new Float32Array(1280),tri:cbo/84};
});
for(let k=0;k<FLEET_KITS;k+=2)assert(batches[k+1].tri>batches[k].tri);
const F={p:[0,0,0],R:m3Y(0)};
for(let id=0;id<=4;id++){
  cbo=0;
  if(id===4)emitAegis(F);else if(id)emitArk(F,id);else emitDreadnought(F);
  const m={};
  fleetAttach(m);
  const p=m.fleet;
  while(!p.job.next().done){}
  assert.equal(p.source,null);
  const near=q=>{let d=1e9;for(let i=0;i<cbo/4;i+=21){const c=[0,1,2].map(k=>(CBf[i+k]+CBf[i+7+k]+CBf[i+14+k])/3);const span=Math.max(...[0,7,14].map(v=>Math.hypot(...c.map((w,k)=>CBf[i+v+k]-w))));const m=CBu16[i*2+8]>>14|(CBu16[i*2+9]>>14)<<2;if((m===0||m===5||m===8)&&span>=q[3]*.8)d=Math.min(d,Math.hypot(...c.map((w,k)=>w-q[k]))-span);}return d;};
  function verify(n){
    if(n.patch){
      assert([32,16,8,4,2].includes(n.size));
      assert.equal(n.patch.length,10);
      assert(n.patch.every(Number.isFinite));
      assert(n.patch[3]>0&&n.patch[3]<=n.size/4);
      // A fitting stands on a face of the hull, so some of the hull must be as near its centre as its own radius reaches.
      if(n.size===32)assert(near(n.patch)<=n.patch[3]*1.5+.5,'fitting larger than its plate');
    }
    if(n.minis)for(const c of n.minis){assert.equal(c.size,2);verify(c);}
    if(n.children)for(const child of n.children)if(child){
      assert.equal(child.size,n.size/2);
      verify(child);
    }
  }
  verify(p.root);
  assert((function none(n){return !n.minis&&(n.children||[]).every(c=>!c||none(c));})(p.root),'split before anyone was near');
  for(const limit of [560,1500]){
    const levels=new Set();
    for(const y of [1000,620,410,318,218,165,124,72,45,28,20,14,10,7]){
      const eye={x:0,y,z:0,planes:new Float32Array(24),focal:720};
      for(let k=0;k<150;k++)fleetSelect(p,eye,batches,limit);   // (the last split comes a few modules a frame)
      fleetSelect(p,eye,batches,limit);
      let total=0;
      for(const [k,b] of batches.entries()){
        if(b.count)levels.add(k);
        total+=b.count;
      }
      assert(total<=limit);
      if(y===1000)assert.equal(total,0);
    }
    assert.equal(levels.size,FLEET_KITS);
    // Only the modules close to the eye are split: none of the small ones may be fitted from afar.
    fleetSelect(p,{x:0,y:260,z:0,planes:new Float32Array(24),focal:720},batches,limit);
    assert.equal(batches.slice(4).reduce((s,b)=>s+b.count,0),0);
  }
  verify(p.root);
  // The hull is only reordered: every triangle is still there once, in the run of its own module.
  const tri=()=>{const a=[];for(let i=0;i<cbo/4;i+=21)a.push(CBf.subarray(i,i+9).join());return a.sort().join('|');},before=tri();
  capSort(m);
  assert.equal(tri(),before);
  let at=0;for(const c of m.cells){assert.equal(c.first,at);at+=c.n.at(-1);assert(c.n.every((v,k)=>!k||v>=c.n[k-1]));}
  assert.equal(at,m.signs[0]);assert.equal(at+m.signs[1],cbo/28);
  const drawn=eye=>{capRuns(m,eye);let n=0;for(let i=0;i<CAPR.n;i++)n+=CAPR.c[i];return n/3;};
  const all=new Float32Array(24),shown=drawn({x:0,y:20,z:0,planes:all,focal:400}),far=drawn({x:0,y:460,z:0,planes:all,focal:400});
  assert(shown>cbo/84*.4&&far<shown*.6);
  // Culling never drops a module with a corner in sight.
  assert.equal(drawn({x:0,y:20,z:600,planes:[0,0,1,-600],focal:400}),0);   // (looking away: nothing at all)
  capRuns(m,{x:0,y:20,z:0,planes:[0,0,1,0],focal:1e6});
  const kept=new Uint8Array(cbo/28);for(let i=0;i<CAPR.n;i++)kept.fill(1,CAPR.f[i],CAPR.f[i]+CAPR.c[i]);
  let clipped=0;for(let i=0;i<m.signs[0];i++){if(CBf[i*7+2]>=0)assert(kept[i],'visible hull vertex culled');clipped+=kept[i];}
  assert(clipped<m.signs[0]);
  console.log('  modules',m.cells.length,'· triangles from 20 m',shown,'· from 460 m',far);
  console.log(id===4?'Aegis Spire':id?'Ark-0'+id:'Tribunal',cbo/84,'hull triangles, all '+FLEET_KITS+' detail levels passed');
}
`)(assert);

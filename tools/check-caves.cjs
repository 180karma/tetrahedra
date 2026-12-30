// Run with node tools/check-caves.cjs. Test the actual generator without WebGL.
const fs=require('node:fs'),assert=require('node:assert/strict');
const html=fs.readFileSync(__dirname+'/../index.html','utf8').replace(/\r/g,'');
for(const block of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new Function(block[1]);
function section(a,b){
  const i=html.indexOf(a),j=html.indexOf(b,i);
  assert(i>=0&&j>i,a);return html.slice(i,j);
}
const setup=section('const YOFF=','const MDEF=')+section('function xmur3','// simplex noise with its gradient')+
  section('const smooth=(a,b,x)','const clamp=(x,a,b)')+section('const clamp=(x,a,b)','\n')+
  section('const DEEP_BIOMES=','function denAt(');
// Generate the same dry hillside in every surface biome. Only the biome
// changes, so an entrance must still join the same hall and descend into it.
const entrances=new Function(setup+
  section('const BIO_OCEAN=','const BIO_NAMES=')+
  section('const HAB_MEADOW=','\n')+
  section('function biomeHabitat(','function guildAt(')+
  section('const entrancePlants=','const GLADE=')+
  section('const MOUTH_STYLES=','function climAt(')+
  section('function mouthMaterial(','function mouthPaint(')+`
  let CLGEN=1,CLLX,lastTemp=0,region=0;
  const CL={},climCompute=()=>Object.assign(CL,{wl:SEA,h:282,rt:0,nb:0}),
    biomeAt=()=>region,templeSiteAt=()=>null,springAt=()=>null,creekAt=()=>false,creekPrep=()=>{};
  SEEDN=9109;seedNoise(mulberry32(SEEDN));
  let forest;
  for(let n=0;n<100;n++){const a=deepHall(n,1);if(a.bio.forest){forest=a;break;}}
  const SPECIES=Array.from({length:NHAB},(_,hab)=>({id:hab,hab,cat:1})),BUSHSP=SPECIES,VINESP=SPECIES;
  return {NBIO,run(bio){
    region=bio;CLGEN++;wormCells.clear();wormRuns.clear();
    const M=mouthOf(112,112),a=M.hall;
    const profile=M.style,materials=[],air=[],heights=[];
    for(let j=-22;j<=22;j++){
      const x=M.x-M.uz*j,z=M.z+M.ux*j;
      climCompute();mouthCut(M,x,z);heights.push(CL.h);
      materials.push(mouthMaterial(M,0,Math.abs(j),M.y+j,.1,.1,j===0,false));
    }
    for(const s of wormRun(a.i,a.j).filter(s=>s.shelf)){
      for(const t of [0,.5,1]){
        const x=s.x+s.dx*t,z=s.z+s.dz*t,y=s.y+s.dy*t;
        climCompute();mouthCut(M,x,z);
        const ground=CL.h,c=hallColumn(x,z,ground);
        // Test a player-height gap near the route, including the rise onto the hall floor.
        const open=d=>c?hallDensity(c,y+d,ground-y-d):ground-y-d;
        air.push(Math.min(...[-3,0,3,6].map(d=>Math.max(open(d),open(d+1),open(d+2)))));
      }
    }
    const {x,z}=forest;
    const shaft=caveWindow(x,z,280,{bio,iceY:230});
    const wet=caveWindow(x,z,230,{bio,iceY:230});
    return {profile,materials,heights,air,shaft,wet,flora:gladeFlora(profile),where:[M.x,M.z,a.x,a.z]};
  }};
`)();
const shapes=new Set(),designs=new Set(),first=entrances.run(0);
for(let i=0;i<entrances.NBIO;i++){
  const {profile,materials,heights,air,shaft,wet,flora,where}=entrances.run(i);
  assert.equal(profile.bio,i);
  assert.deepEqual(where,first.where);
  assert(heights.every(Number.isFinite));
  assert(air.length>30&&air.every(d=>d<0),'passage blocked for biome '+i);
  assert(materials.every(m=>m>0&&profile.K.flat().includes(m)));
  assert.equal(wet,0);
  if(i===57||i===58)assert.equal(shaft,0);else assert(shaft>0);
  if(!profile.vines)assert.equal(flora.vine.length,0);
  assert(flora.ids.every(Number.isInteger));
  shapes.add(profile.shape);
  designs.add(JSON.stringify([profile.shape,profile.span,profile.rise,profile.K]));
}
assert.equal(designs.size,entrances.NBIO);
assert.deepEqual(entrances.run(0),first);
console.log(entrances.NBIO,'entrance profiles with',shapes.size,'arch shapes connected');

const api=new Function('emitV','childFrame','m3Y','CMAT','isTouch',setup+
  'const BIO_TEMPLE=57,BIO_ONSEN=58,mouthOf=()=>null,CLGEN=1,CL={},mouthProfile=()=>({shape:"round",span:1,rise:12});let CLLX;return {deepHall,hallColumn,hallDensity,caveWindow,wormCell,seed(n){SEEDN=n;seedNoise(mulberry32(n))},clear(){wormCells.clear();wormRuns.clear();deepHalls.clear()}}')(
  ()=>{},f=>f,()=>[],{ARMOR:1},false);
const {deepHall,hallColumn,hallDensity,caveWindow,wormCell}=api;
const kinds=new Map();
function sample(x,z){
  const c=hallColumn(x,z,265);
  return Array.from({length:224},(_,y)=>c?hallDensity(c,y,5):5);
}
for(const seed of [1,9109,-27441]){
  api.seed(seed);kinds.clear();
  for(let i=-6;i<6;i++)for(let j=-6;j<6;j++)for(const lower of [false,true]){
    const a=deepHall(i,j,lower);kinds.set(a.k,a);
    if(a.pool?.kind==='lava')assert(a.y<65);
    const d=sample(a.x,a.z);
    assert(d[a.y+5]<0&&d[0]>0&&d[a.y-9]>0);
    if(a.bio.forest){
      assert(caveWindow(a.x,a.z,264,{iceY:230})>0);
      const shaft=hallColumn(a.x,a.z,264,10);
      for(let y=a.y+1;y<=264;y++)assert(hallDensity(shaft,y,5)<0);
      assert.equal(caveWindow(a.x,a.z,229,{iceY:230}),0);
      assert.equal(caveWindow(a.x,a.z,264,{bio:57}),0);
    }
  }
  const before=sample(-112,55);
  api.clear();sample(-113,55);assert.deepEqual(sample(-112,55),before);
  // Flood-fill the carved air in nine cells with natural noise caves disabled.
  const W=168,H=116,stride=W*W,air=new Uint8Array(stride*H),queue=new Int32Array(air.length);
  const at=(x,y,z)=>x+W*z+stride*y;
  for(let z=1;z<W-1;z++)for(let x=1;x<W-1;x++){
    const c=hallColumn(2*x-112,2*z-112,265);if(!c)continue;
    for(let y=1;y<H-1;y++)if(hallDensity(c,y*2,5)<-.45)air[at(x,y,z)]=1;
  }
  let count=0;const add=i=>{if(air[i]===1){air[i]=2;queue[count++]=i;}};
  add(at(84,Math.round((deepHall(0,0).y+5)/2),84));
  for(let q=0;q<count;q++){const i=queue[q];add(i+1);add(i-1);add(i+W);add(i-W);add(i+stride);add(i-stride);}
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(const low of [true,false]){
    const a=deepHall(i,j,low);assert.equal(air[at((a.x+112)/2,Math.round((a.y+5)/2),(a.z+112)/2)],2,a.key);
  }
  console.log('Seed',seed,'connected all 18 halls across',count,'air samples');
}
assert.equal(kinds.size,17);
// Run the real chunk/slice loops on a dry, flat plateau. Verify the streaming
// budget cannot change the carved volume, rock material or pool coverage.
const terrain=setup+section('function noise3','function fbm2')+
  section('const GY=CH','// per-column surface materials')+
  section('function denAt','// ================= no natural ground')+
  section('function rawChunk','function genChunk')+
  section('const deepPlans=','// underground: solid rock')+
  section('function natPools','// the level of the natural water');
const generate=new Function('Worker',terrain+`
  const mouthOf=()=>null,BIO_TEMPLE=57,BIO_ONSEN=58,BIO_TI=40,BIO_POTASH=56,BIO_PEAKS=3,BIO_ICESPIKES=4,BIO_GLACIER=5;
  const CLGEN=1,mouthProfile=()=>({shape:"round",span:1,rise:12});let CLLX;
  const chunks=new Map(),mods=new Map(),ck=(x,z)=>x+'/'+z;
  const CL={wl:230,rt:0,isl:0,fl:265},lastMM=0,FCG=0,creekPrep=()=>{},creekCarve=(x,z,h)=>h,creekAt=()=>false;
  const nodeMat=()=>0,terrainAt=()=>265,bedAt=terrainAt,colSetup=()=>({bio:0,top:1,sub:2,subD:3,iceY:230});
  SEEDN=-27441;seedNoise(mulberry32(SEEDN));
  return (x,z,step,worker=false)=>{
    if(worker){
      caveWorker={postMessage(input){
        const receive=new Function('postMessage','let onmessage;'+caveWorkerSource()+';return onmessage')(postMessage);
        receive({data:structuredClone(input)});
      }};
    }
    const c=rawChunk(x>>4,z>>4);
    if(c.deepY<=205)natPools(c);
    if(worker&&c.deepY){
      if(!prepareCaveBatch(c,0))throw Error('worker failed');
      if(!deepPlan(c).job.data)throw Error('worker returned no density');
    }
    while(c.deepY)deepGen(c,Math.max(0,c.deepY-step),false);
    return c;
  };
  function postMessage(data){cavePending.data=data;cavePending=null;}
`)(class Worker{});
for(const h of kinds.values()){
  const full=generate(h.x,h.z,368),sliced=generate(h.x,h.z,20);
  const threaded=generate(h.x,h.z,16,true);
  for(const field of ['den','mat','pT','pT2'])assert.deepEqual(full[field],threaded[field]);
  assert.deepEqual(full.den,sliced.den);
  assert.deepEqual(full.mat,sliced.mat);
  assert.deepEqual(full.pT,sliced.pT);
  // Water stands at the hall's level and never over dry floor. Lava is not water.
  for(const T of [full.pT,full.pT2])if(T)for(const v of T)assert(v<0||v>20);
  if(h.pool?.kind==='lava'){const T=h.lower?full.pT2:full.pT;assert(!T||T.every(v=>v<0));}
  if(h.pool?.lake&&h.pool.kind==='water')assert((h.lower?full.pT2:full.pT)?.some(v=>v>h.y-4));
}
console.log('Full, worker and incremental generation match');

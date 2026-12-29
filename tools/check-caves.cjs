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
  section('const DEEP_BIOMES=','function denAt(')+section('function growGrotto','function drawGrotto');
const api=new Function('emitV','childFrame','m3Y','CMAT','isTouch',setup+
  'const BIO_TEMPLE=57,BIO_ONSEN=58;return {deepHall,hallColumn,hallDensity,caveWindow,wormCell,growGrotto,seed(n){SEEDN=n;seedNoise(mulberry32(n))},clear(){wormCells.clear();deepHalls.clear()}}')(
  (...args)=>{vertices++;assert(args.slice(1,7).every(Number.isFinite));},f=>f,()=>[],{ARMOR:1},false);
const {deepHall,hallColumn,hallDensity,caveWindow,wormCell,growGrotto}=api;
let vertices=0;
const kinds=new Map();
function sample(x,z){
  const c=hallColumn(x,z,265);
  return Array.from({length:224},(_,y)=>c?hallDensity(c,y,5):5);
}
for(const seed of [1,9109,-27441]){
  api.seed(seed);kinds.clear();
  for(let i=-6;i<6;i++)for(let j=-6;j<6;j++)for(const lower of [false,true]){
    const a=deepHall(i,j,lower);kinds.set(a.k,a);
    if(a.bio.pool==='lava')assert(a.y<65);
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
assert.equal(kinds.size,13);
for(const a of kinds.values()){
  const cx=(a.x+17)>>4,cz=a.z>>4,den=new Int8Array(368*256);
  for(let k=0;k<256;k++){
    const col=sample(cx*16+(k&15),cz*16+(k>>4));
    for(let y=0;y<224;y++)den[k+y*256]=Math.round(col[y]*10);
  }
  const chunk={cx,cz,den,gh:new Float32Array(256).fill(260),deepY:0};
  const start=vertices;
  growGrotto(chunk,{lights:[],center:a.y,far:false});
  const close=vertices-start;
  growGrotto(chunk,{lights:[],center:a.y,far:true});
  assert(vertices-start-close<=close);
}
assert(vertices>0&&vertices%3===0);
console.log(kinds.size,'biomes,',vertices/3,'detail triangles sampled');

// Run the real chunk/slice loops on a dry, flat plateau. Verify the streaming
// budget cannot change the carved volume, rock material or pool coverage.
const terrain=setup+section('function noise3','function fbm2')+
  section('const GY=CH','// per-column surface materials')+
  section('function denAt','// ================= no natural ground')+
  section('function rawChunk','function genChunk')+
  section('function deepGen','// underground: solid rock')+
  section('function natPools','// the level of the natural water');
const generate=new Function(terrain+`
  const BIO_TEMPLE=57,BIO_ONSEN=58,BIO_TI=40,BIO_POTASH=56,BIO_PEAKS=3,BIO_ICESPIKES=4,BIO_GLACIER=5;
  const chunks=new Map(),mods=new Map(),ck=(x,z)=>x+'/'+z;
  const CL={wl:230,rt:0},lastMM=0,FCG=0,creekPrep=()=>{},creekCarve=(x,z,h)=>h,creekAt=()=>false;
  const nodeMat=()=>0,terrainAt=()=>265,colSetup=()=>({bio:0,top:1,sub:2,subD:3,iceY:230});
  SEEDN=-27441;seedNoise(mulberry32(SEEDN));
  return (x,z,step)=>{
    const c=rawChunk(x>>4,z>>4);
    if(c.deepY<=205)natPools(c);
    while(c.deepY)deepGen(c,Math.max(0,c.deepY-step),false);
    return c;
  };`)();
for(const h of kinds.values()){
  const full=generate(h.x,h.z,368),sliced=generate(h.x,h.z,20);
  assert.deepEqual(full.den,sliced.den);
  assert.deepEqual(full.mat,sliced.mat);
  assert.deepEqual(full.pT,sliced.pT);
  if(h.bio.pool==='water')assert(full.pT?.[136]>h.y-4);
  if(h.bio.pool==='lava')assert(!full.pT||full.pT[136]>140);
}
console.log('Full and incremental generation match');

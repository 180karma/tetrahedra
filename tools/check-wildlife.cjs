// node tools/check-wildlife.cjs
// Exercise the game functions directly, without a browser or installed packages.
const fs=require('fs'),h=fs.readFileSync(__dirname+'/../index.html','utf8').replace(/\r/g,''),assert=require('node:assert/strict');
function slice(a,b='\n'){let i=h.indexOf(a),j=h.indexOf(b,i);if(i<0||j<i)throw Error(a);return h.slice(i,j)+'\n'}
const fn=n=>slice('function '+n+'(','\n}')+'}\n';
let src=slice('const YOFF=','const MDEF=')+
  slice('function xmur3','// simplex noise with its gradient')+
  slice('const smooth=(a,b,x)','const clamp=(x,a,b)')+
  slice('const clamp=(x,a,b)')+
  slice('const DEEP_BIOMES=','function denAt(')+'const BIO_NAMES=Array(18).fill("Forest");'+
  slice('const E_H2O=')+
  slice('const E_TI=')+
  slice('const wildSpecialists=', 'function wildTraits')+
  slice('const marineBase=','function marineType')+
  slice('const GENO_BASE=','function wildPatch')+
  slice('const wildFrames=','// Each wing emits its spar')+
  fn('longLandTail')+
  fn('tailRest')+
  slice('function denFloor','function wildSpawn(');

src+=slice('const CONSUMABLES=','\n];')+'\n];'+
  slice('const defaultElem=')+
  slice('function removeProp(','let target=null,toolTick')+
  fn('craftConsumable')+
  fn('canAffordInputs')+
  fn('addElem')+
  fn('wildDamage')+
  fn('wildAction')+
  fn('wildHunt')+
  fn('grantDigElements');
const run=code=>new Function('assert',src+code)(assert);
run(`
seedStr="test";const wildTypes=new Map(),isOceanB=b=>b===0,homeCalm=()=>false,PERCH_LINKS=18,INSECT_HIND=.24;
let totals={},beaks=0,caves=0,forms=new Set();
for(let i=0;i<240;i++){
 const slot=i%8,id=genoType(i*777,i*83,i%17,slot),t=genomeType(id);
 assert(!isMarine(id));assert(!!t.cave===(slot>=6));
 if(t.cave){caves++;assert(t.temper===(slot===6?'Aggressive':'Neutral'))}
 forms.add(t.form);
 for(const d of [1,0,'mid','far',...(t.parts?[-1]:[])]){
 const mesh=wildModel(t,d),V=mesh.vertices,I=mesh.indices;
 assert.strictEqual(mesh,wildModel(t,d));assert(I.length>0&&I.length%3===0&&I.every(k=>k<V.length));
 assert(V.every(v=>Number.isFinite(v.x+v.y+v.z+v.nx+v.ny+v.nz)),[t.form,d]);
 if(d===1){assert(V.some(v=>v.plate===40),t.form);if(t.genes.beak){
 beaks++;assert(V.some(v=>v.plate===41&&v.mandible===1));assert(V.some(v=>v.plate===41&&!v.mandible));}}
 totals[d]=(totals[d]||0)+I.length/3;
 }
 wildTypes.clear();
}
assert(beaks>0&&caves===60);
assert(totals[1]>totals[0]&&totals[0]>totals.mid&&totals.mid>totals.far);
console.log('240 genomes passed across',forms.size,'forms including',beaks,'beaks and',caves,'cave animals');
`);

// Flat cave floor at 65.76 m, independently switchable flooding and obstruction.
run(`
seedStr='abc';
let saveDirty=false,items=0,wet=false,visible=true;
const wildTypes=new Map(),isOceanB=()=>false,homeCalm=()=>false,PERCH_LINKS=18,INSECT_HIND=.24;
const wild={time:20,animals:[],cool:{},meat:0},P={x:0,y:66,z:0,yaw:0},wildDistance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const densAt=(x,y,z)=>Math.max(65.76-y,y-70),ghAt=()=>280,waterAt=()=>wet,caveBasin=()=>null,rockSolid=()=>false,structSolidAt=()=>false,templeBodyBlocked=()=>false,enemyLineOfSight=()=>visible;
const wildType=id=>wildTypes.get(id)||genomeType(id),wildIndividual=a=>wildType(a.type),wildFall=()=>{},animalVoice=()=>{},wildBleed=()=>{},surfaceY=()=>300,waterTop=()=>0,wildRide=null,wildTarget=()=>wild.animals[0];
const LORE={elem:defaultElem()},ALL_EL=Array(18).fill(['','item']),VITAL={maxEnergy:100,energy:0},removed=new Set(),burst=()=>{},toast=()=>{},sfx=()=>{},updateVitalsUI=()=>{},addXP=()=>{},hasBlueprint=()=>true,addItem=()=>items++;
assert.equal(LORE.elem[E_SHARD],0);assert(!craftConsumable('batteryPack'));
removeProp({props:[]},{id:1,type:'crystal'},true);assert.equal(LORE.elem[E_SHARD],3);
assert(craftConsumable('batteryPack'));assert.equal(items,1);assert.equal(LORE.elem[E_SHARD],2);
grantDigElements(M_CRYSTAL,1);assert.equal(LORE.elem[E_SHARD],5);
wet=true;spawnCaveWildlife(new Set());assert.equal(wild.animals.length,0);wet=false;
visible=false;spawnCaveWildlife(new Set());assert.equal(wild.animals.length,0);visible=true;
spawnCaveWildlife(new Set());assert.equal(wild.animals.length,5);
let n=0;
for(let j=0;j<60;j++){
 for(const a of wild.animals){
   assert(Math.abs(a.y-65.76)<.001);
   const t=wildIndividual(a);assert(t.cave);if(t.temper==='Aggressive'){
     n++;
     if(wildDistance(a,P)<18){
       assert.strictEqual(wildHunt(a,t,wildDistance(a,P)),P);
       visible=false;wild.time+=.3;
       assert.equal(wildHunt(a,t,wildDistance(a,P)),null);
       visible=true;
     }
   }
 }
 const a=wild.animals[0];wildDamage(a,10000,false,null,true);assert.equal(a.mode,'Dead');
 const e=a.mineral,amt=LORE.elem[e];assert([E_CU,E_S,E_P,E_SHARD].includes(e));
 wildAction('butcher',0);assert.equal(LORE.elem[e],amt+1);
 wild.animals=[];P.x+=130;spawnCaveWildlife(new Set());
}
assert(n>180&&n<270);
console.log('loot, mining, crafting, footing, line of sight, spawn cap OK, aggressive',n);
`);

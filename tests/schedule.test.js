const S=require('../schedule.js');const assert=require('assert');
const day='s'.repeat(14)+'f'.repeat(4)+'w'.repeat(7)+'ff'+'w'.repeat(7)+'f'.repeat(12)+'ss';
const we='s'.repeat(16)+'f'.repeat(30)+'ss';assert(day.length==48&&we.length==48);
const avail=[day,day,day,day,day,we,we];const base={avail,busy:[],blocks:[],now:0,brk:15,cap:360};
const D=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];const t=u=>D[u/96|0]+' '+String((u%96)/4|0).padStart(2,0)+':'+String(u%4*15).padStart(2,0);
function check(inp,r){const all=[...inp.blocks,...r.blocks].sort((a,b)=>a.s-b.s);const load=Array(7).fill(0);
 all.forEach((b,i)=>{if(i){const p=all[i-1];assert(b.s>=p.s+p.n,'overlap');if((p.s/96|0)==(b.s/96|0))assert(b.s-p.s-p.n>=inp.brk/15,'break')}});
 r.blocks.forEach(b=>{const j=inp.jobs.find(j=>j.id==b.ref);assert(b.s>=inp.now);assert(b.s+b.n<=(j.end??672),'late');
  for(let u=b.s;u<b.s+b.n;u++){assert(S.usable(j.where||'work',S.letter(inp.avail,u)));assert(!inp.busy.some(e=>u>=e.s&&u<e.s+e.n));if(S.letter(inp.avail,u)=='w')load[u/96|0]+=15}});
 if(!inp.blocks.length)assert(load.every(l=>l<=inp.cap));
 inp.jobs.forEach(j=>{const got=r.blocks.filter(b=>b.ref==j.id).reduce((a,b)=>a+b.n*15,0)+(r.miss.find(m=>m.id==j.id)?.min||0);const want=S.chunks({pri:2,...j}).reduce((a,b)=>a+b*15,0);assert.equal(got,want)})}
const show=(n,i)=>{const r=S.plan(i);check(i,r);console.log('\n'+n);r.blocks.forEach(b=>console.log(' ',t(b.s),'-',t(b.s+b.n).slice(4),b.ref));console.log('  miss',JSON.stringify(r.miss))};
show('normal',{...base,busy:[{s:96+40,n:4}],jobs:[{id:'essay',need:300,sess:90,split:true,dated:true,end:2*96+68,pri:2},{id:'report',need:240,sess:90,split:true,dated:true,end:5*96,pri:3},{id:'run',need:135,sess:45,fixed:true,goal:true,where:'free',pref:'eve'},{id:'read',need:300,sess:60,split:true,goal:true},{id:'admin',need:60,sess:90,split:true,pri:1}]});
show('overload Tue',{...base,jobs:[{id:'low',need:600,sess:90,split:true,dated:true,end:96,pri:1},{id:'high',need:300,sess:90,split:true,dated:true,end:2*96,pri:3}]});
show('nosplit',{...base,jobs:[{id:'exam',need:300,sess:60,split:false}]});
show('midweek',{...base,now:3*96+50,blocks:[{ref:'x',s:4*96+36,n:6}],jobs:[{id:'x',need:120,sess:60,split:true},{id:'g',need:180,sess:60,fixed:true,goal:true}]});
let s=7;const rnd=n=>(s=(s*16807)%2147483647)%n;const t0=Date.now();
for(let k=0;k<400;k++){const jobs=Array.from({length:1+rnd(9)},(_,i)=>{const goal=rnd(3)==0;const sess=[30,45,60,90,120][rnd(5)];return{id:'j'+i,need:goal?sess*(1+rnd(5)):15*(1+rnd(30)),sess,split:rnd(5)>0,fixed:goal&&rnd(2)==0,goal,dated:!goal&&rnd(2)==0,end:rnd(2)?672:96+rnd(576),pri:1+rnd(3),where:['work','free','any'][rnd(3)],pref:['any','am','pm','eve'][rnd(4)]}});
 const inp={...base,brk:[0,15,30][rnd(3)],cap:[240,360,480][rnd(3)],now:rnd(400),busy:Array.from({length:rnd(4)},()=>({s:rnd(660),n:1+rnd(8)})),jobs};check(inp,S.plan(inp))}
console.log('400 random weeks ok, ms each',(Date.now()-t0)/400);
console.log(S.share(1200,1800,5400,15),S.share(10*60,1800,7200,60),S.share(45,100,900,60),S.share(600,1800,1890,15));

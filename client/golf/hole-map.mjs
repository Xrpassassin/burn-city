import {modelFor,bearing,distance} from './course.mjs';
import {createPractice,CLUBS} from './physics.mjs';

// Never advance or reconfigure the player's practice or round.
export function predict(course,{ball,wind},{club,aim,power,spin}){
  const sim=createPractice({course,wind}),s=sim.state;
  Object.assign(s.ball,ball);
  if(!sim.start(club,bearing(ball,course.pin)+aim,power,{spin}))return null;
  const {inside}=modelFor(course),path=[{x:ball.x,z:ball.z}];
  let bounce=null;
  // 30 s guard exceeds the engine's 25 s rest limit plus the swing.
  for(let i=0;i<300;i++){
    sim.advance(.1);
    const {x,z}=s.ball,shot=s.shot;
    if(!bounce&&shot.firstLanding&&inside(shot.firstLanding.x,shot.firstLanding.z)){
      bounce={...shot.firstLanding};
      path.push(bounce);
    }
    if(shot.waterHazard){path.push(shot.waterHazard);return {path,bounce,end:null,out:false,water:shot.waterHazard};}
    // Physics has already returned the ball to its previous lie on OOB.
    if(shot.outOfBounds)return {path,bounce,end:null,out:true};
    if(s.phase==='moving'||s.phase==='holed'||s.phase==='ready')path.push({x,z});
    if(s.phase==='ready'||s.phase==='holed')return {path,bounce,end:{x,z},out:false};
  }
  return null;
}

const width=144,height=240;
export function projection({minX,maxX,minZ,maxZ}){
  // Looking along +Z, the Three camera sees positive X on the left.
  const scale=Math.min((width-16)/(maxX-minX),(height-20)/(maxZ-minZ));
  const cx=(maxX+minX)/2,cz=(maxZ+minZ)/2;
  return {
    project:({x,z})=>[width/2+(cx-x)*scale,height/2+(cz-z)*scale],
    world:(u,v)=>[cx+(width/2-u)/scale,cz+(height/2-v)/scale]
  };
}

const terrain=new WeakMap();
function baseMap(course,world){
  if(terrain.has(course))return terrain.get(course);
  const base=document.createElement('canvas');
  base.width=width;base.height=height;
  const ctx=base.getContext('2d'),{inside,surfaceAt}=modelFor(course);
  const palette={rough:'#245444',fairway:'#55975b',green:'#a4d679',sand:'#f2cc8a',tee:'#84b283',water:'#397e9b'};
  for(let v=0;v<height;v++)for(let u=0;u<width;u++){
    const [x,z]=world(u+.5,v+.5);
    if(!inside(x,z))continue;
    ctx.fillStyle=palette[surfaceAt(x,z)];
    ctx.fillRect(u,v,1,1);
  }
  terrain.set(course,base);
  return base;
}

function draw(canvas,course,ball,estimate){
  const ctx=canvas.getContext('2d'),{project,world}=projection(course.bounds);
  ctx.setTransform(2,0,0,2,0,0);
  ctx.clearRect(0,0,width,height);
  ctx.drawImage(baseMap(course,world),0,0);
  const {path,bounce,end,water}=estimate;
  function line(points,color,dashes){
    ctx.beginPath();
    for(const p of points)ctx.lineTo(...project(p));
    ctx.setLineDash(dashes);ctx.strokeStyle=color;ctx.lineWidth=2;ctx.stroke();ctx.setLineDash([]);
  }
  const i=path.indexOf(bounce);
  if(i>0)line(path.slice(0,i+1),'#ffdf89',[4,3]);
  line(path.slice(Math.max(0,i)),water?'#ffab80':bounce||end?'#befaff':'#ffab80',[]);
  ctx.lineWidth=1.6;ctx.strokeStyle='#09241f';
  const [tx,ty]=project(course.tee),[px,py]=project(course.pin);
  ctx.fillStyle='#fff';ctx.fillRect(tx-4,ty-1,8,3);
  ctx.beginPath();ctx.moveTo(px,py);ctx.lineTo(px,py-13);ctx.stroke();
  ctx.fillStyle='#ff8264';ctx.fillRect(px,py-13,10,6);ctx.strokeRect(px,py-13,10,6);
  function dot(p,r,color){
    ctx.beginPath();ctx.arc(...project(p),r,0,2*Math.PI);
    ctx.fillStyle=color;ctx.fill();ctx.stroke();
  }
  if(bounce)dot(bounce,7,'#ffdb76');
  if(end)dot(end,4.5,'#88f5ff');
  if(water)dot(water,4.5,'#ff8264');
  dot(ball,4,'white');
}

export function mountMap(button,read,signal){
  const canvas=button.querySelector('canvas'),title=button.querySelector('strong');
  const carry=button.querySelector('.carry'),total=button.querySelector('.total');
  let timer,last,estimate,open=!matchMedia('(max-height:600px), (max-width:350px)').matches;
  function report(){
    timer=null;
    const {course,state,shot,gesture}=read();
    if(!open||state.phase!=='ready'){button.setAttribute('aria-busy','false');return;}
    const {ball,wind}=state;
    const key=JSON.stringify([course.id,ball.x,ball.y,ball.z,wind.x,wind.z,shot]);
    if(last!==key){
      estimate=predict(course,state,shot);
      last=key;
      if(estimate)draw(canvas,course,ball,estimate);
    }
    canvas.hidden=!estimate;
    const metres=p=>Number(distance(ball,p).toFixed(1))+' m';
    title.textContent=gesture?shot.power+'% guide −':'Estimate −';
    carry.textContent=!estimate?'Unavailable':shot.club==='putter'?'Roll only':estimate.bounce?'Carry '+metres(estimate.bounce):'Carry off map';
    total.textContent=!estimate?'':estimate.water?'Water hazard':estimate.out?'Out of bounds':'Total '+metres(estimate.end);
    const note=gesture?'Nominal straight shot. Your flick changes power, direction and curve.':'Estimated shot.';
    const finish=estimate?.end?' Finish on '+modelFor(course).surfaceAt(estimate.end.x,estimate.end.z)+', '+Number(distance(estimate.end,course.pin).toFixed(1))+' m from pin.':'';
    button.title=note+(course.river?' White ball, red flag, gold first contact, blue finish, red dot marks predicted water contact.':' White ball, red flag, gold first bounce, blue finish.')+' Minimize map.';
    const club=CLUBS.find(c=>c.id===shot.club)?.label??shot.club;
    const lie=modelFor(course).surfaceAt(ball.x,ball.z);
    button.setAttribute('aria-label',button.title+' '+shot.power+'% power. '+carry.textContent+'. '+total.textContent+finish+' Club: '+club+'. Lie: '+lie+'. Aim: '+shot.aim+'°. Spin: '+shot.spin+'.');
    button.setAttribute('aria-busy','false');
  }
  function update(){
    button.hidden=read().state.phase!=='ready';
    if(button.hidden||!open){clearTimeout(timer);timer=null;button.setAttribute('aria-busy','false');return;}
    // A previously rendered forecast is stale until the coalesced update.
    // Announce that state rather than claiming the old label is current.
    button.setAttribute('aria-busy','true');
    if(timer==null)timer=setTimeout(report,80);
  }
  function toggle(){
    button.setAttribute('aria-expanded',String(open));
    if(!open){
      button.title='Show hole map';
      button.setAttribute('aria-label',button.title);
      title.textContent='Map +';
    }
    update();
  }
  signal?.addEventListener('abort',()=>clearTimeout(timer),{once:true});
  button.addEventListener('click',()=>{open=!open;toggle()},{signal});
  toggle();
  return update;
}

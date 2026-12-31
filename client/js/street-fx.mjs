// Street FX: "AAA visual cue" pass for the City streets (Derrik, Dec 31 2026, from the 10-trick cheat sheet he shared).
// Every cue lives INSIDE shaders the City already compiles at boot (roads, building bases, the river), so it costs
// 0 extra draw calls and 0 extra programs. The only new program is the optional light-shaft ShaderPass (desktop high tier),
// warmed at boot against the composer's render target.
//
//  - wet asphalt (02 "Make It Rain"): damp darkening, puddles pooled in shallow dips / gutters / tyre ruts, broken up
//    by dry grit, view-dependent sky + city-glow reflection, sun glint, rain ripples. Follows the MARKET weather: it only
//    READS the shared `wet` / `storm` / `flash` uniforms (app.js owns them; never written here).
//  - wear & grime (04 "Destroy Perfection"): gutter grime, lane oil stains, repair patches, chipped curb tops, dirty curb
//    seams, sidewalk grime by the curb and the building line, a polished walking line, grimy + rain-splashed building bases.
//  - aerial perspective (03 "Create Endless Depth"): far streets and buildings lose contrast and shift toward sky blue.
//  - depth-tinted water (05 "Make Water Breathe"): the river ring goes shallow aqua at the banks, deep blue mid-channel,
//    with foam patches that drift and break apart at the banks.
//  - light shafts (09 "Give Light a Shape"): screen-space radial scatter from the sun, occluded by towers (bright sky
//    pixels only), desktop 'high' tier only.
//
// Flags: ?streetfx=0 turns everything off (shader text byte-identical to before). Per cue: ?sfxwet=0 ?sfxwear=0
// ?sfxfade=0 ?sfxwater=0 ?sfxshafts=0. Low tier (iPhone SE class) gets the cheap variant of each cue and no shafts.
// Rules kept: no lights, no per-model constants in shader text (one string per tier), #include lines untouched.

export function streetFxConfig(search = (typeof location !== 'undefined' ? location.search : ''), tier = 'medium') {
  const q = new URLSearchParams(search || '');
  const on = q.get('streetfx') !== '0';
  const f = k => on && q.get('sfx' + k) !== '0';
  const low = tier === 'low';
  return { on, tier, low, wet: f('wet'), wear: f('wear'), fade: f('fade'), water: f('water'), shafts: f('shafts') && tier === 'high' };
}

// shared helpers (need NOISE's h21/vn from app.js in the same fragment shader)
const COMMON = (cfg) => `
vec3 sfxSky(vec3 R,float day,float storm){float y=clamp(R.y,0.,1.);
 vec3 n=mix(vec3(.05,.035,.06),vec3(.012,.018,.05),y);vec3 d=mix(vec3(.62,.74,.88),vec3(.16,.36,.74),pow(y,.55));
 vec3 s=mix(n,d*.8,day)+vec3(1.,.42,.12)*exp(-(y-.03)*(y-.03)/.0049)*mix(.55,.12,day);return s*(1.-.55*storm);}
vec3 sfxAerial(vec3 c,vec3 W,float day,float storm){${cfg.fade ? `
 float f=smoothstep(70.,560.,length(cameraPosition-W))*(.3-.12*storm);
 vec3 hz=mix(vec3(.028,.036,.075),vec3(.42,.51,.64),day);float l=dot(c,vec3(.299,.587,.114));
 c=mix(c,mix(vec3(l),c,.55),f);c=mix(c,hz*.62+c*.38,f*.55);` : ''}
 return c;}
`;

function roadChunks(cfg) {
  const wear = !cfg.wear ? '' : cfg.low ? `
 if(e<0.)c*=1.-.26*smoothstep(-.9,0.,e)*(.5+.5*n1);
 else if(e<.28)c*=1.-.3*(1.-smoothstep(0.,.07,e));
 else c*=1.-.2*(1.-smoothstep(0.,.35,e-.28))*(.5+.5*n1);` : `
 float n2=vn(p*3.7);
 if(e<0.){
  c*=1.-.28*smoothstep(-.9,0.,e)*(.5+.5*n1);
  float oil=exp(-(a-1.25)*(a-1.25)/.05)*smoothstep(.55,.8,vn(vec2(v*.45,a*3.)));c*=1.-.24*oil;
  vec2 pc=p/6.5,cl=floor(pc),pf=fract(pc);float ph=step(.91,h21(cl+3.1));
  float inP=ph*step(.12,pf.x)*step(pf.x,.72)*step(.18,pf.y)*step(pf.y,.62);
  float seam=ph*(1.-inP)*step(.1,pf.x)*step(pf.x,.74)*step(.16,pf.y)*step(pf.y,.64);
  c=mix(c,c*vec3(1.14,1.12,1.08)+.003,inP*.85);c*=1.-.35*seam;}
 else if(e<.28){
  float chip=smoothstep(.62,.7,vn(vec2(v*2.3,e*9.))+n2*.12)*(1.-smoothstep(.12,.2,e));c=mix(c,c*1.4+vec3(.012),chip);
  c*=1.-.36*(1.-smoothstep(0.,.07,e))*(.6+.4*n2);
  c*=1.-.25*smoothstep(.7,.9,vn(vec2(v*.8,1.7)))*(1.-smoothstep(.05,.25,e));}
 else{float u=e-.28;
  c*=1.-.22*(1.-smoothstep(0.,.35,u))*(.5+.5*n1);
  c*=1.-.24*smoothstep(1.45,2.,u)*(.55+.45*vn(p*1.3));
  c*=1.+.09*exp(-(u-1.)*(u-1.)/.18)*(n2-.35);
  c*=1.-.4*step(.988,h21(floor(p*5.)));}`;
  const wet = !cfg.wet ? '' : cfg.low ? `
 if(wet>.01){c*=1.-(e<0.?.12:.28)*wet;
  float pud=smoothstep(mix(.86,.52,wet),mix(.92,.58,wet),vn(p*.16)+(e<0.?smoothstep(-1.2,-.05,e)*.25:-.3))*wet;
  vec3 V=normalize(cameraPosition-W);float fr=.04+.96*pow(1.-clamp(V.y,0.,1.),5.);
  c=mix(c,c*.55,pud*.6)+sfxSky(vec3(-V.x,V.y,-V.z),day,storm)*fr*(pud*.8+.1*wet)*(1.+1.2*(1.-day));}` : `
 if(wet>.01){c*=1.-(e<0.?.14:.3)*wet;
  float dip=vn(p*.16)*.55+vn(p*.47)*.3+vn(p*3.7)*.15;
  float gut=e<0.?smoothstep(-1.2,-.05,e):0.;float rut=e<0.?exp(-(abs(a-1.25)-.5)*(abs(a-1.25)-.5)/.03):0.;
  float lv=mix(.86,.5,wet),pud=smoothstep(lv,lv+.06,dip+gut*.28+rut*.12);
  pud*=smoothstep(.12,.32,vn(p*7.3));pud*=(e>0.&&e<.28)?.3:1.;pud*=wet;
  vec3 V=normalize(cameraPosition-W);float fr=.04+.96*pow(1.-clamp(V.y,0.,1.),5.);
  vec3 Rf=vec3(-V.x,V.y,-V.z);Rf.xz+=(vec2(vn(p*5.+t*1.7),vn(p*5.3-t*1.9))-.5)*(.03+.09*storm)*(1.-pud*.6);Rf=normalize(Rf);
  vec3 refl=sfxSky(Rf,day,storm)+vec3(.6,.65,1.)*flash*.6+vec3(1.,.9,.75)*pow(max(dot(Rf,sunD),0.),48.)*day*(1.-storm)*1.6;
  refl+=(vec3(1.,.5,.18)*.22*smoothstep(1.,2.4,a)*(e<0.?1.:0.)+vec3(.5,.22,.85)*.14*vn(vec2(v*.07,a*.3)))*(1.-day);
  c=mix(c,c*.55,pud*.6);c+=refl*fr*(pud*.85+.1*wet*(1.-pud))*(e<0.?1.:.7)*(1.+1.2*(1.-day));}`;
  if (!cfg.on || (!cfg.wet && !cfg.wear && !cfg.fade)) return { vpars: '', vmain: '', fpars: '', fmain: '' };
  return {
    vpars: 'varying vec3 sfxW;',
    vmain: 'sfxW=(modelMatrix*vec4(position,1.)).xyz;',
    fpars: `uniform float storm,flash;uniform vec3 sunD;varying vec3 sfxW;${COMMON(cfg)}
vec3 sfxStreet(vec3 c,vec3 W,float e,float a,float v,float day,float wet,float t){vec2 p=W.xz;float n1=vn(p*.9);${wear}${wet}
 return sfxAerial(c,W,day,storm);}`,
    fmain: 'c=sfxStreet(c,sfxW,e,a,v,day,wet,t);',
  };
}

function baseChunks(cfg) {
  if (!cfg.on || (!cfg.wear && !cfg.wet && !cfg.fade)) return { fpars: '', fmain: '' };
  const grime = (cfg.wear || cfg.wet) ? `
 if(abs(N.y)<.6&&W.y<4.){float hx=abs(N.x)>abs(N.z)?W.z:W.x;${cfg.wear ? `
  float g=(1.-smoothstep(0.,1.3,W.y))*(.55+.45*vn(vec2(hx*1.3,W.y*2.)));${cfg.low ? `o*=1.-.34*g;` : `
  float drip=smoothstep(.62,.9,vn(vec2(hx*2.6,W.y*.35)))*(1.-smoothstep(.4,3.4,W.y));o*=1.-.36*g-.16*drip;`}` : ''}${cfg.wet ? `
  o*=1.-.3*sfxWet*(1.-smoothstep(0.,.6,W.y));` : ''}}` : '';
  return {
    fpars: `uniform float sfxWet,storm;${COMMON(cfg)}
vec3 sfxBase(vec3 o,vec3 W,vec3 N,float day){${grime}
 return sfxAerial(o,W,day,storm);}`,
    fmain: 'o=sfxBase(o,wp,N,day);',
  };
}

function waterChunks(cfg) {
  if (!cfg.on || !cfg.water) return { fpars: '', fmain: '' };
  return {
    fpars: `uniform float storm;
vec3 sfxWater(vec3 c,float r,float a,float t,float day){float dep=clamp(1.-abs(r-81.)/6.,0.,1.);
 vec3 sh=mix(vec3(.02,.16,.16),vec3(.18,.52,.5),day),dp=mix(vec3(0.,.02,.06),vec3(.02,.12,.26),day);
 c=mix(c,c*.45+mix(sh,dp,smoothstep(0.,.75,dep)),.55);${cfg.low ? '' : `
 float bank=1.-smoothstep(0.,1.6,min(abs(r-75.),abs(r-87.)));
 float foam=bank*smoothstep(.58,.82,vn(vec2(a*130.,r*1.3)+vec2(t*.35,0.))+.15*sin(t*.9+a*40.))*(.6+.4*storm);
 c=mix(c,vec3(.75,.82,.85)*mix(.35,1.,day),foam*.55);`}
 return c;}`,
    fmain: 'c=sfxWater(c,r,a,t,day);',
  };
}

// One call per boot: every chunk string is fixed for this tier + flags, so each host keeps ONE program.
export function streetFxChunks(tier, search) {
  const cfg = streetFxConfig(search, tier);
  return { cfg, road: roadChunks(cfg), base: baseChunks(cfg), water: waterChunks(cfg) };
}

// ---------- light shafts: one screen-space ShaderPass after `sanitize` (desktop high tier only) ----------
const SHAFT_FRAG = `uniform sampler2D tDiffuse;uniform vec2 sun;uniform float k,asp;varying vec2 vUv;
void main(){vec4 base=texture2D(tDiffuse,vUv);if(k<.001){gl_FragColor=base;return;}
 vec2 d=(vUv-sun)*(.9/20.);vec2 q=vUv;float dec=1.,acc=0.;
 for(int i=0;i<20;i++){q-=d;vec3 s=texture2D(tDiffuse,clamp(q,0.,1.)).rgb;acc+=max(dot(s,vec3(.299,.587,.114))-.6,0.)*dec;dec*=.93;}
 float fall=1.-smoothstep(0.,.95,length((vUv-sun)*vec2(asp,1.)));
 base.rgb+=vec3(1.,.86,.64)*acc*(k/20.)*fall;gl_FragColor=base;}`;

export function installStreetShafts(THREE, ShaderPass, c, cfg) {
  if (!cfg || !cfg.shafts || !c || !c.comp || !c.sanitize) return null;
  const { comp, R, C, U } = c;
  const uni = { tDiffuse: { value: null }, sun: { value: new THREE.Vector2(.5, .5) }, k: { value: 0 }, asp: { value: innerWidth / innerHeight } };
  // a real ShaderMaterial so ShaderPass keeps these uniform objects (a plain object would be cloned)
  const pass = new ShaderPass(new THREE.ShaderMaterial({ uniforms: uni,
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: SHAFT_FRAG }));
  pass.enabled = false;
  const at = comp.passes.indexOf(c.sanitize);
  comp.insertPass(pass, at >= 0 ? at + 1 : 1);
  const warm = (async () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), pass.material), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), rt0 = R.getRenderTarget();
    try { R.setRenderTarget(comp.readBuffer); const job = R.compileAsync ? R.compileAsync(m, cam) : R.compile(m, cam); R.setRenderTarget(rt0); await job; } catch (e) { R.setRenderTarget(rt0); }
    m.geometry.dispose(); })();
  const P = new THREE.Vector3(), F = new THREE.Vector3();
  let kk = 0;
  const tick = (dt) => {
    const sunD = U.sunD.value, day = U.day.value, storm = U.storm.value;
    const cityView = comp.passes[0] && comp.passes[0].scene === c.S && !window.__cityPaused && !window.__estatesIslandLive?.active && !window.__burnTowerOpen;
    P.copy(C.position).addScaledVector(sunD, 1000).project(C);
    C.getWorldDirection(F);
    const facing = F.dot(sunD);
    const onScreen = facing > 0 && Math.abs(P.x) < 1.6 && Math.abs(P.y) < 1.6 ? (1 - Math.max(0, Math.max(Math.abs(P.x), Math.abs(P.y)) - 1) / .6) : 0;
    const target = cityView && sunD.y > -.02 ? .55 * Math.min(1, day * 1.4) * onScreen * (1 - .6 * storm) * Math.min(1, facing * 2) : 0;
    kk += (target - kk) * Math.min(1, (dt || .016) * 3);
    uni.k.value = kk; uni.sun.value.set(P.x * .5 + .5, P.y * .5 + .5); uni.asp.value = innerWidth / innerHeight;
    pass.enabled = kk > .004;
  };
  (window.__preRender ||= []).push(tick);
  return { pass, uniforms: uni, warm, tick };
}

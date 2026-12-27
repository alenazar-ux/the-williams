{
const T=window.THREE,$=i=>document.getElementById(i);
if(!T||!window.Figuren)$('spielen').textContent='Bitte neu laden';
else{
const TAU=Math.PI*2;let HDR=true;
// ---------- Licht und Oberflächen, Teil 1: Rauschen, Nebel, weiche Schatten, Materialien
T.ColorManagement.legacyMode=false;// Farben wie auf dem Bildschirm angeben, gerechnet wird linear
// Rauschen: Gitter mit Zufallswerten, mehrere Lagen übereinander (fbm)
const NP=new Float32Array(65536);{let q=77;for(let i=0;i<65536;i++){q=(q*16807)%2147483647;NP[i]=q/2147483647*2-1}}
const rausch=(x,y,p=256)=>{const i=Math.floor(x),j=Math.floor(y);let u=x-i,v=y-j;u=u*u*u*(u*(u*6-15)+10);v=v*v*v*(v*(v*6-15)+10);const m=(a,b)=>NP[((((b%p)+p)%p)*256+(((a%p)+p)%p))&65535],a=m(i,j),b=m(i+1,j),c=m(i,j+1),d=m(i+1,j+1);return a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v};
const fbm=(x,y,n=4,p=256)=>{let s=0,a=.5;for(let i=0;i<n;i++){s+=a*rausch(x+i*17.3*(p==256),y+i*9.7*(p==256),p);x*=2;y*=2;p=Math.min(256,p*2);a*=.5}return s};
// Nebel: dichter in der Tiefe und mit der Entfernung, in der Farbe des Himmels in dieser Richtung
// NW: [Sonnenrichtung, Stärke des Scheins] [Scheinfarbe, Abnahme nach oben] [Himmel oben, Nullhöhe] [Dichte, Bodendichte, Beginn, höchstens]
const NW=new Float32Array(16);
const HIMMEL=`uniform vec4 nebelW[4];
vec3 himmelFarbe(vec3 V,vec3 hor){float h=clamp(V.y/.5,0.,1.);vec3 c=mix(hor,nebelW[2].rgb,1.-pow(1.-h,2.6));float q=max(dot(V,nebelW[0].xyz),0.);float m=1.-pow(1.-h,2.6);return c+vec3(.12,.17,.12)*min(nebelW[0].w,1.)*m*(1.-m)*1.6+nebelW[1].rgb*nebelW[0].w*(pow(q,5.)*.3+pow(q,60.)*.7);}
`;
const SC=T.ShaderChunk;
SC.fog_pars_vertex='#ifdef USE_FOG\nvarying vec3 vNeb;\n#endif';
SC.fog_vertex='#ifdef USE_FOG\nvNeb=(vec4(mvPosition.xyz,0.)*viewMatrix).xyz;\n#endif';
SC.fog_pars_fragment='#ifdef USE_FOG\nuniform vec3 fogColor;varying vec3 vNeb;\n'+HIMMEL+'#endif';
SC.fog_fragment=`#ifdef USE_FOG
{float D=length(vNeb);vec3 V=vNeb/D;float b=nebelW[1].w,k=V.y*b*D,I=abs(k)>.001?(1.-exp(-k))/k:1.;
float tau=nebelW[3].x*max(D-nebelW[3].z,0.)+nebelW[3].y*exp(-b*(cameraPosition.y-nebelW[2].w))*max(D-nebelW[3].z,0.)*I;
gl_FragColor.rgb=mix(gl_FragColor.rgb,himmelFarbe(V,fogColor),min(1.-exp(-tau),nebelW[3].w));}
#endif`;
for(const k in T.ShaderLib)if(T.ShaderLib[k].uniforms.fogColor)T.ShaderLib[k].uniforms.nebelW={value:NW};
// Oberflächen strahlen nie so hell wie Lampen: nur Lampen lösen später das Leuchten aus
SC.output_fragment=SC.output_fragment.replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );',`#ifdef STANDARD
gl_FragColor = vec4( min(outgoingLight,vec3(1.9)), diffuseColor.a );
#else
gl_FragColor = vec4( outgoingLight, diffuseColor.a );
#endif`);
// Weiche Schatten: nah am Gegenstand scharf, weiter weg weicher
{const a=SC.shadowmap_pars_fragment,i=a.indexOf('float getShadow('),j=a.indexOf('vec2 cubeToUV(');
SC.shadowmap_pars_fragment=a.slice(0,i)+`
vec2 vogel(float i,float n,float p){float r=sqrt((i+.5)/n),a=i*2.39996+p;return vec2(cos(a),sin(a))*r;}
float getShadow(sampler2D shadowMap,vec2 shadowMapSize,float shadowBias,float shadowRadius,vec4 shadowCoord){
 shadowCoord.xyz/=shadowCoord.w;shadowCoord.z+=shadowBias;vec2 u=shadowCoord.xy;float z=shadowCoord.z;
 if(u.x<0.||u.x>1.||u.y<0.||u.y>1.||z>1.)return 1.;
 vec2 tx=1./shadowMapSize;float p=6.2832*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))),b=0.,n=0.;
 for(int i=0;i<5;i++){float d=unpackRGBAToDepth(texture2D(shadowMap,u+vogel(float(i),5.,p)*tx*5.));if(d<z){b+=d;n+=1.;}}
 if(n<.5)return 1.;float w=clamp((z-b/n)*shadowRadius,1.3,5.5),s=0.;
 for(int i=0;i<11;i++)s+=step(z,unpackRGBAToDepth(texture2D(shadowMap,u+vogel(float(i),11.,p)*tx*w)));
 float e=min(min(u.x,1.-u.x),min(u.y,1.-u.y));return mix(1.,s/11.,smoothstep(0.,.06,e));}
`+a.slice(j)}
// ---------- Stoffe: Struktur für Farbe, Rauheit und Normale in einem Bild (rg Normale, b Rauheit, a Farbe)
const stoffBild=(f,k)=>{const n=256,H=new Float32Array(n*n),A=new Float32Array(n*n),R=new Float32Array(n*n);for(let y=0;y<n;y++)for(let x=0;x<n;x++){const o=f(x/n,y/n),i=y*n+x;H[i]=o[0];A[i]=o[1];R[i]=o[2]}
 const D=new Uint8Array(n*n*4),q=v=>Math.max(0,Math.min(255,v*255));for(let y=0;y<n;y++)for(let x=0;x<n;x++){const i=y*n+x,a=(H[y*n+(x+1)%n]-H[y*n+(x+n-1)%n])*k,b=(H[((y+1)%n)*n+x]-H[((y+n-1)%n)*n+x])*k;D[i*4]=q(.5-a*.5);D[i*4+1]=q(.5-b*.5);D[i*4+2]=q(R[i]);D[i*4+3]=q(A[i])}
 const t=new T.DataTexture(D,n,n,T.RGBAFormat);t.wrapS=t.wrapT=T.RepeatWrapping;t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=4;t.needsUpdate=true;return t};
// Runde Steinchen oder Blätter in einem Gitter aus n mal n Feldern
const stein=(x,y,n,d)=>{const i=Math.floor(x*n),j=Math.floor(y*n);let m=0;for(let a=-1;a<2;a++)for(let b=-1;b<2;b++){const u=((i+a)%n+n)%n,v=((j+b)%n+n)%n,q=NP[(v*n+u)*3+n*771&65535],w=NP[(v*n+u)*3+1+n*771&65535],s=NP[(v*n+u)*3+2+n*771&65535];if(s>d*1.4-.7)continue;const X=x*n-i-a-.5-q*.35,Y=y*n-j-b-.5-w*.35,R=.34+.16*s,e=1-(X*X+Y*Y)/(R*R);if(e>0)m=Math.max(m,Math.sqrt(e)*(.7+.3*s))}return m};
const STOFFE={
 // Maserung läuft in x-Richtung, vier Bretter pro Kachel
 holz:{s:.5,n:.9,r:.5,f:.55,t:()=>stoffBild((x,y)=>{const br=Math.floor(y*4),g=fbm(x*4+br*7,y*48,3,32)+.35*Math.sin((y*4+.35*rausch(x*3+br*5,y*4,8))*18),fu=Math.min(1,Math.abs(y*4-Math.round(y*4))*22);return[g*.16+fu*.5,(.46+g*.2+rausch(br*3.3,br)*.09)*(.55+.45*fu),.55+g*.25]},5)},
 // Lack: fast glatt, ein paar matte Stellen
 lack:{s:.42,n:.1,r:.3,f:.1,t:()=>stoffBild((x,y)=>{const g=fbm(x*8,y*8,4,8),f=rausch(x*64,y*64,64);return[g*.5+f*.09,.5+g*.4,.5+g*.75+f*.1]},4)},
 // Zeltstoff und Kleidung: gewebt
 stoff:{s:1.5,n:.55,r:.25,f:.32,t:()=>stoffBild((x,y)=>{const a=Math.sin(x*TAU*32),b=Math.sin(y*TAU*32),w=(Math.floor(x*32)+Math.floor(y*32))%2?Math.abs(a):Math.abs(b),g=fbm(x*4,y*4,4,4);return[w*.12+g*.2,.42+w*.14+g*.3,.6+g*.3]},4)},
 // Metall: fein gebürstet, Kratzer
 metall:{s:.7,n:.25,r:.55,f:.2,t:()=>stoffBild((x,y)=>{const g=fbm(x*4,y*4,4,4),l=rausch(x*3,y*110,110)*.6+rausch(x*8,y*60,60)*.4;return[l*.05+g*.08,.5+g*.35+l*.06,.45+g*.8+l*.22]},4)},
 // Erde und Wiese: Klumpen, Steinchen, Halme
 erde:{s:.34,n:.8,r:.3,f:.55,t:()=>stoffBild((x,y)=>{const wx=x+fbm(x*8,y*8,2,8)*.02,wy=y+fbm(x*8+3,y*8,2,8)*.02,g=fbm(wx*6,wy*6,5,6),st=stein(wx,wy,17,1)*.8+stein(wx,wy,31,.7)*.4,h=rausch(x*64+y*20,y*96,128)*.5+rausch(x*120,y*60,128)*.5;return[g*.5+st*.13+h*.05,.47+g*.42+st*.12+h*.07,.62+g*.3-st*.2]},5)},
 // Laub: viele kleine Blätter
 laub:{s:.22,n:1,r:.3,f:.8,t:()=>stoffBild((x,y)=>{const a=stein(x,y,15,1.5),b=stein(x+.37,y+.21,26,1.4),g=fbm(x*5,y*5,3,5);return[a*.26+b*.16+g*.2,.34+a*.22+b*.14+g*.3,.5+g*.3]},5)}};
const STM=(n,o={})=>{const S=STOFFE[n];S.b??=S.t();const v={value:new T.Vector4(S.s*(o.s||1),S.n*(o.n||1),S.r*(o.r??1),S.f*(o.f??1))},t={value:S.b};
 return s=>{s.uniforms.stT=t;s.uniforms.stW=v;
 s.vertexShader='varying vec3 vStP,vStN;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvec4 stp=vec4(position,1.);vec3 stn=normal;\n#ifdef USE_INSTANCING\nstp=instanceMatrix*stp;stn=mat3(instanceMatrix)*stn;\n#endif\nvStP=stp.xyz;vStN=stn;');
 s.fragmentShader='uniform sampler2D stT;uniform vec4 stW;uniform mat3 normalMatrix;varying vec3 vStP,vStN;\n'+s.fragmentShader
 .replace('#include <map_fragment>',`#include <map_fragment>
vec3 stA=abs(normalize(vStN)),stD;vec2 stU=stA.y>max(stA.x,stA.z)?vStP.xz:stA.x>stA.z?vStP.zy:vStP.xy;
vec4 stX=texture2D(stT,stU*stW.x);vec2 stB=(stX.xy*2.-1.)*stW.y;stD=stA.y>max(stA.x,stA.z)?vec3(stB.x,0.,stB.y):stA.x>stA.z?vec3(0.,stB.y,stB.x):vec3(stB,0.);
diffuseColor.rgb*=max(0.,1.+(stX.a-.5)*2.*stW.w);`)
 .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor+(stX.b-.5)*stW.z,.06,1.);')
 .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nmetalnessFactor*=.72+.28*smoothstep(.3,.62,stX.a);')
 .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\nnormal=normalize(normal+normalMatrix*stD);')}};
const stoffKey=()=>'stoff';
// mat: Farbe, Rauheit, Metall und Struktur. Ohne Angabe wird passend geraten
const mat=(c,o={})=>{const {stoff:st,sk,...p}=o,m=new T.MeshStandardMaterial({color:c,roughness:.75,...p});m.envMapIntensity=.85+(o.envMapIntensity??.1)*.45;
 const n=st===0?0:st||((o.metalness||0)>=.3?'metall':'lack');if(n&&!o.transparent){m.onBeforeCompile=STM(n,sk);m.customProgramCacheKey=stoffKey}return m};
const glow=(c,o={})=>new T.MeshBasicMaterial({color:c,toneMapped:false,...o}),licht=(c,k=6,o={})=>{const m=glow(c,o);m.color.multiplyScalar(HDR?k:1);return m};
// ---------- Bühne und Kamera
const stage=$('stage'),r=new T.WebGLRenderer({canvas:$('c'),antialias:false,powerPreference:'high-performance'});
r.outputEncoding=T.sRGBEncoding;r.toneMapping=T.NoToneMapping;r.shadowMap.enabled=true;r.shadowMap.type=T.PCFSoftShadowMap;
HDR=r.capabilities.isWebGL2&&!!(r.extensions.get('EXT_color_buffer_float')||r.extensions.get('EXT_color_buffer_half_float'));if(!HDR)r.toneMapping=T.ACESFilmicToneMapping;r.info.autoReset=false;
let dpr=Math.min(devicePixelRatio,matchMedia('(pointer:coarse)').matches?1.6:2),DIST=22;const FOV=27,cam=new T.PerspectiveCamera(FOV,1,.5,700);
const size=()=>{const w=innerWidth,h=innerHeight,q=h>w&&matchMedia('(pointer:coarse)').matches,W=q?h:w,H=q?w:h;
 stage.style.cssText=`width:${W}px;height:${H}px;transform:${q?`translateX(${w}px) rotate(90deg)`:'none'};--sl:env(safe-area-inset-${q?'top':'left'},0px);--sr:env(safe-area-inset-${q?'bottom':'right'},0px)`;
 r.setPixelRatio(dpr);r.setSize(W,H,false);ziele(r.domElement.width,r.domElement.height);cam.aspect=W/H;DIST=Math.max(10.4,11.5/cam.aspect)/2/Math.tan(FOV*Math.PI/360);cam.updateProjectionMatrix();stage.classList.toggle('hoch',W<H)};
addEventListener('resize',size);
const linse=f=>{if(cam.fov!=f){cam.fov=f;cam.updateProjectionMatrix()}};
const voll=async()=>{try{await document.documentElement.requestFullscreen?.()}catch{}try{await screen.orientation?.lock?.('landscape')}catch{}size()};
if(!document.fullscreenEnabled)$('voll').hidden=true;
$('voll').onclick=()=>document.fullscreenElement?document.exitFullscreen().catch(()=>{}):voll();
document.addEventListener('fullscreenchange',()=>{$('voll').textContent=document.fullscreenElement?'Fenster':'Vollbild';size()});
// ---------- Grundlagen
const s=new T.Scene();s.fog=new T.Fog('#fff',40,260);
const hemi=new T.HemisphereLight('#fff','#a0603c',.3);s.add(hemi);
const sun=new T.DirectionalLight('#fff',.8);sun.castShadow=true;sun.shadow.mapSize.set(1536,1536);Object.assign(sun.shadow.camera,{left:-17,right:17,top:13,bottom:-13,far:70});sun.shadow.normalBias=.05;sun.shadow.radius=150;sun.shadow.bias=-.0006;s.add(sun,sun.target);
let lv=new T.Group(),anim=[],LV=null,lvi=0;s.add(lv);
const mod=(a,b)=>((a%b)+b)%b,klemm=(x,a,b)=>Math.max(a,Math.min(b,x));
// ---------- Licht und Oberflächen, Teil 2: Himmel, Umgebungslicht und Nachbearbeitung
// Je Station: Himmel oben, Horizont, Schein, Sonnenrichtung (Licht), Stärke, Umgebung, Belichtung, Nebel [weit, Boden, Abnahme, Beginn, höchstens], Farbton der Schatten
const LICHT=[
 {o:'#1c78e0',h:'#ffb45a',g:'#ff8a2a',gs:.5,sd:[.74,.42,.6],su:2.1,um:.62,be:1.02,nb:[.0012,.007,.16,30,.9],wo:.42,sch:[.90,.97,1.16]},
 {o:'#3036a0',h:'#ff8a50',g:'#ff7a3a',gs:1,sd:[.78,.34,.6],su:2.1,um:.62,be:1.02,nb:[.0018,.012,.15,28,.94],wo:.6,sch:[.92,.95,1.2]},
 {o:'#0b3a44',h:'#0f4a55',g:'#ffd9a0',gs:0,sd:[.6,.62,.66],su:1.35,um:.95,be:1.1,nb:[.001,.004,.2,40,.6],wo:0,sch:[.88,1,1.14],in:1},
 {o:'#0a1030',h:'#2c3568',g:'#8fa8ff',gs:.12,sd:[-.5,.72,.62],su:1.1,um:.75,be:1.75,nb:[.003,.010,.16,22,.9],wo:.14,sch:[.97,.97,1.1],na:1},
 {o:'#3352bc',h:'#ff9a62',g:'#ff8f4a',gs:.9,sd:[.62,.5,.78],su:2,um:.7,be:1.02,nb:[.0022,.012,.16,26,.92],wo:.5,sch:[.92,.96,1.17]}];
const SD=new T.Vector3(.7,.4,.6);
const HU={nebelW:{value:NW},hor:{value:new T.Color()},tN:{value:null},wo:{value:.4},zeit:{value:0},nacht:{value:0},sd:{value:new T.Vector3(.42,.13,-.9).normalize()}};
const himmel=new T.Mesh(new T.SphereGeometry(500,32,20),new T.ShaderMaterial({side:T.BackSide,depthWrite:false,uniforms:HU,vertexShader:'varying vec3 vR;void main(){vR=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:HIMMEL+`uniform vec3 hor,sd;uniform sampler2D tN;uniform float wo,zeit,nacht;varying vec3 vR;
 float n(vec2 p){return texture2D(tN,p).a*.5+texture2D(tN,p*2.3+.3).a*.3+texture2D(tN,p*5.1+.7).a*.2;}
 void main(){vec3 V=normalize(vR),c=himmelFarbe(V,hor);float y=max(V.y,0.);vec2 p=V.xz/(y+.16)*.11+vec2(zeit*.0012,0.);
 float a=n(p),b=n(p+sd.xz*.018+vec2(0.,.012)),k=smoothstep(.5,.64,a)*smoothstep(.015,.12,y)*wo*2.;
 vec3 l=mix(mix(hor,vec3(1.,.9,.8),.45)*1.12,mix(hor,nebelW[2].rgb,.3)*.97,clamp((b-a)*9.+.5+ (a-.6)*1.6,0.,1.));c=mix(c,l,clamp(k,0.,.85));
 float q=dot(V,sd),r=nacht>.5?.99925:.9987;float s=smoothstep(r,r+(1.-r)*.5,q)*(1.-k*.6);
 vec3 sc=nacht>.5?vec3(.86,.88,.8)*(.82+.3*texture2D(tN,V.xy*3.).a):vec3(1.,.57,.24)*1.9;c=mix(c,sc,s);
 gl_FragColor=vec4(c,1.);
 #ifndef HDR
 #endif
 }`}));himmel.renderOrder=-1;himmel.frustumCulled=false;s.add(himmel);
// Umgebungslicht: der Himmel selbst, der Boden und ein paar helle Flächen, damit Lack und Metall etwas spiegeln
let umRT=null;
const umgebung=(L,boden)=>{const e=new T.Scene(),h=new T.Mesh(himmel.geometry,himmel.material);e.add(h);const G=[],F=(x,y,z,w,q,d,c,i)=>{const m=new T.Mesh(new T.BoxGeometry(w,q,d),new T.MeshBasicMaterial({color:new T.Color(c).multiplyScalar(i),fog:false}));m.position.set(x,y,z);e.add(m);G.push(m)};
 F(0,-9,0,400,2,400,boden,L.in?.9:.75);if(L.in){F(0,14,0,400,2,400,'#1d6a72',1);for(const x of [-14,0,14])F(x,11,3,5,.3,3,'#ffdf9a',9);F(0,3,20,40,14,1,'#2b8088',1.1);F(0,3,-20,40,14,1,'#2b8088',.9)}
 else{F(9,9,8,7,3,.4,'#ffe2b4',L.na?1.6:3.2);F(-13,5,5,.4,6,9,L.na?'#7f96e8':'#a9c4f2',L.na?1:1.2);if(L.na)for(let i=0;i<8;i++){const a=i/8*TAU+.3;F(Math.cos(a)*30,1.5,Math.sin(a)*30,7,2.4,7,i%2?'#ffb45e':'#ff8a7a',2.4)}}
 const P=new T.PMREMGenerator(r),n=P.fromScene(e,.02,.5,700);P.dispose();G.forEach(m=>{m.geometry.dispose();m.material.dispose()});umRT?.dispose();umRT=n;s.environment=n.texture};
const beleuchten=()=>{const l=LV,L=LICHT[Math.min(lvi,4)],c=(x)=>new T.Color(x);SD.set(...L.sd).normalize();const v=HU.sd.value;v.set(L.na?.34:.4,L.na?.2:.125,-.9).normalize();const g=c(L.g),o=c(L.o),h=c(L.h);
 NW.set([v.x,v.y,v.z,L.gs,g.r,g.g,g.b,L.nb[2],o.r,o.g,o.b,l.art=='bude'?0:l.art=='scooter'?-.3:-2.2,L.nb[0],L.nb[1],L.nb[3],L.nb[4]]);
 HU.hor.value.copy(h);HU.wo.value=L.wo;HU.nacht.value=L.na?1:0;HU.tN.value=STOFFE.lack.b??=STOFFE.lack.t();s.fog.color.copy(h);
 sun.color.set(L.na?'#c3cfff':L.in?'#ffe3b4':'#ffdab0');sun.intensity=L.su;hemi.intensity=L.in?.4:L.na?.5:.3;hemi.color.copy(o).lerp(c(L.na?'#ffe0c0':'#ffffff'),L.na?.8:.35);hemi.groundColor.set(l.gr);r.toneMappingExposure=L.be;
 umgebung(L,l.gr);mE.uniforms.be.value=L.be;mE.uniforms.sch.value.set(...L.sch);mE.uniforms.vi.value=L.na||L.in?.42:.34};
const sonne=(x,y,z)=>{sun.target.position.set(x,y,z);sun.position.copy(SD).multiplyScalar(34).add(sun.target.position)};
// ---------- Nachbearbeitung: Szene -> Verschattung in Ecken -> Leuchten der Lampen -> fertiges Bild
const QG=new T.BufferGeometry();QG.setAttribute('position',new T.BufferAttribute(new Float32Array([-1,-1,0,3,-1,0,-1,3,0]),3));
const QC=new T.OrthographicCamera(-1,1,1,-1,0,1),QM=new T.Mesh(QG),QS=new T.Scene();QM.frustumCulled=false;QS.add(QM);
const pass=(f,u,o={})=>new T.ShaderMaterial({uniforms:u,vertexShader:'varying vec2 u;void main(){u=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:'varying vec2 u;\n'+f,depthTest:false,depthWrite:false,toneMapped:false,...o});
const TIEFE=`uniform sampler2D tZ;uniform vec4 pr;float tz(vec2 p){float d=texture2D(tZ,p).x;return pr.x*pr.y/(pr.y-d*(pr.y-pr.x));}
vec3 ort(vec2 p){float z=tz(p);return vec3((p*2.-1.)*pr.zw*z,-z);}`;
const PR={value:new T.Vector4()},PX={value:new T.Vector2()},ZT={value:null};
const mA=pass(TIEFE+`uniform vec2 px;
void main(){vec3 P=ort(u);if(-P.z>95.){gl_FragColor=vec4(1.);return;}
vec3 a=ort(u+vec2(px.x,0.))-P,b=P-ort(u-vec2(px.x,0.)),c=ort(u+vec2(0.,px.y))-P,d=P-ort(u-vec2(0.,px.y));
vec3 N=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(d.z)?c:d));
float R=.95,z=-P.z,rp=clamp(R/(z*pr.w*2.),3.*px.y,.16),phi=6.2832*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))),s=0.;
for(int i=0;i<11;i++){float k=(float(i)+.5)/11.,w=float(i)*2.39996+phi;vec2 o=vec2(cos(w)*px.x/px.y,sin(w))*k*rp;vec3 v=ort(u+o)-P;float vv=dot(v,v),vn=dot(v,N)-.012*z*.12-.02,f=max(R*R-vv,0.);s+=f*f*f*max(vn/(vv+.012),0.);}
float ao=max(0.,1.-s*5.*.95/(pow(R,6.)*11.));gl_FragColor=vec4(mix(ao,1.,smoothstep(45.,95.,z)));}`,{tZ:ZT,pr:PR,px:PX});
const mW=pass(TIEFE+`uniform sampler2D tA;uniform vec2 ri;void main(){float z=tz(u),s=texture2D(tA,u).r*2.,w=2.;for(int i=-3;i<=3;i++){if(i==0)continue;vec2 p=u+ri*float(i);float g=max(0.,1.-abs(tz(p)-z)*2.2/(1.+z*.05))*(1.-abs(float(i))*.2);s+=texture2D(tA,p).r*g;w+=g;}gl_FragColor=vec4(s/w);}`,{tZ:ZT,pr:PR,tA:{value:null},ri:{value:new T.Vector2()}});
const BF='uniform sampler2D t;uniform vec2 px;';
// nur was heller ist als jede beleuchtete Oberfläche: Lampen
const mL=pass(BF+'vec3 g(vec2 o){vec3 c=min(texture2D(t,u+o*px).rgb,vec3(14.));float l=max(c.r,max(c.g,c.b));return c*smoothstep(1.95,3.2,l);}void main(){gl_FragColor=vec4((g(vec2(-1.,-1.))+g(vec2(1.,-1.))+g(vec2(-1.,1.))+g(vec2(1.,1.)))*.25,1.);}',{t:{value:null},px:{value:new T.Vector2()}});
const mR=pass(BF+'void main(){vec3 c=texture2D(t,u).rgb*4.;for(int i=0;i<4;i++){vec2 o=vec2(i<2?-1.:1.,mod(float(i),2.)<.5?-1.:1.);c+=texture2D(t,u+o*px).rgb;}gl_FragColor=vec4(c/8.,1.);}',{t:{value:null},px:{value:new T.Vector2()}});
const mH=pass(BF+'uniform float k;void main(){vec3 c=vec3(0.);for(int i=0;i<4;i++){vec2 o=vec2(i<2?-1.:1.,mod(float(i),2.)<.5?-1.:1.);c+=texture2D(t,u+o*px).rgb*2.;}c+=texture2D(t,u+vec2(px.x*2.,0.)).rgb+texture2D(t,u-vec2(px.x*2.,0.)).rgb+texture2D(t,u+vec2(0.,px.y*2.)).rgb+texture2D(t,u-vec2(0.,px.y*2.)).rgb;gl_FragColor=vec4(c/12.*k,1.);}',{t:{value:null},px:{value:new T.Vector2()},k:{value:.8}},{blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneFactor,blendEquation:T.AddEquation,transparent:true});
const mE=pass(`uniform sampler2D tS,tA,tB;uniform float be,ao,vi,bl;uniform vec3 sch;
vec3 rrt(vec3 v){return (v*(v+.0245786)-.000090537)/(v*(.983729*v+.4329510)+.238081);}
vec3 aces(vec3 c){const mat3 A=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777),B=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);return clamp(B*rrt(A*(c/.6)),0.,1.);}
void main(){vec3 c=texture2D(tS,u).rgb;float l=max(c.r,max(c.g,c.b)),a=ao>.5?texture2D(tA,u).r:1.;a=mix(a,1.,smoothstep(1.5,3.,l));c*=mix(vec3(.24,.23,.34),vec3(1.),a);
c+=texture2D(tB,u).rgb*bl;c=aces(c*be);
float h=dot(c,vec3(.2126,.7152,.0722)),s=1.-smoothstep(0.,.42,h);c=mix(c,c*sch+vec3(.004,.006,.016),s);c=mix(c,c*vec3(1.045,1.,.93),smoothstep(.35,.95,h));c=mix(c,c*c*(3.-2.*c),.3);c=mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,1.08);
vec2 q=(u-.5)*vec2(1.08,1.);c*=1.-vi*smoothstep(.36,.86,length(q));c=clamp(c,0.,1.);
c=mix(c*12.92,1.055*pow(max(c,vec3(.0031308)),vec3(1./2.4))-.055,step(.0031308,c));gl_FragColor=vec4(c+(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/255.,1.);}`,{tS:{value:null},tA:{value:null},tB:{value:null},be:{value:1},ao:{value:1},vi:{value:.34},bl:{value:.27},sch:{value:new T.Vector3(1,1,1)}});
let Z=null,stufe=3;// 3 alles, 2 ohne Verschattung in Ecken, 1 dazu einfache Kanten und feste Schatten
const ziele=(W,H)=>{if(!HDR)return;if(Z)for(const q of [Z.s,Z.a,Z.b,...Z.l])q.dispose();const h=(w,q,o={})=>new T.WebGLRenderTarget(Math.max(1,w|0),Math.max(1,q|0),{type:T.HalfFloatType,depthBuffer:false,...o});
 const dt=new T.DepthTexture(W,H,T.UnsignedIntType);Z={s:h(W,H,{depthBuffer:true,depthTexture:dt,samples:stufe>1?4:0,minFilter:T.LinearFilter}),a:h(W/2,H/2,{type:T.UnsignedByteType}),b:h(W/2,H/2,{type:T.UnsignedByteType}),l:[4,8,16,32,64].map(k=>h(W/k,H/k))};ZT.value=dt};
const quad=(m,z)=>{QM.material=m;r.setRenderTarget(z);r.render(QS,QC)};
const malen=()=>{r.info.reset();if(!HDR){r.render(s,cam);return}
 r.setRenderTarget(Z.s);r.render(s,cam);const au=r.shadowMap.autoUpdate;r.shadowMap.autoUpdate=false;
 if(stufe>2){const y=Math.tan(cam.fov*Math.PI/360);PR.value.set(cam.near,cam.far,y*cam.aspect,y);PX.value.set(1/Z.a.width,1/Z.a.height);quad(mA,Z.a);const W=mW.uniforms;W.tA.value=Z.a.texture;W.ri.value.set(PX.value.x,0);quad(mW,Z.b);W.tA.value=Z.b.texture;W.ri.value.set(0,PX.value.y);quad(mW,Z.a)}
 const L=Z.l;mL.uniforms.t.value=Z.s.texture;mL.uniforms.px.value.set(1/Z.s.width,1/Z.s.height);quad(mL,L[0]);
 for(let i=1;i<L.length;i++){mR.uniforms.t.value=L[i-1].texture;mR.uniforms.px.value.set(1/L[i-1].width,1/L[i-1].height);quad(mR,L[i])}
 r.autoClear=false;for(let i=L.length-1;i>0;i--){mH.uniforms.t.value=L[i].texture;mH.uniforms.px.value.set(.5/L[i].width,.5/L[i].height);quad(mH,L[i-1])}r.autoClear=true;
 const E=mE.uniforms;E.tS.value=Z.s.texture;E.tA.value=Z.a.texture;E.tB.value=L[0].texture;E.ao.value=stufe>2?1:0;quad(mE,null);r.shadowMap.autoUpdate=au};
size();
const mesh=(g,m,x=0,y=0,z=0,p=lv,sh=true)=>{const o=new T.Mesh(g,m);o.position.set(x,y,z);o.castShadow=sh;o.receiveShadow=true;p.add(o);return o};
const box=(w,h,d,m,x,y,z,p)=>mesh(new T.BoxGeometry(w,h,d),m,x,y,z,p);
let sd=5;const rnd=()=>(sd=(sd*16807)%2147483647)/2147483647;
const farben=['#e3342f','#f7b500','#1f74c9','#13a06f','#f47c20'],bunt=['#e3342f','#ffd23f','#1f9bd6','#19b07a','#ff7a2a','#ff5fa2'];
const O=new T.Object3D(),C0=new T.Color();
const g0={box:new T.BoxGeometry(1,1,1),cyl:new T.CylinderGeometry(.5,.5,1,12),cone:new T.ConeGeometry(.5,1,10),pyr:new T.ConeGeometry(.71,1,4).rotateY(Math.PI/4),sph:new T.SphereGeometry(.5,16,12),dod:new T.DodecahedronGeometry(.5)};
// Laubkugel: Kugel mit Beulen aus Rauschen
const laubKugel=(a,b)=>{const g=new T.SphereGeometry(.5,a,b),p=g.attributes.position;for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),z=p.getZ(i),k=1+fbm(x*4.5+y*3+9,z*4.5+y*4+(x<0?0:0),3)*.42;p.setXYZ(i,x*k,y*k,z*k)}g.computeVertexNormals();const n=g.attributes.normal;for(let j=0;j<=b;j++){const u=j*(a+1),v=u+a;for(const q of [0,1,2]){const m=(n.array[u*3+q]+n.array[v*3+q])/2;n.array[u*3+q]=n.array[v*3+q]=m}}return g};g0.laub=laubKugel(18,13);g0.busch=laubKugel(10,8);
const A=new T.Object3D(),multi=(P,parts,sh=true)=>{if(P.length)for(const [g,c,x,y,z,sx,sy,sz,rx=0,ry=0,rz=0,m] of parts){const q=new T.InstancedMesh(g0[g],m||mat(c||'#fff',{flatShading:g=='cone'||g=='dod',...(g=='laub'||g=='busch'?{stoff:'laub',roughness:.85,sk:{s:g=='busch'?.7:1}}:{})}),P.length);
 A.position.set(x,y,z);A.rotation.set(rx,ry,rz);A.scale.set(sx,sy,sz);A.updateMatrix();
 P.forEach((p,i)=>{O.position.set(p.x,p.y??-1.7,p.z);O.rotation.set(0,p.r||0,0);O.scale.setScalar(p.s||1);O.updateMatrix();q.setMatrixAt(i,O.matrix.clone().multiply(A.matrix));if(!c&&p.c)q.setColorAt(i,C0.set(p.c))});q.castShadow=sh;q.receiveShadow=true;q.frustumCulled=false;lv.add(q)}};
const baum=[['cyl','#7a4a2a',0,4,0,1.8,9,1.8],['laub',null,0,11.5,0,12,10.5,12],['laub',null,3.4,8.8,2,7.6,6.4,7.6,.4,1],['laub',null,-3.4,9.4,-2,8,6.5,7.6,.3,2]];
const wolke=[['sph',0,0,0,0,40,16,22],['sph',0,16,-1,4,28,12,18],['sph',0,-17,-2,-2,26,11,18],['sph',0,4,6,-3,24,16,18]];
const lerp=(a,b,q)=>a+(b-a)*q,sanft=u=>u*u*(3-2*u);
const ruhig=matchMedia('(prefers-reduced-motion:reduce)').matches;

// ---------- Logan, Braiden, Nilah und der Hund
const herzStoff=()=>{const c=document.createElement('canvas');c.width=c.height=512;const q=c.getContext('2d');q.fillStyle='#d81f40';q.fillRect(0,0,512,512);q.lineCap='round';
 const strich=(f,x,y,r,s)=>{for(const X of [x-512,x,x+512])for(const Y of [y-512,y,y+512]){q.save();q.translate(X,Y);q.rotate(r);q.scale(s,s);q.beginPath();f();q.strokeStyle='#fff';q.lineWidth=13;q.setLineDash([]);q.stroke();q.lineCap='butt';q.strokeStyle='#e0506a';q.lineWidth=13;q.setLineDash([5,13]);q.stroke();q.lineCap='round';q.restore()}},
 herz=()=>{q.moveTo(0,42);q.bezierCurveTo(-70,-10,-38,-58,0,-22);q.bezierCurveTo(38,-58,70,-10,0,42)},stab=()=>{q.moveTo(8,26);q.lineTo(8,-14);q.arc(-3,-14,11,0,Math.PI,true)};
 [[70,80,.2],[240,60,-.3],[420,110,.25],[150,220,-.2],[330,235,.35],[490,290,-.25],[60,370,.3],[250,390,-.15],[410,440,.2]].forEach(a=>strich(herz,a[0],a[1],a[2],.78));[[155,110,.5],[335,120,-.6],[40,215,.9],[240,290,-.4],[415,215,.6],[150,330,.2],[330,340,-.7],[160,470,.8],[330,500,.3],[500,400,-.5]].forEach(a=>strich(stab,a[0],a[1],a[2],.6));
 const t=new T.CanvasTexture(c);t.wrapS=t.wrapT=T.RepeatWrapping;t.encoding=T.sRGBEncoding;t.anisotropy=8;return t};
const stoffMat=()=>{const m=mat('#fff',{map:herzStoff(),roughness:.92,stoff:'stoff'});const vor=m.onBeforeCompile;m.customProgramCacheKey=()=>'herz';m.onBeforeCompile=s=>{vor(s);s.vertexShader='varying vec3 vPo,vNo;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvPo=position;vNo=normal;');s.fragmentShader='varying vec3 vPo,vNo;\n'+s.fragmentShader.replace('#include <map_fragment>','vec3 wN=abs(vNo);float wA=smoothstep(.45,.55,wN.x/(wN.x+wN.z+.0001));diffuseColor*=mix(texture2D(map,vPo.xy*1.45),texture2D(map,vPo.zy*1.45+.37),wA);')};return m};
const FI=Figuren(T),KO=Koerper(T,FI);
const WER=[
 {id:'logan',n:'Logan',k:'Salto',t:'Wirbelt durch alles durch',i:'<path d="M12 4a8 8 0 1 1-7.4 5" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/><path d="M1.500 11 5.200 4l4.600 6z"/>'},
 {id:'braiden',n:'Braiden',k:'Tanz',t:'Alle müssen mittanzen',i:'<path d="M9 18V5l11-2.500V15" fill="none" stroke="currentColor" stroke-width="2.800" stroke-linejoin="round"/><ellipse cx="6.300" cy="18" rx="3.700" ry="3"/><ellipse cx="17.300" cy="15.300" rx="3.700" ry="3"/>'},
 {id:'nilah',n:'Nilah',k:'Cheer',t:'Springt am höchsten',i:'<path d="M12 1.500l3 6.800 7.400.8-5.500 5 1.500 7.300L12 17.700l-6.400 3.700 1.500-7.300-5.500-5 7.400-.8z"/>'}];
const fig=[
 KO.baueFigur({kopf:{...KOEPFE.logan,seed:7},gr:.76,name:'logan'}),
 KO.baueFigur({kopf:{...KOEPFE.braiden,seed:23},pu:'#b9c934',pd:'#a3b428',je:'#43a83c',saum:'#63c653',band:'#b9c934',schuh:'#4b4b50',sohle:'#3f3f44',futter:1,gr:.83,name:'braiden'}),
 KO.baueFigur({kopf:{...KOEPFE.nilah,seed:41},pu:stoffMat(),je:stoffMat(),pd:'#c01834',saum:'#c01834',band:'#d81f40',schuh:'#efb3c2',sohle:'#efb3c2',zehe:'#d02238',pom:1,gr:.84,name:'nilah'})];
const bild=fig.map(doppel);
fig.forEach((F,i)=>{s.add(F.g);bild[i].g.visible=false;s.add(bild[i].g);if(F.pom)F.pom.forEach(p=>p.scale.setScalar(.001));F.pz=0});
const hund=KO.baueHund({gr:.92});s.add(hund.g);
let wer=0;const HAT={};
// Haltung: Beine und Arme weich in die Zielhaltung bewegen. z = Zustand der Figur
const pose=(F,z,dt,t)=>{
 const v=z.vx||0,av=Math.abs(v),Z={hb:[[0,0],[0,0]],ar:[[.1,.25],[.1,.25]],as:.12,bs:0,nei:0,y:0,ko:0,kz:0,kd:0},m=z.modus;let q0=18,dreh=0;
 if(F.land>0)F.land-=dt;
 if(m=='salto'){Z.hb=[[1.75,-2.1],[1.75,-2.1]];Z.ar=[[1.3,1.3],[1.3,1.3]];Z.nei=-.35;q0=30}
 else if(m=='tanz'){// vier Moves im Wechsel: Gleiten, Drehung, Zehenstand, Wippen
  const b=t*2.1,i=Math.floor(b/2)%4,u=b%1,w=Math.sin(b*Math.PI),k=b%2/2;q0=20;
  if(i==0){Z.hb=[[-.38+w*.42,-.12-Math.max(0,w)*.95],[.38-w*.42,-.12-Math.max(0,-w)*.95]];Z.ar=[[.55+w*.5,.7],[.55-w*.5,.7]];Z.nei=-.18;Z.ko=.16}
  else if(i==1){dreh=sanft(Math.min(1,k*1.25))*2;Z.hb=[[.1,-.2],[.55,-1.3]];Z.ar=[[1.1,1.7],[1.1,1.7]];Z.y=.04}
  else if(i==2){Z.hb=[[-.12,-.25],[.35,-.75]];Z.y=.09+Math.abs(w)*.03;Z.ar=[[-.35,.4],[2.75,.15]];Z.as=.3;Z.kz=.2;Z.ko=.18;Z.nei=.12}
  else{Z.hb=[[.5+w*.35,-.95-w*.4],[.5-w*.35,-.95+w*.4]];Z.y=-.13+Math.abs(w)*.1;Z.ar=[[1.5+w*.9,.5],[1.5-w*.9,.5]];Z.as=.45;Z.kz=w*.22}}
 else if(m=='cheer'){const w=Math.sin(t*17);Z.ar=[[2.75+w*.28,.12],[2.75-w*.28,.12]];Z.as=.5;q0=26;if(!z.boden){Z.hb=[[.1,-.15],[.1,-.15]];Z.bs=.95}else{Z.hb=[[.15,-.3],[.15,-.3]];Z.y=Math.abs(Math.sin(t*8.5))*.16}}
 else if(m=='sitz'){Z.hb=[[1.5,-1.35],[1.5,-1.35]];Z.ar=z.hoch?[[2.7+Math.sin(t*13)*.2,.15],[2.7-Math.sin(t*13)*.2,.15]]:[[1.15+(z.lenk||0)*.3,.45],[1.15-(z.lenk||0)*.3,.45]];Z.as=z.hoch?.4:.05;Z.nei=-.05+(z.nei||0);Z.y=-.3;Z.ko=z.hoch?.12:0;Z.kd=z.kd||0}
 else if(m=='wurf'){const u=z.u||0;q0=40;const s=sanft(klemm((u-.18)*2.4,0,1));Z.ar=[[.7,.5],[lerp(3.3,1.15,s),lerp(.9,.05,s)]];Z.as=.62;Z.nei=lerp(.16,-.3,s);dreh=lerp(-.05,.05,s);Z.hb=[[-.3,-.25],[.35,-.3]]}
 else if(m=='angel'){const u=z.u||0,w=Math.sin(t*2)*.03;q0=14;Z.ar=[[lerp(1.02,.72,u)+w,.95],[lerp(.92,.6,u)+w,1.05]];Z.as=-.06;Z.nei=lerp(-.02,-.16,u);Z.hb=[[-.2,-.25],[.28,-.3]];Z.ko=lerp(.02,-.12,u)}
 else if(m=='hammer'){const u=z.u||0;q0=36;Z.ar=[[lerp(2.5,.75,u),.35],[lerp(2.5,.75,u),.35]];Z.as=-.12;Z.nei=lerp(.12,-.4,u);Z.hb=[[-.25,-.3],[.4,-.45]];Z.y=-.05}
 else if(m=='jubel'){const q=Math.sin(t*9+F.gr*20);Z.ar=[[2.7+q*.25,.3],[2.7-q*.25,.3]];Z.as=.35;Z.y=Math.max(0,q)*.2;Z.hb=[[.2,-.4],[.2,-.4]]}
 else if(!z.boden){const h=klemm((z.vy||0)/10,-1,1);if(h>0){Z.hb=[[1.35,-1.75],[-.35,-.75]];Z.ar=[[2.5,.35],[-.5,.9]]}else{Z.hb=[[.75,-1.05],[-.15,-.55]];Z.ar=[[1.9+Math.sin(t*22)*.35,.3],[1.9-Math.sin(t*22)*.35,.3]];Z.as=.75}Z.nei=-.12*Math.min(1,av/5)}
 else if(av>.5){F.ph+=dt*(4.5+av*1.75);const a=klemm(av/6.5,.45,1.25);for(const i of [0,1]){const p=F.ph+i*Math.PI;Z.hb[i]=[Math.sin(p)*1.02*a+.18*a,-(.22+Math.max(0,Math.cos(p))*1.55*a)];Z.ar[i]=[-Math.sin(p)*1.05*a,1.1*a+.35]}Z.nei=-.2*a;Z.y=Math.abs(Math.sin(F.ph))*.07*a-.03;Z.ko=Math.sin(F.ph*2)*.04;q0=34}
 else{const u=t+F.gr*30;Z.y=Math.sin(u*2.6)*.012;Z.ar=[[.08+Math.sin(u*2.6)*.05,.28],[.08+Math.sin(u*2.6)*.05,.28]];Z.ko=Math.sin(u*1.1)*.06;Z.kd=Math.sin(u*.7)*.22;if(z.winkt){Z.ar[1]=[2.3,.15+Math.sin(t*9)*.35]}}
 if(F.land>0&&z.boden&&!m){const c=Math.min(1,F.land/.12);Z.hb=Z.hb.map(([a,b])=>[lerp(a,.95,c),lerp(b,-1.75,c)]);Z.y=lerp(Z.y,-.2,c);Z.ar=Z.ar.map(([a,b])=>[lerp(a,-.7,c),b])}
 const q=1-Math.exp(-dt*q0);
 for(const i of [0,1]){for(const j of [0,1]){F.B[i][j].rotation.x=lerp(F.B[i][j].rotation.x,Z.hb[i][j],q);F.A[i][j].rotation.x=lerp(F.A[i][j].rotation.x,Z.ar[i][j],q)}const e=i?1:-1;F.A[i][0].rotation.z=lerp(F.A[i][0].rotation.z,e*Z.as,q);F.B[i][0].rotation.z=lerp(F.B[i][0].rotation.z,e*Z.bs,q)}
 F.oben.rotation.x=lerp(F.oben.rotation.x,Z.nei,q);F.k.position.y=lerp(F.k.position.y,-.95+Z.y,q);F.kopf.rotation.x=-F.oben.rotation.x*.7+Z.ko;F.kopf.rotation.z=lerp(F.kopf.rotation.z,Z.kz,q);F.kopf.rotation.y=lerp(F.kopf.rotation.y,Z.kd,1-Math.exp(-dt*7));
 F.piv.rotation.x=m=='salto'?-TAU*sanft(klemm(z.salto||0,0,1)):0;
 if(F.pom){const an=m=='cheer'||z.pom?1:0;F.pz=lerp(F.pz,an,1-Math.exp(-dt*14));F.pom.forEach((p,i)=>{p.visible=F.pz>.03;p.scale.setScalar(Math.max(.001,F.pz*(1+Math.sin(t*23+i)*.06)));p.rotation.y=t*3*(i?1:-1)})}
 if(z.frei)return;
 const zf=z.schau!=null?z.schau+(F.name=='nilah'&&Math.abs(z.schau-Math.PI/2)<.3?.5:0):z.dir>0?.5:Math.PI-.5;F.phi=lerp(F.phi,zf,1-Math.exp(-dt*13));
 if(F.dreh>0)F.dreh=Math.max(0,F.dreh-dt*1.7);const f=F.phi+(1-(1-F.dreh)**2)*TAU+dreh*TAU;F.g.rotation.set(0,Math.atan2(-Math.cos(f),-Math.sin(f)),0);
 F.g.position.set(z.x,z.y,z.z||0)};

// ---------- Die vier Stationen
const TH=[
{n:'Budenstraße',w:'Nachmittag',art:'lauf',c:['#ff9a5a','#d8503c'],sky:['#ee6a55','#ffc684'],gr:'#86a852',top:'#e2ab66',erd:'#c4303a',erd2:'#fff1d8',muster:'buehne',ey:'#ffdcae',e:1.04,su:.88,vor:'Gunner ist abgehauen! Schnell hinterher!',nach:'Gunner ist in die Achterbahn gehüpft!'},
{n:'Achterbahn',w:'Sonnenuntergang',art:'bahn',c:['#e8557a','#8c2f5e'],sky:['#3c3a86','#ff9468'],gr:'#5d6a4a',top:'#e2ab66',erd:'#c4303a',ey:'#ffbf96',e:1.02,su:.8,vor:'Tipp irgendwohin, dann hüpft der Zug!',nach:'Gunner ist ins Spiegelkabinett gerannt!'},
{n:'Spiegelkabinett',w:'Drinnen',art:'lauf',c:['#1f8f94','#0c4a55'],sky:['#06262e','#0f4a55'],gr:'#0b3a44',top:'#f2c14e',erd:'#0d6670',erd2:'#f6e3b4',muster:'raute',ey:'#fff0d8',e:1.12,su:.8,innen:1,nacht:1,vor:'Vorsicht, hier gibt es falsche Gunners!',nach:'Gunner sitzt im Autoscooter!'},
{n:'Autoscooter',w:'Nacht',art:'scooter',c:['#2f4fd0','#141f63'],sky:['#070b26','#24306e'],gr:'#141a3a',top:'#2b3358',erd:'#2b3358',ey:'#dfe6ff',e:1.12,su:.62,nacht:1,sterne:1,vor:'Rammt Gunner fünfmal, dann habt ihr ihn!',nach:'Ihr habt Gunner!'}];

// ---------- Spielwelt
const PW=.68,PH=1.5,P={};let U=[],E=[],M=[],SP=[],HM=[],BO=[],SPG=[],WAHL=[],ENDE=100,ZIEL=95;const start0=3;
const solid=(x,y,w,h,o={})=>{const q={x,y,w,h,vx:0,vy:0,...o};U.push(q);return q};
const leinwand=(w,h,f)=>{const c=document.createElement('canvas');c.width=w;c.height=h;f(c.getContext('2d'),w,h);const t=new T.CanvasTexture(c);t.encoding=T.sRGBEncoding;t.anisotropy=8;return t};
const streifen=(a,b,n=8)=>{const t=leinwand(256,16,q=>{for(let i=0;i<n;i++){q.fillStyle=i%2?a:b;q.fillRect(i*256/n,0,256/n+1,16)}});t.wrapS=t.wrapT=T.RepeatWrapping;return t};
const erdTex=l=>{const t=leinwand(256,256,q=>{
 if(l.muster=='raute'){q.fillStyle=l.erd;q.fillRect(0,0,256,256);for(let y=0;y<2;y++)for(let x=0;x<2;x++){const X=x*128+64,Y=y*128+64;q.fillStyle=(x+y)%2?'#c23a4b':l.erd2;q.beginPath();q.moveTo(X,Y-60);q.lineTo(X+44,Y);q.lineTo(X,Y+60);q.lineTo(X-44,Y);q.fill()}q.strokeStyle='#f2c14e';q.lineWidth=5;for(let x=0;x<=2;x++){q.beginPath();q.moveTo(x*128,0);q.lineTo(x*128,256);q.stroke()}}
 else{for(let i=0;i<4;i++){q.fillStyle=i%2?l.erd2:l.erd;q.fillRect(i*64,0,64,256);q.fillStyle='rgba(0,0,0,.07)';q.fillRect(i*64,0,7,256)}}});t.wrapS=t.wrapT=T.RepeatWrapping;return t};
const TX={};const textTafel=(txt,c1='#c4242f',c2='#fff6e6',w=512,h=128)=>leinwand(w,h,q=>{q.fillStyle=c1;q.fillRect(0,0,w,h);q.strokeStyle='#ffc81f';q.lineWidth=10;q.strokeRect(5,5,w-10,h-10);q.fillStyle=c2;let g=h*.72;do{q.font=`${g}px "Lilita One","Arial Black",sans-serif`;g-=3}while(q.measureText(txt).width>w-50);q.textAlign='center';q.textBaseline='middle';q.fillText(txt,w/2,h/2+4)});
let eT,topM,erdM,holzM,holzD,goldM,geschM,bandM,birne,bM;
const BT=6;// Tiefe der Bahn
let birnen=[],LU=[];// LU: Stellen mit warmen Lampen, die nächsten zwei leuchten wirklich
const boden=(x,w,h)=>{const q=solid(x,-9,w,9+h,{fest:1,erd:1}),b={x,w,h,q,ra:[]};q.b=b;BO.push(b);return q};
// ---------- Gelände aus mehreren Lagen Rauschen statt aus Blöcken
// wo: sanfte Wellen des Weges. Die Physik rechnet ohne sie, alles Sichtbare wird um wo(x) angehoben
const wo=x=>LV.art!='lauf'?0:sanft(klemm((x-9)/9,0,1))*(LV.innen?.55*fbm(x*.07,9.1,2):1.15*fbm(x*.066,3.3,3));
const woS=x=>(wo(x+.3)-wo(x-.3))/.6;
const bei=x=>BO.find(b=>x>=b.x&&x<b.x+b.w);
const hAuf=(b,x)=>{let h=b.h;for(const r of b.ra)if(x>r.x0&&x<r.x1)h=lerp(r.h0,r.h1,sanft((x-r.x0)/(r.x1-r.x0)));return h};
// Stufen werden zu Hängen; nur Klippen und Lücken bleiben
const profil=()=>{for(const b of BO)b.ra=[];for(let i=1;i<BO.length;i++){const a=BO[i-1],b=BO[i],j=b.x,d=b.h-a.h;if(Math.abs(a.x+a.w-j)>.01)continue;if(d>1.3||d<-2.3)continue;a.q.rr=b.q.rl=1;if(!d)continue;const L=Math.min(d>0?1.95:1.05-.75*d,(d>0?a.w:b.w)*.95),r=d>0?{x0:j-L*.85,x1:j+L*.15}:{x0:j-L*.15,x1:j+L*.85};r.h0=a.h;r.h1=b.h;a.ra.push(r);b.ra.push(r)}};
let GR=[],GB={x:NaN};// Mulden unter der Achterbahn; Merker für die letzte Spalte
const huegel=(x,z)=>{const d=klemm((-z-15)/62,0,1);return sanft(d)*(5+13*fbm(x*.0105+5,z*.013,5))+klemm((-z-13)/12,0,1)*fbm(x*.05,z*.05,4)*1.3+fbm(x*.33,z*.33,2)*.08};
const GH=(x,z)=>{const a=LV.art;
 if(a=='lauf'){if(GB.x!==x){const b=bei(x);GB={x,b,s:b?hAuf(b,x)+wo(x):-2.5+fbm(x*.6,1.7,2)*.2}}const s=GB.s,az=Math.abs(z);
  if(z>2.1){const k=sanft(klemm((z-2.1)/5.6,0,1)),v=-5.8+fbm(x*.085,z*.13+3,4)*3;return lerp(s,v,k)+fbm(x*.42,z*.42,3)*2.6*k*(1-k)-.02}
  if(z<-2.4){const k=sanft(klemm((-z-2.4)/3.9,0,1));return lerp(s,-2.2+huegel(x,z),k)+fbm(x*.42,z*.42,3)*1.6*k*(1-k)-.02}
  return s-.02+(az>1.1?fbm(x*.8,z*.8,2)*.1*klemm(az-1.1,0,1):0)}
 if(a=='bahn'){let y=-2.2+huegel(x,z)+Math.max(0,fbm(x*.07,z*.1,4)+.12)*1.3*klemm((z+8)/3,0,1);for(const g of GR){const k=klemm(1-Math.max(0,Math.max(g.x0-x,x-g.x1)/2.4),0,1)*klemm((5.5-Math.abs(z))/3,0,1);if(k>0)y=lerp(y,-2.42,sanft(k))}return y-sanft(klemm((z-6)/12,0,1))*3.2}
 if(a=='bude')return huegel(x,z)+fbm(x*.3,z*.3,3)*.2*klemm((-z-4)/4,0,1)-.01;
 const r=Math.hypot(x/1.2,z);return -.3+sanft(klemm((r-46)/60,0,1))*(6+16*fbm(x*.012+3,z*.012,5))+klemm((r-34)/12,0,1)*fbm(x*.06,z*.06,4)*1.6};
const erdFarben=()=>{const l=LV,g=new T.Color(l.gr),n=LICHT[Math.min(lvi,4)].na;return{g,d:g.clone().multiplyScalar(.5).lerp(new T.Color('#1f4a38'),.25),h:g.clone().lerp(new T.Color(n?'#3b4a7a':'#d6bd5e'),.5),w:new T.Color(n?'#4a4660':'#c79a62'),w2:new T.Color(n?'#383552':'#a87647'),e:new T.Color(n?'#2c2840':'#8a5a34')}};
const wegStark=(x,z)=>{const a=LV.art,n=fbm(x*.35,z*.35,3)*1.1;let k=a=='lauf'?Math.max(1-klemm((Math.abs(z+.1)-1.5+n)/.7,0,1),.85*(1-klemm((Math.abs(z+10.6)-3.4+n*1.6)/1.2,0,1))):a=='bahn'?.9*(1-klemm((Math.abs(z+10.6)-3.2+n*1.6)/1.2,0,1)):a=='bude'?1-klemm((Math.hypot(x/1.9,z-1)-7.6+n*2.5)/3,0,1):1-klemm((Math.hypot(x/1.25,z)-34+n*7)/8,0,1);return k};
const gC=new T.Color();
// Netz über den Spalten xs und Reihen zs; Farben und Normalen aus der Höhe
const netz=(xs,zs,m,stueck,dy=0)=>{const nx=xs.length,nz=zs.length,Y=new Float32Array(nx*nz),F=erdFarben();for(let i=0;i<nx;i++)for(let j=0;j<nz;j++)Y[i*nz+j]=GH(xs[i],zs[j])+dy;
 for(let a=0;a<nx-1;a+=stueck){const b=Math.min(nx-1,a+stueck),n=(b-a+1)*nz,p=new Float32Array(n*3),N=new Float32Array(n*3),C=new Float32Array(n*3),I=[];let o=0;for(let i=a;i<=b;i++)for(let j=0;j<nz;j++,o+=3){const x=xs[i],z=zs[j],y=Y[i*nz+j],i0=Math.max(0,i-1),i1=Math.min(nx-1,i+1),j0=Math.max(0,j-1),j1=Math.min(nz-1,j+1),sx=(Y[i1*nz+j]-Y[i0*nz+j])/(xs[i1]-xs[i0]),sz=(Y[i*nz+j1]-Y[i*nz+j0])/(zs[j1]-zs[j0]),l=1/Math.sqrt(sx*sx+sz*sz+1);
   p[o]=x;p[o+1]=y;p[o+2]=z;N[o]=-sx*l;N[o+1]=l;N[o+2]=-sz*l;const u=fbm(x*.07+3,z*.07,4),q=fbm(x*.5,z*.5,2);gC.copy(F.g).lerp(u>0?F.h:F.d,klemm(Math.abs(u)*2.1,0,.9));const w=wegStark(x,z);if(w>0){C0.copy(F.w).lerp(F.w2,klemm(.45+q*1.4,0,1));gC.lerp(C0,w)}const st=klemm((.8-l)*3.2+q*.5,0,1)*(z>-30?1:.35);gC.lerp(F.e,st);C[o]=gC.r;C[o+1]=gC.g;C[o+2]=gC.b}
  for(let i=0;i<b-a;i++)for(let j=0;j<nz-1;j++){const e=i*nz+j,f=e+nz;I.push(e,f,e+1,e+1,f,f+1)}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(p,3));g.setAttribute('normal',new T.BufferAttribute(N,3));g.setAttribute('color',new T.BufferAttribute(C,3));g.setIndex(I);const q=mesh(g,m,0,0,0,lv,false);q.receiveShadow=true}};
const bis=(a,b,n,f=1)=>Array.from({length:n},(_,i)=>lerp(a,b,(i/(n-1))**f));
const landschaft=(x0,x1)=>{const a=LV.art,m=mat('#fff',{vertexColors:true,roughness:.93,stoff:'erde'}),fern=mat('#fff',{vertexColors:true,roughness:.95,stoff:'erde',sk:{s:.22,n:.8,f:.8}});
 if(a=='scooter'){netz(bis(-170,170,86),bis(170,-170,86),fern,85);return}
 let xs=[];const dx=a=='lauf'?.32:.9;for(let x=x0-34;x<=x1+34;x+=dx)xs.push(x);
 if(a=='lauf'){for(const b of BO)for(const [k,x] of [[b.q.rl,b.x],[b.q.rr,b.x+b.w]])if(!k)xs.push(x-.03,x+.03);xs.sort((p,q)=>p-q);xs=xs.filter((x,i)=>!i||x-xs[i-1]>.02)}
 netz(xs,a=='lauf'?[11,9,7.6,6.6,5.7,4.9,4.2,3.6,3.1,2.7,2.35,2.05,1.6,1.1,.4,-.4,-1.1,-1.7,-2.15,-2.5,-2.9,-3.4,-4,-4.7,-5.5,-6.4,-7.6,-9,-10.5,-12,-14,-16.2]:[24,20,17,14.5,12.5,11,9.5,8,6.7,5.5,4.4,3.4,2.5,1.6,.8,0,-.8,-1.6,-2.5,-3.4,-4.4,-5.5,-6.7,-8,-9.5,-11,-12.5,-14.2,-16.2],m,a=='lauf'?130:60);
 netz(bis(x0-170,x1+170,Math.ceil((x1-x0+340)/3.4)),bis(-15.6,-215,40,1.55),fern,45,-.05);
 // Grasbüschel und Blumen am Rand des Weges
 const P=[],n=a=='lauf'?(x1-x0)*6.5|0:a=='bahn'?(x1-x0)*3|0:420;for(let i=0;i<n;i++){const x=x0-10+rnd()*(x1-x0+20),z=a=='lauf'?(rnd()<.72?1.75+rnd()**1.4*5:-1.9-rnd()*4.5):a=='bahn'?-6+rnd()*17:-7+rnd()*9.5;if(wegStark(x,z)>.35)continue;if(a=='lauf'&&(!bei(x)||!bei(x+.5)||!bei(x-.5)))continue;const y=GH(x,z);if(a=='lauf'&&Math.abs(GH(x+.2,z)-y)>.35)continue;P.push({x,y:y-.03,z,r:rnd()*6,s:.55+rnd()*.75,c:rnd()})}
 const g=new T.BufferGeometry(),V=[],N=[];for(let i=0;i<7;i++){const w=i/7*TAU+.4,r=.05+(i%3)*.05,x=Math.cos(w)*r,z=Math.sin(w)*r,h=.24+(i*37%10)*.022,lx=Math.cos(w)*.13,lz=Math.sin(w)*.13,b=.026;V.push(x-Math.sin(w+.6)*b,0,z+Math.cos(w+.6)*b,x+Math.sin(w+.6)*b,0,z-Math.cos(w+.6)*b,x+lx,h,z+lz);for(let k=0;k<3;k++)N.push(Math.cos(w)*.35,.9,Math.sin(w)*.35)}g.setAttribute('position',new T.Float32BufferAttribute(V,3));g.setAttribute('normal',new T.Float32BufferAttribute(N,3));
 const F=erdFarben(),na=LICHT[Math.min(lvi,4)].na,q=new T.InstancedMesh(g,mat('#fff',{side:T.DoubleSide,roughness:.8,stoff:0}),P.length);P.forEach((p,i)=>{O.position.set(p.x,p.y,p.z);O.rotation.set(0,p.r,0);O.scale.setScalar(p.s);O.updateMatrix();q.setMatrixAt(i,O.matrix);q.setColorAt(i,C0.copy(F.g).lerp(p.c<.5?F.d:F.h,.75*Math.abs(p.c-.5)*2))});q.frustumCulled=false;q.receiveShadow=true;q.castShadow=false;lv.add(q);
 const B=P.filter((_,i)=>i%9==0).map(p=>({...p,s:.6+p.c*.5,c:['#fff6e6','#ffd23f','#ff7fae','#f0f0ff'][p.c*4|0]}));if(!na)multi(B,[['sph',null,0,.3,0,.12,.09,.12],['cyl','#5f8a3a',0,.15,0,.02,.3,.02]],false)};
// Boden im Spiegelkabinett: ein gewelltes Band statt einzelner Blöcke
const bandBoden=()=>{let i=0;while(i<BO.length){let j=i;while(j+1<BO.length&&BO[j].q.rr)j++;const x0=BO[i].x,x1=BO[j].x+BO[j].w,n=Math.max(2,Math.ceil((x1-x0)/.3)),zv=2.4,zh=-3.6,L=[];for(let k=0;k<=n;k++){const x=klemm(lerp(x0,x1,k/n),x0+.001,x1-.001),b=bei(x);L.push([x,hAuf(b,x)+wo(x)])}
  const bau=(f,m,sh=true)=>{const p=[],u=[],I=[];let c=0;f((a,b,d,e,ua,ub,ud,ue)=>{p.push(...a,...b,...d,...e);u.push(...ua,...ub,...ud,...ue);I.push(c,c+1,c+2,c+2,c+1,c+3);c+=4});const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('uv',new T.Float32BufferAttribute(u,2));g.setIndex(I);g.computeVertexNormals();return mesh(g,m,0,0,0,lv,sh)};
  bau(q=>{for(let k=0;k<n;k++){const [a,h]=L[k],[b,g]=L[k+1];q([a,-9,zv],[b,-9,zv],[a,h-.1,zv],[b,g-.1,zv],[a/4,0],[b/4,0],[a/4,(h+9)/4],[b/4,(g+9)/4])}},erdM);
  bau(q=>{for(let k=0;k<n;k++){const [a,h]=L[k],[b,g]=L[k+1];q([a,h,zv+.12],[b,g,zv+.12],[a,h,zh],[b,g,zh],[a/4,0],[b/4,0],[a/4,1.5],[b/4,1.5])}for(const [x,h,e] of [[x0,L[0][1],-1],[x1,L[n][1],1]]){const a=[x,-9,e<0?zh:zv+.12],b=[x,-9,e<0?zv+.12:zh],c=[x,h,e<0?zh:zv+.12],d=[x,h,e<0?zv+.12:zh];q(a,b,c,d,[0,0],[1.5,0],[0,2],[1.5,2])}},topM);
  // Bogenleiste vorn
  bau(q=>{const t=x=>.32+.4*Math.abs(Math.sin((x-x0)/.8*Math.PI));for(let k=0,m=Math.ceil((x1-x0)/.1);k<m;k++){const a=lerp(x0,x1,k/m),b=lerp(x0,x1,(k+1)/m),h=x=>{const y=klemm(x,x0+.001,x1-.001);return hAuf(bei(y),y)+wo(y)};q([a,h(a)-t(a),zv+.13],[b,h(b)-t(b),zv+.13],[a,h(a),zv+.13],[b,h(b),zv+.13],[0,0],[0,0],[0,0],[0,0])}},topM,false);
  for(let k=0,m=Math.max(1,Math.floor((x1-x0)/1.1));k<m;k++){const x=lerp(x0,x1,(k+.5)/m);birnen.push({x,y:hAuf(bei(x),x)+wo(x)-.16,z:zv+.2,s:1})}
  i=j+1}};
// Lampen auf Stäben am Weg entlang
const wegLampen=()=>{const S=[];for(let x=-12;x<ENDE-2;x+=2.35){const b=bei(x);if(!b||x-b.x<.3&&!b.q.rl||b.x+b.w-x<.3&&!b.q.rr)continue;const y=GH(x,-2.25);S.push({x,y,z:-2.25});birnen.push({x,y:y+.86,z:-2.25,s:1.45})}multi(S,[['cyl','#7a4a2a',0,.4,0,.07,.84,.07]])};
// Alles, was auf dem Weg steht, auf die Welle heben
const heben=()=>{const D=new Set([...M.filter(m=>m.art!='fahne').map(m=>m.g),...E.map(e=>e.g)]);for(const c of [...lv.children]){if(c.isInstancedMesh||D.has(c)||c.userData.fest)continue;const x=c.position.x,H=new T.Group();H.position.y=wo(x);if(c.userData.neig||c.isMesh&&c.geometry.type=='BoxGeometry'&&c.geometry.parameters.height<.2)c.rotation.z=Math.atan(woS(x));H.add(c);lv.add(H)}};
const brett=(x,y,w,o={})=>{const g=new T.Group();lv.add(g);const q=solid(x,y-.4,w,.4,{oben:1,g,x0:x,y0:y-.4,...o});box(w,.4,2.6,holzM,0,-.2,0,g);for(const e of [-1,1])box(.18,.46,2.7,holzD,e*(w/2-.3),-.2,0,g);g.position.set(x+w/2,y,0);g.userData.neig=1;FI.tausch(g);return q};
const kiste=(x,y)=>{solid(x,y,1,1,{fest:1});box(1,1,1.3,holzM,x+.5,y+.5,0);box(.16,1.02,1.34,holzD,x+.5,y+.5,0);for(const e of [-.42,.42])box(1.02,.16,1.34,holzD,x+.5,y+.5+e,0)};
const geschenk=(x,y,inh='muenze')=>{const g=new T.Group();lv.add(g);g.position.set(x+.5,y+.5,0);box(1,1,1.2,geschM,0,0,0,g);box(1.03,1.03,.26,bandM,0,0,0,g);box(.26,1.03,1.23,bandM,0,0,0,g);for(const e of [-1,1]){const l=mesh(new T.TorusGeometry(.17,.06,8,16),bandM,e*.17,.6,0,g);l.rotation.z=e*.5}solid(x,y,1,1,{fest:1,geschenk:inh,g,gy:y+.5})};
const mG=new T.CylinderGeometry(.34,.34,.1,26).rotateX(Math.PI/2),mI=new T.TorusGeometry(.25,.035,8,24),mS=new T.CapsuleGeometry(.045,.2,4,8);
const muenze=(x,y)=>{const g=new T.Group();lv.add(g);const a=mesh(mG,goldM,0,0,0,g);for(const z of [-.05,.05]){mesh(mI,bandM,0,0,z,g,false);mesh(mS,bandM,0,0,z,g,false)}g.position.set(x,y,0);M.push({x,y,g,art:'muenze'})};
const bogen=(x,y,w,n=5,h=1.4)=>{for(let i=0;i<n;i++){const q=n>1?i/(n-1):.5;muenze(x+q*w,y+Math.sin(q*Math.PI)*h)}};
const herzS=(()=>{const q=new T.Shape();q.moveTo(0,-.42);q.bezierCurveTo(-.7,.05,-.45,.5,-.2,.42);q.bezierCurveTo(-.06,.38,0,.26,0,.2);q.bezierCurveTo(0,.26,.06,.38,.2,.42);q.bezierCurveTo(.45,.5,.7,.05,0,-.42);return new T.ExtrudeGeometry(q,{depth:.16,bevelSize:.05,bevelThickness:.05,bevelSegments:3}).translate(0,0,-.08)})();
const knochenGeo=()=>{const g=new T.Group(),m=mat('#fff4dc',{roughness:.35,emissive:'#8a6a30',emissiveIntensity:.25});mesh(new T.CapsuleGeometry(.1,.42,6,14),m,0,0,0,g).rotation.z=1.57;for(const x of [-1,1])for(const y of [-1,1])mesh(new T.SphereGeometry(.14,16,12),m,x*.28,y*.1,0,g);g.rotation.z=.5;const h=new T.Group();h.add(g);return h};
const knochen=(x,y,fl)=>{const g=knochenGeo();lv.add(g);g.position.set(x,y,0);const ring=mesh(new T.TorusGeometry(.62,.035,8,36),bM,0,0,0,g,false);M.push({x,y,g,art:'knochen',...(fl?{vy:5,y0:y+.95}:{})})};
const beute=(x,y,art)=>{if(art=='knochen')return knochen(x,y,1);const g=new T.Group();lv.add(g);mesh(herzS,mat('#f0304a',{roughness:.25,emissive:'#a00018',emissiveIntensity:.3}),0,0,0,g);g.position.set(x,y,0);M.push({x,y,g,art,vy:5,y0:y+.95})};
// Gegner vom Rummel: Aufziehente, Hüpffrosch, Wespe, Igel
const augen=(g,x,y,z,k=1)=>{for(const e of [-1,1]){mesh(new T.SphereGeometry(.13*k,16,12),mat('#fff',{roughness:.3}),x+e*.15*k,y,z,g);mesh(new T.SphereGeometry(.07*k,12,10),mat('#111',{roughness:.2}),x+e*.15*k-.03*k,y,z+.09*k,g)}};
const GEG={
ente(g){const ge=mat('#ffd21f',{roughness:.35}),or=mat('#ff7a1a',{roughness:.4});const b=mesh(new T.SphereGeometry(.46,24,16),ge,.04,.42,0,g);b.scale.set(1.12,.78,.9);const sw=mesh(new T.ConeGeometry(.2,.4,14),ge,.52,.62,0,g);sw.rotation.z=-.9;mesh(new T.SphereGeometry(.3,22,16),ge,-.24,.86,0,g);const s1=mesh(new T.SphereGeometry(.15,16,12),or,-.52,.82,0,g);s1.scale.set(1.2,.45,1);for(const e of [-1,1]){mesh(new T.SphereGeometry(.07,14,10),mat('#fff'),-.42,.95,e*.15,g);mesh(new T.SphereGeometry(.042,10,8),mat('#111'),-.475,.95,e*.165,g);const f=mesh(new T.SphereGeometry(.24,16,12),ge,.1,.46,e*.38,g);f.scale.set(1.2,.7,.35)}for(const x of [-.22,.24])for(const e of [-1,1])mesh(new T.CylinderGeometry(.13,.13,.1,16),mat('#c4242f'),x,.13,e*.3,g).rotation.x=1.57;
 FI.tausch(g);const k=new T.Group();k.position.set(.18,.86,0);g.add(k);const m=mat('#c9ccd2',{roughness:.25,metalness:.6});mesh(new T.CylinderGeometry(.03,.03,.3,8),m,0,0,0,k);for(const e of [-1,1])mesh(new T.TorusGeometry(.09,.035,8,18),m,e*.09,.2,0,k);return{w:1,h:.95,v:1.25,dreher:k,seite:1}},
frosch(g){const gr=mat('#5bb52f',{roughness:.5}),b=mesh(new T.SphereGeometry(.45,24,16),gr,0,.38,0,g);b.scale.y=.78;const bb=mesh(new T.SphereGeometry(.36,20,14),mat('#d9ec9a'),0,.32,.14,g);bb.scale.y=.75;for(const e of [-1,1]){mesh(new T.SphereGeometry(.16,16,12),gr,e*.2,.74,.05,g);const f=mesh(new T.SphereGeometry(.18,14,10),gr,e*.42,.12,.1,g);f.scale.set(1.2,.6,1.4)}augen(g,0,.78,.15,1.2);const m=mesh(new T.TorusGeometry(.2,.025,8,20,Math.PI),mat('#2f5a14'),0,.45,.39,g);m.rotation.z=Math.PI;return{w:.9,h:.85,v:0,hopp:1}},
biene(g){const b=mesh(new T.SphereGeometry(.38,24,16),mat('#ffc81f',{roughness:.5}),0,.42,0,g);b.scale.set(1.2,1,1);for(const x of [-.05,.22]){const q=mesh(new T.TorusGeometry(x>0?.33:.37,.055,8,24),mat('#2a1c10'),x,.42,0,g);q.rotation.y=1.57}const fl=[-1,1].map(e=>{const f=mesh(new T.SphereGeometry(.26,16,10),new T.MeshPhysicalMaterial({color:'#dff4ff',transparent:true,opacity:.7,roughness:.1}),.05,.82,e*.18,g,false);f.scale.set(.7,1.1,.25);return f});augen(g,-.28,.5,.28,.9);mesh(new T.ConeGeometry(.07,.2,8),mat('#2a1c10'),.52,.42,0,g).rotation.z=-1.57;return{w:.95,h:.8,v:.9,flug:1,fl}},
igel(g){const k=mesh(new T.SphereGeometry(.44,20,14),mat('#7a5136'),0,.36,0,g);k.scale.set(1.1,.8,1);const st=mat('#4a2f1e',{roughness:.6});for(let i=0;i<46;i++){const a=rnd()*Math.PI,b=(rnd()-.5)*2.2,n=new T.Vector3(Math.cos(a)*.9+.18,Math.sin(a)*Math.cos(b),Math.sin(b)).normalize();const c=mesh(new T.ConeGeometry(.055,.34,6),st,n.x*.48,.36+n.y*.38,n.z*.42,g);c.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),n)}const n=mesh(new T.SphereGeometry(.24,16,12),mat('#e0b48c'),-.4,.28,.05,g);mesh(new T.SphereGeometry(.07,10,8),mat('#111'),-.64,.3,.05,g);augen(g,-.42,.42,.2,.65);return{w:.95,h:.75,v:.7,stachel:1}}};
const gegner=(art,x,y,a,b)=>{const g=new T.Group();lv.add(g);const o=GEG[art](g);g.position.set(x,y,0);E.push({art,g,x,y,y0:y,a,b,dir:-1,vy:0,t:rnd()*3,tot:0,...o})};
const stampfer=(x,h,o=0)=>{const g=new T.Group();lv.add(g);const du=mat('#2a1410');box(1.9,1.7,2,mat('#e3342f',{roughness:.4}),0,.85,0,g);for(const e of [-1,1]){mesh(new T.SphereGeometry(.22,14,10),mat('#fff'),e*.4,1.05,1,g);mesh(new T.SphereGeometry(.11,10,8),mat('#111'),e*.38,1,1.17,g);const b=box(.55,.12,.1,du,e*.4,1.36,1.04,g);b.rotation.z=e*.4}box(.8,.14,.1,du,0,.45,1.03,g);mesh(new T.CylinderGeometry(.12,.12,9,8),mat('#c9ccd2'),0,6.2,0,g);
 const wf=mesh(new T.PlaneGeometry(2,2.6),glow('#ffd23f',{transparent:true,opacity:.5}),x,h+.03,0,lv,false);wf.rotation.x=-1.57;E.push({art:'stampfer',g,x,y:h,h0:h,o,w:1.8,h:1.65,wf,klotz:1,t:0,tot:0})};
const ballwerfer=(x,h,ende)=>{const g=new T.Group();lv.add(g);const c=LV.eis?'#fff':farben[1+(x|0)%4];mesh(new T.SphereGeometry(.6,24,16),mat(c,{roughness:LV.eis?.9:.3}),0,0,0,g);for(const q of [0,1])mesh(new T.TorusGeometry(.6,.07,8,30),mat(LV.eis?'#bcd6ee':'#fff6e6'),0,0,0,g).rotation.y=q*1.57;E.push({art:'ball',g,x:-99,x0:x,h0:h,ende,y:h,w:1.05,h:1.15,t:1.5,tot:0})};
const trampolin=(x,h)=>{const g=new T.Group();lv.add(g);g.position.set(x+.9,h,0);mesh(new T.CylinderGeometry(.9,.9,.14,30),mat('#1f74c9',{roughness:.4}),0,.5,0,g);const m=mesh(new T.CylinderGeometry(.74,.74,.05,28),mat('#ffd23f'),0,.59,0,g);for(let i=0;i<5;i++){const a=i/5*TAU;mesh(new T.CylinderGeometry(.05,.05,.5,8),mat('#c9ccd2'),Math.cos(a)*.75,.25,Math.sin(a)*.75,g)}U.push({x,y:h,w:1.8,h:.55,vx:0,vy:0,oben:1,tramp:1,g,t:0})};
const fahne=(x,h)=>{const g=new T.Group();lv.add(g);g.position.set(x,h,-.9);mesh(new T.CylinderGeometry(.06,.06,3.2,10),mat('#fff'),0,1.6,0,g);mesh(new T.SphereGeometry(.13,14,10),goldM,0,3.25,0,g);const m=mat('#8a94a6',{side:T.DoubleSide}),f=mesh(new T.PlaneGeometry(1.2,.75,8,1).translate(.6,0,0),m,0,.9,0,g);M.push({art:'fahne',x,y:h+1,h,g,f,m,an:0});anim.push(t=>{const p=f.geometry.attributes.position;for(let i=0;i<p.count;i++)p.setZ(i,Math.sin(p.getX(i)*4-t*6)*.12*p.getX(i));p.needsUpdate=true})};
// Lücken sind Bällebäder
let baelle=[];const loch0=(x,w)=>{const bk=mesh(new T.BoxGeometry(w+(LV.innen?0:.5),7,BT),mat('#1f74c9',{roughness:.5}),x+w/2,-5.6,-.6,lv,false);bk.userData.fest=1;if(!LV.innen){const g=new T.Group();lv.add(g);g.userData.fest=1;const m=[mat('#e3342f',{roughness:.3}),mat('#fff6e6',{roughness:.3})];for(let i=0,n=Math.max(4,Math.round(w/.55));i<n;i++)mesh(new T.CylinderGeometry(.2,.2,w/n+.01,14),m[i%2],x+(i+.5)*w/n,-2,2.42,g).rotation.z=1.5708;FI.tausch(g)}for(let i=0,n=w*17|0;i<n;i++)baelle.push({x:x+.2+rnd()*(w-.4),y:-2.1+rnd()*.32,z:-3.3+rnd()*5.5,s:1,c:bunt[rnd()*6|0]})};
// ---------- Bausteine; jeder bekommt die Stelle x und die Bodenhöhe h
let cx,ch;const G=(w,h=ch)=>{const x=cx;boden(x,w,h);cx+=w;ch=h;return x},loch=w=>{const x=cx;loch0(x,w);cx+=w;return x};
const pfosten=(x,h,ho,m)=>{mesh(new T.CylinderGeometry(.17,.2,ho,14),m,x,h+ho/2,-1.6);mesh(new T.SphereGeometry(.28,16,12),birne,x,h+ho+.12,-1.6,lv,false)};
const ST={
hund(){const x=G(7);HM.push({x:x+4,h:ch});bogen(x+1,ch+1.1,2,3,0)},
wiese(d){const x=G(10);bogen(x+2,ch+1.2,4,5,.8);gegner('ente',x+7,ch,x+2,x+9.2)},
graben(d){G(3);const w=2.6+d*1.3,x=loch(w);bogen(x-.3,ch+2,w+.6,5,1.1);G(3.5)},
treppe(d){const h=ch;G(2.5);for(let i=1;i<=3;i++){const x=G(2.2,h+i);muenze(x+1.1,h+i+1.1)}const x=G(5);gegner(d>.3?'igel':'frosch',x+3.5,ch,x+.6,x+4.6);for(let i=2;i>=0;i--)G(1.8,h+i)},
geschenke(d,n){const x=G(10),h=ch;brett(x+.3,h+2,2.1);for(let i=0;i<4;i++)i%2?kiste(x+3+i,h+3):geschenk(x+3+i,h+3,i==0?(n%2?'herz':'muenze'):'muenze');gegner(d>.3?'frosch':'ente',x+8,h,x+2,x+9.3);bogen(x+3.5,h+5.2,3,4,0)},
geschenkK(d){const x=G(9),h=ch;kiste(x+3,h+3);geschenk(x+4,h+3,'knochen');kiste(x+5,h+3);bogen(x+3,h+1.2,3,4,0)},
trampolinK(d){const h=ch,x=G(8);trampolin(x+3,h);for(let i=0;i<3;i++)muenze(x+3.9,h+3+i*1.2);knochen(x+3.9,h+7.6);brett(x+6.3,h+5,4.5);bogen(x+7,h+6.1,3,4,0);G(6)},
turm(){const x=G(9),h=ch;brett(x+1,h+2.1,1.9);brett(x+4.2,h+4.1,1.9);brett(x+1,h+6.1,1.9);muenze(x+5.1,h+5.1);knochen(x+1.95,h+7.2)},
bretter(d){G(2.5);const n=3,g=2+d*.5,b=3.1-d*.5,w=n*b+(n+1)*g,x=loch(w);for(let i=0;i<n;i++){const X=x+g+i*(b+g),y=ch+.6+[0,1.1,.4][i];brett(X,y,b);muenze(X+b/2,y+1.1)}G(3.5)},
igelweg(d){const x=G(11);gegner('igel',x+4.5,ch,x+2.5,x+6);bogen(x+3,ch+2.4,3,4,.5);if(d>.3)gegner('igel',x+8.5,ch,x+7,x+10)},
bienen(d){G(3);const w=2.8+d*.8,x=loch(w);gegner('biene',x+w/2+2.6,ch+1.1,x+w/2-.5,x+w/2+4.5);bogen(x,ch+2.1,w,4,.9);G(6)},
stampfer(d){const x=G(9);stampfer(x+4.5,ch,0);for(const q of [2.3,6.6])muenze(x+q,ch+.9)},
baelle(d){const x=G(13);ballwerfer(x+12.4,ch,x+.8);for(let i=0;i<5;i++)muenze(x+2+i*2,ch+1.1+(i%2)*1.4)},
tal(d){const h=ch;for(let i=1;i<=2;i++)G(2.4,h+i);const x=G(4.5,h+3);bogen(x+.8,h+4.1,3,4,.4);const y=loch(3+d);brett(y+1,h+1.4,1.6);for(let i=0;i<4;i++)muenze(y+.3+i*.9,h+3.9-i*.75);G(3,h);const z=G(5,h);gegner('frosch',z+2.5,h,z+.5,z+4.5)},
F(){const x=G(5);fahne(x+2.5,ch)},
// ---- Hier braucht ihr einander
kisten(){const x=G(11),h=ch,kx=x+7,K=[];for(let i=0;i<4;i++){const g=new T.Group();lv.add(g);g.position.set(kx+.5,h+i+.5,0);const c=mat(bunt[(i*2+1)%6],{roughness:.6});box(1,1,1.7,c,0,0,0,g);for(const e of [-.42,.42]){box(1.03,.14,1.74,holzD,0,e,0,g);box(.14,1.03,1.74,holzD,e,0,0,g)}FI.tausch(g);K.push(g)}
 SP.push({typ:0,x:kx,h,zu:1,q:solid(kx,h,1,4,{sperre:1}),K});bogen(kx+1.6,h+1.1,1.8,3,0)},
tanztor(){const x=G(12),h=ch,kx=x+8.2,fl=[];for(let i=0;i<4;i++)for(let j=0;j<2;j++){const m=glow(bunt[(i+j*2)%6]),q=mesh(new T.BoxGeometry(1,.06,1),m,x+3.6+i*1.08,h+.03,-.5+j*1.08,lv,false);fl.push({q,c:new T.Color(bunt[(i+j*2)%6]),n:i+j})}
 for(const e of [-1,1])pfosten(kx+.4+e*.0,h,4.6,mat('#7a2fb0'));const g=new T.Group();lv.add(g);g.position.set(kx+.4,h,0);box(.5,4.2,2.8,mat('#fff',{map:textTafel('♪','#b0277c','#ffe27a',128,256)}),0,2.1,0,g);const ku=mesh(new T.SphereGeometry(.55,20,14),new T.MeshStandardMaterial({color:'#dfe7f5',metalness:.9,roughness:.15,flatShading:true,envMapIntensity:1.4}),x+5.2,h+4.9,-.6);mesh(new T.CylinderGeometry(.03,.03,6,6),mat('#ddd'),x+5.2,h+8.3,-.6);
 const S={typ:1,x:kx,h,zu:1,q:solid(kx+.1,h,.6,4.2,{sperre:1}),g,fl,an:0};SP.push(S);anim.push((t,dt)=>{ku.rotation.y=t*(S.an>0?3:.6);if(S.an>0)S.an-=dt;for(const f of fl){const a=S.an>0?(Math.sin(t*14+f.n*1.6)>0?(HDR?4.2:1.5):.35):.45+.12*Math.sin(t*2+f.n);f.q.material.color.copy(f.c).multiplyScalar(a)}if(!S.zu&&g.position.y>h-4.4)g.position.y-=dt*5});bogen(kx+1.6,h+1.1,1.6,3,0)},
cheerwand(){const x=G(9),h=ch;const g=new T.Group();lv.add(g);g.position.set(x+7.5,h,0);mesh(new T.CylinderGeometry(.9,.9,.14,30),mat('#1f74c9',{roughness:.4}),0,.5,0,g);mesh(new T.CylinderGeometry(.74,.74,.05,28),mat('#ffd23f'),0,.59,0,g);for(let i=0;i<5;i++){const a=i/5*TAU;mesh(new T.CylinderGeometry(.05,.05,.5,8),mat('#c9ccd2'),Math.cos(a)*.75,.25,Math.sin(a)*.75,g)}FI.tausch(g);g.scale.setScalar(.001);
 const se=new T.Group();lv.add(se);se.position.set(x+5.4,h+3.3,.4);mesh(new T.CylinderGeometry(.03,.03,1.4,8),mat('#fff'),0,.7,0,se);mesh(new T.SphereGeometry(.2,16,12),mat('#f0304a',{roughness:.3}),0,0,0,se);const st=mesh(new T.ConeGeometry(.16,.3,12),goldM,0,-.24,0,se);
 const y=G(6,h+4.4);bogen(y+1,h+5.5,4,5,.5);SP.push({typ:2,x:x+9,h,zu:1,g,se,tx:x+6.6,tr:null});G(3,h+2.2);G(2.4,h)},
spiegelwahl(){const x=G(17),h=ch,ri=1+(rnd()*2|0),S={typ:3,x:x+15,h,zu:1,ri,x0:x};for(let i=0;i<3;i++){geschenk(x+2.8+i*4.2,h+3.1,'wahl'+i);const q=U[U.length-1];q.wahl=S;WAHL.push({x:x+3.3+i*4.2,h,ok:i==ri,i})}
 const g=new T.Group();lv.add(g);g.position.set(x+15.3,h,0);box(.5,4.4,2.8,mat('#dff4f2',{roughness:.08,metalness:.3,envMapIntensity:1.6}),0,2.2,0,g);for(const y of [0,4.4])box(.7,.24,3,goldM,0,y,0,g);S.g=g;S.q=solid(x+15,h,.6,4.4,{sperre:1});SP.push(S);anim.push((t,dt)=>{if(!S.zu&&g.position.y>h-4.7)g.position.y-=dt*5})}};
const PLAN={0:['hund','wiese','graben','kisten','geschenke','hund','treppe','F','tanztor','trampolinK','bretter','hund','cheerwand','F','geschenkK','bienen','turm','graben','kisten','hund'],
 2:['hund','geschenkK','graben','spiegelwahl','hund','igelweg','tanztor','F','stampfer','bretter','hund','cheerwand','turm','F','kisten','geschenke','tal','spiegelwahl','F','baelle','trampolinK','hund']};
// Weg des Hundes: Bodenhöhe an jeder Stelle, über Lücken springt er im Bogen
let WEG=[];const wegBauen=()=>{WEG=[];for(let x=-14;x<ENDE;x+=.25){const b=bei(x);WEG.push(b?hAuf(b,x):null)}for(let i=0;i<WEG.length;i++)if(WEG[i]==null){let j=i;while(j<WEG.length&&WEG[j]==null)j++;const a=WEG[i-1]??0,b=WEG[j]??a;for(let k=i;k<j;k++){const u=(k-i+1)/(j-i+1);WEG[k]=lerp(a,b,u)+Math.sin(u*Math.PI)*(j-i)*.09}i=j}};
const wegH=x=>{const q=klemm((x+14)*4,0,WEG.length-1.001),i=q|0;return WEG.length>1?lerp(WEG[i],WEG[i+1],q-i):0};

// ---------- Rummelplatz im Hintergrund
const reihe=(n,x0,x1,z0,z1,yb,a,b,col)=>Array.from({length:n},(_,i)=>{const z=z0+rnd()*(z1-z0),w=Math.abs(z)*.6;return{x:x0-w+(i+rnd()*.8)/n*(x1-x0+2*w),z,y:yb,r:(rnd()-.5)*.7,s:a+rnd()*(b-a),c:col?col[rnd()*col.length|0]:'#fff'}});
const riesenrad=(x,y,z,R,nacht)=>{const g=new T.Group();lv.add(g);g.position.set(x,y,z);const ra=new T.Group();ra.position.y=R*1.18;g.add(ra);const w=mat('#f4efe6',{roughness:.5}),b=licht(nacht?'#ffc870':'#ffcf80',nacht?6:4),fe=new T.Group();
 for(const e of [-1,1]){for(const k of [1,.72])mesh(new T.TorusGeometry(R*k,R*.016,6,60),w,0,0,e*R*.07,fe,false);for(const k of [-1,1]){const q=mesh(new T.CylinderGeometry(R*.028,R*.04,R*1.3,8),mat('#c4303a'),k*R*.27,-R*.6,e*R*.13,ra,false);q.rotation.z=k*.42}}
 for(let i=0;i<12;i++){const a=i/12*TAU;for(const e of [-1,1]){const q=box(R*.018,R,R*.018,w,Math.sin(a)*R/2,Math.cos(a)*R/2,e*R*.07,fe);q.rotation.z=-a;q.castShadow=false}for(let k=0;k<4;k++){const c=a+k*TAU/48;mesh(new T.SphereGeometry(R*.021,6,5),b,Math.sin(c)*R,Math.cos(c)*R,R*.09,fe,false)}}mesh(new T.SphereGeometry(R*.09,16,12),mat('#ffc81f'),0,0,R*.1,fe,false);FI.tausch(fe);ra.add(fe);
 const go=Array.from({length:12},(_,i)=>{const q=new T.Group(),m=mat(bunt[i%6],{roughness:.45});const k=mesh(new T.SphereGeometry(R*.085,16,10,0,TAU,1.35,1.8),m,0,-R*.06,0,q,false);mesh(new T.ConeGeometry(R*.1,R*.07,14),m,0,R*.05,0,q,false);mesh(new T.CylinderGeometry(R*.008,R*.008,R*.12,6),w,0,0,0,q,false);FI.tausch(q);ra.add(q);return q});
 anim.push(t=>{const a=t*.16;fe.rotation.z=-a;go.forEach((q,i)=>{const c=a+i/12*TAU;q.position.set(Math.sin(c)*R,Math.cos(c)*R-R*.04,0)})})};
const karussell=(x,y,z,k)=>{const g=new T.Group();lv.add(g);g.position.set(x,y,z);g.scale.setScalar(k);const da=mat('#fff',{map:streifen('#c4303a','#fff1d8',24)}),fest=new T.Group();mesh(new T.CylinderGeometry(5.4,5.8,.8,36),mat('#c4303a'),0,.4,0,fest,false);const kg=mesh(new T.ConeGeometry(6.2,3,36,1,true),da,0,8.2,0,fest,false);mesh(new T.CylinderGeometry(6.2,6.2,.8,36,1,true),da,0,6.4,0,fest,false);mesh(new T.SphereGeometry(.5,16,12),mat('#ffc81f'),0,9.9,0,fest,false);FI.tausch(fest);g.add(fest);
 const dr=new T.Group();g.add(dr);mesh(new T.CylinderGeometry(1.4,1.4,6,20),mat('#ffd98a'),0,3.6,0,dr,false);for(let i=0;i<8;i++){const a=i/8*TAU,p=new T.Group(),m=mat(['#fff6e6','#8a5a34','#f0b0c0','#3f3f4a'][i%4]);p.position.set(Math.cos(a)*4.3,2.4,Math.sin(a)*4.3);p.rotation.y=-a;dr.add(p);mesh(new T.CylinderGeometry(.09,.09,5.2,8),goldM,0,1.4,0,p,false);const b=mesh(new T.CapsuleGeometry(.42,1,6,12),m,0,0,0,p,false);b.rotation.x=1.57;const h=mesh(new T.CapsuleGeometry(.24,.7,6,10),m,0,.75,-.85,p,false);h.rotation.x=.5;mesh(new T.SphereGeometry(.28,12,10),m,0,1.15,-1.15,p,false).scale.z=1.5;for(const e of [-1,1])for(const f of [-1,1])mesh(new T.CapsuleGeometry(.12,.6,4,8),m,e*.22,-.65,f*.5,p,false).rotation.x=f*.6}FI.tausch(dr);anim.push(t=>{dr.rotation.y=t*.55})};
const WAREN=['Popcorn','Lose','Zuckerwatte','Dosenwerfen','Mandeln','Entenangeln','Eis','Crêpes'];
const bude=(x,y,z,i,k=1)=>{const g=new T.Group();lv.add(g);const c=bunt[i%6],w=mat('#fff1d8',{roughness:.8}),f=mat(c,{roughness:.6}),st=mat('#fff',{map:streifen(c,'#fff6e6',10),side:T.DoubleSide});
 box(5.6,1.5,2.6,f,0,.75,0,g);box(5.9,.2,3,w,0,1.55,.1,g);box(5.6,4.6,.3,mat(new T.Color(c).multiplyScalar(.35)),0,2.3,-1.3,g);for(const e of [-1,1])box(.22,4.8,.22,w,e*2.7,2.4,1.2,g);const m=box(6.3,.12,2.5,st,0,4.85,1.15,g);m.rotation.x=.42;box(6.1,.3,2.8,f,0,5.35,-.3,g);
 const sch=mat('#fff',{map:TX[i]??=textTafel(WAREN[i%8],i%2?'#b3222e':'#0f5f74')});box(4.6,1.15,.2,sch,0,6.1,.5,g);
 for(let j=0;j<9;j++){const a=mat(bunt[(i+j)%6],{roughness:.5});if(i%8==2)mesh(new T.SphereGeometry(.42,12,10),mat(j%2?'#ffc4dc':'#bfe6ff'),-2.2+j*.55,2.4+(j%2)*.5,.3,g,false);else if(i%8==3)mesh(new T.CylinderGeometry(.2,.2,.45,12),a,-1.2+(j%4)*.6,1.9+(j/4|0)*.48,-.5,g,false);else mesh(new T.SphereGeometry(.26,10,8),a,-2.2+j*.55,1.9+Math.sin(j*2)*.12,.7,g,false)}
 g.position.set(x,y,z);g.scale.setScalar(k);const p=g.position.clone(),q=g.scale.clone();g.position.set(0,0,0);g.scale.setScalar(1);FI.tausch(g);g.position.copy(p);g.scale.copy(q)};
const zelte=(P,a,b)=>{const m=mat('#fff',{map:streifen(a,b,24)}),d=mat('#fff',{map:streifen(b,a,24)});multi(P,[['zyl','#fff',0,3,0,12,6,12,0,0,0,m],['keg','#fff',0,9,0,14.5,6.4,14.5,0,0,0,d],['cyl','#fff6e6',0,13.4,0,.25,3.4,.25],['cone',a,.9,14.6,0,1,1.8,.2,0,0,-1.57]])};
g0.zyl=new T.CylinderGeometry(.5,.5,1,40,1,true);g0.keg=new T.ConeGeometry(.5,1,40,1,true);
const ballons=P=>multi(P,[['sph',null,0,3.2,0,1.5,1.8,1.5],['cyl','#ffffff',0,1.1,0,.05,2.8,.05]],false);
const birnenNetz=(P,g=.1)=>{if(!P.length)return;const q=new T.InstancedMesh(new T.SphereGeometry(g,8,6),licht('#fff',LV&&LICHT[Math.min(lvi,4)].na?5:3.4),P.length);P.forEach((p,i)=>{O.position.set(p.x,p.y,p.z);O.rotation.set(0,0,0);O.scale.setScalar(p.s||1);O.updateMatrix();q.setMatrixAt(i,O.matrix);q.setColorAt(i,C0.set(p.c=='#fff'||p.c=='#fff6d8'?'#ffe6bc':p.c))});q.frustumCulled=false;lv.add(q);return q};
const lichterkette=(x0,x1,z,y,ab=9)=>{const L=[];for(let x=x0;x<x1;x+=.75)L.push({x,y:y-Math.sin(mod(x-x0,ab)/ab*Math.PI)*1.3,z,c:['#ffe9a0','#ffb0c8','#a8e8ff','#ffd9a0'][mod(Math.round(x/.75),4)],s:1.35});birnenNetz(L,.13);const P=[];for(let x=x0;x<x1;x+=ab)P.push({x,z,y:-2.2});multi(P,[['cyl','#e8dfd0',0,(y+2.2)/2,0,.16,y+2.2,.16]],false)};
const aufs=P=>P.map(p=>({...p,y:GH(p.x,p.z)-.12}));
const platz=(x0,x1,o={})=>{const l=LV,n=l.nacht,W=x1-x0,y=o.y??-2.2;landschaft(x0,x1);
 for(let x=x0-6,i=lvi*3;x<x1+10;x+=8.6+rnd()*2.4){const z=-9.6-rnd()*1.2;bude(x,GH(x,z)-.06,z,i++,.92+rnd()*.12);LU.push({x,y:y+4,z:z+2.2})}
 const zP=aufs(reihe(Math.max(3,W/26|0),x0,x1,-20,-30,y,.8,1.25));zelte(zP.filter((_,i)=>i%2==0),'#c4303a','#fff1d8');zelte(zP.filter((_,i)=>i%2==1),'#13808a','#fff1d8');
 for(let x=x0+24;x<x1+30;x+=78)riesenrad(x,GH(x,-46)-.6,-46,15,n);for(let x=x0+62;x<x1+20;x+=84)karussell(x,GH(x,-19)-.3,-19,.95);
 const gruen=n?['#234a3a','#2c5a44']:['#4f7f34','#6c9a3a','#3f7038','#8a9a3c'];multi(aufs(reihe(W/7|0,x0,x1,-15,-42,y,.34,.52,gruen)),baum);
 multi(aufs(reihe(W/3.2|0,x0-40,x1+40,-48,-150,y,.45,.85,gruen)),[['cyl','#6a4028',0,3,0,1.6,7,1.6],['busch',null,0,10,0,11,11.5,11],['busch',null,3,7.4,2,7,6,7,0,1.3]],false);
 ballons(reihe(W/8|0,x0,x1,-6,-8,y,.8,1.1,bunt).map(p=>({...p,y:y+1.4+rnd()*1.5})));
 lichterkette(x0-10,x1+20,-5.2,5.4+(o.hoch||0));himmelDeko(x0,x1)};
const himmelDeko=(x0,x1)=>{if(LV.sterne)multi(Array.from({length:260},()=>({x:x0+(rnd()-.2)*(x1-x0+500),y:rnd()**1.3*170-2,z:-262,s:.18+rnd()**3*.55,c:'#fff'})),[['sph',0,0,0,0,2,2,2,0,0,0,licht('#fff',1.8,{fog:false})]],false)};
// ---------- Spiegelkabinett: Wand mit Rahmen, dahinter Nischen mit verzerrten Doppelgängern
const ZERR=[[2.1,1.05],[.85,1.85],[1.75,1.75],[1.25,-1.3],[2.4,.8]];
const spiegelhalle=()=>{const WZ=-4.1,L=[];for(const w of WAHL)L.push({x:w.x,h:w.h+wo(w.x),b:1.55,ho:2.9,wahl:w});
 let k=0;for(let x=1;x<ENDE-4;x+=6.6){const h0=wegH(x),h=h0+wo(x);if(L.some(q=>Math.abs(q.x-x)<4)||[-1.7,0,1.7].some(o=>Math.abs(wegH(x+o)-h0)>.04)||SP.some(q=>Math.abs(q.x-x)<2.4))continue;L.push({x,h,b:1.5,ho:3.5,z:ZERR[k++%5]})}
 const wM=mat('#0f5f68',{roughness:.7}),wM2=mat('#0b4750',{roughness:.7});
 L.sort((a,b)=>a.x-b.x);for(let a=-20;a<ENDE+10;a+=44){const b=a+44,sh=new T.Shape();sh.moveTo(a,-8);sh.lineTo(b,-8);sh.lineTo(b,26);sh.lineTo(a,26);sh.closePath();for(const q of L)if(q.x>a+2&&q.x<b-2){const p=new T.Path(),y=q.h+.25;p.moveTo(q.x-q.b,y);p.lineTo(q.x-q.b,y+q.ho-1);p.quadraticCurveTo(q.x-q.b,y+q.ho,q.x,y+q.ho+.35);p.quadraticCurveTo(q.x+q.b,y+q.ho,q.x+q.b,y+q.ho-1);p.lineTo(q.x+q.b,y);p.closePath();sh.holes.push(p);q.da=1}mesh(new T.ShapeGeometry(sh,14),wM,0,0,WZ,lv,false)}
 for(let x=-18;x<ENDE+8;x+=6.6)if(!L.some(q=>q.da&&Math.abs(q.x-x-3.3)<2))box(.5,30,.3,wM2,x+3.3,10,WZ+.1).castShadow=false;
 const gl=new T.MeshStandardMaterial({color:'#bff2f0',transparent:true,opacity:.08,roughness:.05,envMapIntensity:1.5}),hi=mat('#8fd6d8',{emissive:'#3d8f96',emissiveIntensity:.55}),bo=mat('#5fb0b6'),LB=[];
 for(const q of L){if(!q.da)continue;const y=q.h+.25;mesh(new T.PlaneGeometry(9,9),hi,q.x,y+2.5,WZ-3.6,lv,false);const f=mesh(new T.PlaneGeometry(9,3.6),bo,q.x,y-.02,WZ-1.8,lv,false);f.rotation.x=-Math.PI/2;
  const P=[[-q.b,0],[-q.b,q.ho-1],[-q.b*.72,q.ho-.12],[0,q.ho+.33],[q.b*.72,q.ho-.12],[q.b,q.ho-1],[q.b,0]].map(([a,b])=>new T.Vector3(q.x+a,y+b,WZ));const rk=new T.CurvePath();for(let i=0;i<P.length-1;i++)rk.add(new T.LineCurve3(P[i],P[i+1]));mesh(new T.TubeGeometry(rk,60,.15,8),goldM,0,0,0,lv,false);box(q.b*2+.5,.3,.5,goldM,q.x,y-.05,WZ+.1);
  for(let i=0;i<=16;i++){const p=rk.getPointAt(i/16);LB.push({x:p.x,y:p.y,z:WZ+.2,c:q.wahl?'#ff9ac0':'#fff0b0',s:1})}
  const gf=new T.Shape(P.map(p=>new T.Vector2(p.x,p.y)));mesh(new T.ShapeGeometry(gf),gl,0,0,WZ+.03,lv,false);for(const e of [-.5,.1]){const s=mesh(new T.PlaneGeometry(.16,q.ho*.8),glow('#ffffff',{transparent:true,opacity:.2}),q.x+e*q.b,y+q.ho/2,WZ+.05,lv,false);s.rotation.z=-.3}
  q.y=y;q.tz=WZ-1.7;if(q.wahl){const H=KO.baueHund({gr:1.95,band:q.wahl.ok?'#e02434':['#1f74c9','#19a05a','#1f74c9'][q.wahl.i]});H.g.position.set(q.x,y,WZ-1.6);H.g.rotation.y=Math.PI*.88;lv.add(H.g);const v=q.wahl.ok?[1,1]:q.wahl.i%2?[.66,1.2]:[1.3,.66];H.g.scale.set(1.95*v[0],1.95*v[1],1.95*v[0]);q.H=H;anim.push((t,dt)=>{if(Math.abs(q.x-cam.position.x)<18)KO.hundZug(H,{sitz:1},dt,t+q.x)})}else SPG.push(q)}
 birnenNetz(LB,.09);
 // Decke: Kronleuchter
 for(let x=4;x<ENDE;x+=17){const g=new T.Group();lv.add(g);const h=Math.max(wegH(x),wegH(x+3),wegH(x-3))+8.4;g.position.set(x,h,-1.6);LU.push({x,y:h,z:-1});mesh(new T.CylinderGeometry(.05,.05,9,6),goldM,0,4.5,0,g,false);mesh(new T.TorusGeometry(1.1,.07,8,30),goldM,0,0,0,g,false).rotation.x=1.57;for(let i=0;i<8;i++){const a=i/8*TAU;mesh(new T.SphereGeometry(.17,10,8),licht('#ffdf98',7),Math.cos(a)*1.1,.2,Math.sin(a)*1.1,g,false)}FI.tausch(g)}
 const fl=mesh(new T.PlaneGeometry(700,40),mat(LV.gr),ENDE/2,-2.6,-10,lv,false);fl.rotation.x=-Math.PI/2};
// ---------- Ziel: Tor zur nächsten Station
const zielTor=()=>{const zx=G(9);ZIEL=zx+5;ENDE=cx+20;G(24);const na=lvi==0?'Achterbahn':'Autoscooter';
 for(const e of [-1,1]){const p=new T.Group();lv.add(p);p.position.set(ZIEL+1.2+e*4.15,ch,-2);mesh(new T.CylinderGeometry(.42,.42,5,24),mat('#fff',{map:(()=>{const t=streifen('#c4303a','#fff1d8',8);t.rotation=.6;return t})()}),0,2.5,0,p);mesh(new T.SphereGeometry(.55,20,14),goldM,0,5.2,0,p);FI.tausch(p)}
 box(7.4,1.5,.3,mat('#fff',{map:textTafel(na,'#c4242f','#fff6e6',720,146)}),ZIEL+1.2,ch+5.1,-1.7);const L=[];for(let i=0;i<=20;i++)for(const y of [4.25,5.95])L.push({x:ZIEL-2.5+i*.37,y:ch+y+wo(ZIEL+1.2),z:-1.45,c:'#ffe27a',s:1.1});birnenNetz(L,.1)};
// ---------- Achterbahn: Strecke aus Punkten, der Zug fährt an ihr entlang
let BN=null,Q={};
const bahnPunkt=(q,o)=>{const B=BN,k=klemm(q/B.ds,0,B.X.length-1.001),i=k|0,u=k-i;o.x=lerp(B.X[i],B.X[i+1],u);o.y=lerp(B.Y[i],B.Y[i+1],u);o.z=lerp(B.Z[i],B.Z[i+1],u);o.a=Math.atan2(B.Y[i+1]-B.Y[i],B.X[i+1]-B.X[i]);return o};
const wagenBau=(c,vorn)=>{const g=new T.Group(),m=mat(c,{roughness:.28,envMapIntensity:.6}),sh=new T.Shape();sh.moveTo(-.95,.12);sh.lineTo(.8,.12);sh.quadraticCurveTo(vorn?1.5:1.02,.2,vorn?1.32:.98,.55);sh.quadraticCurveTo(vorn?1.02:.9,.86,.55,.84);sh.lineTo(.42,.6);sh.lineTo(-.55,.6);sh.lineTo(-.72,1.16);sh.quadraticCurveTo(-1.02,1.2,-1,.8);sh.closePath();
 const e=mesh(new T.ExtrudeGeometry(sh,{depth:1.06,bevelEnabled:true,bevelSize:.07,bevelThickness:.08,bevelSegments:3}),m,0,0,-.53,g);const st=new T.Shape();st.absarc(0,0,.2,0,TAU);mesh(new T.CylinderGeometry(.2,.2,.06,5),goldM,.05,.38,.63,g).rotation.x=1.57;box(1.7,.09,1.32,goldM,-.05,.14,0,g);
 for(const x of [-.6,.6])for(const z of [-.52,.52])mesh(new T.CylinderGeometry(.17,.17,.12,18),mat('#23242c'),x,.02,z,g).rotation.x=1.57;if(vorn){mesh(new T.SphereGeometry(.13,14,10),licht('#ffe2a0',7),1.3,.5,.3,g);mesh(new T.SphereGeometry(.13,14,10),licht('#ffe2a0',7),1.3,.5,-.3,g)}
 const b=mesh(new T.TorusGeometry(.3,.035,8,20,Math.PI),mat('#e8e8ee',{metalness:.7,roughness:.25}),.38,.72,0,g);b.rotation.y=1.57;FI.tausch(g);return g};
const WFARB=['#0b7a50','#a8bd22','#d81f40'];
const baueBahn=()=>{const R=[[0,0,0]],ev=[];let x=0,y=0,z=0,za=0;const p=(a,b,c=0)=>{R.push([a,b,c])},gerade=l=>{const n=Math.ceil(l/.3);for(let i=1;i<=n;i++){za=Math.min(0,za+l/n*.17);p(x+l*i/n,y,za)}x+=l},hang=(l,h)=>{const n=Math.ceil(l/.3);for(let i=1;i<=n;i++){const u=i/n;za=Math.min(0,za+l/n*.17);p(x+l*u,y+h*sanft(u),za)}x+=l;y+=h},
  loop=r=>{const n=70;for(let i=1;i<=n;i++){const a=i/n*TAU;p(x+r*Math.sin(a)+1.2*i/n,y+r*(1-Math.cos(a)),-1.7*sanft(i/n))}x+=1.2;za=-1.7},luecke=l=>{ev.push({t:'l',i:R.length-1,l});gerade(l)},hier=(t,o={})=>ev.push({t,i:R.length-1,...o}),mz=(n,ab,h=.9,b=0)=>hier('m',{n,ab,h,b});
 gerade(14);mz(8,2.2);hang(24,9);gerade(4);mz(9,1.7);hang(18,-8);gerade(9);hier('o',{a:'schranke'});mz(5,1.1,1.2,1.3);gerade(10);mz(4,2);hang(8,2.4);hang(8,-2.4);mz(4,2);hang(8,3);hang(8,-3);gerade(9);mz(5,1,1.1,1.5);luecke(3.6);gerade(11);
 hang(20,8);hier('k',{h:2.7});gerade(7);mz(7,2);hang(16,-8);gerade(4);loop(4.4);gerade(13);hier('o',{a:'ente'});gerade(10);hier('o',{a:'schranke'});mz(5,1.1,1.2,1.3);gerade(9);hier('f');gerade(7);
 mz(5,1.1,1.1,1.5);luecke(3.9);hier('m',{n:4,ab:1.3,h:.9,b:0});gerade(12);luecke(4.2);gerade(9);mz(10,2);hang(26,12);gerade(4);hier('k',{h:2.7});gerade(4);mz(9,2);hang(20,-11);gerade(4);loop(4.7);gerade(9);loop(4.1);gerade(12);hier('f');gerade(5);
 hang(7,2);hang(7,-2);gerade(5);hier('o',{a:'ente'});gerade(10);luecke(4.2);gerade(10);hier('o',{a:'schranke'});gerade(8);mz(8,1.8);hang(16,5);gerade(9);hier('k',{h:2.7});gerade(4);hang(14,-5);gerade(9);luecke(4.4);gerade(24);
 const L=[0];for(let i=1;i<R.length;i++)L.push(L[i-1]+Math.hypot(R[i][0]-R[i-1][0],R[i][1]-R[i-1][1]));const ds=.25,X=[],Y=[],Z=[];let k=0;for(let q=0;q<=L[L.length-1];q+=ds){while(k<L.length-2&&L[k+1]<q)k++;const u=(q-L[k])/(L[k+1]-L[k]||1);X.push(lerp(R[k][0],R[k+1][0],u));Y.push(lerp(R[k][1],R[k+1][1],u));Z.push(lerp(R[k][2],R[k+1][2],u))}
 BN={X,Y,Z,ds,L:(X.length-1)*ds,lu:[],ob:[],fl:[14],rec:new Float32Array(X.length*2+40),dreh:new Float32Array(X.length*2+40)};const B=BN,o={},setz=(g,q,h)=>{bahnPunkt(q,o);g.position.set(o.x-Math.sin(o.a)*h,o.y+Math.cos(o.a)*h,o.z);return o};
 for(const e of ev){const q=L[e.i];if(e.t=='l')B.lu.push({a:q,b:q+e.l});else if(e.t=='f')B.fl.push(q);else if(e.t=='m')for(let i=0;i<e.n;i++){const h=e.h+(e.b?Math.sin((i+.5)/e.n*Math.PI)*e.b:0),qq=q+(e.b?(i-(e.n-1)/2)*e.ab+(e.b>1.4?1.9:0):i*e.ab);bahnPunkt(qq,o);muenze(o.x-Math.sin(o.a)*h,o.y+Math.cos(o.a)*h);Object.assign(M[M.length-1],{s:qq,h,z:o.z})}
  else if(e.t=='k'){bahnPunkt(q,o);knochen(o.x,o.y+e.h);Object.assign(M[M.length-1],{s:q,h:e.h,z:o.z})}
  else{const g=new T.Group();lv.add(g);setz(g,q,0);if(e.a=='ente'){const n=GEG.ente(g);g.rotation.y=.3;g.position.y+=.16;B.ob.push({s:q,g,w:.6,d:n.dreher,y0:g.position.y})}else{for(const z of [-.75,.75])box(.18,1.05,.18,mat('#fff'),0,.5,z,g);box(.2,.36,1.9,mat('#fff',{map:streifen('#e3342f','#ffffff',8)}),0,.82,0,g);for(const z of [-.75,.75])mesh(new T.SphereGeometry(.13,12,10),licht('#ffb21a',5),0,1.14,z,g);FI.tausch(g);B.ob.push({s:q,g,w:.4,y0:g.position.y})}}}
 // Schienen, Schwellen, Stützen
 const rot=mat('#e3342f',{roughness:.3,metalness:.35,envMapIntensity:.8}),st=[],sw=[];const teile=[];let von=0;for(const l of B.lu){teile.push([von,l.a]);von=l.b}teile.push([von,B.L]);
 for(const [a,b] of teile)for(let c=a;c<b;c+=60){const d=Math.min(b,c+60);if(d-c<.5)continue;for(const zz of [-.52,.52]){const P=[];for(let q=c;q<=d+.001;q+=.5){bahnPunkt(Math.min(q,d),o);P.push(new T.Vector3(o.x,o.y-.12,o.z+zz))}bahnPunkt(d,o);P.push(new T.Vector3(o.x+.01,o.y-.12,o.z+zz));mesh(new T.TubeGeometry(new T.CatmullRomCurve3(P),Math.ceil(P.length*1.4),.085,6),rot,0,0,0)}}
 const drin=q=>B.lu.some(l=>q>l.a-.05&&q<l.b+.05);for(let q=.3;q<B.L;q+=1.1){if(drin(q))continue;bahnPunkt(q,o);sw.push({...o})}
 {const m=new T.InstancedMesh(g0.box,mat('#fff1d8',{stoff:'holz'}),sw.length);sw.forEach((p,i)=>{O.position.set(p.x+Math.sin(p.a)*.22,p.y-.22*Math.cos(p.a),p.z);O.rotation.set(0,0,p.a);O.scale.set(.16,.12,1.35);O.updateMatrix();m.setMatrixAt(i,O.matrix)});m.castShadow=m.receiveShadow=true;m.frustumCulled=false;lv.add(m)}
 for(let q=2;q<B.L;q+=5.2){bahnPunkt(q,o);if(drin(q)||Math.cos(o.a)<.5)continue;const h=o.y+3.4;for(const zz of [-.6,.6])st.push([o.x,o.y-.25-h/2,o.z+zz,.2,h,.2]);}
 for(const l of B.lu)for(const q of [l.a-.2,l.b+.2]){bahnPunkt(q,o);for(const zz of [-.6,.6])st.push([o.x,o.y/2-1.7,o.z+zz,.3,o.y+3.1,.3])}
 {const m=new T.InstancedMesh(g0.cyl,mat('#f6efe4',{stoff:'holz',sk:{n:.5}}),st.length);st.forEach((p,i)=>{O.position.set(p[0],p[1],p[2]);O.rotation.set(0,0,0);O.scale.set(p[3],p[4],p[5]);O.updateMatrix();m.setMatrixAt(i,O.matrix)});m.castShadow=true;m.receiveShadow=true;m.frustumCulled=false;lv.add(m)}
 // Schild „Hüpf!“ vor jeder Lücke
 const hm=mat('#fff',{map:textTafel('Hüpf!','#0f7a54','#fff6e6',256,120)});for(const l of B.lu){bahnPunkt(l.a-7.5,o);const g=new T.Group();lv.add(g);g.position.set(o.x,o.y,o.z-1.5);box(2.7,1.25,.12,hm,0,3,0,g);mesh(new T.CylinderGeometry(.06,.06,3,8),mat('#fff'),0,1.1,-.06,g);bahnPunkt(l.a+1.8,o);GR.push({x0:o.x-2.6,x1:o.x+2.6});for(let i=0;i<34;i++)baelle.push({x:l.a*0+o.x-2+rnd()*4,y:-2+rnd()*.3,z:-2+rnd()*4,s:1,c:bunt[rnd()*6|0]})}
 for(const q of B.fl.slice(1)){bahnPunkt(q,o);const g=new T.Group();lv.add(g);g.position.set(o.x,o.y,o.z);for(const zz of [-1.1,1.1])mesh(new T.CylinderGeometry(.12,.12,4,12),mat('#fff'),0,1.6,zz,g);box(.3,.6,2.6,mat('#19b07a'),0,3.6,0,g)}
 B.zug=WFARB.map((c,i)=>null);B.zug=[0,1,2].map(i=>{const g=wagenBau(WFARB[reihenfolge()[i]],i==0);lv.add(g);return g});B.hw=wagenBau('#1f74c9',1);lv.add(B.hw);
 // Bahnhöfe
 for(const [q,t] of [[5,'Achterbahn'],[B.L-7,'Spiegelkabinett']]){bahnPunkt(q,o);box(15,.5,2.2,holzM,o.x,o.y-.5,o.z-2.1);box(15,.5,1.5,holzM,o.x,o.y-.7,o.z+1.8);for(const e of [-6,6])mesh(new T.CylinderGeometry(.18,.18,5,14),mat('#c4303a'),o.x+e,o.y+2.2,o.z-2.6);box(15,.3,3.4,mat('#fff',{map:streifen('#c4303a','#fff1d8',20)}),o.x,o.y+4.8,o.z-2.2);box(9,1.3,.25,mat('#fff',{map:textTafel(t,'#0f5f74','#fff6e6',900,130)}),o.x,o.y+5.7,o.z-1.4);const L2=[];for(let i=0;i<=24;i++)L2.push({x:o.x-7.2+i*.6,y:o.y+4.55,z:o.z-.5,c:'#ffe27a',s:1.1});birnenNetz(L2,.1)}
 bahnPunkt(B.L,o);ENDE=o.x+20;ZIEL=o.x;platz(-20,ENDE,{vorn:6,hoch:0})};
const reihenfolge=()=>[wer,...[0,1,2].filter(i=>i!=wer)];

// ---------- Autoscooter: Halle mit Fahrzeugen
let AR=null;const HX=17,HZ=11.5;
const scooter=(c,stange)=>{const g=new T.Group(),m=mat(c,{roughness:.2,envMapIntensity:.9}),gu=mat('#1b1c24',{roughness:.8});const b=mesh(new T.CapsuleGeometry(.62,.95,10,24),m,0,.5,0,g);b.rotation.x=1.57;b.scale.set(1.15,1,.55);const ri=mesh(new T.TorusGeometry(.92,.17,12,36),gu,0,.3,0,g);ri.rotation.x=1.57;ri.scale.set(.92,1.28,1);const ch=mesh(new T.TorusGeometry(.92,.045,8,36),goldM,0,.47,0,g);ch.rotation.x=1.57;ch.scale.set(.9,1.26,1);
 const le=mesh(new T.CapsuleGeometry(.24,.5,8,16),mat('#fff1d8',{roughness:.7}),0,.82,.66,g);le.rotation.z=1.57;le.scale.set(1.2,1,.5);const lr=mesh(new T.TorusGeometry(.2,.04,8,22),gu,0,1.02,-.42,g);lr.rotation.x=-.6;for(const x of [-1,1])mesh(new T.SphereGeometry(.13,14,10),licht('#fff0c0',7),x*.4,.56,-1.06,g);
 if(stange)mesh(new T.CylinderGeometry(.035,.035,4.4,8),mat('#d5d9e2',{metalness:.6,roughness:.3}),0,2.8,1.02,g);FI.tausch(g);return g};
const baueArena=()=>{const bo=leinwand(512,512,q=>{for(let y=0;y<8;y++)for(let x=0;x<8;x++){q.fillStyle=(x+y)%2?'#28345f':'#1d2750';q.fillRect(x*64,y*64,64,64)}});bo.wrapS=bo.wrapT=T.RepeatWrapping;bo.repeat.set(4,3);const f=mesh(new T.PlaneGeometry(HX*2+2,HZ*2+2),mat('#fff',{map:bo,roughness:.26,metalness:.15,envMapIntensity:.8,stoff:'lack',sk:{r:.35,f:.6}}),0,0,0,lv,false);f.rotation.x=-Math.PI/2;f.receiveShadow=true;
 landschaft();const L=[],st=mat('#fff',{map:(()=>{const t=streifen('#e3342f','#fff6e6',2);t.repeat.set(12,1);return t})()}),st2=st.clone();st2.map=st.map.clone();st2.map.repeat.set(8,1);st2.map.needsUpdate=true;
 for(const e of [-1,1]){box(HX*2+3,1,.9,st,0,.5,e*(HZ+.95));box(.9,1,HZ*2+3,st2,e*(HX+.95),.5,0);for(let i=0;i<=36;i++)L.push({x:-HX-1+i*(HX*2+2)/36,y:1.12,z:e*(HZ+.95),c:bunt[i%6],s:1.4});for(let i=0;i<=24;i++)L.push({x:e*(HX+.95),y:1.12,z:-HZ-1+i*(HZ*2+2)/24,c:bunt[i%6],s:1.4})}
 for(const x of [-1,1])for(const z of [-1,1]){mesh(new T.CylinderGeometry(.3,.34,8,16),mat('#fff',{map:streifen('#c4303a','#fff1d8',6)}),x*(HX+1.6),4,z*(HZ+1.7));mesh(new T.SphereGeometry(.45,16,12),licht('#ffd27a',7),x*(HX+1.6),8.3,z*(HZ+1.7),lv,false)}
 for(const z of [-1,1])for(let x=-HX-1.6;x<=HX+1.6;x+=.7)L.push({x,y:7.7-Math.sin(mod(x+HX+1.6,HX+1.6)/(HX+1.6)*Math.PI)*1.1,z:z*(HZ+1.7),c:'#ffe9a0',s:1.6});for(const x of [-1,1])for(let z=-HZ-1.7;z<=HZ+1.7;z+=.7)L.push({x:x*(HX+1.6),y:7.7-Math.sin((z+HZ+1.7)/(HZ*2+3.4)*Math.PI)*1.2,z,c:'#ffb0c8',s:1.6});AR={netz:birnenNetz(L,.11),autos:[]};LU.push({x:-9,y:5.5,z:-HZ+1},{x:9,y:5.5,z:HZ-1});
 for(const [t,x,z,ry] of [['Autoscooter',0,-HZ-2.2,0],['Autoscooter',0,HZ+2.2,Math.PI],['Budenstraße',HX+2.2,0,-1.57],['Achterbahn',-HX-2.2,0,1.57]]){const b=box(10,1.7,.3,mat('#fff',{map:textTafel(t,'#c4242f','#fff6e6',760,130)}),x,4.9,z);b.rotation.y=ry}
 // rundherum Rummel
 for(let i=0;i<14;i++){const a=i/14*TAU+.2;bude(0,0,0,i,1.05);const g=lv.children[lv.children.length-1];g.position.set(Math.cos(a)*30,-.3,Math.sin(a)*24);g.rotation.y=-a-Math.PI/2+Math.PI}
 riesenrad(-34,-.3,-52,17,1);riesenrad(56,-.3,34,15,1);karussell(38,-.3,-34,1.2);karussell(-44,-.3,30,1.2);const zp=(n,o)=>Array.from({length:n},(_,i)=>{const a=(i+o)/n*TAU,q=48+rnd()*16;return{x:Math.cos(a)*q,z:Math.sin(a)*q,y:GH(Math.cos(a)*q,Math.sin(a)*q)-.1,s:.9+rnd()*.4}});zelte(zp(6,.2),'#c4303a','#fff1d8');zelte(zp(6,.7),'#13808a','#fff1d8');multi(zp(26,.4).map(p=>({...p,x:p.x*1.25,z:p.z*1.25,y:GH(p.x*1.25,p.z*1.25)-.2,s:.5,c:'#1f4a3c'})),baum,false);himmelDeko(-60,60);
 const neu=(art,c,x,z,a,F)=>{const g=scooter(c,art!='ich');lv.add(g);const q={art,g,x,z,a,v:0,dx:0,dz:0,F,r:1.2,t:rnd()*9,ko:0,ru:0};AR.autos.push(q);return q};
 const f3=reihenfolge();AR.ich=neu('ich',WFARB[wer],-12,0,0,fig[wer]);neu('hilf',WFARB[f3[1]],-9.5,-6,0,fig[f3[1]]);neu('hilf',WFARB[f3[2]],-9.5,6,0,fig[f3[2]]);AR.hund=neu('hund','#1f74c9',7,0,0,null);
 [['#7a4fd0','#a9622c','#e0b684',4,-7],['#ff7a2a','#f0f0f4','#ffd6df',5,7],['#19b0a0','#4a4a55','#cfcfd8',13,-5]].forEach(([c,a,b,x,z])=>{const q=neu('bot',c,x,z,rnd()*6,null);q.ted=tedd(a,b);q.g.add(q.ted);q.ted.position.set(0,.5,.12)});
 const pf=new T.Group();const pm=glow('#ffd23f');mesh(new T.ConeGeometry(.42,.8,4),pm,0,0,0,pf,false).rotation.x=Math.PI;lv.add(pf);AR.pfeil=pf;ENDE=60;ZIEL=0};

// ---------- Station laden
const FEST=new Set;for(const F of [...fig,...bild])F.g.traverse(o=>{if(o.geometry)FEST.add(o.geometry)});hund.g.traverse(o=>{if(o.geometry)FEST.add(o.geometry)});
const ladeLevel=i=>{
 if(GS)GS.globalTimeline.getChildren().forEach(q=>q.kill());B={};
 s.remove(lv);lv.traverse(o=>{if(o.geometry&&!FEST.has(o.geometry))o.geometry.dispose();if(o.isInstancedMesh)o.dispose();for(const m of [].concat(o.material||[])){m.map?.dispose();m.dispose()}});
 lv=new T.Group();s.add(lv);anim=[];U=[];E=[];M=[];SP=[];HM=[];BO=[];SPG=[];WAHL=[];birnen=[];LU=[];GR=[];GB={x:NaN};baelle=[];BN=AR=null;for(const k in TX)delete TX[k];lvi=i;LV=TH[i];sd=311+i*57;const l=LV,d=i?.45:.15;
 if(l.art=='lauf')eT=erdTex(l);erdM=mat('#fff',l.art=='lauf'?{map:eT}:{});topM=mat(l.top,{roughness:.6,stoff:'holz'});holzM=mat('#c98d4f',{stoff:'holz',roughness:.68});holzD=mat('#8f5c2e',{stoff:'holz',roughness:.68});goldM=mat('#ffbe2e',{roughness:.28,metalness:.55,envMapIntensity:.8,emissive:'#d98200',emissiveIntensity:.35});geschM=mat('#d6246e',{roughness:.35});bandM=mat('#ffe27a',{roughness:.4});birne=licht('#ffd27a',6);bM=glow('#ffe27a');
 if(l.art=='lauf'){cx=-14;ch=0;G(21);bogen(4.6,1.1,2.4,3,0);PLAN[i].forEach((a,n)=>ST[a](d,n));zielTor();profil();wegBauen();heben();if(l.innen){bandBoden();spiegelhalle()}else{platz(-14,ENDE);wegLampen()}}
 else if(l.art=='bahn')baueBahn();else if(l.art=='bude')baueBude();else baueArena();
 birnenNetz(birnen.map((b,j)=>({...b,c:j%2?'#ffd98a':'#fff6d8'})),.085);
 if(baelle.length){const q=new T.InstancedMesh(new T.SphereGeometry(.24,10,8),mat('#fff',{roughness:.35,envMapIntensity:.3}),baelle.length);baelle.forEach((p,j)=>{O.position.set(p.x,p.y,p.z);O.rotation.set(0,0,0);O.scale.setScalar(1);O.updateMatrix();q.setMatrixAt(j,O.matrix);q.setColorAt(j,C0.set(p.c))});q.receiveShadow=true;q.frustumCulled=false;lv.add(q)}
 beleuchten();
 linse(l.art=='scooter'?50:FOV);const sc=sun.shadow.camera,w=l.art=='scooter'?22:l.art=='bahn'?21:17;sc.left=-w;sc.right=w;sc.top=w*.8;sc.bottom=-w*.8;sc.updateProjectionMatrix()};

// ---------- Kleine Teilchen: Staub, Funken, Konfetti
const TN=240,teil=new T.InstancedMesh(new T.SphereGeometry(1,8,6),new T.MeshLambertMaterial({color:'#fff',emissive:'#777',emissiveIntensity:.5,transparent:true,opacity:.9}),TN),TP=Array.from({length:TN},()=>({l:0,m:1,x:0,y:0,z:0,vx:0,vy:0,vz:0,s:1,g:0}));teil.frustumCulled=false;for(let i=0;i<TN;i++)teil.setColorAt(i,C0.set('#fff'));s.add(teil);let ti=0;
const staub=(n,x,y,c,o={})=>{y+=wo(x);for(let i=0;i<n;i++){const j=ti=(ti+1)%TN,q=TP[j],a=Math.random()*TAU,v=(o.v||2)*(.4+Math.random());Object.assign(q,{x:x+(Math.random()-.5)*.4,y:y+(Math.random()-.5)*.3,z:(o.z||0)+(Math.random()-.5)*.8,vx:Math.cos(a)*v+(o.vx||0),vy:Math.abs(Math.sin(a))*v+(o.vy||0),vz:o.rund?(Math.random()-.5)*v*2:0,g:o.g??0,s:(o.s||.16)*(.6+Math.random()*.7),l:(o.l||.5)*(.7+Math.random()*.6)});q.m=q.l;teil.setColorAt(j,C0.set(Array.isArray(c)?c[Math.random()*c.length|0]:c))}teil.instanceColor.needsUpdate=true};
const teilZug=dt=>{for(let i=0;i<TN;i++){const q=TP[i];if(q.l>0){q.l-=dt;q.vy-=q.g*dt;q.x+=q.vx*dt;q.y+=q.vy*dt;q.z+=q.vz*dt}const u=Math.max(0,q.l/q.m);O.position.set(q.x,q.y,q.z);O.rotation.set(0,0,0);O.scale.setScalar(u?q.s*Math.min(1,(1-u)*4+.4)*Math.min(1,u*2):0);O.updateMatrix();teil.setMatrixAt(i,O.matrix)}teil.instanceMatrix.needsUpdate=true};
const konfetti=(x,y,n=30,z=0)=>staub(n,x,y,bunt,{v:6,vy:4,g:12,s:.13,l:1.1,rund:1,z});
// ---------- Ton
let ac,mg,mo,mf,ton=true,nn=0,nt=0;
const rauschen=()=>{if(!nb){nb=ac.createBuffer(1,ac.sampleRate/4|0,ac.sampleRate);const D=nb.getChannelData(0);for(let i=0;i<D.length;i++)D[i]=Math.random()*2-1}return nb};
const zisch=(typ,f0,f1,l,v,ein=.005,q=1)=>{if(!ac)return;const o=ac.createBufferSource(),g=ac.createGain(),b=ac.createBiquadFilter(),z=ac.currentTime;o.buffer=rauschen();o.loop=true;b.type=typ;b.Q.value=q;b.frequency.setValueAtTime(f0,z);b.frequency.exponentialRampToValueAtTime(f1,z+l);g.gain.setValueAtTime(.001,z);g.gain.linearRampToValueAtTime(v,z+ein);g.gain.exponentialRampToValueAtTime(.001,z+l);o.connect(b).connect(g).connect(mg);o.start(z);o.stop(z+l+.02)};
// leichter Blechrumms
const rumms=k=>{if(!ac)return;pling(130,.16,.3*k,0,'sine',48);zisch('bandpass',1500,500,.13,.38*k,.003,.8);for(const [f,l] of [[620,.11],[1010,.09],[1530,.07]])pling(f*(.95+Math.random()*.1),l,.05*k,.004,'square')};
// Turbo: Knall aus dem Auspuff, dann Fauchen, das hochzieht
const turboton=()=>{if(!ac)return;const v=stimme('turbo')?.45:1;pling(95,.2,.34*v,0,'square',38);zisch('lowpass',900,200,.18,.45*v);zisch('bandpass',350,3200,1.25,.42*v,.12,1.4);pling(110,1.1,.075*v,.05,'sawtooth',520);for(const q of [.16,.27,.41])pling(80,.09,.18*v,q,'square',42)};
// Ziellinie: Ping, Ping, Ping, Ping, Go!
const rundenton=()=>{for(let i=0;i<4;i++){pling(1175,.15,.2,i*.17,'sine');pling(2350,.1,.07,i*.17,'sine')}for(const [f,v] of [[1568,.09],[2352,.04],[784,.07]])pling(f,.65,v,.68,'triangle');setTimeout(()=>stimme('rampe'),680)};
// Logans eigene Aufnahme: kommt, wenn er sich dreht oder ausrutscht
let sq=null;
const ladeStimme=()=>{for(const n in RUFE){const d=atob(RUFE[n]),u=new Uint8Array(d.length);for(let i=0;i<d.length;i++)u[i]=d.charCodeAt(i);ac.decodeAudioData(u.buffer,b=>{sb[n]=b},()=>{})}};
const stimme=(n='dreh')=>{if(!ac||!sb[n])return false;if(sq?.n==n)return true;const o=ac.createBufferSource(),g=ac.createGain(),z=ac.currentTime;
 if(sq){sq.g.gain.setTargetAtTime(0,z,.02);try{sq.o.stop(z+.12)}catch{}}
 o.buffer=sb[n];o.connect(g).connect(mg);o.start();const q=sq={o,g,n};o.onended=()=>{if(sq==q)sq=null};
 if(mb){mb.gain.cancelScheduledValues(z);mb.gain.setTargetAtTime(.22,z,.04);mb.gain.setTargetAtTime(.75,z+sb[n].duration,.2)}return true};
const audio=()=>{if(ac)return ac.resume();try{ac=new(window.AudioContext||webkitAudioContext)();mg=ac.createGain();mg.gain.value=ton?1:0;mg.connect(ac.destination);mo=ac.createOscillator();mo.type='triangle';mf=ac.createGain();mf.gain.value=0;mo.connect(mf).connect(mg);mo.start();ladeStimme()}catch{ac=null}};
const pling=(f,l=.15,v=.12,t=0,typ='triangle',to)=>{if(!ac)return;const o=ac.createOscillator(),g=ac.createGain(),z=ac.currentTime+t;o.type=typ;o.frequency.setValueAtTime(f,z);if(to)o.frequency.exponentialRampToValueAtTime(to,z+l);g.gain.setValueAtTime(v,z);g.gain.exponentialRampToValueAtTime(.001,z+l);o.connect(g).connect(mg);o.start(z);o.stop(z+l)};
// Eigene Sprüche pro Kind; fehlt eine Aufnahme, kommt ein kleiner Ton
const LEIHE={logan_wahl:'turbo',logan_trick:'rampe',logan_aua:'dreh',logan_jubel:'klatsch'};
const TOENE={wahl:h=>[0,4,7,12].forEach((n,i)=>pling(523*2**((n+h)/12),.2,.11,i*.08)),trick:h=>[0,7,12].forEach((n,i)=>pling(659*2**((n+h)/12),.16,.1,i*.06,'triangle')),aua:h=>pling(420*2**(h/12),.32,.1,0,'triangle',150),jubel:h=>[0,4,7,12,16].forEach((n,i)=>pling(523*2**((n+h)/12),.22,.1,i*.07))};
const sag=(n,i=wer)=>{const k=WER[i].id+'_'+n;if(sb[k]?stimme(k):LEIHE[k]&&stimme(LEIHE[k]))return true;if(ac)TOENE[n]([0,-3,4][i])};
const wuff=(v=1)=>{if(!ac)return;for(const [t,f] of [[0,1],[.17,1.12]]){pling(330*f,.1,.2*v,t,'sawtooth',150);pling(700*f,.06,.09*v,t,'square',300);setTimeout(()=>zisch('bandpass',900,400,.09,.4*v,.004,1.2),t*1000)}};
const klingel=()=>{for(let i=0;i<4;i++)pling(1568,.09,.08,i*.09,'sine')};
// Vier Melodien. Jede Zeile: Akkord (Halbtöne ab C), dann die Melodie in Achteln
const _=null,C=[0,4,7],Gd=[-5,-1,2],Fd=[-7,-3,0],Am=[-3,0,4],Em=[-8,-5,-1],Dm=[-10,-7,-3],E7=[-8,-4,-1];
const LIEDER=[
{e:.178,n:6,art:'walzer',z:[[C,7,_,4,_,7,_],[C,12,_,_,_,11,12],[Gd,14,_,11,_,7,_],[Gd,11,_,_,_,_,_],[Gd,14,_,14,_,13,14],[Gd,17,_,_,_,14,_],[C,16,_,12,_,7,_],[C,12,_,_,_,_,_],[C,16,_,16,_,15,16],[C,19,_,_,_,16,_],[Fd,17,_,12,_,9,_],[Fd,17,_,_,_,16,17],[C,16,_,12,_,16,_],[Gd,14,_,11,_,14,_],[C,12,_,16,_,19,_],[C,24,_,_,_,_,_]]},
{e:.168,n:8,art:'marsch',z:[[C,4,_,7,_,12,_,7,4],[Am,9,_,12,_,9,7,4,_],[Fd,5,_,9,_,12,14,12,9],[Gd,7,_,11,_,14,_,_,_],[C,16,_,14,12,_,7,_,4],[Am,9,_,12,16,_,14,12,_],[Gd,9,12,9,_,11,14,11,_],[C,12,_,12,_,12,_,_,7],[Fd,9,9,_,12,_,9,5,_],[C,7,7,_,12,_,7,4,_],[Dm,5,5,_,9,_,14,12,9],[Gd,11,_,7,_,11,14,17,_],[Fd,16,_,12,_,9,_,12,_],[Em,14,_,11,_,7,_,11,_],[Gd,9,5,9,12,11,7,11,14],[C,12,_,7,_,12,_,_,_]]},
{e:.225,n:8,art:'glocke',z:[[Am,9,_,_,12,_,_,16,_],[Am,15,_,16,_,12,_,9,_],[Dm,14,_,_,17,_,_,21,_],[Dm,20,_,21,_,17,_,14,_],[E7,16,_,_,20,_,_,23,_],[E7,22,_,23,_,20,_,16,_],[Am,21,_,16,_,12,_,9,_],[Am,9,_,_,_,4,_,_,_]]},
{e:.21,n:8,art:'disco',z:[[Fd,9,_,9,12,_,9,_,12],[Gd,11,_,11,14,_,11,_,14],[Em,7,_,7,11,_,7,11,_],[Am,12,_,_,9,_,_,4,_],[Fd,17,_,16,14,_,12,_,9],[Gd,14,_,12,11,_,7,_,11],[C,12,_,12,16,_,12,16,_],[C,19,_,16,_,12,_,_,_]]}];
let mb,nb;const N2=(f,z,l,v,typ,lp)=>{const o=ac.createOscillator(),g=ac.createGain(),q=ac.createBiquadFilter();o.type=typ;o.frequency.value=f;q.type='lowpass';q.frequency.value=lp;g.gain.setValueAtTime(.0001,z);g.gain.linearRampToValueAtTime(v,z+.012);g.gain.exponentialRampToValueAtTime(.001,z+l);o.connect(q).connect(g).connect(mb);o.start(z);o.stop(z+l+.02)};
const RA=(z,l,v,hp)=>{const o=ac.createBufferSource(),g=ac.createGain(),q=ac.createBiquadFilter();o.buffer=nb;q.type='highpass';q.frequency.value=hp;g.gain.setValueAtTime(v,z);g.gain.exponentialRampToValueAtTime(.001,z+l);o.connect(q).connect(g).connect(mb);o.start(z);o.stop(z+l)};
const KI=z=>{const o=ac.createOscillator(),g=ac.createGain();o.frequency.setValueAtTime(150,z);o.frequency.exponentialRampToValueAtTime(45,z+.12);g.gain.setValueAtTime(.24,z);g.gain.exponentialRampToValueAtTime(.001,z+.16);o.connect(g).connect(mb);o.start(z);o.stop(z+.17)};
const hz0=n=>261.63*2**(n/12);
const musik=()=>{if(!ac||ph=='cover'||ph=='pause')return;if(!mb){mb=ac.createGain();mb.gain.value=.75;const c=ac.createDynamicsCompressor();mb.connect(c).connect(mg);rauschen()}
 const S=LIEDER[ph=='wahl'?0:LV.lied??lvi],n=S.n,E8=S.e,now=ac.currentTime;if(nt<now)nt=now+.06;
 while(nt<now+.3){const i=nn%n,tk=nn/n|0,B=S.z[tk%S.z.length],A=B[0],m=B[i+1],z=nt,ru=tk/S.z.length|0;
  if(S.art=='walzer'){if(m!==_){N2(hz0(m+12),z,E8*2,.1,'square',2300);N2(hz0(m+12)*1.006,z,E8*2,.05,'sawtooth',1900);if(ru%2)N2(hz0(m+24),z,E8,.03,'triangle',6000)}if(i==0)N2(hz0(A[0]-12),z,E8*1.8,.3,'triangle',900);else if(i%2==0)for(const q of A)N2(hz0(q+12),z,E8*.9,.05,'square',1500);if(i==0)KI(z);else if(i%2==0)RA(z,.05,.05,5000)}
  else if(S.art=='glocke'){if(m!==_){N2(hz0(m+12),z,E8*5,.13,'sine',6000);N2(hz0(m+24),z+.004,E8*3,.04,'triangle',7000);N2(hz0(m+12),z+E8*1.5,E8*4,.04,'sine',5000)}if(i%4==0)N2(hz0(A[0]-12),z,E8*3.4,.26,'triangle',700);if(i%2)N2(hz0(A[(i>>1)%3]+12),z,E8*.8,.05,'triangle',2400);if(i==4)RA(z,.05,.05,3000)}
  else{if(m!==_){N2(hz0(m+12),z,E8*1.5,.12,'square',2600);N2(hz0(m+24),z,E8*1.1,.035,'triangle',6000)}
   if(S.art=='disco'){N2(hz0(A[0]-12+(i%2)*12),z,E8*.9,.24,'sawtooth',520);if(i%2==0)KI(z);if(i%4==2)RA(z,.12,.11,1500);if(i%2)RA(z,.06,.07,7500);if(i%4==1||i%4==3)for(const q of A)N2(hz0(q+12),z,E8*.6,.035,'sawtooth',2600)}
   else{if(i%2==0)N2(hz0([A[0],A[2],A[0],A[2]][i/2]-12),z,E8*1.4,.3,'triangle',900);else for(const q of A)N2(hz0(q+12),z,E8*.7,.045,'sawtooth',1700);if(i%4==0)KI(z);if(i%4==2)RA(z,.13,.11,1400);RA(z,.04,i%2?.045:.025,7000)}}
  nn++;nt+=E8}};
$('ton').onclick=()=>{ton=!ton;$('ton').textContent=ton?'Ton aus':'Ton an';if(mg)mg.gain.value=ton?1:0};

// ---------- Merken
let merk={};try{merk=JSON.parse(localStorage.getItem('logan3'))||{}}catch{}
const merke=()=>{try{localStorage.setItem('logan3',JSON.stringify(merk))}catch{}};
wer=WER[merk.w]?merk.w:0;
// ---------- Steuerung
const key={l:0,r:0,s:0,t:0};let puffer=0,tpuffer=0;const fin=new Map;
const auf=()=>{const v={l:0,r:0,s:0,t:0};for(const k of fin.values())if(k)v[k]=1;if(v.s&&!key.fs)puffer=.13;if(v.t&&!key.ft)tpuffer=.15;key.fs=v.s;key.fl=v.l;key.fr=v.r;key.ft=v.t;for(const [i,k] of [['kl','l'],['kr','r'],['ks','s'],['kt','t']])$(i).classList.toggle('an',!!v[k])};
const welcher=e=>{const o=document.elementFromPoint(e.clientX,e.clientY),b=o?.closest?.('.knopf');if(b)return b.dataset.k;if(o?.id!='zone')return null;if(LV.art=='bahn')return's';const q=innerHeight>innerWidth&&matchMedia('(pointer:coarse)').matches,x=q?e.clientY:e.clientX,W=q?innerHeight:innerWidth,l=$('kl'),r2=$('kr');return x>W*.5?'s':x<(l.offsetLeft+l.offsetWidth+r2.offsetLeft)/2?'l':'r'};
$('spiel').addEventListener('pointerdown',e=>{e.preventDefault();$('spiel').classList.remove('tast');try{e.target.releasePointerCapture?.(e.pointerId)}catch{}fin.set(e.pointerId,welcher(e));auf()});
addEventListener('pointermove',e=>{if(fin.has(e.pointerId)){const a=fin.get(e.pointerId),k=welcher(e);if(a=='s'||a=='t'||k==a)return;if(k!='s'&&k!='t'){fin.set(e.pointerId,k);auf()}}});
for(const n of ['pointerup','pointercancel'])addEventListener(n,e=>{if(fin.delete(e.pointerId))auf()});
const TA={arrowleft:'l',a:'l',arrowright:'r',d:'r',arrowup:'s',w:'s',' ':'s',arrowdown:'t',s:'t',x:'t',e:'t',shift:'t',enter:'t'};
const TB={arrowleft:'l',a:'l',arrowright:'r',d:'r',arrowup:'u',w:'u',arrowdown:'d',s:'d',' ':'s',enter:'s',x:'s'};
const kd=(e,v)=>{const z=(LV.art=='bude'?TB:TA)[e.key.toLowerCase()];if(e.key=='Escape'&&v&&(ph=='race'||ph=='pause'))return pause();if(!z||ph!='race')return;e.preventDefault();$('spiel').classList.add('tast');if(v&&!e.repeat){if(z=='s')puffer=.13;if(z=='t')tpuffer=.15}key[z]=v?1:0};
addEventListener('keydown',e=>kd(e,true));addEventListener('keyup',e=>kd(e,false));
const los=()=>{key.l=key.r=key.s=key.t=key.u=key.d=0;fin.clear();auf()};addEventListener('blur',los);addEventListener('contextmenu',e=>e.preventDefault());
const rechts=()=>key.r||key.fr?1:0,links=()=>key.l||key.fl?1:0;

// ---------- Spielablauf
let ph='cover',vorPause='race',tm=0,uhr=0,zeit=0,herzen=3,muenzen=0,leckerli=0,ruft=0,wackel=0,snap=true,treffer=0,cool=0,coolM=1;
const ruf=(x,d=1)=>{const e=$('ruf');e.textContent=x;e.classList.toggle('lang',x.length>13);e.classList.remove('pop');void e.offsetWidth;e.classList.add('pop');ruft=d};
const HERZ='<path d="M12 21C-3 11 3 1 9 3c2 .6 3 2.500 3 3.500C12 5.500 13 3.600 15 3c6-2 12 8-3 18z" stroke="#2a1410" stroke-width="2.200" stroke-linejoin="round" fill="';
const KN='<path d="M6.200 14.800a3 3 0 1 0-2.600 4.300 3 3 0 1 0 4.700 2.400l9.600-9.600a3 3 0 1 0 4-3.700 3 3 0 1 0-4.300-3.300 3 3 0 0 0-.4 3.200L8.300 16.900a3 3 0 0 0-2.100-2.100z" transform="translate(-1 -1)" stroke="#2a1410" stroke-width="2" stroke-linejoin="round" fill="';
const zeigHud=()=>{const bu=LV.art=='bude';$('bh').hidden=!bu;$('hl').hidden=bu;if(bu){$('bp').textContent=B.K.m+' '+B.pkt;$('bw').textContent=B.K.w+' '+Math.max(0,Math.ceil(B.rest));return}const sc=LV.art=='scooter';$('herzen').hidden=sc;$('herzen').innerHTML=Array.from({length:Math.max(3,herzen)},(_,i)=>`<svg viewBox="0 0 24 23">${HERZ}${i<herzen?'#f0304a':'#2a141088'}"/></svg>`).join('');$('herzen').setAttribute('aria-label',herzen+' Herzen');$('muenz').hidden=sc;$('mz').textContent=muenzen;
 $('kn').innerHTML=Array.from({length:sc?5:3},(_,i)=>`<svg viewBox="0 0 26 26">${KN}${i<(sc?treffer:leckerli)?'#ffd23f':'#fff6e677'}"/></svg>`).join('');$('kn').setAttribute('aria-label',sc?treffer+' von 5 Treffern':leckerli+' von 3 Leckerlis')};
// Die zwei anderen laufen auf der Spur des Ersten hinterher
let FO=[],spur=[],sp0=0,spt=0;const HINTEN=[0,3.5,5];// Abstand der zwei anderen zur Hauptfigur
const spurNeu=()=>{spur=[];sp0=0;const h0=LV.art=='lauf'?wegH(P.x):0;let k=0;while(k<92&&LV.art=='lauf'&&Math.abs(wegH(P.x-(k+1)*.055)-h0)<.05)k++;for(let i=k;i>=0;i--)spur.push({x:P.x-i*.055,y:i?h0:P.y,b:1,d:1});const f3=reihenfolge();FO=[1,2].map(j=>({i:f3[j],j,F:fig[f3[j]],p:Math.max(0,k-Math.round(HINTEN[j]/.055)),x:P.x-Math.min(HINTEN[j],k*.055),y:P.y,vx:0,vy:0,b:1,d:1,sz:null,weich:0}))};
const setze=(x,y)=>{Object.assign(P,{x,y,vx:0,vy:0,boden:0,luft:0,dir:1,steht:null,salto:0});spurNeu()};
const neu=voll=>{Object.assign(P,{inv:0,klatsch:0,jubel:0,weg:0,sx:start0,sy:0,cpx:start0,cpy:0,sperr:0,salto:0,tanz:0,cheer:0,magnet:0,turbo:0});setze(start0,0);P.boden=1;herzen=3;cool=0;treffer=0;if(voll){muenzen=0;leckerli=0;zeit=0}snap=true;
 Object.assign(HS,{i:-1,x:start0+4.2,y:0,ph:'sitz',t:0,bell:0,weg:0});if(BN){Q={s:9,v:0,H:0,VH:0,inv:0,sturz:0,salto:0,disco:0,cp:14.5,kam:0};BN.rec.fill(0);BN.dreh.fill(0)}zeigHud()};
const HS={};
const stark=()=>P.salto>0||P.tanz>0;
const schaden=vonx=>{if(P.inv>0||stark()||ph!='race')return;herzen--;zeigHud();fig[wer].dreh=1;wackel=.3;sag('aua');pling(200,.3,.08,0,'square',90);P.inv=2.2;if(herzen<=0)return aus();P.vx=(vonx===undefined?0:P.x<vonx?-1:1)*6;P.vy=7;P.boden=0;P.sperr=.28;ruf('Aua!',.7)};
const plumps=(x,y,z=0)=>{staub(26,x,y,bunt,{v:4,vy:4,g:14,s:.2,l:.9,rund:1,z});pling(500,.4,.1,0,'sine',120);zisch('lowpass',900,250,.25,.3)};
const sturz=()=>{herzen--;zeigHud();plumps(P.x,-1.6);sag('aua');if(herzen<=0)return aus();ruf('Plumps!',.8);setze(P.sx,P.sy+.1);P.inv=2.4;P.sperr=.35};
const aus=()=>{ph='aus';tm=1.5;P.vy=11;P.vx=0;ruf('Oh nein!',1.4)};
const plus=n=>{const a=muenzen/50|0;muenzen+=n;if((muenzen/50|0)>a&&herzen<5&&LV.art!='scooter'){herzen++;ruf('Extra-Herz!');sag('trick')}zeigHud()};
const fertig=()=>{if(ph!='race')return;ph='fertig';tm=0;P.jubel=1;$('spiel').classList.add('ruhe');P.vx=0;merk['g'+lvi]=1;merk['k'+lvi]=Math.max(merk['k'+lvi]||0,leckerli);merke();rundenton0();setTimeout(()=>sag('jubel'),700);ruf(LV.art=='scooter'?'Ihr habt Gunner!':'Geschafft!',1.8)};
const rundenton0=()=>{for(let i=0;i<4;i++){pling(1175,.15,.2,i*.17,'sine');pling(2350,.1,.07,i*.17,'sine')}for(const [f,v] of [[1568,.09],[2352,.04],[784,.07]])pling(f,.65,v,.68,'triangle')};
const jagd=(a,b,w,h)=>Math.abs(a-P.x)<(w+PW)/2&&b<P.y+PH&&b+h>P.y;
// Ein Hindernis, das nur eines der drei Kinder lösen kann
const loesen=S=>{if(!S.zu)return;S.zu=0;if(S.q)U=U.filter(q=>q!=S.q);
 if(S.typ==0){S.K.forEach((g,i)=>{g.fl={vx:5+Math.random()*7,vy:6+Math.random()*7,r:(Math.random()-.5)*14,t:0}});rumms(1.3);wackel=.28;staub(24,S.x+.5,S.h+1.6,['#e2ab66','#fff','#8f5c2e'],{v:5,g:9,s:.18,l:.8});konfetti(S.x,S.h+2,16)}
 else if(S.typ==1){S.an=4;konfetti(S.x,S.h+2.4,34);klingel();pling(220,.5,.1,0,'sawtooth',90)}
 else if(S.typ==2){S.g.scale.setScalar(1);S.pop=.5;const q={x:S.tx,y:S.h,w:1.8,h:.55,vx:0,vy:0,oben:1,tramp:1,g:S.g,t:.5};U.push(q);konfetti(S.tx+.9,S.h+1,20);klingel()}
 else{konfetti(S.x,S.h+2.4,34);klingel()}
 plus(3)};
const trickAn=()=>{if(tpuffer<=0||cool>0||P.sperr>0)return;tpuffer=0;const S=SP.find(S=>S.zu&&S.typ==wer&&Math.abs(S.x-P.x)<5&&Math.abs(S.h-P.y)<3);
 if(wer==0){P.salto=.62;coolM=cool=1.5;P.vy=Math.max(P.vy,P.boden?7.5:9.5);P.fed=1;P.boden=0;P.luft=1;P.steht=null;P.vx=P.dir*10.8;zisch('bandpass',500,2600,.4,.35,.05,1.2)}
 else if(wer==1){P.tanz=2.4;coolM=cool=4;for(const e of E)if(!e.tot&&Math.abs((e.x0??e.x)-P.x)<9.5)e.tanz=5;if(S)S.warte=.9;if(ac)for(let i=0;i<6;i++)pling([523,659,784,659,880,1047][i],.1,.07,i*.09,'square')}
 else{P.vy=19.8;P.fed=1;P.boden=0;P.luft=1;P.steht=null;P.cheer=1.7;P.magnet=4.5;coolM=cool=3;staub(12,P.x,P.y+.1,['#fff','#ffd23f','#ff5fa2'],{v:3,s:.13,l:.6});if(S)loesen(S)}
 sag('trick')};
const folgZug=dt=>{spt+=dt;if(spt>=1/60){spt-=1/60;const l=spur[spur.length-1];if(Math.abs(l.x-P.x)>.01||Math.abs(l.y-P.y)>.01||!P.boden||!l.b)spur.push({x:P.x,y:P.y,b:P.boden?1:0,d:P.dir});if(spur.length>900){spur.splice(0,300);sp0+=300}}
 for(const f of FO){const ox=f.x,oy=f.y;if(f.sz){const z=f.sz,S=z.S;z.t+=dt;
   if(z.ph==0){const zx=S.typ==0?S.x-2.4:S.typ==1?S.x-2.6:S.x-3.6,d=zx-f.x;f.d=d<0?-1:1;f.x+=klemm(d,-9.5*dt,9.5*dt);f.y=lerp(f.y,S.h,1-Math.exp(-dt*16));f.b=1;if(Math.abs(d)<.12||z.t>1.6){z.ph=1;z.t=0;z.x=f.x;f.d=1;sag('trick',S.typ)}}
   else if(S.typ==0){const u=Math.min(1,z.t/.6);f.x=z.x+u*2.7;f.y=S.h+Math.sin(u*Math.PI)*1.5;f.b=0;f.m='salto';f.u=u;if(u>.62)loesen(S);if(u>=1){f.m=null;f.sz=null;f.weich=.5}}
   else if(S.typ==1){f.m='tanz';if(z.t>1.5)loesen(S);if(z.t>2){f.m=null;f.sz=null;f.weich=.5}}
   else{const u=Math.min(1,z.t/.95);f.m='cheer';f.y=S.h+Math.sin(u*Math.PI)*3;f.b=u>=1?1:0;if(u>.5)loesen(S);if(z.t>1.5){f.m=null;f.sz=null;f.weich=.5}}
   f.vx=(f.x-ox)/dt;f.vy=(f.y-oy)/dt;continue}
  f.p=Math.max(f.p,sp0);let c=spur[f.p-sp0];const ab=HINTEN[f.j]+.05,l=sp0+spur.length-1,fern=Math.hypot(P.x-c.x,(P.y-c.y)*.6),n=l-f.p;f.tk=(f.tk||0)+1;
  if(f.p<l&&(!c.b||fern>ab||n>170)){if(fern>ab+.9||n>110||f.tk%2)f.p++;c=spur[f.p-sp0]}
  if(f.weich>0)f.weich-=dt;const q=1-Math.exp(-dt*(f.weich>0?9:45));f.x=lerp(f.x,c.x,q);f.y=lerp(f.y,c.y,q);f.b=c.b;f.vx=lerp(f.vx,(f.x-ox)/dt,.2);f.vy=(f.y-oy)/dt;if(Math.abs(f.vx)>.4)f.d=f.vx<0?-1:1;else if(P.boden)f.d=P.x<f.x?-1:1}};
// Der Hund wartet immer ein Stück weiter vorn und rennt los, sobald ihr kommt
const hundLauf=dt=>{if(HS.weg)return;HS.t+=dt;if(HS.bell>0)HS.bell-=dt;const nah=Math.abs(HS.x-cam.position.x)<13;
 if(HS.ph=='sitz'){HS.v=0;if(nah&&HS.t>1.6){HS.t=0;HS.bell=.4;wuff(.8)}if(HS.i<0?zeit>.9:P.x>HS.x-5.4){HS.ph='lauf';HS.t=0;HS.bell=.4;wuff();staub(5,HS.x,HS.y+.1,'#fff',{v:1.8,s:.13})}}
 else{const z=HM[HS.i+1]?.x??ZIEL+1.4;HS.v=lerp(HS.v||0,11.5,1-Math.exp(-dt*7));HS.x+=HS.v*dt;if(HS.x>=z){HS.x=z;HS.i++;HS.ph='sitz';HS.t=1;if(HS.i>=HM.length)HS.weg=1}}
 const h=wegH(HS.x);HS.luft=Math.abs(h-HS.y)>.16;HS.y=lerp(HS.y,h,1-Math.exp(-dt*20))};
const huepf=e=>{P.vy=key.s||key.fs?13.5:9.5;P.fed=1;P.boden=0;P.y=Math.max(P.y,e.y+e.h*.6)};
const weg=(e,n=1)=>{e.tot=.01;e.vy=8;e.fx=P.dir*(stark()?9:2);rumms(.8);wackel=Math.max(wackel,.1);staub(9,e.x,e.y+.4,'#fff',{v:3.4,s:.17,l:.45});if(e.art!='ball')plus(n);else setTimeout(()=>{e.tot=0;e.x=-99;e.t=0;e.g.rotation.z=0},900)};
const nimm=(m,x,y,z=0)=>{m.weg=1;m.g.visible=false;if(m.art=='muenze'){plus(1);pling(988,.08,.1);pling(1319,.22,.1,.07);staub(4,x,y,'#ffe27a',{v:1.8,s:.09,l:.35,z})}else if(m.art=='herz'){if(herzen<5)herzen++;zeigHud();ruf('Plus ein Herz!');[0,7,12].forEach((n,i)=>pling(659*2**(n/12),.2,.1,i*.08))}else{leckerli++;zeigHud();ruf('Leckerli!',1);konfetti(x,y,18,z);wuff(.7);[0,4,7,12].forEach((n,i)=>pling(784*2**(n/12),.18,.1,i*.07))}};

const stepLauf=dt=>{
 for(const q of U){if(q.tramp&&q.t>0){q.t-=dt;q.g.scale.y=1+Math.sin(q.t*26)*q.t*.9}else if(q.stoss>0){q.stoss-=dt;q.g.position.y=q.gy+Math.sin(Math.max(0,q.stoss)/.2*Math.PI)*.3}}
 for(const S of SP)if(S.K)for(const g of S.K)if(g.fl&&g.fl.t<2.2){const f=g.fl;f.t+=dt;f.vy-=26*dt;g.position.x+=f.vx*dt;g.position.y+=f.vy*dt;g.position.z+=dt*2.4;g.rotation.z+=f.r*dt;if(f.t>2.1)g.visible=false}
 if(ph=='aus'){tm-=dt;P.vy-=30*dt;P.y+=P.vy*dt;fig[wer].dreh=.6;if(tm<=0){ph='race';P.inv=2;herzen=3;zeigHud();setze(P.cpx,P.cpy);P.sx=P.cpx;P.sy=P.cpy;snap=true;ruf('Weiter geht\'s!',1)}return}
 if(ph=='fertig'){tm+=dt;if(tm>2.5)ende();folgZug(dt);return}
 if(ph!='race')return;zeit+=dt;
 P.sperr-=dt;puffer-=dt;tpuffer-=dt;P.luft+=dt;cool=Math.max(0,cool-dt);if(P.tanz>0)P.tanz-=dt;if(P.magnet>0)P.magnet-=dt;if(P.cheer>0)P.cheer-=dt;trickAn();
 const st=P.sperr>0?0:rechts()-links(),vm=P.salto>0?10.8:P.tanz>0?3.6:6.3;if(st&&P.salto<=0)P.dir=st;
 if(P.salto>0){P.salto-=dt;P.vx=P.dir*10.8;if(Math.random()<dt*50)staub(1,P.x-P.dir*.3,P.y+.8,['#fff','#ffe27a','#8fe3b8'],{v:1,s:.12,l:.4})}
 else{const ac2=P.boden?(st?46:52):(st?34:10),zv=st*vm;if(P.sperr<=0)P.vx+=klemm(zv-P.vx,-ac2*dt,ac2*dt)}
 if(puffer>0&&(P.boden||P.luft<.1)&&P.sperr<=0){P.vy=13.6;P.boden=0;P.luft=1;P.steht=null;puffer=0;P.fed=0;pling(300,.16,.09,0,'triangle',620);staub(4,P.x,P.y+.05,'#fff',{v:1.4,s:.12,l:.35})}
 const hoch=key.s||key.fs;P.vy-=(P.vy>0&&(hoch||P.fed)?30:P.vy>0?62:P.cheer>0?15:44)*dt;P.vy=Math.max(P.vy,P.cheer>0?-7:-20);
 let nx=P.x+P.vx*dt;for(const q of U){if(q.oben||q.erd&&(P.x<q.x?q.rl:P.x>=q.x+q.w?q.rr:1))continue;if(nx+PW/2>q.x&&nx-PW/2<q.x+q.w&&P.y+PH-.02>q.y&&P.y+.02<q.y+q.h){if(!q.sperre&&P.y>q.y+q.h-.22&&P.vy<=0){P.y=q.y+q.h;continue}if(P.x<=q.x+q.w/2)nx=q.x-PW/2;else nx=q.x+q.w+PW/2;P.vx=0}}
 P.x=Math.max(-8,nx);
 const alt=P.y,war=P.boden;let ny=P.y+P.vy*dt;P.boden=0;let st2=null;
 for(const q of U){if(P.x+PW/2-.04<=q.x||P.x-PW/2+.04>=q.x+q.w)continue;if(q.erd&&(P.x<q.x&&q.rl||P.x>=q.x+q.w&&q.rr))continue;const top=q.erd?hAuf(q.b,klemm(P.x,q.x,q.x+q.w)):q.y+q.h;
  if(q.erd&&P.vy>0){if(ny<top&&alt>top-.4)ny=top;continue}
  if(P.vy<=0&&(ny<=top&&alt>=top-(q.erd?.32:.12)||q.erd&&war&&ny>top&&ny-top<.22)){if(q.tramp){P.vy=21.5;P.fed=1;ny=top;q.t=.5;P.luft=1;ruf('Juhu!',.8);pling(260,.4,.12,0,'triangle',900);staub(6,P.x,top,'#ffe27a',{v:2.5,s:.13});continue}ny=top;P.boden=1;st2=q}
  else if(!q.oben&&P.vy>0&&ny+PH>=q.y&&alt+PH<=q.y+.15){ny=q.y-PH;P.vy=0;if(q.geschenk){const a=q.geschenk;q.stoss=.2;
    if(q.wahl){const S=q.wahl;if(S.zu){if(a=='wahl'+S.ri){ruf('Richtig!',1.2);wuff();loesen(S);rundenton0()}else{ruf('Nur ein Spiegelbild!',1.2);pling(300,.35,.12,0,'square',110);staub(8,q.x+.5,q.y+1.3,'#bff2f0',{v:3,g:10})}}}
    else{q.geschenk=0;q.g.children.forEach(c=>c.material=c.material==geschM?holzM:holzD);if(a=='muenze'){plus(5);staub(9,q.x+.5,q.y+1.3,'#ffc81f',{v:4,vy:4,g:16,s:.15,l:.7});pling(988,.09);pling(1319,.25,.12,.08)}else{beute(q.x+.5,q.y+1.5,a);[0,4,7].forEach((n,i)=>pling(659*2**(n/12),.12,.1,i*.07))}}}else{if(q.g&&q.gy)q.stoss=.2;pling(140,.1,.1,0,'square',80)}}}
 P.y=ny;if(P.boden){if(!war&&P.vy<-7){fig[wer].land=.14;staub(5,P.x,P.y+.05,'#fff',{v:1.6,s:.13,l:.35})}P.vy=0;P.luft=0;P.fed=0;P.cheer=0;if(st2.fest&&P.inv<1.2&&P.x>st2.x+1&&P.x<st2.x+st2.w-1&&!E.some(e=>!e.tot&&Math.abs((e.x0??e.x)-P.x)<4)){P.sx=P.x;P.sy=P.y}}
 P.steht=st2;if(P.inv>0)P.inv-=dt;folgZug(dt);hundLauf(dt);
 if(P.y<-1.9)return sturz();
 // Stellen, an denen ihr einander braucht
 blink=0;for(const S of SP){if(!S.zu)continue;const d=S.x-P.x;if(S.warte>0&&(S.warte-=dt)<=0){loesen(S);continue}if(S.typ==0&&P.salto>0&&d<1.25&&d>-.5&&Math.abs(P.y-S.h)<3.6){loesen(S);continue}
  if(d<5&&d>-.6&&Math.abs(P.y-S.h)<1.6&&P.boden){if(S.typ==3){if(!S.hin){S.hin=1;ruf('Welcher ist Gunner? Rotes Halstuch!',2.6)}}else if(S.typ==wer){blink=1;if(!S.hin){S.hin=1;ruf(WER[wer].k+'!',1.3)}}else if(!S.sz&&d<4.4){const f=FO.find(f=>f.i==S.typ);if(!f.sz){S.sz=1;f.sz={S,ph:0,t:0};ruf(WER[S.typ].n+'!',1.2)}}}
  if(S.typ==3&&!S.hin&&P.x>S.x0+1.4&&P.x<S.x){S.hin=1;ruf('Welcher ist Gunner? Rotes Halstuch!',2.6)}}
 // Sachen einsammeln
 for(const m of M){if(m.weg||Math.abs(m.x-P.x)>7)continue;if(m.vy){m.vy-=14*dt;m.y=Math.max(m.y0-.45,m.y+m.vy*dt)}
  if(m.art=='fahne'){if(!m.an&&Math.abs(m.x-P.x)<.6&&P.y<m.h+3){m.an=1;m.m.color.set('#e3342f');P.cpx=m.x;P.cpy=m.h;ruf('Fahne!',.9);[0,4,7,12].forEach((n,i)=>pling(523*2**(n/12),.18,.1,i*.08))}continue}
  if(P.magnet>0&&m.art=='muenze'){const a=P.x-m.x,b=P.y+.8-m.y,d=Math.hypot(a,b);if(d<5.5){m.x+=a/d*dt*13;m.y+=b/d*dt*13}}
  if(Math.abs(m.x-P.x)<.72&&m.y>P.y-.35&&m.y<P.y+PH+.4)nimm(m,m.x,m.y)}
 for(const e of E){if(e.tot){if(e.tot<9){e.tot+=dt;e.vy-=30*dt;e.y+=e.vy*dt;e.x+=e.fx*dt}continue}if(Math.abs((e.x0??e.x)-P.x)>26)continue;
  if(e.tanz>0){e.tanz-=dt;if(e.art=='stampfer')e.y=lerp(e.y,e.h0+4.4,1-Math.exp(-dt*8));if(e.x>-90&&jagd(e.x,e.y,e.w,e.h)){konfetti(e.x,e.y+.6,12);weg(e,3);if(e.wf)e.wf.visible=false}continue}
  e.t+=dt;
  if(e.art=='stampfer'){const q=mod(e.t+e.o,2.9)/2.9,h=q<.46?4.6:q<.53?4.6*(1-((q-.46)/.07)**2):q<.68?0:4.6*(q-.68)/.32;if(e.lh>.6&&h<=.6&&Math.abs(e.x-P.x)<12){pling(90,.22,.25,0,'square',40);wackel=.18;staub(8,e.x,e.h0,'#fff',{v:3,s:.16,l:.4})}e.lh=h;e.y=e.h0+h;if(P.salto>0&&jagd(e.x,e.y,e.w+.2,e.h)){weg(e);e.wf.visible=false;continue}e.wf.material.opacity=h>4&&Math.sin(uhr*14)>0&&q>.2?.7:.25;if(jagd(e.x,e.y,e.w-.2,e.h))schaden(e.x);continue}
  if(e.art=='ball'){if(e.x<-90){if(e.t>2&&P.x<e.x0-2.5&&P.x>e.ende-7){e.x=e.x0;e.t=0}}else{e.x-=4.1*dt;e.y=e.h0+Math.abs(Math.sin(e.x*1.1))*.22;if(e.x<e.ende){staub(8,e.x,e.y+.6,'#fff',{v:3});e.x=-99;e.t=0}else if(jagd(e.x,e.y+.05,e.w-.2,e.h-.15)){if(stark())weg(e);else if(P.vy<0&&P.y>e.y+.6){huepf(e);weg(e)}else schaden(e.x)}}continue}
  if(e.hopp){if(e.y<=e.y0&&e.vy<=0){e.y=e.y0;e.vx=0;if(e.t>1.1){e.t=0;e.vy=8.5;e.vx=e.dir*1.6}}else e.vy-=24*dt;e.y=Math.max(e.y0,e.y+e.vy*dt);e.x+=(e.vx||0)*dt}else e.x+=e.dir*e.v*dt;
  if(e.x<e.a&&e.dir<0||e.x>e.b&&e.dir>0)e.dir*=-1;if(e.flug)e.y=e.y0+Math.sin(e.t*2.4)*.55;
  if(jagd(e.x,e.y,e.w-.16,e.h-.08)){if(stark())weg(e);else if(!e.stachel&&P.vy<0&&P.y>e.y+e.h*.38){huepf(e);weg(e)}else schaden(e.x)}}
 if(P.x>ZIEL)fertig()};
let blink=0;

// ---------- Fahrt mit der Achterbahn
const RI=q=>klemm(Math.round((q+6)*4),0,BN.rec.length-1),bp={};
const bahnWeiter=s0=>{Object.assign(Q,{s:s0,H:0,VH:0,sturz:0,salto:0,inv:2.2,v:9});BN.rec.fill(0);BN.dreh.fill(0)};
const stepBahn=dt=>{
 const B=BN;if(ph=='aus'){tm-=dt;if(tm<=0){ph='race';herzen=3;zeigHud();bahnWeiter(Q.cp);snap=true;ruf('Weiter geht\'s!',1)}return}
 if(ph=='fertig'){tm+=dt;Q.v=Math.max(0,Q.v-9*dt);Q.s=Math.min(B.L-1,Q.s+Q.v*dt);if(tm>2.6)ende();return}
 if(ph!='race')return;zeit+=dt;puffer-=dt;tpuffer-=dt;cool=Math.max(0,cool-dt);if(Q.inv>0)Q.inv-=dt;if(Q.disco>0)Q.disco-=dt;if(Q.cheer>0)Q.cheer-=dt;
 bahnPunkt(Q.s,bp);const a=bp.a,steil=Math.abs(a)>.95,vt=zeit<.8?0:steil?13:klemm(11.4-Math.sin(a)*8.5+rechts()*2-links()*3,7,17);Q.v+=(vt-Q.v)*Math.min(1,dt*2);
 if(Q.sturz>0){Q.sturz-=dt;Q.H-=dt*9;if(Q.sturz<=0){if(herzen<=0){ph='aus';tm=1.2;ruf('Oh nein!',1.2);return}bahnWeiter(Q.nach);ruf('Weiter!',.7)}return}
 const s0=Q.s;Q.s+=Q.v*dt;
 if(puffer>0&&Q.H<=0&&!steil){Q.VH=11.4;puffer=0;pling(300,.18,.1,0,'triangle',700);staub(6,bp.x,bp.y,'#ffe27a',{v:2.5,s:.1,l:.35,g:8})}
 if(tpuffer>0&&cool<=0&&!steil){tpuffer=0;sag('trick');if(wer==0){Q.salto=.95;Q.VH=Math.max(Q.VH,13.4);coolM=cool=1.8;zisch('bandpass',400,2600,.6,.35,.08,1.2)}else if(wer==1){Q.disco=4.5;coolM=cool=5.5;if(ac)for(let i=0;i<6;i++)pling([523,659,784,659,880,1047][i],.1,.07,i*.09,'square');konfetti(bp.x,bp.y+1.6,20,bp.z)}else{Q.VH=15.5;Q.cheer=2.2;P.magnet=4.5;coolM=cool=3.2;konfetti(bp.x,bp.y+1.6,16,bp.z)}}
 if(P.magnet>0)P.magnet-=dt;if(Q.salto>0)Q.salto-=dt;
 if(Q.H>0||Q.VH>0){const v=Q.VH;Q.VH-=(Q.cheer>0&&Q.VH<0?15:28)*dt;Q.H+=(v+Q.VH)/2*dt;if(Q.H<=0){Q.H=0;Q.VH=0;rumms(.35);staub(5,bp.x,bp.y,'#ffe27a',{v:2.5,s:.09,l:.3,g:8})}}
 const dr=Q.salto>0?sanft(1-Q.salto/.95):0;for(let i=RI(s0);i<=RI(Q.s);i++){B.rec[i]=Q.H;B.dreh[i]=dr}
 for(const f of B.fl)if(Q.s>f&&f>Q.cp){Q.cp=f;ruf('Fahne!',.8);[0,4,7,12].forEach((n,i)=>pling(523*2**(n/12),.18,.1,i*.08))}
 for(const l of B.lu)if(Q.s>l.a+.45&&Q.s<l.b-.35&&Q.H<.1){herzen--;zeigHud();sag('aua');wackel=.3;Q.sturz=.7;Q.nach=l.b+2.4;plumps(bp.x+1,-1.4,bp.z);ruf('Plumps!',.8);return}
 for(const o of B.ob){if(o.weg){if(o.weg<3){o.weg+=dt;o.vy-=26*dt;o.g.position.x+=dt*9;o.g.position.y+=o.vy*dt;o.g.position.z+=dt*3;o.g.rotation.z-=dt*9;if(o.weg>2.6)o.g.visible=false}continue}
  if(Math.abs(o.s-Q.s)<o.w+.55&&Q.H<.72&&Q.inv<=0){o.weg=.01;o.vy=9;rumms(1);if(Q.salto>0||Q.disco>0){konfetti(bp.x+1,bp.y+1,14,bp.z);plus(3)}else{herzen--;zeigHud();sag('aua');wackel=.3;Q.inv=2;Q.v*=.6;ruf('Aua!',.7);if(herzen<=0){ph='aus';tm=1.4;ruf('Oh nein!',1.3);return}}}}
 for(const m of M){if(m.weg)continue;const d=m.s-Q.s;if(d<-3||d>6)continue;if(Math.abs(d)<(P.magnet>0?2.4:.75)&&(P.magnet>0&&m.art=='muenze'||Math.abs(m.h-Q.H-.75)<1.15))nimm(m,m.x,m.y,m.z)}
 if(Q.s>B.L-15)fertig()};

// ---------- Autoscooter
const winkel=a=>mod(a+Math.PI,TAU)-Math.PI;
const stepScoot=dt=>{
 if(ph=='fertig'){tm+=dt;if(Math.random()<dt*2.6)konfetti((Math.random()-.5)*9,2.5+Math.random()*2.5,22,-2);if(tm>5.2)ende();return}
 if(ph!='race')return;zeit+=dt;puffer-=dt;tpuffer-=dt;cool=Math.max(0,cool-dt);const A=AR,I=A.ich,H=A.hund;if(P.turbo>0)P.turbo-=dt;if(P.salto>0)P.salto-=dt;if(P.tanz>0)P.tanz-=dt;if(P.cheer>0)P.cheer-=dt;P.warm=Math.max(0,(P.warm||0)-dt);
 if(puffer>0&&P.warm<=0){puffer=0;P.turbo=.85;P.warm=2;zisch('bandpass',350,2600,.8,.4,.08,1.4);pling(95,.2,.25,0,'square',45);staub(10,I.x-Math.cos(I.a),.5,'#e6e8ee',{v:2,s:.22,l:.6,z:I.z-Math.sin(I.a)})}
 if(tpuffer>0&&cool<=0){tpuffer=0;sag('trick');if(wer==0){P.salto=.9;coolM=cool=3.5;zisch('bandpass',400,2600,.6,.35,.08,1.2)}else if(wer==1){P.tanz=3;coolM=cool=7;konfetti(I.x,1.5,24,I.z)}else{P.cheer=4;coolM=cool=8;konfetti(I.x,1.5,24,I.z)}}
 for(const c of A.autos){c.t+=dt;c.ru=Math.max(0,c.ru-dt);let zv=0,st=0;const dreh=(zx,zz)=>klemm(winkel(Math.atan2(zz-c.z,zx-c.x)-c.a)*2.6,-1,1);
  if(c==I){st=rechts()-links();zv=zeit<1.1?0:P.turbo>0?14.5:P.salto>0?11:P.cheer>0?10.2:8.2;c.a+=st*2.55*dt}
  else if(P.tanz>0){zv=0;c.a+=Math.sin(c.t*7)*dt*2.2}
  else if(c==H){let fx=0,fz=0;for(const o of A.autos)if(o.art=='ich'||o.art=='hilf'){const d=Math.max(1,Math.hypot(c.x-o.x,c.z-o.z)),w=(o==I?1.5:.8)/d;fx+=(c.x-o.x)/d*w;fz+=(c.z-o.z)/d*w}fx-=c.x/HX*.35*Math.abs(c.x/HX);fz-=c.z/HZ*.45*Math.abs(c.z/HZ);fx+=Math.cos(c.t*.8)*.12;fz+=Math.sin(c.t*1.1)*.12;st=dreh(c.x+fx*20,c.z+fz*20);zv=zeit<1.1||c.ko>0?0:P.cheer>0?4.6:(c.flucht>0?10.5:7.3);if(c.flucht>0)c.flucht-=dt;c.a+=st*2.3*dt}
  else if(c.art=='hilf'){st=dreh(H.x+Math.cos(H.a)*2,H.z+Math.sin(H.a)*2);zv=zeit<1.1?0:P.cheer>0?8.4:6;c.a+=st*2.1*dt}
  else{if(c.ru<=0){c.ru=1.5+Math.random()*2;c.zx=(Math.random()-.5)*HX*1.7;c.zz=(Math.random()-.5)*HZ*1.7}st=dreh(c.zx,c.zz);zv=4.2;c.a+=st*1.6*dt}
  c.lenk=st;if(c.ko>0){c.ko-=dt;c.a+=c.ko*9*dt}c.v+=klemm(zv-c.v,-22*dt,(c==I&&P.turbo>0?40:13)*dt);const k=Math.exp(-dt*3.2);c.dx*=k;c.dz*=k;c.x+=(Math.cos(c.a)*c.v+c.dx)*dt;c.z+=(Math.sin(c.a)*c.v+c.dz)*dt;
  const X=HX-.5,Z=HZ-.5;let an=0;if(Math.abs(c.x)>X){c.x=Math.sign(c.x)*X;c.dx=-Math.sign(c.x)*5;an=1}if(Math.abs(c.z)>Z){c.z=Math.sign(c.z)*Z;c.dz=-Math.sign(c.z)*5;an=1}if(an){if(c.v>3&&Math.hypot(c.x-I.x,c.z-I.z)<14)rumms(c==I?.6:.2);if(c==I&&c.v>4)wackel=.12;c.v*=.45;const zu=winkel(Math.atan2(-c.z,-c.x)-c.a);c.a+=klemm(zu,-1,1)*(c==I?.35:.5)}}
 for(let i=0;i<A.autos.length;i++)for(let j=i+1;j<A.autos.length;j++){const a=A.autos[i],b=A.autos[j],dx=b.x-a.x,dz=b.z-a.z,d=Math.hypot(dx,dz)||.01,R=2.35+(P.salto>0&&(a==I||b==I)?.8:0);if(d>R)continue;const nx=dx/d,nz=dz/d,u=(R-d)/2;a.x-=nx*u;a.z-=nz*u;b.x+=nx*u;b.z+=nz*u;
  const rel=(Math.cos(a.a)*a.v+a.dx-Math.cos(b.a)*b.v-b.dx)*nx+(Math.sin(a.a)*a.v+a.dz-Math.sin(b.a)*b.v-b.dz)*nz;if(rel<.6)continue;const s2=(2.6+rel*.55)*(P.salto>0&&(a==I||b==I)?1.7:1);a.dx-=nx*s2;a.dz-=nz*s2;b.dx+=nx*s2;b.dz+=nz*s2;a.v*=.55;b.v*=.7;
  const nah=a==I||b==I;if(nah||Math.hypot(a.x-I.x,a.z-I.z)<9){rumms(nah?.9:.3);staub(nah?12:5,a.x+nx*1.1,.7,['#fff6c8','#8fe3ff','#ffd23f'],{v:4,g:8,s:.1,l:.4,rund:1,z:a.z+nz*1.1})}if(nah)wackel=.16;
  if(nah&&(a==H||b==H)&&H.ko<=0&&!(H.flucht>0)&&zeit>1.5){treffer++;H.ko=1.3;H.flucht=2.4;zeigHud();wuff(1.2);konfetti(H.x,1.6,30,H.z);if(treffer>=5)return fertig();ruf(treffer==4?'Noch einmal!':'Getroffen! Noch '+(5-treffer)+'!',1.3)}
  else if((a==H||b==H)&&(a.art=='hilf'||b.art=='hilf')&&H.ko<=0){H.ko=.7;if(!A.gut||zeit-A.gut>6){A.gut=zeit;ruf(WER[fig.indexOf((a.art=='hilf'?a:b).F)].n+' hilft!',1)}}}};
const step=dt=>{uhr+=dt;if(ph=='pause')return;LV.art=='lauf'?stepLauf(dt):LV.art=='bahn'?stepBahn(dt):LV.art=='bude'?stepBude(dt):stepScoot(dt)};


// ---------- Fünf Kirmesspiele. Matter.js rechnet die Dosen, GSAP die Bewegungen
const GS=window.gsap,MA=window.Matter;let gz=0;if(GS){GS.ticker.remove(GS.updateRoot);gz=GS.ticker.time;GS.updateRoot(gz)}
const KG=[
 {n:'Dosenwerfen',h:'Tipp auf die Dosen!',m:'Dosen',v:9,st:[12,19,26],w:'Bälle'},
 {n:'Hau den Lukas',h:'Drück, wenn der Zeiger im Grünen ist!',m:'Punkte',v:3,st:[150,225,275],w:'Schläge'},
 {n:'Entenangeln',h:'Tipp auf eine Ente!',m:'Punkte',v:35,st:[15,28,42],w:'Sekunden'},
 {n:'Pfeile werfen',h:'Tipp auf die Ballons!',m:'Punkte',v:12,st:[8,12,16],w:'Pfeile'},
 {n:'Greifautomat',h:'Fahr über ein Kuscheltier und greif zu!',m:'Gewonnen',v:5,st:[1,3,5],w:'Versuche'}];
KG.forEach((k,i)=>TH.push({n:k.n,w:'Kirmesspiel',art:'bude',bu:i,c:[['#e8743c','#b33a22'],['#d8344a','#8d1530'],['#2a94c4','#125a86'],['#c4459a','#7c1f66'],['#2f9a68','#0f5f40']][i],sky:['#2d3386','#ffa070'],gr:'#6d8a4e',top:'#e2ab66',erd:'#c4303a',ey:'#fff0dc',e:1.2,su:.95,lied:[0,3,0,1,3][i],vor:k.h,nach:''}));
let B={};
const zeichen={x:0,y:2.6};// Zielkreuz in der Zielebene
// Bude: Tresen, Wände, Dach, Schild
const grossBude=(txt,c,o={})=>{const w=o.w||7.4,h=o.h||4.5,g=new T.Group();lv.add(g);const f=mat(c,{roughness:.55}),cr=mat('#fff1d8',{roughness:.75}),st=mat('#fff',{map:streifen(c,'#fff6e6',14),side:T.DoubleSide}),wa=mat(new T.Color(c).multiplyScalar(.42),{roughness:.9});
 box(w,h+.3,.25,wa,0,h/2+.15,-2.6,g);for(let i=0;i<7;i++)for(let j=0;j<3;j++){const q=mesh(new T.CylinderGeometry(.17,.17,.05,5),mat('#ffc81f',{roughness:.5}),-w/2+.75+i*(w-1.5)/6+(j%2?.35:-.1),1.9+j*1.05,-2.45,g);q.rotation.x=1.57}
 for(const e of [-1,1]){box(.25,h+.3,3.6,wa,e*w/2,h/2+.15,-.9,g);const p=mesh(new T.CylinderGeometry(.17,.17,h+.5,18),mat('#fff',{map:(()=>{const t=streifen('#c4303a','#fff1d8',8);t.rotation=.6;return t})()}),e*w/2,h/2+.25,1.1,g);mesh(new T.SphereGeometry(.26,16,12),goldM,e*w/2,h+.62,1.1,g)}
 if(!o.offen){box(w+.3,1.15,.5,mat('#fff',{map:streifen(c,'#fff6e6',18)}),0,.575,1.15,g);box(w+.6,.16,1,cr,0,1.2,1.15,g)}
 const gd=new T.Group();lv.add(gd);const da=box(w+.9,.14,2.3,st,0,h+.55,1.05,gd);da.rotation.x=.36;const sh=new T.Shape(),n=14,W=w+.9;sh.moveTo(-W/2,0);for(let i=0;i<n;i++){const a=-W/2+W*i/n,b=W/n;sh.quadraticCurveTo(a+b/2,-.62,a+b,0)}sh.closePath();const vo=mesh(new T.ShapeGeometry(sh,10),mat('#fff1d8',{side:T.DoubleSide}),0,h+.17,2.13,gd);
 FI.tausch(g);FI.tausch(gd);gd.children.forEach(q=>q.castShadow=false);box(w*.82,1.25,.28,mat('#fff',{map:textTafel(txt,'#c4242f','#fff6e6',900,180)}),0,h+1.55,.9).castShadow=false;const L=[];for(let i=0;i<=26;i++)for(const y of [.82,2.28])L.push({x:-w*.41+i*w*.82/26,y:h+y,z:1.1,c:'#ffe27a',s:1.15});for(const e of [-1,1])for(let i=1;i<6;i++)L.push({x:e*w*.41,y:h+.82+i*.243,z:1.1,c:'#ffe27a',s:1.15});for(let i=0;i<=20;i++)L.push({x:-w/2+i*w/20,y:h+.14,z:2.2,c:i%2?'#fff':'#ffb0c8',s:1.1});birnenNetz(L,.09)};
const dose=c=>{const g=new T.Group(),m=mat(c,{roughness:.3,metalness:.35,envMapIntensity:.9}),r=mat('#d9dde6',{roughness:.2,metalness:.8,envMapIntensity:1});mesh(new T.CylinderGeometry(.265,.265,.54,26),m,0,0,0,g);for(const e of [-1,1])mesh(new T.CylinderGeometry(.25,.27,.05,26),r,0,e*.285,0,g);mesh(new T.CylinderGeometry(.27,.27,.16,26),mat('#fff6e6',{roughness:.5}),0,0,0,g);FI.tausch(g);return g};
const quietsch=(c,gold)=>{const g=new T.Group(),m=mat(c,{roughness:.25,envMapIntensity:.5,...(gold?{metalness:.4,emissive:'#a86a00',emissiveIntensity:.3}:{})}),o=mat('#ff7a1a',{roughness:.35}),K=(m,x,y,z,a,b,d)=>{const q=mesh(g0.sph,m,x,y,z,g);q.scale.set(a,b,d)};K(m,0,.17,0,.74,.52,.56);K(m,.36,.33,0,.22,.3,.26);K(m,-.22,.56,0,.46,.46,.44);K(o,-.5,.53,0,.24,.1,.24);for(const e of [-1,1]){K(mat('#fff'),-.38,.64,e*.13,.11,.12,.09);K(mat('#111'),-.42,.64,e*.15,.06,.07,.06);K(m,.06,.22,e*.27,.42,.3,.12)}const ri=mesh(new T.TorusGeometry(.13,.025,8,22),mat('#e8edf5',{metalness:.7,roughness:.2}),-.2,.9,0,g);FI.tausch(g);return g};
const tedd=(c1,c2)=>{const g=new T.Group(),a=mat(c1,{roughness:.95}),b=mat(c2,{roughness:.95}),d=mat('#111');const K=(m,x,y,z,sx,sy,sz)=>{const o=mesh(g0.sph,m,x,y,z,g);o.scale.set(sx,sy,sz)};K(a,0,.45,.1,.8,.85,.7);K(a,0,1.1,0,.78,.72,.7);K(b,0,1,-.3,.36,.28,.26);K(d,0,1.05,-.43,.12,.09,.08);for(const x of [-1,1]){K(a,x*.3,1.42,.02,.28,.28,.16);K(d,x*.15,1.2,-.32,.08,.1,.06);K(a,x*.36,.55,-.3,.22,.22,.6);K(a,x*.28,.12,-.28,.3,.26,.5)}FI.tausch(g);return g};
const ballonN=(c)=>{const g=new T.Group(),m=mat(c,{roughness:.18,envMapIntensity:.8}),k=mesh(g0.sph,m,0,0,0,g);k.scale.set(.66,.8,.66);mesh(new T.ConeGeometry(.07,.1,10),m,0,-.43,0,g);const gl2=mesh(g0.sph,glow('#fff',{transparent:true,opacity:.55}),-.14,.17,.27,g,false);gl2.scale.set(.13,.2,.05);return g};
const kreuz=()=>{const g=new T.Group(),w=glow('#ffffff',{depthTest:false,transparent:true}),r2=glow('#c4242f',{depthTest:false,transparent:true});for(const [R,b,m] of [[.36,.05,r2],[.36,.022,w]]){const q=mesh(new T.TorusGeometry(R,b,8,36),m,0,0,0,g,false);q.renderOrder=9}for(let i=0;i<4;i++){const q=box(.05,.2,.02,r2,Math.sin(i*1.571)*.36,Math.cos(i*1.571)*.36,0,g);q.rotation.z=-i*1.571;q.castShadow=false;q.renderOrder=9}return g};
const DFARB=['#e3342f','#1f74c9','#13a06f','#f7a400','#b0277c'];
const baueBude=()=>{const k=LV.bu,K=KG[k];platz(-26,26,{y:0,vorn:14});for(const e of [-1,1]){bude(e*9.6,0,-1.2,e<0?1:5,1.15)}
 B={k,K,rest:K.v+(wer==2?(k==2?8:1):0),pkt:0,t:0,los:0,frei:0,wurf:0,jub:0,tempo:wer==1?.72:1,kraft:wer==0?1.35:1,runde:0,zu:0};const tl=(t,v)=>GS.to(t,v);
 if(k==0){grossBude('Dosenwerfen','#d8652c');B.br=new T.Group();lv.add(B.br);B.br.position.set(0,1.75,-.9);box(3.1,.16,1,mat('#fff1d8'),0,-.08,0,B.br);box(3.1,.34,.12,mat('#c4303a'),0,-.24,.46,B.br);const p=mesh(new T.CylinderGeometry(.1,.1,1.6,12),mat('#8f5c2e'),0,-.95,0,B.br);B.eng=MA.Engine.create({gravity:{x:0,y:1.25},positionIterations:10,velocityIterations:8});B.dosen=[];B.baelle=[];B.z=-.9;stapel()}
 else if(k==1){baueLukas()}
 else if(k==2){grossBude('Entenangeln','#1f7fae',{w:8.2});const wa=mat('#2196cc',{roughness:.14,envMapIntensity:.45}),ra=mat('#fff1d8',{roughness:.5});const be=mesh(new T.CylinderGeometry(1,1,1,48),wa,0,.92,-.75);be.scale.set(3.75,.6,1.6);const r1=mesh(new T.TorusGeometry(1,.05,10,60),ra,0,1.26,-.75);r1.rotation.x=1.57;r1.scale.set(3.75,1.6,3);const f=mesh(new T.CylinderGeometry(1,1.03,1.1,48,1,true),mat('#fff',{map:streifen('#1f7fae','#fff6e6',28)}),0,.72,-.75);f.scale.set(3.78,1,1.63);const m=mesh(new T.CylinderGeometry(1,1,.3,36),mat('#5fae3e'),0,1.28,-.75);m.scale.set(1.75,1,.5);const pal=new T.Group();lv.add(pal);pal.position.set(0,1.35,-.75);const st=mesh(new T.CylinderGeometry(.06,.09,1.2,8),mat('#8f5c2e'),0,.6,0,pal);for(let i=0;i<6;i++){const a=i/6*TAU,b=mesh(g0.sph,mat(i%2?'#2f9d55':'#23804a'),Math.cos(a)*.36,1.16,Math.sin(a)*.3,pal);b.scale.set(.8,.07,.22);b.rotation.set(0,-a,-.35)}
  const C=['#ffd21f','#ff8fbe','#6fc3f0','#ffd21f','#8fd66a','#ffd21f','#ff8fbe','#6fc3f0'];B.enten=C.map((c,i)=>{const g=quietsch(c);lv.add(g);return{g,a:i/9*TAU,w:1+((i*7)%3),h:0}});const g=quietsch('#ffbe1a',1);lv.add(g);B.enten.push({g,a:8/9*TAU,w:5,h:0,gold:1});B.hak=new T.Group();lv.add(B.hak);const hm=mat('#d5d9e2',{metalness:.8,roughness:.2});mesh(new T.SphereGeometry(.09,14,10),mat('#e3342f'),0,.22,0,B.hak);const ho=mesh(new T.TorusGeometry(.1,.025,8,18,4.4),hm,0,.05,0,B.hak);ho.rotation.z=2.4;B.hak.position.set(0,3.4,.4);B.rute=mesh(new T.CylinderGeometry(.03,.055,1,10),mat('#8f5c2e'),0,0,0);B.leine=mesh(new T.CylinderGeometry(.009,.009,1,5),mat('#ffffff'),0,0,0);B.z=1.42}
 else if(k==3){grossBude('Pfeile werfen','#a83a86');box(6.6,3.05,.12,mat('#c98d4f'),0,2.95,-1.7);for(const y of [1.42,4.48])box(6.8,.12,.2,mat('#fff1d8'),0,y,-1.65);B.z=-1.5;B.bal=[];B.pfeile=[];fuelle()}
 else{baueGreif()}
 if(k==0||k==3){B.kr=kreuz();lv.add(B.kr);zeichen.x=0;zeichen.y=2.7}
 if(k==2){B.kr=mesh(new T.TorusGeometry(.42,.035,8,36),glow('#ffffff',{transparent:true,opacity:.85}),0,1.35,0,lv,false);B.kr.rotation.x=1.57;zeichen.x=0;zeichen.y=.4}
 ENDE=30;ZIEL=0};
// Dosen: Pyramide aus 6 oder 10, ab Runde 2 wandert das Brett
const stapel=()=>{const M2=MA;M2.Composite.clear(B.eng.world,false);for(const d of B.dosen)lv.remove(d.g),B.br.remove(d.g);B.dosen=[];const n=B.runde<2?3:4,W=.56,H=.64;const bo=M2.Bodies.rectangle(0,20,310,40,{isStatic:true,friction:.9});M2.Composite.add(B.eng.world,bo);
 for(let j=0;j<n;j++)for(let i=0;i<n-j;i++){const x=(i-(n-j-1)/2)*W*1.03,y=H*(j+.5),b=M2.Bodies.rectangle(x*100,-y*100,W*96,H*100,{friction:.8,frictionStatic:1.4,restitution:.12,density:.001,sleepThreshold:30}),g=dose(DFARB[(i+j*2+B.runde)%5]);B.br.add(g);g.position.set(x,y,0);B.dosen.push({b,g,z:0,vz:0,weg:0});M2.Composite.add(B.eng.world,b)}
 B.stoss=0;B.br.scale.setScalar(.01);GS.to(B.br.scale,{x:1,y:1,z:1,duration:.5,ease:'back.out(1.6)'})};
const dosenTreffer=(x,y)=>{const M2=MA,lx=x-B.br.position.x,ly=y-B.br.position.y;let n=0;const R=.47*Math.sqrt(B.kraft);for(const d of B.dosen){if(d.weg)continue;const p=d.b.position,dx=p.x/100-lx,dy=-p.y/100-ly,e=Math.hypot(dx,dy*.95);if(e<R){d.vz=-(5+Math.random()*3);d.b.collisionFilter={...d.b.collisionFilter,mask:0};M2.Body.setVelocity(d.b,{x:dx*9+(Math.random()-.5)*2,y:-(4+Math.random()*4)*B.kraft**.5});M2.Body.setAngularVelocity(d.b,(Math.random()-.5)*.5);n++}else if(e<R+.55){M2.Body.setVelocity(d.b,{x:Math.sign(dx||1)*(3.4+Math.random()*2.2)*B.kraft,y:-(1+Math.random()*1.8)});M2.Body.setAngularVelocity(d.b,Math.sign(dx||1)*.09)}}
 if(n){blech(n);B.stoss=1;wackel=.12;staub(8,x,y,['#fff','#ffe27a'],{v:3,s:.1,l:.4,z:B.z})}return n};
const blech=n=>{if(!ac)return;for(let i=0;i<Math.min(5,n+1);i++){const t=i*.045+Math.random()*.03;pling(1500+Math.random()*1300,.16,.07,t,'triangle');pling(620+Math.random()*300,.1,.06,t,'square')}zisch('bandpass',3200,1400,.18,.4,.002,1.4)};
// Lukas: Turm mit Glocke
const baueLukas=()=>{const g=new T.Group();lv.add(g);const w=mat('#fff',{map:leinwand(128,1024,q=>{const v=q.createLinearGradient(0,1024,0,0);v.addColorStop(0,'#1f74c9');v.addColorStop(.35,'#13a06f');v.addColorStop(.65,'#ffc81f');v.addColorStop(1,'#e3342f');q.fillStyle=v;q.fillRect(0,0,128,1024);q.fillStyle='#fff6e6';q.fillRect(52,0,24,1024);q.fillStyle='#2a1410';for(let i=1;i<20;i++)q.fillRect(i%5?20:8,i*51,i%5?24:38,5)})});
 box(1.5,5.7,.35,w,0,3.25,-.9,g);box(1.8,5.95,.25,mat('#c4303a'),0,3.25,-1.1,g);box(3.4,.4,2.6,mat('#fff',{map:streifen('#c4303a','#fff1d8',12)}),0,.2,-.2,g);mesh(new T.CylinderGeometry(.55,.62,.24,30),mat('#1b1c24',{roughness:.7}),0,.52,.55,g);const ke=mesh(new T.CylinderGeometry(.44,.44,.1,30),mat('#ffc81f',{roughness:.3}),0,.67,.55,g);FI.tausch(g);
 for(const [y,t] of [[1.45,'Küken'],[2.75,'Tiger'],[4.05,'Held'],[5.35,'Weltmeister']])for(const e of [1])box(1.9,.46,.1,mat('#fff',{map:textTafel(t,'#0f5f74','#fff6e6',420,104)}),1.85,y,-.85);
 box(4.6,1,.25,mat('#fff',{map:textTafel('Hau den Lukas','#c4242f','#fff6e6',860,186)}),0,7.55,-.9);const L=[];for(const e of [-1,1])for(let i=0;i<22;i++)L.push({x:e*.82,y:.65+i*.26,z:-.7,c:i%2?'#fff':'#ffe27a',s:1.1});B.lampen=birnenNetz(L,.075);
 B.gl=new T.Group();lv.add(B.gl);B.gl.position.set(0,6.72,-.7);const gm=mat('#ffbe1a',{roughness:.18,metalness:.5,envMapIntensity:1,emissive:'#8a5200',emissiveIntensity:.3});mesh(new T.LatheGeometry([[0,0],[.2,-.02],[.3,-.18],[.36,-.42],[.5,-.52],[.47,-.55],[0,-.5]].map(p=>new T.Vector2(...p)),30),gm,0,.1,0,B.gl);mesh(new T.SphereGeometry(.1,14,10),mat('#c4303a'),0,-.47,0,B.gl);
 B.puck=mesh(new T.CylinderGeometry(.3,.3,.16,24),mat('#e3342f',{roughness:.3}),0,.75,-.55);B.puck.rotation.x=0;
 B.ha=new T.Group();lv.add(B.ha);B.ha.position.set(-1.55,1.25,.72);const st=mesh(new T.CylinderGeometry(.05,.05,1.5,10),mat('#8f5c2e'),0,.75,0,B.ha);const ko=mesh(new T.CylinderGeometry(.27,.27,.72,22),mat('#c98d4f',{roughness:.6}),0,1.5,0,B.ha);ko.rotation.z=1.57;for(const e of [-1,1]){const q=mesh(new T.CylinderGeometry(.285,.285,.1,22),mat('#c4303a'),e*.3,1.5,0,B.ha);q.rotation.z=1.57}B.ha.rotation.z=.5;B.u=0;B.za=0};
const lukasHau=()=>{if(B.zu||B.rest<=0)return;B.zu=1;const p=1-Math.abs(B.za);let k=Math.min(1,p**1.35*(wer==0?1.06:1));const sieg=k>.9;if(sieg)k=1;const pkt=Math.round(k*100);sag('trick');
 const tl=GS.timeline();tl.to(B.ha.rotation,{z:1.1,duration:.22,ease:'power2.out'}).to(B,{u:0,duration:.22},0).to(B.ha.rotation,{z:-1.42,duration:.16,ease:'power3.in'}).to(B,{u:1,duration:.16,ease:'power3.in'},'<').call(()=>{rumms(1.4);wackel=.3;staub(14,0,.8,'#fff',{v:4,s:.16,l:.5,z:.6})})
  .to(B.puck.position,{y:.75+5.45*k,duration:.35+.35*k,ease:'power2.out'},'>').call(()=>{B.pkt+=pkt;if(sieg){glocke();konfetti(0,6.4,50,-.2);ruf('Ding! Weltmeister!',1.6);B.jub=1.8;B.gong=(B.gong||0)+1;GS.fromTo(B.gl.rotation,{z:.5},{z:0,duration:1.4,ease:'elastic.out(1.4,.18)'})}else{ruf(pkt+' Punkte!',1.2);pling(400+pkt*6,.25,.12)}zeigHud()})
  .to(B.puck.position,{y:.75,duration:.7,ease:'bounce.out'},'>.25').to(B.ha.rotation,{z:.5,duration:.45,ease:'power2.inOut'},'<').to(B,{u:0,duration:.4},'<').call(()=>{B.rest--;B.zu=0;B.t=Math.random()*3;zeigHud()})};
const glocke=()=>{if(!ac)return;for(const [f,v] of [[1046,.2],[2093,.1],[2794,.07],[3520,.04]])pling(f,1.6,v,0,'sine');for(const f of [1046,2093])pling(f,1.4,.08,.35,'sine')};
// Ballons an der Wand
const fuelle=()=>{B.bal.forEach(b=>lv.remove(b.g));B.bal=[];for(let j=0;j<3;j++)for(let i=0;i<7;i++){const gold=(i*3+j*5+B.runde)%10==4,g=ballonN(gold?'#ffc81f':bunt[(i+j*2+B.runde)%6]);if(gold){const q=mesh(new T.CylinderGeometry(.16,.16,.03,5),glow('#fff6d8'),0,0,.36,g,false);q.rotation.x=1.57}lv.add(g);g.scale.setScalar(.01);GS.to(g.scale,{x:1,y:1,z:1,duration:.4,delay:(i+j)*.03,ease:'back.out(2)'});B.bal.push({g,x:-2.55+i*.85,y:2.02+j*.93,j,gold,weg:0})}};
const plopp=()=>{pling(900,.07,.2,0,'square',180);zisch('highpass',2500,900,.09,.7,.001,.8)};
// Greifautomat
const PL=[['#b3652a','#e9c18f'],['#f3f0ea','#ffc9d6'],['#6b5aa8','#cfc4f0'],['#3f3f4a','#c9c9d2'],['#ff8fbe','#ffe0ec'],['#4aa36a','#c4ecd0'],['#e8a33a','#fff0c8']];
const baueGreif=()=>{const g=new T.Group();lv.add(g);const r2=mat('#1f8f66',{roughness:.35,envMapIntensity:.6}),cr=mat('#fff1d8');box(5.6,1.5,2.6,r2,0,.75,-.4,g);box(5.8,.14,2.8,goldM,0,1.52,-.4,g);for(const x of [-1,1])for(const z of [-1,1])box(.22,3.7,.22,r2,x*2.7,3.4,-.4+z*1.2,g);box(5.8,.9,2.8,r2,0,5.6,-.4,g);box(5.4,3.6,.1,mat('#0c4a35'),0,3.4,-1.6,g);box(.9,.7,.1,mat('#0c2a20'),-1.95,.75,.92,g);box(1.1,.12,.2,goldM,-1.95,1.14,.95,g);for(const z of [.52,-.4])box(.1,1,z==.52?.1:1.9,cr,-1.35,2.05,z,g);box(1.2,.05,2,mat('#0a1f18'),-1.98,1.6,-.4,g);FI.tausch(g);
 box(4.6,.72,.1,mat('#fff',{map:textTafel('Greifautomat','#c4242f','#fff6e6',900,140)}),0,5.62,1.05);const gl=mesh(new T.PlaneGeometry(5.3,3.6),new T.MeshStandardMaterial({color:'#d8f6ff',transparent:true,opacity:.09,roughness:.05,envMapIntensity:1.4}),0,3.4,.85,lv,false);for(const x of [-1.6,-.9]){const q=mesh(new T.PlaneGeometry(.22,3),glow('#fff',{transparent:true,opacity:.13}),x,3.4,.87,lv,false);q.rotation.z=-.35}const L=[];for(let i=0;i<=24;i++)for(const y of [5.2,6.04])L.push({x:-2.76+i*.23,y,z:1.06,c:['#ffe27a','#ff9ac0','#8fe3ff'][i%3],s:1.1});for(const e of [-1,1])for(let i=0;i<14;i++)L.push({x:e*2.7,y:1.75+i*.25,z:.94,c:i%2?'#fff':'#ffe27a',s:1});birnenNetz(L,.075);
 for(let i=0;i<16;i++){const [a,b]=PL[(i*3)%7],q=tedd(a,b);lv.add(q);q.position.set(-1+(i%8)*.5,1.55+(i/8|0)*.25,-1.05-(i/8|0)*.12);q.rotation.set(0,Math.PI+(rnd()-.5)*.9,(rnd()-.5)*.3);q.scale.setScalar(.56)}
 B.pl=[-.72,.02,.78,1.52,2.2].map((x,i)=>{const h=i==2,q=h?KO.baueHund({gr:.7}).g:tedd(...PL[(i*2+1)%7]);lv.add(q);q.position.set(x,1.6,-.12);q.rotation.y=Math.PI+(rnd()-.5)*.5;q.scale.setScalar(h?.82:.68);return{q,x,h:h?.95:1.05,weg:0}});
 B.kl=new T.Group();lv.add(B.kl);const mm=mat('#d5dae4',{metalness:.75,roughness:.2,envMapIntensity:1});B.arm=new T.Group();B.kl.add(B.arm);mesh(new T.CylinderGeometry(.24,.3,.26,20),mm,0,0,0,B.arm);mesh(new T.CylinderGeometry(.13,.13,.2,16),mat('#c4242f'),0,.2,0,B.arm);B.fin=[0,1,2].map(i=>{const p=new T.Group(),q=new T.Group();p.rotation.y=i*TAU/3+.5;q.position.set(.2,-.08,0);const c=new T.CatmullRomCurve3([[0,0,0],[.26,-.16,0],[.3,-.42,0],[.1,-.66,0]].map(a=>new T.Vector3(...a)));mesh(new T.TubeGeometry(c,16,.045,8),mm,0,0,0,q);p.add(q);B.arm.add(p);return q});
 B.seil=mesh(new T.CylinderGeometry(.025,.025,1,8),mat('#3a3f4d'),0,0,0);B.wag=box(.7,.16,.6,mat('#c4303a'),0,5.02,-.12);B.kx=1.6;B.ky=4.45;B.auf=.55;B.sw=0;B.sv=0;B.hv=0;B.halt=null};
const greifen=()=>{if(B.zu||B.rest<=0)return;B.zu=1;B.hv=0;const z=B.pl.filter(p=>!p.weg).map(p=>({p,d:Math.abs(p.x-B.kx)})).sort((a,b)=>a.d-b.d)[0],nah=z&&z.d<.42,ty=nah?1.6+z.p.h+.18:2.35,gut=z&&z.d<(wer==0?.34:.27);sag('trick');zisch('lowpass',500,250,.7,.25,.05,1);
 const tl=GS.timeline();tl.to(B,{auf:.75,duration:.2}).to(B,{ky:ty,duration:1,ease:'power1.inOut'}).to(B,{auf:nah?.28:.08,duration:.35,ease:'power2.in'}).call(()=>{pling(300,.1,.12,0,'square',200);if(nah){B.halt=z.p;z.p.dy=z.p.q.position.y-B.ky;z.p.dx=z.p.q.position.x-B.kx}}).to(B,{ky:nah&&!gut?3.1:4.45,duration:nah&&!gut?.55:1,ease:'power1.inOut'});
 if(nah&&!gut)tl.call(()=>{const p=B.halt;B.halt=null;B.auf=.6;ruf('Abgerutscht!',1.1);pling(500,.4,.1,0,'triangle',160);GS.to(p.q.position,{y:1.6,duration:.45,ease:'bounce.out'});p.x=p.q.position.x}).to(B,{ky:4.45,duration:.6});
 tl.to(B,{kx:-1.95,duration:1.1,ease:'power1.inOut'}).call(()=>{if(B.halt){const p=B.halt;B.halt=null;p.weg=1;B.auf=.75;GS.to(p.q.position,{y:.2,duration:.55,ease:'power2.in',onComplete:()=>{p.q.position.set(-1.95,.02,1.6);p.q.scale.multiplyScalar(1.15);GS.fromTo(p.q.position,{y:.9,z:1.3},{y:.02,x:-3.1+B.pkt*.72,z:2.1+(B.pkt%2)*.35,duration:.6,ease:'bounce.out'})}});B.pkt++;ruf('Gewonnen!',1.4);sag('jubel');B.jub=1.8;konfetti(-1.95,2,36,1);zeigHud()}else if(!nah){ruf('Daneben!',1)}}).to(B,{kx:1.6,duration:.9,ease:'power1.inOut'},'>.45').call(()=>{B.rest--;B.zu=0;B.auf=.55;if(B.pl.every(p=>p.weg))B.rest=0;zeigHud()})};
// Zeiger auf dem Bild in Bildkoordinaten, auch wenn das Handy hochkant gehalten wird
const strahl=new T.Raycaster(),fl0=new T.Plane(),pz=new T.Vector3();
const ziel3=e=>{const q=innerHeight>innerWidth&&matchMedia('(pointer:coarse)').matches,W=q?innerHeight:innerWidth,H=q?innerWidth:innerHeight,x=q?e.clientY:e.clientX,y=q?innerWidth-e.clientX:e.clientY;strahl.setFromCamera({x:x/W*2-1,y:1-y/H*2},cam);if(B.k==2)fl0.set(vv.set(0,1,0),-1.35);else fl0.set(vv.set(0,0,1),-B.z);if(strahl.ray.intersectPlane(fl0,pz)){if(B.k==2){zeichen.x=klemm(pz.x,-3.7,3.7);zeichen.y=klemm(pz.z,-2.3,.95)}else{zeichen.x=klemm(pz.x,-3.3,3.3);zeichen.y=klemm(pz.y,1.5,4.6)}}};
let fing=null;$('c').addEventListener('pointerdown',e=>{if(ph!='race'||LV.art!='bude'||fing!=null)return;e.preventDefault();fing=e.pointerId;if(B.k==1)return void(puffer=.13);if(B.k==4)return;ziel3(e)});
addEventListener('pointermove',e=>{if(ph=='race'&&LV.art=='bude'&&B.k!=1&&B.k!=4&&(fing==e.pointerId||fing==null&&e.pointerType=='mouse'))ziel3(e)});
addEventListener('pointerup',e=>{if(fing!=e.pointerId)return;fing=null;if(ph=='race'&&LV.art=='bude'&&B.k!=1&&B.k!=4){ziel3(e);puffer=.13}});addEventListener('pointercancel',e=>{if(fing==e.pointerId)fing=null});
const wurfDing=(art)=>{if(art=='ball'){const g=new T.Group();mesh(new T.SphereGeometry(.2,20,14),mat('#fff6e6',{roughness:.5}),0,0,0,g);const q=mesh(new T.TorusGeometry(.2,.025,8,26),mat('#c4303a'),0,0,0,g);q.rotation.y=.8;return g}
 const g=new T.Group();const a=mesh(new T.CylinderGeometry(.028,.028,.42,10),mat('#e3342f'),0,0,.02,g);a.rotation.x=1.57;const s2=mesh(new T.ConeGeometry(.022,.16,8),mat('#d5d9e2',{metalness:.8,roughness:.2}),0,0,-.27,g);s2.rotation.x=-1.57;for(let i=0;i<3;i++){const f=box(.012,.17,.17,mat('#ffc81f'),0,0,.25,g);f.rotation.z=i*1.047}return g};
const werfen=()=>{if(B.rest<=0||B.sperr>0)return;B.rest--;B.sperr=.5;B.wurf=.46;const g=wurfDing(B.k?'pfeil':'ball');lv.add(g);const x=zeichen.x,y=zeichen.y,d=B.k?.24:.34;g.position.set(klemm(x,-2.9,2.9)+.3,1.75,2.7);g.visible=false;GS.delayedCall(.13,()=>{g.visible=true;zisch('bandpass',600,1800,.18,.22,.02,1)});B.flug=(B.flug||0)+1;const w=.13;
 GS.to(g.position,{x,z:B.z+(B.k?.32:.3),duration:d,delay:w,ease:'none'});GS.to(g.position,{y:Math.max(y,1.75)+.3,duration:d*.5,delay:w,ease:'power1.out'});GS.to(g.position,{y,duration:d*.5,delay:w+d*.5,ease:'power1.in',onComplete:()=>{B.flug--;if(B.k)pfeilDa(g,x,y);else{const n=dosenTreffer(x,y);if(!n){pling(160,.1,.16,0,'sine',80)}GS.to(g.position,{y:.2,z:n?-2:-2.3,x:x+(Math.random()-.5),duration:.5,ease:'power2.in',onComplete:()=>lv.remove(g)})}}});zeigHud()};
const pfeilDa=(g,x,y)=>{const t=B.bal.filter(b=>!b.weg&&Math.hypot(b.g.position.x-x,(b.g.position.y-y)*.88)<.36*Math.sqrt(B.kraft));B.pfeile.push(g);if(!t.length){pling(180,.08,.2,0,'square',90);g.position.z=B.z+.1;return}for(const b of t){b.weg=1;lv.remove(b.g);B.pkt+=b.gold?3:1;konfetti(b.g.position.x,b.g.position.y,b.gold?26:12,B.z+.4);if(b.gold)ruf('Gold! Plus 3!',.9)}plopp();if(t.length>1)ruf('Doppelt!',.9);B.jub=.7;GS.to(g.position,{z:B.z+.06,duration:.05});if(B.bal.every(b=>b.weg)){B.runde++;B.pfeile.forEach(p=>lv.remove(p));B.pfeile=[];fuelle();ruf('Neue Ballons!',1)}zeigHud()};
const angeln=()=>{if(B.zu)return;B.zu=1;const x=zeichen.x,z=zeichen.y,H=B.hak.position;const tl=GS.timeline();tl.to(H,{x,z,duration:.22,ease:'power1.inOut'}).to(H,{y:1.62,duration:.2,ease:'power2.in'},'<.08').call(()=>{const e=B.enten.filter(e=>!e.h).map(e=>({e,d:Math.hypot(e.g.position.x-H.x,(e.g.position.z-H.z)*1.15)})).sort((a,b)=>a.d-b.d)[0],R=wer==0?.7:.58;staub(7,H.x,1.4,'#bfe9ff',{v:2,vy:1.5,g:9,s:.08,l:.4,z:H.z});if(e&&e.d<R){B.fang=e.e;e.e.h=1;B.pkt+=e.e.w;pling(988,.1,.12);pling(1319,.25,.12,.08);ruf(e.e.gold?'Goldente! Plus 5!':'Plus '+e.e.w+'!',.9);B.jub=.8;if(e.e.gold)konfetti(H.x,2,30,H.z);zeigHud()}else{pling(240,.15,.1,0,'sine',140);zisch('lowpass',900,400,.18,.3)}}).to(H,{y:3.7,duration:.42,ease:'power2.out'},'>.04').to(H,{x:'+=0',duration:B.fang?.2:.01}).call(()=>{const e=B.fang;if(e){B.fang=null;e.h=2;GS.to(e.g.scale,{x:.01,y:.01,z:.01,duration:.25,onComplete:()=>{e.a+=2.2;e.w=e.gold?5:1+(Math.random()*3|0);e.h=0;GS.to(e.g.scale,{x:1,y:1,z:1,duration:.4,ease:'back.out(2)'})}})}B.zu=0})};
const budeEnde=()=>{if(ph!='race')return;const n=B.K.st.filter(v=>B.pkt>=v).length;B.sterne=n;ph='fertig';tm=0;P.jubel=n?1:0;$('spiel').classList.add('ruhe');merk['s'+B.k]=Math.max(merk['s'+B.k]||0,n);merke();if(n){rundenton0();setTimeout(()=>sag('jubel'),700);konfetti(-2,3,40,2);konfetti(2,3,40,2)}ruf(['Noch ein Versuch!','Super!','Spitze!','Kirmes-Champion!'][n],1.8)};
const stepBude=dt=>{gz+=dt;GS.updateRoot(gz);const k=B.k;if(ph=='fertig'){tm+=dt;if(tm>2.4)ende();return}if(ph!='race')return;zeit+=dt;puffer-=dt;tpuffer-=dt;B.t+=dt*B.tempo;if(B.sperr>0)B.sperr-=dt;if(B.wurf>0)B.wurf-=dt;if(B.jub>0)B.jub-=dt;const st=rechts()-links(),hr=(key.u?1:0)-(key.d?1:0),druck=puffer>0;
 if(k!=1&&k!=4&&(st||hr)){zeichen.x=klemm(zeichen.x+st*dt*3.4,-3.3,3.3);zeichen.y=k==2?klemm(zeichen.y-hr*dt*2.6,-2.3,.95):klemm(zeichen.y+hr*dt*3,1.5,4.6)}
 if(k==0){if(druck&&B.sperr<=0||druck&&!B.sperr){puffer=0;werfen()}
  B.br.position.x=B.runde?Math.sin(B.t*(.7+B.runde*.18))*Math.min(1.75,.9+B.runde*.3):0;if(B.stoss||B.t<2){MA.Engine.update(B.eng,dt*1000)}
  let da=0;for(const d of B.dosen){const p=d.b.position;d.z+=d.vz*dt;if(!d.weg&&(p.y>25||d.vz)){d.weg=1;B.pkt++;zeigHud()}if(!d.weg)da++}
  if(!da&&!B.neu){B.neu=1;B.jub=1.2;ruf('Alle weg!',1.1);sag('trick');konfetti(B.br.position.x,3,34,-.4);B.rest++;zeigHud();GS.delayedCall(1.1,()=>{B.runde++;B.neu=0;if(ph=='race')stapel()})}
  if(B.rest<=0&&!B.flug&&!B.neu){B.aus=(B.aus||0)+dt;if(B.aus>1.6)budeEnde()}else B.aus=0}
 else if(k==1){if(!B.zu)B.za=Math.sin(B.t*(2.5+(3-Math.min(3,B.rest))*.55));if(druck){puffer=0;lukasHau()}if(B.rest<=0&&!B.zu){B.aus=(B.aus||0)+dt;if(B.aus>.5)budeEnde()}}
 else if(k==2){B.rest-=dt;const r=Math.ceil(B.rest);if(r!=B.rz){B.rz=r;zeigHud();if(r<=5&&r>0)pling(880,.08,.08)}for(const e of B.enten)if(!e.h)e.a+=dt*.36*B.tempo;if(druck){puffer=0;angeln()}if(B.rest<=0&&!B.zu)budeEnde()}
 else if(k==3){if(druck&&!(B.sperr>0)){puffer=0;werfen()}if(B.rest<=0&&!B.flug){B.aus=(B.aus||0)+dt;if(B.aus>1)budeEnde()}else B.aus=0}
 else{const zv=B.zu?0:st*2;B.hv+=klemm(zv-B.hv,-9*dt,9*dt);if(!B.zu)B.kx=klemm(B.kx+B.hv*dt,-1.05,2.35);const vx=(B.kx-(B.kx0??B.kx))/dt;B.kx0=B.kx;const a=(vx-(B.vx0||0))/dt;B.vx0=vx;B.sv+=(-26*B.sw-2.2*B.sv-klemm(a,-30,30)*.28)*dt;B.sw+=B.sv*dt;if(druck){puffer=0;greifen()}if(B.rest<=0&&!B.zu){B.aus=(B.aus||0)+dt;if(B.aus>.8)budeEnde()}}};
const zeigBude=(dt,t)=>{const k=B.k,f3=reihenfolge(),jub=P.jubel||B.jub>0;
 // Der ausgesuchte Held spielt, die zwei anderen feuern an, Gunner schaut zu
 const PO=k==1?[[-2.05,.85],[3.9,1.5],[5.5,1]]:k==4?[[3.75,1.3],[5.15,.8],[-4.15,.5]]:[[-4.5,2.4],[4.35,2.5],[5.75,1.9]];
 const vorn=k==0||k==3;if(vorn){B.wx??=0;const zx=P.jubel?2.5:klemm(zeichen.x,-2.9,2.9),alt=B.wx;B.wx=lerp(B.wx,zx,1-Math.exp(-dt*(P.jubel?6:15)));B.wv=(B.wx-alt)/Math.max(dt,.001)}
 f3.forEach((i,j)=>{const F=fig[i],ich=!j,links0=PO[j][0]<0;let z={x:PO[j][0],y:0,z:PO[j][1],vx:0,boden:1,dir:1,schau:links0?.55:Math.PI-.55};if(k==1&&ich){z.schau=.12;if(!jub){z.modus='hammer';z.u=B.u}}else if(ich&&B.wurf>0){z.modus='wurf';z.u=1-B.wurf/.46}if(jub){z.modus=i==1?'tanz':i==2?'cheer':'jubel';z.schau=Math.PI/2}else if(!ich)z.pom=1;if(k==2&&ich&&!P.jubel){z.modus='angel';z.u=klemm((3.7-B.hak.position.y)/2,0,1);z.schau=.38}if(vorn&&ich){z.x=B.wx;z.z=3.3;if(!P.jubel){z.schau=-Math.PI/2;if(B.wurf>0){z.modus='wurf';z.u=1-B.wurf/.46}else if(jub)z.modus='jubel';else if(Math.abs(B.wv)>1.2)z.vx=3}}pose(F,z,dt,t+j*.37);F.g.scale.setScalar(F.gr*(vorn&&ich?1.02:1.22));F.g.visible=true});
 hund.g.visible=cam.aspect>1.2;hund.g.position.set(k==1?-4:k==4?2.75:3.25,0,k==1?1.4:k==4?2.4:3.1);hund.g.rotation.set(0,Math.PI*(k==1?1.2:.86),0);KO.hundZug(hund,{sitz:!jub,froh:jub},dt,t);
 if(k==0){for(const d of B.dosen){const p=d.b.position;d.g.position.set(p.x/100,-p.y/100-(d.b.bounds?0:0),d.z);d.g.rotation.set(d.vz?t*7:0,0,-d.b.angle);d.g.visible=d.g.position.y>-1.7}}
 if(k==2){for(const e of B.enten){const g=e.g;if(e.h==1){g.position.set(B.hak.position.x+.2,B.hak.position.y-.95,B.hak.position.z);g.rotation.set(0,.2,Math.sin(t*7)*.12);continue}if(e.h==2)continue;const x=Math.cos(e.a)*2.85,z=-.75+Math.sin(e.a)*1.06;g.position.set(x,1.2+Math.sin(t*3+e.a*3)*.025,z);g.rotation.set(0,Math.atan2(-Math.cos(e.a)*1.06,-Math.sin(e.a)*2.85)*-1+Math.PI+ (0),Math.sin(t*3+e.a*5)*.05);g.rotation.y=Math.atan2(Math.cos(e.a)*1.06,Math.sin(e.a)*2.85)+0}
  const H=B.hak.position,sp2={x:H.x*.8-.5,y:3.95,z:H.z*.6+1.1},F=fig[wer],da=!P.jubel;B.rute.visible=B.leine.visible=B.hak.visible=da;
  // Die Angel sitzt in der rechten Hand und bewegt sich mit ihr
  F.g.updateMatrixWorld(true);const ha=F.A[1][1].localToWorld(pz.set(0,-.27,-.03)),rx=sp2.x-ha.x,ry=sp2.y-ha.y,rz=sp2.z-ha.z,rl=Math.hypot(rx,ry,rz)||1;stab(B.rute,ha.x-rx/rl*.32,ha.y-ry/rl*.32,ha.z-rz/rl*.32,sp2.x,sp2.y,sp2.z);stab(B.leine,sp2.x,sp2.y,sp2.z,H.x,H.y+.3,H.z);if(!B.zu){H.x=lerp(H.x,zeichen.x,1-Math.exp(-dt*9));H.z=lerp(H.z,zeichen.y,1-Math.exp(-dt*9));H.y=lerp(H.y,2.5+Math.sin(t*2)*.05,1-Math.exp(-dt*5))}B.kr.position.set(zeichen.x,1.3,zeichen.y);B.kr.visible=ph=='race'}
 else if(B.kr){B.kr.position.set(zeichen.x,zeichen.y,B.z+.62);B.kr.visible=ph=='race';B.kr.scale.setScalar(fing!=null?1.18:1)}
 if(k==3)for(const b of B.bal)if(!b.weg)b.g.position.set(b.x+Math.sin(B.t*(.55+b.j*.16)+b.j*2.1)*(.36+B.runde*.08),b.y+Math.sin(B.t*1.7+b.x*2)*.05,B.z+.42);
 if(k==1){const m=$('kbm');m.style.left=50+B.za*50+'%'}
 if(k==4){const x=B.kx+Math.sin(B.sw)*(5-B.ky),y=5-(5-B.ky)*Math.cos(B.sw);B.wag.position.x=B.kx;stab(B.seil,B.kx,4.98,-.12,x,y+.25,-.12);B.arm.position.set(x,y,-.12);B.arm.rotation.z=B.sw;B.fin.forEach(q=>q.rotation.z=B.auf*.75-.1);if(B.halt){B.halt.q.position.set(x+B.halt.dx,y+B.halt.dy,-.12);B.halt.q.rotation.z=B.sw*.8}}
 const wd=Math.max(1,1.72/cam.aspect),en=k==1;kamera(0,en?3.3:k==2?3.25:k==4?2.75:3.32,(en?20.3:k==4?16.2:15)*wd,dt);if(k==2){cam.position.y+=2.6;cam.lookAt(cxx,cyy-.35,0)}};
const stab=(m,x,y,z,a,b,c)=>{const d=new T.Vector3(a-x,b-y,c-z),l=d.length()||.01;m.position.set((x+a)/2,(y+b)/2,(z+c)/2);m.scale.y=l;m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.multiplyScalar(1/l))};
// ---------- Knöpfe und Tafeln
const TURBO='<path d="M13 1 4 14h6l-2 9 11-14h-7z"/>',SPRUNG='<path d="M12 3l9 10h-5.500v8h-7v-8H3z"/>';
const HAMMER='<path d="M3 4h12l3 2v4l-3 2H3z"/><path d="M8 12h4v11H8z"/>',GREIF='<path d="M10.500 0h3v7h-3z"/><path d="M5 9h14v3H5z"/><path d="M6 11c-3 4-2 8 2 11M18 11c3 4 2 8-2 11" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>';
const knoepfe=()=>{const bu=LV.art=='bude'?B.k:-1;const ba=LV.art=='bahn';$('kl').hidden=$('kr').hidden=ba||bu>=0&&bu!=4;$('kt').hidden=bu>=0;$('ks').hidden=ba||bu>=0&&bu!=4;$('zone').hidden=bu>=0&&bu!=4;$('spiel').classList.remove('blass');$('kb').hidden=bu!=1;$('spiel').classList.remove('ruhe');$('hl').classList.toggle('dunkel',LV.art=='scooter');$('kt').querySelector('svg').innerHTML=WER[wer].i;$('kt').setAttribute('aria-label',WER[wer].k);$('ks').querySelector('svg').innerHTML=bu==1?HAMMER:bu==4?GREIF:LV.art=='scooter'?TURBO:SPRUNG;$('ks').setAttribute('aria-label',bu==1?'Zuschlagen':bu==4?'Greifen':LV.art=='scooter'?'Turbo':'Springen');$('weg').hidden=LV.art=='scooter'||bu>=0};
const HAMMER0='<path d="M3 4h12l3 2v4l-3 2H3z"/><path d="M8 12h4v11H8z"/>',GREIF0='<path d="M10.500 0h3v7h-3z"/><path d="M5 9h14v3H5z"/><path d="M6 11c-3 4-2 8 2 11M18 11c3 4 2 8-2 11" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',STERN='<path d="M12 1.500l3 6.800 7.400.8-5.500 5 1.500 7.300L12 17.700l-6.400 3.700 1.500-7.300-5.500-5 7.400-.8z"/>';
const LI=['<path d="M2 9l2-6h16l2 6z"/><path d="M4 10v11h16V10z" opacity=".75"/>','<path d="M1 19C5 19 5 6 10 6s4 13 8 13h5" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/>','<ellipse cx="12" cy="10" rx="7.500" ry="9"/><path d="M8 21h8" stroke="currentColor" stroke-width="3.200" stroke-linecap="round"/>','<path d="M2 15c0-5 4-7 10-7s10 2 10 7v3H2z"/><path d="M15 8V1" stroke="currentColor" stroke-width="2.800" stroke-linecap="round"/>'];
LI.push('<path d="M9 2h6v6H9zM5 9h6v6H5zM13 9h6v6h-6zM1 16h6v6H1zM9 16h6v6H9zM17 16h6v6h-6z"/>',HAMMER0,'<path d="M3 14c0 5 4 7 9 7s9-3 9-8l-4 1c-3 1-5-1-5-3a4.500 4.500 0 1 0-8-2l-3 1 3 1.500z"/>','<path d="M12 1c5 0 8 4 8 8s-4 8-7 9h-2c-3-1-7-5-7-9s3-8 8-8z"/><path d="M12 18c-2 2 2 3 0 5" fill="none" stroke="currentColor" stroke-width="2.400"/>',GREIF0);
let wl=klemm(merk.l|0,0,8);
const SI=['Budenstraße','Achterbahn','Spiegel&shy;kabinett','Autoscooter','Dosen&shy;werfen','Hau den Lukas','Enten&shy;angeln','Pfeile werfen','Greif&shy;automat'];
const kacheln=()=>{const ki=wl>3;$('rj').setAttribute('aria-selected',!ki);$('rk').setAttribute('aria-selected',ki);$('wahl').className=ki?'drei':'';$('wahl').innerHTML=TH.map((l,i)=>i>3!=ki?'':`<button id="lv${i+1}" data-i="${i}" aria-pressed="${i==wl}" style="background:linear-gradient(${l.c[0]},${l.c[1]})"><svg viewBox="0 0 24 24" fill="currentColor">${LI[i]}</svg><span>${SI[i]}</span>${i<4?merk['g'+i]?'<i title="geschafft"></i>':'':merk['s'+(i-4)]?`<em aria-label="${merk['s'+(i-4)]} Sterne">${`<svg viewBox="0 0 24 24">${STERN}</svg>`.repeat(merk['s'+(i-4)])}</em>`:''}</button>`).join('');
 [0,1,2].forEach(i=>{const b=$('wer'+i);b.setAttribute('aria-pressed',i==wer)})};
$('rj').onclick=()=>{if(wl>3)wl=klemm(merk.lj|0,0,3);kacheln();pling(660,.1,.1)};$('rk').onclick=()=>{if(wl<4){merk.lj=wl;wl=klemm(merk.lk||4,4,8)}kacheln();pling(660,.1,.1)};
$('wahl').onclick=e=>{const b=e.target.closest('button');if(!b)return;wl=+b.dataset.i;merk.l=wl;merk[wl>3?'lk':'lj']=wl;merke();kacheln();pling(660,.1,.1)};
for(let i=0;i<3;i++){const b=$('wer'+i);b.innerHTML=`<b>${WER[i].n}</b><span>${WER[i].k}: ${WER[i].t}</span>`;b.onclick=()=>{wer=i;merk.w=i;merke();kacheln();auftritt=1.5;if(sq)sq.n='';sag('wahl')}}
let auftritt=0;
const zurWahl=()=>{jagdWeiter=0;ph='wahl';$('cover').hidden=$('ziel').hidden=$('halt').hidden=$('spiel').hidden=true;$('pause').hidden=true;$('start').hidden=false;$('ruf').textContent='';ruft=0;ladeLevel(0);neu(1);for(const m of M)if(m.x<16){m.weg=1;m.g.visible=false}for(const e of E)if(e.x<22){e.tot=9;e.g.visible=false;e.x=-200}kacheln();nn=0;snap=true};
const beginne=()=>{audio();if(matchMedia('(pointer:coarse)').matches&&!document.fullscreenElement)voll();$('lade').hidden=false;$('start').hidden=$('ziel').hidden=$('halt').hidden=true;requestAnimationFrame(()=>setTimeout(()=>{ladeLevel(wl);neu(1);nn=0;los();knoepfe();$('spiel').hidden=false;$('pause').hidden=false;$('lade').hidden=true;ph='race';snap=true;if(HDR)r.setRenderTarget(Z.s);r.compile(s,cam);r.setRenderTarget(null);ruf(LV.vor,2.6);if(LV.art!='bude')wuff()},30))};
const ende=()=>{ph='ziel';$('spiel').hidden=$('pause').hidden=true;$('zs').hidden=LV.art!='bude';$('kirmes').hidden=lvi>2;if(LV.art=='bude'){const n=B.sterne;$('zs').innerHTML=[0,1,2].map(i=>`<svg viewBox="0 0 24 24" class="${i<n?'an':''}">${STERN}</svg>`).join('');$('zs').setAttribute('aria-label',n+' von 3 Sternen');$('zt').textContent=['Knapp daneben!','Gut gemacht!','Richtig stark!','Kirmes-Champion!'][n];$('zp').textContent=`${B.K.m}: ${B.pkt}. ${n<3?`Für ${n+1} ${n?'Sterne':'Stern'} braucht ihr ${B.K.st[n]}.`:'Mehr Sterne gibt es nicht!'}`;$('weiter').textContent=jagdWeiter?'Weiter zur Jagd!':'Nächstes Spiel!';$('ziel').hidden=false;return}const sc=LV.art=='scooter',mi=zeit/60|0,se=String(zeit%60|0).padStart(2,'0');$('zt').textContent=LV.nach;$('zp').textContent=sc?`Gunner ist wieder bei euch! Eure Zeit im Autoscooter: ${mi}:${se} Minuten.`:`${muenzen} Münzen und ${leckerli} von 3 Leckerlis für Gunner. ${sc?'':`Weiter zum ${lvi==0?'nächsten Halt: Achterbahn':lvi==1?'Spiegelkabinett':'Autoscooter'}!`}`;$('weiter').textContent=sc?'Von vorn!':'Hinterher!';$('ziel').hidden=false};
const pause=()=>{if(ph=='pause'){ph=vorPause;$('halt').hidden=true;$('spiel').hidden=false}else if(ph=='race'){vorPause=ph;ph='pause';$('halt').hidden=false;$('spiel').hidden=true;$('ruf').textContent='';ruft=0;los()}};
$('pause').onclick=pause;$('fort').onclick=pause;$('raus').onclick=$('menue').onclick=zurWahl;$('nochmal').onclick=$('noch').onclick=$('los').onclick=beginne;
$('weiter').onclick=()=>{if(lvi>3){if(jagdWeiter){wl=jagdWeiter;jagdWeiter=0}else wl=lvi<8?lvi+1:4;merk.l=wl;merke();return beginne()}wl=(lvi+1)%4;merk.l=wl;merke();if(wl)beginne();else zurWahl()};
// Zwischen zwei Stationen der Jagd kann man kurz an eine Bude gehen
let jagdWeiter=0;$('kirmes').onclick=()=>{jagdWeiter=lvi+1;wl=4+(lvi*2+wer)%5;beginne()};
$('spielen').onclick=()=>{audio();if(matchMedia('(pointer:coarse)').matches)voll();zurWahl();[0,4,7,12,16].forEach((n,i)=>pling(784*2**(n/12),.25,.1,i*.09,'sine'))};

// ---------- Bild
// Zwei echte Lampen wandern zu den nächsten Buden, Kronleuchtern oder Masten
const LP=[0,1].map(()=>{const p=new T.PointLight('#ffb765',0,19,1.6);p.v=0;s.add(p);return p});
const lampen=(x,dt)=>{const L=LICHT[Math.min(lvi,4)],q=L.in?1.5:L.na?(ph=='race'?1.9:.55):.7;const N=LU.length>2?[...LU].sort((a,b)=>Math.abs(a.x-x)-Math.abs(b.x-x)).slice(0,2):LU;LP.forEach((p,i)=>{const l=N[i];if(!l){p.intensity=0;return}if(p.l!=l&&!N.includes(p.l)){p.l=N.find(n=>!LP.some(o=>o.l==n))||l;p.v=0;p.position.set(p.l.x,p.l.y,p.l.z)}p.v=Math.min(1,p.v+dt*2);p.intensity=q*p.v})};
let cxx=0,cyy=0,czz=22,kaw=0;const vv=new T.Vector3;
const blinkt=()=>P.inv>0&&!stark()&&Math.sin(uhr*38)>.35;
const zeigLauf=(dt,t)=>{
 const L=fig[wer],mo=P.jubel?'jubel':P.salto>0?'salto':P.tanz>0&&P.boden?'tanz':P.cheer>0?'cheer':null;
 pose(L,{x:P.x,y:P.y+wo(P.x),vx:P.vx,vy:P.vy,boden:P.boden,dir:P.tanz>0?-P.dir:P.dir,modus:mo,salto:1-P.salto/.62,schau:P.jubel?1.4:null},dt,t);L.g.visible=!P.weg&&!blinkt();
 for(const f of FO){pose(f.F,{x:f.x,y:f.y+wo(f.x),z:-.9-.5*f.j,vx:f.vx,vy:f.vy,boden:f.b,dir:f.d,modus:P.jubel?'jubel':f.m||(P.tanz>0&&f.b?'tanz':null),salto:f.u,schau:P.jubel?1.4+f.j*.1:null},dt,t+f.j*.2);f.F.g.visible=!blinkt()}
 hund.g.visible=!HS.weg&&Math.abs(HS.x-cxx)<22;if(hund.g.visible){hund.g.position.set(HS.x,HS.y+wo(HS.x),.35);const zy=HS.ph=='sitz'?Math.PI*.72:-Math.PI/2-.15;{const st=HS.luft?0:(wegH(HS.x+.3)-wegH(HS.x-.3))/.6+woS(HS.x);hund.g.rotation.order='YXZ';hund.g.rotation.set(lerp(hund.g.rotation.x,HS.ph=='sitz'?0:Math.atan(st)*.9,1-Math.exp(-dt*14)),lerp(hund.g.rotation.y,zy,1-Math.exp(-dt*12)),0)}KO.hundZug(hund,{v:HS.v,sitz:HS.ph=='sitz',luft:HS.luft,bell:HS.bell},dt,t)}
 for(const e of E){const nahe=Math.abs(e.x-cam.position.x)<28;e.g.visible=nahe&&e.x>-90;if(!nahe)continue;const tz=e.tanz>0&&!e.tot;e.g.position.set(e.x,e.y+(e.x>-90?wo(e.x):0)+(e.art=='ball'?.6:0)+(tz&&!e.klotz?Math.abs(Math.sin(t*8+e.x))*.35:0),0);if(e.tot){e.g.rotation.z+=dt*9;if(e.tot>1.6)e.g.visible=false;continue}
  if(tz){e.g.rotation.y+=dt*6;e.g.rotation.z=Math.sin(t*8)*.25;continue}else if(e.klotz)e.g.rotation.set(0,0,0);
  if(e.dreher)e.dreher.rotation.x=t*7;if(e.art=='ball')e.g.rotation.z=-e.x/.6;else if(!e.klotz){e.g.rotation.y=lerp(e.g.rotation.y,e.dir<0?-.35:Math.PI+.35-(e.stachel||e.flug||e.seite?0:Math.PI+.05),1-Math.exp(-dt*9));if(e.hopp){const q=e.y>e.y0?1.18:1-Math.max(0,e.t-.85)*.9;e.g.scale.set(1/Math.sqrt(q),q,1/Math.sqrt(q))}else e.g.rotation.z=Math.sin(t*9+e.x)*.05;if(e.fl)e.fl.forEach((f,i)=>f.rotation.x=(i?1:-1)*(.3+Math.sin(t*60)*.5))}}
 for(const S of SP)if(S.typ==2){S.se.position.y=S.h+3.3+(S.zu?Math.sin(t*3)*.08:-.5);if(S.pop>0){S.pop-=dt;S.g.scale.setScalar(1+Math.sin(S.pop*20)*S.pop*.5)}}
 // Spiegelbilder
 for(let i=0;i<3;i++){const F=fig[i],b=bild[i],x=F.g.position.x,y=F.g.position.y;let q=null;if(i==wer&&LV.innen&&F.g.visible)for(const m of SPG)if(Math.abs(m.x-x)<m.b+1.3&&y-m.h<3.4&&y>m.h-.75){q=m;break}b.g.visible=!!q;if(q){const [a,c]=q.z;b.mit();b.g.rotation.copy(F.g.rotation);b.g.scale.set(F.gr*a,F.gr*c,F.gr*Math.min(1.2,a));b.g.position.set(q.x+(x-q.x)*1.05-.25,c<0?q.y+3.2-(y-q.h):q.y+(y-q.h)*Math.min(1,c),q.tz-i*.25)}}
 let zx=P.x+P.dir*1.7+P.vx*.12,zy=Math.max(ph=='aus'?cyy:P.boden||P.y<cyy-3.2||P.y>cyy+.6?P.y+2.35:cyy-wo(cxx)*.8,2.25);if(P.jubel)zx=P.x+1;kamera(zx,zy+wo(cxx)*.8,DIST*.93,dt,P.vy<-13?9:3.6);
 $('weg').lastElementChild.style.left=klemm((P.x-start0)/(ZIEL-start0)*100,0,100)+'%'};
const kamera=(zx,zy,zz,dt,ky=3.6)=>{const q=snap?1:1-Math.exp(-dt*4.2);cxx=lerp(cxx,zx,q);cyy=lerp(cyy,zy,snap?1:1-Math.exp(-dt*ky));czz=lerp(czz,zz,snap?1:1-Math.exp(-dt*3));snap=false;let wy=0;if(wackel>0){wackel-=dt;if(!ruhig)wy=Math.sin(wackel*70)*wackel*.4}cam.position.set(cxx,cyy+.9*czz/22+wy,czz);cam.lookAt(cxx,cyy+wy*.5,0);sonne(cxx,cyy-1,-1);lampen(cxx,dt)};
const sachen=t=>{for(const m of M){if(m.weg||m.art=='fahne')continue;const a=Math.abs(m.x-cam.position.x)<24;m.g.visible=a;if(!a){if(m.art!='muenze')m.g.position.set(m.x,m.y+wo(m.x),m.z||0);continue}m.g.rotation.y=t*2.6+m.x*.3;m.g.position.set(m.x,m.y+wo(m.x)+(m.art=='muenze'?0:Math.sin(t*4)*.06),m.z||0)}for(const m of M)if(m.art=='fahne'&&m.an)m.f.position.y=lerp(m.f.position.y,2.7,.1)};
const zeigBahn=(dt,t)=>{const B=BN,o={},f3=reihenfolge(),jub=ph=='fertig',an=blinktB();
 const setz=(g,q,H,dr)=>{bahnPunkt(q,o);const n=.16+H;g.position.set(o.x-Math.sin(o.a)*n,o.y+Math.cos(o.a)*n,o.z);g.rotation.set(0,0,o.a+dr);return o};
 let kopfx=0,kopfy=0;for(let i=0;i<3;i++){const q=Q.s-i*2.25,g=B.zug[i],H=i?B.rec[RI(q)]:Q.H,dr=(i?B.dreh[RI(q)]:Q.salto>0?sanft(1-Q.salto/.95):0)*-TAU;setz(g,q,i&&Q.sturz>0?Q.H*(1-i*.2):H,Q.sturz>0?-.5:dr);g.visible=!an;if(!i){kopfx=o.x;kopfy=o.y;Q.pa=o.a}
  const F=fig[f3[i]],hoch=o.a<-.25||H>.4||jub||Q.disco>0||Q.cheer>0;pose(F,{frei:1,modus:'sitz',hoch,kd:-.75,nei:klemm(-o.a*.15,-.15,.15),pom:Q.cheer>0},dt,t+i*.3);if(Q.disco>0)F.kopf.rotation.z=Math.sin(t*9+i)*.25;F.g.visible=!an;
  const c=Math.cos(g.rotation.z),d=Math.sin(g.rotation.z),u=-.02,w=-.1;F.g.position.set(g.position.x+c*w-d*u,g.position.y+d*w+c*u,g.position.z);F.g.quaternion.setFromAxisAngle(vv.set(0,0,1),g.rotation.z).multiply(qh.setFromAxisAngle(vv.set(0,1,0),-Math.PI/2))}
 {const q=Math.min(B.L-2,Q.s+9.5+Math.sin(uhr*.7)*1.2);let H=0;for(const c of [...B.lu.map(l=>(l.a+l.b)/2),...B.ob.map(o=>o.s)])H=Math.max(H,1.7*(1-((q-c)/4)**2));setz(B.hw,q,Math.max(0,H),0);hund.g.visible=true;hund.g.position.copy(B.hw.position);hund.g.position.x-=Math.sin(o.a)*.3;hund.g.position.y+=Math.cos(o.a)*.3;hund.g.quaternion.copy(B.hw.quaternion).multiply(qh.setFromAxisAngle(vv.set(0,1,0),-Math.PI/2-.35));KO.hundZug(hund,{sitz:1,wind:klemm(Q.v/12,0,1)*(1+Math.sin(t*22)*.18)},dt,t)}
 for(const o2 of B.ob)if(!o2.weg){if(o2.d)o2.d.rotation.x=t*7;const tz=Q.disco>0&&Math.abs(o2.s-Q.s)<30;o2.g.rotation.z=tz?Math.sin(t*9+o2.s)*.3:0;o2.g.position.y=o2.y0+(tz?Math.abs(Math.sin(t*9))*.3:0)}
 const hh=Math.abs(Q.pa)>1.1?cyy:kopfy+Math.min(1.2,Math.max(0,Q.H)*.3)+2.1;kamera(kopfx+2.6,Math.max(hh,2.3),DIST*1.17,dt,3.4);
 $('weg').lastElementChild.style.left=klemm(Q.s/B.L*100,0,100)+'%'};
const qh=new T.Quaternion,blinktB=()=>Q.inv>0&&Q.sturz<=0&&Math.sin(uhr*38)>.35;
const zeigScoot=(dt,t)=>{const A=AR,I=A.ich;
 if(ph=='fertig'||ph=='ziel'){// Schlussbild: alle drei und der Hund
  linse(34);for(const c of A.autos)c.g.visible=c.art=='bot';A.autos.forEach((c,i)=>{if(c.art=='bot'){c.g.position.set((i-5)*7,0,-7);c.g.rotation.y=Math.PI}});A.pfeil.visible=false;const br=cam.aspect>1.15&&ph=='ziel'?3.7:0,ab=br?1.3:1.65;
  [0,1,2].forEach(i=>{pose(fig[i],{x:br+(i-1)*ab,y:0,z:i==1?-.7:0,vx:0,boden:1,modus:i==2?'cheer':i==1?'tanz':'jubel',schau:Math.PI/2,dir:1},dt,t+i*.4);fig[i].g.visible=true});
  hund.g.visible=true;hund.g.position.set(br+Math.sin(t*1.1)*.35,0,1.35);hund.g.rotation.set(0,Math.PI+Math.sin(t*2)*.4,0);KO.hundZug(hund,{froh:1},dt,t);
  cam.position.lerp(vv.set(0,1.9,9.2),snap?1:1-Math.exp(-dt*2.5));cam.lookAt(cam.position.x,1.25,0);snap=false;sonne(0,0,0);lampen(0,dt);return}
 const wa=Math.exp(-dt*5);kaw+=winkel(I.a-kaw)*(1-wa);if(snap)kaw=I.a;
 for(const c of A.autos){const spin=c==I&&P.salto>0?sanft(1-P.salto/.9)*TAU*2:0,h=P.tanz>0&&c!=I?Math.abs(Math.sin(t*8+c.t))*.22:0;c.g.position.set(c.x,h,c.z);c.g.rotation.set(0,-c.a-Math.PI/2-spin,Math.sin(t*8+c.t)*(P.tanz>0?.09:0)-c.lenk*.05);
  if(c.F){const F=c.F;pose(F,{frei:1,modus:'sitz',lenk:c.lenk,hoch:P.cheer>0||P.tanz>0,pom:P.cheer>0,kd:c==I?0:0},dt,t+c.t);F.g.visible=true;F.g.position.set(c.x-Math.cos(c.a)*.22,.5+h,c.z-Math.sin(c.a)*.22);F.g.rotation.set(0,-c.a-Math.PI/2-spin,0)}
  if(c==A.hund){hund.g.visible=true;hund.g.position.set(c.x-Math.cos(c.a)*.05,.52+h,c.z-Math.sin(c.a)*.05);hund.g.rotation.set(0,-c.a-Math.PI/2,0);KO.hundZug(hund,{sitz:1,wind:klemm(c.v/9,0,1),bell:c.ko},dt,t)}}
 const H=A.hund,d=Math.hypot(H.x-I.x,H.z-I.z);A.pfeil.visible=true;A.pfeil.position.set(H.x,3.3+Math.sin(t*5)*.22,H.z);A.pfeil.rotation.y=t*3;
 let wy=0;if(wackel>0){wackel-=dt;if(!ruhig)wy=Math.sin(wackel*70)*wackel*.5}vv.set(I.x-Math.cos(kaw)*7.4,4.9+wy,I.z-Math.sin(kaw)*7.4);cam.position.lerp(vv,snap?1:1-Math.exp(-dt*7));snap=false;cam.lookAt(I.x+Math.cos(kaw)*3.4,1.1,I.z+Math.sin(kaw)*3.4);
 // Pfeil am Rand, wenn der Hund nicht im Bild ist
 const w=winkel(Math.atan2(H.z-I.z,H.x-I.x)-kaw),e=$('wo');e.hidden=Math.abs(w)<.62;if(!e.hidden){const re=w>0;e.style.left=re?'':'16px';e.style.right=re?'16px':'';e.style.transform=`scaleX(${re?1:-1})`}
 sonne(I.x+Math.cos(kaw)*6,0,I.z+Math.sin(kaw)*6);lampen(I.x,dt)};
// Auswahl: „Wer bist du von den dreien?“
const BUHNE=[-3.15,-.95,1.25];
const zeigWahl=(dt,t)=>{const br=cam.aspect>1.15;if(auftritt>0)auftritt-=dt;const zz=br?DIST*.56:DIST*.78;
 fig.forEach((F,i)=>{const an=i==wer,m=an&&auftritt>0?['salto','tanz','cheer'][i]:an&&i==1&&t%7>4.5?'tanz':null,u=1-auftritt/1.5,sp=m=='salto'?Math.sin(klemm(u*1.5,0,1)*Math.PI)*1.3:m=='cheer'?Math.abs(Math.sin(u*Math.PI*2))*.8:0;pose(F,{x:start0+BUHNE[i],y:sp,z:an?.5:-.1,vx:0,boden:sp<.05,modus:m,salto:klemm(u*1.5,0,1),schau:Math.PI/2+(an?0:.12*(wer-i)),winkt:!an&&t%5<1.4&&(t/5|0)%3==i,pom:i==2,dir:1},dt,t);F.g.scale.setScalar(F.gr*1.2);F.g.visible=true});
 hund.g.visible=br;hund.g.position.set(start0-2.05,0,1.25);hund.g.rotation.set(0,Math.PI*.86,0);KO.hundZug(hund,{sitz:1},dt,t);
 const zx=start0+(br?.95:-.95),zy=br?1.02:.2;kamera(zx,zy,zz,dt);
 [0,1,2].forEach(i=>{vv.set(start0+BUHNE[i],0,0).project(cam);const b=$('wer'+i);b.style.left=(vv.x+1)*50+'%'});vv.set(start0+BUHNE[1],0,0).project(cam);const a=vv.x;vv.set(start0+BUHNE[0],0,0).project(cam);const w=(a-vv.x)*50;for(let i=0;i<3;i++)$('wer'+i).style.width=w-1.2+'%'};
const zeigCover=(dt,t)=>{const br=cam.aspect>1.15,f3=[0,1,2];P.x=start0;fig.forEach((F,i)=>{pose(F,{x:start0+[1.35,0,-1.3][i]*1.08+(br?.55:0),y:0,z:[.5,-.2,.1][i],vx:5.4,boden:1,dir:1},dt,t+i*.35);F.g.visible=true});
 hund.g.visible=true;hund.g.position.set(start0+(br?3.75:2.9),0,.3);hund.g.rotation.set(0,-Math.PI/2-.35,0);KO.hundZug(hund,{v:8},dt,t);kamera(start0-(br?1.5:-.7),br?1.45:.2,DIST*(br?.64:.8),dt)};
const zeig=(dt,t)=>{
 if(ph!='wahl'&&LV.art!='bude')for(const F of fig)F.g.scale.setScalar(F.gr);
 if(ph=='cover')zeigCover(dt,t);else if(ph=='wahl')zeigWahl(dt,t);else if(ph!='pause'){LV.art=='lauf'?zeigLauf(dt,t):LV.art=='bahn'?zeigBahn(dt,t):LV.art=='bude'?zeigBude(dt,t):zeigScoot(dt,t)}
 if(ph!='race'||LV.art!='scooter')$('wo').hidden=true;
 if(LV.art!='lauf'||ph=='wahl'||ph=='cover')for(const b of bild)b.g.visible=false;
 sachen(t);if(ph!='pause')for(const a of anim)a(t,dt);himmel.position.copy(cam.position);HU.zeit.value=t;
 if(ph=='race'&&zeit>3.2)$('spiel').classList.add('blass');$('stage').classList.toggle('spielt',ph=='race'||ph=='aus'||ph=='fertig');
 if(ph=='race'){const k=$('kt');k.style.setProperty('--c',1-cool/coolM);k.classList.toggle('kalt',cool>0);k.classList.toggle('ruft',!!blink&&LV.art=='lauf')}
 if(ruft>0&&ph!='pause'&&(ruft-=dt)<=0)$('ruf').textContent='';
 teilZug(dt);musik()};
// ---------- Start
ladeLevel(0);neu(1);M.forEach(m=>{if(m.x<12){m.weg=1;m.g.visible=false}});
let last=0,rest=0,slow=0,fr=0;const FX=1/120;
const tick=(dt,t)=>{rest+=dt;while(rest>=FX){rest-=FX;step(FX)}zeig(dt,t)};
// Wird es zu langsam, erst feiner Druck, dann Verschattung, dann Kantenglättung und zuletzt die Schatten zurücknehmen
const langsamer=()=>{if(dpr>1.15)dpr=Math.max(1.1,dpr*.82);else if(stufe>2)stufe=2;else if(dpr>.95)dpr=.9;else if(stufe>1)stufe=1;else if(sun.castShadow)return void(sun.castShadow=false);else if(dpr>.7)dpr=.7;else return;size()};
const bildLauf=t=>{const d=(t-last)/1000,dt=Math.min(.06,Math.max(0,d));last=t;tick(dt,t/1000);malen();if(ph=='race'&&d<.5){fr++;slow+=d;if(fr==60){if(slow/60>.026)langsamer();fr=slow=0}}};
r.setAnimationLoop(bildLauf);
document.addEventListener('visibilitychange',()=>{if(ac)document.hidden?ac.suspend():ac.resume();if(document.hidden&&ph=='race')pause();los()});
setTimeout(()=>$('melo').classList.add('weg'),ruhig?900:2100);
window.claude?.hot?.snapshot?.(()=>({w:wer,l:wl}));
}}

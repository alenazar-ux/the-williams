// Figuren: Köpfe, Körper, Hund. Blickrichtung ist immer -z.
// KOEPFE beschreibt jedes Gesicht einzeln; hier lassen sich die drei angleichen.
const KOEPFE={
 // Alle drei nach ihren 3D-Modellen, im Comic-Stil
 // Logan: große Augen, schmales Kinn, feine Nase, geschlossener Mund, riesiger Lockenkopf
 logan:{haut:'#8f5230',breit:.472,hoch:.505,schmal:.13,backe:.055,kinn:.045,auge:.121,augX:.19,augY:.04,lid:.5,blick:.03,iris:'#43200e',braue:.0165,brauH:.168,brauB:.012,brauS:[0,.012],nase:.96,nasY:-.142,mund:'zu',munY:-.268,mw:.138,mh:.05,schief:.012,laecheln:.05,lippe:.0185,haar:'wild',ohrY:-.09,ohr:1.12},
 // Braiden: breite Stirn, weit auseinanderstehende Augen, runde breite Nase, volle Lippen, kurze dichte Locken
 braiden:{haut:'#86492a',breit:.452,hoch:.535,schmal:-.04,backe:.07,kinn:.045,auge:.096,augX:.188,augY:-.005,lid:.66,blick:.035,iris:'#38190a',braue:.0115,brauH:.15,brauB:.016,brauS:[0,0],nase:1.36,nasY:-.178,mund:'zu',munY:-.318,mw:.15,mh:.05,schief:.004,lippe:.0175,haar:'kurz',ohrY:-.15,ohr:1.28},
 // Nilah: schmales Gesicht, hohe runde Stirn, lachende Augen, breites Strahlen, große Lockenkugel am Hinterkopf
 nilah:{haut:'#8f5230',breit:.438,hoch:.54,schmal:.1,backe:.075,kinn:.03,auge:.108,augX:.186,augY:-.005,lid:.66,ulid:.5,blick:.03,iris:'#4a2411',braue:.0115,brauH:.165,brauB:.03,brauS:[0,0],nase:1.16,nasY:-.182,mund:'strahlen',munY:-.272,mw:.158,mh:.088,schief:0,lippe:.0125,lippU:1.65,haar:'puff',wimper:1,ohrY:-.12,ohr:1.1}
};
function Figuren(T){
const V=(x,y,z)=>new T.Vector3(x,y,z);
// Farben der Figuren etwas anheben, damit sie im tiefen Licht freundlich bleiben
const hell=(c,k=.2)=>{const q=new T.Color(c);return q.lerp(q.clone().convertLinearToSRGB(),k)};
const mat=(c,o={})=>{const m=new T.MeshStandardMaterial({color:typeof c=='string'?hell(c):c,roughness:.75,...o});m.envMapIntensity=1+(o.envMapIntensity??.1)*.45;return m};
// Alles mit gleichem Material zu einem Netz zusammenfassen: läuft am Handy flüssiger
const back=(g,ohne=[])=>{g.updateMatrixWorld(true);const inv=g.matrixWorld.clone().invert(),by=new Map,out=new T.Group();
 const geh=q=>{for(const c of q.children){if(ohne.includes(c))continue;if(c.isInstancedMesh){const k=c.clone();k.applyMatrix4(inv.clone().multiply(q.matrixWorld));out.add(k);continue}
  if(c.isMesh){const e=(c.geometry.index?c.geometry.toNonIndexed():c.geometry.clone()).applyMatrix4(inv.clone().multiply(c.matrixWorld));if(!by.has(c.material))by.set(c.material,[]);by.get(c.material).push(e)}geh(c)}};geh(g);
 for(const [m,l] of by){const n=l.reduce((q,e)=>q+e.attributes.position.count,0),B=new T.BufferGeometry();
  for(const [k,z] of [['position',3],['normal',3],['uv',2],['color',3]]){if(k=='color'&&!m.vertexColors)continue;const A=new Float32Array(n*z);let o=0;for(const e of l){if(e.attributes[k])A.set(e.attributes[k].array,o);else if(k=='color')A.fill(1,o,o+e.attributes.position.count*3);o+=e.attributes.position.count*z}B.setAttribute(k,new T.BufferAttribute(A,z))}
  const q=new T.Mesh(B,m);q.castShadow=q.receiveShadow=true;out.add(q)}
 return out};
const tausch=(g,ohne=[])=>{const b=back(g,ohne);for(const c of [...g.children])if(!ohne.includes(c))g.remove(c);for(const c of [...b.children])g.add(c);return g};

// ---------- Kopf
const baueKopf=o=>{
 let seed=o.seed||7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
 const h=new T.Group(),add=(g,m,x=0,y=0,z=0)=>{const q=new T.Mesh(g,m);q.position.set(x,y,z);h.add(q);return q},ku=new T.SphereGeometry(1,28,20);
 const H=(m,x,y,z,a,b,c)=>{const q=add(ku,m,x,y,z);q.scale.set(a,b,c);return q};
 const hautC=hell(o.haut,.4),haut=mat('#fff',{vertexColors:true,roughness:.62,envMapIntensity:.15}),hautM=mat(hautC,{roughness:.62,envMapIntensity:.15}),
  naseM=mat(hautC.clone().lerp(new T.Color('#b4552f'),.22),{roughness:.55,envMapIntensity:.15}),dunkel=mat('#0c0705',{roughness:.45,envMapIntensity:.5}),weiss=mat('#fffdf8',{roughness:.25,envMapIntensity:.4}),
  irisM=mat(o.iris,{roughness:.2}),ringM=mat('#1c0d06',{roughness:.25}),schwarz=mat('#050303',{roughness:.12,envMapIntensity:.6}),glanz=new T.MeshBasicMaterial({color:'#fff',toneMapped:false}),
  lippM=mat(o.lippF||hautC.clone().lerp(new T.Color('#7a2f25'),.35),{roughness:.45}),mundM=mat('#5b1218',{roughness:.7}),zungeM=mat('#d8656b',{roughness:.5}),zahnM=mat('#fffaf0',{roughness:.3});
 // Schädel: Kugel mit Wangen, Kinn und schmalerem Kiefer
 const gs=(d,a,b,c,s)=>Math.exp(-((d.x-a)**2+(d.y-b)**2+(d.z-c)**2)/s);
 const form=d=>{const u=Math.max(0,Math.min(1,-d.y)),k=1-o.schmal*u*u*(3-2*u),w=o.backe*(gs(d,.56,-.36,-.74,.16)+gs(d,-.56,-.36,-.74,.16)),c=o.kinn*gs(d,0,-.86,-.5,.09),f=1+w+c-.035*gs(d,0,.05,-1,.12);
  return V(d.x*o.breit*k*f,d.y*o.hoch*f,d.z*.45*f)};
 const auf=(x,y,ab=0)=>{const d=V(x/o.breit,y/o.hoch,-1);for(let i=0;i<14;i++){const q=Math.max(.02,1-d.x*d.x-d.y*d.y);d.z=-Math.sqrt(q);const p=form(d);d.x+=(x-p.x)/o.breit*.9;d.y+=(y-p.y)/o.hoch*.9}const p=form(d);p.z-=ab;return p};
 {const g=new T.SphereGeometry(1,64,48),p=g.attributes.position,C=new Float32Array(p.count*3),c=new T.Color(),rot=new T.Color('#b8472e');for(let i=0;i<p.count;i++){const d=V(p.getX(i),p.getY(i),p.getZ(i)),q=form(d);p.setXYZ(i,q.x,q.y,q.z);c.copy(hautC).lerp(rot,Math.min(.42,.42*(gs(d,.6,-.3,-.72,.06)+gs(d,-.6,-.3,-.72,.06)))).toArray(C,i*3)}
  g.setAttribute('color',new T.BufferAttribute(C,3));g.computeVertexNormals();add(g,haut)}
 const klemmX=(x,g)=>Math.max(-g,Math.min(g,x)),strich=(P,r,m,n=24)=>add(new T.TubeGeometry(new T.CatmullRomCurve3(P),n,r,8),m);
 for(const x of [-1,1]){
  // Ohr
  {const s=o.ohr||1,y=o.ohrY??-.05;H(hautM,.985*o.breit*x,y,.03,.06*s,.105*s,.08*s);H(naseM,(.985*o.breit+.04*s)*x,y+.005,0,.025*s,.062*s,.045*s)}
  // Auge: Augapfel, Iris, Pupille, Glanzpunkte, Lid
  const R=o.auge,a=auf(o.augX*x,o.augY),e=new T.Group();e.position.set(a.x,a.y,a.z+R*.42);e.rotation.y=-.2*x;e.scale.set(.96,1.14,.78);h.add(e);
  const kap=(r,th,m,p=e)=>{const q=new T.Mesh(new T.SphereGeometry(r,26,12,0,6.2832,0,th).rotateX(-Math.PI/2),m);p.add(q);return q};
  const ball=new T.Mesh(new T.SphereGeometry(R,28,20),weiss);e.add(ball);const bl=new T.Group();bl.rotation.set(-.04,(.2+.05)*x-o.blick,0);e.add(bl);
  kap(R*1.008,.74,ringM,bl);kap(R*1.014,.66,irisM,bl);kap(R*1.02,.38,schwarz,bl);
  for(const [u,v,q] of [[-.32,.36,.2],[.26,-.3,.1]]){const p=new T.Mesh(ku,glanz);p.position.set(u*R,v*R,-Math.sqrt(1-u*u-v*v)*R*1.02);p.scale.set(q*R,q*R,q*R*.4);bl.add(p)}
  if(o.lid){const l=new T.Mesh(new T.SphereGeometry(R*1.06,28,14,0,6.2832,0,o.lid),hautM);l.rotation.x=-.42;e.add(l)}
  if(o.ulid){const l=new T.Mesh(new T.SphereGeometry(R*1.05,28,14,0,6.2832,0,o.ulid),hautM);l.rotation.x=Math.PI+.4;e.add(l)}
  // Wimpernkranz am oberen Augenrand
  const wa=o.wimper?2.5:2.2,wr=R*.95,ra=new T.Mesh(new T.TorusGeometry(wr,o.wimper?.0125:.009,8,36,wa),dunkel);ra.position.z=-R*.4;ra.rotation.z=Math.PI/2-wa/2-.12*x;e.add(ra);
  if(o.wimper)for(let i=0;i<4;i++){const w=1.02-i*.27,q=new T.Mesh(new T.ConeGeometry(.0095,.052,6),dunkel),n=V(Math.cos(w)*x,Math.sin(w),-.55).normalize();q.position.set(Math.cos(w)*wr*x,Math.sin(w)*wr,-R*.42).addScaledVector(n,.022);q.quaternion.setFromUnitVectors(V(0,1,0),n);e.add(q)}
  // Braue
  const s=o.brauS[x<0?0:1],yb=o.augY+o.brauH+s;const B=[[.085,yb+.004],[.135,yb+o.brauB*.8],[.2,yb+o.brauB*.85],[.262,yb-.03]].map(([u,v])=>auf(u*x*(o.augX/.172),v,.004)),b=strich(B,o.braue,dunkel);
 }
 // Nase
 {const n=o.nase,y=o.nasY,p=auf(0,y);H(naseM,0,y+.003,p.z-.012,.056*n,.05*n,.058);for(const x of [-1,1]){H(naseM,.042*n*x,y-.012,p.z+.004,.032*n,.028*n,.034);H(ringM,.021*n*x,y-.012-.022*n,p.z-.028,.009,.005,.01)}}
 // Mund: Ober- und Unterkante als Kurven, dazwischen Zähne und Zunge
 if(o.mund=='zu'){const W=o.mw,yl=u=>o.munY+(o.laecheln||.034)*u*u+o.schief*u,wulst=(f,rf,ab)=>{const c=new T.CatmullRomCurve3(Array.from({length:19},(_,i)=>{const u=i/9-1;return auf(u*W,f(u),ab)})),N=44,g=new T.TubeGeometry(c,N,1,10),p=g.attributes.position;for(let i=0;i<=N;i++){const q=c.getPointAt(i/N),k=rf(i/N*2-1);for(let j=0;j<=10;j++){const n=i*11+j;p.setXYZ(n,q.x+(p.getX(n)-q.x)*k,q.y+(p.getY(n)-q.y)*k,q.z+(p.getZ(n)-q.z)*k*.85)}}g.computeVertexNormals();add(g,lippM)};
  wulst(u=>yl(u)+.011*(1-u*u),u=>.002+o.lippe*.72*Math.max(0,1-u*u)**.8,-.003);wulst(u=>yl(u)-.017*Math.max(0,1-u*u)**.7,u=>.002+o.lippe*1.12*Math.max(0,1-u*u)**.9,-.001);
  strich(Array.from({length:17},(_,i)=>{const u=i/8-1;return auf(u*W*1.03,yl(u),.013*(1-u*u)+.003)}),.0062,mat('#3d1611',{roughness:.7}),36);for(const x of [-1,1]){const p=auf(x*(W+.012),yl(x)+.004);H(naseM,p.x,p.y,p.z+.003,.013,.017,.011)}}
 else{const my=o.munY,lach=o.mund=='lachen',stra=o.mund=='strahlen',W=o.mw,yo=u=>my+(lach?.026:stra?.05:.036)*u*u+o.schief*u,yu=u=>yo(u)-o.mh*Math.max(0,1-Math.abs(u)**2.6)**.7;
  const feld=(u0,v0,v1,ab,m)=>{const N=28,K=8,P=[],I=[];for(let j=0;j<=K;j++)for(let i=0;i<=N;i++){const u=(i/N*2-1)*u0,v=v0+(v1-v0)*j/K,y=yo(u)+(yu(u)-yo(u))*v,p=auf(u*W,y,ab);P.push(p.x,p.y,p.z)}
   for(let j=0;j<K;j++)for(let i=0;i<N;i++){const a=j*(N+1)+i,b=a+N+1;I.push(a,a+1,b,b,a+1,b+1)}const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(P.length/3*2),2));g.setIndex(I);g.computeVertexNormals();m.side=T.DoubleSide;add(g,m)};
  feld(1,0,1,.004,mundM);feld(stra?.93:.9,.05,lach?.42:stra?.72:.62,.0085,zahnM);if(lach)feld(.55,.72,.97,.0075,zungeM);
  const L=f=>Array.from({length:15},(_,i)=>{const u=i/7-1;return auf(u*W,f(u),.004)});strich(L(yo),o.lippe,lippM,40);strich(L(yu),o.lippe*(o.lippU||1.15),lippM,40);
  for(const x of [-1,1]){const p=auf(x*(W+.012),yo(x)+.004);H(naseM,p.x,p.y,p.z+.004,.009,.011,.009)}}
 // Haare: viele kleine Spirallocken über einer dunklen Kappe
 const Z=o.haar=='zopf',OB=o.haar=='oben',KU=o.haar=='kurz',WI=o.haar=='wild',PF=o.haar=='puff';
 if(Z){H(dunkel,0,.085,.075,.495,.475,.475);H(dunkel,0,.4,.5,.12,.13,.13)}else if(OB)H(dunkel,0,.12,.1,.49,.5,.47);else if(KU)H(dunkel,0,.155,.15,.47,.475,.47);else if(WI)H(dunkel,0,.36,.19,.58,.48,.49);else if(PF){H(dunkel,0,.17,.125,.465,.49,.465);H(dunkel,-.23,.12,1.03,.3,.31,.29);H(dunkel,-.13,.12,.62,.12,.12,.16)}else H(dunkel,0,.12,.115,.545,.5,.5);
 class Sp extends T.Curve{constructor(a){super();this.a=a}getPoint(t){const a=t*6.283*this.a,q=.056*(1-.4*t);return V(Math.cos(a)*q,t*.19-.02,Math.sin(a)*q)}}
 const form2=[1.7,2.3].map(a=>{const c=new Sp(a),N=13,g=new T.TubeGeometry(c,N,.0265,5),p=g.attributes.position;for(let i=0;i<=N;i++){const q=c.getPointAt(i/N),k=Math.min(1,(Math.min(i,N-i)*.62+.22));for(let j=0;j<=5;j++){const n=i*6+j;p.setXYZ(n,q.x+(p.getX(n)-q.x)*k,q.y+(p.getY(n)-q.y)*k,q.z+(p.getZ(n)-q.z)*k)}}return g}),O=new T.Object3D(),L=[[],[]],oben=V(0,1,0);
 const locke=(x,y,z,d,s)=>{O.position.set(x,y,z);O.quaternion.setFromUnitVectors(oben,V(d.x+(rnd()-.5)*1.1,d.y+(rnd()-.5)*1.1,d.z+(rnd()-.5)*1.1).normalize());O.rotateY(rnd()*6);O.scale.setScalar(s*(.85+rnd()*.45));O.updateMatrix();L[L[0].length>L[1].length?1:0].push(O.matrix.clone())};
 if(WI){// weit abstehende dicke Locken
  for(let i=0;i<620;i++){const y=1-2*(i+.5)/620,a=i*2.39996,q=Math.sqrt(1-y*y),d=V(Math.cos(a)*q,y,Math.sin(a)*q),px=d.x*.68,py=.36+d.y*.57,pz=.19+d.z*.58;if(py<-.27||pz<-.1&&py<.42-Math.abs(px)*.35||Math.abs(px)<.53&&pz<.04&&py<.2)continue;const k=.9+rnd()*.17;locke(px*k,.36+d.y*.57*k,.19+d.z*.58*k,d,1.22)}
  for(let i=0;i<26;i++){const u=i/25*2-1,w=u*1.25,y=.445-Math.abs(u)**2*.2-Math.exp(-u*u*30)*.075+(i%2)*.05;locke(Math.sin(w)*.52,y,-Math.cos(w)*.39+.05,V(Math.sin(w)*.6+(i%2?.5:-.5),-.15,-Math.cos(w)),1.25)}
  for(const x of [-1,1])for(let i=0;i<12;i++)locke(x*(.53+rnd()*.09),.3-i*.044,.0+rnd()*.16,V(x,.05,-.3),1.1)}
 else if(PF){// feine Krause, nach hinten genommen, dazu die Lockenkugel
  for(let i=0;i<660;i++){const y=1-2*(i+.5)/660,a=i*2.39996,q=Math.sqrt(1-y*y),d=V(Math.cos(a)*q,y,Math.sin(a)*q),bo=.5-d.x*d.x*1.05;if(d.z<-.12&&y<bo)continue;if(y<-.42||y<-.05&&d.z<.25)continue;const vo=Math.max(0,-d.z+.25)*.05,R=1+rnd()*.035+vo;locke(d.x*.485*R,.15+d.y*.525*R,.1+d.z*.485*R,V(d.x*.5,d.y*.5+.3,d.z*.4+.8),.56)}
  for(let i=0;i<64;i++){const u=i/63*2-1,x=u*.46,y=.425-Math.abs(u)**2.3*.42+(i%3)*.035,z=auf(klemmX(x,o.breit*.97),Math.min(y,o.hoch*.9)).z;locke(x,y,Math.min(z,-.02)-.012+(i%3)*.012,V(u*.6,.5,-.7),.66)}
  for(let i=0;i<360;i++){const y=1-2*(i+.5)/360,a=i*2.39996,q=Math.sqrt(1-y*y),R=.315+rnd()*.075;locke(-.23+Math.cos(a)*q*R,.12+y*R*1.03,1.03+Math.sin(a)*q*R*.96,V(Math.cos(a)*q,y,Math.sin(a)*q),.86)}
  const g=add(new T.TorusGeometry(.15,.07,12,28),mat('#ff3d5e',{roughness:.6}),-.14,.12,.665);g.rotation.y=-.3}
 else{ const N=Z?520:720;for(let i=0;i<N;i++){const y=1-2*(i+.5)/N,a=i*2.39996,q=Math.sqrt(1-y*y),d=V(Math.cos(a)*q,y,Math.sin(a)*q);
  const ansatz=KU?.6-Math.abs(d.x)**3*1.05:(Z?.47:.4)-Math.abs(d.x)*(Z?.42:.3);if(d.z<-.1&&y<ansatz)continue;if(y<(Z?-.35:OB?-.42:KU?-.62:-.6))continue;if(KU&&Math.abs(d.x)>.6&&y<-.02&&y>-.5&&d.z<.2)continue;
  if(KU){const R=.47+rnd()*.055+Math.max(0,y)*.03+Math.max(0,d.z)*.045;locke(d.x*R*1.02,.155+d.y*R,.14+d.z*R,d,.86)}
  else if(OB){const k=Math.max(0,y),R=.47+rnd()*.06+k*k*.17;locke(d.x*R*1.0,.12+d.y*R*1.02,.1+d.z*R,d,.8+k*.35)}
  else if(Z){const R=.455+rnd()*.03;locke(d.x*R*1.03,.09+d.y*R,.08+d.z*R,d,.62)}
  else{const R=.5+rnd()*.12;locke(d.x*R*1.08,.13+d.y*R,.12+d.z*R,d,1.05)}}}
 // Haaransatz über der Stirn dicht machen
 if(KU){for(let i=0;i<15;i++){const w=(i/14*2-1)*1.12,y=.425-Math.abs(i/7-1)**3*.14+(i%2)*.04;locke(Math.sin(w)*.45,y,-Math.cos(w)*.42+.03,V(Math.sin(w)*.5+(i%2?.6:-.6),-.2,-Math.cos(w)),1.4)}for(const x of [-1,1])for(let i=0;i<9;i++)locke(x*(.455+rnd()*.02),.34-i*.046,-.15+i*.012+rnd()*.05,V(x,.1,-.4),.82)}
 else if(!WI&&!PF)for(let i=0;i<58;i++){const u=i/57*2-1,w=u*1.32,y=(Z?.31:.285)-Math.abs(u)**2.2*(Z?.2:.26)+rnd()*.05,r=Z?.455:.49;locke(Math.sin(w)*r*1.02,y,-Math.cos(w)*r*.86+.035,V(Math.sin(w),.35,-Math.cos(w)*.7),Z?.55:.82)}
 if(Z){for(let i=0;i<300;i++){const y=1-2*(i+.5)/300,a=i*2.39996,q=Math.sqrt(1-y*y),R=.2+rnd()*.09;locke(Math.cos(a)*q*R*1.15,.62+y*R,.56+Math.sin(a)*q*R,V(Math.cos(a)*q,y,Math.sin(a)*q),.95)}H(dunkel,0,.62,.56,.24,.21,.22);
  const g=add(new T.TorusGeometry(.12,.055,12,26),mat('#e8284a',{roughness:.6}),0,.47,.44);g.rotation.x=1.05;
  for(const x of [-1,1])for(let i=0;i<7;i++)locke(.44*x+rnd()*.03*x,.12-i*.062,-.13+rnd()*.03,V(x*.4,-1,-.2),.62)}
 const farb=['#080504','#120a07','#1d110a','#040303'].map(c=>hell(c,.16)),hm=mat('#fff',{roughness:.42,envMapIntensity:.7});
 L.forEach((l,i)=>{const m=new T.InstancedMesh(form2[i],hm,l.length);l.forEach((x,j)=>{m.setMatrixAt(j,x);m.setColorAt(j,farb[rnd()*4|0])});m.castShadow=false;m.receiveShadow=true;h.add(m)});
 return back(h)};
return {baueKopf,back,tausch,mat,hell}}

// Licht von allen Seiten für glänzende Flächen
function roomEnv(T,r){const es=new T.Scene();es.background=new T.Color('#4a4038');
for(const [x,y,z,w,h,d,c,i] of [[0,9,0,7,.2,3,'#fff4e0',5],[-9,4,2,.2,4,8,'#ffffff',3],[9,3,-3,.2,3,6,'#ffd9a0',2.5],[0,4,9,8,1.4,.2,'#dff2ff',2.5],[0,3,-9,7,2,.2,'#fff',2.5]]){
 const m=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshBasicMaterial({color:new T.Color(c).multiplyScalar(i)}));m.position.set(x,y,z);es.add(m)}
return new T.PMREMGenerator(r).fromScene(es,.03).texture}

// ---------- Körper
function Koerper(T,F){
const {mat,tausch,baueKopf,hell}=F,V=(x,y,z)=>new T.Vector3(x,y,z);
const mesh=(g,m,x,y,z,p)=>{const o=new T.Mesh(g,m);o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;p.add(o);return o};
const kap=(R,l,m,p)=>mesh(new T.CapsuleGeometry(R,l,6,16),m,0,-l/2,0,p),ku=new T.SphereGeometry(1,24,16);
const kugel=(m,x,y,z,a,b,c,p)=>{const q=mesh(ku,m,x,y,z,p);q.scale.set(a,b,c);return q};
// Pompon aus vielen kleinen Streifen
const pompon=()=>{const g=new T.Group(),P=[],N=[],C=[],c=[new T.Color('#ffffff'),new T.Color('#ffd23f'),new T.Color('#ff5fa2')];let s=3;const r=()=>(s=(s*16807)%2147483647)/2147483647;
 for(let i=0;i<150;i++){const y=1-2*(i+.5)/150,a=i*2.39996,q=Math.sqrt(1-y*y),d=V(Math.cos(a)*q,y,Math.sin(a)*q),u=V(r()-.5,r()-.5,r()-.5).cross(d).normalize().multiplyScalar(.04),e=d.clone().multiplyScalar(.2+r()*.07);e.y-=.02;
  for(const v of [u.clone(),u.clone().negate(),e]){P.push(v.x,v.y,v.z);N.push(d.x,d.y,d.z);c[i%3].toArray(C,C.length)}}
 const b=new T.BufferGeometry();b.setAttribute('position',new T.Float32BufferAttribute(P,3));b.setAttribute('normal',new T.Float32BufferAttribute(N,3));b.setAttribute('color',new T.Float32BufferAttribute(C,3));
 const m=new T.Mesh(b,mat('#fff',{vertexColors:true,side:T.DoubleSide,roughness:.4}));m.castShadow=true;g.add(m);return g};
const baueFigur=o=>{const f=(x,d,r)=>x?.isMaterial?x:mat(x||d,{roughness:r}),g=new T.Group(),piv=new T.Group(),k=new T.Group(),oben=new T.Group();
 g.add(piv);piv.position.y=.95;piv.add(k);k.position.y=-.95;k.add(oben);oben.position.y=.66;
 const pu=f(o.pu,'#0b7a50',.92),pd=f(o.pd,'#07553a',.95),je=f(o.je,'#2f5f9c',.9),ha=mat(hell(o.kopf.haut,.4),{roughness:.62,envMapIntensity:.15}),ro=f(o.schuh,'#d8242f',.5),we=f(o.sohle,'#fff',.5),bd=f(o.band,'#fff',.5),fu=mat('#f4f1e8',{roughness:1});
 mesh(new T.LatheGeometry([[0,-.1],[.27,-.09],[.345,.02],[.35,.2],[.31,.4],[.22,.55],[.1,.62],[0,.63]].map(q=>new T.Vector2(...q)),32),pu,0,0,0,oben).scale.z=.86;
 mesh(new T.TorusGeometry(.325,.045,10,30),pd,0,-.06,0,oben).rotation.x=1.57;mesh(new T.TorusGeometry(.215,.085,12,30),pu,0,.58,.02,oben).rotation.x=1.5;
 kugel(pu,0,.45,.24,.29,.24,.14,oben);if(o.futter){mesh(new T.TorusGeometry(.2,.06,10,28),fu,0,.635,.03,oben).rotation.x=1.45;kugel(fu,0,.56,.27,.2,.12,.1,oben)}
 kugel(pd,0,.12,-.235,.2,.11,.09,oben);for(const x of [-1,1])mesh(new T.CapsuleGeometry(.012,.14,4,8),bd,x*.08,.4,-.275,oben).rotation.x=.15;
 const kopf=baueKopf(o.kopf);kopf.position.set(0,1.05+(o.kopf.hoch-.46)*.6,-.01);oben.add(kopf);
 const B=[-1,1].map(x=>{const a=new T.Group();a.position.set(x*.165,.66,0);k.add(a);kap(.125,.2,je,a);const u=new T.Group();u.position.y=-.29;a.add(u);kap(.112,.18,je,u);
  mesh(new T.CylinderGeometry(.125,.125,.07,18),f(o.saum,'#4a7cba',.9),0,-.215,0,u);kugel(ro,0,-.305,-.07,.125,.095,.215,u);kugel(we,0,-.35,-.07,.135,.05,.23,u);if(o.zehe)kugel(f(o.zehe),0,-.312,-.185,.122,.094,.12,u);tausch(u);tausch(a,[u]);return[a,u]});
 const A=[-1,1].map(x=>{const a=new T.Group();a.position.set(x*.33,.45,0);oben.add(a);kap(.1,.17,pu,a);const u=new T.Group();u.position.y=-.24;a.add(u);kap(.09,.13,pu,u);mesh(new T.CylinderGeometry(.1,.1,.06,16),pd,0,-.17,0,u);kugel(ha,0,-.26,0,.098,.098,.098,u);kugel(ha,-x*.06,-.27,-.06,.035,.05,.035,u);tausch(u);tausch(a,[u]);return[a,u]});
 tausch(oben,[kopf,A[0][0],A[1][0]]);
 const pom=o.pom?A.map(([,u])=>{const p=pompon();p.position.set(0,-.36,0);u.add(p);return p}):null;
 g.scale.setScalar(o.gr);return{g,piv,k,oben,kopf,B,A,pom,gr:o.gr,ph:0,phi:.5,land:0,dreh:0,name:o.name,glieder:[g,piv,k,oben,kopf,...B.flat(),...A.flat(),...(pom||[])]}};

// ---------- Gunner, ein Jack Russell: weiß mit braunen Abzeichen, Knickohren, kurze Rute, rotes Halstuch
const baueHund=(o={})=>{const g=new T.Group(),k=new T.Group();g.add(k);const w=mat(o.fell||'#fffaf0',{roughness:.95}),b=mat(o.fleck||'#b3652a',{roughness:.95}),n=mat('#17100c',{roughness:.25,envMapIntensity:.6}),hb=mat(o.band||'#e02434',{roughness:.4}),go=mat('#ffbe1a',{roughness:.3,emissive:'#a86a00',emissiveIntensity:.35}),zu=mat('#f0717c',{roughness:.45}),au=mat('#fff',{roughness:.25}),gl=new T.MeshBasicMaterial({color:'#fff',toneMapped:false});
 const rumpf=new T.Group();rumpf.position.y=.52;k.add(rumpf);kugel(w,0,0,.05,.205,.205,.4,rumpf);kugel(b,.06,.075,.25,.165,.14,.17,rumpf);kugel(w,0,-.015,-.21,.2,.215,.2,rumpf);tausch(rumpf);
 const hals=new T.Group();hals.position.set(0,.64,-.3);k.add(hals);const ring=mesh(new T.TorusGeometry(.165,.036,10,28),hb,0,.02,-.03,hals);ring.rotation.x=1.15;{const tu=mesh(new T.ConeGeometry(.2,.3,20,1,false),hb,0,-.13,-.12,hals);tu.rotation.set(Math.PI+.28,0,0);tu.scale.set(1.05,1,.5);kugel(hb,0,.13,.13,.07,.05,.05,hals)}kugel(go,0,-.05,-.225,.042,.045,.02,hals);tausch(hals);
 const kopf=new T.Group();kopf.position.set(0,.86,-.42);k.add(kopf);kugel(w,0,0,0,.255,.24,.25,kopf);for(const x of [-1,1])kugel(b,x*.152,.055,-.012,.134,.185,.222,kopf);kugel(w,0,-.085,-.225,.125,.102,.2,kopf);kugel(n,0,-.042,-.408,.054,.042,.042,kopf);
 for(const x of [-1,1]){kugel(au,x*.115,.055,-.215,.062,.078,.045,kopf);kugel(n,x*.108,.05,-.25,.043,.057,.03,kopf);kugel(gl,x*.095,.075,-.277,.014,.016,.008,kopf);kugel(w,x*.12,.148,-.212,.026,.013,.014,kopf)}
 {const m=mesh(new T.TorusGeometry(.055,.012,8,16,Math.PI),n,-.05,-.098,-.392,kopf);m.rotation.z=Math.PI;const m2=mesh(new T.TorusGeometry(.055,.012,8,16,Math.PI),n,.05,-.098,-.392,kopf);m2.rotation.z=Math.PI}
 const zunge=new T.Group();zunge.position.set(0,-.135,-.35);kopf.add(zunge);kugel(zu,0,-.06,-.012,.045,.075,.018,zunge);
 const ohr=[-1,1].map(x=>{const a=new T.Group();a.position.set(x*.165,.19,.02);kopf.add(a);kugel(b,x*.015,.035,.005,.078,.075,.04,a);const kl=mesh(new T.ConeGeometry(.088,.185,18),b,x*.035,.0,-.066,a);kl.rotation.set(Math.PI-.42,0,x*.18);kl.scale.z=.34;tausch(a);return a});tausch(kopf,[zunge,...ohr]);
 const bein=[[-1,-1],[1,-1],[-1,1],[1,1]].map(([x,z])=>{const a=new T.Group();a.position.set(x*.13,.42,z*.25);k.add(a);mesh(new T.CapsuleGeometry(.07,.2,5,12),w,0,-.14,0,a);kugel(w,0,-.36,-.025,.08,.055,.1,a);tausch(a);return a});
 const rute=new T.Group();rute.position.set(0,.62,.4);k.add(rute);const rt=mesh(new T.TubeGeometry(new T.CatmullRomCurve3([V(0,-.03,-.03),V(0,.07,.05),V(0,.17,.06),V(0,.26,.03)]),14,.042,8),w,0,0,0,rute);kugel(b,0,.0,-.01,.07,.07,.07,rute);kugel(w,0,.265,.028,.044,.052,.044,rute);tausch(rute);
 g.scale.setScalar(o.gr||1);return{g,k,rumpf,kopf,ohr,bein,rute,zunge,ph:0,glieder:[g,k,rumpf,hals,kopf,zunge,...ohr,...bein,rute]}};
// Hund bewegen: Galopp, Sitzen, Freude
const hundZug=(H,z,dt,t)=>{const v=Math.abs(z.v||0),L=(a,b,q)=>a+(b-a)*q,q=1-Math.exp(-dt*18);if(v>.4)H.ph+=dt*(5+v*1.5);const a=v>.4?Math.min(1,v/7):0,s=z.sitz&&!a?1:0,fr=z.froh?1:0;
 H.bein.forEach((b,i)=>{const vorn=i<2,p=H.ph+(vorn?0:2.4)+(i%2)*.5,ziel=z.luft?(vorn?.95:-.95):a?Math.sin(p)*.95*a:s?(vorn?-.12:1.25):0;b.rotation.x=L(b.rotation.x,ziel,q)});
 H.k.rotation.x=L(H.k.rotation.x,z.luft?.12:s?.34:Math.sin(H.ph+.8)*.13*a,q);H.k.position.y=L(H.k.position.y,s?-.1:a?Math.abs(Math.sin(H.ph))*.16*a:fr?Math.abs(Math.sin(t*9))*.3:0,q);
 H.rute.rotation.z=Math.sin(t*(a?16:13))*(a?.35:.6);H.rute.rotation.x=L(H.rute.rotation.x,a?.6:0,q);
 H.kopf.rotation.x=(s?-.3:0)-H.k.rotation.x*.6+(z.bell>0?-.35*Math.abs(Math.sin(z.bell*14)):0)+Math.sin(t*2.2)*.03;H.kopf.rotation.z=s?Math.sin(t*1.3)*.16:0;
 H.ohr.forEach((o,i)=>{const x=i?1:-1;o.rotation.z=x*(.12+(a||z.luft?.5+Math.sin(H.ph*2)*.35:0)+(z.wind||0)*.9);o.rotation.x=(z.wind||0)*.5});H.zunge.scale.y=1+Math.sin(t*11)*.12*(a?1:.6)};
return{baueFigur,baueHund,hundZug}}
// Zweites Exemplar einer Figur, das alle Bewegungen mitmacht (Spiegelbild)
const doppel=F=>{const g=F.g.clone(true),a=[],b=[];F.g.traverse(o=>a.push(o));g.traverse(o=>b.push(o));const paar=F.glieder.slice(1).map(o=>[o,b[a.indexOf(o)]]);return{g,mit(){for(const [p,q] of paar){q.position.copy(p.position);q.quaternion.copy(p.quaternion);q.scale.copy(p.scale);q.visible=p.visible}}}};

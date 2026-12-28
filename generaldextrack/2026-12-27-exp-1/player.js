'use strict';
// Shared mesh decoding and plotting for the release and both Exp-1 comparisons.
const createReplayPlayer = (() => {
 const T=THREE, V=T.Vector3, Q=T.Quaternion, hand=waveHand;
 let pauseActive=null;
 const labels=['Exact pose','Noise level 1','Noise level 2'];
 const fmt=t=>t.toFixed(2)+' cm', lim=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
 const frameSize=42;
 const svgPlay='<svg viewBox="0 0 20 20"><path fill="currentColor" d="M5 3v14l11-7Z"/></svg>';
 const svgPause='<svg viewBox="0 0 20 20"><path stroke-width="4" d="M6 4v12M14 4v12"/></svg>';
 const vOf=(a,i=0)=>new V(a[i],a[i+1],a[i+2]);
 const qOf=(a,i=0)=>new Q(a[i+1],a[i+2],a[i+3],a[i]).normalize();
 async function unpack(src){
   const raw=atob(src),a=new Uint8Array(raw.length);
   for(let i=0;i<raw.length;i++)a[i]=raw.charCodeAt(i);
   if(!window.DecompressionStream)throw new Error('Please open this file in a recent browser with DecompressionStream support.');
   const s=new Blob([a]).stream().pipeThrough(new DecompressionStream('deflate'));
   return new Response(s).arrayBuffer();
 }
 async function geometry(desc){
   const [n,scale,code]=desc,b=await unpack(code);
   const p=Float32Array.from(new Int16Array(b,0,n*3),v=>v*scale);
   const g=new T.BufferGeometry();
   g.setAttribute('position',new T.BufferAttribute(p,3));
   g.setIndex(new T.BufferAttribute(new Uint16Array(b,n*6),1));
   g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();
   return g;
 }
 const handReady=Promise.all(Object.entries(hand.store).map(async ([k,d])=>[k,await geometry(d)])).then(Object.fromEntries);
 async function trial(t,objectId){
   const recording=replaySignals.decode(objectId,t,unpack).catch(e=>{console.warn(e);return null});
   const raw=new Int16Array(await unpack(t.b)), result=new Float32Array(raw.length);
   if(raw.length!==frameSize*t.n)throw new Error('The recorded motion is incomplete.');
   for(let c=0;c<frameSize;c++){
     const scale=t.ss[c]||(c>=7&&c<29?14000:30000);let v=0;
     for(let f=0;f<t.n;f++){
       v=(v+raw[c*t.n+f])<<16>>16;
       result[f*frameSize+c]=v/scale;
     }
   }
   let ref=[],actual=[];
   for(let f=0;f<t.n;f++){ref.push(vOf(result,frameSize*f+36));actual.push(vOf(result,frameSize*f+39))}
   return {...t,ref,actual,values:result,sensed:await recording};
 }
 const silver=new T.MeshStandardMaterial({color:0xd2dae2,roughness:.42,metalness:.22,side:T.DoubleSide});
 const pad=new T.MeshStandardMaterial({color:0x24b7aa,roughness:.68,metalness:.02,side:T.DoubleSide});
 const joint=new T.MeshStandardMaterial({color:0x698197,roughness:.48,metalness:.28,side:T.DoubleSide});
 const orange=new T.MeshStandardMaterial({color:0xfba34d,roughness:.53,metalness:.025,side:T.DoubleSide});
 const groundMat=new T.MeshStandardMaterial({color:0x293e51,roughness:.9,metalness:.02});
 const groundGeo=new T.PlaneGeometry(12,12);
 function addMesh(parent,g,m,cast=true){
   const part=new T.Mesh(g,m);part.castShadow=cast;part.receiveShadow=true;parent.add(part);return part;
 }
 function rig(geo){
   const mount=new T.Group(), bones=[], displays=[];
   hand.bones.forEach((b,i)=>{
     const bone=new T.Group(); (b.parent<0?mount:bones[b.parent].obj).add(bone);
     bone.position.copy(vOf(b.p));bone.quaternion.copy(qOf(b.r));
     bones.push({obj:bone,q:b.q,base:bone.quaternion.clone(),axis:vOf(b.a)});
     for(const part of b.parts){
       const mat=part.pad?pad:part.id.includes('VL')?joint:silver;
       const g=addMesh(bone,geo[part.id],mat);
       g.position.copy(vOf(part.p));g.quaternion.copy(qOf(part.r));displays.push(g);
     }
   });
   return {mount,bones,displays};
 }
 function updatePose(s,f){
   const data=s.t.values, j=Math.floor(f),a=j*frameSize,b=Math.min(j+1,s.t.n-1)*frameSize,k=f-j;
   function pose(group,off){
     group.position.copy(vOf(data,a+off)).lerp(vOf(data,b+off),k);
     group.quaternion.copy(qOf(data,a+off+3)).slerp(qOf(data,b+off+3),k);
   }
   pose(s.mount,0);pose(s.object,29);
   for(const bone of s.bones){
     if(bone.q<0)continue;
     const u=data[a+bone.q]*(1-k)+data[b+bone.q]*k;
     bone.obj.quaternion.copy(bone.base).multiply(s.delta.setFromAxisAngle(bone.axis,u));
   }
   s.mount.updateMatrixWorld(true);s.object.updateMatrixWorld(true);
 }
 function pathMesh(s,points,radius,color,dashed){
   // Six-sided tubes in world coordinates keep paths visible from every view.
   const pos=[],idx=[],stop=[0];let distance=0;
   const u=new V(),v=new V(),axis=new V(),w=new V();
   for(let i=1;i<points.length;i++){
     const x=points[i-1],y=points[i],len=x.distanceTo(y);
     if(len>1e-8 && (!dashed||distance%.018<.011)){
       const a=pos.length/3;
       axis.subVectors(y,x).normalize();u.set(0,0,1);if(Math.abs(axis.z)>.9)u.set(0,1,0);
       v.crossVectors(axis,u).normalize().multiplyScalar(radius);u.crossVectors(v,axis);
       for(const p of [x,y])for(let k=0;k<6;k++){
         w.copy(p).addScaledVector(u,Math.cos(k*Math.PI/3)).addScaledVector(v,Math.sin(k*Math.PI/3));
         pos.push(w.x,w.y,w.z);
       }
       for(let k=0;k<6;k++){const n=(k+1)%6;idx.push(a+k,a+n,a+n+6,a+k,a+n+6,a+k+6)}
     }
     distance+=len;stop.push(idx.length);
   }
   const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);
   const material=new T.MeshBasicMaterial({color,side:T.DoubleSide,transparent:true,opacity:dashed?.9:.98,depthWrite:false});
   const o=new T.Mesh(g,material);o.renderOrder=3;s.paths.add(o);
   s.trash.push(g,material);return {g,stop};
 }
 function measure(s){
   const t=s.t,p0=t.ref[0],p1=t.ref[t.n-1],d=p1.clone().sub(p0);
   const phi=Math.atan2(d.y,d.x)-Math.PI/2,arm=new V();
   const points=[],bbox=new T.Box3(),u=new V();
   // Include both the hand and the object throughout motion, with margin for the controls.
   function add(g){
     bbox.copy(g.geometry.boundingBox).applyMatrix4(g.matrixWorld);
     const a=bbox.min,b=bbox.max;
     points.push(a.clone(),b.clone(),new V(a.x,b.y,a.z),new V(b.x,a.y,b.z),new V(b.x,b.y,a.z),new V(a.x,a.y,b.z),new V(a.x,b.y,b.z),new V(b.x,a.y,a.z));
   }
   for(let i=0;i<=24;i++){
     const f=Math.round(i*(t.n-1)/24);
     updatePose(s,f);
     if(i>5&&i<18)arm.add(u.subVectors(s.mount.position,t.actual[f]));
     for(const g of s.displays)add(g);
     add(s.object);
     points.push(t.ref[f],t.actual[f]);
   }
   for(let k=0;k<8;k++)points.push(new V(p1.x+.052*Math.cos(k*Math.PI/4),p1.y+.052*Math.sin(k*Math.PI/4),.001));
   s.phi=phi+(arm.x*Math.cos(phi)+arm.y*Math.sin(phi)>0?Math.PI:0);
   s.bounds=points;
 }

 return function createPlayer(root, onFrame=()=>{}, onLoad=()=>{}){
 const $=id=>root.querySelector('[data-part="'+id+'"]')||root.querySelector('#'+id);
 let rev=0,frame=0,limit=0,playing=false,stamp=0,raf=0,rotateX=0,tilt=0,zoom=1;
 let needs=true, lastFrame=-5, objectMesh=null;
 let renderers=[],panels=[],lastObj=null, mode3D=null;
 const layers=replaySignals.mount(root,adjust,jump);
 function bounds(s){
    const az=s.phi+rotateX,el=lim(.50+tilt,.06,1.52),A=s.width/s.height;
    const eye=new V(Math.cos(az)*Math.cos(el),Math.sin(az)*Math.cos(el),Math.sin(el));
    const right=new V(-Math.sin(az),Math.cos(az),0),up=new V().crossVectors(eye,right);
    let lo=Infinity,hi=-Infinity,bottom=Infinity,top=-Infinity,mn=Infinity,mx=-Infinity;
    for(const v of s.bounds){
      const x=right.dot(v),y=up.dot(v),z=eye.dot(v);
      lo=Math.min(lo,x);hi=Math.max(hi,x);bottom=Math.min(bottom,y);top=Math.max(top,y);mn=Math.min(mn,z);mx=Math.max(mx,z);
    }
    const span=Math.max(.25,(hi-lo)*1.12/A,(top-bottom)*1.23);
    const target=new V().addScaledVector(right,(hi+lo)/2).addScaledVector(up,(top+bottom)/2+span*.025).addScaledVector(eye,(mn+mx)/2);
    return {span,eye,target,A};
 }
 function positionCamera(s,b,span){
    s.camera.position.copy(b.target).addScaledVector(b.eye,2.25);
    s.camera.up.set(0,0,1);s.camera.lookAt(b.target);
    const dy=span/zoom/2;
    Object.assign(s.camera,{left:-dy*b.A,right:dy*b.A,top:dy,bottom:-dy});
    s.camera.updateProjectionMatrix();s.camera.updateMatrixWorld();
 }
 function dispose(s){
   for(const x of s.trash)x.dispose();
   s.sun.shadow.dispose();
   s.scene.clear();
 }
 function makePanel(i){
   const el=document.createElement('article');el.className='panel';
   el.innerHTML='<div class="view"><canvas tabindex="0"></canvas><div class="hud"><span class="verdict"></span><span class="meta"></span></div><span class="phase"></span></div><div class="foot tabular"></div>';
   $('scenes').append(el);
   const q=c=>el.querySelector(c),canvas=q('canvas');
   let renderer=null;
   if(mode3D!==false){
     const ctx=canvas.getContext('webgl2',{alpha:false,antialias:true,powerPreference:'high-performance'});
     if(ctx){
       renderer=new T.WebGLRenderer({canvas,context:ctx,antialias:true});
       renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
       renderer.setClearColor(0x1c2d40);renderer.setPixelRatio(Math.min(2,devicePixelRatio||1));mode3D=true;
     } else {
       mode3D=false;$('mode').textContent='Projected view · Drag to orbit · Space to play';
     }
   }
   let pt;
   canvas.addEventListener('pointerdown',e=>{pt=[e.clientX,e.clientY];canvas.setPointerCapture(e.pointerId)});
   canvas.addEventListener('pointermove',e=>{
     if(!pt||!canvas.hasPointerCapture(e.pointerId))return;
     rotateX-=(e.clientX-pt[0])*.009;tilt=lim(tilt+(e.clientY-pt[1])*.007,-.44,1.02);
     pt=[e.clientX,e.clientY];adjust();
   });
   canvas.addEventListener('lostpointercapture',()=>pt=null);
   canvas.addEventListener('wheel',e=>{if(!e.shiftKey)return;e.preventDefault();zoom=lim(zoom*Math.exp(-e.deltaY*.0017),.55,3.8);adjust()},{passive:false});
   canvas.addEventListener('dblclick',resetView);
   const panel={el,q,canvas,renderer,ctx:renderer?null:canvas.getContext('2d')};
   renderers.push(panel);return panel;
 }
 function scene(t,i,mesh,geos){
   const panel=renderers[i]||makePanel(i),{el,q,canvas}=panel;el.hidden=false;
   const s={...panel,...rig(geos),t,scene:new T.Scene(),camera:new T.OrthographicCamera(-1,1,1,-1,.01,10),paths:new T.Group(),trash:[],delta:new Q(),width:1,height:1};
   const verdict=q('.verdict');
   verdict.textContent=t.ok?'✓  Success':'×  Failure';
   verdict.className='verdict'+(t.ok?'':' fail');

   q('.meta').textContent=t.policy||('Plan '+(t.p+1)+'  ·  '+labels[t.l]);
   canvas.setAttribute('aria-label',(t.policy||'Released Soup3')+', '+(t.ok?'successful':'failed')+' trial for '+t.objectName+', plan '+(t.p+1)+', '+labels[t.l]+'. Drag to rotate. Final error '+fmt(t.end)+'.');
   const stat=(title,value,fail)=>'<div><span>'+title+'</span><b class="'+(fail?'displayFail':'')+'">'+value+'</b></div>';
   q('.foot').innerHTML=stat('Final error',fmt(t.end),t.end>=5)+stat('Peak lift',t.lift.toFixed(1)+' cm',false)+
     (t.cross?stat('Pass-throughs',t.cross,true):stat('Penetration',t.pen.toFixed(Math.abs(t.pen-10)<.01?3:2)+' mm',t.pen>10));
   s.phase=q('.phase');
   s.scene.add(s.mount,s.paths);
   s.object=addMesh(s.scene,mesh,orange);
   const floor=addMesh(s.scene,groundGeo,groundMat,false);floor.position.z=-.0008;
   const grid=new T.GridHelper(4,80,0x6b869e,0x607f98);
   grid.material.opacity=.27;grid.material.transparent=true;grid.rotation.x=Math.PI/2;
   s.trash.push(grid.geometry,grid.material);s.scene.add(grid);
   const end=t.ref[t.n-1];
   const circle=new T.RingGeometry(.0488,.051,80),cm=new T.MeshBasicMaterial({color:0x92ebf3,side:T.DoubleSide});
   const goal=new T.Mesh(circle,cm);goal.position.set(end.x,end.y,.0007);
   s.paths.add(goal);s.trash.push(circle,cm);
   pathMesh(s,t.ref,.0015,0x8ff2ff,true);
   s.trace=pathMesh(s,t.actual,.0018,0xff9946,false);
   const sun=s.sun=new T.DirectionalLight(0xfff6e5,2.35);
   const mid=t.ref[0].clone().lerp(end,.5);
   sun.position.copy(mid).add(new V(-.54,-.63,1.3));sun.target.position.copy(mid);s.scene.add(sun,sun.target);
   sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);
   Object.assign(sun.shadow.camera,{left:-.6,right:.6,top:.6,bottom:-.6,near:.2,far:3.0});
   sun.shadow.camera.updateProjectionMatrix();sun.shadow.bias=-.00015;sun.shadow.normalBias=.00055;sun.shadow.radius=3;
   const rim=new T.DirectionalLight(0xb8e1ff,1.3);rim.position.set(.4,1,.75);
   s.scene.add(rim,new T.HemisphereLight(0xf4fbff,0x8eabc8,1.55));
   measure(s);
   return s;
 }
 function resize(){
   if(!panels.length)return;
   for(const s of panels){
     const r=s.canvas.parentElement.getBoundingClientRect(),w=Math.max(1,Math.round(r.width)),h=Math.max(1,Math.round(r.height));
     if(s.width!==w||s.height!==h){
       s.width=w;s.height=h;
       if(s.renderer)s.renderer.setSize(w,h,false);
       else{s.canvas.width=w*2;s.canvas.height=h*2}
     }
   }
   adjust();
 }
 function adjust(){
   if(!panels.length)return;
   const bs=panels.map(bounds),same=panels.length===2&&panels[0].t.p===panels[1].t.p;
   if(same){
     // A common framing keeps two executions of one plan aligned.
     const s=panels[0],old=s.bounds;s.bounds=old.concat(panels[1].bounds);
     bs[0]=bs[1]=bounds(s);s.bounds=old;
   }
    panels.forEach((p,i)=>{
      p.framing=bs[i];
      positionCamera(p,p.framing,p.framing.span);
    });
    requestDraw();
 }
 function resetView(){layers.follow.checked=false;zoom=1;tilt=rotateX=0;adjust()}
 function draw(s){
   const t=s.t,now=Math.min(frame,t.n-1),f=layers.active()?Math.floor(now):now,i=Math.floor(f);
   updatePose(s,f);
   if(layers.follow.checked){
     const close=layers.closeUp(s,i);
     positionCamera(s,{...s.framing,target:close.target},close.span);
   }
   const phase=t.ph.reduce((v,a)=>a[0]<=i?a[1]:v,'approach');
   const label=f>=t.n-1?'Finished':phase[0].toUpperCase()+phase.slice(1);
   s.phase.textContent=(preview?'Preview  ·  ':'')+label+'   ·   '+(f/30).toFixed(1)+' s';
   s.paths.visible=$('paths').checked;s.trace.g.setDrawRange(0,s.trace.stop[i]);
   if(s.renderer)s.renderer.render(s.scene,s.camera);else projected(s,i);
   layers.paint(s,i);
 }


 // For browsers without WebGL, use the same articulated meshes and poses on a 2D canvas.
 function projected(s,i){
   const ctx=s.ctx,t=s.t,c=s.camera,W=s.width,H=s.height;
   const u=new V();
   const project=(p)=>{const a=u.copy(p).project(c);return [(a.x+1)*W/2,(1-a.y)*H/2,a.z]};
   ctx.setTransform(2,0,0,2,0,0);
   ctx.fillStyle='#293e51';ctx.fillRect(0,0,W,H);
   function path(a,n,color,w,dash=[]){
     if(n<2)return;
     ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=w;ctx.setLineDash(dash);
     for(let j=0;j<n;j++){
       const p=project(a[j]);
       if(j===0)ctx.moveTo(p[0],p[1]);else ctx.lineTo(p[0],p[1]);
     }
     ctx.stroke();
   }
   for(let k=-24;k<=24;k++){
     path([new V(-1.2,k*.05,0),new V(1.2,k*.05,0)],2,'#3c5569',.6);
     path([new V(k*.05,-1.2,0),new V(k*.05,1.2,0)],2,'#3c5569',.6);
   }
   if(s.paths.visible){
     const g=t.ref[t.n-1],ring=Array.from({length:65},(_,k)=>new V(g.x+.05*Math.cos(Math.PI*k/32),g.y+.05*Math.sin(Math.PI*k/32),0));
     path(ring,ring.length,'#92ebf3',1.5);path(t.ref,t.n,'#8ff2ff',2,[6,4]);path(t.actual,i+1,'#ffa045',2.5);
   }
   const tris=[],v=new V(),a=new V(),b=new V(),light=new V(-.45,-.55,1).normalize();
   for(const obj of [s.object,...s.displays]){
     const p=obj.geometry.attributes.position,ind=obj.geometry.index.array;
     const world=Array.from({length:p.count},(_,j)=>new V().fromBufferAttribute(p,j).applyMatrix4(obj.matrixWorld));
     const flat=world.map(project);
     const color=obj.material.color.clone().convertLinearToSRGB().multiplyScalar(255);
     for(let j=0;j<ind.length;j+=3){
       const x=ind[j],y=ind[j+1],z=ind[j+2],u=flat[x],w=flat[y],l=flat[z];
       if((w[0]-u[0])*(l[1]-u[1])-(w[1]-u[1])*(l[0]-u[0])>=0)continue;
       const f=.65+.4*Math.max(-.4,v.crossVectors(a.subVectors(world[y],world[x]),b.subVectors(world[z],world[x])).normalize().dot(light));
       const col='rgb('+Math.round(color.r*f)+','+Math.round(color.g*f)+','+Math.round(color.b*f)+')';
       tris.push([u[2]+w[2]+l[2],u,w,l,col]);
     }
   }
   tris.sort((a,b)=>b[0]-a[0]);ctx.setLineDash([]);ctx.lineWidth=.45;
   for(const [,a,b,c,col] of tris){
     ctx.fillStyle=ctx.strokeStyle=col;ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.lineTo(c[0],c[1]);ctx.closePath();ctx.fill();ctx.stroke();
   }
 }
 const scrub=$('scrub'),play=$('play');
 let preview=false;
 function requestDraw(){
   needs=true;if(!raf)raf=requestAnimationFrame(tick);
 }
 function setPlaying(on){

   if(on){
     if(pauseActive && pauseActive!==pause)pauseActive();
     pauseActive=pause;
   }else if(pauseActive===pause)pauseActive=null;
   playing=on;stamp=0;play.title=on?'Pause':'Play';
   const label=on?'Pause':'Play';
   play.innerHTML=(on?svgPause:svgPlay)+'<span class="wide">'+label+'</span>';
   play.setAttribute('aria-label',label);
   if(on)requestDraw();
 }

 function pause(){setPlaying(false)}
 function clock(){
   scrub.value=Math.floor(frame);
   const time=(frame/30).toFixed(2)+' / '+(limit/30).toFixed(2)+' s';
   $('time').textContent=time;scrub.setAttribute('aria-valuetext',time);
   onFrame(frame,limit);
 }
 function tick(now){
   raf=0;
   if(playing){
     if(stamp)frame+=Math.min((now-stamp)/1000,.35)*30*Number($('speed').value);
     stamp=now;
     if(frame>=limit){frame=limit;setPlaying(false)}
   }
   if(needs||frame!==lastFrame){
     for(const s of panels)draw(s);
     clock();lastFrame=frame;needs=false;
   }
   if(playing)raf=requestAnimationFrame(tick);
 }
 function jump(f){
   if(play.disabled)return;preview=false;setPlaying(false);frame=lim(f,0,limit);requestDraw();
 }
 function start(){
   if(play.disabled)return;
   if(frame>=limit||preview)frame=0;
   preview=false;setPlaying(!playing);
 }
 play.onclick=start;
 $('replayStart').onclick=()=>{jump(0);if(!play.disabled)setPlaying(true)};
 scrub.oninput=()=>jump(Number(scrub.value));
 $('paths').onchange=requestDraw;
 $('reset').onclick=resetView;
 $('out').onclick=()=>{zoom=Math.max(.55,zoom/1.2);adjust()};
 $('in').onclick=()=>{zoom=Math.min(3.8,zoom*1.2);adjust()};
 window.addEventListener('resize',resize);
 document.addEventListener('visibilitychange',()=>{stamp=0});

 root.addEventListener('keydown',e=>{
   if(e.altKey||e.metaKey||e.ctrlKey||e.target.matches('input,select,textarea,summary'))return;
   if(e.key===' '){
     if(e.target.matches('button')&&e.target!==play)return;
     e.preventDefault();start();
   }else if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
     e.preventDefault();jump(Math.round(frame)+(e.key==='ArrowLeft'?-1:1));
   }
 });

 function resetPlayback(){
   rev++;pause();play.disabled=true;scrub.disabled=true;frame=limit=0;
   $('scenes').hidden=true;
   $('msg').hidden=false;
   $('msg').textContent='Loading the hand and object…';
 }
 async function show(objectId,objectName,meshData,clips,autoplay=false,previewFrame=null){
   resetPlayback();
   const seq=rev, msg=$('msg'), scenes=$('scenes');
   const isNew=lastObj!==objectId;
   try{
     const [geos,mesh,runs]=await Promise.all([handReady,isNew?geometry(meshData):objectMesh,Promise.all(clips.map(t=>trial(t,objectId)))]);
     if(seq!==rev){if(isNew)mesh.dispose();return}
     panels.forEach(dispose);panels=[];
     if(isNew){if(objectMesh)objectMesh.dispose();objectMesh=mesh;lastObj=objectId}
     panels=runs.map((t,i)=>scene({...t,objectName},i,mesh,geos));
     layers.prepare(panels);
     renderers.forEach((p,i)=>p.el.hidden=i>=panels.length);
     scenes.classList.toggle('one',panels.length===1);
     limit=Math.max(...runs.map(t=>t.n-1));scrub.max=limit;onLoad(runs);
     preview=!autoplay;
     frame=preview?lim(previewFrame??Math.round(limit*.63),0,limit):0;
     scrub.disabled=false;play.disabled=false;
     play.title=preview?'Play from the beginning':'Play or pause';msg.hidden=true;scenes.hidden=false;zoom=1;rotateX=tilt=0;resize();clock();
     if(autoplay)setPlaying(true);
   }catch(e){
     if(seq!==rev)return;
     msg.hidden=false;scenes.hidden=true;
     msg.textContent='The replay could not be opened. '+e.message;
     console.error(e);
   }
 }

 return {show,resetPlayback,pause,jump,finish:()=>jump(limit)};
 };
})();

// The released policy compares noisy executions of a single reference.
(() => {
 const $=id=>document.getElementById(id), data=recordedPairs;
 const viewer=createReplayPlayer($('replays'));
 const params=new URLSearchParams(location.search);
 let initial=params.has('frame')&&/^\d+$/.test(params.get('frame'))?Number(params.get('frame')):null;
 if(params.get('follow')==='1')$('replays').querySelector('[name=follow]').checked=true;
 let row,current=[];
 const labels=['Exact pose','Noise level 1','Noise level 2'];
 const index=new Map(data.map(x=>[x[0],x])), groups=new Map();
 const sel=$('object'), policy=$('policy'), pick=$('replay');
 const svgPlay='<svg viewBox="0 0 20 20"><path fill="currentColor" d="M5 3v14l11-7Z"/></svg>';
 function option(parent,label,value){let opt=new Option(label,value);parent.append(opt)}
 for(const r of data){
   const [id,source,name]=r;
   if(!groups.has(source)){let o=document.createElement('optgroup');o.label=source;sel.append(o);groups.set(source,o)}
   option(groups.get(source),source+' · '+name+'   /   Plan '+(r[5][0][0].p+1)+(r[5][0][0].p===r[4][0]?'   ·   Selected':''),id);
 }
 const total=data.reduce((n,r)=>n+r[5].flat().length,0);
 $('coverage').textContent=total.toLocaleString('en-US')+' representative replays cover '+data.length+' Google Scanned Objects with released Soup3. A play symbol marks a captured trial. A check or cross without a play symbol is a benchmark outcome only. Each object has six plans, each tested in three pose conditions.';
 function table(){
   const k=Number(policy.value),chosen=row[4][k],plans=row[3];
   const n=plans.filter(p=>p[k+2][0]===3).length;
   const wins=plans[chosen][k+2].slice(1).reduce((a,b)=>a+b,0);
   $('summary').textContent=n+' of 6 plans passed all rehearsals  ·  Plan '+(chosen+1)+' selected  ·  '+wins+'/3 tests passed';
   const body=$('rows');body.replaceChildren();
   plans.forEach((p,j)=>{
     const tr=document.createElement('tr'),heading=document.createElement('th');
     heading.scope='row';heading.textContent=j+1;
     if(j===chosen){
       tr.className='chosen';
       const tag=document.createElement('span');tag.className='preferred';
       tag.innerHTML='→<span class="wide"> Selected</span>';heading.append(tag);
       heading.setAttribute('aria-label','Selected plan '+(j+1));
     }
     tr.append(heading);
     for(const string of [p[0].toFixed(1)+' cm',(p[1]>0?'+':'')+p[1]+'°',p[k+2][0]+'/3']){
       const td=document.createElement('td');td.textContent=string;tr.append(td);
     }
     p[k+2].slice(1).forEach((ok,l)=>{
       const idx=current.findIndex(t=>t.p===j&&t.l===l);
       const cell=document.createElement('td'),mark=document.createElement(idx<0?'span':'button');
       mark.className='cell '+(ok?'ok':'bad');mark.textContent=ok?'✓':'×';
       const label=(ok?'Success':'Failure')+', plan '+(j+1)+', '+labels[l];
       if(idx>=0){
         mark.insertAdjacentHTML('beforeend',svgPlay);
         mark.setAttribute('aria-label','Play '+label);
         mark.setAttribute('aria-pressed',String(pick.value==='pair'?idx<2:Number(pick.value)===idx));
         mark.title='Play '+label;
         mark.addEventListener('click',()=>{
           pick.value=String(idx);show(true);
           const player=document.querySelector('.player');
           if(player.getBoundingClientRect().top<0)player.scrollIntoView({block:'center'});
         });
       }else{
         mark.setAttribute('role','img');mark.setAttribute('aria-label',label);
       }
       cell.append(mark);tr.append(cell);
     });
     body.append(tr);
   });
 }
 function describe(clips){
   let info;
   const k=Number(policy.value),wins=row[3].flatMap(p=>p[k+2].slice(1)).reduce((a,b)=>a+b,0);
   if(clips.length===2){
     info=clips[0].p===clips[1].p
        ?'Both runs follow plan '+(clips[0].p+1)+' with different pose inputs.'
        :'The runs follow different plans. Their grasps, goals or rotations may differ.';
   }else if(wins===0||wins===18){
     info='This policy '+(wins?'succeeded':'failed')+' in all 18 benchmark tests for this object. One representative run is shown.';
   }else if(current.length===1){
     info='This policy passed '+wins+' of 18 benchmark tests. Only the '+(clips[0].ok?'success':'failure')+' could be reproduced with a matching verdict.';
   }else{
     info='Showing one trial. Choose “Success vs. failure” to compare runs.';
   }
   const failed=clips.find(t=>!t.ok);
   if(failed){
     const causes=[];
     if(failed.end>=5)causes.push('missed the 5 cm target');
     if(failed.pen>10)causes.push('exceeded the 10 mm penetration limit');
     if(failed.cross)causes.push('had a detected pass-through');
     if(causes.length>0)info+=' The failed run '+causes.join(' and ')+'.';
   }
   $('info').textContent=info+' Measurements come from new MuJoCo runs.';
   $('clips').textContent='Displayed reference'+(clips.length===1?'':'s')+' for '+row[0]+' · '+clips.map(t=>t.clip+' ('+labels[t.l].toLowerCase()+', final orientation error '+t.rot.toFixed(1)+'°)').join(' · ');
 }

 function show(autoplay=false){
   const clips=pick.value==='pair'?current.slice(0,2):[current[Number(pick.value)]];
   table();describe(clips);

   viewer.show(row[0],row[2],row[6],clips,autoplay,initial);
   initial=null;
 }
 function change(){
   row=index.get(sel.value);current=row[5][Number(policy.value)];
   pick.replaceChildren();
   if(current.length>1)option(pick,'Success vs. failure','pair');
   current.forEach((t,i)=>option(pick,(t.ok?'Success':'Failure')+' · Plan '+(t.p+1)+' · '+labels[t.l],i));
   pick.disabled=current.length===1;
   show();
 }
 function step(dir,paired){
   const start=data.indexOf(row);
   for(let i=1;i<=data.length;i++){
     const candidate=data[(start+i*dir+data.length)%data.length];
     if(!paired||candidate[5][Number(policy.value)].length>1){
       sel.value=candidate[0];change();return;
     }
   }
 }
 $('next').onclick=()=>step(1,false);
 $('prev').onclick=()=>step(-1,false);

 sel.onchange=policy.onchange=change;pick.onchange=()=>show();
 sel.value='gso0656';change();
})();

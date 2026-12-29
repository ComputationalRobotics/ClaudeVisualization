// The object cloud is rigid in its own frame. Each frame stores the estimated
// pose used to produce the actor input, separate from the physical object pose.
const replaySignals = (() => {
  const V=THREE.Vector3, Q=THREE.Quaternion;
  const vec=(a,i)=>new V(a[i],a[i+1],a[i+2]);
  const norm=(a,i)=>Math.hypot(a[i],a[i+1],a[i+2]);
  const ns='http://www.w3.org/2000/svg';
  const N=n=>n.toFixed(2)+' N';
  // One file per object, shared across the viewers and usable offline.
  const files=new Map(),requests=new Map();
  function register(obj,tracks){files.set(obj,tracks)}
  function load(obj){
    if(files.has(obj))return Promise.resolve(files.get(obj));
    if(!requests.has(obj)){
      const p=new Promise((resolve,reject)=>{
        const script=document.createElement('script');
        script.src='signals/'+obj+'.js?v=dec29';
        script.onload=()=>files.has(obj)?resolve(files.get(obj)):reject(new Error('No sensor data for '+obj));
        script.onerror=()=>reject(new Error('Could not load sensor data for '+obj));
        document.head.append(script);
      });
      requests.set(obj,p);
      p.catch(()=>requests.delete(obj));
    }
    return requests.get(obj);
  }
  async function decode(obj,t,unpack){
    const key=t.signalKey||('soup-'+t.p+'-'+t.l);
    const a=new Float32Array(await unpack((await load(obj))[key]));
    const cloud=Array.from({length:t.pointCount||128},(_,i)=>vec(a,i*3));
    const frames=[];
    let o=3*cloud.length;
    for(let i=0;i<t.n;i++){
      const p=vec(a,o),q=new Q(a[o+4],a[o+5],a[o+6],a[o+3]).normalize();
      const net=norm(a,o+7),touch=a.subarray(o+10,o+15),count=a[o+15];
      o+=16;
      if(!Number.isInteger(count)||count<0||count>(a.length-o)/6)throw new Error('Incomplete force recording.');
      const contacts=[];
      for(let j=0;j<count;j++,o+=6){
        const pos=vec(a,o),force=vec(a,o+3),m=force.length();
        contacts.push({pos,force,m});
      }
      contacts.sort((a,b)=>a.m-b.m);
      frames.push({p,q,net,touch,contacts});
    }
    if(o!==a.length)throw new Error('Recording length does not match the replay.');
    return {cloud,frames};
  }

  function mount(root,redraw,seek){
    const bar=root.querySelector('.sensorBar');
    const scan=bar.querySelector('[name=scan]'),force=bar.querySelector('[name=force]'),follow=bar.querySelector('[name=follow]');
    for(const x of [scan,force,follow])x.onchange=redraw;
    const sizer=d=>Math.max(.16,1.26*d);
    function prepare(panels){
      const missing=panels.some(s=>!s.t.sensed);
      for(const input of [scan,force])input.disabled=missing;
      bar.querySelector('.sensorMessage').hidden=!missing;
      if(missing){
        for(const s of panels){
          const old=s.q('.readings');
          if(old){old.style.display='none';s.q('.forceMetrics').hidden=true}
        }
        return;
      }
      const top=Math.max(1,...panels.flatMap(s=>s.t.sensed.frames.map(f=>f.net)));
      const scale=Math.ceil(top/5)*5;
      for(const s of panels){
        const {frames}=s.t.sensed;
        const trace=frames.map((f,i)=>(i?'L':'M')+(1000*i/(frames.length-1)).toFixed(1)+' '+(42-39*f.net/scale).toFixed(2)).join('');
        const peak=frames.reduce((best,f,i)=>f.net>frames[best].net?i:best,0);
        const view=s.q('.view');
        if(!s.q('.readings')){
          view.insertAdjacentHTML('beforeend','<svg class="readings" aria-hidden="true"><path class="far"/><path class="near"/><g class="arrows"/></svg>');
          view.insertAdjacentHTML('afterend','<section class="forceMetrics tabular" hidden></section>');
        }
        const card=s.q('.forceMetrics');
        card.innerHTML='<div class="loadRow"><span><b class="loadCount"></b> contacts</span><span>Net <b class="loadNet"></b></span><span>Strongest <b class="loadMax"></b></span></div>'+
          '<div class="forcePlot"><button type="button" class="plotSeek" aria-label="Net hand force over time. Click a time to seek, or press Enter to jump to the peak.">'+
          '<svg viewBox="0 0 1000 46" preserveAspectRatio="none" aria-hidden="true"><path class="loadFill" d="'+trace+'V44H0Z"/><path class="loadLine" d="'+trace+'"/></svg><i></i></button>'+
          '<button type="button" class="forcePeak" title="Jump to peak net force">Peak '+N(frames[peak].net)+' ↗</button></div>'+
          '<div class="fingertips"><span>Tip touch (N)</span>'+['Thumb','Index','Middle','Ring','Little'].map(name=>'<span>'+name+' <b></b></span>').join('')+'</div>';
        card.querySelector('.plotSeek').onclick=e=>{
          const b=e.currentTarget.getBoundingClientRect();
          seek(e.detail?Math.round(Math.max(0,Math.min(1,(e.clientX-b.left)/b.width))*(frames.length-1)):peak);
        };
        card.querySelector('.forcePeak').onclick=()=>seek(peak);
        const qp=q=>s.q('.readings '+q);
        s.ink={svg:s.q('.readings'),far:qp('.far'),near:qp('.near'),arrows:qp('.arrows'),
          card,count:s.q('.loadCount'),net:s.q('.loadNet'),max:s.q('.loadMax'),cursor:s.q('.plotSeek i'),
          tips:card.querySelectorAll('.fingertips b')};
      }
    }
    function closeUp(s,index){
      const sphere=s.object.geometry.boundingSphere;
      const center=sphere.center.clone().applyMatrix4(s.object.matrixWorld);
      return {target:center,span:sizer(sphere.radius*2)*Math.max(1,s.height/s.width)};
    }
    function paint(s,index){
      const layer=s.ink;
      if(!layer)return;
      const f=s.t.sensed.frames[index],W=s.width,H=s.height;
      const v=new V(),M=new THREE.Matrix4().multiplyMatrices(s.camera.projectionMatrix,s.camera.matrixWorldInverse);
      function screen(x){
        v.copy(x).applyMatrix4(M);
        return [(v.x+1)*W/2,(1-v.y)*H/2,v.z];
      }
      layer.svg.setAttribute('viewBox','0 0 '+W+' '+H);
      layer.svg.style.display=(scan.checked||force.checked)?'block':'none';
      layer.card.hidden=!force.checked;
      layer.near.style.display=layer.far.style.display=scan.checked?'':'none';
      layer.arrows.style.display=force.checked?'':'none';
      if(scan.checked){
        let near='',far='';
        const w=new V(),c=new V();
        const points=s.t.sensed.cloud.map(p=>{w.copy(p).applyQuaternion(f.q).add(f.p);c.add(w);return screen(w)});
        const z0=screen(c.divideScalar(points.length))[2];
        for(const [x,y,z] of points){
          const pt='M'+x.toFixed(1)+' '+y.toFixed(1)+'h.01';
          if(z<z0)near+=pt;else far+=pt;
        }
        layer.near.setAttribute('d',near);layer.far.setAttribute('d',far);
      }
      if(!force.checked)return;
      const list=f.contacts;
      layer.count.textContent=list.length;
      layer.count.parentElement.lastChild.textContent=list.length===1?' contact':' contacts';
      layer.tips.forEach((el,i)=>el.textContent=f.touch[i].toFixed(1));
      layer.net.textContent=N(f.net);
      layer.max.textContent=list.length?N(list[list.length-1].m):'—';
      layer.cursor.style.left=100*index/(s.t.n-1)+'%';
      // Each force acts on the object. Draw the projected vector on top of both
      // surfaces so that contacts hidden by fingers remain inspectable.
      const arrows=layer.arrows;
      while(arrows.childElementCount<list.length){
        const group=document.createElementNS(ns,'g');
        group.innerHTML='<path class="rim"/><path class="shaft"/><circle r="3"/>';
        arrows.append(group);
      }
      for(const [j,g] of Array.from(arrows.children).entries()){
        g.style.display=j<list.length?'':'none';
        if(j>=list.length)continue;
        const {pos,force,m}=list[j];
        const [x,y]=screen(pos);
        const [x1,y1]=screen(pos.clone().addScaledVector(force,.012/Math.sqrt(m)));
        const dx=x1-x,dy=y1-y,L=Math.hypot(dx,dy),h=Math.min(7,L*.4);
        const path='M0 0H'+L+'M'+(L-h)+' '+(-h*.58)+'L'+L+' 0L'+(L-h)+' '+h*.58;
        g.setAttribute('transform','translate('+x+' '+y+')rotate('+(Math.atan2(dy,dx)*180/Math.PI)+')');
        g.children[0].setAttribute('d',path);
        g.children[1].setAttribute('d',path);
      }
    }
    return {prepare,paint,closeUp,follow,active:()=>scan.checked||force.checked||follow.checked};
  }
  return {register,decode,mount};
})();

'use strict';
// Each action has 128 surface samples, five tip locations, five next targets,
// and the five 129-way softmax distributions from the original policy call.
const attention=(()=>{
  const fingers=['Thumb','Index','Middle','Ring','Little'];
  const cache=new Map(), loading=new Map();
  const cv=el('scan'),ctx=cv.getContext('2d');
  let trial,data,index=0,query=0,yaw=-.69,pitch=.55,playing=false,raf=0;
  function decode(b64,signed){
    const bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
    const src=new DataView(bytes.buffer);
    return Float32Array.from({length:bytes.length/2},(_,i)=>signed?
      src.getInt16(i*2,true)/100:(src.getUint16(i*2,true)/65535)**2);
  }
  function register(id,x){
    const n=examples.find(t=>t.id===id).n;
    x.pos=decode(x.pos,true);
    x.w=decode(x.w,false);
    if(x.pos.length!==n*138*3 || x.w.length!==n*645 || x.con.length!==n || x.touch.length!==n) throw Error('Invalid attention recording');
    cache.set(id,x);
  }
  function load(id){
    if(cache.has(id)) return Promise.resolve(cache.get(id));
    if(loading.has(id))return loading.get(id);
    const p=new Promise((ok,fail)=>{
      const script=document.createElement('script');
      script.src='attention/'+id+'.js';
      script.onload=()=>cache.has(id)?ok(cache.get(id)):fail();
      script.onerror=fail;
      document.head.appendChild(script);
    });
    loading.set(id,p);
    p.then(()=>loading.delete(id),()=>loading.delete(id));
    return p;
  }
  const mass=(f,i)=>1-data.w[(f*5+i)*129+128];
  const pad=x=>Math.max(0,Math.min(1,x));
  function paint(){
    if(!data)return;
    const w=cv.clientWidth,h=cv.clientHeight;
    if(!w||!h)return;
    const dpr=Math.min(2,window.devicePixelRatio||1);
    if(cv.width!==Math.round(w*dpr)||cv.height!==Math.round(h*dpr)){
      cv.width=Math.round(w*dpr);cv.height=Math.round(h*dpr);
    }
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
    const ca=Math.cos(yaw),sa=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
    const projected=[],off=index*414;
    let radius=2;
    for(let i=0;i<138;i++){
      const p=off+3*i,x=data.pos[p],y=data.pos[p+1],z=data.pos[p+2];
      const x1=x*ca-y*sa,y1=x*sa+y*ca;
      projected.push([x1,sp*y1-cp*z,cp*y1+sp*z,i]);
      if(i<128)radius=Math.max(radius,Math.hypot(x,y,z));
    }
    // One fixed scale per clip prevents apparent size changes during a lift.
    const scale=Math.min(w*.32,h*.32)/data.radius;
    const px=p=>[w/2+p[0]*scale,h*.52+p[1]*scale];
    function line(a,b,color,dash=[],width=1){
      ctx.beginPath();ctx.setLineDash(dash);ctx.moveTo(...a);ctx.lineTo(...b);
      ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();ctx.setLineDash([]);
    }
    function dot(p,r,fill,edge,width=1){
      ctx.beginPath();ctx.arc(...p,r,0,2*Math.PI);
      if(fill){ctx.fillStyle=fill;ctx.fill();}
      if(edge){ctx.lineWidth=width;ctx.strokeStyle=edge;ctx.stroke();}
    }
    const points=projected.slice(0,128).sort((a,b)=>a[2]-b[2]);
    const start=(index*5+query)*129;
    for (const p of points){
      const weight=data.w[start+p[3]],a=pad(Math.sqrt(weight/.05));
      const light=pad(.5+p[2]/(2*radius));
      const color='rgb('+[104+151*a,176+32*a,201-123*a].map(Math.round).join(',')+')';
      ctx.globalAlpha=Math.max(.42+.58*light,a);
      dot(px(p),2.8+light*1.8+4*a,color,'#132937',1);
    }
    ctx.globalAlpha=1;
    const p=px(projected[128+query]),q=px(projected[133+query]);
    line(p,q,'#ffbfcb',[3,3],2);
    dot(q,10,null,'#ffb6d4',2);
    for(let i=0;i<5;i++){
      const p0=px(projected[i+128]);
      if(i!==query)dot(p0,3.6,'#f2fff5aa','#172e39');
    }
    dot(p,13,'#092e39cc','#6bf0bb',1.4);
    dot(p,6.5,'#6bf0bb','#0d574b',1.5);
    ctx.font='600 13px system-ui';
    ctx.textBaseline='middle';
    const name=fingers[query],tw=ctx.measureText(name).width;
    const tx=Math.max(11,Math.min(w-tw-13,p[0]+(p[0]>=w/2?31:-tw-31)));
    const ty=Math.max(49,Math.min(h-25,p[1]+(p[1]>=h/2?32:-32)));
    const onScreen=p[0]>10 && p[0]<w-10 && p[1]>10 && p[1]<h-10;
    if(onScreen){
      line(p,[p[0]>=w/2?tx-5:tx+tw+5,ty],'#8ff5d2');
      ctx.lineWidth=4;ctx.strokeStyle='#112d37';
      ctx.strokeText(name,tx,ty);ctx.fillStyle='#abffda';ctx.fillText(name,tx,ty);
    } else {
      ctx.fillStyle='#abffda';ctx.textAlign='center';ctx.fillText(name+' outside view',w/2,h-15);ctx.textAlign='start';
    }
    const length=scale>=12?2:5;
    line([17,h-26],[17+length*scale,h-26],'#d4efef',[],2);
    ctx.font='11px system-ui';ctx.fillStyle='#c1d4dc';ctx.fillText(length+' cm',17,h-14);
  }
  function update(n=index){
    if(!data)return;
    index=Math.min(trial.n-1,Math.max(0,n));
    el('time').value=index;
    el('clock').textContent=fixed(index/30)+' / '+fixed((trial.n-1)/30)+' s';
    const bars=el('fingerKeys').children;
    for(let i=0;i<5;i++){
      const b=bars[i], m=mass(index,i);
      b.setAttribute('aria-pressed',String(i===query));
      b.querySelector('i').style.width=100*m+'%';
      b.querySelector('b').textContent=fixed(100*m,1)+'%';
    }
    el('peakTouch').disabled=!data.hasTouch[query];
    el('peakTouch').textContent=data.hasTouch[query]?'Peak touch':'No touch';
    el('peakWeight').disabled=!data.hasWeight[query];
    el('peakWeight').textContent=data.hasWeight[query]?'Peak weight':'No weight';
    const offset=(index*5+query)*129;
    const highest=Math.max(...data.w.subarray(offset,offset+128));
    const metrics=[['Null weight',fixed((1-mass(index,query))*100,1)+'%'],['Top point',fixed(highest*100,1)+'%'],['Planned contact',data.con[index][query]>.5?'Yes':'No'],['Tip touch',fixed(data.touch[index][query],1)+' N']];
    el('tipStats').innerHTML=metrics.map(([l,v])=>'<div>'+l+'<b>'+v+'</b></div>').join('');
    paint();
  }
  function pause(){playing=false;cancelAnimationFrame(raf);el('play').textContent='▶ Play';}
  function play(){
    if(playing)return pause();
    if(!data)return;
    if(index===trial.n-1)update(0);
    const t=performance.now(),initial=index,rate=+el('speed').value;
    playing=true;
    el('play').textContent='Ⅱ Pause';
    function tick(time){
      if(!playing)return;
      const next=initial+Math.floor((time-t)*.03*rate);
      if(next!==index)update(next);
      if(index===trial.n-1)pause();else raf=requestAnimationFrame(tick);
    }
    raf=requestAnimationFrame(tick);
  }
  function peak(touch){
    if(!data)return;
    pause();
    const vals=data.touch.map((row,i)=>touch?row[query]:mass(i,query));
    const best=Math.max(...vals);
    if(best>0)update(vals.indexOf(best));
  }
  function reset(){yaw=-.69;pitch=.55;paint();}
  async function choose(key){
    pause();
    const choice=examples.find(v=>v.id===key)||examples[0];
    trial=choice;data=null;
    el('trial').value=trial.id;
    el('scanState').textContent='Loading recorded action steps…';
    el('trialMeta').innerHTML='<span>Final error</span><b class="down">TRPO '+fixed(trial.base)+' cm</b><b class="up">Fingertip '+fixed(trial.end)+' cm</b>';
    el('time').max=trial.n-1;
    ctx.clearRect(0,0,cv.width,cv.height);
    el('tipStats').innerHTML='';
    const controls=document.querySelectorAll('.viewer button,.viewer input');
    controls.forEach(b=>b.disabled=true);
    try{
      const v=await load(trial.id);
      if(choice!==trial)return;
      data=v;
      const points=v.pos;
      let r=0;
      for(let j=0;j<points.length;j+=414)for(let k=0;k<384;k+=3)r=Math.max(r,Math.hypot(points[j+k],points[j+k+1],points[j+k+2]));
      data.radius=Math.max(3.7,r);
      data.hasTouch=fingers.map((_,i)=>v.touch.some(row=>row[i]>0));
      data.hasWeight=fingers.map((_,i)=>v.touch.some((_,j)=>mass(j,i)>0));
      query=trial.finger;
      controls.forEach(b=>b.disabled=false);
      el('scanState').textContent='';
      update(trial.mid);reset();
    } catch(e){
      if(choice===trial)el('scanState').textContent='Recording unavailable. Reload to retry.';
    }
  }
  for (const [i,name] of fingers.entries()){
    const b=document.createElement('button');
    b.innerHTML='<span>'+name+'</span><span class="meter"><i></i></span><b></b>';
    b.onclick=()=>{query=i;update();};
    el('fingerKeys').append(b);
  }
  el('trial').innerHTML=examples.map(c=>'<option value="'+c.id+'">'+c.object+' · Seed '+c.seed+' · Pose '+(c.condition+1)+'</option>').join('');
  el('trial').onchange=e=>choose(e.target.value);
  el('time').oninput=e=>{pause();update(+e.target.value);};
  el('play').onclick=play;
  el('speed').onchange=()=>{if(playing){pause();play();}};
  el('peakWeight').onclick=()=>peak(false);
  el('peakTouch').onclick=()=>peak(true);
  el('resetView').onclick=reset;
  let drag=null;
  cv.onpointerdown=e=>{cv.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,yaw,pitch];};
  cv.onpointermove=e=>{
    if(drag){yaw=drag[2]+(e.clientX-drag[0])*.01;pitch=drag[3]+(e.clientY-drag[1])*.01;paint();}
  };
  cv.onlostpointercapture=()=>{drag=null;};
  cv.onkeydown=e=>{
    const move={ArrowLeft:[-.15,0],ArrowRight:[.15,0],ArrowUp:[0,.15],ArrowDown:[0,-.15]}[e.key];
    if(move){e.preventDefault();yaw+=move[0];pitch+=move[1];paint();}
  };
  new ResizeObserver(paint).observe(cv);
  choose(examples[0].id);
  return {register};
})();

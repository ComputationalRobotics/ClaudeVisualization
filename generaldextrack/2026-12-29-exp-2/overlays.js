'use strict';
// Replay signals are already projected through the movie camera. A single
// decoded video frame and the corresponding measurements are drawn together.
const sensorLayer = (() => {
  const width = 512, height = 384, samples = 128;
  const bar = document.getElementById('sensorBar');
  const status = document.getElementById('sensorStatus');
  const scan = bar.querySelector('[name=scan]');
  const force = bar.querySelector('[name=force]');
  const follow = bar.querySelector('[name=follow]');
  const tracks = new Map(), pending = new Map();

  function register(id, data) {
    for (const side of data.sides) {
      // Little-endian x,y pairs in sixteenths of a pixel. The high bit of
      // x marks samples nearer than the center of the point cloud.
      const bytes = Uint8Array.from(atob(side.cloud), c => c.charCodeAt(0));
      if (bytes.length !== side.frames.length * samples * 4) throw Error('Invalid cloud length');
      side.cloud = new DataView(bytes.buffer);
    }
    tracks.set(id,data);
  }
  function load(clip) {
    if (tracks.has(clip.id)) return Promise.resolve(tracks.get(clip.id));
    if (pending.has(clip.id)) return pending.get(clip.id);
    const wait = new Promise((resolve,reject) => {
      const script = document.createElement('script');
      script.src = 'signals/'+clip.id+'.js?v=forces1';
      script.onload = () => tracks.has(clip.id) ? resolve(tracks.get(clip.id)) : reject();
      script.onerror = () => reject();
      document.head.append(script);
    });
    pending.set(clip.id,wait);
    wait.then(()=>pending.delete(clip.id),()=>pending.delete(clip.id));
    return wait;
  }

  // Both layers remain visible where the hand hides the object's surface.
  function cloud(ctx, points, f, zoom) {
    const start = samples*4*f;
    const radius = Math.min(2.7,1.95*Math.sqrt(zoom))/zoom;
    for (const near of [false,true]) {
      ctx.beginPath();
      for(let j=start;j<start+samples*4;j+=4) {
        const encoded=points.getUint16(j,true);
        if (Boolean(encoded&32768)!==near) continue;
        const x=((encoded&32767)-8192)/16;
        const y=(points.getUint16(j+2,true)-8192)/16;
        const r=near?radius:.8*radius;
        ctx.moveTo(x+r,y);
        ctx.arc(x,y,r,0,2*Math.PI);
      }
      ctx.lineWidth=1.8/zoom;
      ctx.strokeStyle=near?'#003451cf':'#0034518c';
      ctx.stroke();
      ctx.fillStyle=near?'#37ebff':'#acf2ffc7';
      ctx.fill();
    }
  }

  // Each row contains net force, five touches and then zero or more
  // [x, y, projected arrow dx, dy, 3D magnitude] groups, smallest first.
  function arrows(ctx, values, zoom) {
    ctx.lineCap='round';
    ctx.lineJoin='round';
    for(let j=6;j<values.length;j+=5) {
      const dx=values[j+2],dy=values[j+3],length=Math.hypot(dx,dy);
      const head=Math.min(9/zoom,.42*length);
      ctx.save();
      ctx.translate(values[j],values[j+1]);
      ctx.rotate(Math.atan2(dy,dx));
      ctx.beginPath();
      ctx.moveTo(0,0);ctx.lineTo(length,0);
      ctx.moveTo(length-head,-head*.6);ctx.lineTo(length,0);ctx.lineTo(length-head,head*.6);
      ctx.lineWidth=6.2/zoom;ctx.strokeStyle='#580528';ctx.stroke();
      ctx.lineWidth=3.2/zoom;ctx.strokeStyle='#ff7fab';ctx.stroke();
      ctx.beginPath();
      ctx.arc(0,0,3.45/zoom,0,2*Math.PI);
      ctx.lineWidth=2.1/zoom;ctx.strokeStyle='#a10040';ctx.stroke();
      ctx.fillStyle='#fff0f7';ctx.fill();
      ctx.restore();
    }
  }

  const newtons = n => n.toFixed(2)+' N';
  function meter(pane,side,seed,seek) {
    const card = document.createElement('div');
    card.className = 'forcePanel';
    card.innerHTML='<div class="forceLine"><span class="contactCount"></span><span>Net <b class="netForce"></b></span></div>'+
      '<div class="forceLine"><span>Strongest <b class="maxForce"></b></span><button class="goPeak"></button></div>'+
      '<div class="tipReadings">'+['Thumb','Index','Middle','Ring','Little'].map(name=>'<span>'+name+'<b></b></span>').join('')+'</div>';
    pane.append(card);
    const find = name => card.querySelector('.'+name);
    const count=find('contactCount'), net=find('netForce'), strongest=find('maxForce');
    const tips=card.querySelectorAll('.tipReadings b');
    const peak=find('goPeak');
    if (side.frames[side.peak][0]>0) {
      peak.textContent='Peak '+newtons(side.frames[side.peak][0])+' ↗';
      peak.title='Show peak net force for seed '+seed+' at '+(side.peak/30).toFixed(2)+' s';
      peak.setAttribute('aria-label',peak.title);
      peak.onclick=()=>seek(side.peak);
    } else {
      peak.hidden=true;
      peak.insertAdjacentHTML('afterend','<span class="noPeak">No force recorded</span>');
    }
    return values => {
      const n=(values.length-6)/5;
      count.textContent=n+(n===1?' contact':' contacts');
      net.textContent=newtons(values[0]);
      strongest.textContent=n?newtons(values[values.length-1]):'—';
      tips.forEach((el,i)=>{el.textContent=values[i+1].toFixed(1);});
    };
  }

  function bind(clip, target, redraw, jump) {
    let data=null, closed=false;
    const panes=[...target.querySelectorAll('.pane')];
    const inputs=[scan,force,follow];
    const meters=[];
    const update=()=>{
      target.classList.toggle('showForce',Boolean(data && force.checked));
      redraw();
    };
    status.textContent='Loading overlays…';
    target.dataset.sensors='loading';
    inputs.forEach(el=>{el.disabled=true; el.onchange=update;});
    target.classList.remove('showForce');
    load(clip).then(result=>{
      if(closed)return;
      if(result.sides.length!==2 || result.sides.some(s=>s.frames.length!==clip.n)) throw Error('Frame count mismatch');
      data=result;
      panes[0].insertAdjacentHTML('beforeend',
        '<div class="forcePanel forceGuide"><b>Hand force on the object</b><span>Pick a peak to see the force plot.</span><span>Finger readings show touch in newtons.</span></div>');
      data.sides.forEach((side,i)=>meters.push(meter(panes[i+1],side,[clip.win,clip.loss][i].seed,jump)));
      inputs.forEach(el=>{el.disabled=false;});
      status.textContent='';
      target.dataset.sensors='ready';
      update();
    }).catch(()=>{
      if(closed)return;
      data=null;
      target.dataset.sensors='unavailable';
      status.textContent='Overlays unavailable. Reload to retry.';
      update();
    });
    function draw(ctx, source, i, f) {
      const z=data && follow.checked?data.zoom:1;
      const [cx,cy]=z>1?data.centers[i][f]:[width/2,height/2];
      const left=Math.max(0,Math.min(width-width/z,cx-width/(2*z)));
      const top=Math.max(0,Math.min(height-height/z,cy-height/(2*z)));
      ctx.save();
      ctx.scale(ctx.canvas.width/width,ctx.canvas.height/height);
      ctx.drawImage(source,i*width+left,top,width/z,height/z,0,0,width,height);
      if (data && i>0) {
        const side=data.sides[i-1], values=side.frames[f];
        ctx.scale(z,z);
        ctx.translate(-left,-top);
        if(scan.checked) cloud(ctx,side.cloud,f,z);
        if(force.checked) {
          arrows(ctx,values,z);
          meters[i-1](values);
        }
      }
      ctx.restore();
    }
    return {draw,close(){closed=true;}};
  }
  return {bind,register};
})();

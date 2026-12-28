(() => {
  "use strict";
  const byId = id => document.getElementById(id);
  const map = byId('archMap'), panel = byId('architecture');
  const controls = [...panel.querySelectorAll('[data-mode]')];
  const ns = 'http://www.w3.org/2000/svg';
  const inputLink = ' <a href="#policy-inputs">See all 355 values</a>.';
  const frameLink = ' <a href="#scan-frames">Follow one scan</a>.';
  // Column, lane (0 spans both), color, eyebrow, label, summary, expanded explanation.
  const views = {
    training: {
      intro:'The actor learns from two estimates of how to improve its actions.',
      loop:'TRPO updates the actor',
      nodes:{
        actor:[1,0,'plain','Policy π','Actor','355 values + points|28 corrections',
          'The actor is the policy. At each control step it combines the planned motion, current observations and PointNet features. During training, Gaussian noise around its 28 outputs explores different finger and wrist motions.'+inputLink],
        sim:[2,0,'plain','Experience','MuJoCo','2,048 environments|128 steps each',
          'MuJoCo applies the action to the next reference targets and simulates contact. It records observations, privileged states, actions, rewards and episode boundaries. Each batch adds 262,144 transitions. The critic and the world model learn from these records.'],
        value:[3,1,'real','Value V','Critic','362 values + points|Expected return',
          'The critic uses a separate PointNet and the true state vector with mass, five touch values and object height. It fits a scalar estimate of future discounted reward. This value helps compute advantages and estimates the return beyond the imagined horizon.'],
        dynamics:[3,2,'model','Dynamics','World model','State + points + action|One-step prediction',
          'The baseline model trains on the last four batches of MuJoCo experience. Its own PointNet and a 362-value privileged state describe the scene. Given a 28-value action, it predicts the state change, reward and chance of termination.'],
        gae:[4,1,'real','Simulation','GAE gradient','Rewards + values|Advantage estimate',
          'Generalized advantage estimation uses simulated rewards and changes in critic values. It increases the probability of actions that worked better than expected. The policy uses λ = 0.7. The critic fits returns with λ = 0.95.'],
        rollout:[4,2,'model','Imagination','Model gradient','8 feedback steps|Final critic value',
          'Start with a recorded action. A frozen copy of the actor responds to each predicted state and updated point cloud. Reward and survival predictions accumulate for up to eight steps, with a critic estimate at the end. The baseline differentiates the return through the first action to update the actor.'],
        update:[5,0,'plain','Optimizer','TRPO','Normalize + mix 1:1|Limit policy change',
          'Trust region policy optimization gives the two gradients equal weight after normalizing each one. It uses the Fisher matrix to scale the step and a line search to limit the change in action probabilities. The next rollout uses the updated actor.']
      },
      edges:[['actor','sim'],['sim','value'],['sim','dynamics'],['value','gae'],['dynamics','rollout'],['gae','update'],['rollout','update']],
      extra:['value','rollout'], start:'dynamics'
    },
    inference: {
      intro:'At 30 Hz the actor alone predicts corrections to the next planned pose.',
      loop:'Observe again after 1/30 s',
      nodes:{
        state:[1,1,'real','Vector','Hand + plan','Joint and object state|5 future targets',
          'The vector includes proprioception, the estimated object motion, touch, tracking errors, time and the previous action. The reference supplies targets 1, 2, 4, 8 and 16 steps ahead.'+inputLink],
        points:[1,2,'input','Geometry','Wrist frame','128 object points|64 scene slots',
          'Each step starts with the same object-local samples. The estimated object pose places them in the world. The inverse wrist transform places them in the hand frame. Each row encodes x, y, z in 10 cm units and a scene flag.'+frameLink],
        vector:[2,1,'real','Input scaling','Normalize','355 values|Frozen statistics',
          'The actor rescales the 355 vector entries using the running means and variances saved with the checkpoint. These statistics stay fixed during the test.'],
        pointnet:[2,2,'input','Per step','PointNet','192 × 4 input|256 features',
          'Every control step, a shared network maps each point from four values to 64, then to 128 features. Taking a maximum and a mean across all rows produces 256 values. The encoding changes as the scan moves relative to the hand.'+frameLink],
        policy:[3,0,'plain','Policy π','Actor','611 inputs|3 hidden layers',
          'The policy concatenates 355 normalized values and 256 pooled point features. Its hidden layers have widths 1,024, 1,024 and 512. Soup3 uses a single averaged network. Inference requires neither the world model nor the critic.'],
        corrections:[4,0,'plain','28 outputs','Corrections','22 finger joints|3 translation + 3 rotation',
          'The mean action adjusts the next planned joint angles and wrist pose. The controller clips the outputs, scales wrist corrections in the reference wrist frame and limits abrupt motion. The force guard can reduce wrist motion under load.'],
        hand:[5,0,'plain','Control','Hand + object','12 physics substeps|New observations',
          'In the benchmark, MuJoCo simulates the corrected commands for 12 substeps. The next observation reflects grip, motion and the updated pose estimate. The replay camera does not supply any of the actor’s inputs.']
      },
      edges:[['state','vector'],['points','pointnet'],['vector','policy'],['pointnet','policy'],['policy','corrections'],['corrections','hand']],
      start:'policy'
    }
  };
  let mode='training', wires, cycle, animation=0;
  function select(id){
    const item=views[mode].nodes[id];
    for (const node of map.querySelectorAll('button')) node.setAttribute('aria-pressed', String(node.dataset.node===id));
    byId('archName').textContent=item[4];
    byId('archExplain').innerHTML=item[6];
  }
  function diagram(){
    const view=views[mode];
    byId('archSummary').textContent=view.intro;
    map.replaceChildren();
    wires=document.createElementNS(ns,'svg');
    wires.setAttribute('aria-hidden','true');
    wires.classList.add('archWires');
    map.append(wires);
    for (const [id,[pos,lane,shade,tag,title,text]] of Object.entries(view.nodes)){
      const btn=document.createElement('button');
      btn.type='button';
      btn.className='archNode';
      btn.dataset.node=id;
      btn.dataset.shade=shade;
      btn.style.setProperty('--pos',pos);
      btn.style.setProperty('--lane',lane||'1 / 3');
      if(!lane) btn.dataset.center='';
      btn.innerHTML='<small>'+tag+'</small><strong>'+title+'</strong><span>'+text.replace('|','<br>')+'</span>';
      btn.onclick=()=>select(id);
      map.append(btn);
    }
    cycle=document.createElement('div');
    cycle.className='archCycle';
    cycle.textContent=view.loop;
    map.append(cycle);
    select(view.start);
    drawLinks();
  }
  function drawLinks(){
    if(mode==='scan'||!wires||!map.clientWidth)return;
    const view=views[mode], box=map.getBoundingClientRect(), vertical=matchMedia('(max-width:900px)').matches;
    const nodes={};
    for(const el of map.querySelectorAll('button')){
      const r=el.getBoundingClientRect(),l=r.left-box.left,t=r.top-box.top;
      nodes[el.dataset.node]={l,t,r:l+r.width,b:t+r.height,x:l+r.width/2,y:t+r.height/2};
    }
    const palette=['#66817e','#0a7665','#8064a8'];
    let str='<defs>'+palette.map((color,i)=>'<marker id="aw'+i+'" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path fill="'+color+'" d="M0 0L6 3L0 6Z"/></marker>').join('')+'</defs>';
    function path(d,i=0,dash=false){
      str+='<path d="'+d+'" stroke="'+palette[i]+'" fill="none" stroke-width="1.6" stroke-linejoin="round" marker-end="url(#aw'+i+')" '+(dash?'stroke-dasharray="5 4"':'')+'/>';
    }
    for(const [u,v] of view.edges){
      const a=nodes[u],b=nodes[v];
      const color=[u,v].some(id=>['rollout','dynamics'].includes(id))?2:0;
      if(vertical){
        path('M'+a.x+' '+a.b+' V'+(a.b+b.t)/2+' H'+b.x+' V'+(b.t-3),color);
      }else{
        path('M'+a.r+' '+a.y+' H'+(a.r+b.l)/2+' V'+b.y+' H'+(b.l-3),color);
      }
    }
    if(view.extra){
      const [a,b]=view.extra.map(id=>nodes[id]);
      const offset=vertical?Math.min(40,(a.r-a.l)/4):0;
      path('M'+(a.x+offset)+' '+a.b+' V'+(a.b+b.t)/2+' H'+(b.x-offset)+' V'+(b.t-3),0,true);
    }
    const last=nodes[mode==='training'?'update':'hand'];
    const y=cycle.offsetTop+cycle.offsetHeight/2;
    if(vertical){
      const x=box.width-(box.width<600?11:16);
      const end=nodes[mode==='training'?'actor':'state'];
      const start=nodes[mode==='training'?'actor':'points'];
      path('M'+last.x+' '+last.b+' V'+y+' H'+x+' V'+(start.t-9)+' H'+end.x+' V'+(end.t-2),1,true);
      if(mode==='inference')path('M'+start.x+' '+(start.t-9)+' V'+(start.t-2),1);
    }else{
      const start=nodes[mode==='training'?'actor':'points'];
      path('M'+last.x+' '+last.b+' V'+y+' H'+start.x+' V'+(start.b+3),1,true);
      if(mode==='inference'){
        const top=nodes.state;
        path('M'+start.x+' '+y+' H'+(start.l-11)+' V'+top.y+' H'+(top.l-2),1,true);
      }
    }
    wires.innerHTML=str;
  }

  // Coordinates and quantized activations from the verified GSO 0656 replay.
  const trace=gdtScanTrace,features=atob(trace.features);
  const scrub=byId('traceTime'),play=byId('tracePlay');
  const rotate=(p,q,inv=1)=>{
    const [x,y,z]=p,w=q[3],a=inv*q[4],b=inv*q[5],c=inv*q[6];
    const tx=2*(b*z-c*y),ty=2*(c*x-a*z),tz=2*(a*y-b*x);
    return [x+w*tx+b*tz-c*ty,y+w*ty+c*tx-a*tz,z+w*tz+a*ty-b*tx];
  };
  const transform=(p,q)=>rotate(p,q).map((v,i)=>v+q[i]);
  const local=(p,q)=>rotate(p.map((v,i)=>v-q[i]),q,-1);
  const projection=([x,y,z])=>[.57*x+.82*y,.35*x-.245*y-.90*z];
  function canvas(id){
    const c=byId(id),ctx=c.getContext('2d'),w=c.clientWidth,h=c.clientHeight,dpr=Math.min(2,window.devicePixelRatio||1);
    if(c.width!==Math.round(w*dpr)||c.height!==Math.round(h*dpr)){
      c.width=Math.round(w*dpr);c.height=Math.round(h*dpr);
    }
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.clearRect(0,0,w,h);
    return [ctx,w,h];
  }
  // Fit once across the entire trial, so the camera stays fixed during scrubbing.
  const sets=trace.estimated.map((q,i)=>{
    const world=trace.scan.map(p=>transform(p,q));
    return [trace.scan,world,world.map(p=>local(p,trace.wrist[i])),trace.scan.map(p=>transform(p,trace.truePose[i]))];
  });
  const bounds=[0,1,2].map(k=>{
    let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
    for(const group of sets) for(const p of (k===1?group[1].concat(group[3]):group[k])){
      const [x,y]=projection(p);
      x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
    }
    return [(x0+x1)/2,(y0+y1)/2,x1-x0,y1-y0];
  });
  function paintFrame(){
    if(mode!=='scan')return;
    const i=Number(scrub.value);
    byId('traceFrame').textContent='Frame '+i+' · '+(i/30).toFixed(2)+' s';
    const dist=Math.hypot(...trace.estimated[i].slice(0,3).map((v,j)=>v-trace.truePose[i][j]));
    byId('poseOffset').textContent='Origin offset '+(dist*1000).toFixed(1)+' mm';
    ['localCloud','worldCloud','wristCloud'].forEach((id,k)=>{
      const [ctx,w,h]=canvas(id);
      const [cx,cy,dx,dy]=bounds[k];
      const zoom=.79*Math.min(w/dx,h/dy);
      if(!zoom)return;
      ctx.lineWidth=1;ctx.strokeStyle='#dfe8e8';
      const step=.05*zoom;
      ctx.beginPath();
      for(let a=(w/2-cx*zoom)%step;a<w;a+=step){ctx.moveTo(a,0);ctx.lineTo(a,h)}
      for(let a=(h/2-cy*zoom)%step;a<h;a+=step){ctx.moveTo(0,a);ctx.lineTo(w,a)}
      ctx.stroke();
      function dots(points,color,size){
        ctx.fillStyle=color;
        for(const p of points){
          const [x,y]=projection(p);
          ctx.beginPath();ctx.arc(w/2+(x-cx)*zoom,h/2+(y-cy)*zoom,size,0,Math.PI*2);ctx.fill();
        }
      }
      if(k===1)dots(sets[i][3],'#c86a3499',w>230?2.3:1.55);
      dots(sets[i][k],'#087ca7da',w>230?2.25:1.6);
      ctx.fillStyle='#45636b';ctx.font='11px monospace';
      ctx.fillRect(10,h-12,step,1.6);ctx.fillText('5 cm',10,h-16);
    });
    const [ctx,w,h]=canvas('traceFeatures');
    const cols=w<450?64:128;
    for(let j=0;j<256;j++){
      const f=(features.charCodeAt(i*256+j)-128)/127;
      ctx.fillStyle=(f>=0?'rgba(0,111,91,':'rgba(99,58,155,')+(.085+.915*Math.pow(Math.abs(f),.4))+')';
      ctx.fillRect(j%cols*w/cols,Math.floor(j/cols)*h*cols/256,w/cols-.55,h*cols/256-1);
    }
  }
  function stop(){
    cancelAnimationFrame(animation);
    animation=0;play.textContent='Play';
  }
  play.onclick=()=>{
    if(animation){stop();return}
    if(scrub.value===scrub.max)scrub.value=0;
    const t0=performance.now()-Number(scrub.value)*1000/30;
    play.textContent='Pause';
    function tick(now){
      scrub.value=Math.floor((now-t0)*30/1000);
      paintFrame();
      if(scrub.value===scrub.max)stop();
      else animation=requestAnimationFrame(tick);
    }
    animation=requestAnimationFrame(tick);
  };
  scrub.oninput=()=>{stop();paintFrame()};
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
  function show(next){
    stop();
    mode=next;
    for(const control of controls)control.setAttribute('aria-pressed',String(control.dataset.mode===mode));
    byId('archFlow').hidden=mode==='scan';
    byId('archScan').hidden=mode!=='scan';
    if(mode==='scan')paintFrame();else diagram();
  }
  const hashes={training:'#architecture',inference:'#inference',scan:'#scan-frames'};
  for(const control of controls)control.onclick=()=>{
    show(control.dataset.mode);
    history.replaceState(history.state,'',hashes[mode]);
  };
  function onHash(){
    const view=Object.keys(hashes).find(k=>hashes[k]===location.hash);
    if(view){
      show(view);
      panel.scrollIntoView({block:'start'});
    }
  }
  if(!Object.values(hashes).includes(location.hash))show('training');
  addEventListener('hashchange',onHash);
  onHash();
  new ResizeObserver(()=>{if(mode==='scan')paintFrame();else drawLinks()}).observe(panel);
})();

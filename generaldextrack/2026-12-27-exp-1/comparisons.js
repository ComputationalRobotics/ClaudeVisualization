'use strict';
(() => {
  const rounds = {1:['h16','h32','fixed03'],2:['geoattn','errors','jacobian','geometry','history'],3:['plus'],4:['p1024']};
  const labels = {1:'Round 1',2:'Round 2',3:'Exp-1+',4:'Exp-1.1'};
  const names = {fixed03:'Fixed weight 0.3',geometry:'Privileged geometry'};
  const title = arm => names[arm] || experimentMethods[arm][0];
  const noise = ['Exact pose','Noise level 1','Noise level 2'];
  const key = (arm,item) => '#compare-'+arm+'-'+item.obj+'-'+item.seed+'-'+item.l;
  const loads = new Map();
  const shapes = new Map(recordedPairs.map(row => [row[0],row[6]]));
  // The common bundle holds the original TRPO executions and the additional GSO meshes.
  // Load only the active policy per round. Script files allow viewing offline as well.
  function load(arm){
    if(loads.has(arm)) return loads.get(arm);
    const request=new Promise((resolve,reject)=>{
      const tag=document.createElement('script');
      tag.src='replays/'+arm+'.js?v=dec29';
      tag.onload=()=>pairMedia[arm]?resolve(pairMedia[arm]):reject(new Error('Missing trial data'));
      tag.onerror=()=>reject(new Error('Unable to load '+arm+' replays'));
      document.head.append(tag);
    });
    loads.set(arm,request);
    request.catch(()=>loads.delete(arm));
    return request;
  }

  function chart(root){
    const graph=root.querySelector('.graph');
    let bars,readout,series;
    function plot(trials){
      series=trials.map(t=>t.ref.map((p,i)=>p.distanceTo(t.actual[i])*100));
      const top=Math.max(10,Math.ceil(Math.max(...series.flat())/5)*5);
      const y=v=>100-100*v/top;
      const path=s=>s.map((v,i)=>(i?'L':'M')+(1000*i/(s.length-1)).toFixed(2)+' '+y(v).toFixed(2)).join('');
      graph.innerHTML='<span class="yTop">'+top+' cm</span><span class="yZero">0</span>'+
        '<div class="plotWrap"><svg viewBox="0 0 1000 100" preserveAspectRatio="none" role="img" aria-label="TRPO and variant position errors">'+
        '<path d="M0 '+y(5)+'H1000" stroke="#849692" stroke-dasharray="5 5"/>'+
        '<path stroke="#b8462c" d="'+path(series[0])+'"/><path stroke="#057166" d="'+path(series[1])+'"/></svg>'+
        '<span class="timeCursor"></span><div class="xAxis"><span>0 s</span><span>'+((trials[0].n-1)/30).toFixed(2)+' s</span></div></div><div class="graphValues"></div>';
      bars=graph.querySelector('.timeCursor');
      readout=graph.querySelector('.graphValues');
      root.querySelector('.variantTrace').textContent=trials[1].policy;
    }
    function update(f,n){
      if(!bars||!n||!root.querySelector('.trajectory').open)return;
      const i=Math.min(n,Math.round(f));
      bars.style.left=100*f/n+'%';
      readout.textContent=(f/30).toFixed(2)+' s   ·   TRPO '+series[0][i].toFixed(2)+' cm   ·   Variant '+series[1][i].toFixed(2)+' cm';
    }
    return {update,plot};
  }

  function attach(root){
    const r=root.dataset.round,arms=rounds[r];
    const get=selector=>root.querySelector(selector);
    const template=document.getElementById('comparison-template');
    get('.viewerMount').replaceChildren(template.content.cloneNode(true));
    const playerRoot=get('.matchPlayer'), plot=chart(root);
    for(const selector of ['.player','.legend']){
      const part=document.querySelector('#replays '+selector).cloneNode(true);
      for(const node of part.querySelectorAll('[id]')){
        node.dataset.part=node.id;
        node.removeAttribute('id');
      }
      playerRoot.append(part);
    }
    get('.scenes').replaceChildren();
    get('.player').setAttribute('aria-label',labels[r]+' matched policy playback');
    if(r==='4'){
      get('[name=scan]').closest('label').append(' · 128 / 1,024');
      const help=get('.sensorBar details p');
      help.innerHTML=help.innerHTML.replace('the 128 object points','the object points (128 on the left and 1,024 on the right)');
    }
    const viewer=createReplayPlayer(playerRoot,plot.update,plot.plot);
    const select=get('.caseSelect'), actions=get('.caseActions');
    const cards=get('.methodChoices');
    const summary=get('.explanationLine');
    let arm,trial,cases,version=0,started=false;
    const compact=matchMedia('(max-width:650px)');
    function labelCases(){
      if(!cases)return;
      const i=select.selectedIndex;
      select.replaceChildren();
      cases.forEach((c,idx)=>{
        const condition=c.l?'Noise '+c.l:'Exact';
        const note=compact.matches?'Seed '+c.seed:'Plan '+(c.p+1)+'  ·  Seed '+c.seed;
        select.add(new Option('GSO '+c.obj.slice(3)+'  ·  '+note+'  ·  '+condition,idx));
      });
      if(i>=0 && i<cases.length)select.selectedIndex=i;
      if(trial)labelSelection(select.selectedIndex);
    }
    function labelSelection(i){
      const suffix=compact.matches?'  ·  Plan '+(trial.p+1)+'  ·  '+noise[trial.l]:'';
      get('.caseNumber').textContent='Case '+(i+1)+' of '+cases.length+suffix;
    }
    compact.addEventListener('change',labelCases);
    function choose(name,which=0,link=false){
      arm=name;
      const data=pairIndex[arm];
      cases=data.cases;
      for(const card of cards.children)card.setAttribute('aria-pressed',String(card.dataset.arm===arm));
      labelCases();
      get('.balance').textContent='Across all '+data.n.toLocaleString('en-US')+' selected-plan tests (252 objects × 3 pose conditions × 3 training seeds), '+title(arm)+' changed '+data.wins+' TRPO failures to successes and '+data.losses+' successes to failures. Both policies chose the same plan in '+data.sameWins+' of those wins and '+data.sameLosses+' of those losses. These counts include all four object sources.';
      selectCase(which,link);
    }
    async function selectCase(i,link){
      const request=++version;
      const c=trial=cases[i], name=title(arm);
      select.selectedIndex=i;
      const url=key(arm,c);
      if(link)history.replaceState(null,'',url);
      get('.casePermalink').href=url;
      labelSelection(i);
      get('.trialInfo').textContent='GSO '+c.obj.slice(3)+' · Training seed '+c.seed+' · Plan '+(c.p+1)+' · '+noise[c.l]+'. TRPO passed '+c.scan[0]+' of 3 scan rehearsals and '+name+' passed '+c.scan[1]+' of 3.';
      get('.recordCheck').textContent='We checked each replay against the saved benchmark and verified the starting pose and reference path across policies. The two replays share a noise condition and random seed. As the object moves, each policy receives observations of its own simulation.';
      playerRoot.setAttribute('aria-busy','true');
      viewer.resetPlayback();
      for(const btn of actions.querySelectorAll('button'))btn.disabled=true;
      get('.graph').replaceChildren();
      summary.textContent='';
      try{
        const [base,variant]=await Promise.all([load('control'),load(arm)]);
        if(request!==version)return;
        const common={p:c.p,l:c.l};
        const left={...base[c.base],...common,policy:'Original TRPO',signalKey:'control-'+c.base};
        const right={...variant[c.variant],...common,policy:name,signalKey:arm+'-'+c.variant};
        if(left.ok!==0||right.ok!==1||left.n!==right.n)throw new Error('Invalid replay pair');
        const mesh=shapes.get(c.obj)||pairMedia.shapes[c.obj];
        await viewer.show(c.obj,'GSO '+c.obj.slice(3),mesh,[left,right],false,c.focus);
        if(request!==version)return;
        if(get('.play').disabled)throw new Error('Playback unavailable');
        const reason=[];
        if(left.end>=5)reason.push('finished '+left.end.toFixed(2)+' cm from the goal');
        if(left.pen>10)reason.push('exceeded the 10 mm penetration limit ('+left.pen.toFixed(2)+' mm)');
        if(left.cross)reason.push('passed through the object');
        summary.textContent='TRPO '+reason.join(' and ')+'. '+name+' finished '+right.end.toFixed(2)+' cm from the goal and passed both contact checks.';
        if(right.archivedEnd!==undefined)summary.textContent+=' The original score was '+right.archivedEnd.toFixed(2)+' cm. Two fresh simulations both measured '+right.end.toFixed(2)+' cm.';
        playerRoot.setAttribute('aria-busy','false');
        for(const btn of actions.querySelectorAll('button'))btn.disabled=false;
      }catch(e){
        if(request!==version)return;
        get('[data-part=msg]').textContent='This pair could not be loaded. ';
        const retry=document.createElement('button');
        retry.type='button';retry.textContent='Retry';retry.onclick=()=>selectCase(i,false);
        get('[data-part=msg]').append(retry);
        console.error(e);
      }
    }
    for(const name of arms){
      const [rate,gain]=scores.exam[name].soup3;
      const b=document.createElement('button');
      b.dataset.arm=name;
      b.innerHTML='<strong>'+title(name)+'</strong><span>'+(rate*100).toFixed(1)+'% <b>+'+gain.toFixed(2)+' pp</b></span>';
      b.onclick=()=>{started=true;choose(name,0,true)};
      cards.append(b);
    }
    select.onchange=()=>selectCase(select.selectedIndex,true);
    get('.previousCase').onclick=()=>selectCase((select.selectedIndex+cases.length-1)%cases.length,true);
    get('.nextCase').onclick=()=>selectCase((select.selectedIndex+1)%cases.length,true);
    get('[data-jump=finish]').onclick=viewer.finish;
    get('[data-jump=focus]').onclick=()=>viewer.jump(trial.focus);
    const range=get('[data-part=scrub]');
    get('.trajectory').ontoggle=()=>plot.update(+range.value,+range.max);
    get('.graph').onclick=e=>{
      const area=get('.plotWrap');
      if(!area)return;
      const bounds=area.getBoundingClientRect();
      viewer.jump(Math.round((e.clientX-bounds.left)/bounds.width*range.max));
    };
    function route(){
      const hash=location.hash;
      for(const name of arms){
        const matches=pairIndex[name].cases;
        const idx=hash==='#compare-'+name?0:matches.findIndex(c=>key(name,c)===hash);
        if(idx<0)continue;
        started=true;
        if(arm!==name||idx!==select.selectedIndex)choose(name,idx);
        root.scrollIntoView({block:'start'});
        break;
      }
    }
    // Handle links from the score rows even if the same fragment is already active.
    root.closest('.chapter').addEventListener('click',event=>{
      const link=event.target.closest('.caseLink,.casePermalink');
      if(!link||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.button!==0)return;
      if(!arms.some(name=>link.hash==='#compare-'+name||link.hash.startsWith('#compare-'+name+'-')))return;
      event.preventDefault();
      if(location.hash!==link.hash) history.pushState(null,'',link.hash);
      route();
    });
    window.addEventListener('hashchange',route);
    route();
    const init=()=>{if(!started){started=true;choose(arms[0])}};
    if(!('IntersectionObserver' in window)){init();return}
    const observer=new IntersectionObserver(entries=>{
      if(entries[0].isIntersecting)init();
      else if(started)viewer.pause();
    },{rootMargin:'420px 0px'});
    observer.observe(root);
  }
  for(const root of document.querySelectorAll('.matched'))attach(root);
})();

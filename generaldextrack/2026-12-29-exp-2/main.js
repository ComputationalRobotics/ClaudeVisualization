'use strict';
const $ = id => document.getElementById(id);
const num = n => n.toLocaleString('en-US');
const fmt = (n, d = 1) => n.toFixed(d);
const pct = n => fmt(n) + '%';
const share = (n, total) => total ? pct(100 * n / total) : '—';
const wrap = (tag, content, cls = '') => '<'+tag+' class="'+cls+'">'+content+'</'+tag+'>';
const testNames = {object_test:'Unseen objects', motion_test:'New motions'};
const configs = {control:'Original · 8 steps',mix8:'Mixed · 8 steps',h32:'Original · 32 steps',mix32:'Mixed · 32 steps'};
const stages = {g5:'G5',frontier:'Frontier',swa:'SWA',t2:'T2',f:'F',soup3:'Soup3'};
const allTests = {...testNames, exam:'Planned · 252 objects',fresh_object_test:'Fresh unseen objects',fresh_non_ycb_test:'Fresh · excluding YCB',recorded_test:'Recorded sources',elevated_end_test:'Elevated endpoints',turn_return_test:'Turn and return',external:'External · Origami',validation:'Human validation'};
const lead = split => split === 'motion_test' ? 'mix32' : 'mix8';
const sources = split => study.counts.filter(r => r[split] && r.train).map(r => r.dataset);
const names = arr => Object.fromEntries(arr.map(s => [s,s]));
const trainSources = [...sources('train'),'Planned'];
const examples = {'1':'Case 1','2':'Case 2'};
const demo = (split, arm, source, index) => clips.filter(c => c.split===split && c.source===source && c.arm===arm)[Number(index)-1];
const permalink = clip => '#' + clip.id;
function dropdown(el, options, selected) {
  el.innerHTML = Object.entries(options).map(([k,v]) => '<option value="'+k+'">'+v+'</option>').join('');
  el.value = selected;
}
function choose(id, options, selected, update) {
  const node = $(id);
  const focused = node.contains(document.activeElement);
  const items = Object.entries(options).map(([key, val]) => {
    const b = document.createElement('button');
    b.setAttribute('aria-pressed', String(selected === key));
    b.textContent = val;
    b.onclick = () => { if (key !== selected) update(key); };
    return b;
  });
  node.replaceChildren(...items);
  if (focused) node.querySelector('[aria-pressed=true]').focus({preventScroll:true});
}
function table(id, headings, rows) {
  const tr = (r, head = false) => wrap('tr', r.map((v,i) => head || !i ?
    '<th scope="'+(head?'col':'row')+'">'+v+'</th>' : wrap('td',v)).join(''));
  $(id).innerHTML = '<table><thead>'+tr(headings,true)+'</thead><tbody>'+rows.map(r=>tr(r)).join('')+'</tbody></table>';
}
const link = (clip,label) => '<a href="'+permalink(clip)+'">'+label+' ↗</a>';
function switchClip(clip, user = true) {
  if (user) history.replaceState(null,'',permalink(clip));
  if (clip.split === 'train') showTraining(clip);
  else showReplay(clip);
}

// A single decoded frame drives all three panes, including when seeking.
function player(clip, target, controls, onFrame) {
  const video = document.createElement('video');
  const canvases = [...target.querySelectorAll('canvas')];
  const contexts = canvases.map(el => el.getContext('2d',{alpha:false}));
  const end = clip.n - 1, fps = 30;
  const stem = 'media/'+clip.id;
  video.playsInline = video.muted = true;
  video.preload = 'auto';
  const poster = new Image();
  let current = clip.peak, token = 0, started = false, closed = false, hasImage = false;
  controls.innerHTML = '<button type="button" class="play">▶ Play</button>'+
    '<input type="range" aria-label="Frame" min="0" max="'+end+'" step="1">'+
    '<output></output><select aria-label="Playback speed"><option value=".25">0.25×</option><option value=".5">0.5×</option><option selected value="1">1×</option><option value="1.5">1.5×</option></select>'+
    '<a href="'+stem+'.mp4" title="Open MP4" aria-label="Open MP4" target="_blank" rel="noopener">MP4 ↗</a>';
  const button = controls.querySelector('button'), slider = controls.querySelector('input');
  const rate = controls.querySelector('select'), clock = controls.querySelector('output');
  // Keep an unmarked frame so changing a layer while paused never advances
  // the recording, or draws an arrow over an earlier copy of itself.
  const still = document.createElement('canvas');
  const backing = still.getContext('2d',{alpha:false});
  let rendered = clip.peak;
  const layer = clip.arm ? sensorLayer.bind(clip, target, repaint, f => {
    $('signal').value = '3';
    refreshPlot();
    seek(f);
  }) : null;
  function display(frame) {
    current = frame;
    slider.value = frame;
    clock.textContent = fmt(frame/fps,2)+' / '+fmt(end/fps,2)+' s';
    slider.setAttribute('aria-valuetext','Frame '+frame+', '+fmt(frame/fps,2)+' seconds');
    if (onFrame) onFrame(frame);
  }
  function repaint() {
    if (!hasImage || closed) return;
    if (layer) {
      contexts.forEach((ctx,i)=>layer.draw(ctx,still,i,rendered));
      target.dataset.frame=rendered;
    } else contexts[0].drawImage(still,0,0);
  }
  function draw(source, index) {
    const w = (source.videoWidth || source.naturalWidth)/contexts.length;
    const h = source.videoHeight || source.naturalHeight;
    if (!w || !h || closed) return;
    if(still.width!==w*contexts.length || still.height!==h) {
      still.width=w*contexts.length;
      still.height=h;
    }
    backing.drawImage(source,0,0);
    hasImage = true;
    rendered=index;
    repaint();
  }
  function frame(time, decoded = false) {
    if (!started || video.readyState < 2 || closed || video.seeking) return;
    // WebM timestamps are in milliseconds. Round frame timestamps to the
    // nearest 30 Hz sample, but floor the playhead between samples.
    const f = decoded ? Math.round(time*fps) : Math.floor(time*fps+.0001);
    const index = Math.min(end,Math.max(0,f));
    draw(video,index);
    display(index);
  }
  function tick() {
    if (closed || video.paused) return;
    if (video.requestVideoFrameCallback) {
      token = video.requestVideoFrameCallback((t,info) => {
        frame(info.mediaTime,true);
        tick();
      });
    } else {
      frame(video.currentTime);
      token = requestAnimationFrame(tick);
    }
  }
  function stop() {
    if (video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(token);
    else cancelAnimationFrame(token);
  }
  function seek(f) {
    video.pause();
    started = true;
    display(Math.min(end,Math.max(0,Math.round(f))));
    if (video.readyState > 0) video.currentTime = (current+.05)/fps;
  }
  poster.onload = () => {if (!hasImage) draw(poster,clip.peak);};
  poster.src = stem+'.jpg';
  display(current);
  video.onloadedmetadata = () => {
    if (started) video.currentTime = (current+.05)/fps;
  };
  video.onseeked = video.onloadeddata = () => frame(video.currentTime);
  video.onplay = () => {button.textContent = 'Ⅱ Pause'; stop(); tick();};
  video.onpause = () => {button.textContent = '▶ Play'; stop();};
  video.onended = () => {frame(end/fps); button.textContent = '↻ Replay';};
  const failed = () => {if(!closed) {button.textContent='Use MP4 ↗'; button.onclick=()=>controls.querySelector('a').click();}};
  button.onclick = () => {
    if (!video.paused) { video.pause(); return; }
    if (!started || current === end) seek(0);
    video.play().catch(e => { if (e.name !== 'AbortError') failed(); });
  };
  slider.oninput = () => seek(+slider.value);
  rate.onchange = () => {video.playbackRate=+rate.value;};
  // These short films are under 2 MB each. Load the active film as a blob
  // for precise seeks even when a static host ignores byte-range requests.
  const request = new AbortController();
  let objectUrl;
  async function loadFilm(ext) {
    const path=stem+ext;
    button.disabled=true;
    button.textContent='Loading…';
    let src=path;
    if (location.protocol!=='file:') {
      try {
        const response=await fetch(path,{signal:request.signal});
        if (response.ok) {
          const blob=await response.blob();
          if (closed) return;
          src=objectUrl=URL.createObjectURL(blob);
        }
      } catch {
        if (closed) return;
      }
    }
    if (closed) return;
    video.onerror=()=>{
      if (closed) return;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      if (ext==='.webm') loadFilm('.mp4');
      else failed();
    };
    video.src=src;
    button.textContent='▶ Play';
    button.disabled=false;
  }
  loadFilm(video.canPlayType('video/webm; codecs="vp9"')?'.webm':'.mp4');
  return {seek, current:()=>current, close:()=>{
    closed=true;
    request.abort();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    if(layer) layer.close();
    video.pause(); stop();
    video.onerror=video.onloadeddata=video.onseeked=video.onloadedmetadata=null;
    video.removeAttribute('src');
    video.load();
  }};
}

const trainDetails = {
  Planned:'The planner generates a pick-and-place motion from a synthetic grasp. These references also formed the original training bank.',
  DexCanvas:'Human captures are reconstructed in physics. This source has many repeats per object, so we reduced its share of sampled starts.',
  DexYCB:'The capture contains tabletop clutter. We isolate the manipulating hand and its target. This is the only source of left-hand training references.',
  HOI4D:'This subset adds many distinct object assets relative to the number of recordings. We retained the rigid target and the right hand from each selected motion.',
  HOT3D:'The retargeted reference uses a tracked right hand and a rigid object from an egocentric recording. Target numbers identify individual assets.',
  HRDexDB:'The converted right-hand motions include household objects with very different shapes. Both examples show the requested motion before policy execution.',
  OakInk2:'Only seven training references survived selection. The examples use separate target assets. With so few clips, the source is sampled repeatedly.'
};
let trainPlayer, testPlayer, replay;
function showTraining(c) {
  if (trainPlayer) trainPlayer.close();
  const pick = (source,which) => switchClip(demo('train',undefined,source,which));
  choose('trainSources',names(trainSources),c.source,s=>pick(s,1));
  choose('trainSwitch',{'1':'Example 1','2':'Example 2'},demo('train',undefined,c.source,1)===c?'1':'2',i=>pick(c.source,i));
  $('trainFrame').innerHTML = '<canvas width="768" height="480" role="img" aria-label="Reference motion of '+c.object+'"></canvas>';
  trainPlayer = player(c,$('trainFrame'),$('trainControls'));
  const pairs = [['Peak rise',fmt(c.rise)+' cm'],['Peak turn',fmt(c.turn,0)+'°'],['Path length',fmt(c.distance)+' cm'],['Final displacement',fmt(c.travel)+' cm']];
  $('trainInfo').innerHTML = '<h3>'+c.object+'</h3><div class="muted">'+[c.source,c.side+' hand',c.action,fmt((c.n-1)/30,2)+' s'].filter(Boolean).join(' · ')+'</div><p>'+trainDetails[c.source]+'</p><dl>'+pairs.map(p=>wrap('div',wrap('dt',p[0])+wrap('dd',p[1]))).join('')+'</dl>';
  $('trainLink').href=permalink(c);
}

// Time series omit the reset frame. The x axis uses original 30 Hz frame numbers.
const signals = [
  [' cm',5,'Error between the simulated and requested centers of mass. Reaching 5 cm at any frame fails the full path.'],
  ['°',30,'Angular distance from the target orientation. A full-path pass allows up to 30°. The endpoint rule ignores orientation.'],
  [' cm',null,'Vertical displacement from each object’s initial center. The dashed curve is the requested rise.'],
  [' N',null,'Magnitude of the net hand–object contact force at the sampled simulation substep. Opposing forces can cancel. This signal cannot measure grip strength.']
];
let updateCursor = ()=>{};
function chart(c) {
  const s=+$('signal').value, [unit,limit,tip]=signals[s];
  const data = [
    [c.win.plots[s],'#08786b','Pass · '+c.win.seed],
    [c.loss.plots[s],'#b34624','Fail · '+c.loss.seed]
  ];
  if (s===2) data.push([c.goal,'#405371','Reference']);
  const vals=data.flatMap(d=>d[0]);
  const low=Math.min(0,Math.floor(Math.min(...vals))), high=Math.max(1,...vals,limit)*1.08;
  const node=$('chart'), w=Math.max(245,Math.floor(node.getBoundingClientRect().width)), h=172;
  const x=i=>40+(w-50)*i/(c.n-1), y=v=>10+(high-v)/(high-low)*(h-37);
  const line=(x0,y0,x1,y1,attr='')=>'<line x1="'+x0+'" x2="'+x1+'" y1="'+y0+'" y2="'+y1+'" '+attr+'/>';
  const label=(cx,cy,txt,anchor='end')=>'<text x="'+cx+'" y="'+cy+'" text-anchor="'+anchor+'">'+txt+'</text>';
  node.setAttribute('viewBox','0 0 '+w+' '+h);
  let svg='';
  for(let i=0;i<=4;i++){
    const f=i*(c.n-1)/4, v=low+i*(high-low)/4;
    svg+=line(x(0),y(v),w-10,y(v),'stroke="#dbe4e3"')+label(34,y(v)+4,fmt(v,high<12?1:0));
    svg+=label(x(f),h-5,fmt(f/30,i===0?0:2)+'s',i===0?'start':i===4?'end':'middle');
  }
  if (limit) svg+=line(x(0),y(limit),w-10,y(limit),'stroke="#6f7d84" stroke-width="1.5" stroke-dasharray="5 4"');
  for (const [values,color] of data) {
    const points=values.map((v,i)=>fmt(x(i+1))+','+fmt(y(v))).join(' ');
    svg+='<polyline fill="none" stroke="'+color+'" stroke-width="2.4" stroke-linejoin="round" points="'+points+'" '+(values===c.goal?'stroke-dasharray="4 4"':'')+'/>';
  }
  svg+=line(0,5,0,h-27,'id="cursor" stroke="#192d34" stroke-width="1.4"');
  node.innerHTML=svg;
  $('chartKey').innerHTML = data.map((d,i)=>'<span style="color:'+d[1]+'">'+d[2]+' <b id="read'+i+'"></b></span>').join('')+
    (limit?'<span>┄ Limit '+limit+unit+'</span>':'');
  $('chartTip').textContent=tip;
  updateCursor=f=>{
    $('cursor').setAttribute('transform','translate('+x(f)+' 0)');
    data.forEach((d,i)=>{$('read'+i).textContent=f?fmt(d[0][f-1],2)+unit:'—';});
  };
  node.onclick=e=>{
    const r=node.getBoundingClientRect();
    testPlayer.seek(((e.clientX-r.left)*w/r.width-40)/(w-50)*(c.n-1));
  };
}
const reasons={full:'Full path',both:'Both errors',rotation:'Orientation only',translation:'Position only',low:'Low rise',fell:'Lost height',far:'Other position miss',contact:'Contact violation'};
function describe(c) {
  const {win:a,loss:b}=c;
  let ok=a.path?'The object stayed within both path limits.':'The endpoint passed, but '+({rotation:'orientation exceeded 30°',translation:'position error reached 5 cm',both:'both path limits were violated'}[a.reason])+'.';
  if (a.actual<5 && c.rise>=5) ok+=' The object rose '+fmt(a.actual)+' cm against a requested '+fmt(c.rise)+' cm.';
  const contact = [b.pen>10?'penetration reached '+fmt(b.pen,2)+' mm':'',b.flips?'a pass-through was detected':''].filter(Boolean).join(' and ');
  let fail={
    low:'The object rose only '+fmt(b.actual)+' cm. The reference rose '+fmt(c.rise)+' cm.',
    fell:'The object rose '+fmt(b.actual)+' cm and ended '+fmt(b.endHeight)+' cm relative to its start. The target finished '+fmt(c.endRise)+' cm higher than its start.',
    far:'The final position missed by '+fmt(b.end,2)+' cm. The largest gap was '+fmt(b.maxCm)+' cm at '+fmt(b.peak/30,2)+' s.',
    contact:'The final position was within 5 cm, but '+contact+'.'
  }[b.reason];
  if (contact && b.reason!=='contact') fail+=' In addition, '+contact+'.';
  return '<p><b>Seed '+a.seed+' · '+(a.path?'Full path':'Endpoint only')+'</b> '+ok+'</p><p><b>Seed '+b.seed+' · '+reasons[b.reason]+'</b> '+fail+'</p>';
}
function pane(label,side,cls,hint) {
  return '<div class="pane '+cls+'"><div class="paneHead"><b>'+label+'</b><span>'+side+'</span></div><canvas width="1024" height="768" role="img" aria-label="'+label+' · '+side+'"></canvas><div class="paneData">'+hint+'</div></div>';
}
function showReplay(c) {
  if(testPlayer) testPlayer.close();
  replay=c;
  const {win,loss,source,split,arm}=c;
  const pick=(sp,a,s,i=1)=>switchClip(demo(sp,a,s,i));
  choose('testSwitch',testNames,split,sp=>pick(sp,lead(sp),sources(sp).includes(source)?source:sources(sp)[0]));
  choose('testSources',names(sources(split)),source,s=>pick(split,arm,s));
  choose('exampleSwitch',examples,c.id.slice(-1),i=>pick(split,arm,source,i));
  $('replayArm').value=arm;
  $('replayArm').onchange=e=>pick(split,e.target.value,source);
  $('caseLink').href=permalink(c);
  $('caseTitle').textContent=c.object;
  $('caseMeta').textContent=source+' · '+c.side+' hand · '+fmt((c.n-1)/30,2)+' s · '+testNames[split].toLowerCase();
  const stat=v=>'Final error <b>'+fmt(v.end,2)+' cm</b> · Peak <b>'+fmt(v.maxCm)+' cm</b>';
  $('triptych').innerHTML=pane('Reference','Target motion','ref','Peak rise <b>'+fmt(c.rise)+' cm</b> · Turn <b>'+fmt(c.turn,0)+'°</b>')+
    pane(win.path?'Full-path pass':'Endpoint only','Seed '+win.seed,'win',stat(win))+
    pane('Endpoint fail','Seed '+loss.seed,'loss',stat(loss));
  $('caseNote').innerHTML=describe(c);
  const jump=$('jumpTimes');
  jump.replaceChildren();
  for(const [label,f] of [['First path error',loss.first],['Largest gap',loss.peak],['Finish',c.n-1]]) {
    if(f===null) continue;
    const b=document.createElement('button');
    b.textContent=label;
    b.title='Failed seed · '+fmt(f/30,2)+' s';
    b.onclick=()=>testPlayer.seek(f);
    jump.append(b);
  }
  chart(c);
  testPlayer=player(c,$('triptych'),$('replayControls'),f=>updateCursor(f));
  // Keep the breakdown aligned when navigating between replay cases.
  $('whyTest').value=split;
  $('whyArm').value=arm;
  setWhySources('All');
}
function refreshPlot() {
  chart(replay);
  updateCursor(testPlayer.current());
}
$('signal').onchange=refreshPlot;
window.addEventListener('resize',refreshPlot);

const failedKeys=['low','fell','far','contact'], passedKeys=['full','translation','rotation','both'];
function bars(m,keys,title,n,cls) {
  const rows=keys.map(key=>{
    const k=m[key]||0;
    return '<div class="datum"><span>'+reasons[key]+'</span><div class="meter"><i style="width:'+100*k/n+'%"></i></div><b>'+num(k)+'</b><span>'+share(k,n)+'</span></div>';
  });
  return '<div class="group '+cls+'"><h4>'+num(n)+' '+title+'</h4>'+rows.join('')+'</div>';
}
function setWhySources(source) {
  dropdown($('whySource'),{All:'All sources',...names(sources($('whyTest').value))},source);
  breakdown();
}
function breakdown() {
  const split=$('whyTest').value, arm=$('whyArm').value, source=$('whySource').value;
  const group=study.outcomes[split][arm], m=group[source], n=m.n, ep=m.endpoint, nf=n-ep;
  const top=Object.entries(group).map(([s,v])=>{
    const worst=failedKeys.reduce((a,b)=>(v[a]||0)>=(v[b]||0)?a:b);
    const active=s===source;
    const label=s==='All'?'All sources':s;
    const trigger='<button data-source="'+s+'" aria-pressed="'+active+'">'+label+'</button>';
    return [trigger,num(v.clips),v.identities,pct(v.success),pct(v.path),reasons[worst]+' ('+num(v[worst])+')',s==='All'?'—':link(demo(split,arm,s,1),'Replay')];
  });
  const when = m.cross ? 'Among '+num(m.cross)+' endpoint failures with a path error, '+share(m.early||0,m.cross)+' first crossed a path limit by halfway through the motion. The median first error came '+fmt(m.median)+'% into the motion.' : '';
  const deep=m.deep||0, flips=m.flips||0;
  const stats='<div class="scope"><b>'+(source==='All'?'All sources':source)+' · '+num(n)+' trials</b><span>'+num(m.clips)+' clips × 3 seeds · '+share(ep,n)+' passed the endpoint · '+share(m.full||0,n)+' passed the full path</span></div>';
  const timing = m.low ? '<b>Force during the lift</b> Of '+num(m.low)+' low-rise failures, '+num(m.lowAny)+' registered force at least once. '+num(m.lowBeforeNoDuring)+' registered force before the target rose 5 cm and none while it was elevated. '+num(m.lowDuring)+' registered force during elevation.' : '<b>Force during the lift</b> This subset has no low-rise endpoint failures.';
  const comparison = m.fullLift ? ' Among full-path passes with a requested lift, '+num(m.fullDuring)+' of '+num(m.fullLift)+' registered force during elevation.' : '';
  $('whyStats').innerHTML=stats+'<div class="duo">'+bars(m,failedKeys,'endpoint failures',nf,'lost')+bars(m,passedKeys,'endpoint passes',ep,'won')+'</div>'+
    '<div class="observations"><p><b>Timing</b> '+when+'</p>'+
    '<p><b>Missed lifts</b> In '+num(m.shortpass||0)+' of '+num(ep)+' endpoint passes the object rose less than 5 cm while the reference rose at least 5 cm.</p>'+
    '<p><b>Contact</b> '+num(deep)+' trials exceeded 10 mm penetration and '+num(flips)+' had a pass-through. '+num((m.physics||0)-(m.contact||0))+' trials with a contact violation also missed the final position.</p></div>'+
    '<div class="forceNote">'+timing+comparison+'</div>';
  table('whySources',['Source','Clips','Identities','Endpoint','Full path','Most common failure','Example'],top);
  $('whySources').querySelectorAll('button').forEach(btn=>btn.onclick=()=>{
    $('whySource').value=btn.dataset.source;
    breakdown();
    $('whyStats').scrollIntoView({block:'nearest'});
    $('whySources').querySelector('[aria-pressed=true]').focus({preventScroll:true});
  });
}
$('whyTest').onchange=e=>{
  $('whyArm').value=lead(e.target.value);
  setWhySources('All');
};
$('whyArm').onchange=$('whySource').onchange=breakdown;

function sourcesTables() {
  const parts=study.exposure.map(p=>{
    const s=p.source==='planned'?'Planned':p.source;
    const m=study.counts.find(r=>r.dataset===s);
    return [link(demo('train',undefined,s,1),s),num(m?m.train:11245),m?m.assets:564,...[p.target,p.starts,p.steps].map(r=>fmt(r*100,2)+'%')];
  });
  const planned=study.exposure[0];
  parts.push(['Human total','17,985','206','40.00%',fmt(100*(1-planned.starts),2)+'%',fmt(100*(1-planned.steps),2)+'%']);
  table('trainTable',['Source','G5 clips','G5 assets','Target starts','Actual starts','Actual steps'],parts);
  const cols=['train','validation','object_test','motion_test','external'];
  const rows=study.counts.map(r=>[r.dataset,...cols.map(k=>num(r[k]))]);
  rows.push(['Total',...cols.map(k=>num(study.counts.reduce((v,r)=>v+r[k],0)))]);
  table('splitTable',['Source','Train','Validation','Unseen objects','New motions','External'],rows);
}
function scoreGrid(id,labels,rows) {
  const max=labels.map((_,i)=>Math.max(...rows.map(r=>r[i])));
  const body=rows.map((values,i)=>[Object.values(configs)[i],...values.map((v,j)=> v===max[j]?wrap('strong',pct(v),'best'):pct(v))]);
  table(id,['Training',...labels],body);
}
const configsList = Object.keys(configs);
function scores() {
  const split=$('scoreSplit').value, exam=split==='exam', s=study.scores[split];
  for (const id of ['scoreWeight','scoreMeasure']) $(id).disabled=exam;
  if(exam) $('scoreMeasure').value=$('scoreWeight').value=0;
  const key=+$('scoreWeight').value + +$('scoreMeasure').value;
  scoreGrid('scoreTable',Object.values(stages),configsList.map(a=>Object.keys(stages).map(g=>s[a][g][key])));
  const [, , , , n,k]=s.mix8.soup3;
  $('scoreText').textContent=exam?'252 objects × 3 pose conditions × 3 seeds per recipe. The original benchmark reports endpoint success for the selected plans.':
    num(n)+' clips · '+k+' identities · 3 seeds. '+(key>=2?'Every clip has equal weight. Sources with many clips contribute more.':'Each identity has equal weight regardless of its clip count.')+' Green marks the highest mean at each stage.';
}
function results() {
  const headline=configsList.map(a=>['object_test','motion_test','exam'].flatMap(s=>study.scores[s][a].soup3.slice(0,s==='exam'?1:2)));
  scoreGrid('leaderboard',['Unseen · end','Unseen · path','Motion · end','Motion · path','252 objects'],headline);
  dropdown($('scoreSplit'),allTests,'object_test');
  for(const id of ['scoreSplit','scoreMeasure','scoreWeight']) $(id).onchange=scores;
  scores();
}
function openLink(initial=false) {
  const hash=location.hash.slice(1), c=clips.find(v=>v.id===hash);
  if(initial){
    sourcesTables();
    results();
    showTraining(c?.split==='train'?c:clips[0]);
    showReplay(c?.arm?c:demo('object_test','mix8','DexCanvas',1));
  } else if(c) switchClip(c,false);
  const section=c?$(c.split==='train'?'training':'replays'):$(hash);
  if(section) requestAnimationFrame(()=>section.scrollIntoView());
}
window.addEventListener('hashchange',()=>openLink());
document.addEventListener('click',e=>{
  const link=e.target.closest('a');
  if (link && location.hash && link.getAttribute('href')===location.hash && !e.metaKey && !e.ctrlKey){
    e.preventDefault();
    const c=clips.find(v=>permalink(v)===location.hash);
    if (c) $(c.split==='train'?'training':'replays').scrollIntoView();
    else $(location.hash.slice(1))?.scrollIntoView();
  }
});
openLink(true);

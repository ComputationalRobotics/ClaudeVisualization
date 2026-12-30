'use strict';
const experimentMethods={
  dmlp8:['Direct MLP · 8','A shared four-layer MLP receives the starting state and scan features, an eight-action sequence with future entries zeroed and a one-hot forecast step. Each hidden layer has 2,048 units.'],
  dt8:['Direct Transformer · 8','Three causal decoder blocks process eight action tokens. Each block has eight attention heads, cross-attention to four initial-state tokens and a 2,048-unit feed-forward layer.'],
  dt16:['Direct Transformer · 16','Extend the action sequence and training targets to 16 steps. Each forecast uses the starting observation and the actions up to that step.'],
  dt16j:['Direct Transformer · 16 + Jacobian','Add a training loss on the predicted response to changing the first action. Paired MuJoCo simulations perturb that action in opposite directions and hold the following 15 actions fixed.'],
  dt32:['Direct Transformer · 32','Use 32 action tokens. Fit all forecasts in parallel on recorded actions and cache keys and values as the actor chooses actions during imagination.'],
  frozen:['Frozen PointNet','Keep the initial random PointNet weights fixed from G5 onward. Train the rest of the actor normally.'],
  wide:['Wide PointNet','Increase point widths to 128 and 256, concatenate max and mean pooling, then project 512 features to 256.'],
  local:['Local Point Transformer','Each object point attends to 12 neighbors including itself. Attention scores and values depend on the relative positions. Scene slots pool separately.'],
  setattn:['Set Transformer','Eight learned vectors attend to the point set. Each point reads the shared memory. Four learned queries pool the updated point features.'],
  finger:['Fingertip cross-attention','Five fingertip queries use pose, planned contact and measured touch. A 2 cm distance bias favors nearby points. A null token can receive attention. The five summaries add a local correction to PointNet.'],
  patch:['Patch Transformer','Select twelve centers by farthest-point sampling. Encode sixteen nearby points per center with a small PointNet. Two four-head self-attention layers mix the patches.'],
  masked:['Masked reconstruction','Train the Patch Transformer to reconstruct six hidden patches using a symmetric Chamfer loss. The decoder is removed for deployment.'],
  plus:['Exp-1+ · Combined','Use 16 imagined steps. The world model combines privileged geometry, fingertip attention and eight steps of prediction errors. A directional derivative loss uses 8,192 additional perturbed MuJoCo steps per update. The deployed actor still sees 128 object points.'],
  p256:['256 points','Give the actor all 256 cached object samples. The first 128 match the baseline. Keep the PointNet architecture and all optimizer settings fixed.'],
  p512:['512 points','Add 256 surface samples, drawn by triangle area with a fixed per-object seed. Use all 512 points in actor updates, imagined actions and testing.'],
  p1024:['1,024 points','Add another 512 surface samples. The actor encodes 1,024 object points and 64 scene slots at every step. The critic and world model keep their original 128 object points.'],
  control:['Original TRPO','Equal normalized GAE and model gradients, one-step model loss, eight imagined steps and gradients through the first policy action.'],
  h16:['16-step imagination','Double the imagined rollout from 8 to 16 steps. Keep the one-step model loss and first-action policy gradient.'],
  h32:['32-step imagination','Imagine 32 steps, four times the baseline horizon. Keep the same model loss and gradient rule.'],
  ar4:['4-step autoregressive loss','Feed each predicted state back into the model for four recorded actions. Fit the sequence and mask transitions across episode resets. Imagination stays at eight steps.'],
  ar8:['8-step autoregressive loss','Train on eight successive predictions using the recorded actions. This doubles the sequence length of the four-step loss and leaves imagination unchanged.'],
  bptt:['Full actor backpropagation','Differentiate through every policy application in the eight-step imagined rollout. The actor now receives a gradient at each imagined step.'],
  reference:['Analytic reference','Compute timing and known future target features directly from the plan in the predicted wrist frame. The model can focus on the remaining state.'],
  gate:['Adaptive gradient weight','Scale the model gradient by reward R² clipped to [0, 1], divided by one plus normalized transition loss on fresh experience. Begin each stage with GAE alone.'],
  fixed03:['Fixed gradient weight','Set the normalized model gradient coefficient to 0.3 throughout. This tests whether simply using less model gradient accounts for the adaptive result.'],
  jacobian:['Jacobian supervision','Probe MuJoCo one step at actions shifted by ±0.02 along a random unit direction. Match the model’s directional response to the centered difference on 86 physical features with a smooth L1 loss weighted by 0.25. These are finite perturbations.'],
  errors:['Prediction error history','Encode the last eight realized state errors, actions and validity masks. Subtract the earlier detached prediction from the observed next state, scale the errors and hold this context fixed during imagination. Reset memory between episodes.'],
  history:['State and action history','Use the same eight-token encoder and masks, replacing prediction errors with physical states before each action. This tests how much ordinary memory helps.'],
  geometry:['Privileged geometry','Find the nearest of 256 surface samples from the simulator collision pieces for each fingertip. Recompute displacement, distance, normal and tangent-plane offset as the predicted poses change.'],
  attention:['Fingertip attention','Query 128 observed object points from each fingertip using position, touch and finger identity. A 2 cm Gaussian bias favors nearby points. A null token allows no match.'],
  geoattn:['Geometry + attention','Give the world model both the privileged collision features and the separate attention features from the observed cloud. Keep the policy inputs fixed.']
 };
(() => {
 const methods=experimentMethods;
 const rounds=[[],['control','h16','h32','ar4','ar8','bptt','reference','gate','fixed03'],['control','jacobian','errors','history','geometry','attention','geoattn'],['control','h16','h32','geoattn','plus'],['control','p256','p512','p1024'],
   ['control','dmlp8','dt8','dt16','dt16j','dt32','ar8','h16','h32'],
   ['control','frozen','wide','local','setattn','finger','patch','masked']];
 const labels=['','Round 1','Round 2','Exp-1+','Exp-1.1','Exp-1.2','Exp-1.3'];
 const metrics={
  exam:['Selected plan · 252 objects','79.0%'],all_plans:['All six plans · 252 objects','72.5%'],planned:['Clean planned · 96','76.0%'],
  human:['Human endpoint · 99','24.2%'],human_path:['Human full path · 99','4.0%'],dexycb:['DexYCB endpoint · 17','5.9%']
 };
 const checkpoints={g5:'G5',frontier:'Frontier',swa:'SWA',t2:'T2',f:'F',soup3:'Soup3'};
 const percent=(x,precision=1)=>(x*100).toFixed(precision)+'%';
 const delta=x=>Math.abs(x)<.005?'0.00':(x>0?'+':'−')+Math.abs(x).toFixed(2);
 const tone=x=>Math.abs(x)<.005?'':x>0?'up':'down';
 document.querySelector('#reference').innerHTML=Object.entries(metrics).map(([m,[title,r]])=>
  '<tr><th>'+title.replace(' objects','')+'</th><td>'+r+'</td><td>'+percent(scores[m].control.soup3[0])+'</td></tr>').join('');
 function table(items,metric,stage,precision){
  return '<table class="plain stages"><caption>Success by training checkpoint · mean of three seeds</caption><thead><tr><th>Variant</th>'+
    Object.values(checkpoints).map(s=>'<th>'+s+'</th>').join('')+'</tr></thead><tbody>'+
    items.map(a=>'<tr><th>'+methods[a][0]+'</th>'+Object.keys(checkpoints).map(s=>'<td class="'+(stage===s?'selected':'')+'">'+percent(scores[metric][a][s][0],precision)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
 }
 function listOptions(dict){return Object.entries(dict).map(([value,name])=>'<option value="'+value+'">'+(Array.isArray(name)?name[0]:name)+'</option>').join('')}
 for(const board of document.querySelectorAll('.board')){
  const round=Number(board.dataset.round),items=rounds[round],precision=round>=5?2:1;
  board.innerHTML='<div class="switches"><label class="field">Test measure<select class="metric">'+listOptions(metrics)+'</select></label>'+
   '<label class="field">Checkpoint<select class="stage">'+listOptions(checkpoints)+'</select></label>'+
   '<button class="sort" aria-pressed="false">Rank by score ↓</button></div><div class="boardbody" aria-live="polite"></div>';
  const metric=board.querySelector('.metric'),stage=board.querySelector('.stage'),sort=board.querySelector('.sort'),body=board.querySelector('.boardbody');
  stage.value='soup3';
  const expanded=new Set();
  function draw(){
   const m=metric.value,s=stage.value,map=scores[m],point=a=>map[a][s];
   const order=items.slice(1);
   if(sort.getAttribute('aria-pressed')==='true')order.sort((a,b)=>point(b)[0]-point(a)[0]);
   const ci=point(order[0])[3]!==null;
   const bound=Math.max(2,...order.flatMap(a=>point(a).slice(3,5).concat(point(a)[1]).map(x=>Math.abs(x))));
   const limit=Math.ceil(bound/2)*2;
   const pos=x=>50+47*x/limit;
   const plotted=['control',...order];
   body.innerHTML='<div class="plotHead"><span>Algorithm · '+checkpoints[s]+'</span><span>Success</span><span>Δ (pp)</span><div><span>−'+limit+'</span><span>0</span><span>+'+limit+'</span></div><span>'+(ci?'95% interval (pp)':'Seeds ahead')+'</span></div>'+
    plotted.map(a=>{
     const [rate,d,w,lo,hi,...seeds]=point(a),base=a==='control';
     const anchor=round===5&&a.startsWith('d')?'model-'+a:round===6?'encoder-'+a:'';
     const link=anchor?'<a class="caseLink" href="../2026-12-29-architectures/#'+anchor+'">Explore this architecture →</a>':pairIndex[a]?'<a class="caseLink" href="#compare-'+a+'">Watch final object tests where TRPO failed and this policy succeeded →</a>':'';
     const label=base&&round===4?'Original TRPO · 128 points':base&&round===5?'TRPO · One-step model, 8':base&&round===6?'TRPO · Original PointNet':methods[a][0];
     const sign=tone(d),limits=base?'Control':ci?delta(lo)+' to '+delta(hi):w+' / 3';
     const bars='<span class="plot '+sign+'" aria-hidden="true">'+(lo==null?'':'<i style="left:'+pos(lo)+'%;width:'+(pos(hi)-pos(lo))+'%"></i>')+'<b style="left:'+pos(d)+'%"></b></span>';
     return '<details data-id="'+a+'" class="method '+(base?'control':'')+'" '+(expanded.has(a)?'open':'')+'><summary><span class="methodTitle">'+label+'</span>'+
      '<strong>'+percent(rate,precision)+'</strong><span class="change '+sign+'">'+(base?'—':delta(d))+'</span>'+bars+'<span class="interval">'+limits+'</span></summary>'+
      '<div class="explain"><p>'+methods[a][1]+'</p><div class="seeds">'+seeds.map((r,i)=>'<span>Seed '+[17,39,83][i]+' <b>'+percent(r,precision)+'</b></span>').join('')+
      (base?'':'<span>Ahead in <b>'+w+' of 3</b> seeds</span>')+'</div>'+link+'</div></details>';
    }).join('')+'<p class="guide">Select a row to see the algorithm and seed scores. Dots show the change from the matched control in percentage points. '+(ci?'Lines show paired 95% intervals.':'Intervals were not estimated for this measure.')+'</p>'+
    '<details class="expand" data-id="matrix" '+(expanded.has('matrix')?'open':'')+'><summary>Compare all six checkpoints</summary><div class="scroll" tabindex="0" role="region" aria-label="'+labels[round]+' checkpoint scores">'+table(plotted,m,s,precision)+'</div><p class="aside">T2 and F are parallel branches from SWA. Soup3 averages SWA, T2 and F.</p></details>';
   for(const el of body.querySelectorAll('details'))el.addEventListener('toggle',()=>{
    if(el.isConnected)el.open?expanded.add(el.dataset.id):expanded.delete(el.dataset.id);
   });
  }
  metric.onchange=stage.onchange=draw;
  sort.onclick=()=>{const on=sort.getAttribute('aria-pressed')==='true';sort.setAttribute('aria-pressed',String(!on));sort.textContent=on?'Rank by score ↓':'Restore order ↺';draw()};
  draw();
 }
 function revealInputs(){
   if(location.hash==='#policy-inputs')document.getElementById('policy-inputs').open=true;
 }
 window.addEventListener('hashchange',revealInputs);
 revealInputs();
})();

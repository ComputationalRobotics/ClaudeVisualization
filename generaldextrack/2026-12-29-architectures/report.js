'use strict';
const el=id=>document.getElementById(id);
const fixed=(x,n=2)=>x.toFixed(n).replace('-','−');
const pct=x=>fixed(100*x)+'%';
const pp=x=>(x>0?'+':'')+fixed(x);
const complete=row=>row?.length===3 && row.every(v=>Number.isFinite(v));
const mean=row=>row.reduce((x,y)=>x+y,0)/row.length;
const sizes={control:8640,frozen:8640,wide:164992,local:31907,setattn:52576,finger:36576,patch:44192,masked:44192};
const names={control:'TRPO · PointNet',dmlp8:'Direct MLP · 8',dt8:'Transformer · 8',dt16:'Transformer · 16',dt16j:'Transformer · 16 + Jacobian',dt32:'Transformer · 32',ar8:'Autoregressive loss · 8',h16:'One-step model · 16',h32:'One-step model · 32',frozen:'Frozen PointNet',wide:'Wide PointNet',local:'Local Point Transformer',setattn:'Set Transformer',finger:'Fingertip attention',patch:'Patch Transformer',masked:'Masked reconstruction'};
const stages={g5:'G5',frontier:'Frontier',swa:'SWA',t2:'T2',f:'F',soup3:'Soup3'};
const seedNames=['17','39','83'];
const metrics={exam:'Selected plans · 252 objects',all_plans:'All six plans · 252 objects',planned:'Clean plans · 96 endpoints',planned_path:'Clean plans · 96 paths',human:'Human · 99 endpoints',human_path:'Human · 99 paths',dexycb:'DexYCB · 17 endpoints',dexycb_path:'DexYCB · 17 paths',DexCanvas:'DexCanvas · 12 endpoints',EgoHOR:'EgoHOR · 12 endpoints',HOI4D:'HOI4D · 12 endpoints',HOT3D:'HOT3D · 12 endpoints',HRDexDB:'HRDexDB · 12 endpoints',OakInk2:'OakInk2 · 27 endpoints',TACO:'TACO · 12 endpoints'};
const A=results.direct,B=results.encoders;
const rates=(d,k,s='soup3',m='exam')=>d.rates[k][s]?.[m]||[null,null,null];
const score=(d,k)=>mean(rates(d,k));
const label=(d,k)=>k==='control' ? (d===A?'TRPO · one-step, 8':'TRPO · PointNet') : names[k];
const extra=new Set(['ar8','h16','h32']);
const number=n=>n.toLocaleString('en-US');
const available=d=>Object.keys(d.rates).filter(k=>k!=='control'&&!extra.has(k)&&complete(rates(d,k)));
const waiting=r=>'<span class="pending">'+(r.some(Number.isFinite)?r.filter(Number.isFinite).length+'/3':'—')+'</span>';
const sign=n=>'<b class="'+(n>0?'up':n<0?'down':'')+'">'+pp(n)+'</b>';
const interval=(l,h)=>fixed(l)+' to '+fixed(h);
function table(id,cols,rows){
  el(id).innerHTML='<table><thead><tr>'+cols.map(c=>'<th scope="col">'+c+'</th>').join('')+'</tr></thead><tbody>'+
    rows.map(([title,values,cls])=>'<tr class="'+(cls||'')+'"><th scope="row">'+title+'</th>'+values.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
}
function topCard(){
  const enc=available(B), left=7-enc.length;
  const leader=enc.reduce((a,b)=>score(B,a)>=score(B,b)?a:b);
  const cards=[[A,'control','Baseline · PointNet'],[A,'dt32','1.2 · Best direct predictor'],[B,leader,'1.3 · '+names[leader]]];
  el('summary').innerHTML=cards.map(([d,k,name])=>'<div class="headline"><span>'+name+'</span><strong>'+pct(score(d,k))+'</strong></div>').join('');
  el('status').innerHTML='<b>Exp-1.2 complete</b><span>'+A.ready+' / '+A.total+' evaluations</span><b>Exp-1.3 '+(B.ready<B.total?'in progress':'complete')+'</b><span>'+B.ready+' / '+B.total+' evaluations</span><small>Updated '+B.updated+'</small>';
  el('asOf').textContent='Object evaluations exclude reused controls in the progress counts. Exp-1.2 snapshot '+A.updated+'. Exp-1.3 snapshot '+B.updated+'.';
  const mask=B.pairs.find(([a,b])=>a==='masked'&&b==='patch');
  if(mask){
    el('maskFinding').hidden=false;
    el('maskFinding').textContent='Adding masked reconstruction to the Patch Transformer changed the three-seed mean by '+pp(mask[2])+' percentage points. The paired 95% interval was '+interval(mask[3],mask[4])+' points.';
  }
  el('encoderFinding').innerHTML='<b>Fingertip attention reached 80.11%.</b> Its gain over PointNet was 0.71 percentage points. Two seeds improved, and the paired 95% interval from −1.85 to +3.22 includes zero. Freezing the randomly initialized PointNet reduced the mean by 0.57 points. Doubling its layer widths reduced it by 1.19 points.'+
    (left?' '+enc.length+' of seven new encoders have complete final scores. The <a href="#results">stage table</a> includes intermediate results for all of them.':' All seven encoders have complete final scores.');
}
function board(d,id){
  const isActor=d===B, best=Math.max(...available(d).map(k=>score(d,k)));
  const rows=Object.keys(d.rates).map(k=>{
    const r=rates(d,k), ready=complete(r), ctrl=k==='control', ref=extra.has(k), ci=d.intervals[k+'|soup3|exam'];
    const v=ready?mean(r):null;
    const bar=ready?'<div class="bar"><i style="width:'+v*100+'%"></i></div>':'';
    const final=ready?'<div class="rate">'+bar+'<b>'+pct(v)+'</b></div>':'<span class="pending">Pending · '+r.filter(Number.isFinite).length+'/3</span>';
    const secondary=rates(d,k,'soup3','human');
    const link=isActor?'#encoder-'+k:ctrl||ref?'../2026-12-27-exp-1/#round1':'#model-'+k;
    const title='<a href="'+link+'">'+label(d,k)+'</a>'+(ref?'<small> Exp-1</small>':'');
    return [title,[...(isActor?[number(sizes[k])]:[]),final,ctrl?'Ref.':ci?sign(ci[0]):'—',ci?interval(ci[1],ci[2]):'—',complete(secondary)?pct(mean(secondary)):waiting(secondary)],ctrl?'ctrl':ref?'prior':v===best?'winner':''];
  });
  el(id).innerHTML='<div class="row title"><h3>Final Soup3 results</h3><small>Select a model for its architecture</small></div><div class="scroll" id="'+id+'Table" tabindex="0" role="region" aria-label="Final '+(isActor?'encoder':'world model')+' results"></div><div class="note legend">Green marks the best completed new variant. Changes and 95% intervals compare object success to TRPO in percentage points. Human scores use the 99-motion endpoint test.</div>';
  table(id+'Table',[isActor?'Actor encoder':'Predictor · steps',...(isActor?['Parameters']:[]),'252 objects','Δ vs TRPO','95% interval','Human'],rows);
}
function stageTable(){
  const m=el('metric').value,mode=el('value').value;
  const data=[];
  for(const d of [A,B]) for(const k in d.rates){
    if(k==='control'&&d===B)continue;
    const vals=Object.keys(stages).map(s=>{
      const row=rates(d,k,s,m);
      if(seedNames.includes(mode)){
        const v=row[seedNames.indexOf(mode)];
        return v===null?'—':pct(v);
      }
      if(!complete(row))return waiting(row);
      return mode==='delta'?(k==='control'?'Ref.':sign(100*(mean(row)-mean(rates(d,'control',s,m))))):pct(mean(row));
    });
    data.push([label(d,k),[k==='control'||extra.has(k)?'1':d===A?'1.2':'1.3',...vals],k==='control'?'ctrl':extra.has(k)?'prior':'']);
  }
  table('stages',['Architecture','Exp.',...Object.values(stages)],data);
  el('metricNote').textContent=(mode==='delta'?'Percentage points vs the same stage of TRPO. ':'Success rate. ')+(m==='exam'?'One selected plan per object, evaluated under three pose conditions.':m==='all_plans'?'Every plan contributes, regardless of which one the policy would select.':m.endsWith('_path')?'Both position and orientation must track throughout.':'The direct-motion endpoint rules apply. Small subsets can vary substantially by seed.');
}
function comparisons(){
  const rows=[];
  for(const d of [A,B]) for(const [a,b,v,l,h] of d.pairs){
    if(b==='control')continue;
    rows.push([label(d,a),[label(d,b),sign(v),interval(l,h)]]);
  }
  table('pairs',['Variant','Comparator','Change (pp)','95% interval (pp)'],rows);
}
const block=(t,sub,cls='')=>'<div class="box '+cls+'"><b>'+t+'</b><span>'+sub+'</span></div>';
const flow=items=>items.map(a=>block(...a)).join('<span class="arrow">→</span>');
const horizons={dmlp8:8,dt8:8,dt16:16,dt16j:16,dt32:32};
function decoder(){
  const key=el('decoder').value, n=horizons[key],mlp=key==='dmlp8';
  el('lead').max=n;
  const k=+el('lead').value;
  el('leadLabel').textContent=k+' / '+n;
  el('tokens').style.setProperty('--length',n);
  const tokens=el('tokens');
  if(tokens.childElementCount!==n){
    tokens.replaceChildren();
    for(let i=1;i<=n;i++){
      const b=document.createElement('button');
      b.textContent=i;
      b.setAttribute('aria-label','Predict step '+i);
      b.onclick=()=>{el('lead').value=i;decoder();};
      tokens.append(b);
    }
  }
  [...tokens.children].forEach((node,i)=>{
    node.className=i<k?'seen':'';
    node.setAttribute('aria-pressed',String(i===k-1));
    node.title=i<k?'Visible action':'Future action masked';
  });
  el('formula').innerHTML='<b>ŝ<sub>'+k+'</sub> = s<sub>0</sub> + Δ<sub>'+k+'</sub>(s<sub>0</sub>, P<sub>0</sub>, a<sub>1:'+k+'</sub>)</b><span>'+k+' visible · '+(n-k)+(mlp?' zeroed':' masked')+' · fixed starting state and scan</span>';
  const layers=mlp?[['Initial features','362 + 256 = 618'],['Prefix + lead','224 action values<br>+ 8 lead flags'],['Shared MLP','850 → 4 × 2,048<br>SiLU','focus alt']]:
    [['Initial memory','618 → 4 × 512<br>fixed across time'],['Action tokens','28 → 512 each<br>+ learned position'],['3 decoder blocks','8 heads × 64<br>FFN width 2,048','focus alt']];
  el('wmFlow').innerHTML=flow([...layers,['Step '+k+' · 364 outputs','362 displacements<br>+ reward + stop logit']]);
  el('wmText').innerHTML='The model reads the starting privileged state s₀, its point cloud P₀ and '+(k===1?'the first action. ':'the first '+k+' actions. ')+(mlp?'<b>Direct MLP · 15.09M parameters.</b> We zero out future action slots, append a one-hot lead indicator and evaluate the same four-layer network once per lead.':'<b>Causal Transformer · '+({dt8:'14.096',dt16:'14.100',dt16j:'14.100',dt32:'14.108'}[key])+'M parameters.</b> Each block applies masked self-attention over actions, cross-attention to the four initial-state tokens and a GELU feed-forward layer. Each sublayer uses pre-normalization and a residual connection. A final normalization and linear layer produce the forecast.')+(key==='dt16j'?' The extra Jacobian loss changes training only.':'');
}
const encoders={
 control:{
  title:'Learn the point features with TRPO',
  nodes:[['All 192 rows','XYZ + flag'],['Shared MLP','4 → 64 → 128'],['Pool rows','Max + mean'],['Geometry','128 + 128']],
  body:'PointNet applies the same ELU network to each row. The per-channel maximum and mean give a permutation-invariant 256-vector. TRPO updates these weights jointly with the policy MLP. The encoder runs again every control step because the wrist-frame coordinates change.'
 },
 frozen:{
  title:'Hold the random features fixed',
  nodes:[['All 192 rows','XYZ + flag'],['Fixed MLP','4 → 64 → 128'],['Pool rows','Max + mean'],['Geometry','128 + 128']],
  body:'Keep the original randomly initialized G5 PointNet through every stage. Only the downstream actor learns from these geometry features. Gradients can still flow through the input coordinates during imagination. This tests whether learning the encoder weights matters.'
 },
 wide:{
  title:'Give each point a wider embedding',
  nodes:[['All 192 rows','XYZ + flag'],['Wider MLP','4 → 128 → 256'],['Pool rows','256 + 256'],['Projection','512 → 256']],
  body:'The shared ELU layers double both point widths. Concatenating per-channel maxima and means now produces 512 channels, so an extra linear projection restores the 256 features expected by the actor.'
 },
 local:{
  title:'Let nearby points exchange information',
  nodes:[['Object points','128 × XYZ'],['Local attention','12 neighbors'],['Refine','128 × 32'],['Pool + context','96 → 256']],
  body:'Embed each point with a 3 → 32 → 32 MLP. A dot-product score plus a learned position term weights neighbors within the 12th-nearest distance, including the query itself. Ties at the boundary are retained. Each point adds weighted values and a projection of relative offsets before a residual feed-forward layer.'
 },
 setattn:{
  title:'Compress the set through eight learned vectors',
  nodes:[['Point tokens','128 × 32'],['Induce + update','8 ↔ 128'],['Read out','4 × 32'],['Pool + context','96 → 256']],
  body:'Eight learned vectors attend to the full set of embedded points. Points then read that shared memory, and four learned queries pool the updated points into four tokens. Each of these three operations uses its own four-head attention block.'
 },
 finger:{
  title:'Read a local feature for each fingertip',
  nodes:[['Queries','5 tips × 8'],['Cross-attend','5 × (128 + null)'],['Five summaries','5 × 20 → 256'],['Add PointNet','256 features']],
  body:'The existing PointNet keeps the global shape. Five finger-specific queries use current and reference tip positions, the planned contact flag and measured touch. A distance penalty favors nearby object points. A null token lets a finger ignore the scan. The local branch adds its output to the global feature. <a href="#attention">See recorded attention weights ↓</a>'
 },
 patch:{
  title:'Attend over twelve local patches',
  nodes:[['Sample centers','128 → 12'],['Local PointNet','16 points each'],['Self-attention','2 blocks · 12 × 32'],['Pool + context','96 → 256']],
  body:'Farthest-point sampling starts at the point farthest from the centroid. Each center gathers 16 neighbors. A 3 → 16 → 32 network embeds relative positions and max-pools them. A separate center-position embedding makes location explicit before two four-head self-attention blocks.'
 },
 masked:{
  title:'Reconstruct hidden points during training',
  nodes:[['Same patches','12 × 16 points'],['Mask six','Keep centers'],['Two blocks','12 × 32'],['Decoder','32 → 64 → 48']],
  body:'The deployed actor is identical in structure to variant F. This diagram shows an additional training pass. A decoder recovers the 16 hidden relative XYZ coordinates of each masked patch. TRPO uses a small reconstruction gradient alongside the policy gradient. The decoder is removed for evaluation.'
 }
};
function encoder(k){
  const v=encoders[k], r=rates(B,k);
  for(const b of el('encoderKeys').children)b.setAttribute('aria-pressed',String(b.dataset.arm===k));
  el('encoderName').innerHTML='<div class="eyebrow">'+names[k]+' · '+number(sizes[k])+(k==='frozen'?' fixed':' parameters')+'</div><h4>'+v.title+'</h4>';
  el('encoderFlow').innerHTML=flow(v.nodes.map(([a,b],i)=>[a,b,i===1?'focus':'']));
  el('encoderDetails').innerHTML='<p>'+v.body+'</p><div class="resultLine"><b>Soup3</b> '+(complete(r)?'<strong>'+pct(mean(r))+'</strong>':'Awaiting all three seeds')+'<span>'+r.map((x,i)=>seedNames[i]+' · '+(x===null?'Pending':pct(x))).join('</span><span>')+'</span></div>';
}
function jump(){
  const id=location.hash.slice(1);
  let target=el(id);
  if(id.startsWith('encoder-') && Object.hasOwn(encoders,id.slice(8))){
    encoder(id.slice(8));target=el('encoderKeys').parentElement;
  }
  if(id.startsWith('model-') && Object.hasOwn(horizons,id.slice(6))){
    el('decoder').value=id.slice(6);decoder();target=el('decoder').closest('.diagram');
  }
  if(target) requestAnimationFrame(()=>target.scrollIntoView({block:'start'}));
}
for(const [i,k] of Object.keys(encoders).entries()){
  const b=document.createElement('button');
  b.textContent=(i?'ABCDEFG'[i-1]+' · ':'')+(i?names[k]:'Original PointNet');
  b.dataset.arm=k;
  b.onclick=()=>{encoder(k);history.replaceState(null,'','#encoder-'+k);};
  el('encoderKeys').append(b);
}
el('metric').innerHTML=Object.entries(metrics).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('');
el('metric').onchange=el('value').onchange=stageTable;
el('decoder').onchange=()=>{decoder();history.replaceState(null,'','#model-'+el('decoder').value);};
el('lead').oninput=decoder;
topCard();
board(A,'directBoard');board(B,'encodersBoard');
decoder();
encoder('finger');
stageTable();
comparisons();
table('diagnostic',['Direct predictor','State MSE · step 8','Mean cosine','Sign agreement'],[
 ['Direct MLP · 8',['0.00770','−0.005','57.12%']],
 ['Transformer · 8',['0.00716','+0.014','56.63%']],
 ['Transformer · 16',['0.00608','−0.044','49.22%']],
 ['Transformer · 16 + Jacobian',['0.00659','−0.047','52.37%']],
 ['Transformer · 32',['0.00627','+0.010','51.48%']]
]);
window.addEventListener('hashchange',jump);
document.addEventListener('click',e=>{
  const link=e.target.closest('a');
  if(link && link.getAttribute('href')===location.hash && location.hash && !e.metaKey && !e.ctrlKey){
    e.preventDefault();jump();
  }
});
jump();

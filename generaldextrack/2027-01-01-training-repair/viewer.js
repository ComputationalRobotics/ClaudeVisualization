"use strict";
const $=id=>document.getElementById(id), {cases,agg,extra,matched,joined}=window.REPAIR;
const fmt=v=>v.toLocaleString("en-US"), pc=v=>(100*v).toFixed(1)+"%", f=(v,n=1)=>v.toFixed(n);
const colors={warm:"#889c9d",goal:"#758c8b",spider:"#00776c",grasp:"#7954b0",rescue:"#ad590d",both:"#153b46",neither:"#93a6a6"};
const names={goal:"Target",spider:"SPIDER",grasp:"GRASP",warm:"Warm start",rescue:"Recovery"};
const captions={depth:"Maximum surface penetration in the saved pose. A frame above 10 mm fails.",deg:"Rotation difference from the target. A frame above 30° fails.",cm:"Distance between object centers. A frame at 5 cm or more fails.",rise:"Height above each object's initial center.",net:"Length of the vector sum of all hand forces on the object.",load:"Added contact magnitudes, including opposing forces.",up:"Upward component of the force the hand applies to the object.",table:"Upward component of the force other surfaces apply to the object."};
const metrics={depth:" mm",deg:"°",cm:" cm",rise:" cm",load:" N",net:" N",up:" N",table:" N"};
const labels={all:"All cases",both:"Both pass",spider:"SPIDER only",grasp:"GRASP only",neither:"Neither",rescue:"Recovered"};
const video=$("movie"), cv=$("arrows"), ctx=cv.getContext("2d");
let which="all",entry,arms=[],subset=[],cursor=0,selection=0,chart=[],graphBounds,playing=false,loading=false,firstSeek=0,token=0;
function bar(name,value,width,c){
  return '<div class="bar"><b>'+name+'</b><span><i style="width:'+Math.max(0,Math.min(100,width))+'%;background:'+c+'"></i></span><strong>'+value+'</strong></div>';
}
function table(id,head,rows){
  $(id).innerHTML="<thead><tr>"+head.map(c=>"<th scope='col'>"+c+"</th>").join("")+"</tr></thead><tbody>"+rows.map(row=>'<tr class="'+(row[0]==="All"?"total":"")+'">'+row.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody>';
}
function results(){
  const z=agg.All,n=z.n,complete=n===17985;
  $("scope").textContent=complete?"Full-path pass rate · 17,985 clips":fmt(n)+" / 17,985 paired clips · interim";
  $("meter").innerHTML=["spider","grasp"].map(k=>bar(names[k],pc(z[k].passed/n),100*z[k].passed/n,colors[k])).join("");
  $("headline").innerHTML="<b>"+fmt(z.accepted)+"</b> paired passes · "+pc(z.accepted/n)+(joined?"<br><b>"+fmt(joined.verified)+"</b> after extra search · "+pc(joined.verified/n):"")+" ↘";
  $("summary").innerHTML=(complete?"Across all 17,985 references":"In the first "+fmt(n)+" completed pairs")+", at least one method passes on <b>"+fmt(z.accepted)+" clips</b>. Of these, "+fmt(z.newly_recovered)+" had failed from the shared starting controls. The two optimizers also miss "+fmt(z.lost)+" cases that those starting controls passed."+(complete?"":" These are partial counts. Longer clips finish later.");
  $("overlap").innerHTML=[["both",z.both],["spider",z.spider_only],["grasp",z.grasp_only],["neither",n-z.accepted]].map(([k,count])=>'<div class="bucket" style="--tone:'+colors[k]+'"><span>'+labels[k]+'</span><b>'+fmt(count)+'</b><small>'+pc(count/n)+'</small></div>').join("");
  table("totals",["Source","Clips","Warm start","SPIDER","GRASP","Either","Either %"],Object.entries(agg).map(([ds,r])=>[ds,fmt(r.n),fmt(r.warm.passed),fmt(r.spider.passed),fmt(r.grasp.passed),fmt(r.accepted),pc(r.accepted/r.n)]));
  table("perf",["Method","Pass rate","Mean cost","Center · cm","Rotation · °","Finger · rad/s²","Wrist · m/s²","Seconds / clip"],["warm","spider","grasp"].map(k=>{const a=z[k];return [names[k],pc(a.passed/n),f(a.cost,2),f(a.mean_cm,2),f(a.mean_deg),f(a.finger_acc),f(a.wrist_acc,2),k==="warm"?"—":f(a.median_wall_s)]}));
  $("smoothNote").textContent="Means include failed clips. Time is the median per solve on shared CPU workers. The final smoothing pass changes mean finger RMS acceleration from "+f(z.grasp.raw_finger_acc)+" to "+f(z.grasp.finger_acc)+" rad/s² for GRASP and from "+f(z.spider.raw_finger_acc)+" to "+f(z.spider.finger_acc)+" for SPIDER. Acceleration also reflects intentional motion. Both raw variants already test an average of the best 50 proposals.";
  if(matched){
    const m=matched.All;
    const signed=d=>(d>0?"+":"")+f(d*100);
    $("commonResults").hidden=false;
    $("commonText").textContent="Across the "+fmt(z.both)+" clips that both optimizers recover, SPIDER has the smaller mean tracking errors. GRASP has lower finger and wrist accelerations. These averages compare the same motions.";
    table("common",["Method","Mean cost","Center · cm","Rotation · °","Tips · cm","Finger · rad/s²","Wrist · m/s²"],
      ["spider","grasp"].map(k=>[names[k],...m.diagnostics[k].common.map((a,i)=>f(a,i>0?2:3))]));
    table("violations",["Method","Center ≥ 5 cm","Rotation > 30°","Depth > 10 mm","Flip","Excursion < 50%"],
      ["spider","grasp"].map(k=>[names[k],...m.diagnostics[k].violations.map(fmt)]));
    $("byObject").hidden=false;
    $("byObject").textContent="DexCanvas accounts for "+pc(agg.DexCanvas.n/n)+" of the clips. Weighting each of the "+fmt(m.identities)+" object identities equally gives "+pc(m.macro[0])+" for SPIDER and "+pc(m.macro[1])+" for GRASP. The difference is "+signed(m.gap)+" percentage points, with a descriptive 95% interval of "+signed(m.identity95[0])+" to "+signed(m.identity95[1])+" from 10,000 paired resamples of identities. This range includes zero. The lead is sensitive to which objects are counted. We used one search seed per clip.";
  }
  $("recoveryText").textContent="We inspected force replays where both optimizers failed. The cuboid and marker show why grip strength alone is an incomplete objective. The search tests contact timing, pressure and wrist orientation together.";
  $("extraStats").textContent=extra.n?fmt(extra.repaired)+" of "+fmt(extra.n)+" double failures recovered"+(extra.complete?"": " so far")+". Alternate policy rollouts recovered "+fmt(extra.feedback)+". Whole-clip optimization added "+fmt(extra.search)+" more.":"Additional recovery trials are in progress. Their results are excluded from the matched comparison.";
  const more=cases.filter(e=>e.rescue);
  if(more.length)$("recoveryLinks").innerHTML='<button data-case="'+more[0].id+'">Compare a recovered motion ↗</button> <button data-case="rescue-12" data-signal="load">See the recovered marker ↗</button>';
  const showcase=more.filter(c=>c.before&&!c.before.repaired&&c.variant!=="combined"&&c.variant!=="peak"&&c.variant!=="pinch");
  if(showcase.length){
    $("ablate").hidden=false;
    const changes={pivot:"Pivot around center",support:"Add finger support",unload:"Ease the pinch",arrival:"Lower the approach",hold:"Maintain closure",earlier:"Close earlier"};
    table("corrections",["Case","Change","Speed","Peak angle","Peak distance","Penetration"],showcase.map(c=>[
      '<button data-case="'+c.id+'">'+c.title+' ↗</button>',changes[c.variant]||c.variant,c.tempo===2?"½":"⅓",
      f(c.before.max_deg)+"° → "+f(c.rescue.max_deg)+"°",f(c.before.max_cm,2)+" → "+f(c.rescue.max_cm,2)+" cm",
      f(c.before.pen_mm,2)+" → "+f(c.rescue.pen_mm,2)+" mm"]));
  }
  const peaks=more.filter(c=>c.variant==="peak");
  const delta=(c,key,unit,n=1)=>f(c.before[key],n)+unit+" → "+f(c.rescue[key],n)+unit;
  table("localResults",["Case","Start","Edits","Peak angle","Peak distance","Penetration"],peaks.map(c=>[
    '<button data-case="'+c.id+'" data-signal="deg">'+c.title+' ↗</button>',names[c.start],c.edits,delta(c,"max_deg","°"),delta(c,"max_cm"," cm",2),delta(c,"pen_mm"," mm",2)]));
  const remaining=cases.filter(c=>c.unsolved);
  if(remaining.length)$("unsolvedLinks").innerHTML="Still unresolved after both searches &nbsp; "+remaining.map(c=>'<button data-case="'+c.id+'" data-signal="deg">'+c.title+' ↗</button>').join(" ");
  const pairCount=joined?.all;
  if(joined){
    $("extraStats").textContent=fmt(pairCount.combined)+" of "+fmt(pairCount.n)+" double failures recovered ("+pc(pairCount.combined/pairCount.n)+"). Alternate feedback provided "+fmt(pairCount.feedback)+", whole-clip search added "+fmt(pairCount.force)+", local corrections added "+fmt(pairCount.added)+", and pressure relief added "+fmt(pairCount.relief)+". "+fmt(pairCount.unresolved)+" remain unresolved.";
    table("totals",["Source","Clips","Warm start","SPIDER","GRASP","Either","Either %","Expanded","Expanded %"],Object.entries(agg).map(([ds,r])=>{
      const expanded=r.accepted+joined.by_source[ds].combined;
      return [ds,fmt(r.n),fmt(r.warm.passed),fmt(r.spider.passed),fmt(r.grasp.passed),fmt(r.accepted),pc(r.accepted/r.n),fmt(expanded),pc(expanded/r.n)];
    }));
    $("summary").innerHTML+=" <b>Expanded</b> includes all successful follow-up attempts after removing duplicates. Those attempts used extra compute.";
    $("reliefStats").hidden=false;
    $("reliefStats").textContent="Across "+fmt(joined.normal.n)+" remaining cases where at least one original attempt failed only on penetration, "+fmt(joined.normal.passed)+" passed after corrections at the deepest contact. We used the joint Jacobian to estimate which finger movement would separate the surfaces. Counting the two-finger experiment and removing overlap with local corrections yields "+fmt(pairCount.relief)+" unique additions.";
    const near=joined.near;
    $("nearStats").hidden=false;
    $("nearStats").textContent="On "+fmt(near.n)+" other near misses, local correction recovered "+fmt(near.peak)+" ("+pc(near.peak/near.n)+"). Of these, "+fmt(near.added)+" had resisted both alternate feedback and whole-clip search. The set excludes the eight examples used for development. The preferred initial arm had to be within 8 cm, 48° and 13 mm penetration and pass the flip and motion tests. We kept the original stricter thresholds for all reported successes.";
    $("banks").innerHTML="The matched set contains <b>"+fmt(joined.paired)+"</b> human-derived trajectories. The expanded set contains <b>"+fmt(joined.verified)+"</b> ("+pc(joined.verified/joined.total)+" of all training references). It adds one solution per recovered clip. When multiple solutions pass, we take the alternate feedback rollout, then whole-clip contact search, then local correction and finally pressure relief. Both sets use the same planned trajectories."+(joined.coverage?" Coverage rises from "+fmt(matched.All.covered)+" to "+fmt(joined.coverage)+" of "+fmt(matched.All.identities)+" object identities.":"");
    $("extraBySource").innerHTML='<h3>Additional recoveries by source</h3><div class="tableWrap"><table id="breakdown"></table></div><p class="small" id="secondaryNote"></p>';
    table("breakdown",["Source","Both missed","Feedback","Whole clip","Local","Relief","Recovered","Unresolved"],Object.entries(joined.by_source).map(([s,a])=>[s,fmt(a.n),fmt(a.feedback),fmt(a.force),fmt(a.added),fmt(a.relief),fmt(a.combined),fmt(a.unresolved)]));
    $("secondaryNote").textContent="Counts are disjoint within each source. Of the additional solutions, "+fmt(extra.two+pairCount.added+pairCount.relief)+" use half speed and "+fmt(extra.three)+" use one-third speed. The maximum absolute state discrepancy in independent replay was "+joined.max_error+".";
  }else if(extra.by_source){
    $("extraBySource").innerHTML='<h3>Alternate starts and whole-clip search</h3><div class="tableWrap"><table id="breakdown"></table></div><p class="small">The separate trial of local corrections is still in progress. Its results are excluded from this table.</p>';
    table("breakdown",["Source","Tried","Feedback","Whole clip","Recovered","Remaining"],Object.entries(extra.by_source).map(([s,a])=>[s,fmt(a.n),fmt(a.feedback),fmt(a.search),fmt(a.repaired),fmt(a.unresolved)]));
  }
}
function filterSource(){
  let source=$("source").value;
  const keys=[...new Set(cases.filter(c=>which==="all"||c.outcome===which).map(c=>c.dataset))];
  $("source").replaceChildren(new Option("All sources","all"),...keys.map(d=>new Option(d,d)));
  $("source").value=keys.includes(source)?source:"all";
  subset=cases.filter(c=>(which==="all"||c.outcome===which)&&($("source").value==="all"||c.dataset===$("source").value));
  $("case").replaceChildren(...subset.map(c=>new Option(c.title+" · "+c.dataset,c.id)));
  document.querySelectorAll("#filters button").forEach(b=>b.setAttribute("aria-pressed",b.dataset.tab===which?"true":"false"));
}
function selectTab(value){
  which=value;$("source").value="all";filterSource();openClip(0);
}
function go(id,frame,signal){
  const target=cases.find(c=>c.id===id);
  if(!target)return;
  which=target.rescue?"rescue":"all";
  $("source").value="all";filterSource();
  if(signal)$("signal").value=signal;else if(target.variant==="pinch")$("signal").value="depth";
  openClip(subset.indexOf(target),frame);
}
function firstBad(a){
  return a.cm.findIndex((v,i)=>v>=5||a.deg[i]>30);
}
function issues(a){
  let bad=[];
  if(a.max_cm>=5)bad.push(f(a.max_cm,2)+" cm center error");
  if(a.max_deg>30)bad.push(f(a.max_deg)+"° rotation error");
  if(a.pen_mm>10)bad.push(f(a.pen_mm)+" mm penetration");
  if(a.flips)bad.push(a.flips+" normal flip"+(a.flips>1?"s":""));
  if(a.progress<.5)bad.push(pc(a.progress)+" of the main excursion");
  return bad.join(", ");
}
function openClip(i,requested){
  const old=++token;video.pause();playing=false;loading=true;
  selection=(i+subset.length)%subset.length;entry=subset[selection];
  const c=entry;
  arms=c.rescue?["spider","grasp","rescue"]:["spider","grasp"];
  $("case").value=c.id;
  $("caseCount").textContent=(selection+1)+" / "+subset.length+"  ·  "+c.side+" hand  ·  "+c.frames+" original frames  ·  "+f((c.n-1)/30,2)+" s slowed";
  $("sampleId").textContent="Training ID "+c.clip+" · "+c.dataset+" · "+c.side+" hand"+(c.action?" · "+c.action:"")+". The gallery covers all six human sources. Examples were chosen from completed pairs for visible motion, object diversity and contrasting outcomes. The additional recovery examples use a separate search.";
  $("screen").style.setProperty("--cols",arms.length+1);
  $("labels").innerHTML='<div><span>Reference</span><small>Kinematic</small></div>'+arms.map(k=>'<div><span>'+names[k]+'</span><small class="'+(c[k].repaired?"ok":"no")+'">'+(c[k].repaired?(k==="rescue"&&c.tempo===3?"Pass · ⅓":"Pass"):"Miss")+'</small></div>').join("");
  $("scrub").max=c.n-1;
  let failures=["spider","grasp"].filter(k=>!c[k].repaired);
  if(c.rescue){
    const family={pinch:"a brief coordinated change to the thumb and index finger",peak:"a local change to the original "+names[c.start]+" controls, scored through release",pivot:"a wrist rotation about the object center",support:"middle- and ring-finger support",unload:"reduced finger closure during high pressure",arrival:"a lower approach",combined:"a combination of finger and wrist changes",feedback:"an alternate closed-loop policy"};
    $("verdict").innerHTML="<strong>Recovered in a separate search.</strong> "+c.rescueType+" The fourth view uses "+(family[c.variant]||"a modified control sequence")+"."+
      (c.variant==="pinch"||c.variant==="unload"?" Peak penetration fell from "+f(c.before.pen_mm,2)+" to "+f(c.rescue.pen_mm,2)+" mm. Peak center and rotation errors were "+f(c.rescue.max_cm,2)+" cm and "+f(c.rescue.max_deg)+"°." : c.before?" Relative to its own starting controls, peak orientation error changed from "+f(c.before.max_deg)+"° to "+f(c.rescue.max_deg)+"° and peak center error from "+f(c.before.max_cm,2)+" to "+f(c.rescue.max_cm,2)+" cm.":"")+
      (c.tempo===3?" The recovery is shown at matching phase. It took 1.5× as long as the other three views.":"");
  }else{
    $("verdict").innerHTML=(c.winner?"<strong>"+names[c.winner]+" selected.</strong> "+(failures.length?"":"Both pass and "+names[c.winner]+" has the lower cost. "):"<strong>Neither passes this comparison.</strong> ")+failures.map(k=>names[k]+" misses with "+issues(c[k])+".").join(" ")+(c.followup?" "+c.followup:"");
    const peer=cases.find(x=>x.rescue&&x.clip===c.clip);
    if(peer)$("verdict").innerHTML+=' <button data-case="'+peer.id+'">See recovery ↗</button>';
  }
  firstSeek=Math.max(0,Math.min(c.n-1,requested??c.poster));
  $("download").href="media/"+c.id+".mp4";
  $("download").target="_blank";
  $("perma").href="#"+c.id;
  if(old>1||!location.hash||/^#(sample|rescue)-/.test(location.hash))try{history.replaceState(null,"","#"+c.id+(requested!=null?"@"+requested:""))}catch(e){}
  cv.width=c.width;cv.height=c.height;
  video.style.aspectRatio=c.width+"/"+c.height;
  video.poster="media/"+c.id+".jpg";
  $("videoMessage").hidden=true;
  video.onloadedmetadata=()=>{if(old!==token)return;loading=false;seek(firstSeek)};
  video.onerror=()=>{if(old===token){$("videoMessage").textContent="Playback error. Open the MP4 link below.";$("videoMessage").hidden=false}};
  video.src="media/"+c.id+(video.canPlayType('video/mp4; codecs="avc1.42E01E"')?".mp4":".webm");
  video.load();video.playbackRate=Number($("rate").value);
  $("digits").innerHTML=arms.map(k=>'<div><b style="color:'+colors[k]+'">'+names[k]+'</b><small id="measure-'+k+'"></small><div id="hand-'+k+'"></div></div>').join("");
  let jump='<button data-time="'+c.goal.indexOf(Math.max(...c.goal))+'">Peak target lift</button>';
  for(const k of arms){
    const a=c[k],ix=firstBad(a),p=a.force.map(v=>v[1]);
    if(ix>=0&&k!=="rescue")jump+='<button data-time="'+ix+'">'+names[k]+' first pose miss · '+f(ix/30,2)+' s</button>';
    const peak=a.depth.indexOf(Math.max(...a.depth));
    if(Math.max(...a.depth)>10)jump+='<button data-time="'+peak+'" data-depth="yes">'+names[k]+' peak depth</button>';
    const j=p.indexOf(Math.max(...p));if(p[j]>0)jump+='<button data-time="'+j+'" data-load="yes">'+names[k]+' peak contact</button>';
  }
  $("jumps").innerHTML=jump;
  $("prev").disabled=$("next").disabled=subset.length<2;
  cursor=firstSeek;makeChart();paint(cursor);
}
function seek(q){
  q=Math.max(0,Math.min(entry.n-1,Math.round(q)));
  if(!loading)video.currentTime=(q+.01)/30;else firstSeek=q;
  paint(q);
}
function toggle(){
  if(!video.paused){video.pause();return}
  if(cursor===entry.poster||cursor>=entry.n-1)seek(0);
  video.play().catch(err=>{if(err.name!=="AbortError"){$("videoMessage").textContent="Use the MP4 link for playback.";$("videoMessage").hidden=false}});
}
function forceArrows(){
  ctx.clearRect(0,0,cv.width,cv.height);
  ctx.lineCap="round";
  let w=cv.width/(arms.length+1);
  const zoom=$("zoom").checked&&entry.center&&video.readyState>=2&&!loading;
  const scale=zoom?2.1:1,h=cv.height;
  for(let j=0;j<=arms.length;j++){
    let left=0,top=0;
    if(zoom){
      const [x,y]=entry.center[j][cursor];
      left=Math.max(0,Math.min(w-w/scale,x-w/scale/2));
      top=Math.max(0,Math.min(h-h/scale,y-h/scale/2));
      ctx.drawImage(video,j*w+left,top,w/scale,h/scale,j*w,0,w,h);
    }
    if(j===0)continue;
    ctx.save();ctx.translate(w*j,0);
    ctx.strokeStyle="rgba(212,232,240,.5)";ctx.lineWidth=1.6;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(0,cv.height);ctx.stroke();
    ctx.beginPath();ctx.rect(0,0,w,cv.height);ctx.clip();
    if($("force").checked){
      for(let [x,y,u,v,mag,digit]of entry[arms[j-1]].force[cursor][5]){
        if(mag<.001)continue;
        x=(x-left)*scale;y=(y-top)*scale;u*=scale;v*=scale;
        const l=Math.hypot(u,v),a=Math.atan2(v,u),r=Math.min(8,l*.46);
        ctx.strokeStyle="#8a1348";ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+u,y+v);ctx.stroke();
        ctx.strokeStyle="#ff76a2";ctx.lineWidth=3;ctx.stroke();
        ctx.fillStyle="#ff92b4";ctx.beginPath();ctx.moveTo(x+u,y+v);for(const b of [a+2.54,a-2.54])ctx.lineTo(x+u+r*Math.cos(b),y+v+r*Math.sin(b));ctx.closePath();ctx.fill();
        ctx.beginPath();ctx.arc(x,y,2.25,0,Math.PI*2);ctx.fillStyle="white";ctx.fill();
      }
    }
    ctx.restore();
  }
}
function makeChart(){
  const signal=$("signal").value;
  $("caption").textContent=captions[signal];
  chart=(signal==="rise"?["goal",...arms]:arms).map(k=>({k,values:k==="goal"?entry.goal:entry[k][signal]||entry[k].force.map(v=>v[["net","load","up","table"].indexOf(signal)])}));
  const limit=signal==="deg"?30:signal==="cm"?5:signal==="depth"?10:null;
  let values=chart.flatMap(c=>c.values),lo=Math.min(0,...values),hi=Math.max(1,...values,limit||0);
  hi*=1.08;
  const width=Math.max(320,$("graph").clientWidth),height=177,L=48,R=width-19,T=14,B=149;
  const X=i=>L+(R-L)*i/(entry.n-1),Y=y=>B-(B-T)*(y-lo)/(hi-lo);
  graphBounds={X,Y,width,L,R};
  let out='';
  for(let i=0;i<=4;i++){
    const v=lo+(hi-lo)*i/4,y=Y(v),x=L+(R-L)*i/4;
    out+='<path d="M'+L+' '+y+'H'+R+'" stroke="#dbe5e2"/><text x="'+(L-9)+'" y="'+(y+4)+'" text-anchor="end">'+f(v,hi<15?1:0)+'</text><text text-anchor="middle" x="'+x+'" y="170">'+f((entry.n-1)/30*i/4,1)+'s</text>';
  }
  if(limit)out+='<path d="M'+L+' '+Y(limit)+'H'+R+'" stroke="#b04c33" stroke-width="1.5" stroke-dasharray="5,4"/><text x="'+(R-4)+'" y="'+(Y(limit)-4)+'" text-anchor="end" fill="#a04024">'+limit+metrics[signal]+' limit</text>';
  for(let {k,values} of chart)out+='<polyline fill="none" stroke-linejoin="round" stroke-width="2.2" stroke="'+colors[k]+'" points="'+values.map((v,i)=>f(X(i),2)+','+f(Y(v),2)).join(" ")+'"/>';
  out+='<path id="cursor" stroke="#173840" stroke-width="1.4" d="M0 '+T+'V'+B+'"/>'+chart.map(({k})=>'<circle id="pt-'+k+'" r="4" fill="'+colors[k]+'" stroke="white" stroke-width="1.4"/>').join("");
  $("plot").setAttribute("viewBox","0 0 "+width+" "+height);
  $("plot").innerHTML='<g font-family="Arial,sans-serif" font-size="11.5" fill="#56676b">'+out+'</g>';
}
function paint(i){
  if(!entry)return;
  cursor=Math.max(0,Math.min(entry.n-1,i));const c=entry,t=cursor;
  $("scrub").value=t;$("clock").textContent=f(t/30,2)+" / "+f((c.n-1)/30,2)+" s";
  $("readouts").innerHTML='<div><span>Rise '+f(c.goal[t])+' cm</span><span>Target</span></div>'+arms.map(k=>'<div><span class="'+(c[k].cm[t]>=5?"hot":"")+'">'+f(c[k].cm[t])+' cm</span><span class="'+(c[k].deg[t]>30?"hot":"")+'">'+f(c[k].deg[t])+'°</span><span>Net '+f(c[k].force[t][0])+' N</span></div>').join("");
  forceArrows();
  const {X,Y}=graphBounds;
  $("cursor").setAttribute("transform","translate("+X(t)+")");
  $("chartKey").innerHTML=chart.map(({k,values})=>{
    const dot=$("pt-"+k);dot.setAttribute("cx",X(t));dot.setAttribute("cy",Y(values[t]));
    return '<span><i style="background:'+colors[k]+'"></i>'+names[k]+" "+f(values[t],2)+metrics[$("signal").value]+'</span>';
  }).join("");
  const maxLoad=Math.max(1,...arms.flatMap(k=>c[k].force[t][4]));
  for(const k of arms){
    let [net,sum,up,table,load]=c[k].force[t];
    $("measure-"+k).textContent="Sum "+f(sum)+" N   ·   Net "+f(net)+" N   ·   Up "+f(up)+" N";
    $("hand-"+k).innerHTML=["Thumb","Index","Middle","Ring","Little","Palm"].map((n,i)=>bar(n,f(load[i])+" N",100*load[i]/maxLoad,"#c44c74")).join("");
  }
  $("perma").href="#"+c.id+"@"+t;
}
function animate(){
  if(!playing)return;
  let i=Math.min(entry.n-1,Math.floor(video.currentTime*30+0.00001));
  if(i!==cursor)paint(i);
  requestAnimationFrame(animate);
}
video.addEventListener("play",()=>{playing=true;$("play").textContent="Ⅱ";$("play").setAttribute("aria-label","Pause replay");requestAnimationFrame(animate)});
video.addEventListener("pause",()=>{playing=false;$("play").textContent="▶";$("play").setAttribute("aria-label","Play replay")});
video.addEventListener("ended",()=>paint(entry.n-1));
$("play").onclick=video.onclick=toggle;
$("force").onchange=$("zoom").onchange=forceArrows;
video.addEventListener("seeked",forceArrows);
video.addEventListener("loadeddata",forceArrows);
$("back").onclick=()=>{video.pause();seek(cursor-1)};
$("forward").onclick=()=>{video.pause();seek(cursor+1)};
$("full").onclick=async()=>{
  const el=$("screen");
  if(document.fullscreenElement)await document.exitFullscreen();
  else if(el.requestFullscreen)await el.requestFullscreen().catch(()=>el.classList.toggle("expanded"));
  else el.classList.toggle("expanded");
};
$("scrub").oninput=e=>{video.pause();seek(Number(e.target.value))};
$("plot").onclick=e=>{const g=graphBounds,b=$("plot").getBoundingClientRect();video.pause();seek(((e.clientX-b.left)*g.width/b.width-g.L)/(g.R-g.L)*(entry.n-1))};
$("rate").onchange=e=>video.playbackRate=Number(e.target.value);
$("signal").onchange=()=>{makeChart();paint(cursor)};
$("case").onchange=e=>openClip(e.target.selectedIndex);
$("source").onchange=()=>{filterSource();openClip(0)};
$("prev").onclick=()=>openClip(selection-1);$("next").onclick=()=>openClip(selection+1);
$("jumps").onclick=e=>{if(e.target.dataset.time){video.pause();if(e.target.dataset.load||e.target.dataset.depth){$("signal").value=e.target.dataset.depth?"depth":"load";makeChart()}seek(Number(e.target.dataset.time))}};
document.querySelectorAll(".examples button").forEach(b=>{
  const img=new Image();
  img.alt="";img.src="media/"+b.dataset.case+"-detail.jpg";b.prepend(img);
});
document.addEventListener("click",e=>{
  const button=e.target.closest("[data-case]");
  if(!button)return;
  go(button.dataset.case,button.dataset.frame?Number(button.dataset.frame):undefined,button.dataset.signal);
  $("caseCount").scrollIntoView({block:"start"});
});
document.addEventListener("keydown",e=>{
  if(e.key==="Escape")$("screen").classList.remove("expanded");
  if(e.target.closest("input,select,button,a,summary")||$("screen").getBoundingClientRect().bottom<0||$("screen").getBoundingClientRect().top>innerHeight)return;
  if(e.code==="Space"){e.preventDefault();toggle()}
  if(e.code==="ArrowLeft"||e.code==="ArrowRight"){e.preventDefault();video.pause();seek(cursor+(e.code==="ArrowLeft"?-1:1))}
});
function decodeHash(){
  const m=location.hash.match(/^#((?:sample|rescue)-\d+)(?:@(\d+))?$/);
  if(!m||!cases.some(c=>c.id===m[1]))return false;
  go(m[1],m[2]?Number(m[2]):undefined);
  requestAnimationFrame(()=>$("caseCount").scrollIntoView({block:"start"}));
  return true;
}
window.addEventListener("hashchange",decodeHash);
window.addEventListener("resize",()=>{if(entry){makeChart();paint(cursor)}});
for(const [key,label] of Object.entries(labels)){
  const n=cases.filter(c=>key==="all"||c.outcome===key).length;
  if(!n)continue;
  const b=document.createElement("button");b.dataset.tab=key;
  b.innerHTML=label+"<span>"+n+"</span>";b.onclick=()=>selectTab(key);$("filters").append(b);
}
results();if(!decodeHash()){filterSource();openClip(0)}

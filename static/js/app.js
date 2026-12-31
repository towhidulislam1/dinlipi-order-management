/* Dinlipi ERP - Order Management screens.
   All data lives in the Django database; every change goes through the API (see docs/API.md). */
(()=>{
/* ---------- helpers ---------- */
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const n0=v=>Number(v||0).toLocaleString('en-US');
const n2=v=>Number(v||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const pad=n=>String(n).padStart(2,'0');
const today=()=>{const d=new Date();return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
const fdate=s=>{if(!s)return '';const [y,m,d]=s.split('-');return d+' '+['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][m-1]+' '+y};
const days=s=>{const [y,m,d]=s.split('-').map(Number);const a=new Date(y,m-1,d);const t=new Date();t.setHours(0,0,0,0);return Math.round((a-t)/864e5)};
const toast=m=>{const t=$('#toast');t.textContent=m;t.classList.remove('hidden');clearTimeout(toast.h);toast.h=setTimeout(()=>t.classList.add('hidden'),Math.max(2200,m.length*55))};
const ST={ns:'Not Started',ip:'In Progress',cp:'Completed'};
const pill=s=>`<span class="st ${s}">${ST[s]}</span>`;
const MODS=[['ob','Operational Bulletin'],['po','Purchase Order'],['prod','Production'],['docs','Documents']];
const LINES=['Line-1','Line-2','Line-3','Line-4'];

/* ---------- data from the server ---------- */
let DB={orders:[],styles:[],emps:[],heads:[],entries:[],nextRef:''};
let signedIn=false,busy=false;
const cookie=n=>(document.cookie.match('(?:^|; )'+n+'=([^;]*)')||[])[1]||'';

async function request(url,method='GET',data){
  const opts={method,headers:{'X-CSRFToken':cookie('csrftoken')},credentials:'same-origin'};
  if(data instanceof FormData)opts.body=data;
  else if(data!==undefined){opts.body=JSON.stringify(data);opts.headers['Content-Type']='application/json'}
  let res,json={};
  try{res=await fetch(url,opts)}catch(e){throw new Error('Cannot reach the server. Check that it is running.')}
  try{json=await res.json()}catch(e){}
  if(!res.ok){const err=new Error(json.error||(res.status===403?'Session expired. Refresh the page.':'Something went wrong ('+res.status+').'));err.status=res.status;throw err}
  return json;
}
/* Send a change, take the fresh data back and show any message. Returns null on failure. */
async function api(url,method,data){
  try{
    const out=await request(url,method,data);
    if(out.state)DB=out.state;
    if(out.message)toast(out.message);
    return out;
  }catch(err){
    toast(err.message);
    if(err.status===401)showLogin();
    else if(err.status===404){try{DB=(await request('/api/state/')).state}catch(e){}route()}
    return null;
  }
}
const num=id=>id.slice(1);   // "s12" -> "12"
const stay=()=>{const y=window.scrollY;route();window.scrollTo(0,y)};
const ord=id=>DB.orders.find(o=>o.id===id);
const sty=id=>DB.styles.find(s=>s.id===id);
const stylesOf=oid=>DB.styles.filter(s=>s.orderId===oid);

/* ---------- derived numbers ---------- */
function obCalc(s){
  const o=s.ob;const smv=o.ops.reduce((a,x)=>a+(+x.smv||0)*(+x.count||1),0);
  const hr=smv?o.operators*60*(o.eff/100)/smv:0;
  return {smv,hr,day:hr*o.hours,rate:o.ops.reduce((a,x)=>a+(+x.rate||0)*(+x.count||1),0)};
}
const poQty=p=>+p.qty||0;
const poTotal=s=>s.pos.reduce((a,p)=>a+poQty(p),0);
function prodCalc(s){const r={Cutting:0,Sewing:0,Finishing:0,Packing:0};s.prod.log.forEach(l=>r[l.stage]+=+l.qty||0);return r}
function styleDone(s){return MODS.filter(m=>s.status[m[0]]==='cp').length}
function orderPct(o){const ss=stylesOf(o.id);if(!ss.length)return 0;return Math.round(ss.reduce((a,s)=>a+styleDone(s),0)/(ss.length*MODS.length)*100)}
function hint(s,m){
  if(m==='ob'){if(!s.ob.ops.length)return 'No operations';const c=obCalc(s);return c.smv.toFixed(2)+' SMV · '+s.ob.ops.length+' ops'}
  if(m==='po'){if(!s.pos.length)return 'No PO yet';return new Set(s.pos.map(p=>p.po)).size+' PO · '+n0(poTotal(s))+' pcs'}
  if(m==='prod'){const p=prodCalc(s);if(!p.Cutting)return 'Not started';return Math.round(p.Packing/s.qty*100)+'% packed'}
  if(m==='docs'){return s.docs.length?s.docs.length+' file'+(s.docs.length>1?'s':''):'No files'}
}

/* ---------- routing ---------- */
const NAV=[['dashboard','Order Management'],['maintenance','Maintenance'],['inventory','Inventory'],['labour','Daily Labour Cost Management'],['payments','Payments']];
const OM=['dashboard','orders','order','style','accounting'];
function go(h){location.hash=h}
function route(){
  const h=(location.hash||'#dashboard').slice(1);
  const parts=h.split('-');const key=parts[0];
  const top=OM.includes(key)?'dashboard':key;
  $('#nav').innerHTML=NAV.map(n=>`<a href="#${n[0]}" class="${top===n[0]?'on':''}">${n[1]}</a>`).join('');
  if(top==='dashboard'){
    $('#subnav').classList.remove('hidden');
    const sk=key==='dashboard'?'dashboard':'orders';
    $('#subnav').innerHTML=[['dashboard','Dashboard'],['orders','Orders']].map(x=>`<a href="#${x[0]}" class="${sk===x[0]?'on':''}">${x[1]}</a>`).join('');
  }else $('#subnav').classList.add('hidden');
  const v=$('#view');
  if(key==='dashboard')v.innerHTML=vDash();
  else if(key==='orders')v.innerHTML=vOrders();
  else if(key==='order'&&ord(parts[1]))v.innerHTML=vOrder(parts[1]);
  else if(key==='accounting'&&ord(parts[1]))v.innerHTML=vAcc(parts[1]);
  else if(key==='style'&&sty(parts[1]))v.innerHTML=vStyle(parts[1],parts[2]||'ob');
  else if(['maintenance','inventory','labour','payments'].includes(key))v.innerHTML=vPlace(key);
  else v.innerHTML=vDash();
  window.scrollTo(0,0);
  after();
}
window.addEventListener('hashchange',()=>{if(signedIn){closeModal();route()}});

/* ---------- shared progress table ---------- */
const F={q:'',buyer:'',st:''};
function progressTable(orderList,opts={}){
  let sl=0;
  const rows=orderList.map(o=>{
    let ss=stylesOf(o.id);
    if(F.q&&!opts.noFilter){const q=F.q.toLowerCase();const om=(o.ref+o.buyer).toLowerCase().includes(q);if(!om)ss=ss.filter(s=>(s.no+s.name+s.item).toLowerCase().includes(q));if(!om&&!ss.length)return ''}
    const grp=opts.group===false?'':`<tr class="grp"><td colspan="${MODS.length+3}"><div class="gt"><a href="#order-${o.id}">${esc(o.ref)}</a><span>${esc(o.buyer)}</span><span>Ship ${fdate(o.ship)}</span><span>${ss.length} style${ss.length===1?'':'s'}</span><span style="flex:1"></span><button class="btn sm gh" onclick="location.hash='accounting-${o.id}'">Accounting</button><button class="btn sm gh" data-addstyle="${o.id}">+ Add Style</button></div></td></tr>`;
    const body=ss.length?ss.map(s=>{sl++;return `<tr>
      <td class="dim">${sl}</td>
      <td><div class="sno">${esc(s.no)}</div><div class="sname">${esc(s.name)} · ${n0(s.qty)} pcs</div></td>
      ${MODS.map(m=>`<td><button class="cell" data-open="${s.id}-${m[0]}" title="Open ${m[1]} for ${esc(s.no)}">${pill(s.status[m[0]])}<small>${esc(hint(s,m[0]))}</small></button></td>`).join('')}
      <td class="num"><b>${styleDone(s)}/${MODS.length}</b></td></tr>`}).join('')
      :`<tr><td colspan="${MODS.length+3}" class="empty">No styles yet. <button class="btn sm" data-addstyle="${o.id}">+ Add Style</button></td></tr>`;
    return grp+body}).join('');
  return `<div class="scroll"><table class="t"><thead><tr><th>SL</th><th>Style</th>${MODS.map(m=>`<th>${m[1]}</th>`).join('')}<th class="num">Done</th></tr></thead><tbody>${rows||'<tr><td colspan="${MODS.length+3}" class="empty">No orders or styles match your search.</td></tr>'}</tbody></table></div>`;
}
function filteredOrders(){return DB.orders.filter(o=>(!F.buyer||o.buyer===F.buyer)&&(!F.st||o.state===F.st))}
const buyerOpts=()=>[...new Set(DB.orders.map(o=>o.buyer))].map(b=>`<option ${F.buyer===b?'selected':''}>${esc(b)}</option>`).join('');
const stateOpts=()=>['New','Running','Shipped'].map(b=>`<option ${F.st===b?'selected':''}>${b}</option>`).join('');

/* ---------- views ---------- */
function dashCards(){
  const card=(label,num,sub,cls='')=>`<div class="kpi ${cls}"><div class="l">${label}</div><div class="n">${num}</div><div class="s">${sub}</div></div>`;
  const running=DB.orders.filter(o=>o.state==='Running').length;
  const late=DB.orders.filter(o=>o.state!=='Shipped'&&days(o.ship)<0).length;
  const qty=DB.styles.reduce((a,s)=>a+ +s.qty,0);
  return `<div class="kpis">${card('Total orders',n0(DB.orders.length),'all buyers','hero')}${card('Running',n0(running),'orders in progress')}${card('Late',n0(late),'past ship date')}${card('Total quantity',n0(qty),n0(DB.styles.length)+' styles, pcs')}</div>`;
}
function vDash(){
  return `<div class="ph"><div><h1>Dashboard</h1><p>All running orders and the progress of each style.</p></div>
    <div class="acts"><button class="btn gh" onclick="location.hash='orders'">View order list</button><button class="btn gh" data-import>Import Excel</button><button class="btn" data-neworder>+ New Order</button></div></div>
  ${dashCards()}
  <div class="card"><div class="bd">
    <div class="tools"><input class="in search" id="fq" placeholder="Search order, buyer or style" value="${esc(F.q)}">
      <select class="in" id="fb"><option value="">All buyers</option>${buyerOpts()}</select>
      <select class="in" id="fs"><option value="">All order states</option>${stateOpts()}</select></div>
    <div id="pt">${progressTable(filteredOrders())}</div>
  </div></div>`;
}

function vOrders(){
  const list=filteredOrders().filter(o=>!F.q||(o.ref+o.buyer+o.season+o.merch).toLowerCase().includes(F.q.toLowerCase()));
  const rows=list.map((o,i)=>{const ss=stylesOf(o.id);const q=ss.reduce((a,s)=>a+ +s.qty,0);const d=days(o.ship);
    return `<tr><td class="dim">${i+1}</td><td><a href="#order-${o.id}" style="font-weight:800">${esc(o.ref)}</a></td><td>${esc(o.buyer)}</td>
    <td>${fdate(o.ship)}${o.state!=='Shipped'&&d<0?' <span class="st" style="color:var(--bad);background:var(--bad-bg);border-color:#F2C6C6">Late</span>':''}</td><td class="num">${ss.length}</td><td class="num">${n0(q)}</td>
    <td>${pill(o.state==='Shipped'?'cp':o.state==='New'?'ns':'ip').replace(/Completed|Not Started|In Progress/,o.state)}</td>
    <td><button class="btn sm gh" onclick="location.hash='order-${o.id}'">Open</button> <button class="btn sm gh" onclick="location.hash='accounting-${o.id}'">Accounting</button> <button class="btn sm lk" data-editorder="${o.id}">Edit</button></td></tr>`}).join('');
  return `<div class="ph"><div><h1>Orders</h1><p>Open an order to see its styles.</p></div><div class="acts"><button class="btn gh" data-import>Import Excel</button><button class="btn" data-neworder>+ New Order</button></div></div>
  <div class="card"><div class="bd"><div class="tools"><input class="in search" id="fq" placeholder="Search order or buyer" value="${esc(F.q)}">
    <select class="in" id="fb"><option value="">All buyers</option>${buyerOpts()}</select><select class="in" id="fs"><option value="">All order states</option>${stateOpts()}</select></div>
  <div class="scroll"><table class="t"><thead><tr><th>SL</th><th>Order</th><th>Buyer</th><th>Ship date</th><th class="num">Styles</th><th class="num">Qty (pcs)</th><th>State</th><th>Actions</th></tr></thead>
  <tbody>${rows||'<tr><td colspan="8" class="empty">No orders found.</td></tr>'}</tbody></table></div></div></div>`;
}

function vOrder(id){
  const o=ord(id);
  return `<div class="crumb"><a href="#orders">Orders</a>›<span>${esc(o.ref)}</span></div>
  <div class="ph"><div><h1>${esc(o.ref)}</h1><p>${esc(o.buyer)} · ${esc(o.season)} · ${esc(o.state)}</p></div><div class="acts"><button class="btn gh" onclick="location.hash='accounting-${o.id}'">Accounting</button><button class="btn gh" data-editorder="${o.id}">Edit order</button><button class="btn" data-addstyle="${o.id}">+ Add Style</button></div></div>
  <div class="card"><div class="hd"><h3>Style progress</h3></div><div class="bd">${progressTable([o],{group:false,noFilter:true})}</div></div>`;
}

function vStyle(id,mod){
  const s=sty(id);const o=ord(s.orderId);if(!MODS.some(m=>m[0]===mod))mod='ob';
  const lbl=MODS.find(m=>m[0]===mod)[1];
  const col={ns:'#C9D6D9',ip:'var(--gold)',cp:'var(--ok)'};
  const tabs=MODS.map(m=>`<a href="#style-${s.id}-${m[0]}" class="${m[0]===mod?'on':''}"><i class="dot" style="background:${col[s.status[m[0]]]}"></i>${m[1]}</a>`).join('');
  const body={ob:mOB,po:mPO,prod:mProd,docs:mDocs}[mod](s);
  return `<div class="crumb"><a href="#orders">Orders</a>›<a href="#order-${o.id}">${esc(o.ref)}</a>›<span>${esc(s.no)}</span>›<span>${lbl}</span></div>
  <div class="ph"><div><h1>${lbl} · ${esc(s.no)}</h1></div>
  <div class="acts"><label class="f" style="display:flex;align-items:center;gap:8px">Status<select class="in" id="mst" data-sid="${s.id}" data-mod="${mod}" style="width:auto">${Object.keys(ST).map(k=>`<option value="${k}" ${s.status[mod]===k?'selected':''}>${ST[k]}</option>`).join('')}</select></label>
  <button class="btn gh" onclick="location.hash='order-${o.id}'">Back to order</button></div></div>
  <div class="mtabs">${tabs}</div>${body}`;
}

/* ---------- accounting (order wise) ---------- */
const ACF={oid:'',head:''};
const hd=id=>DB.heads.find(h=>h.id===id);
const entriesOf=oid=>DB.entries.filter(e=>e.orderId===oid);
const accSum=oid=>{let ea=0,ex=0;entriesOf(oid).forEach(e=>{const h=hd(e.head);if(!h)return;if(h.type==='Earning')ea+=+e.amt||0;else ex+=+e.amt||0});return {ea,ex,net:ea-ex}};
const money=(o,v)=>(o.currency==='USD'?'$':o.currency+' ')+n0(Math.round(v));
const accPill=s=>`<span class="st ${s==='Settled'?'cp':'ip'}">${s}</span>`;
const fsize=b=>b>1e6?(b/1e6).toFixed(1)+' MB':Math.max(1,Math.round(b/1e3))+' KB';
const hopts=sel=>['Earning','Expenditure'].map(t=>`<optgroup label="${t}">${DB.heads.filter(h=>h.type===t).map(h=>`<option value="${h.id}" ${h.id===sel?'selected':''}>${esc(h.name)}</option>`).join('')}</optgroup>`).join('');
const subopts=h=>h?h.subs.map(x=>`<option value="${esc(x)}">`).join(''):'';

function vAcc(oid){
  const o=ord(oid);if(ACF.oid!==oid){ACF.oid=oid;ACF.head=''}
  const ss=stylesOf(oid),es=entriesOf(oid),t=accSum(oid);const v=ss.reduce((a,s)=>a+s.qty*s.fob,0);
  const hrow=h=>{const hs=es.filter(e=>e.head===h.id);const tot=hs.reduce((a,e)=>a+(+e.amt||0),0);const pend=hs.filter(e=>e.status==='Pending').reduce((a,e)=>a+(+e.amt||0),0);
    return `<tr><td><b>${esc(h.name)}</b></td><td class="dim">${esc(h.subs.join(', '))}</td><td class="num">${hs.length}</td><td class="num">${n0(tot-pend)}</td><td class="num">${n0(pend)}</td><td class="num"><b>${n0(tot)}</b></td>
    <td><button class="btn sm gh" data-accadd="${h.id}">+ Add</button> <button class="btn sm lk" data-accview="${h.id}">View entries</button></td></tr>`};
  const grp=type=>{const hs=DB.heads.filter(h=>h.type===type);const tot=type==='Earning'?t.ea:t.ex;
    return `<tr class="grp"><td colspan="7"><div class="gt"><b style="color:var(--pri);font-size:var(--h);font-weight:800">${type}</b><span>${hs.length} head${hs.length===1?'':'s'}</span><span style="flex:1"></span><b>${money(o,tot)}</b><button class="btn sm gh" data-accaddhead="${type}">+ Add head</button></div></td></tr>`+hs.map(hrow).join('')};
  const list=es.filter(e=>!ACF.head||e.head===ACF.head).sort((a,b)=>b.date.localeCompare(a.date));
  const rows=list.map(e=>{const h=hd(e.head)||{name:'—',type:''};const s=e.style?sty(e.style):null;
    return `<tr><td>${fdate(e.date)}</td><td><b>${esc(h.name)}</b> <span class="flag" ${h.type==='Earning'?'style="color:var(--ok);background:var(--ok-bg);border-color:var(--ok-bd)"':''}>${h.type}</span></td><td>${esc(e.sub)}</td><td>${s?esc(s.no):'<span class="dim">All styles</span>'}</td><td class="dim">${esc(e.ref)}</td><td class="num"><b>${n0(e.amt)}</b></td><td>${accPill(e.status)}</td>
    <td>${e.docs.length?`<span title="${esc(e.docs.map(d=>d.name).join(', '))}"><span class="ficon">${e.docs.length}</span>${esc(e.docs[0].name)}${e.docs.length>1?' +'+(e.docs.length-1):''}</span>`:'<span class="dim">—</span>'}</td>
    <td><button class="btn sm gh" data-accedit="${e.id}">Edit</button> <button class="btn sm lk" style="color:var(--bad)" data-accdel="${e.id}">Delete</button></td></tr>`}).join('');
  return `<div class="crumb"><a href="#orders">Orders</a>›<a href="#order-${o.id}">${esc(o.ref)}</a>›<span>Accounting</span></div>
  <div class="ph"><div><h1>Accounting · ${esc(o.ref)}</h1><p>Earning and expenditure of this order.</p></div>
  <div class="acts"><button class="btn gh" onclick="location.hash='order-${o.id}'">Back to order</button><button class="btn gh" data-accaddhead="Expenditure">+ Add Head</button><button class="btn" data-accadd>+ Add Entry</button></div></div>
  <div class="card" style="margin-bottom:12px"><div class="hd"><h3>Summary by head (${esc(o.currency)})</h3></div><div class="bd"><div class="scroll"><table class="t"><thead><tr><th>Head</th><th>Sub heads</th><th class="num">Entries</th><th class="num">Settled</th><th class="num">Pending</th><th class="num">Total</th><th>Actions</th></tr></thead>
    <tbody>${grp('Earning')}${grp('Expenditure')}</tbody>
    <tfoot><tr><td colspan="5">Net balance (earning minus expenditure)</td><td class="num">${n0(Math.round(t.net))}</td><td></td></tr></tfoot></table></div></div></div>
  <div class="card" id="ledger"><div class="hd"><h3>Entries</h3><select class="in" id="afh" style="width:auto"><option value="">All heads</option>${hopts(ACF.head)}</select></div><div class="bd"><div class="scroll"><table class="t"><thead><tr><th>Date of costing</th><th>Head</th><th>Sub head</th><th>Style</th><th>Reference</th><th class="num">Amount</th><th>Status</th><th>Documents</th><th>Actions</th></tr></thead>
    <tbody>${rows||'<tr><td colspan="9" class="empty">No entries yet. Use + Add on a head above.</td></tr>'}</tbody></table></div></div></div>`;
}

function accForm(oid,e,headId){
  const o=ord(oid),ss=stylesOf(oid),isNew=!e;
  e=e||{head:headId||DB.heads.find(h=>h.type==='Expenditure').id,sub:'',style:'',date:today(),ref:'',amt:'',status:'Pending',docs:[],remarks:''};
  modal(isNew?'Add accounting entry':'Edit accounting entry',`<div class="lock"><div><span class="note">Order</span><br><b>${esc(o.ref)}</b></div><div><span class="note">Buyer</span><br><b>${esc(o.buyer)}</b></div><div><span class="note">Currency</span><br><b>${esc(o.currency)}</b></div></div>
   <div class="grid">
   <label class="f">Head <small>Earning or Expenditure</small><select class="in" name="head" id="ah">${hopts(e.head)}</select></label>
   <label class="f">Sub head<input class="in" name="sub" id="as" list="sl" value="${esc(e.sub)}" required placeholder="e.g. CNF cost"><datalist id="sl">${subopts(hd(e.head))}</datalist></label>
   <label class="f">Style<select class="in" name="style"><option value="">All styles (order level)</option>${ss.map(s=>`<option value="${s.id}" ${e.style===s.id?'selected':''}>${esc(s.no)} · ${esc(s.name)}</option>`).join('')}</select></label>
   ${fld('date','Date of costing',e.date,'date','required')}${fld('ref','Voucher / reference no',e.ref)}${fld('amt','Amount ('+o.currency+')',e.amt,'number','required min="0" step="0.01"')}
   <label class="f">Status<select class="in" name="status">${['Pending','Settled'].map(x=>`<option ${e.status===x?'selected':''}>${x}</option>`).join('')}</select></label></div>
   <label class="f" style="margin-top:12px">Documents <small>invoice, challan or voucher, up to 10 MB each</small><input class="in" type="file" name="docs" multiple></label>
   ${e.docs.length?`<div class="note">${e.docs.map((d,i)=>`<label style="display:block"><input type="checkbox" name="rmdoc" value="${d.id}"> Remove <b>${esc(d.name)}</b> (${esc(d.size)})${d.hasFile?` · <a href="/files/entry/${d.id}/" target="_blank">Open</a>`:''}</label>`).join('')}</div>`:''}
   <label class="f" style="margin-top:12px">Remarks<textarea class="in" name="remarks" rows="2">${esc(e.remarks)}</textarea></label>`,
   isNew?'Add entry':'Save changes',async fd=>{
    if(!fd.getAll('docs').some(f=>f&&f.name))fd.delete('docs');
    if(!await api(isNew?'/api/orders/'+num(oid)+'/entries/':'/api/entries/'+num(e.id)+'/','POST',fd))return false;
    route();
  });
}
function accHeadForm(type){
  modal('Add head',`<div class="grid">${fld('name','Head name','','text','required placeholder="e.g. Freight"')}
   <label class="f">Classified under<select class="in" name="type">${['Earning','Expenditure'].map(x=>`<option ${type===x?'selected':''}>${x}</option>`).join('')}</select></label></div>
   <label class="f" style="margin-top:12px">Sub heads <small>comma separated, can be added later while entering</small><input class="in" name="subs" placeholder="e.g. Sea freight, Air freight"></label>`,'Add head',async fd=>{
    if(!await api('/api/heads/','POST',Object.fromEntries(fd)))return false;
    route();
  });
}

/* ---------- OB worker assignment ---------- */
let OBD=today(),OBL='Line-1';
const OBM=['SNLS','OL 4T','OL 5T','FL','Bartack','Button','Manual','Iron'];
const emp=id=>DB.emps.find(e=>e.id===id);
const empName=id=>(emp(id)||{name:'(removed)'}).name;
const rosterOf=(op,date,line)=>{const dv=(op.roster||{})[date]||{};const r=Array.isArray(dv)?dv:(dv[line]||[]);const c=+op.count||1;return r.map(v=>typeof v==='string'?{id:v,n:c/r.length}:v)};
const wcell=x=>{const w=rosterOf(x,OBD,OBL);const c=+x.count||1;const t=w.reduce((a,v)=>a+v.n,0);
  return (w.length?w.map(v=>`<span class="flag" style="color:var(--pri);background:var(--alt);border-color:var(--bd)">${esc(empName(v.id))} × ${+v.n.toFixed(2)}</span>`).join(' '):'<span class="dim">Not assigned</span>')+(w.length&&t<c-1e-9?` <span class="flag" style="color:var(--bad);background:var(--bad-bg);border-color:#F2C6C6">${+(c-t).toFixed(2)} unassigned</span>`:'')+' <button type="button" class="btn sm lk" data-obas="'+x.id+'">Assign</button>'};
function obTot(f){let t=0;f.querySelectorAll('input[name=emp]:checked').forEach(c=>{t+=+f['n_'+c.value].value||0});const e=f.querySelector('#asum');if(e)e.textContent=+t.toFixed(2)}
const empChecks=(sel,need)=>`<div oninput="obTot(this.closest('form'))"><p class="note" style="margin:0 0 8px">Tick each worker and enter how many times he or she does this operation on one garment. <b>Assigned <span id="asum">${+Object.values(sel).reduce((a,b)=>a+b,0).toFixed(2)}</span>${need?' of '+need:''}</b></p>
  <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:6px">${DB.emps.map(e=>`<label style="display:flex;gap:6px;align-items:center;font-size:var(--d)"><input type="checkbox" name="emp" value="${e.id}" ${e.id in sel?'checked':''}><span style="flex:1">${esc(e.name)} <span style="color:var(--dim)">${e.id}</span></span><input class="in" type="number" min="1" step="1" name="n_${e.id}" value="${sel[e.id]||1}" style="width:56px" title="Times this worker does the operation"></label>`).join('')}</div>
  <div class="grid" style="margin-top:12px">${fld('newemp','New employee <small>optional</small>','')}${fld('newn','Count for new employee','1','number','min="1" step="1"')}</div></div>`;
function readRoster(fd,need){
  const workers=fd.getAll('emp').map(id=>({id,n:Math.max(1,Math.round(+fd.get('n_'+id)||1))}));
  const newemp=(fd.get('newemp')||'').trim(),newn=Math.max(1,Math.round(+fd.get('newn')||1));
  if(!workers.length&&!newemp){toast('Select at least one employee');return null}
  const t=workers.reduce((a,w)=>a+w.n,0)+(newemp?newn:0);
  if(t>need){toast('Workers add up to '+t+' but the operation count is '+need+'. Reduce a worker count.');return null}
  return {workers,newemp,newn};
}
function obForm(s){
  modal('Add operation',`<div class="grid">${fld('op','Operation','','text','required placeholder="e.g. Shoulder join"')}
   <label class="f">Machine<select class="in" name="m">${OBM.map(m=>`<option>${m}</option>`).join('')}</select></label>
   ${fld('count','Count <small>times done per garment</small>','1','number','min="1" step="1" required')}${fld('smv','SMV (per time)','0.5','number','step="0.01" min="0"')}${fld('rate','Rate (Tk / time)','0.45','number','step="0.01" min="0"')}${fld('wdate','Work date',OBD,'date','required')}
   <label class="f">Line<select class="in" name="line">${LINES.map(l=>`<option ${l===OBL?'selected':''}>${l}</option>`).join('')}</select></label></div>
   <p class="note"><b>Employees for this operation (required)</b>. Their counts must add up to no more than the operation count.</p>${empChecks({},'')}`,'Add operation',async fd=>{
    const d=Object.fromEntries(fd);const need=Math.max(1,Math.round(+d.count||1));
    const r=readRoster(fd,need);if(!r)return false;
    if(!await api('/api/styles/'+num(s.id)+'/operations/','POST',{op:d.op,m:d.m,count:d.count,smv:d.smv,rate:d.rate,wdate:d.wdate,line:d.line,...r}))return false;
    OBD=d.wdate;OBL=d.line;route();
  });
}
function obAssign(s,id){
  const op=s.ob.ops.find(x=>x.id===id);const need=+op.count||1;const sel={};rosterOf(op,OBD,OBL).forEach(w=>sel[w.id]=w.n);
  modal('Assign employees',`<div class="lock"><div><span class="note">Operation</span><br><b>${esc(op.op)}</b></div><div><span class="note">Work date</span><br><b>${fdate(OBD)}</b></div><div><span class="note">Line</span><br><b>${OBL}</b></div><div><span class="note">Count per garment</span><br><b>${need}</b></div></div>${empChecks(sel,need)}`,'Save employees',async fd=>{
    const r=readRoster(fd,need);if(!r)return false;
    if(!await api('/api/operations/'+op.id+'/assign/','POST',{date:OBD,line:OBL,...r}))return false;
    route();
  });
}

function mOB(s){
  const c=obCalc(s);const o=s.ob;
  const rows=o.ops.map((x,i)=>`<tr><td class="dim">${i+1}</td><td><input class="in" data-ob="${x.id}" data-k="op" value="${esc(x.op)}"></td>
   <td><select class="in" data-ob="${x.id}" data-k="m">${['SNLS','OL 4T','OL 5T','FL','Bartack','Button','Manual','Iron'].map(m=>`<option ${x.m===m?'selected':''}>${m}</option>`).join('')}</select></td>
   <td><input class="in" type="number" min="1" step="1" data-ob="${x.id}" data-k="count" value="${x.count||1}" style="width:60px"></td>
   <td><input class="in" type="number" step="0.01" data-ob="${x.id}" data-k="smv" value="${x.smv}" style="width:80px"></td><td class="num">${((+x.smv||0)*(+x.count||1)).toFixed(2)}</td><td class="num">${x.smv?Math.round(60/(x.smv*(+x.count||1))):0}</td>
   <td><input class="in" type="number" step="0.01" data-ob="${x.id}" data-k="rate" value="${x.rate}" style="width:80px"></td><td class="num">${n2((+x.rate||0)*(+x.count||1))}</td><td>${wcell(x)}</td><td><button class="btn sm lk" data-obdel="${x.id}" title="Remove operation">✕</button></td></tr>`).join('');
  return `<div class="card"><div class="hd"><h3>Operations</h3><button class="btn sm gh" data-obadd>+ Add operation</button></div><div class="bd">
   <div class="tools"><label class="f" style="display:flex;align-items:center;gap:8px">Work date<input class="in" type="date" id="obd" value="${OBD}"></label><label class="f" style="display:flex;align-items:center;gap:8px">Line<select class="in" id="obl" style="width:auto">${LINES.map(l=>`<option ${l===OBL?'selected':''}>${l}</option>`).join('')}</select></label><button class="btn sm gh" data-obcopy>Copy previous day's employees</button></div>
   <div class="scroll"><table class="t"><thead><tr><th>SL</th><th>Operation</th><th>Machine</th><th title="Times the operation is done to make one garment">Count</th><th>SMV (per time)</th><th class="num">Total SMV</th><th class="num">Target / hr @100%</th><th>Rate (Tk / time)</th><th class="num">Total rate (Tk / pc)</th><th>Employees on ${fdate(OBD)} · ${OBL}</th><th></th></tr></thead>
   <tbody>${rows||'<tr><td colspan="11" class="empty">No operations yet. Add the first operation.</td></tr>'}</tbody>
   <tfoot><tr><td colspan="4">Total</td><td></td><td class="num">${c.smv.toFixed(2)}</td><td></td><td></td><td class="num">${n2(c.rate)}</td><td></td><td></td></tr></tfoot></table></div></div></div>`;
}

function mPO(s){
  const t=poTotal(s),diff=t-s.qty;
  const cl=(s.colors||'').split(',').map(x=>x.trim()).filter(Boolean);
  const used=[...new Set(s.pos.map(p=>p.size).filter(Boolean))];
  const order=[],by={};s.pos.forEach(p=>{if(!by[p.po]){by[p.po]=[];order.push(p.po)}by[p.po].push([p])});
  const blocks=order.map(no=>{
    const L=by[no],q=L.reduce((a,x)=>a+poQty(x[0]),0),lots=new Set(L.map(x=>x[0].lot)).size;
    const rows=L.map(([p],k)=>`<tr><td class="dim">${k+1}</td><td><input class="in" data-po="${p.id}" data-k="lot" value="${esc(p.lot)}" style="width:90px" placeholder="Lot no"></td>
     <td><input class="in" list="pcl" data-po="${p.id}" data-k="color" value="${esc(p.color)}" style="width:140px"></td>
     <td><input class="in" list="psz" data-po="${p.id}" data-k="size" value="${esc(p.size)}" placeholder="e.g. M, 38, 32 x 30" style="width:140px"></td>
     <td><input class="in" type="number" min="0" data-po="${p.id}" data-k="qty" value="${p.qty||0}" style="width:100px"></td>
     <td><button class="btn sm lk" data-podel="${p.id}" title="Remove this lot line">✕</button></td></tr>`).join('');
    return `<div class="po"><div class="pohd"><div class="pot"><b>PO ${esc(no)}</b><span>Ship date ${fdate(L[0][0].ship)}</span><span>${lots} lot${lots===1?'':'s'}</span><span><b>${n0(q)} pcs</b></span></div>
      <div class="acts"><button class="btn sm gh" data-poedit="${esc(no)}">Edit PO</button><button class="btn sm" data-poaddlot="${esc(no)}">+ Add lot</button><button class="btn sm lk" data-podelpo="${esc(no)}">Remove PO</button></div></div>
     <div class="scroll"><table class="t"><thead><tr><th>SL</th><th>Lot</th><th>Color</th><th>Size</th><th class="num">Qty (pcs)</th><th></th></tr></thead><tbody>${rows}</tbody>
     <tfoot><tr><td colspan="4">Total of PO ${esc(no)}</td><td class="num">${n0(q)}</td><td></td></tr></tfoot></table></div></div>`}).join('');
  return `<div class="card"><div class="hd"><h3>Purchase orders and lots</h3><button class="btn" data-poadd>+ Add PO</button></div><div class="bd">
   <datalist id="pcl">${cl.map(c=>`<option value="${esc(c)}">`).join('')}</datalist><datalist id="psz">${used.map(z=>`<option value="${esc(z)}">`).join('')}</datalist>
   <p class="note" style="margin:0 0 12px">All POs: <b>${n0(t)}</b> of style quantity <b>${n0(s.qty)}</b> pcs. ${diff===0?'<span style="color:var(--ok);font-weight:700">Fully covered.</span>':diff<0?`<span style="color:var(--wip);font-weight:700">${n0(-diff)} pcs not yet on a PO.</span>`:`<span style="color:var(--bad);font-weight:700">${n0(diff)} pcs over the style quantity.</span>`}</p>
   ${blocks||'<div class="empty">No purchase orders yet. Click + Add PO, then add its lots.</div>'}
  </div></div>`;
}

/* ---------- worker payment from production ---------- */
const PYD={sid:'',d:''};
const payOf=(s,l)=>l.pay||[];
function payReport(s){
  const sew=s.prod.log.filter(l=>l.stage==='Sewing');
  const dates=[...new Set(sew.map(l=>l.date))].sort().reverse();
  if(PYD.sid!==s.id){PYD.sid=s.id;PYD.d=dates[0]||''}
  const use=sew.filter(l=>!PYD.d||l.date===PYD.d);
  const W={};let un=0;
  use.forEach(l=>payOf(s,l).forEach(x=>{if(!x.emp){un+=x.amt;return}const w=W[x.emp]=W[x.emp]||{ops:{},lines:{},pcs:0,amt:0};w.ops[x.op]=1;w.lines[x.line||'—']=1;w.pcs+=x.pcs;w.amt+=x.amt}));
  const ids=Object.keys(W).sort((a,b)=>empName(a).localeCompare(empName(b)));
  const rows=ids.map((id,i)=>{const w=W[id];return `<tr><td class="dim">${i+1}</td><td><b>${esc(empName(id))}</b></td><td class="dim">${esc(id)}</td><td>${esc(Object.keys(w.lines).sort().join(', '))}</td><td>${esc(Object.keys(w.ops).join(', '))}</td><td class="num">${n0(Math.round(w.pcs))}</td><td class="num"><b>${n2(w.amt)}</b></td></tr>`}).join('');
  const tot=ids.reduce((a,id)=>a+W[id].amt,0);
  return `<div class="card" style="margin-top:12px"><div class="hd"><h3>Employee output and payment · ${esc(s.no)}</h3><label class="f" style="display:flex;align-items:center;gap:8px">Date<select class="in" id="pyd" style="width:auto"><option value="">All dates</option>${dates.map(d=>`<option value="${d}" ${PYD.d===d?'selected':''}>${fdate(d)}</option>`).join('')}</select></label></div><div class="bd">
   <div class="scroll"><table class="t"><thead><tr><th>SL</th><th>Worker</th><th>Employee ID</th><th>Line</th><th>Operations</th><th class="num">Output (pcs × count)</th><th class="num">Payment (Tk)</th></tr></thead>
   <tbody>${rows||'<tr><td colspan="7" class="empty">No sewing output recorded yet.</td></tr>'}</tbody>
   <tfoot><tr><td colspan="6">Total payable</td><td class="num">${n2(tot)}</td></tr></tfoot></table></div>
   ${un>0?`<p class="note"><b style="color:var(--bad)">Tk ${n2(un)} not assigned.</b> Some operations had no worker on the selected date. Assign workers in Operational Bulletin.</p>`:''}
   <p class="note">Output and payment are counted for the employees assigned to each operation on that date and line.</p></div></div>`;
}

function mProd(s){
  const stg=['Cutting','Sewing','Finishing','Packing'];const o=ord(s.orderId);
  const gk={};s.prod.log.forEach(l=>{const k=l.date+'|'+l.stage;(gk[k]=gk[k]||{date:l.date,stage:l.stage,e:[]}).e.push(l)});
  const groups=Object.values(gk).sort((a,b)=>a.date.localeCompare(b.date)||stg.indexOf(a.stage)-stg.indexOf(b.stage));
  const dayN={};groups.forEach(g=>dayN[g.date]=(dayN[g.date]||0)+1);
  const cum={};let lastD='',di=-1;
  const log=groups.map(g=>{
    const day=g.e.reduce((a,l)=>a+(+l.qty||0),0);cum[g.stage]=(cum[g.stage]||0)+day;
    const first=g.date!==lastD;if(first){lastD=g.date;di++}
    const bg=di%2?'#EAF3F6':'#fff',st=`style="background:${bg}"`;
    const lines=g.e.filter(l=>l.line&&l.line!=='—').map(l=>`${esc(l.line)}: ${n0(l.qty)}`).join(', ')||'<span class="dim">—</span>';
    let pay='<span class="dim">—</span>';
    if(g.stage==='Sewing'){const pl=g.e.flatMap(l=>payOf(s,l));pay=n0(Math.round(pl.filter(x=>x.emp).reduce((a,x)=>a+x.amt,0)))+(pl.some(x=>!x.emp)?' <span class="flag" style="color:var(--bad);background:var(--bad-bg);border-color:#F2C6C6">Unassigned</span>':'')}
    return `<tr>${first?`<td rowspan="${dayN[g.date]}" style="background:${bg};font-weight:700;vertical-align:top">${fdate(g.date)}</td>`:''}<td ${st}>${esc(o.ref)}</td><td ${st}>${esc(s.no)}</td><td ${st}><b>${esc(g.stage)}</b></td><td ${st} class="dim">${lines}</td><td class="num" ${st}><b>${n0(day)}</b></td><td class="num" ${st}><b>${n0(cum[g.stage])}</b></td><td class="num" ${st}>${pay}</td><td ${st}><button class="btn sm lk" data-prdelg="${g.date}|${g.stage}" title="Remove">✕</button></td></tr>`}).join('');
  return `<div class="card"><div class="hd"><h3>Daily production</h3></div><div class="bd">
   <form id="prf" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;align-items:end;margin-bottom:14px">
    <label class="f">Date<input class="in" type="date" id="prd" value="${today()}" required></label>
    <label class="f">Stage<select class="in" id="prs">${stg.map(x=>`<option>${x}</option>`).join('')}</select></label>
    <label class="f">Line<select class="in" id="prl">${['—',...LINES].map(x=>`<option>${x}</option>`).join('')}</select></label>
    <label class="f">Quantity (pcs)<input class="in" type="number" min="1" id="prq" required></label>
    <button class="btn" style="justify-content:center">Add</button></form>
   <div class="scroll"><table class="t"><thead><tr><th>Date</th><th>Order</th><th>Style</th><th>Stage</th><th>Lines</th><th class="num">Day's production (pcs)</th><th class="num">Cumulative (pcs)</th><th class="num">Worker pay (Tk)</th><th></th></tr></thead><tbody>${log||'<tr><td colspan="9" class="empty">No production recorded yet.</td></tr>'}</tbody></table></div></div></div>${payReport(s)}`;
}

function mDocs(s){
  const rows=s.docs.map(d=>`<tr><td><span class="ficon">${esc(d.type)}</span><b>${esc(d.name)}</b></td><td>${esc(d.cat)}</td><td class="dim">${esc(d.size)}</td><td>${esc(d.by)}</td><td>${fdate(d.date)}</td>
    <td><button class="btn sm gh" data-docview="${d.id}">View</button> <button class="btn sm lk" style="color:var(--bad)" data-docdel="${d.id}">Delete</button></td></tr>`).join('');
  return `<div class="card"><div class="hd"><h3>Documents</h3></div><div class="bd">
   <div class="tools"><label class="f" style="display:flex;align-items:center;gap:8px">Category<select class="in" id="dcat" style="width:auto">${['Tech pack','Approval','Lab test','Artwork','Shipping','Other'].map(x=>`<option>${x}</option>`).join('')}</select></label>
    <label class="drop" id="drop" style="flex:1;margin:0">Drop files here or click to choose (up to 10 MB each)<input type="file" id="dfile" multiple class="hidden"></label></div>
   <div class="scroll"><table class="t"><thead><tr><th>File</th><th>Category</th><th>Size</th><th>Uploaded by</th><th>Date</th><th>Actions</th></tr></thead><tbody>${rows||'<tr><td colspan="6" class="empty">No documents yet.</td></tr>'}</tbody></table></div></div></div>`;
}

function vPlace(k){
  const M={maintenance:['Maintenance','Master information used across the system.',[['Buyers','Buyer names, country, payment terms'],['Items and fabrics','Garment items, fabric types, GSM'],['Machines and operations','Machine types and the standard operation library for OB'],['Units and currencies','UOM, currency and conversion'],['Users and roles','Who can view, create and approve']]],
    inventory:['Inventory','Stock for production, from raw material to finished goods.',[['Raw material inventory','Fabric and trims received for production'],['Back-to-back inventory','Material bought against back-to-back LC'],['Sub-production inventory','Cut panels and work in progress between stages'],['Final goods inventory','Packed goods ready to ship']]],
    labour:['Daily Labour Cost Management','Daily workers bill, worked out from production output.',[['Daily workers bill','Pieces from the production report × OB allowed rate'],['Line and operator view','Output and earnings by line and operator'],['Approval','Supervisor approval before payment']]],
    payments:['Payments','Payment of workers bills and other transactions.',[['Bill disbursement','Pay approved daily workers bills'],['Payment records','History by worker, line and date'],['Reports','Payment summaries by period']]]}[k];
  return `<div class="ph"><div><h1>${M[0]}</h1><p>${M[1]}</p></div><span class="flag">Placeholder: detailed requirements to follow</span></div>
  <div class="ph-mod">${M[2].map(x=>`<div class="card"><div class="bd"><h3 style="font-size:12px;margin-bottom:4px">${x[0]}</h3><p class="note" style="margin:0">${x[1]}</p></div></div>`).join('')}</div>
  <p class="note">This module is outside the current BRS scope. The cards show the planned sub-areas so the navigation can be reviewed end to end.</p>`;
}

/* ---------- modals ---------- */
function modal(title,body,okText,onOk){
  $('#modal').innerHTML=`<div class="ov" id="ovl"><form class="modal" id="mf"><div class="hd"><h3>${title}</h3><button type="button" class="x" data-close aria-label="Close">×</button></div><div class="bd">${body}</div><div class="ft"><button type="button" class="btn gh" data-close>Cancel</button><button class="btn">${okText}</button></div></form></div>`;
  $('#mf').addEventListener('submit',async e=>{
    e.preventDefault();const form=e.target,ok=form.querySelector('.ft .btn:not(.gh)');
    if(ok.disabled)return;ok.disabled=true;
    const keep=await onOk(new FormData(form))===false;
    if(keep)ok.disabled=false;else if(form.isConnected)closeModal();
  });
  const first=$('#mf .bd input:not([readonly]),#mf .bd select');first&&first.focus();
}
const closeModal=()=>$('#modal').innerHTML='';
const fld=(n,l,v='',t='text',x='')=>`<label class="f">${l}<input class="in" name="${n}" type="${t}" value="${esc(v)}" ${x}></label>`;
function importForm(){
  let checked=false;
  modal('Import from Excel',`<p class="note" style="margin:0 0 12px">1. <a href="/api/import/template/" download><b>Download the template</b></a> and type your data in it.<br>2. Choose the file and click <b>Check file</b>. Nothing is saved yet.<br>3. If there is no error, click <b>Confirm import</b>.</p>
    <label class="f">Excel file (.xlsx)<input class="in" type="file" name="file" accept=".xlsx" required></label><div id="imp" style="margin-top:12px"></div>`,'Check file',async fd=>{
    const button=$('#mf .ft .btn:not(.gh)');
    if(checked)fd.append('commit','1');
    const out=await api('/api/import/','POST',fd);
    if(!out)return false;
    if(out.saved){route();return}
    const c=out.counts,box=$('#imp');
    checked=!out.errors.length;
    box.innerHTML=checked
      ?`<p><b style="color:var(--ok)">File is ready.</b> ${c.orders} orders, ${c.styles} styles, ${c.po_lines} PO lines will be added.</p>`
      :`<p><b style="color:var(--bad)">Nothing was saved. Fix these rows and choose the file again.</b></p><ul>${out.errors.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`;
    button.textContent=checked?'Confirm import':'Check file';
    return false;
  });
  $('#mf input[type=file]').onchange=()=>{checked=false;$('#imp').innerHTML='';$('#mf .ft .btn:not(.gh)').textContent='Check file'};
}
function orderForm(o){
  const isNew=!o;o=o||{ref:DB.nextRef,buyer:'',season:'SS-27',merch:'Tanvir Ahmed',date:today(),ship:'',currency:'USD',pay:'LC at sight',state:'New',remarks:''};
  const buyers=[...new Set(DB.orders.map(x=>x.buyer))];
  modal(isNew?'New order':'Edit order '+esc(o.ref),`<div class="grid">
    ${fld('ref','Order ref <small>auto, unique</small>',o.ref,'text','readonly')}
    <label class="f">Buyer<input class="in" name="buyer" list="bl" value="${esc(o.buyer)}" required><datalist id="bl">${buyers.map(b=>`<option value="${esc(b)}">`).join('')}</datalist></label>
    ${fld('season','Season',o.season,'text','required')}${fld('merch','Merchandiser',o.merch,'text','required')}
    ${fld('date','Order date',o.date,'date','required')}${fld('ship','Ship date',o.ship,'date','required')}
    <label class="f">Currency<select class="in" name="currency">${['USD','EUR','GBP','BDT'].map(x=>`<option ${o.currency===x?'selected':''}>${x}</option>`).join('')}</select></label>
    ${fld('pay','Payment terms',o.pay)}
    <label class="f">State<select class="in" name="state">${['New','Running','Shipped'].map(x=>`<option ${o.state===x?'selected':''}>${x}</option>`).join('')}</select></label>
    </div><label class="f" style="margin-top:12px">Remarks<textarea class="in" name="remarks" rows="2">${esc(o.remarks)}</textarea></label>`,
    isNew?'Create order':'Save changes',async fd=>{
      const out=await api(isNew?'/api/orders/':'/api/orders/'+num(o.id)+'/','POST',Object.fromEntries(fd));
      if(!out)return false;
      if(isNew)go('order-'+out.id);else route();
    });
}
function styleForm(oid){
  const o=ord(oid);
  modal('Add style',`<div class="lock"><div><span class="note">Order</span><br><b>${esc(o.ref)}</b></div><div><span class="note">Buyer</span><br><b>${esc(o.buyer)}</b></div><div><span class="note">Ship date</span><br><b>${fdate(o.ship)}</b></div></div>
   <div class="grid">${fld('no','Style no <small>unique</small>','','text','required placeholder="e.g. NW-TS-2704"')}${fld('name','Description','','text','required placeholder="e.g. Men v-neck tee"')}
   <label class="f">Item<select class="in" name="item">${['T-Shirt','Polo Shirt','Tank Top','Hoodie','Sweatshirt','Jogger','Dress','Leggings','Fleece Top','Sleepwear'].map(x=>`<option>${x}</option>`).join('')}</select></label>
   ${fld('fabric','Fabric','100% cotton single jersey 160 GSM')}${fld('qty','Order qty (pcs)','','number','required min="1"')}${fld('fob','Target FOB / pc (USD)','','number','step="0.01" min="0"')}${fld('colors','Colors <small>comma separated</small>','')}</div>
   <p class="note">The style is created under ${esc(o.ref)}. OB, PO, production and documents start as Not Started. Accounting is kept at order level.</p>`,'Create style',async fd=>{
    if(!await api('/api/orders/'+num(oid)+'/styles/','POST',Object.fromEntries(fd)))return false;
    route();
  });
}

/* ---------- events ---------- */
const curStyle=()=>{const p=location.hash.slice(1).split('-');return p[0]==='style'?sty(p[1]):null};
function after(){
  const fq=$('#fq'),fb=$('#fb'),fs=$('#fs');
  const refilter=()=>{F.q=fq.value;F.buyer=fb.value;F.st=fs.value;
    if($('#pt'))$('#pt').innerHTML=progressTable(filteredOrders());else{const pos=fq.selectionStart;route();const n=$('#fq');n.focus();n.setSelectionRange(pos,pos)}};
  if(fq){fq.oninput=refilter;fb.onchange=refilter;fs.onchange=refilter}
  const drop=$('#drop'),df=$('#dfile');
  if(drop){
    const add=async files=>{const s=curStyle();const fd=new FormData();fd.append('category',$('#dcat').value);[...files].forEach(f=>fd.append('files',f));
      if(await api('/api/styles/'+num(s.id)+'/documents/','POST',fd))route();else df.value=''};
    df.onchange=()=>df.files.length&&add(df.files);
    drop.ondragover=e=>{e.preventDefault();drop.classList.add('ov')};drop.ondragleave=()=>drop.classList.remove('ov');
    drop.ondrop=e=>{e.preventDefault();drop.classList.remove('ov');e.dataTransfer.files.length&&add(e.dataTransfer.files)};
  }
  const prf=$('#prf');
  if(prf)prf.onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;const s=curStyle();
    const en={date:$('#prd').value,stage:$('#prs').value,line:$('#prl').value,qty:$('#prq').value};
    if(await api('/api/styles/'+num(s.id)+'/production/','POST',en))route();busy=false};
}
document.addEventListener('click',e=>{
  const t=e.target.closest('button,[data-close]');if(!t)return;
  const d=t.dataset;const s=curStyle();
  if('close' in d){if(e.target===t)closeModal();return}
  if(d.open){const [sid,m]=d.open.split('-');go('style-'+sid+'-'+m)}
  else if(d.addstyle)styleForm(d.addstyle);
  else if('import' in d)importForm();
  else if('neworder' in d)orderForm();
  else if(d.editorder)orderForm(ord(d.editorder));
  else if('accadd' in d)accForm(location.hash.slice(1).split('-')[1],null,d.accadd);
  else if('accaddhead' in d)accHeadForm(d.accaddhead);
  else if(d.accedit)accForm(location.hash.slice(1).split('-')[1],DB.entries.find(x=>x.id===d.accedit));
  else if(d.accdel){const en=DB.entries.find(x=>x.id===d.accdel);modal('Delete entry','<p style="margin:0">Delete this entry of <b>'+n0(en.amt)+'</b> ('+esc(en.sub)+')?</p>','Delete',async()=>{if(!await api('/api/entries/'+num(en.id)+'/','DELETE'))return false;route()})}
  else if('accview' in d){ACF.head=d.accview;route();const L=$('#ledger');L&&L.scrollIntoView()}
  else if('obadd' in d)obForm(s);
  else if(d.obas!==undefined)obAssign(s,+d.obas);
  else if('obcopy' in d)api('/api/styles/'+num(s.id)+'/copy-previous/','POST',{date:OBD}).then(out=>out&&stay());
  else if(d.obdel)api('/api/operations/'+d.obdel+'/','DELETE').then(out=>out&&stay());
  else if('poadd' in d){const o=ord(s.orderId);modal('Add PO',`<div class="grid">${fld('po','PO number','','text','required placeholder="e.g. PO-4501"')}${fld('ship','Ship date',o.ship,'date','required')}</div><p class="note">After adding the PO, use + Add lot to enter its lots.</p>`,'Add PO',async fd=>{if(!await api('/api/styles/'+num(s.id)+'/po/','POST',Object.fromEntries(fd)))return false;route()})}
  else if(d.poaddlot!==undefined)api('/api/styles/'+num(s.id)+'/po/lot/','POST',{po:d.poaddlot}).then(out=>out&&stay());
  else if(d.poedit!==undefined){const old=d.poedit;const L=s.pos.filter(p=>p.po===old);modal('Edit PO',`<div class="grid">${fld('po','PO number',old,'text','required')}${fld('ship','Ship date',L[0].ship,'date','required')}</div>`,'Save',async fd=>{if(!await api('/api/styles/'+num(s.id)+'/po/edit/','POST',{old,...Object.fromEntries(fd)}))return false;route()})}
  else if(d.podelpo!==undefined){const no=d.podelpo;modal('Remove PO','<p style="margin:0">Remove <b>PO '+esc(no)+'</b> with all its lots?</p>','Remove',async()=>{if(!await api('/api/styles/'+num(s.id)+'/po/','DELETE',{po:no}))return false;route()})}
  else if(d.podel)api('/api/po-lines/'+d.podel+'/','DELETE').then(out=>out&&stay());
  else if(d.prdelg){const [dt,sg]=d.prdelg.split('|');modal('Remove production entries','<p style="margin:0">Remove all <b>'+esc(sg)+'</b> entries of <b>'+fdate(dt)+'</b>?</p>','Remove',async()=>{if(!await api('/api/styles/'+num(s.id)+'/production/','DELETE',{date:dt,stage:sg}))return false;route()})}
  else if(d.docdel){const doc=s.docs.find(x=>x.id===d.docdel);modal('Delete document',`<p style="margin:0">Delete <b>${esc(doc.name)}</b> from style ${esc(s.no)}?</p>`,'Delete',async()=>{if(!await api('/api/documents/'+num(doc.id)+'/','DELETE'))return false;route()})}
  else if(d.docview){const doc=s.docs.find(x=>x.id===d.docview);const url='/files/style/'+num(doc.id)+'/';
    const view=!doc.hasFile?'This is a sample record, so no file is attached.':`<a class="btn gh" href="${url}" target="_blank">Open file</a> <a class="btn gh" href="${url}?download=1">Download</a>`;
    modal(esc(doc.name),`<div class="lock"><div><span class="note">Style</span><br><b>${esc(s.no)}</b></div><div><span class="note">Category</span><br><b>${esc(doc.cat)}</b></div><div><span class="note">Size</span><br><b>${esc(doc.size)}</b></div><div><span class="note">Uploaded</span><br><b>${esc(doc.by)}, ${fdate(doc.date)}</b></div></div><div class="empty" style="border:1px dashed var(--bd);border-radius:8px">${view}</div>`,'Done',()=>{})}
});
// inline edits: save on change, re-render numbers on change
document.addEventListener('change',async e=>{
  const t=e.target,d=t.dataset,s=curStyle();
  if(t.id==='ah'){const h=hd(t.value),inp=$('#as');$('#sl').innerHTML=subopts(h);if(inp.value&&!h.subs.some(x=>x.toLowerCase()===inp.value.toLowerCase()))inp.value='';return}
  if(t.id==='obd'||t.id==='obl'||t.id==='pyd'){if(t.id==='obd')OBD=t.value||today();else if(t.id==='obl')OBL=t.value;else PYD.d=t.value;stay();return}
  if(t.id==='afh'){ACF.head=t.value;route();return}
  if(t.id==='mst'){const out=await api('/api/styles/'+num(d.sid)+'/status/'+d.mod+'/','POST',{status:t.value});if(out)toast(MODS.find(m=>m[0]===d.mod)[1]+' marked '+ST[t.value]);route();return}
  if(!s)return;
  let url;
  if(d.ob!==undefined)url='/api/operations/'+d.ob+'/';
  else if(d.po!==undefined)url='/api/po-lines/'+d.po+'/';
  else return;
  await api(url,'PATCH',{field:d.k,value:t.value});
  // Redraw once the cursor has left the table, so tabbing between cells is not interrupted.
  redrawSoon(t);
});
let redrawTimer;
function redrawSoon(edited){
  clearTimeout(redrawTimer);
  redrawTimer=setTimeout(()=>{
    const a=document.activeElement;
    let sel=null;
    if(a&&a!==edited&&a.dataset&&a.dataset.k)sel=(a.dataset.ob!==undefined?`[data-ob="${a.dataset.ob}"]`:`[data-po="${a.dataset.po}"]`)+`[data-k="${a.dataset.k}"]`;
    const typed=sel?a.value:null;
    if($('#ovl'))return;
    stay();
    if(sel){const el=$(sel);if(el){el.value=typed;el.focus()}}
  },150);
}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('#ovl'))closeModal()});

/* ---------- login ---------- */
function enter(name){signedIn=true;$('#login').classList.add('hidden');$('#app').classList.remove('hidden');$('#un').textContent=name;$('#av').textContent=name.charAt(0);route()}
function showLogin(){signedIn=false;closeModal();$('#app').classList.add('hidden');$('#login').classList.remove('hidden');$('#lp').value=''}
$('#lf').onsubmit=async e=>{e.preventDefault();
  try{const out=await request('/api/login/','POST',{username:$('#lu').value.trim(),password:$('#lp').value});
    DB=out.state;if(!location.hash)location.hash='dashboard';enter(out.user)}
  catch(err){toast(err.message)}};
$('#out').onclick=async()=>{try{await request('/api/logout/','POST',{})}catch(e){}showLogin()};
const rs=$('#reset');
if(rs)rs.onclick=()=>modal('Reset demo data','<p style="margin:0">Put all data back to the original sample data? Everything entered in the database will be lost, for all users.</p>','Reset',async()=>{if(!await api('/api/reset/','POST',{}))return false;route()});
request('/api/me/').then(out=>{if(out.user){DB=out.state;enter(out.user)}}).catch(err=>toast(err.message));

window.obTot=obTot;
})();

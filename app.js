{
/* ---------- helpers ---------- */
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>Math.round(n||0).toLocaleString('vi-VN');
const dec=(v,d)=>(+v.toFixed(d)).toString().replace('.',',');
const short=n=>{const a=Math.abs(n||0);return a>=1e9?dec(n/1e9,2)+' tỷ':a>=1e6?dec(n/1e6,1)+'tr':a>=1e3?Math.round(n/1000)+'k':String(Math.round(n||0))};
const words=n=>n>=1e9?dec(n/1e9,1)+' tỷ':n>=1e6?dec(n/1e6,1)+' triệu':Math.round(n/1000)+' nghìn';
const pad=n=>String(n).padStart(2,'0');
const iso=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const today=()=>iso(new Date());
const curM=()=>today().slice(0,7);
const dim=m=>{const [y,mm]=m.split('-').map(Number);return new Date(y,mm,0).getDate()};
const addM=(m,k)=>{const [y,mm]=m.split('-').map(Number);const d=new Date(y,mm-1+k,1);return d.getFullYear()+'-'+pad(d.getMonth()+1)};
const mName=m=>'Tháng '+Number(m.slice(5))+'/'+m.slice(0,4);
const mShort=m=>'Th'+Number(m.slice(5));
const pct=x=>(Math.min(1,Math.max(0,x||0))*100).toFixed(1)+'%';
const sum=(a,f=t=>t.amt)=>a.reduce((s,t)=>s+(Number(f(t))||0),0);
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const DOW=['Chủ nhật','Thứ Hai','Thứ Ba','Thứ Tư','Thứ Năm','Thứ Sáu','Thứ Bảy'];
const parseD=s=>{const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const BP='<i></i><i></i><i></i><i></i>';

const DEFAULT_CATS=[
 {id:'an',name:'Ăn uống',limit:9e6,o:1},{id:'nha',name:'Nhà cửa',limit:8e6,o:2,fixed:true},{id:'cho',name:'Đi chợ',limit:6e6,o:3},
 {id:'sam',name:'Mua sắm',limit:3e6,o:4},{id:'lai',name:'Đi lại',limit:2e6,o:5},{id:'giai',name:'Giải trí',limit:1.5e6,o:6},{id:'khoe',name:'Sức khỏe',limit:1e6,o:7}];
const SRC=['Lương','Thưởng','Kinh doanh','Khác'];
const COLORS=['#6e51a3','#2f6fd6','#2f7a4e','#e0a21b','#e2603f','#17a2b8','#d6589f','#7a7a7d','#8b6bc6','#4a9466'];
const KW=[['an',['phở','bún','cơm','cà phê','cafe','coffee','trà','ăn','bánh','lẩu','highlands','nhà hàng','quán']],['cho',['chợ','siêu thị','coop','co.op','bách hóa','winmart','rau','thịt']],['lai',['grab','xăng','taxi','gửi xe','be ','xanh sm','vé xe']],['sam',['shopee','lazada','tiki','áo','quần','giày','uniqlo','mua']],['giai',['phim','cgv','karaoke','game','concert','du lịch']],['khoe',['thuốc','khám','bệnh viện','nha khoa','gym']],['nha',['điện','nước','internet','sửa nhà','tiền nhà','gas']]];

/* ---------- state ---------- */
const S={tx:[],bills:[],goals:[],cats:[],cfg:null,mode:'loading',err:'',code:'',authMsg:'',authEmail:'',busy:false};
const U={view:'tong-quan',month:curM(),ov:0,bud:0,plan:'goals',filter:'all',q:'',sel:null,flash:'',newId:null};
let me='a';try{me=localStorage.getItem('moflo-me')||'a'}catch(e){}
const SR=window.SpeechRecognition||window.webkitSpeechRecognition;let rec=null,TESS=null;
const cats=()=>(S.cats.length?[...S.cats]:DEFAULT_CATS).sort((a,b)=>(a.o||0)-(b.o||0));
const catN=id=>id==='thu'?'Thu nhập':(cats().find(c=>c.id===id)||{name:'Khác'}).name;
const members=()=>S.cfg&&S.cfg.members&&S.cfg.members.length===2?S.cfg.members:[{id:'a',name:'Minh'},{id:'b',name:'Lan'}];
const whoN=w=>w==='c'?'Chung':(members().find(m=>m.id===w)||{name:'?'}).name;
const chipOf=w=>w==='c'?members().map(m=>m.name[0]).join('+'):(whoN(w)[0]||'?').toUpperCase();
const thr=()=>S.cfg&&S.cfg.thr||0.8;

/* ---------- storage: Supabase + offline cache + outbox ---------- */
const COLS=['tx','bills','goals','cats'];
const LS='moflo-local-v1',LSC='moflo-cache-v1',LSQ='moflo-outbox-v1',LSB='moflo-sb',LSM='moflo-mode';
let sb=null,HID=null,USER=null,chan=null,flushing=false;
const store=(k,v)=>{try{v===undefined?localStorage.removeItem(k):localStorage.setItem(k,JSON.stringify(v))}catch(e){}};
const load=(k,d)=>{try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return d}};
function sbConf(){const c=window.MOFLO_CONFIG||{},o=load(LSB,null)||{};return {url:(o.url||c.supabaseUrl||'').trim(),key:(o.key||c.supabaseAnonKey||'').trim()}}
const snap=()=>({tx:S.tx,bills:S.bills,goals:S.goals,cats:S.cats,cfg:S.cfg});
function applyData(d){d=d||{};COLS.forEach(k=>S[k]=Array.isArray(d[k])?d[k]:[]);S.cfg=d.cfg||null}
function persist(){if(S.mode==='local')store(LS,snap());else if(HID)store(LSC,{hid:HID,...snap()})}
let outbox=load(LSQ,[]);
function setLocal(col,id,data){if(col==='cfg'){S.cfg=data;return}const a=S[col];if(!a)return;const i=a.findIndex(x=>x.id===id);if(i<0)a.push({...data,id});else a[i]={...data,id}}
function unsetLocal(col,id){if(col==='cfg')S.cfg=null;else if(S[col])S[col]=S[col].filter(x=>x.id!==id)}
async function flush(){
 if(!sb||!HID||!USER||flushing||!outbox.length)return;
 flushing=true;
 while(outbox.length){
  const op=outbox[0];
  try{
   const r=op.del?await sb.from('items').delete().match({household_id:HID,col:op.col,id:op.id})
    :await sb.from('items').upsert({household_id:HID,col:op.col,id:op.id,data:op.data,updated_at:new Date().toISOString()});
   if(r.error)throw r.error;
   outbox.shift();store(LSQ,outbox);
  }catch(e){flushing=false;render();setTimeout(flush,15000);return}
 }
 flushing=false;render();
}
function enqueue(op){outbox=outbox.filter(o=>!(o.col===op.col&&o.id===op.id));outbox.push(op);store(LSQ,outbox);flush()}
async function put(col,id,data){const clean={...data};delete clean.id;setLocal(col,id,clean);persist();render();if(S.mode==='cloud')enqueue({col,id,data:clean})}
async function del(col,id){unsetLocal(col,id);persist();render();if(S.mode==='cloud')enqueue({col,id,del:true})}
async function pull(){
 const rows=[];
 for(let from=0;;from+=1000){
  const {data,error}=await sb.from('items').select('col,id,data').eq('household_id',HID).range(from,from+999);
  if(error)throw error;rows.push(...data);if(data.length<1000)break;
 }
 const before=snap();applyData({});
 rows.forEach(r=>setLocal(r.col,r.id,r.data));
 outbox.forEach(op=>op.del?unsetLocal(op.col,op.id):setLocal(op.col,op.id,op.data));
 persist();
}
function subscribe(){
 if(chan)sb.removeChannel(chan);
 const up=p=>{const r=p.new;if(!r||outbox.some(o=>o.col===r.col&&o.id===r.id))return;setLocal(r.col,r.id,r.data);persist();render()};
 chan=sb.channel('items-'+HID)
  .on('postgres_changes',{event:'INSERT',schema:'public',table:'items',filter:'household_id=eq.'+HID},up)
  .on('postgres_changes',{event:'UPDATE',schema:'public',table:'items',filter:'household_id=eq.'+HID},up)
  .on('postgres_changes',{event:'DELETE',schema:'public',table:'items'},p=>{const o=p.old||{};if(o.household_id!==HID)return;unsetLocal(o.col,o.id);persist();render()})
  .subscribe();
}
async function resync(){if(S.mode!=='cloud'||!USER||!navigator.onLine)return;try{await pull();S.err='';render();flush()}catch(e){}}
async function init(){
 const c=sbConf();
 if(load(LSM,'')==='local'){S.mode='local';applyData(load(LS,{}));render();return}
 if(!c.url||!c.key){S.mode='setup';render();return}
 if(!window.supabase){const cache=load(LSC,null);if(cache){HID=cache.hid;applyData(cache);S.mode='cloud';S.err='Không tải được thư viện đồng bộ. Đang dùng dữ liệu lưu trên máy.';render();return}S.mode='setup';S.err='Không tải được thư viện Supabase. Kiểm tra mạng rồi tải lại.';render();return}
 sb=window.supabase.createClient(c.url,c.key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
 const cache=load(LSC,null);
 if(cache&&cache.hid){HID=cache.hid;applyData(cache);S.mode='cloud';render()}
 let session=null;try{session=(await sb.auth.getSession()).data.session}catch(e){}
 sb.auth.onAuthStateChange((ev,s)=>{USER=s&&s.user||null;if(ev==='SIGNED_OUT'&&S.mode==='cloud')signedOut()});
 USER=session&&session.user||null;
 if(!USER){if(!cache||navigator.onLine){S.mode='auth';render()}return}
 await enterHousehold();
}
function signedOut(){store(LSC);store(LSQ);outbox=[];HID=null;applyData({});S.code='';S.mode='auth';render()}
async function enterHousehold(){
 const {data,error}=await sb.from('household_members').select('household_id').eq('user_id',USER.id).limit(1);
 if(error){if(HID){S.mode='cloud';S.err='Ngoại tuyến · đang dùng dữ liệu lưu trên máy.';render();return}S.mode='auth';S.authMsg='Không kết nối được máy chủ: '+error.message;render();return}
 if(!data||!data.length){S.mode='house';render();return}
 if(HID&&HID!==data[0].household_id){outbox=[];store(LSQ,outbox);applyData({})}
 HID=data[0].household_id;S.mode='cloud';render();
 try{await pull();S.err=''}catch(e){S.err='Không tải được dữ liệu: '+(e.message||e)}
 render();subscribe();flush();
 sb.from('households').select('code').eq('id',HID).single().then(({data})=>{if(data){S.code=data.code;render()}});
}
addEventListener('online',()=>{S.err='';resync()});
addEventListener('offline',()=>render());
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')resync()});

/* ---------- account / household actions ---------- */
const authBusy=b=>{S.busy=b;render()};
async function doAuth(kind){
 const email=val('aEmail').trim(),pw=val('aPw');
 if(!email||pw.length<6){S.authMsg='Nhập email và mật khẩu từ 6 ký tự.';render();return}
 S.authEmail=email;authBusy(true);
 try{
  if(kind==='in'){const {data,error}=await sb.auth.signInWithPassword({email,password:pw});if(error)throw error;USER=data.user;S.authMsg='';S.busy=false;await enterHousehold()}
  else{const {data,error}=await sb.auth.signUp({email,password:pw,options:{emailRedirectTo:location.origin+location.pathname}});if(error)throw error;
   if(data.session){USER=data.user;S.authMsg='';S.busy=false;await enterHousehold()}else{S.authMsg='Đã gửi email xác nhận tới '+email+'. Bấm link trong email, rồi quay lại đây và đăng nhập.';S.busy=false;render()}}
 }catch(e){S.busy=false;S.authMsg=/Invalid login/i.test(e.message)?'Sai email hoặc mật khẩu.':/not confirmed/i.test(e.message)?'Email chưa được xác nhận. Kiểm tra hộp thư.':/registered/i.test(e.message)?'Email này đã có tài khoản, hãy đăng nhập.':'Lỗi: '+e.message;render()}
}
async function createHouse(){
 const a=val('hA').trim()||'Thành viên 1',b=val('hB').trim()||'Thành viên 2';authBusy(true);
 const {data,error}=await sb.rpc('create_household');S.busy=false;
 if(error){S.authMsg='Không tạo được: '+error.message;render();return}
 HID=data.id;S.code=data.code;S.mode='cloud';applyData({});me='a';store('moflo-me','a');try{localStorage.setItem('moflo-me','a')}catch(e){}
 subscribe();await put('cfg','main',{members:[{id:'a',name:a.slice(0,24)},{id:'b',name:b.slice(0,24)}],thr:0.8});
}
async function joinHouse(){
 const code=val('hCode').trim().toUpperCase();if(!code){S.authMsg='Nhập mã mời.';render();return}authBusy(true);
 const {data,error}=await sb.rpc('join_household',{p_code:code});S.busy=false;
 if(error){S.authMsg=/not found|không/i.test(error.message)?'Mã mời không đúng.':'Lỗi: '+error.message;render();return}
 try{localStorage.setItem('moflo-me','b')}catch(e){}me='b';
 await enterHousehold();
}

/* ---------- calculations ---------- */
function calc(m){
 const tx=S.tx.filter(t=>(t.date||'').startsWith(m));
 const exp=tx.filter(t=>!t.inc),inc=tx.filter(t=>t.inc);
 const spent=sum(exp),income=sum(inc);
 const cs=cats(),budget=sum(cs,c=>c.limit);
 const by={};exp.forEach(t=>by[t.cat]=(by[t.cat]||0)+t.amt);
 const days=dim(m),cm=curM();
 const day=m===cm?Number(today().slice(8)):m<cm?days:0;
 const pace=day/days;
 const budgets=cs.map(c=>{const sp=by[c.id]||0,r=c.limit?sp/c.limit:0,over=!c.fixed&&r>=1,fast=!c.fixed&&!over&&pace<1&&r>pace*1.5&&sp>0;
  return {...c,sp,r,over,fast,warn:over||fast||(!c.fixed&&r>=thr())}});
 const warnings=budgets.filter(b=>!b.fixed&&b.sp>0).map(b=>b.r>=1?{b,level:'Vượt hạn mức',msg:'Đã chi '+short(b.sp)+' / '+short(b.limit)+', vượt '+short(b.sp-b.limit)}
  :b.r>=thr()?{b,level:'Sắp hết',msg:'Đã dùng '+Math.round(b.r*100)+'% hạn mức'}
  :b.fast?{b,level:'Chi nhanh',msg:'Đã dùng '+Math.round(b.r*100)+'% sau '+Math.round(pace*100)+'% thời gian'}:null).filter(Boolean);
 const left=budget-spent,daysLeft=Math.max(1,days-day+(day?1:0));
 return {tx,exp,inc,spent,income,budget,by,days,day,pace,budgets,warnings,left,daysLeft};
}
const billPaid=(b,m)=>!!(b.paid&&b.paid[m]);

/* ---------- parse quick text ---------- */
function parse(s){
 let t=' '+String(s||'').toLowerCase()+' ';let amt=0;
 const m=t.match(/(\d+(?:[.,]\d+)*)\s*(triệu|tr|nghìn|ngàn|k|đ|vnd)?\s*(\d*)/);
 if(m){let raw=m[1];let n;
  if(/^\d{1,3}([.,]\d{3})+$/.test(raw))n=Number(raw.replace(/[.,]/g,''));else n=parseFloat(raw.replace(',','.'));
  const u=m[2]||'';
  if(u==='tr'||u==='triệu')n=n*1e6+(m[3]?parseInt(m[3])/Math.pow(10,m[3].length)*1e6:0);
  else if(u==='k'||u==='nghìn'||u==='ngàn')n*=1000;else if(n<1000)n*=1000;
  amt=Math.round(n);t=t.replace(m[0],' ');}
 let who='c';
 for(const mb of members()){const w=mb.name.toLowerCase().split(' ').pop();const re=new RegExp('(^|\\s)'+w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(\\s|$)');if(w&&re.test(t)){who=mb.id;t=t.replace(re,' ');break}}
 t=t.replace(/(^|\s)chung(\s|$)/,' ');
 let date=today();if(/hôm qua/.test(t)){const d=new Date();d.setDate(d.getDate()-1);date=iso(d);t=t.replace('hôm qua',' ')}
 const inc=/lương|thưởng|thu nhập|nhận tiền|hoàn tiền/.test(t);
 let cat=null;for(const [id,ws] of KW){if(ws.some(w=>t.includes(w))&&cats().some(c=>c.id===id)){cat=id;break}}
 let name=t.replace(/\s+/g,' ').trim();name=name?name[0].toUpperCase()+name.slice(1):'';
 return {amt,who,cat:cat||(cats()[0]||{}).id,guessed:!cat,inc,date,name:name||(inc?'Thu nhập':catN(cat||(cats()[0]||{}).id))};
}

/* ---------- rendering ---------- */
const VIEWS=[['tong-quan','Tổng quan'],['ngan-sach','Ngân sách'],['giao-dich','Giao dịch'],['ke-hoach','Kế hoạch'],['bao-cao','Báo cáo'],['cai-dat','Cài đặt']];
const seg=(act,opts,cur)=>'<div class="seg">'+opts.map(([v,l])=>'<button type="button" data-act="'+act+'" data-v="'+esc(v)+'" aria-pressed="'+(String(cur)===String(v))+'">'+esc(l)+'</button>').join('')+'</div>';
function txRow(t,wide){
 const sub=esc(catN(t.cat))+' · '+esc(whoN(t.who))+(wide?'':'');
 return '<button class="row" data-act="editTx" data-id="'+esc(t.id)+'" style="'+(t.id===U.newId?'background:var(--a1)':'')+'"><span class="chip">'+esc(chipOf(t.who))+'</span><span><span class="nm" style="display:block">'+esc(t.name)+'</span><span class="sub">'+sub+'</span></span><span class="amt '+(t.inc?'inc-c':'')+'">'+(t.inc?'+':'−')+fmt(t.amt)+'</span></button>';
}
function header(kick,title,extra){
 const ms=members();
 return '<header class="top"><div><div class="kick">'+esc(kick)+'</div><h1 style="margin-top:4px">'+esc(title)+'</h1></div><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">'+(extra||'')+
 '<div class="month"><button data-act="mPrev" aria-label="Tháng trước">‹</button><span>'+esc(mName(U.month))+'</span><button data-act="mNext" aria-label="Tháng sau">›</button></div>'+
 '<div class="av" role="group" aria-label="Bạn là ai">'+ms.map(m=>'<button data-act="me" data-v="'+m.id+'" aria-pressed="'+(me===m.id)+'" title="Tôi là '+esc(m.name)+'">'+esc((m.name[0]||'?').toUpperCase())+'</button>').join('')+'</div>'+
 '<a class="btn icon mob" href="#cai-dat" aria-label="Cài đặt"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg></a>'+
 '</div></header>';
}
function statusLine(){
 if(S.err)return '<div class="flash" style="background:var(--danger);color:#fff">'+esc(S.err)+'</div>';
 if(S.mode==='loading')return '<div class="flash">Đang tải dữ liệu…</div>';
 if(S.mode==='cloud'&&!navigator.onLine)return '<div class="flash">Ngoại tuyến'+(outbox.length?' · '+outbox.length+' thay đổi chờ đồng bộ':'')+'. Bạn vẫn ghi chép bình thường.</div>';
 return '';
}

function vOverview(){
 const c=calc(U.month),ms=members();
 const unpaid=S.bills.filter(b=>!billPaid(b,U.month)).sort((a,b)=>a.day-b.day);
 const tday=c.day||1,week=unpaid.filter(b=>b.day>=tday&&b.day<=tday+7);
 const prev=calc(addM(U.month,-1));const sr=prev.income?Math.round((prev.income-prev.spent)/prev.income*100):null;
 const g=S.goals[0];
 const welcome=!S.cfg&&!S.tx.length&&S.mode!=='loading'?'<div class="tint card" style="display:flex;flex-direction:column;gap:8px"><div class="kick">Bắt đầu</div><h3>Chào mừng đến Moflo</h3><p style="font-size:14px">Đặt tên hai thành viên và hạn mức từng danh mục, rồi bấm nút + để ghi khoản chi đầu tiên.</p><div style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn pri" href="#cai-dat">Mở cài đặt</a>'+(S.tx.length?'':'<button class="btn" data-act="demo">Dùng dữ liệu mẫu</button>')+'</div></div>':'';
 const warn=c.warnings.length?'<button class="warnb" data-act="go" data-v="ngan-sach"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M10.3 21a2 2 0 0 0 3.4 0M3.3 15.3A1 1 0 0 0 4 17h16a1 1 0 0 0 .7-1.7C19.4 14 18 12.5 18 8A6 6 0 0 0 6 8c0 4.5-1.4 6-2.7 7.3"/></svg><span><b style="font:600 17px var(--fh);display:block">'+c.warnings.length+' danh mục cần chú ý</b><span style="font-size:13px">'+esc(c.warnings.map(w=>w.b.name+' ('+w.level.toLowerCase()+')').join(', '))+'</span></span><span aria-hidden="true">›</span></button>':'';
 let body;
 if(U.ov===0){
  body='<div class="cols"><div class="stack">'+
  '<div class="bp card" style="padding:18px">'+BP+'<div class="kick">Còn được chi</div><div class="num" style="font-size:clamp(44px,8vw,54px);line-height:1;margin:8px 0 6px;color:'+(c.left<0?'var(--danger)':'inherit')+'">'+fmt(c.left)+' <span style="font-size:26px;color:var(--n6)">₫</span></div>'+
  '<div class="muted" style="font-size:13px">'+(c.day&&c.day<c.days?(c.days-c.day+1)+' ngày còn lại · khoảng '+fmt(Math.max(0,Math.round(c.left/c.daysLeft/1000)*1000))+' ₫ mỗi ngày':c.day===0?'Tháng chưa bắt đầu':'Tháng đã kết thúc')+'</div>'+
  '<div class="bar" style="height:10px;margin:16px 0 8px"><b style="width:'+pct(c.spent/(c.budget||1))+';background:'+(c.spent>c.budget?'var(--danger)':'var(--a)')+'"></b>'+(c.pace>0&&c.pace<1?'<span class="pace" style="left:'+pct(c.pace)+'"></span>':'')+'</div>'+
  '<div style="display:flex;justify-content:space-between;font-size:12px" class="muted"><span>Đã chi '+fmt(c.spent)+'</span><span>Ngân sách '+fmt(c.budget)+'</span></div></div>'+warn+
  '<div class="grid2">'+
   '<button class="cell" data-act="addInc"><div class="kick">Thu nhập</div><div class="big inc-c">'+fmt(c.income)+'</div><div class="inc-c" style="font-size:12px">+ Thêm khoản thu</div></button>'+
   '<button class="cell" data-act="goPlan" data-v="bills"><div class="kick">Hóa đơn 7 ngày tới</div><div class="big">'+week.length+' · '+short(sum(week))+'</div><div class="sub">'+(week.length?esc(week[0].name)+' ngày '+week[0].day:'Không có')+'</div></button>'+
   '<button class="cell" data-act="goPlan" data-v="goals"><div class="kick">'+(g?esc(g.name):'Mục tiêu')+'</div><div class="big">'+(g?Math.round(goalSaved(g)/(g.target||1)*100)+'%':'—')+'</div>'+(g?'<div class="bar" style="height:4px;margin-top:8px"><b style="width:'+pct(goalSaved(g)/(g.target||1))+';background:var(--g6)"></b></div>':'<div class="sub">Thêm mục tiêu</div>')+'</button>'+
   '<button class="cell" data-act="go" data-v="bao-cao"><div class="kick">'+esc(mName(addM(U.month,-1)))+'</div><div class="big">'+(sr===null?'—':'Tiết kiệm '+sr+'%')+'</div><div class="sub">Chi '+short(prev.spent)+' · Thu '+short(prev.income)+'</div></button>'+
  '</div></div>'+
  '<div class="stack"><div class="glass card"><div class="hd"><h3>Ngân sách</h3><a class="btn ghost" href="#ngan-sach">Chi tiết</a></div>'+c.budgets.map(b=>'<div style="padding:9px 0;border-bottom:1px solid var(--hair);display:flex;flex-direction:column;gap:6px"><div style="display:flex;justify-content:space-between;gap:8px"><span class="num" style="font-size:16px">'+esc(b.name)+'</span><span style="font-size:12px;color:'+(b.over?'var(--danger)':'var(--n8)')+'">'+short(b.sp)+' / '+short(b.limit)+'</span></div><div class="bar" style="height:6px"><b style="width:'+pct(b.r)+';background:'+(b.over||b.fast?'var(--danger)':'var(--a)')+'"></b>'+(c.pace>0&&c.pace<1?'<span class="pace" style="left:'+pct(c.pace)+'"></span>':'')+'</div></div>').join('')+'</div>'+
  '<div class="glass card"><div class="hd"><h3>Sắp đến hạn</h3><button class="btn ghost" data-act="goPlan" data-v="bills">Hóa đơn</button></div>'+(unpaid.length?unpaid.slice(0,4).map(billMini).join(''):'<p class="empty">Không còn hóa đơn chưa trả.</p>')+'</div></div></div>'+
  '<div class="glass card"><div class="hd"><h3>Gần đây</h3><a class="btn ghost" href="#giao-dich">Xem tất cả</a></div>'+(c.tx.length?[...c.tx].sort(byDate).slice(0,6).map(t=>txRow(t)).join(''):'<p class="empty">Chưa có giao dịch nào trong tháng. Bấm + để ghi khoản đầu tiên.</p>')+'</div>';
 }else{
  const first=(parseD(U.month+'-01').getDay()+6)%7,cells=[];
  for(let i=0;i<first;i++)cells.push('<span></span>');
  for(let d=1;d<=c.days;d++){const ds=U.month+'-'+pad(d),sp=sum(c.exp.filter(t=>t.date===ds)),bl=S.bills.filter(b=>b.day===d&&!billPaid(b,U.month)),bs=sum(bl),fut=d>c.day;
   cells.push('<button data-act="selDay" data-v="'+d+'" aria-label="Ngày '+d+'" style="background:'+(fut&&bs?'var(--a1)':'none')+';outline:'+(U.sel===d?'2px solid var(--a)':'none')+';outline-offset:-2px"><span class="fill" style="height:'+(fut?0:pct(sp/2e6))+'"></span><span class="d" style="font-weight:'+(d===c.day?700:400)+'">'+d+'</span><span class="n" style="color:'+(fut?'var(--a8)':'var(--n8)')+'">'+(!fut&&sp?short(sp):fut&&bs?short(bs):'')+'</span></button>')}
  while(cells.length%7)cells.push('<span></span>');
  const sel=U.sel||c.day||1,ds=U.month+'-'+pad(sel);
  const rows=c.tx.filter(t=>t.date===ds).map(t=>txRow(t)).join('')+S.bills.filter(b=>b.day===sel).map(billMini).join('');
  body='<div class="cols"><div><div style="display:flex;justify-content:space-between;align-items:flex-end;border-bottom:1px solid var(--div);padding-bottom:12px;margin-bottom:12px"><div><div class="kick">Còn được chi</div><div class="num" style="font-size:34px;margin-top:4px">'+fmt(c.left)+' ₫</div></div><div class="muted" style="text-align:right;font-size:12px">'+fmt(Math.max(0,Math.round(c.left/c.daysLeft/1000)*1000))+' ₫/ngày<br>trong '+c.daysLeft+' ngày</div></div>'+
  '<div style="display:grid;grid-template-columns:repeat(7,1fr);font-size:10px;letter-spacing:.08em;padding-bottom:6px" class="muted"><span>T2</span><span>T3</span><span>T4</span><span>T5</span><span>T6</span><span>T7</span><span>CN</span></div><div class="cal">'+cells.join('')+'</div>'+
  '<div style="display:flex;gap:16px;margin-top:8px;font-size:11px;flex-wrap:wrap" class="muted"><span style="display:flex;align-items:center;gap:5px"><i class="dot" style="background:var(--a3)"></i>Đã chi (cột đầy = 2tr)</span><span style="display:flex;align-items:center;gap:5px"><i class="dot" style="background:var(--a1);border:1px solid var(--div)"></i>Hóa đơn sắp tới</span></div></div>'+
  '<div class="glass card"><h4 style="margin-bottom:4px">Ngày '+sel+'/'+Number(U.month.slice(5))+(ds===today()?' · hôm nay':'')+'</h4>'+(rows||'<p class="empty">Không có giao dịch hay hóa đơn.</p>')+'</div></div>'+warn;
 }
 return header(mName(U.month),'Chào '+whoN(me),seg('ov',[[0,'Bảng kê'],[1,'Lịch']],U.ov))+statusLine()+welcome+body;
}
const byDate=(a,b)=>(b.date||'').localeCompare(a.date||'')||(b.ts||0)-(a.ts||0);
function billMini(b){return '<button class="row" data-act="editBill" data-id="'+esc(b.id)+'" style="grid-template-columns:46px minmax(0,1fr) auto"><span style="border:1px solid var(--div);text-align:center;padding:2px 0"><span class="num" style="font-size:18px;display:block;line-height:1">'+b.day+'</span><span style="font-size:9px;letter-spacing:.08em" class="muted">'+esc(mShort(U.month).toUpperCase())+'</span></span><span><span class="nm" style="display:block">'+esc(b.name)+'</span><span class="sub">'+(b.auto?'Tự động trừ':'Trả thủ công')+' · '+esc(whoN(b.who))+(billPaid(b,U.month)?' · đã trả':'')+'</span></span><span class="amt">'+fmt(b.amt)+'</span></button>'}
const goalSaved=g=>sum(Object.values(g.contrib||{}),x=>x);

function vBudget(){
 const c=calc(U.month);
 const alert='<div class="tint card" style="display:flex;flex-direction:column;gap:10px"><div style="display:flex;align-items:center;gap:8px;color:var(--a8)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M10.3 21a2 2 0 0 0 3.4 0M3.3 15.3A1 1 0 0 0 4 17h16a1 1 0 0 0 .7-1.7C19.4 14 18 12.5 18 8A6 6 0 0 0 6 8c0 4.5-1.4 6-2.7 7.3"/></svg><b class="num" style="font-size:17px">Cảnh báo · '+c.warnings.length+' danh mục</b></div>'+
  (c.warnings.length?c.warnings.map(w=>'<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 0;border-top:1px solid var(--hair)"><div><div class="num" style="font-size:16px">'+esc(w.b.name)+'</div><div class="sub">'+esc(w.msg)+'</div></div><span class="tag dang">'+esc(w.level)+'</span></div>').join(''):'<p class="sub">Mọi danh mục đều trong nhịp chi tiêu.</p>')+
  '<div style="display:flex;align-items:center;gap:8px;font-size:13px;flex-wrap:wrap" class="muted"><span>Báo khi đạt</span>'+seg('thr',[[0.8,'80%'],[0.9,'90%'],[1,'100%']],thr())+'</div><p class="sub">Cảnh báo hiện ngay trong ứng dụng khi một khoản chi làm danh mục chạm ngưỡng.</p></div>';
 let list;
 if(U.bud===0)list='<div>'+c.budgets.map(b=>'<button data-act="editCat" data-id="'+esc(b.id)+'" style="width:100%;text-align:left;background:none;border:0;border-bottom:1px solid var(--hair);padding:13px 0;display:flex;flex-direction:column;gap:7px"><span style="display:flex;justify-content:space-between;align-items:center;gap:8px;width:100%"><span class="num" style="font-size:19px">'+esc(b.name)+'</span>'+
  (b.fixed&&b.r>=1?'<span class="tag neu">Đã trả cố định</span>':b.over?'<span class="tag dang">Vượt hạn mức</span>':b.fast?'<span class="tag dang">Vượt '+esc(words(b.sp-b.limit*c.pace))+'</span>':'<span class="tag out">Còn '+short(b.limit-b.sp)+'</span>')+
  '</span><span class="bar" style="height:6px;width:100%"><b style="width:'+pct(b.r)+';background:'+(b.over||b.fast?'var(--danger)':'var(--a)')+'"></b>'+(c.pace>0&&c.pace<1?'<span class="pace" style="left:'+pct(c.pace)+'"></span>':'')+'</span><span style="display:flex;justify-content:space-between;width:100%;font-size:12px" class="muted"><span>Đã chi '+fmt(b.sp)+'</span><span>Hạn mức '+fmt(b.limit)+'</span></span></button>').join('')+'</div>';
 else list='<div class="floor">'+c.budgets.map(b=>'<button data-act="editCat" data-id="'+esc(b.id)+'" style="flex:'+Math.max(1,b.limit/1e6).toFixed(2)+' 1 0"><span class="w" style="height:'+pct(b.r)+';background:'+(b.warn?'var(--a3)':'var(--a2)')+'"></span>'+(c.pace>0&&c.pace<1?'<span class="p" style="bottom:'+pct(c.pace)+'"></span>':'')+'<span class="t"><span class="num" style="font-size:15px">'+esc(b.name)+'</span><span class="num" style="font-size:28px;color:'+(b.over||b.fast?'var(--danger)':'inherit')+'">'+Math.round(b.r*100)+'%</span><span style="font-size:11px;color:var(--n8)">'+short(b.sp)+' / '+short(b.limit)+'</span></span></button>').join('')+'</div><div style="display:flex;gap:16px;margin-top:8px;font-size:11px;flex-wrap:wrap" class="muted"><span>Độ rộng ô = hạn mức</span><span>Mực nước = đã chi</span><span>Nét đứt = nhịp hôm nay</span></div>';
 return header(mName(U.month)+' · ngày '+(c.day||0)+'/'+c.days,'Ngân sách',seg('bud',[[0,'Thanh tiến độ'],[1,'Mặt bằng']],U.bud))+statusLine()+
 '<p class="muted" style="font-size:14px;margin-top:-10px">'+fmt(c.spent)+' / '+fmt(c.budget)+' ₫ · vạch đen là mức nên chi đến hôm nay ('+Math.round(c.pace*100)+'%). Bấm một danh mục để sửa hạn mức.</p>'+
 '<div class="cols"><div>'+list+'<button class="btn" data-act="newCat" style="margin-top:12px">+ Danh mục mới</button></div>'+alert+'</div>';
}

function vTx(){
 const ms=members();
 return header(mName(U.month),'Giao dịch')+statusLine()+(U.flash?'<div class="flash">'+esc(U.flash)+'</div>':'')+
 '<div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between">'+seg('filter',[['all','Cả nhà'],...ms.map(m=>[m.id,m.name]),['c','Chung']],U.filter)+
 '<label style="flex:1 1 220px;max-width:360px"><span class="sr">Tìm giao dịch</span><input class="input" id="q" type="search" placeholder="Tìm nội dung…" value="'+esc(U.q)+'" autocomplete="off"></label></div>'+
 '<div id="txList"></div>';
}
function txListHTML(){
 const c=calc(U.month),q=U.q.trim().toLowerCase();
 const f=c.tx.filter(t=>(U.filter==='all'||t.who===U.filter)&&(!q||(t.name||'').toLowerCase().includes(q)||catN(t.cat).toLowerCase().includes(q))).sort(byDate);
 const groups={};f.forEach(t=>(groups[t.date]=groups[t.date]||[]).push(t));
 const yd=new Date();yd.setDate(yd.getDate()-1);
 const lab=d=>(d===today()?'Hôm nay':d===iso(yd)?'Hôm qua':DOW[parseD(d).getDay()])+' · '+d.slice(8)+'/'+d.slice(5,7);
 return '<div style="display:flex;gap:22px;font-size:14px;margin-bottom:6px" class="muted"><span>Chi <b class="num" style="font-size:18px;color:var(--ink)">'+fmt(sum(f.filter(t=>!t.inc)))+' ₫</b></span><span>Thu <b class="num inc-c" style="font-size:18px">'+fmt(sum(f.filter(t=>t.inc)))+' ₫</b></span><span>'+f.length+' giao dịch</span></div>'+
 (f.length?Object.keys(groups).map(d=>'<div style="margin-top:12px"><div style="display:flex;justify-content:space-between;font-size:11px;letter-spacing:.08em;text-transform:uppercase;padding:6px 0;border-bottom:1px solid var(--div)" class="muted"><span>'+esc(lab(d))+'</span><span>−'+fmt(sum(groups[d].filter(t=>!t.inc)))+'</span></div>'+groups[d].map(t=>txRow(t)).join('')+'</div>').join(''):'<p class="empty">Không có giao dịch phù hợp.</p>');
}

function vPlan(){
 let body;
 if(U.plan==='goals'){
  const tot=sum(S.goals,goalSaved),ms=members();
  body='<div style="display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:8px"><span class="muted" style="font-size:14px">'+S.goals.length+' mục tiêu · đã góp</span><span class="num" style="font-size:28px">'+fmt(tot)+' ₫</span></div>'+
  '<div class="cols">'+S.goals.map(g=>{const s=goalSaved(g),r=s/(g.target||1),ca=(g.contrib||{})[ms[0].id]||0,cb=(g.contrib||{})[ms[1].id]||0;
   return '<div class="tint card" style="display:flex;flex-direction:column;gap:10px"><div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px"><span class="kick">'+esc(g.kicker||'Mục tiêu')+'</span><span class="sub">'+esc(g.due||'')+'</span></div>'+
   '<div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px"><span class="num" style="font-size:23px">'+esc(g.name)+'</span><span class="num" style="font-size:30px;line-height:1">'+Math.round(r*100)+'%</span></div>'+
   '<div style="display:flex;height:8px;background:var(--n2)"><div style="width:'+pct(ca/(g.target||1))+';background:var(--a8)"></div><div style="width:'+pct(cb/(g.target||1))+';background:var(--g5)"></div></div>'+
   '<div style="display:flex;justify-content:space-between;font-size:12px" class="muted"><span>'+fmt(s)+' / '+fmt(g.target)+' ₫</span><span>'+(g.monthly?esc(short(g.monthly))+'/tháng':'')+'</span></div>'+
   '<div style="display:flex;gap:14px;font-size:12px" class="muted"><span style="display:flex;align-items:center;gap:5px"><i class="dot" style="background:var(--a8);width:8px;height:8px"></i>'+esc(ms[0].name)+' '+short(ca)+'</span><span style="display:flex;align-items:center;gap:5px"><i class="dot" style="background:var(--g5);width:8px;height:8px"></i>'+esc(ms[1].name)+' '+short(cb)+'</span></div>'+
   '<div style="display:flex;gap:8px"><button class="btn pri" data-act="contrib" data-id="'+esc(g.id)+'" style="flex:1">+ Góp tiền</button><button class="btn" data-act="editGoal" data-id="'+esc(g.id)+'">Sửa</button></div></div>'}).join('')+
  '<button class="btn bp" data-act="newGoal" style="min-height:120px;border-style:dashed">'+BP+'+ Mục tiêu mới</button></div>';
 }else{
  const m=U.month,unpaid=S.bills.filter(b=>!billPaid(b,m)),c=calc(m);
  const maxB=Math.max(1,...S.bills.map(b=>b.amt));
  const strip=Array.from({length:c.days},(_,i)=>{const bs=S.bills.filter(b=>b.day===i+1),a=sum(bs),paid=bs.length&&bs.every(b=>billPaid(b,m));return '<div style="flex:1;margin:0 1px;height:'+(a?(15+85*Math.sqrt(a/maxB)).toFixed(0)+'%':'2px')+';background:'+(a?(paid?'var(--g3)':'var(--a)'):(i+1===c.day?'var(--ink)':'var(--n3)'))+'"></div>'}).join('');
  body='<div class="cols"><div class="bp card">'+BP+'<div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px"><div><div class="kick">Còn phải trả '+esc(mName(m).toLowerCase())+'</div><div class="num" style="font-size:30px;margin-top:4px">'+fmt(sum(unpaid))+' ₫</div></div><div class="sub">'+(S.bills.length-unpaid.length)+'/'+S.bills.length+' đã trả</div></div>'+
  '<div style="display:flex;align-items:flex-end;height:44px;margin-top:12px;border-bottom:1px solid var(--ink)">'+strip+'</div><div style="display:flex;justify-content:space-between;font-size:10px;margin-top:4px" class="muted"><span>1</span><span>8</span><span>15</span><span>22</span><span>'+c.days+'</span></div></div>'+
  '<div><div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:6px" class="muted"><span>Độ dày ô theo số tiền</span><span>Bấm ô vuông khi đã trả</span></div><div style="display:flex;flex-direction:column;gap:4px">'+
  [...S.bills].sort((a,b)=>a.day-b.day).map(b=>{const p=billPaid(b,m),k=Math.sqrt(b.amt/maxB);
   return '<div style="display:grid;grid-template-columns:44px minmax(0,1fr) auto;gap:8px;align-items:center;padding:0 12px 0 0;min-height:'+Math.round(52+70*k)+'px;border:1px solid '+(p?'var(--div)':'var(--a3)')+';background:'+(p?'transparent':'var(--a1)')+';opacity:'+(p?.65:1)+'"><button data-act="payBill" data-id="'+esc(b.id)+'" aria-label="'+(p?'Bỏ đánh dấu đã trả ':'Đánh dấu đã trả ')+esc(b.name)+'" aria-pressed="'+p+'" style="width:44px;height:44px;display:grid;place-items:center;border:0;background:none;padding:0"><span style="width:24px;height:24px;display:grid;place-items:center;border:1px solid '+(p?'var(--g6)':'var(--n5)')+';background:'+(p?'var(--g6)':'transparent')+';color:var(--bg)">'+(p?'<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>':'')+'</span></button>'+
   '<button data-act="editBill" data-id="'+esc(b.id)+'" style="border:0;background:none;text-align:left;padding:6px 0"><span class="nm" style="display:block;text-decoration:'+(p?'line-through':'none')+'">'+esc(b.name)+'</span><span class="sub">Ngày '+b.day+' · '+(b.auto?'Tự động trừ':'Trả thủ công')+' · '+esc(whoN(b.who))+'</span></button><span class="num" style="font-size:'+Math.round(16+12*k)+'px">'+fmt(b.amt)+'</span></div>'}).join('')+
  '</div>'+(S.bills.length?'':'<p class="empty">Chưa có hóa đơn định kỳ.</p>')+'<button class="btn" data-act="newBill" style="margin-top:12px">+ Hóa đơn định kỳ</button><p class="sub" style="margin-top:8px">Đánh dấu đã trả sẽ tự ghi một khoản chi vào danh mục của hóa đơn.</p></div></div>';
 }
 return header('Tiền để dành và tiền phải trả','Kế hoạch',seg('plan',[['goals','Mục tiêu'],['bills','Hóa đơn']],U.plan))+statusLine()+body;
}

function vReport(){
 const ms=Array.from({length:6},(_,i)=>addM(U.month,i-5)),cs=ms.map(calc),c=cs[5];
 const max=Math.max(1,...cs.map(x=>x.spent),...cs.map(x=>x.budget))*1.1;
 const past=cs.slice(0,5).filter(x=>x.spent),avg=past.length?sum(past,x=>x.spent)/past.length:0;
 const mix=c.budgets.filter(b=>b.sp>0).sort((a,b)=>b.sp-a.sp);
 const mm=members(),spP=mm.map(m=>sum(c.exp,t=>t.who===m.id?t.amt:t.who==='c'?t.amt/2:0));
 const ins=[];
 const ov=c.budgets.filter(b=>b.over&&!b.fixed).sort((a,b)=>(b.sp-b.limit)-(a.sp-a.limit))[0];
 if(ov)ins.push(ov.name+' vượt hạn mức '+short(ov.sp-ov.limit)+' ('+Math.round((ov.r-1)*100)+'%).');
 if(c.income)ins.push('Tỷ lệ tiết kiệm '+mName(U.month).toLowerCase()+': '+Math.round((c.income-c.spent)/c.income*100)+'% thu nhập.');
 const p=cs[4];let best=null;c.budgets.forEach(b=>{const d=b.sp-(p.by[b.id]||0);if(p.by[b.id]&&(!best||Math.abs(d)>Math.abs(best.d)))best={b,d}});
 if(best&&best.d)ins.push(best.b.name+(best.d>0?' tăng ':' giảm ')+short(Math.abs(best.d))+' so với '+mName(addM(U.month,-1)).toLowerCase()+'.');
 if(avg)ins.push('Tổng chi '+(c.spent>avg?'cao hơn':'thấp hơn')+' trung bình 5 tháng trước '+short(Math.abs(c.spent-avg))+'.');
 return header('6 tháng gần nhất','Báo cáo')+statusLine()+
 '<div class="cols"><div class="navy"><div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:10px"><h4 style="color:#fff">Tổng chi theo tháng</h4><span style="font-size:12px;color:rgba(255,255,255,.8)">triệu ₫</span></div>'+
 '<div class="mbars">'+(avg?'<div style="position:absolute;left:0;right:0;bottom:'+pct(avg/max)+';border-top:1px dashed rgba(255,255,255,.6);height:0"><span style="position:absolute;right:0;top:-17px;font-size:11px;color:rgba(255,255,255,.85)">TB '+dec(avg/1e6,1)+'</span></div>':'')+
 cs.map((x,i)=>'<div><span class="num" style="font-size:13px">'+dec(x.spent/1e6,1)+'</span><b style="height:'+pct(x.spent/max)+';'+(i===5?'background:transparent;border:1px dashed #f6c97a':'')+'"></b></div>').join('')+'</div>'+
 '<div style="display:grid;grid-auto-columns:minmax(0,1fr);grid-auto-flow:column;gap:10px;margin-top:6px;font-size:12px;text-align:center;color:rgba(255,255,255,.85)">'+ms.map(m=>'<span>'+mShort(m)+'</span>').join('')+'</div></div>'+
 '<div><h4 style="margin-bottom:10px">Cơ cấu chi '+esc(mName(U.month).toLowerCase())+' · '+short(c.spent)+'</h4>'+(mix.length?'<div style="display:flex;height:22px;border:1px solid var(--div)">'+mix.map((b,i)=>'<div style="width:'+(b.sp/c.spent*100).toFixed(2)+'%;background:'+COLORS[i%COLORS.length]+'"></div>').join('')+'</div><div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:16px;margin-top:8px">'+mix.map((b,i)=>'<div style="display:flex;align-items:center;gap:7px;padding:6px 0;font-size:14px;border-bottom:1px solid var(--hair)"><i class="dot" style="background:'+COLORS[i%COLORS.length]+'"></i><span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+esc(b.name)+'</span><b class="num">'+short(b.sp)+'</b></div>').join('')+'</div>':'<p class="empty">Chưa có khoản chi.</p>')+'</div>'+
 '<div><h4 style="margin-bottom:10px">Ai chi bao nhiêu</h4>'+(c.spent?'<div style="display:flex;border:1px solid var(--div)">'+mm.map((m,i)=>'<div style="flex:'+Math.max(spP[i],1)+' 1 0;padding:12px;background:'+(i?'var(--g1)':'var(--a1)')+';min-width:96px"><div class="kick" style="color:'+(i?'var(--g7)':'var(--a7)')+'">'+esc(m.name)+'</div><div class="num" style="font-size:24px">'+short(spP[i])+'</div><div class="sub">'+Math.round(spP[i]/c.spent*100)+'%</div></div>').join('')+'</div><p class="sub" style="margin-top:6px">Khoản chung chia đôi.</p>':'<p class="empty">Chưa có khoản chi.</p>')+'</div>'+
 '<div><h4 style="margin-bottom:6px">Ghi nhận</h4>'+(ins.length?ins.map((t,i)=>'<div style="display:grid;grid-template-columns:34px 1fr;gap:8px;padding:10px 0;border-bottom:1px solid var(--hair)"><span class="num" style="font-size:20px;color:var(--a7)">'+(i+1)+'</span><span style="font-size:14px">'+esc(t)+'</span></div>').join(''):'<p class="empty">Cần thêm dữ liệu để có ghi nhận.</p>')+'</div></div>';
}

function vSettings(){
 const ms=members();
 return header('Gia đình và dữ liệu','Cài đặt')+statusLine()+
 '<div class="cols"><div class="bp card" style="display:flex;flex-direction:column;gap:12px">'+BP+'<h3>Thành viên</h3>'+
 ms.map((m,i)=>'<label class="f">Thành viên '+(i+1)+'<input class="input" id="mem'+i+'" value="'+esc(m.name)+'" maxlength="24"></label>').join('')+
 '<button class="btn pri" data-act="saveMembers">Lưu tên</button><p class="sub">Bấm chữ cái ở góc trên để chọn bạn là ai trên thiết bị này; người trả mặc định sẽ là bạn.</p></div>'+
 '<div class="glass card" style="display:flex;flex-direction:column;gap:6px"><h3>Danh mục và hạn mức</h3>'+cats().map(c=>'<button class="row" data-act="editCat" data-id="'+esc(c.id)+'" style="grid-template-columns:minmax(0,1fr) auto"><span class="nm">'+esc(c.name)+(c.fixed?' <span class="tag neu">cố định</span>':'')+'</span><span class="amt">'+fmt(c.limit)+'</span></button>').join('')+
 '<div style="display:flex;justify-content:space-between;padding-top:6px"><span class="muted">Tổng ngân sách tháng</span><b class="num" style="font-size:18px">'+fmt(sum(cats(),c=>c.limit))+' ₫</b></div><button class="btn" data-act="newCat">+ Danh mục mới</button></div>'+
 '<div class="glass card" style="display:flex;flex-direction:column;gap:10px"><h3>Đồng bộ và dữ liệu</h3>'+
 (S.mode==='cloud'?'<p style="font-size:14px">Đang đồng bộ qua Supabase'+(USER?' với tài khoản <b>'+esc(USER.email)+'</b>':'')+'. Mọi thay đổi hiện ngay trên máy của người kia.</p>'+
  (S.code?'<div class="bp" style="padding:12px 14px;display:flex;justify-content:space-between;align-items:center;gap:10px"><i></i><i></i><i></i><i></i><span><span class="kick">Mã mời gia đình</span><span class="num" style="display:block;font-size:30px;letter-spacing:.12em">'+esc(S.code)+'</span></span><button class="btn" data-act="copyCode">Sao chép</button></div><p class="sub">Người kia cài Moflo, tạo tài khoản, rồi nhập mã này để vào chung.</p>':'')
 :'<p style="font-size:14px">Đang lưu trên thiết bị này, chưa đồng bộ.</p><button class="btn pri" data-act="toCloud">Bật đồng bộ Supabase</button>')+
 '<p class="sub">'+S.tx.length+' giao dịch · '+S.bills.length+' hóa đơn · '+S.goals.length+' mục tiêu'+(outbox.length?' · '+outbox.length+' thay đổi chờ gửi':'')+'</p>'+
 '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-act="csv">Sao chép CSV '+esc(mName(U.month).toLowerCase())+'</button>'+(S.tx.length?'':'<button class="btn" data-act="demo">Dùng dữ liệu mẫu</button>')+'<button class="btn dang" data-act="wipe">Xoá toàn bộ</button>'+(S.mode==='cloud'?'<button class="btn" data-act="signOut">Đăng xuất</button>':'')+'</div></div></div>';
}


const GATE=['setup','auth','house'];
function vGate(){
 const m=S.mode,msg=S.authMsg?'<p class="flash" role="alert">'+esc(S.authMsg)+'</p>':'';
 const err=S.err?'<p class="flash" style="background:var(--danger);color:#fff">'+esc(S.err)+'</p>':'';
 let body;
 if(m==='setup')body='<div class="kick">Cài đặt lần đầu</div><h2>Kết nối Supabase</h2><p style="font-size:14px">Moflo lưu dữ liệu gia đình trên Supabase để hai người cùng xem và ghi trên mọi thiết bị. Dán URL và anon key của project (Project Settings › API). Hướng dẫn tạo bảng nằm trong README.</p>'+err+
  '<label class="f">Project URL<input class="input" id="sUrl" placeholder="https://xxxx.supabase.co" autocomplete="off" inputmode="url"></label><label class="f">Anon public key<input class="input" id="sKey" placeholder="eyJhbGciOi…" autocomplete="off"></label>'+
  '<button class="btn pri" data-act="saveSb" style="height:48px">Kết nối</button><button class="btn" data-act="useLocal">Dùng thử, chỉ lưu trên máy này</button>';
 else if(m==='auth')body='<div class="kick">Moflo · Chi tiêu gia đình</div><h2>Đăng nhập</h2><p style="font-size:14px">Mỗi người dùng tài khoản riêng. Sau khi đăng nhập, người đầu tiên tạo gia đình, người thứ hai nhập mã mời để vào chung.</p>'+msg+
  '<label class="f">Email<input class="input" id="aEmail" type="email" autocomplete="email" value="'+esc(S.authEmail)+'"></label><label class="f">Mật khẩu<input class="input" id="aPw" type="password" autocomplete="current-password" minlength="6"></label>'+
  '<button class="btn pri" data-act="signIn" style="height:48px" '+(S.busy?'disabled':'')+'>'+(S.busy?'Đang xử lý…':'Đăng nhập')+'</button><button class="btn" data-act="signUp" '+(S.busy?'disabled':'')+'>Tạo tài khoản mới</button>'+
  '<button class="btn ghost" data-act="resetSb" style="align-self:flex-start;font-size:13px">Đổi máy chủ Supabase</button>';
 else body='<div class="kick">Bước cuối</div><h2>Gia đình của bạn</h2>'+msg+
  '<div class="bp card" style="display:flex;flex-direction:column;gap:10px"><i></i><i></i><i></i><i></i><h4>Tạo gia đình mới</h4><div style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><label class="f">Tên bạn<input class="input" id="hA" placeholder="Minh" maxlength="24"></label><label class="f">Tên vợ/chồng<input class="input" id="hB" placeholder="Lan" maxlength="24"></label></div><button class="btn pri" data-act="createHouse" '+(S.busy?'disabled':'')+'>Tạo và nhận mã mời</button></div>'+
  '<div class="glass card" style="display:flex;flex-direction:column;gap:10px"><h4>Hoặc tham gia bằng mã mời</h4><label class="f">Mã 6 ký tự từ người kia<input class="input" id="hCode" placeholder="AB12CD" maxlength="12" autocapitalize="characters" style="text-transform:uppercase;letter-spacing:.1em"></label><button class="btn" data-act="joinHouse" '+(S.busy?'disabled':'')+'>Tham gia</button></div>'+
  '<button class="btn ghost" data-act="signOut" style="align-self:flex-start;font-size:13px">Đăng xuất</button>';
 return '<div style="max-width:460px;width:100%;margin:6vh auto 0;display:flex;flex-direction:column;gap:14px"><div class="num" style="font-size:30px">Moflo</div>'+body+'</div>';
}
function render(){
 const v=U.view,cur=VIEWS.find(x=>x[0]===v)?v:'tong-quan';
 const c=calc(curM());
 const meta={'tong-quan':short(c.left),'ngan-sach':c.warnings.length?c.warnings.length+' cảnh báo':'','giao-dich':String(calc(U.month).tx.length),'ke-hoach':S.bills.filter(b=>!billPaid(b,curM())).length+' hóa đơn','bao-cao':'','cai-dat':''};
 $('#sideNav').innerHTML=VIEWS.map(([k,l])=>'<a href="#'+k+'" aria-current="'+(k===cur?'page':'false')+'"><span>'+l+'</span><small>'+esc(meta[k])+'</small></a>').join('');
 document.querySelectorAll('.tabs a').forEach(a=>a.setAttribute('aria-current',a.dataset.v===cur||(cur==='giao-dich'&&a.dataset.v==='tong-quan')?'page':'false'));
 $('#sideSub').textContent=members().map(m=>m.name).join(' & ')+' · '+mName(U.month);
 $('#modeNote').textContent=S.mode==='cloud'?(navigator.onLine?'Đã đồng bộ'+(outbox.length?' · chờ '+outbox.length:''):'Ngoại tuyến · chờ '+outbox.length)+(USER?' · '+USER.email:''):S.mode==='local'?'Lưu trên thiết bị này':'Đang kết nối…';
 document.body.classList.toggle('gated',GATE.includes(S.mode));
 if(GATE.includes(S.mode)){const keep={};document.querySelectorAll('#main input').forEach(e=>keep[e.id]=e.value);$('#main').innerHTML=vGate();for(const k in keep){const e=document.getElementById(k);if(e&&keep[k])e.value=keep[k]}return}
 const ae=document.activeElement,qf=ae&&ae.id==='q';
 if(qf&&cur==='giao-dich'){$('#txList').innerHTML=txListHTML();return}
 const main=$('#main');
 main.innerHTML=cur==='tong-quan'?vOverview():cur==='ngan-sach'?vBudget():cur==='giao-dich'?vTx():cur==='ke-hoach'?vPlan():cur==='bao-cao'?vReport():vSettings();
 if(cur==='giao-dich')$('#txList').innerHTML=txListHTML();
}

/* ---------- routing ---------- */
function route(){if(location.hash==='#them-chi'){history.replaceState(null,'','#tong-quan');setTimeout(()=>{if(!GATE.includes(S.mode))openSheet({})},300)}const h=location.hash.slice(1);const n=VIEWS.some(v=>v[0]===h)?h:'tong-quan';if(n!==U.view){U.view=n;window.scrollTo(0,0)}render();}
addEventListener('hashchange',route);
const go=v=>{if(location.hash.slice(1)===v)route();else location.hash=v};

/* ---------- notifications ---------- */
let tT,nT;
function toast(msg){const t=$('#toast');t.textContent=msg;t.classList.add('on');clearTimeout(tT);tT=setTimeout(()=>t.classList.remove('on'),3200)}
function notify(title,body){const n=$('#notif');n.innerHTML='<span style="width:38px;height:38px;display:grid;place-items:center;background:var(--danger);color:#fff" class="num" aria-hidden="true">!</span><span><span style="display:flex;justify-content:space-between;font-size:11px;letter-spacing:.06em" class="muted"><span>MOFLO · CẢNH BÁO</span><span>bây giờ</span></span><b style="display:block;font-size:15px;margin-top:2px">'+esc(title)+'</b><span style="font-size:13px" class="muted">'+esc(body)+'</span></span>';n.classList.add('on');clearTimeout(nT);nT=setTimeout(()=>n.classList.remove('on'),7000)}

/* ---------- add / edit sheet ---------- */
let sheetOpen=false,draft=null,recState='idle',trBase='';
const METHODS=['Bàn phím','Gõ nhanh','Ảnh chụp','Ghi âm'];
function openSheet(o){
 draft={id:null,kind:'chi',method:0,amt:0,name:'',cat:(cats()[0]||{}).id,src:'Lương',who:me,date:U.month===curM()?today():U.month+'-01',nl:'',tr:'',photo:null,ocr:null,reading:false,ocrErr:'',...o};
 sheetOpen=true;$('#sheet').classList.add('on');$('#veil').classList.add('on');document.body.style.overflow='hidden';renderSheet();
 setTimeout(()=>{const f=$('#sheet [autofocus]')||$('#sheet button');f&&f.focus()},30);
}
function closeSheet(){stopRec();sheetOpen=false;$('#sheet').classList.remove('on');$('#veil').classList.remove('on');document.body.style.overflow='';if(draft&&draft.photo)URL.revokeObjectURL(draft.photo);draft=null}
const isInc=()=>draft.kind==='thu';
function previewGrid(p,label){
 return '<div class="bp">'+BP+'<div style="padding:10px 12px;border-bottom:1px solid var(--div);font-size:12px" class="muted">'+esc(label)+'</div><div class="grid2" style="border:0">'+
 [['Số tiền',p.amt?fmt(p.amt)+' ₫':'—'],['Danh mục',p.has?(isInc()||p.inc?'Thu nhập':catN(p.cat)+(p.guessed?' ?':'')):'—'],[isInc()?'Người nhận':'Người trả',p.has?whoN(p.who):'—'],['Nội dung',p.has?p.name:'—']].map(([k,v],i)=>'<div style="min-height:0;'+(i%2?'border-right:0;':'')+(i>1?'border-bottom:0':'')+'"><div class="kick">'+k+'</div><div class="num" style="font-size:21px;margin-top:4px;overflow-wrap:anywhere">'+esc(v)+'</div></div>').join('')+'</div></div>';
}
function renderSheet(){
 if(!draft)return;const d=draft,ms=members();
 const top='<div style="display:grid;grid-template-columns:70px minmax(0,1fr) 70px;align-items:center;gap:6px;padding:10px 12px"><button class="btn ghost" data-act="closeSheet" style="justify-self:start">Hủy</button>'+
  '<div class="seg">'+[['chi','Khoản chi'],['thu','Khoản thu']].map(([k,l])=>'<button data-act="kind" data-v="'+k+'" aria-pressed="'+(d.kind===k)+'" style="'+(d.kind===k?'background:'+(k==='thu'?'var(--g7)':'var(--a7)'):'')+'">'+l+'</button>').join('')+'</div>'+
  (d.id?'<button class="btn ghost" data-act="delTx" style="justify-self:end;color:var(--danger)">Xoá</button>':'<span></span>')+'</div>'+
  '<div style="margin:0 20px 6px">'+seg('method',METHODS.map((l,i)=>[i,l]),d.method)+'</div>';
 let body='';
 const saveBtn=dis=>'<button class="btn pri" data-act="save" '+(dis?'disabled':'')+' style="height:50px;font-size:17px;margin-top:auto">'+(d.id?'Lưu thay đổi':isInc()?'Lưu khoản thu':'Lưu khoản chi')+'</button>';
 if(d.method===0){
  const chips=isInc()?SRC.map(s=>'<button data-act="src" data-v="'+esc(s)+'" aria-pressed="'+(d.src===s)+'">'+esc(s)+'</button>').join(''):cats().map(c=>'<button data-act="cat" data-v="'+esc(c.id)+'" aria-pressed="'+(d.cat===c.id)+'">'+esc(c.name)+'</button>').join('');
  body='<div style="text-align:center;padding:4px 0"><div class="num" id="amtD" style="font-size:clamp(44px,13vw,56px);line-height:1;color:'+(d.amt?(isInc()?'var(--g7)':'var(--ink)'):'var(--n5)')+'">'+fmt(d.amt)+'<span style="font-size:26px;color:var(--n6)"> ₫</span></div><div class="sub" id="amtW" style="margin-top:6px">'+(d.amt?esc(words(d.amt)):'Nhập số tiền')+'</div></div>'+
  '<div style="display:grid;grid-template-columns:minmax(0,1fr) 150px;gap:8px"><label><span class="sr">Nội dung</span><input class="input" id="note" placeholder="'+(isInc()?'Nội dung (vd: Lương tháng)':'Nội dung (vd: Phở Thìn)')+'" value="'+esc(d.name)+'" maxlength="80" autocomplete="off"></label><label><span class="sr">Ngày</span><input class="input" id="date" type="date" value="'+esc(d.date)+'"></label></div>'+
  '<div class="chips" role="group" aria-label="Danh mục">'+chips+'</div>'+
  '<div style="display:grid;grid-template-columns:auto repeat(3,minmax(0,1fr));align-items:center;border:1px solid var(--div)"><span style="font-size:12px;padding:0 10px" class="muted">'+(isInc()?'Người nhận':'Người trả')+'</span>'+[...ms.map(m=>[m.id,m.name]),['c','Chung']].map(([k,l])=>'<button data-act="who" data-v="'+k+'" aria-pressed="'+(d.who===k)+'" style="border:0;border-left:1px solid var(--div);padding:9px 4px;min-height:42px;font-size:14px;background:'+(d.who===k?'var(--a7)':'transparent')+';color:'+(d.who===k?'var(--bg)':'inherit')+'">'+esc(l)+'</button>').join('')+'</div>'+
  '<div class="keys">'+['1','2','3','4','5','6','7','8','9','000','0','⌫'].map(k=>'<button data-act="key" data-v="'+k+'" aria-label="'+(k==='⌫'?'Xoá một số':k)+'">'+k+'</button>').join('')+'</div>'+saveBtn(!d.amt);
 }else if(d.method===1){
  const p=parse(d.nl);
  body='<div><div class="kick" style="margin-bottom:8px">Gõ như nhắn tin</div><label><span class="sr">Gõ nhanh</span><input class="input" id="nl" autofocus placeholder="phở 85k '+esc(ms[1].name.toLowerCase())+'" value="'+esc(d.nl)+'" autocomplete="off" style="font-size:22px;min-height:56px;font-family:var(--fh)"></label></div>'+
  '<div class="chips">'+['phở 85k '+ms[1].name.toLowerCase(),'grab 64k '+ms[0].name.toLowerCase(),'coop 1tr2 chung','cgv 240k hôm qua'].map(t=>'<button class="tag out" data-act="ex" data-v="'+esc(t)+'" style="background:none;min-height:34px">'+esc(t)+'</button>').join('')+'</div>'+
  '<div id="pv">'+previewGrid({...p,has:!!d.nl},'Moflo hiểu là')+'</div><p class="sub">Viết "k" cho nghìn, "tr" cho triệu (1tr2 = 1.200.000). Thêm tên người hoặc "chung" để ghi người trả, "hôm qua" để lùi ngày.</p>'+
  '<div style="display:flex;gap:8px;margin-top:auto"><button class="btn" data-act="toKeys" id="tk" '+(p.amt?'':'disabled')+'>Sửa chi tiết</button><button class="btn pri" data-act="saveParsed" data-v="nl" id="sv" '+(p.amt?'':'disabled')+' style="flex:1;height:50px;font-size:17px">'+(isInc()||p.inc?'Lưu khoản thu':'Lưu khoản chi')+'</button></div>';
 }else if(d.method===2){
  if(!d.photo)body='<button class="bp" data-act="pickPhoto" style="min-height:300px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;text-align:center;padding:20px;border:1px dashed var(--a);background:var(--a1);width:100%">'+BP+
   '<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="var(--a7)" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="13" r="3"/></svg><span class="num" style="font-size:22px">Chụp hoặc chọn ảnh thông báo</span><span style="font-size:13px;max-width:280px;color:var(--n8)">Ảnh chụp màn hình biến động số dư từ Techcombank, Vietcombank, MoMo, ZaloPay… Moflo đọc số tiền, nội dung và danh mục.</span><span class="btn pri">Chọn ảnh</span></button>'+
   '<p class="sub">Ảnh được đọc ngay trên máy bạn, không gửi đi đâu. Lần đầu cần tải bộ đọc chữ khoảng 10 MB. Nếu đọc sai, bấm Sửa chi tiết.</p>';
  else{const o=d.ocr;
   body='<div style="display:flex;justify-content:space-between;align-items:center"><span class="kick">Ảnh của bạn</span><button class="btn ghost" data-act="resetPhoto">Chọn ảnh khác</button></div><div role="img" aria-label="Ảnh thông báo" style="height:200px;border:1px solid var(--div);background:var(--n1) url(&quot;'+esc(d.photo)+'&quot;) center/contain no-repeat"></div>'+
   (d.reading?'<p class="muted" id="prog" style="text-align:center;padding:18px 0">'+esc(d.prog||'Đang đọc số tiền và nội dung…')+'</p>':d.ocrErr?'<p class="flash">'+esc(d.ocrErr)+'</p>':o?previewGrid({amt:o.amt,cat:o.cat,who:o.who,name:o.name,inc:o.inc,has:true},'Đọc được từ ảnh'+(o.bank?' · '+o.bank:'')):'')+
   '<div style="display:flex;gap:8px;margin-top:auto"><button class="btn" data-act="toKeys" '+(o?'':'disabled')+'>Sửa chi tiết</button><button class="btn pri" data-act="saveParsed" data-v="ocr" '+(o&&o.amt&&!d.reading?'':'disabled')+' style="flex:1;height:50px;font-size:17px">Lưu</button></div>';}
 }else{
  const p=parse(d.tr);
  if(!SR)body='<p class="flash">Trình duyệt này chưa hỗ trợ nhận giọng nói (Chrome, Edge, Safari mới thì có). Bạn có thể bấm nút micro trên bàn phím điện thoại trong tab Gõ nhanh.</p><button class="btn" data-act="method" data-v="1">Mở Gõ nhanh</button>';
  else body='<div class="kick">Nói như nhắn tin, ví dụ "cà phê 65 nghìn '+esc(ms[0].name)+'"</div><div id="trT" class="num" style="min-height:64px;font-size:26px;line-height:1.2;color:'+(d.tr?'var(--ink)':'var(--n5)')+'">'+esc(d.tr||(recState==='listening'?'Đang nghe…':'Bấm micro để nói'))+'</div>'+
  '<div class="lv '+(recState==='listening'?'on':'')+'" aria-hidden="true">'+Array.from({length:28},(_,i)=>'<i style="animation-delay:-'+(i*137%900)+'ms"></i>').join('')+'</div>'+
  '<button class="mic bp" data-act="mic" aria-label="'+(recState==='listening'?'Dừng ghi âm':'Ghi âm')+'" style="background:'+(recState==='listening'?'var(--danger)':'var(--a7)')+'">'+BP+'<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4"/></svg></button>'+
  '<div class="muted" style="text-align:center;font-size:13px">'+(recState==='listening'?'Đang ghi âm · bấm để dừng':'Bấm để ghi âm')+'</div><div id="pv">'+previewGrid({...p,has:!!d.tr},'Moflo hiểu là')+'</div>'+
  '<div style="display:flex;gap:8px;margin-top:auto"><button class="btn" data-act="toKeys" '+(p.amt?'':'disabled')+'>Sửa chi tiết</button><button class="btn pri" data-act="saveParsed" data-v="tr" '+(p.amt&&recState!=='listening'?'':'disabled')+' style="flex:1;height:50px;font-size:17px">Lưu</button></div>';
 }
 $('#sheet').innerHTML=top+'<div class="sbody">'+body+'</div>';
}
function updParsed(){
 const p=parse(draft.method===1?draft.nl:draft.tr),pv=$('#pv');
 if(pv)pv.innerHTML=previewGrid({...p,has:!!(draft.method===1?draft.nl:draft.tr)},'Moflo hiểu là');
 document.querySelectorAll('#sheet [data-act=saveParsed],#sheet [data-act=toKeys]').forEach(b=>b.disabled=!p.amt||recState==='listening');
 const tr=$('#trT');if(tr&&draft.method===3){tr.textContent=draft.tr||(recState==='listening'?'Đang nghe…':'Bấm micro để nói');tr.style.color=draft.tr?'var(--ink)':'var(--n5)'}
}
function applyParsed(p){Object.assign(draft,{amt:p.amt,name:p.name,who:p.who,date:p.date||draft.date});if(p.inc)draft.kind='thu';if(!p.inc&&p.cat)draft.cat=p.cat}
function saveDraft(){
 const d=draft;if(!d||!d.amt)return;
 const inc=d.kind==='thu';
 const tx={date:d.date||today(),name:(d.name||'').trim()||(inc?d.src:catN(d.cat)),cat:inc?'thu':d.cat,who:d.who,amt:Math.round(d.amt),inc,ts:Date.now()};
 if(inc)tx.src=d.src;
 const id=d.id||uid();
 const old=d.id?S.tx.find(t=>t.id===d.id):null;if(old&&old.bill){tx.bill=old.bill;tx.bm=old.bm}
 let alert=null;
 if(!inc){const m=tx.date.slice(0,7),c=cats().find(x=>x.id===tx.cat);
  if(c&&!c.fixed&&c.limit){const before=sum(S.tx.filter(t=>!t.inc&&t.cat===c.id&&(t.date||'').startsWith(m)&&t.id!==id)),after=before+tx.amt,th=thr();
   if(after>=c.limit&&before<c.limit)alert=[c.name+' đã vượt hạn mức','Đã chi '+fmt(after)+' / '+fmt(c.limit)+' ₫ ('+Math.round(after/c.limit*100)+'%).'];
   else if(th<1&&after>=c.limit*th&&before<c.limit*th)alert=[c.name+' sắp hết hạn mức','Đã dùng '+Math.round(after/c.limit*100)+'% hạn mức tháng.']}}
 closeSheet();
 U.month=tx.date.slice(0,7);U.filter='all';U.q='';U.newId=id;U.flash=(old?'Đã cập nhật: ':'Đã lưu: ')+tx.name+' · '+fmt(tx.amt)+' ₫';
 put('tx',id,tx);go('giao-dich');
 if(alert)setTimeout(()=>notify(alert[0],alert[1]),400);
 setTimeout(()=>{U.flash='';U.newId=null;if(U.view==='giao-dich')render()},4000);
}
/* voice */
function stopRec(){if(rec){try{rec.stop()}catch(e){}}recState='idle'}
function startRec(){
 rec=new SR();rec.lang='vi-VN';rec.interimResults=true;rec.continuous=false;
 trBase=draft.tr?draft.tr+' ':'';
 rec.onresult=e=>{if(!draft)return;let t='';for(const r of e.results)t+=r[0].transcript;draft.tr=(trBase+t).trim();updParsed()};
 rec.onerror=e=>{toast(e.error==='not-allowed'||e.error==='service-not-allowed'?'Chưa cho phép dùng micro. Hãy cấp quyền trong cài đặt trình duyệt.':e.error==='no-speech'?'Không nghe thấy gì, thử lại nhé.':'Không nhận được giọng nói.')};
 rec.onend=()=>{rec=null;recState='idle';if(draft&&draft.method===3)renderSheet()};
 try{rec.start();recState='listening'}catch(e){rec=null;recState='idle'}
 renderSheet();
}
/* photo */
async function shrink(file){
 const url=URL.createObjectURL(file);const img=new Image();img.src=url;await img.decode();
 const k=Math.min(1,1400/Math.max(img.width,img.height)),cv=document.createElement('canvas');cv.width=Math.round(img.width*k);cv.height=Math.round(img.height*k);
 cv.getContext('2d').drawImage(img,0,0,cv.width,cv.height);URL.revokeObjectURL(url);
 return await new Promise(r=>cv.toBlob(r,'image/jpeg',.85));
}
function loadScript(src){return new Promise((ok,no)=>{const el=document.createElement('script');el.src=src;el.onload=ok;el.onerror=no;document.head.appendChild(el)})}
const BANKS=['Techcombank','Vietcombank','VietinBank','BIDV','Agribank','MB Bank','MBBank','ACB','VPBank','TPBank','Sacombank','VIB','HDBank','SHB','OCB','MSB','SeABank','Timo','Cake','MoMo','ZaloPay','ShopeePay','VNPay','Viettel Money'];
function parseBank(text){
 const lines=text.split(/\n+/).map(l=>l.trim()).filter(Boolean);
 const cands=[];
 lines.forEach((l,li)=>{
  l=l.replace(/(s[oố]\s*d[uư]|\bSD\b|balance|kh[aả]\s*d[uụ]ng)(\s*(cu[oố]i|TK|t[aà]i kho[aả]n|[A-Z]{2,5}|\d{4,}|[:.]))*\s*[:：]?\s*\d{1,3}(?:[.,]\d{3})+(?:\s?(VND|VNĐ|đ|₫))?/gi,' ');
  const re=/([+\-−–])?\s?(\d{1,3}(?:[.,]\d{3})+|\d{4,})(?:[.,]00)?\s?(VND|VNĐ|đ|₫|d\b)?/gi;let m;
  while((m=re.exec(l))){const n=Number(m[2].replace(/[.,]/g,''));if(!n||n<1000||n>5e10)continue;
   if(/^(19|20)\d\d$/.test(m[2])&&!m[3])continue;
   cands.push({n,sign:m[1]||'',cur:!!m[3],li,score:(m[1]?2:0)+(m[3]?2:0)});}
 });
 cands.sort((a,b)=>b.score-a.score||b.n-a.n);
 const best=cands[0];if(!best)return null;
 const all=text.toLowerCase();
 const inc=best.sign==='+'||(!best.sign&&/nh[aậ]n ti[eề]n|ghi c[oó]|c[oộ]ng|\+\s?\d/.test(all)&&!/thanh to[aá]n|tr[uừ] ti[eề]n|ghi n[oợ]|chuy[eể]n ti[eề]n/.test(all));
 let name='';
 for(const l of lines){const m=l.match(/(?:\bND\b|N[ộo]i dung|Noi dung|Content|M[ôo] t[ảa]|Description|Di[ễe]n gi[ảa]i)\s*[:：]?\s*(.+)/i);if(m&&m[1].replace(/[^\p{L}]/gu,'').length>2){name=m[1];break}}
 if(!name){const l=lines.find(l=>!/\d{3}/.test(l)&&!/th[aà]nh c[oô]ng|thanh to[aá]n$|giao d[iị]ch|th[oờ]i gian|bi[eế]n đ[oộ]ng|chuy[eể]n ti[eề]n|t[aà]i kho[aả]n/i.test(l)&&l.replace(/[^\p{L}]/gu,'').length>3&&!BANKS.some(b=>l.toLowerCase().includes(b.toLowerCase())));name=l||''}
 name=name.replace(/\s+/g,' ').replace(/[|_*]+/g,'').trim().slice(0,60);
 const bank=BANKS.find(b=>all.includes(b.toLowerCase()))||'';
 let date=today();const dm=text.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);if(dm){const d=dm[3]+'-'+pad(+dm[2])+'-'+pad(+dm[1]);if(!isNaN(parseD(d)))date=d}
 const p=parse(name);
 return {amt:best.n,inc,cat:p.cat,who:me,name:name?name[0].toUpperCase()+name.slice(1):(inc?'Thu nhập':catN(p.cat)),bank,date};
}
async function readPhoto(file){
 draft.photo=URL.createObjectURL(file);draft.ocr=null;draft.ocrErr='';draft.reading=true;draft.prog='Đang chuẩn bị…';renderSheet();
 try{
  const blob=await shrink(file);
  if(!window.Tesseract)await loadScript('https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js');
  if(!TESS)TESS=await Tesseract.createWorker(['vie','eng'],1,{logger:m=>{if(!draft||!draft.reading)return;draft.prog=(/load|download/i.test(m.status)?'Đang tải bộ đọc chữ':'Đang đọc ảnh')+(m.progress?' · '+Math.round(m.progress*100)+'%':'');const el=$('#prog');if(el)el.textContent=draft.prog}});
  const {data}=await TESS.recognize(blob);
  if(!draft)return;
  const r=parseBank(data.text||'');
  if(!r)draft.ocrErr='Không tìm thấy số tiền trong ảnh. Hãy thử ảnh rõ hơn hoặc nhập tay.';else draft.ocr=r;
 }catch(e){if(draft)draft.ocrErr=navigator.onLine?'Không đọc được ảnh. Hãy thử lại hoặc nhập tay.':'Lần đầu đọc ảnh cần có mạng để tải bộ đọc chữ.'}
 if(draft){draft.reading=false;renderSheet()}
}
$('#photoIn').addEventListener('change',e=>{const f=e.target.files&&e.target.files[0];e.target.value='';if(f&&draft)readPhoto(f)});

/* ---------- modal forms ---------- */
let onSubmit=null;
function openModal(title,html,fn,extra){
 const m=$('#modal');m.innerHTML='<h3>'+esc(title)+'</h3>'+html+'<div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:6px">'+(extra||'')+'<button type="button" class="btn" data-act="closeModal">Hủy</button><button class="btn pri" type="submit">Lưu</button></div>';
 onSubmit=fn;m.classList.add('on');$('#mveil').classList.add('on');setTimeout(()=>{const f=m.querySelector('input,select');f&&f.focus()},30);
}
function closeModal(){$('#modal').classList.remove('on');$('#mveil').classList.remove('on');onSubmit=null}
$('#modal').addEventListener('submit',e=>{e.preventDefault();if(onSubmit&&onSubmit()!==false)closeModal()});
const fld=(id,label,val,type,attrs)=>'<label class="f">'+label+'<input class="input" id="'+id+'" type="'+(type||'text')+'" value="'+esc(val??'')+'" '+(attrs||'')+'></label>';
const val=id=>($('#'+id)||{}).value||'';
const money=id=>{const v=val(id).replace(/[^\d]/g,'');return v?Number(v):0};
const whoSel=(id,cur)=>'<label class="f">Người trả<select class="input" id="'+id+'">'+[...members().map(m=>[m.id,m.name]),['c','Chung']].map(([k,l])=>'<option value="'+k+'"'+(k===cur?' selected':'')+'>'+esc(l)+'</option>').join('')+'</select></label>';
const moneyAttr='inputmode="numeric" pattern="[0-9.\\s]*" required';

function catForm(c){
 const isNew=!c;c=c||{id:uid(),name:'',limit:1e6,o:cats().length+1};
 openModal(isNew?'Danh mục mới':'Sửa danh mục',fld('cName','Tên danh mục',c.name,'text','required maxlength="30"')+fld('cLim','Hạn mức mỗi tháng (₫)',fmt(c.limit),'text',moneyAttr)+'<label class="radio" style="display:flex;gap:8px;align-items:center;font-size:14px"><input type="checkbox" id="cFix" '+(c.fixed?'checked':'')+' style="width:20px;height:20px"> Khoản cố định (không cảnh báo chi nhanh)</label>',()=>{
  const name=val('cName').trim();if(!name)return false;
  saveCats(cats().filter(x=>x.id!==c.id).concat([{...c,name,limit:money('cLim'),fixed:$('#cFix').checked}]));
 },isNew?'':'<button type="button" class="btn dang" data-act="delCat" data-id="'+esc(c.id)+'" style="margin-right:auto">Xoá</button>');
}
async function saveCats(list){
 const was=S.cats.length;
 for(const x of list){const o=S.cats.find(y=>y.id===x.id);if(!was||!o||JSON.stringify(o)!==JSON.stringify(x))await put('cats',x.id,x)}
}
function billForm(b){
 const isNew=!b;b=b||{id:uid(),name:'',day:1,amt:0,who:'c',auto:false,cat:(cats().find(c=>c.fixed)||cats()[0]||{}).id,paid:{}};
 openModal(isNew?'Hóa đơn định kỳ mới':'Sửa hóa đơn',fld('bName','Tên hóa đơn',b.name,'text','required maxlength="50"')+fld('bAmt','Số tiền mỗi tháng (₫)',b.amt?fmt(b.amt):'','text',moneyAttr)+
  '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">'+fld('bDay','Ngày trong tháng',b.day,'number','min="1" max="31" required')+whoSel('bWho',b.who)+'</div>'+
  '<label class="f">Danh mục khi trả<select class="input" id="bCat">'+cats().map(c=>'<option value="'+esc(c.id)+'"'+(c.id===b.cat?' selected':'')+'>'+esc(c.name)+'</option>').join('')+'</select></label>'+
  '<label style="display:flex;gap:8px;align-items:center;font-size:14px"><input type="checkbox" id="bAuto" '+(b.auto?'checked':'')+' style="width:20px;height:20px"> Tự động trừ tiền</label>',()=>{
  const name=val('bName').trim(),amt=money('bAmt'),day=Math.min(31,Math.max(1,Number(val('bDay'))||1));if(!name||!amt)return false;
  put('bills',b.id,{...b,name,amt,day,who:val('bWho'),cat:val('bCat'),auto:$('#bAuto').checked});
 },isNew?'':'<button type="button" class="btn dang" data-act="delBill" data-id="'+esc(b.id)+'" style="margin-right:auto">Xoá</button>');
}
function goalForm(g){
 const isNew=!g;g=g||{id:uid(),name:'',kicker:'',due:'',target:0,monthly:0,contrib:{}};
 openModal(isNew?'Mục tiêu mới':'Sửa mục tiêu',fld('gName','Tên mục tiêu',g.name,'text','required maxlength="40"')+fld('gT','Số tiền cần (₫)',g.target?fmt(g.target):'','text',moneyAttr)+
  '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">'+fld('gK','Nhãn (vd: Ưu tiên 1)',g.kicker,'text','maxlength="24"')+fld('gD','Thời hạn (vd: Hè 2027)',g.due,'text','maxlength="24"')+'</div>'+fld('gM','Góp dự kiến mỗi tháng (₫)',g.monthly?fmt(g.monthly):'','text','inputmode="numeric"'),()=>{
  const name=val('gName').trim(),target=money('gT');if(!name||!target)return false;
  put('goals',g.id,{...g,name,target,kicker:val('gK').trim(),due:val('gD').trim(),monthly:money('gM')});
 },isNew?'':'<button type="button" class="btn dang" data-act="delGoal" data-id="'+esc(g.id)+'" style="margin-right:auto">Xoá</button>');
}
function contribForm(g){
 openModal('Góp vào '+g.name,fld('kAmt','Số tiền (₫)','','text',moneyAttr)+'<label class="f">Ai góp<select class="input" id="kWho">'+members().map(m=>'<option value="'+m.id+'"'+(m.id===me?' selected':'')+'>'+esc(m.name)+'</option>').join('')+'</select></label><label style="display:flex;gap:8px;align-items:center;font-size:14px"><input type="checkbox" id="kOut" style="width:20px;height:20px"> Rút ra (trừ đi)</label>',()=>{
  const a=money('kAmt');if(!a)return false;const w=val('kWho'),c={...(g.contrib||{})};c[w]=Math.max(0,(c[w]||0)+($('#kOut').checked?-a:a));
  put('goals',g.id,{...g,contrib:c});toast('Đã ghi '+fmt(a)+' ₫ cho '+g.name);
 });
}
function confirmBox(title,body,fn){openModal(title,'<p style="font-size:14px">'+esc(body)+'</p>',()=>{fn()})}

async function togglePaid(b){
 const m=U.month,p={...(b.paid||{})},now=!p[m];
 if(now)p[m]=true;else delete p[m];
 await put('bills',b.id,{...b,paid:p});
 const txId='bill-'+b.id+'-'+m;
 if(now){const day=Math.min(b.day,dim(m));await put('tx',txId,{date:m+'-'+pad(day),name:b.name,cat:b.cat||(cats()[0]||{}).id,who:b.who||'c',amt:b.amt,inc:false,ts:Date.now(),bill:b.id,bm:m});toast('Đã ghi khoản chi '+b.name)}
 else if(S.tx.some(t=>t.id===txId))await del('tx',txId);
}

async function demo(){
 const m=U.month,ms=members(),[A,B]=[ms[0].id,ms[1].id],d=n=>m+'-'+pad(Math.min(n,dim(m)));
 const T=[[4,'Phở Thìn','an',B,120000],[4,'Grab đi làm','lai',A,64000],[4,'Co.op Mart','cho',B,1240000],[3,'Highlands Coffee','an',A,98000],[3,'Shopee · đồ gia dụng','sam',B,685000],[3,'Đổ xăng','lai',A,120000],[3,'Vé concert','giai',B,1400000],[2,'Bách Hóa Xanh','cho',A,610000],[2,'Ăn tối kỷ niệm','an','c',860000],[2,'CGV Vincom','giai',A,240000],[1,'Uniqlo','sam',A,465000],[1,'Bún chả','an',B,95000]];
 const list=T.map(([dd,name,cat,who,amt])=>['tx',uid(),{date:d(dd),name,cat,who,amt,inc:false,ts:Date.now()}]);
 list.push(['tx',uid(),{date:d(3),name:'Lương tháng · '+ms[1].name,cat:'thu',src:'Lương',who:B,amt:22000000,inc:true,ts:Date.now()}],['tx',uid(),{date:d(1),name:'Lương tháng · '+ms[0].name,cat:'thu',src:'Lương',who:A,amt:26000000,inc:true,ts:Date.now()}]);
 [[1,'Tiền nhà',8000000,'c',false,'nha'],[6,'Internet FPT',270000,A,true,'nha'],[8,'Điện EVN',1100000,'c',false,'nha'],[15,'Netflix',260000,B,true,'giai'],[20,'Bảo hiểm nhân thọ',1500000,A,true,'khoe'],[28,'Cước điện thoại',300000,'c',true,'nha']].forEach(([day,name,amt,who,auto,cat])=>list.push(['bills',uid(),{day,name,amt,who,auto,cat,paid:{}}]));
 [['Quỹ khẩn cấp','Ưu tiên 1','Không thời hạn',120e6,5e6,50e6,34e6],['Du lịch Đà Nẵng','Hè 2027','Còn 7 tháng',30e6,1.4e6,9.4e6,11e6]].forEach(([name,kicker,due,target,monthly,a,b])=>list.push(['goals',uid(),{name,kicker,due,target,monthly,contrib:{[A]:a,[B]:b}}]));
 if(!S.cfg)await put('cfg','main',{members:ms,thr:thr()});
 for(const [col,id,data] of list)await put(col,id,data);
 toast('Đã thêm dữ liệu mẫu');
}
async function wipe(){for(const col of ['tx','bills','goals','cats'])for(const x of [...S[col]])await del(col,x.id);await del('cfg','main');render();toast('Đã xoá toàn bộ dữ liệu')}

/* ---------- events ---------- */
document.addEventListener('click',e=>{
 const el=e.target.closest('[data-act]');if(!el)return;
 const a=el.dataset.act,v=el.dataset.v,id=el.dataset.id;
 const num=x=>isNaN(Number(x))?x:Number(x);
 switch(a){
  case 'go':go(v);break;
  case 'goPlan':U.plan=v;go('ke-hoach');break;
  case 'ov':U.ov=num(v);U.sel=null;render();break;
  case 'bud':U.bud=num(v);render();break;
  case 'plan':U.plan=v;render();break;
  case 'filter':U.filter=v;render();break;
  case 'selDay':U.sel=num(v);render();break;
  case 'mPrev':U.month=addM(U.month,-1);U.sel=null;render();break;
  case 'mNext':U.month=addM(U.month,1);U.sel=null;render();break;
  case 'me':me=v;try{localStorage.setItem('moflo-me',v)}catch(e){}render();break;
  case 'thr':put('cfg','main',{...(S.cfg||{members:members()}),thr:num(v)});break;
  case 'add':openSheet({});break;
  case 'addInc':openSheet({kind:'thu',src:'Lương'});break;
  case 'editTx':{const t=S.tx.find(x=>x.id===id);if(t)openSheet({id:t.id,kind:t.inc?'thu':'chi',amt:t.amt,name:t.name,cat:t.inc?(cats()[0]||{}).id:t.cat,src:t.src||'Lương',who:t.who,date:t.date});break}
  case 'delTx':{const tid=draft.id;closeSheet();del('tx',tid);toast('Đã xoá giao dịch');break}
  case 'closeSheet':closeSheet();break;
  case 'kind':draft.kind=v;renderSheet();break;
  case 'method':stopRec();draft.method=num(v);renderSheet();break;
  case 'cat':draft.cat=v;renderSheet();break;
  case 'src':draft.src=v;renderSheet();break;
  case 'who':draft.who=v;renderSheet();break;
  case 'key':{let s=String(draft.amt||'');if(v==='⌫')s=s.slice(0,-1);else if(s.length<11)s=(s+v).replace(/^0+/,'');draft.amt=Number(s||0);
   const ad=$('#amtD');ad.firstChild.textContent=fmt(draft.amt);ad.style.color=draft.amt?(isInc()?'var(--g7)':'var(--ink)'):'var(--n5)';$('#amtW').textContent=draft.amt?words(draft.amt):'Nhập số tiền';
   $('#sheet [data-act=save]').disabled=!draft.amt;break}
  case 'save':saveDraft();break;
  case 'ex':draft.nl=v;renderSheet();break;
  case 'toKeys':{const p=el.closest('.sbody')&&draft.method===2?draft.ocr:parse(draft.method===1?draft.nl:draft.tr);if(p){applyParsed(p);if(draft.method===2&&p.inc)draft.kind='thu'}draft.method=0;stopRec();renderSheet();break}
  case 'saveParsed':{const p=v==='ocr'?draft.ocr:parse(v==='nl'?draft.nl:draft.tr);if(!p||!p.amt)break;applyParsed(p);if(v==='ocr')draft.kind=p.inc?'thu':'chi';saveDraft();break}
  case 'pickPhoto':$('#photoIn').click();break;
  case 'resetPhoto':if(draft.photo)URL.revokeObjectURL(draft.photo);draft.photo=null;draft.ocr=null;draft.ocrErr='';renderSheet();break;
  case 'mic':{if(!SR)break;if(recState==='listening')stopRec();else startRec();break}

  case 'notifTap':$('#notif').classList.remove('on');go('ngan-sach');break;
  case 'closeModal':closeModal();break;
  case 'editCat':catForm(cats().find(c=>c.id===id));break;
  case 'newCat':catForm(null);break;
  case 'delCat':{closeModal();const c=cats().find(x=>x.id===id);if(!c)break;if(!S.cats.length){saveCats(cats().filter(x=>x.id!==id))}else del('cats',id);toast('Đã xoá '+c.name);break}
  case 'newBill':billForm(null);break;
  case 'editBill':{const b=S.bills.find(x=>x.id===id);if(b)billForm(b);break}
  case 'delBill':closeModal();del('bills',id);break;
  case 'payBill':{const b=S.bills.find(x=>x.id===id);if(b)togglePaid(b);break}
  case 'newGoal':goalForm(null);break;
  case 'editGoal':{const g=S.goals.find(x=>x.id===id);if(g)goalForm(g);break}
  case 'delGoal':closeModal();del('goals',id);break;
  case 'contrib':{const g=S.goals.find(x=>x.id===id);if(g)contribForm(g);break}
  case 'saveMembers':{const ms=members().map((m,i)=>({id:m.id,name:(val('mem'+i).trim()||m.name).slice(0,24)}));put('cfg','main',{...(S.cfg||{}),members:ms,thr:thr()});toast('Đã lưu tên thành viên');break}
  case 'demo':demo();break;
  case 'saveSb':{const url=val('sUrl').trim(),key=val('sKey').trim();if(!/^https:\/\/.+/.test(url)||key.length<20){S.err='URL phải bắt đầu bằng https:// và key phải đầy đủ.';render();break}store(LSB,{url,key});store(LSM);location.reload();break}
  case 'useLocal':store(LSM,'local');location.reload();break;
  case 'toCloud':store(LSM);location.reload();break;
  case 'resetSb':store(LSB);location.reload();break;
  case 'signIn':doAuth('in');break;
  case 'signUp':doAuth('up');break;
  case 'createHouse':createHouse();break;
  case 'joinHouse':joinHouse();break;
  case 'signOut':if(sb)sb.auth.signOut().finally(()=>{signedOut();location.reload()});break;
  case 'copyCode':navigator.clipboard.writeText(S.code).then(()=>toast('Đã sao chép mã '+S.code)).catch(()=>toast('Mã mời: '+S.code));break;
  case 'wipe':confirmBox('Xoá toàn bộ dữ liệu?','Mọi giao dịch, hóa đơn, mục tiêu và danh mục sẽ bị xoá cho tất cả thành viên. Không thể hoàn tác.',wipe);break;
  case 'csv':{const c=calc(U.month);const rows=[['Ngày','Nội dung','Danh mục','Người','Loại','Số tiền']].concat([...c.tx].sort(byDate).map(t=>[t.date,t.name,catN(t.cat),whoN(t.who),t.inc?'Thu':'Chi',t.amt]));
   const csv=rows.map(r=>r.map(x=>'"'+String(x).replace(/"/g,'""')+'"').join(',')).join('\n');
   navigator.clipboard.writeText(csv).then(()=>toast('Đã sao chép '+c.tx.length+' dòng CSV')).catch(()=>{openModal('CSV '+mName(U.month),'<textarea class="input" style="min-height:220px;font-size:12px" readonly>'+esc(csv)+'</textarea>',()=>{})});break}
 }
});
document.addEventListener('input',e=>{
 const t=e.target;if(!draft&&t.id!=='q')return;
 if(t.id==='q'){U.q=t.value;$('#txList').innerHTML=txListHTML();return}
 if(t.id==='note')draft.name=t.value;
 if(t.id==='date')draft.date=t.value||today();
 if(t.id==='nl'){draft.nl=t.value;updParsed()}
});
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'){if($('#modal').classList.contains('on'))closeModal();else if(sheetOpen)closeSheet()}
 if(sheetOpen&&draft&&draft.method===0&&!/INPUT|TEXTAREA|SELECT/.test((e.target.tagName||''))){
  if(/^\d$/.test(e.key)){const b=$('#sheet [data-act=key][data-v="'+e.key+'"]');b&&b.click()}else if(e.key==='Backspace'){const b=$('#sheet [data-act=key][data-v="⌫"]');b&&b.click()}else if(e.key==='Enter'&&draft.amt)saveDraft()}
 if(sheetOpen&&e.key==='Enter'&&e.target.id==='nl'){const p=parse(draft.nl);if(p.amt){applyParsed(p);saveDraft()}}
});
/* ---------- boot ---------- */
route();init();
if('serviceWorker' in navigator&&location.protocol.startsWith('http'))addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}));
}

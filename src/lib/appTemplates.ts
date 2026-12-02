import type { Plan } from './types';

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

const BASE_CSS = `*{box-sizing:border-box}body{margin:0;font-family:-apple-system,"PingFang SC","Microsoft YaHei","Segoe UI",system-ui,sans-serif;background:#f4f5f7;color:#1d2433;font-size:14px;line-height:1.5}
.wrap{max-width:1080px;margin:0 auto;padding:20px 16px 40px}
header.top{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:12px;margin-bottom:16px}
header.top h1{margin:0;font-size:22px;letter-spacing:-.01em}header.top p{margin:4px 0 0;color:#5d6678;font-size:13px}
.card{background:#fff;border:1px solid #e2e5ea;border-radius:10px;padding:16px}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin-bottom:14px}
.stat{background:#fff;border:1px solid #e2e5ea;border-radius:10px;padding:12px 14px}.stat b{display:block;font-size:22px;font-variant-numeric:tabular-nums}.stat span{color:#5d6678;font-size:12px}
input,select,textarea,button{font:inherit;color:inherit}
input,select,textarea{border:1px solid #cfd4dc;border-radius:6px;padding:8px 10px;background:#fff;min-height:36px;width:100%}
input:focus,select:focus,textarea:focus{outline:2px solid var(--accent);outline-offset:-1px;border-color:transparent}
.btn{border:0;border-radius:6px;padding:8px 14px;min-height:36px;background:var(--accent);color:#fff;font-weight:600;cursor:pointer}
.btn:hover{filter:brightness(.92)}.btn.ghost{background:transparent;color:#1d2433;border:1px solid #cfd4dc}
.btn.sm{padding:4px 10px;min-height:28px;font-size:12px}
.row{display:flex;gap:8px;flex-wrap:wrap}.row>*{flex:1 1 140px}
.muted{color:#5d6678}.empty{color:#8a92a3;text-align:center;padding:18px 0;font-size:13px}
.tag{display:inline-block;padding:1px 8px;border-radius:999px;font-size:11px;font-weight:600}
details.spec{margin-top:20px;color:#5d6678;font-size:12px}details.spec summary{cursor:pointer}
@media(max-width:640px){header.top h1{font-size:19px}.wrap{padding:14px 12px 32px}}`;

const STORE_JS = `var store=(function(){var mem={};try{var t="__probe";localStorage.setItem(t,"1");localStorage.removeItem(t);return{get:function(k){return localStorage.getItem(k)},set:function(k,v){localStorage.setItem(k,v)}}}catch(e){return{get:function(k){return mem[k]||null},set:function(k,v){mem[k]=v}}}})();
function esc(s){return String(s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function uid(){return Date.now().toString(36)+Math.random().toString(36).slice(2,6)}
function $(id){return document.getElementById(id)}`;

function shell(plan: Plan, accent: string, css: string, body: string, js: string): string {
  const features = plan.features.map((f) => `<li>${escapeHtml(f)}</li>`).join('');
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(plan.title)}</title>
<style>:root{--accent:${accent}}
${BASE_CSS}
${css}</style>
</head>
<body>
<div class="wrap">
<header class="top"><div><h1>${escapeHtml(plan.title)}</h1><p>${escapeHtml(plan.summary)}</p></div></header>
${body}
<details class="spec"><summary>方案功能清单（${plan.features.length} 项）</summary><ul>${features}</ul></details>
</div>
<script>
${STORE_JS}
${js}
</script>
</body>
</html>`;
}

function kanban(plan: Plan): string {
  const css = `.board{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
.col{background:#eceef2;border-radius:10px;padding:10px;min-height:220px}.col h2{font-size:13px;margin:2px 4px 10px;display:flex;justify-content:space-between}
.task{background:#fff;border:1px solid #e2e5ea;border-radius:8px;padding:10px;margin-bottom:8px}.task h3{margin:0 0 6px;font-size:14px;font-weight:600;word-break:break-all}
.task .meta{display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:12px}.task .acts{display:flex;gap:4px}
.p-high{background:#fde2e1;color:#a52a22}.p-mid{background:#fff1d6;color:#8a5a00}.p-low{background:#dff3e8;color:#1d6b45}
.progress{height:6px;background:#e2e5ea;border-radius:99px;overflow:hidden;margin-top:6px}.progress i{display:block;height:100%;background:var(--accent)}
@media(max-width:720px){.board{grid-template-columns:1fr}}`;
  const body = `<div class="stats"><div class="stat"><b id="s-todo">0</b><span>待办</span></div><div class="stat"><b id="s-doing">0</b><span>进行中</span></div><div class="stat"><b id="s-done">0</b><span>已完成</span></div><div class="stat"><b id="s-rate">0%</b><span>完成率</span><div class="progress"><i id="s-bar" style="width:0"></div></div></div>
<form id="form" class="card row" style="margin-bottom:14px"><input id="f-title" placeholder="任务标题" required maxlength="60"><input id="f-owner" placeholder="负责人" required maxlength="12"><select id="f-pri"><option value="high">高优先级</option><option value="mid" selected>中优先级</option><option value="low">低优先级</option></select><button class="btn" type="submit">新建任务</button></form>
<div class="row" style="margin-bottom:12px;max-width:320px"><select id="filter" aria-label="按负责人筛选"></select></div>
<div class="board" id="board"></div>`;
  const js = `var KEY="atoms-lite-kanban";var COLS=[["todo","待办"],["doing","进行中"],["done","已完成"]];var PRI={high:"高",mid:"中",low:"低"};
var tasks=JSON.parse(store.get(KEY)||"null")||[{id:uid(),title:"梳理本周迭代需求",owner:"小林",priority:"high",status:"doing",createdAt:Date.now()},{id:uid(),title:"更新设计稿评审意见",owner:"阿杰",priority:"mid",status:"todo",createdAt:Date.now()},{id:uid(),title:"部署测试环境",owner:"小林",priority:"low",status:"done",createdAt:Date.now()}];
function save(){store.set(KEY,JSON.stringify(tasks))}
function render(){var f=$("filter").value;var owners=[];tasks.forEach(function(t){if(owners.indexOf(t.owner)<0)owners.push(t.owner)});
$("filter").innerHTML='<option value="">全部负责人</option>'+owners.map(function(o){return'<option'+(o===f?" selected":"")+'>'+esc(o)+"</option>"}).join("");
var list=tasks.filter(function(t){return!f||t.owner===f});
$("board").innerHTML=COLS.map(function(c,i){var items=list.filter(function(t){return t.status===c[0]});return'<section class="col"><h2><span>'+c[1]+'</span><span class="muted">'+items.length+"</span></h2>"+(items.length?items.map(function(t){return'<article class="task"><h3>'+esc(t.title)+'</h3><div class="meta"><span><span class="tag p-'+t.priority+'">'+PRI[t.priority]+'</span> <span class="muted">'+esc(t.owner)+'</span></span><span class="acts">'+(i>0?'<button class="btn ghost sm" data-act="prev" data-id="'+t.id+'" aria-label="移到上一列">←</button>':"")+(i<2?'<button class="btn ghost sm" data-act="next" data-id="'+t.id+'" aria-label="移到下一列">→</button>':"")+'<button class="btn ghost sm" data-act="del" data-id="'+t.id+'" aria-label="删除任务">✕</button></span></div></article>'}).join(""):'<div class="empty">暂无任务</div>')+"</section>"}).join("");
var n=function(s){return tasks.filter(function(t){return t.status===s}).length};$("s-todo").textContent=n("todo");$("s-doing").textContent=n("doing");$("s-done").textContent=n("done");
var rate=tasks.length?Math.round(n("done")/tasks.length*100):0;$("s-rate").textContent=rate+"%";$("s-bar").style.width=rate+"%"}
$("form").addEventListener("submit",function(e){e.preventDefault();tasks.unshift({id:uid(),title:$("f-title").value.trim(),owner:$("f-owner").value.trim(),priority:$("f-pri").value,status:"todo",createdAt:Date.now()});save();e.target.reset();$("f-pri").value="mid";render()});
$("filter").addEventListener("change",render);
$("board").addEventListener("click",function(e){var b=e.target.closest("[data-act]");if(!b)return;var t=tasks.find(function(x){return x.id===b.dataset.id});if(!t)return;var order=["todo","doing","done"];var i=order.indexOf(t.status);
if(b.dataset.act==="del")tasks=tasks.filter(function(x){return x!==t});else t.status=order[b.dataset.act==="next"?i+1:i-1];save();render()});
render();`;
  return shell(plan, '#2f6fde', css, body, js);
}

function ledger(plan: Plan): string {
  const css = `.layout{display:grid;grid-template-columns:320px 1fr;gap:14px}.layout form{display:grid;gap:10px;align-content:start}
.seg{display:grid;grid-template-columns:1fr 1fr;border:1px solid #cfd4dc;border-radius:6px;overflow:hidden}.seg button{border:0;background:#fff;padding:8px;cursor:pointer}.seg button.on{background:var(--accent);color:#fff;font-weight:600}
.bar{display:grid;grid-template-columns:64px 1fr 80px;gap:8px;align-items:center;font-size:12px;margin:6px 0}.bar i{display:block;height:10px;border-radius:99px;background:var(--accent)}.bar .track{background:#eceef2;border-radius:99px}
table{width:100%;border-collapse:collapse;font-size:13px}td,th{padding:8px 6px;border-bottom:1px solid #eef0f3;text-align:left}th{color:#5d6678;font-weight:500;font-size:12px}
.in{color:#1d7a4c;font-weight:600}.out{color:#b23a2f;font-weight:600}.num{text-align:right;font-variant-numeric:tabular-nums}
@media(max-width:760px){.layout{grid-template-columns:1fr}}`;
  const body = `<div class="stats"><div class="stat"><b id="s-in" class="in">0.00</b><span>本月收入</span></div><div class="stat"><b id="s-out" class="out">0.00</b><span>本月支出</span></div><div class="stat"><b id="s-bal">0.00</b><span>本月结余</span></div></div>
<div class="layout"><form id="form" class="card"><div class="seg" role="group" aria-label="收支类型"><button type="button" data-type="out" class="on">支出</button><button type="button" data-type="in">收入</button></div>
<input id="f-amt" type="number" min="0.01" step="0.01" placeholder="金额（元）" required><select id="f-cat" aria-label="分类"></select><input id="f-note" placeholder="备注（可选）" maxlength="40"><input id="f-date" type="date" required><button class="btn" type="submit">记一笔</button></form>
<div style="display:grid;gap:14px"><div class="card"><strong>本月支出分类占比</strong><div id="chart"></div></div>
<div class="card"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px"><strong>流水</strong><select id="filter" style="width:auto"><option value="">全部</option><option value="in">仅收入</option><option value="out">仅支出</option></select></div><div style="overflow-x:auto"><table><thead><tr><th>日期</th><th>分类</th><th>备注</th><th class="num">金额</th><th></th></tr></thead><tbody id="list"></tbody></table></div></div></div></div>`;
  const js = `var KEY="atoms-lite-ledger";var CATS={out:["餐饮","交通","购物","居住","娱乐","其他"],in:["工资","兼职","理财","其他"]};var type="out";
function today(){var d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")}
var ym=today().slice(0,7);
var entries=JSON.parse(store.get(KEY)||"null")||[{id:uid(),type:"in",amount:8500,category:"工资",note:"月薪",date:ym+"-05"},{id:uid(),type:"out",amount:36.5,category:"餐饮",note:"午餐",date:ym+"-06"},{id:uid(),type:"out",amount:2200,category:"居住",note:"房租",date:ym+"-01"},{id:uid(),type:"out",amount:128,category:"交通",note:"地铁充值",date:ym+"-03"}];
function save(){store.set(KEY,JSON.stringify(entries))}
function money(n){return n.toFixed(2)}
function setType(t){type=t;document.querySelectorAll(".seg button").forEach(function(b){b.classList.toggle("on",b.dataset.type===t)});$("f-cat").innerHTML=CATS[t].map(function(c){return"<option>"+c+"</option>"}).join("")}
function render(){var month=entries.filter(function(e){return e.date.slice(0,7)===ym});var sum=function(t){return month.filter(function(e){return e.type===t}).reduce(function(a,e){return a+e.amount},0)};var i=sum("in"),o=sum("out");
$("s-in").textContent=money(i);$("s-out").textContent=money(o);$("s-bal").textContent=money(i-o);$("s-bal").className=i-o>=0?"in":"out";
var by={};month.filter(function(e){return e.type==="out"}).forEach(function(e){by[e.category]=(by[e.category]||0)+e.amount});var keys=Object.keys(by).sort(function(a,b){return by[b]-by[a]});
$("chart").innerHTML=keys.length?keys.map(function(k){var p=o?by[k]/o*100:0;return'<div class="bar"><span>'+k+'</span><span class="track"><i style="width:'+p.toFixed(1)+'%"></i></span><span class="num">'+p.toFixed(1)+"%</span></div>"}).join(""):'<div class="empty">本月暂无支出</div>';
var f=$("filter").value;var list=entries.filter(function(e){return!f||e.type===f}).sort(function(a,b){return b.date.localeCompare(a.date)});
$("list").innerHTML=list.length?list.map(function(e){return"<tr><td>"+e.date+"</td><td>"+e.category+"</td><td>"+esc(e.note||"—")+'</td><td class="num '+e.type+'">'+(e.type==="in"?"+":"-")+money(e.amount)+'</td><td class="num"><button class="btn ghost sm" data-id="'+e.id+'" aria-label="删除记录">删除</button></td></tr>'}).join(""):'<tr><td colspan="5" class="empty">暂无记录</td></tr>'}
document.querySelector(".seg").addEventListener("click",function(e){var b=e.target.closest("button");if(b)setType(b.dataset.type)});
$("form").addEventListener("submit",function(e){e.preventDefault();var amt=parseFloat($("f-amt").value);if(!(amt>0))return;entries.push({id:uid(),type:type,amount:Math.round(amt*100)/100,category:$("f-cat").value,note:$("f-note").value.trim(),date:$("f-date").value});save();$("f-amt").value="";$("f-note").value="";render()});
$("filter").addEventListener("change",render);
$("list").addEventListener("click",function(e){var b=e.target.closest("[data-id]");if(!b)return;entries=entries.filter(function(x){return x.id!==b.dataset.id});save();render()});
setType("out");$("f-date").value=today();render();`;
  return shell(plan, '#1f8a5b', css, body, js);
}

function eventApp(plan: Plan): string {
  const css = `.layout{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:14px}.layout form{display:grid;gap:10px;align-content:start}
.err{color:#b23a2f;font-size:12px;min-height:18px}.ok{background:#e4f4ec;color:#1d6b45;border-radius:6px;padding:10px;font-size:13px}.code{font-family:ui-monospace,Menlo,monospace;font-weight:700;letter-spacing:.12em}
.person{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:9px 0;border-bottom:1px solid #eef0f3}.person:last-child{border:0}
.y{background:#dff3e8;color:#1d6b45}.n{background:#eceef2;color:#5d6678}
@media(max-width:760px){.layout{grid-template-columns:1fr}}`;
  const body = `<div class="stats"><div class="stat"><b id="s-reg">0</b><span>报名人数</span></div><div class="stat"><b id="s-chk">0</b><span>已签到</span></div><div class="stat"><b id="s-rate">0%</b><span>签到率</span></div></div>
<div class="layout"><form id="form" class="card" novalidate><strong>参会报名</strong><input id="f-name" placeholder="姓名" maxlength="20"><input id="f-phone" placeholder="手机号（11 位）" inputmode="numeric" maxlength="11"><input id="f-org" placeholder="所属单位" maxlength="30"><div class="err" id="f-err" role="alert"></div><button class="btn" type="submit">提交报名</button><div id="f-ok"></div></form>
<div class="card" style="display:grid;gap:10px;align-content:start"><strong>现场签到</strong><div class="row"><input id="q" placeholder="输入签到码或姓名" style="flex:3 1 160px"><button class="btn" id="q-btn" type="button" style="flex:1 1 80px">查找</button></div><div id="q-res"><div class="empty">输入签到码或姓名后查找</div></div></div></div>
<div class="card"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px"><strong>参会名单</strong><select id="filter" style="width:auto"><option value="">全部</option><option value="y">已签到</option><option value="n">未签到</option></select></div><div id="list"></div></div>`;
  const js = `var KEY="atoms-lite-event";
var people=JSON.parse(store.get(KEY)||"null")||[{id:uid(),name:"王晓雨",phone:"13800001111",org:"星河科技",code:"3842",checkedIn:true,checkedAt:Date.now()},{id:uid(),name:"陈默",phone:"13900002222",org:"远山设计",code:"5170",checkedIn:false,checkedAt:null}];
function save(){store.set(KEY,JSON.stringify(people))}
function newCode(){var c;do{c=String(Math.floor(1000+Math.random()*9000))}while(people.some(function(p){return p.code===c}));return c}
function row(p){return'<div class="person"><div><strong>'+esc(p.name)+'</strong> <span class="code">'+p.code+'</span><div class="muted" style="font-size:12px">'+esc(p.org)+" · "+p.phone.slice(0,3)+"****"+p.phone.slice(7)+'</div></div><div style="display:flex;gap:6px;align-items:center"><span class="tag '+(p.checkedIn?"y":"n")+'">'+(p.checkedIn?"已签到":"未签到")+'</span><button class="btn '+(p.checkedIn?"ghost ":"")+'sm" data-id="'+p.id+'">'+(p.checkedIn?"撤销":"签到")+"</button></div></div>"}
function search(){var q=$("q").value.trim();if(!q){$("q-res").innerHTML='<div class="empty">输入签到码或姓名后查找</div>';return}var r=people.filter(function(p){return p.code===q||p.name.indexOf(q)>-1});$("q-res").innerHTML=r.length?r.map(row).join(""):'<div class="empty">未找到匹配的参会者</div>'}
function render(){var c=people.filter(function(p){return p.checkedIn}).length;$("s-reg").textContent=people.length;$("s-chk").textContent=c;$("s-rate").textContent=(people.length?Math.round(c/people.length*100):0)+"%";
var f=$("filter").value;var l=people.filter(function(p){return!f||(f==="y")===p.checkedIn});$("list").innerHTML=l.length?l.map(row).join(""):'<div class="empty">暂无参会者</div>';search()}
$("form").addEventListener("submit",function(e){e.preventDefault();var n=$("f-name").value.trim(),ph=$("f-phone").value.trim(),o=$("f-org").value.trim();var err="";
if(!n)err="请填写姓名";else if(!/^1\\d{10}$/.test(ph))err="请输入 11 位有效手机号";else if(!o)err="请填写所属单位";else if(people.some(function(p){return p.phone===ph}))err="该手机号已报名";
$("f-err").textContent=err;$("f-ok").innerHTML="";if(err)return;var p={id:uid(),name:n,phone:ph,org:o,code:newCode(),checkedIn:false,checkedAt:null};people.push(p);save();e.target.reset();
$("f-ok").innerHTML='<div class="ok">报名成功！签到码 <span class="code">'+p.code+"</span></div>";render()});
$("q-btn").addEventListener("click",search);$("q").addEventListener("keydown",function(e){if(e.key==="Enter")search()});$("filter").addEventListener("change",render);
document.body.addEventListener("click",function(e){var b=e.target.closest("[data-id]");if(!b)return;var p=people.find(function(x){return x.id===b.dataset.id});if(!p)return;p.checkedIn=!p.checkedIn;p.checkedAt=p.checkedIn?Date.now():null;save();render()});
render();`;
  return shell(plan, '#c2410c', css, body, js);
}

function pomodoroApp(plan: Plan): string {
  const css = `.timer-card{text-align:center;margin-bottom:14px}
.modes{display:inline-grid;grid-template-columns:1fr 1fr;border:1px solid #cfd4dc;border-radius:6px;overflow:hidden;margin-bottom:12px}
.modes button{border:0;background:#fff;padding:6px 14px;cursor:pointer;font-size:13px}.modes button.on{background:var(--accent);color:#fff;font-weight:600}
.clock{font-family:ui-monospace,Menlo,monospace;font-size:46px;font-weight:700;letter-spacing:.04em;font-variant-numeric:tabular-nums;margin:6px 0 14px}
.ctrls{display:flex;justify-content:center;gap:8px;flex-wrap:wrap}
.item{display:flex;gap:10px;align-items:center;padding:10px 0;border-bottom:1px solid #eef0f3}.item:last-child{border:0}
.item input[type=checkbox]{width:18px;height:18px;min-height:0;accent-color:var(--accent)}.item .body{flex:1;min-width:0}.item.done strong{text-decoration:line-through;color:#8a92a3}`;
  const body = `<div class="stats"><div class="stat"><b id="s-pomo">0</b><span>已完成番茄钟</span></div><div class="stat"><b id="s-mins">0</b><span>总专注分钟</span></div><div class="stat"><b id="s-todo">0</b><span>今日待办</span></div></div>
<div class="card timer-card"><div class="modes" role="group" aria-label="计时模式"><button type="button" data-mode="work" class="on">工作 25 分钟</button><button type="button" data-mode="break">短休 5 分钟</button></div>
<div class="clock" id="clock">25:00</div>
<div class="ctrls"><button class="btn" id="b-toggle" type="button">开始</button><button class="btn ghost" id="b-reset" type="button">重置</button><button class="btn ghost" id="b-finish" type="button">计入完成 +1</button></div></div>
<form id="form" class="card row" style="margin-bottom:14px"><input id="f-title" placeholder="添加今日专注待办" required maxlength="60"><button class="btn" type="submit" style="flex:0 0 96px">添加待办</button></form>
<div class="card"><strong style="display:block;margin-bottom:6px">今日专注清单</strong><div id="list"></div></div>`;
  const js = `var KEY="atoms-lite-pomodoro";var DUR={work:25*60,break:5*60};
var state=JSON.parse(store.get(KEY)||"null")||{pomodoros:0,focusMins:0,todos:[{id:uid(),title:"完成核心功能原型",done:false},{id:uid(),title:"整理今日测试清单",done:false}]};
var mode="work",left=DUR.work,timer=null;
function save(){store.set(KEY,JSON.stringify(state))}
function fmt(s){var m=Math.floor(s/60),r=s%60;return String(m).padStart(2,"0")+":"+String(r).padStart(2,"0")}
function renderTimer(){$("clock").textContent=fmt(left);$("b-toggle").textContent=timer?"暂停":"开始";document.querySelectorAll(".modes button").forEach(function(b){b.classList.toggle("on",b.dataset.mode===mode)})}
function renderStats(){$("s-pomo").textContent=state.pomodoros;$("s-mins").textContent=state.focusMins;$("s-todo").textContent=state.todos.filter(function(t){return!t.done}).length}
function renderList(){$("list").innerHTML=state.todos.length?state.todos.map(function(t){return'<div class="item'+(t.done?" done":"")+'"><input type="checkbox" data-toggle="'+t.id+'"'+(t.done?" checked":"")+' aria-label="标记完成"><div class="body"><strong>'+esc(t.title)+'</strong></div><button class="btn ghost sm" data-del="'+t.id+'">删除</button></div>'}).join(""):'<div class="empty">暂无待办，添加一个专注任务吧</div>'}
function stopTimer(){if(timer){clearInterval(timer);timer=null}}
function switchMode(m){stopTimer();mode=m;left=DUR[m];renderTimer()}
function completeSession(){stopTimer();if(mode==="work"){state.pomodoros+=1;state.focusMins+=25;save();renderStats()}switchMode(mode==="work"?"break":"work")}
document.querySelector(".modes").addEventListener("click",function(e){var b=e.target.closest("button");if(b)switchMode(b.dataset.mode)});
$("b-toggle").addEventListener("click",function(){if(timer){stopTimer();renderTimer();return}timer=setInterval(function(){if(left>1){left-=1;renderTimer()}else{completeSession()}},1000);renderTimer()});
$("b-reset").addEventListener("click",function(){stopTimer();left=DUR[mode];renderTimer()});
$("b-finish").addEventListener("click",function(){if(mode!=="work")mode="work";completeSession()});
$("form").addEventListener("submit",function(e){e.preventDefault();var v=$("f-title").value.trim();if(!v)return;state.todos.unshift({id:uid(),title:v,done:false});save();e.target.reset();renderStats();renderList()});
$("list").addEventListener("click",function(e){var t=e.target;if(t.dataset.toggle){var it=state.todos.find(function(x){return x.id===t.dataset.toggle});if(it)it.done=t.checked}else if(t.dataset.del){state.todos=state.todos.filter(function(x){return x.id!==t.dataset.del})}else return;save();renderStats();renderList()});
renderTimer();renderStats();renderList();`;
  return shell(plan, '#d9480f', css, body, js);
}

function converterApp(plan: Plan): string {
  const css = `.seg{display:inline-grid;grid-template-columns:1fr 1fr;border:1px solid #cfd4dc;border-radius:6px;overflow:hidden;margin-bottom:14px}
.seg button{border:0;background:#fff;padding:7px 18px;cursor:pointer;font-size:13px}.seg button.on{background:var(--accent);color:#fff;font-weight:600}
.grid{display:grid;grid-template-columns:1fr auto 1fr;gap:10px;align-items:end;margin-bottom:12px}
.result-box{background:#f8fafc;border:1px solid #e2e5ea;border-radius:8px;padding:14px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px}
.result-val{font-family:ui-monospace,Menlo,monospace;font-size:24px;font-weight:700;font-variant-numeric:tabular-nums;color:#1d2433}
.formula{font-family:ui-monospace,Menlo,monospace;font-size:12px;color:#5d6678;margin-top:4px}
.err{color:#b23a2f;font-size:12px;min-height:18px;margin-top:6px}
@media(max-width:640px){.grid{grid-template-columns:1fr}}`;
  const body = `<div class="card"><div class="seg" role="group" aria-label="换算类别"><button type="button" data-kind="length" class="on">长度（mm/cm/m/km）</button><button type="button" data-kind="weight">重量（mg/g/kg/t）</button></div>
<div class="grid"><div><label class="muted" style="display:block;font-size:12px;margin-bottom:4px" for="f-amt">输入数值</label><input id="f-amt" type="number" step="any" value="100" placeholder="输入数值"></div>
<button class="btn ghost" id="b-swap" type="button" aria-label="交换单位">⇄</button>
<div class="row"><div><label class="muted" style="display:block;font-size:12px;margin-bottom:4px" for="f-from">原单位</label><select id="f-from"></select></div>
<div><label class="muted" style="display:block;font-size:12px;margin-bottom:4px" for="f-to">目标单位</label><select id="f-to"></select></div></div></div>
<div class="result-box"><div><div class="result-val" id="res-val">1 m</div><div class="formula" id="res-formula">100 cm × 0.01 / 1 = 1 m</div></div>
<div style="display:flex;gap:8px"><button class="btn ghost sm" id="b-copy" type="button">复制结果</button><button class="btn ghost sm" id="b-clear" type="button">一键清空</button></div></div>
<div class="err" id="err" role="alert"></div></div>`;
  const js = `var UNITS={length:[{k:"mm",n:"毫米 (mm)",r:0.001},{k:"cm",n:"厘米 (cm)",r:0.01},{k:"m",n:"米 (m)",r:1},{k:"km",n:"千米 (km)",r:1000}],weight:[{k:"mg",n:"毫克 (mg)",r:0.001},{k:"g",n:"克 (g)",r:1},{k:"kg",n:"千克 (kg)",r:1000},{k:"t",n:"吨 (t)",r:1000000}]};
var kind="length",from="cm",to="m";
function fmtNum(n){return Number(n.toFixed(6)).toString()}
function fillSelects(){var list=UNITS[kind];var opts=list.map(function(u){return'<option value="'+u.k+'">'+u.n+"</option>"}).join("");$("f-from").innerHTML=opts;$("f-to").innerHTML=opts;$("f-from").value=from;$("f-to").value=to}
function calc(){var raw=$("f-amt").value.trim();if(!raw){$("res-val").textContent="—";$("res-formula").textContent="请输入要换算的数值";$("err").textContent="";return}
var num=Number(raw);if(!isFinite(num)){$("err").textContent="请输入有效数字";return}
$("err").textContent="";var list=UNITS[kind];var u1=list.find(function(u){return u.k===from})||list[0];var u2=list.find(function(u){return u.k===to})||list[1];
var val=num*u1.r/u2.r;var text=fmtNum(val)+" "+u2.k;$("res-val").textContent=text;$("res-formula").textContent=fmtNum(num)+" "+u1.k+" × "+u1.r+" / "+u2.r+" = "+text}
document.querySelector(".seg").addEventListener("click",function(e){var b=e.target.closest("button");if(!b)return;kind=b.dataset.kind;from=kind==="length"?"cm":"g";to=kind==="length"?"m":"kg";document.querySelectorAll(".seg button").forEach(function(x){x.classList.toggle("on",x.dataset.kind===kind)});fillSelects();calc()});
$("f-amt").addEventListener("input",calc);
$("f-from").addEventListener("change",function(e){if(e.target.value===to)to=from;from=e.target.value;fillSelects();calc()});
$("f-to").addEventListener("change",function(e){if(e.target.value===from)from=to;to=e.target.value;fillSelects();calc()});
$("b-swap").addEventListener("click",function(){var t=from;from=to;to=t;fillSelects();calc()});
$("b-clear").addEventListener("click",function(){$("f-amt").value="";kind="length";from="cm";to="m";document.querySelectorAll(".seg button").forEach(function(x){x.classList.toggle("on",x.dataset.kind==="length")});fillSelects();calc()});
$("b-copy").addEventListener("click",function(){var txt=$("res-val").textContent;if(!txt||txt==="—")return;if(navigator.clipboard){navigator.clipboard.writeText(txt).then(function(){$("err").style.color="#1d6b45";$("err").textContent="已复制："+txt;setTimeout(function(){$("err").style.color="";$("err").textContent=""},1500)},function(){})}});
fillSelects();calc();`;
  return shell(plan, '#0f766e', css, body, js);
}

function custom(plan: Plan): string {
  const hint = `${plan.title} ${plan.summary} ${plan.features.join(' ')}`;
  if (/番茄|倒计时|计时|pomodoro|专注/i.test(hint)) {
    return pomodoroApp(plan);
  }
  if (/换算|单位|converter|长度|重量/i.test(hint)) {
    return converterApp(plan);
  }
  const css = `.notice{background:#fef3c7;border:1px solid #f59e0b;color:#92400e;border-radius:8px;padding:12px 14px;font-size:13px;margin-bottom:14px}
.feat{display:flex;gap:8px;align-items:flex-start;padding:8px 0;border-bottom:1px solid #eef0f3}.feat:last-child{border:0}
.feat input{width:16px;height:16px;min-height:0;margin-top:3px;accent-color:var(--accent)}
.mono{font-family:ui-monospace,Menlo,monospace;font-size:12px;background:#f8fafc;border:1px solid #e2e5ea;border-radius:6px;padding:10px;white-space:pre-wrap}`;
  const featuresHtml = plan.features
    .map((f, i) => `<label class="feat"><input type="checkbox" data-idx="${i}"><span>${escapeHtml(f)}</span></label>`)
    .join('');
  const modelsHtml = plan.dataModel.map((m) => `<div>• ${escapeHtml(m)}</div>`).join('');
  const body = `<div class="notice"><strong>当前为方案兜底基础骨架：</strong>模型未在时限内完成完整生成，已按锁定规格展示核心结构与数据模型，可点击左侧「按方案重新构建」重试大模型生成。</div>
<div class="card" style="margin-bottom:14px"><strong>功能验收清单（<span id="done-cnt">0</span>/${plan.features.length}）</strong><div id="feats" style="margin-top:6px">${featuresHtml}</div></div>
<div class="card" style="margin-bottom:14px"><strong>锁定数据模型</strong><div class="mono" style="margin-top:8px">${modelsHtml}</div></div>
<div class="card"><strong>沙箱调试笔记</strong><textarea id="note" rows="3" placeholder="记录需要微调的功能点或补充需求..." style="margin:8px 0"></textarea>
<div style="display:flex;gap:8px"><button class="btn sm" id="b-save" type="button">保存笔记</button><button class="btn ghost sm" id="b-reset" type="button">清空</button><span id="msg" class="muted" style="font-size:12px;align-self:center"></span></div></div>`;
  const js = `var KEY="atoms-lite-scaffold";
$("note").value=store.get(KEY)||"";
function updateCnt(){$("done-cnt").textContent=document.querySelectorAll("#feats input:checked").length}
$("feats").addEventListener("change",updateCnt);
$("b-save").addEventListener("click",function(){store.set(KEY,$("note").value);$("msg").textContent="已暂存";setTimeout(function(){$("msg").textContent=""},1200)});
$("b-reset").addEventListener("click",function(){$("note").value="";store.set(KEY,"");document.querySelectorAll("#feats input").forEach(function(c){c.checked=false});updateCnt();$("msg").textContent="已重置"});
updateCnt();`;
  return shell(plan, '#475569', css, body, js);
}

export function renderApp(plan: Plan): string {
  switch (plan.scenario) {
    case 'kanban':
      return kanban(plan);
    case 'ledger':
      return ledger(plan);
    case 'event':
      return eventApp(plan);
    default:
      return custom(plan);
  }
}

/** Fault drill: inserts a head script that touches a missing element, producing a real runtime error. */
export function injectFault(code: string): string {
  const fault = `<script>document.getElementById("app-toolbar").addEventListener("click",function(){});</script>`;
  return code.replace(/<\/head>/i, `${fault}</head>`);
}

let data = null, view = 'dashboard', lang = localStorage.getItem('sp_lang') || 'en', gpsWatch = null, lastGps = null, stream = null;
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const T = {
  en: { dashboard:'Dashboard', sites:'Security Sites', checkpoints:'QR Checkpoints', routes:'Patrol Routes', officers:'Officers', supervisors:'Supervisors', panel:'Officer Panel', attendance:'Attendance', incidents:'Incidents', sos:'SOS Alerts', reports:'Reports', notifications:'Notifications', users:'User Accounts', settings:'Settings', audit:'Audit Log', logout:'Logout', add:'Add', save:'Save', edit:'Edit', deactivate:'Deactivate', search:'Search' },
  si: { dashboard:'ඩෑෂ්බෝඩ්', sites:'ආරක්ෂක ස්ථාන', checkpoints:'QR මුරපොළ', routes:'මුර සංචාර මාර්ග', officers:'නිලධාරීන්', supervisors:'අධීක්ෂකවරු', panel:'නිලධාරී පැනලය', attendance:'පැමිණීම', incidents:'සිදුවීම්', sos:'SOS ඇඟවීම්', reports:'වාර්තා', notifications:'දැනුම්දීම්', users:'පරිශීලක ගිණුම්', settings:'සැකසුම්', audit:'විගණන ලොග්', logout:'ඉවත් වන්න', add:'එකතු කරන්න', save:'සුරකින්න', edit:'සංස්කරණය', deactivate:'අක්‍රිය කරන්න', search:'සොයන්න' }
};
function tr(k){ return (T[lang] && T[lang][k]) || T.en[k] || k; }
async function api(path, method='GET', body){
  const res = await fetch(path, { method, headers:{'Content-Type':'application/json'}, body: body ? JSON.stringify(body) : undefined });
  const j = await res.json().catch(()=>({}));
  if(!res.ok) throw new Error(j.error || 'Request failed');
  return j;
}
function badge(v){ const cls = /Active|Completed|Resolved|Closed|Verified/.test(v||'') ? '' : /Pending|Progress|Acknowledged|Delayed/.test(v||'') ? 'amber' : /Missed|Inactive|SOS/.test(v||'') ? 'red' : 'gray'; return `<span class="badge ${cls}">${esc(v||'')}</span>`; }
function table(headers, rows){ return `<div style="overflow:auto"><table><thead><tr>${headers.map(h=>`<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${headers.length}">No records</td></tr>`}</tbody></table></div>`; }
function siteName(id){ const s=(data.sites||[]).find(x=>x.id===id); return s ? `${s.siteId} - ${s.name}` : ''; }
function officerName(id){ const o=(data.officers||[]).find(x=>x.id===id); return o ? `${o.officerId} - ${o.fullName}` : ''; }
function supervisorName(id){ const s=(data.supervisors||[]).find(x=>x.id===id); return s ? s.name : ''; }
function isSuper(){ return data.user && data.user.role==='Super Admin'; }
function isManager(){ return data.user && (data.user.role==='Super Admin' || data.user.role==='Supervisor'); }
function isOfficer(){ return data.user && data.user.role==='Security Officer'; }
function openModal(html){ $('#modalBody').innerHTML=html; $('#modal').classList.remove('hidden'); }
function closeModal(){ stopCamera(); $('#modal').classList.add('hidden'); }
function setLang(l){ lang=l; localStorage.setItem('sp_lang',l); render(); }
async function boot(){
  const st = await api('/api/status');
  if(st.setupRequired) return setupView(st.settings);
  if(!st.user) return loginView();
  await load();
}
function setupView(settings){
  $('#app').innerHTML = `<div class="auth"><div class="auth-card"><h1>SMART SECURITY PATROL</h1><p class="small">First-time Super Admin setup. Choose your own password.</p><form onsubmit="doSetup(event)"><label>Full Name<input name="name" value="${esc(settings.ownerName)}" required></label><label>Email<input name="email" value="${esc(settings.ownerEmail)}"></label><label>Phone<input name="phone" value="${esc(settings.ownerPhone)}"></label><label>Username<input name="username" required></label><label>Password<input name="password" type="password" required minlength="6"></label><button style="width:100%">Create Super Admin</button></form></div></div>`;
}
async function doSetup(e){ e.preventDefault(); try{ await api('/api/setup','POST',Object.fromEntries(new FormData(e.target).entries())); loginView(); }catch(err){ alert(err.message); } }
function loginView(prefill='', message=''){
  $('#app').innerHTML = `<div class="auth"><div class="auth-card"><h1>SMART SECURITY PATROL</h1><p class="small">Sign in with username and password.</p>${message?`<p class="small">${esc(message)}</p>`:''}<form onsubmit="doLogin(event)"><label>Username<input name="username" value="${esc(prefill)}" required></label><label>Password<input name="password" type="password" required></label><button style="width:100%">Sign In</button></form><button class="secondary" style="width:100%;margin-top:10px" onclick="recoveryView()">Forgot your username or password?</button></div></div>`;
}
function recoveryView(){
  $('#app').innerHTML = `<div class="auth"><div class="auth-card"><h1>SMART SECURITY PATROL</h1><p class="small">Owner recovery. Enter the owner email and phone saved in this system, then choose a new username and password.</p><form onsubmit="doRecover(event)"><label>Owner Email<input name="email" type="email" required></label><label>Owner Phone<input name="phone" required></label><label>New Username<input name="username" required></label><label>New Password<input name="password" type="password" required minlength="8"></label><button style="width:100%">Set New Username & Password</button></form><button class="secondary" style="width:100%;margin-top:10px" onclick="loginView()">Back to Sign In</button></div></div>`;
}
async function doRecover(e){ e.preventDefault(); try{ const r = await api('/api/recover-access','POST',Object.fromEntries(new FormData(e.target).entries())); loginView(r.username, 'New username saved. Sign in with your new password.'); }catch(err){ alert(err.message); } }
async function doLogin(e){ e.preventDefault(); try{ await api('/api/login','POST',Object.fromEntries(new FormData(e.target).entries())); await load(); }catch(err){ alert(err.message); } }
async function logout(){ await api('/api/logout','POST',{}); data=null; loginView(); }
async function load(){ data = await api('/api/data'); if(data.user.mustChangePassword) return changePasswordView(); render(); syncOffline(); }
function changePasswordView(){
  $('#app').innerHTML = `<div class="auth"><div class="auth-card"><h1>Change Password</h1><p class="small">Choose your own password to continue.</p><form onsubmit="doChangePassword(event)"><label>New Password<input name="password" type="password" required minlength="6"></label><button style="width:100%">Save Password</button></form></div></div>`;
}
async function doChangePassword(e){ e.preventDefault(); await api('/api/change-password','POST',Object.fromEntries(new FormData(e.target).entries())); await load(); }
function navItems(){
  const items = [['dashboard',tr('dashboard')],['sites',tr('sites')],['checkpoints',tr('checkpoints')],['routes',tr('routes')],['officers',tr('officers')],['supervisors',tr('supervisors')],['panel',tr('panel')],['attendance',tr('attendance')],['incidents',tr('incidents')],['sos',tr('sos')],['reports',tr('reports')],['notifications',tr('notifications')]];
  if(isSuper()) items.push(['users',tr('users')],['settings',tr('settings')],['audit',tr('audit')]);
  return items;
}
function render(){
  const unread = (data.notifications||[]).filter(n=>!n.read).length;
  $('#app').innerHTML = `<header><div><strong>${esc(data.settings.websiteName||'SMART SECURITY PATROL')}</strong><span>${esc(data.user.name)} · ${esc(data.user.role)}</span></div><div class="head-actions"><select onchange="setLang(this.value)" style="width:auto"><option value="en" ${lang==='en'?'selected':''}>English</option><option value="si" ${lang==='si'?'selected':''}>Sinhala</option></select><span class="small">${navigator.onLine?'Online':'Offline'} · Queue ${offlineQueue().length}</span><button class="secondary" onclick="logout()">${tr('logout')}</button></div></header><div class="layout"><nav>${navItems().map(([k,label])=>`<button class="${view===k?'active':''}" onclick="go('${k}')">${esc(label)}${k==='notifications'&&unread?` (${unread})`:''}</button>`).join('')}</nav><main id="main"></main></div><div class="footer">System Developer: Umayanga Samaravickrama · 0702547276 · kavinduumayanga737@gmail.com</div>`;
  ({dashboard,sites,checkpoints,routes,officers,supervisors,panel,attendance,incidents,sos,reports,notifications,users,settings,audit}[view] || dashboard)();
}
function go(v){ view=v; render(); }
function stats(){
  const activePatrols = data.patrols.filter(p=>p.status==='In Progress');
  const onDuty = data.attendance.filter(a=>!a.clockOut).length;
  const missed = data.patrols.flatMap(p=>p.scans).filter(s=>s.status==='Missed').length;
  return [
    ['Total Security Officers', data.officers.length], ['Active Officers', data.officers.filter(o=>o.status==='Active').length], ['Officers On Duty', onDuty], ['Officers On Patrol', activePatrols.length],
    ['Total Security Sites', data.sites.length], ['Total Checkpoints', data.checkpoints.length], ['Completed Patrols', data.patrols.filter(p=>p.status==='Completed').length], ['Missed Checkpoints', missed],
    ['Pending Incidents', data.incidents.filter(i=>i.status==='Pending').length], ['Emergency Alerts', data.sosAlerts.filter(s=>s.status==='Active').length]
  ];
}
function chartBars(title, rows){
  const max = Math.max(1, ...rows.map(r=>r[1]));
  return `<div class="panel"><h3>${esc(title)}</h3>${rows.map(([label,v])=>`<p class="small">${esc(label)}: ${v}</p><div class="bar"><i style="width:${Math.round(v/max*100)}%"></i></div>`).join('')}</div>`;
}
function dashboard(){
  const gpsRows = data.officers.map(o=>{ const g=data.gpsLogs.find(x=>x.officerId===o.id); const stale = !g || (Date.now()-new Date(g.at).getTime()>120000); return [esc(officerName(o.id)), g?esc(`${g.latitude}, ${g.longitude}`):'No GPS', g?esc(g.at):'', badge(stale?'STALE':'LIVE')]; });
  $('#main').innerHTML = `<div class="cards">${stats().map(([k,v])=>`<div class="card"><span>${esc(k)}</span><b>${v}</b></div>`).join('')}</div>
  <div class="grid">${chartBars('Daily Patrol Statistics', [['Patrols',data.patrols.length],['Completed',data.patrols.filter(p=>p.status==='Completed').length],['In Progress',data.patrols.filter(p=>p.status==='In Progress').length]])}${chartBars('Officer Performance', data.officers.slice(0,8).map(o=>[o.officerId, data.patrols.filter(p=>p.officerId===o.id && p.status==='Completed').length]))}</div>
  <div class="panel"><h3>Officer GPS Status</h3><p class="small">GPS is recorded only during authorized duty. Stale positions are marked STALE.</p>${table(['Officer','Last GPS','Time','Status'], gpsRows)}</div>`;
}
function mapsLinkField(prefix, value){
  return `<label>Google Maps Link (just the link is enough)<input id="${prefix}MapsUrl" name="mapsUrl" value="${esc(value||'')}" oninput="applyMapLink('${prefix}')"></label><p id="${prefix}MapNote" class="small"></p><div class="grid"><label>Latitude (optional override)<input id="${prefix}Lat" name="latitude"></label><label>Longitude (optional override)<input id="${prefix}Lng" name="longitude"></label></div>`;
}
async function applyMapLink(prefix){
  const link = document.getElementById(prefix+'MapsUrl').value.trim();
  const note = document.getElementById(prefix+'MapNote');
  if(!link){ note.textContent=''; return; }
  try{
    const c = await api('/api/resolve-map-link','POST',{mapsUrl:link});
    document.getElementById(prefix+'Lat').value=c.latitude;
    document.getElementById(prefix+'Lng').value=c.longitude;
    note.textContent='Coordinates auto-filled from link.';
  }catch(e){ note.textContent=e.message; }
}
function sites(){
  $('#main').innerHTML = `<div class="panel"><h3>${tr('sites')}</h3>${isManager()?`<button onclick="siteForm()">${tr('add')} Site</button>`:''}${table(['Site','Address','GPS','Supervisor','Status','Actions'], data.sites.map(s=>[`<b>${esc(s.siteId)}</b><br>${esc(s.name)}`, esc(s.address||''), esc(`${s.latitude??''}, ${s.longitude??''}`), esc(supervisorName(s.supervisorId)), badge(s.status), `<div class="actions">${s.mapsUrl?`<a href="${esc(s.mapsUrl)}" target="_blank"><button class="secondary">Google Maps</button></a>`:''}${isManager()?`<button onclick="siteForm('${s.id}')">${tr('edit')}</button><button class="danger" onclick="del('/api/sites/${s.id}')">${tr('deactivate')}</button>`:''}</div>`]))}</div>`;
}
function siteForm(id){
  const s = data.sites.find(x=>x.id===id) || {};
  openModal(`<h3>${id?'Edit':'Add'} Site</h3><form onsubmit="saveSite(event,'${id||''}')"><label>Site Name<input name="name" value="${esc(s.name||'')}" required></label><label>Address<input name="address" value="${esc(s.address||'')}"></label><label>Description<textarea name="description">${esc(s.description||'')}</textarea></label>${mapsLinkField('site', s.mapsUrl)}<label>Supervisor<select name="supervisorId"><option value="">None</option>${data.supervisors.map(x=>`<option value="${x.id}" ${s.supervisorId===x.id?'selected':''}>${esc(x.name)}</option>`).join('')}</select></label><label>Status<select name="status"><option ${s.status==='Active'?'selected':''}>Active</option><option ${s.status==='Inactive'?'selected':''}>Inactive</option></select></label><button>${tr('save')}</button></form>`);
  if(s.latitude!==undefined && s.latitude!==null){ document.getElementById('siteLat').value=s.latitude; document.getElementById('siteLng').value=s.longitude; }
}
async function saveSite(e,id){ e.preventDefault(); const b=Object.fromEntries(new FormData(e.target).entries()); if(!b.latitude) delete b.latitude; if(!b.longitude) delete b.longitude; try{ await api(id?'/api/sites/'+id:'/api/sites', id?'PUT':'POST', b); closeModal(); load(); }catch(err){ alert(err.message); } }
function checkpoints(){
  $('#main').innerHTML = `<div class="panel"><h3>${tr('checkpoints')}</h3>${isManager()?`<button onclick="checkpointForm()">${tr('add')} Checkpoint</button>`:''}${table(['Code','Name','Site','GPS','Status','Actions'], data.checkpoints.map(c=>[esc(c.code), esc(c.name), esc(siteName(c.siteId)), esc(`${c.latitude??''}, ${c.longitude??''}`), badge(c.status), `<div class="actions"><button onclick="codeCard('${c.id}')">Code Card</button>${c.mapsUrl?`<a href="${esc(c.mapsUrl)}" target="_blank"><button class="secondary">Google Maps</button></a>`:''}${isManager()?`<button onclick="checkpointForm('${c.id}')">${tr('edit')}</button><button class="danger" onclick="del('/api/checkpoints/${c.id}')">${tr('deactivate')}</button>`:''}</div>`]))}</div>`;
}
function checkpointForm(id){
  const c = data.checkpoints.find(x=>x.id===id) || {};
  openModal(`<h3>${id?'Edit':'Add'} Checkpoint</h3><form onsubmit="saveCheckpoint(event,'${id||''}')"><label>Name<input name="name" value="${esc(c.name||'')}" required></label><label>Site<select name="siteId" required>${data.sites.map(s=>`<option value="${s.id}" ${c.siteId===s.id?'selected':''}>${esc(siteName(s.id))}</option>`).join('')}</select></label>${id?`<label><input type="checkbox" name="confirmMove" style="width:auto"> Confirm if moving to another site</label>`:''}${mapsLinkField('cp', c.mapsUrl)}<label>Status<select name="status"><option ${c.status==='Active'?'selected':''}>Active</option><option ${c.status==='Inactive'?'selected':''}>Inactive</option></select></label><button>${tr('save')}</button></form>`);
  if(c.latitude!==undefined && c.latitude!==null){ document.getElementById('cpLat').value=c.latitude; document.getElementById('cpLng').value=c.longitude; }
}
async function saveCheckpoint(e,id){ e.preventDefault(); const b=Object.fromEntries(new FormData(e.target).entries()); b.confirmMove = !!b.confirmMove; if(!b.latitude) delete b.latitude; if(!b.longitude) delete b.longitude; try{ await api(id?'/api/checkpoints/'+id:'/api/checkpoints', id?'PUT':'POST', b); closeModal(); load(); }catch(err){ alert(err.message); } }
function codeCard(id){
  const c=data.checkpoints.find(x=>x.id===id); if(!c) return;
  const html=`<div class="code-card"><h3>${esc(data.settings.websiteName)}</h3><div class="code">${esc(c.code)}</div><p>${esc(c.name)}<br>${esc(siteName(c.siteId))}</p><p><b>${esc(c.qrText)}</b></p><p class="small">Scan or enter this code in the Officer Panel.</p></div><div class="actions no-print"><button onclick="window.print()">Print</button><button onclick="downloadCard('${c.id}')">Download</button></div>`;
  openModal(html);
}
function downloadCard(id){ const c=data.checkpoints.find(x=>x.id===id); const blob=new Blob([`<html><body style="font-family:Arial;text-align:center"><h1>${esc(c.code)}</h1><h2>${esc(c.name)}</h2><p>${esc(siteName(c.siteId))}</p><p>${esc(c.qrText)}</p></body></html>`],{type:'text/html'}); const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=c.code+'-card.html'; a.click(); }
function routes(){
  $('#main').innerHTML = `<div class="panel"><h3>${tr('routes')}</h3>${isManager()?`<button onclick="routeForm()">${tr('add')} Route</button>`:''}${table(['Route','Site','Officer','Checkpoints','Schedule','Status','Actions'], data.routes.map(r=>[esc(r.name), esc(siteName(r.siteId)), esc(officerName(r.officerId)), esc(r.checkpointIds.map(id=>(data.checkpoints.find(c=>c.id===id)||{}).code||id).join(', ')), esc(`${r.shift} ${r.startTime||''}-${r.expectedEndTime||''}`), badge(r.status), isManager()?`<div class="actions"><button onclick="routeForm('${r.id}')">${tr('edit')}</button><button class="danger" onclick="del('/api/routes/${r.id}')">${tr('deactivate')}</button></div>`:'']))}</div>`;
}
function routeForm(id){
  const r=data.routes.find(x=>x.id===id)||{};
  openModal(`<h3>${id?'Edit':'Add'} Route</h3><form onsubmit="saveRoute(event,'${id||''}')"><label>Name<input name="name" value="${esc(r.name||'')}" required></label><label>Site<select name="siteId">${data.sites.map(s=>`<option value="${s.id}" ${r.siteId===s.id?'selected':''}>${esc(siteName(s.id))}</option>`).join('')}</select></label><label>Officer<select name="officerId"><option value="">Any officer</option>${data.officers.map(o=>`<option value="${o.id}" ${r.officerId===o.id?'selected':''}>${esc(officerName(o.id))}</option>`).join('')}</select></label><label>Supervisor<select name="supervisorId"><option value="">None</option>${data.supervisors.map(s=>`<option value="${s.id}" ${r.supervisorId===s.id?'selected':''}>${esc(s.name)}</option>`).join('')}</select></label><label>Shift<select name="shift"><option ${r.shift==='Day'?'selected':''}>Day</option><option ${r.shift==='Night'?'selected':''}>Night</option></select></label><div class="grid"><label>Start Time<input name="startTime" type="time" value="${esc(r.startTime||'')}"></label><label>Expected End<input name="expectedEndTime" type="time" value="${esc(r.expectedEndTime||'')}"></label></div><label>Checkpoints in order</label>${data.checkpoints.map(c=>`<label><input type="checkbox" name="checkpointIds" value="${c.id}" style="width:auto" ${(r.checkpointIds||[]).includes(c.id)?'checked':''}> ${esc(c.code)} - ${esc(c.name)} (${esc(siteName(c.siteId))})</label>`).join('')}<button>${tr('save')}</button></form>`);
}
async function saveRoute(e,id){ e.preventDefault(); const fd=new FormData(e.target); const b=Object.fromEntries(fd.entries()); b.checkpointIds=fd.getAll('checkpointIds'); if(!b.officerId) b.officerId=null; if(!b.supervisorId) b.supervisorId=null; try{ await api(id?'/api/routes/'+id:'/api/routes', id?'PUT':'POST', b); closeModal(); load(); }catch(err){ alert(err.message); } }
function officers(){
  $('#main').innerHTML = `<div class="panel"><h3>${tr('officers')}</h3>${isManager()?`<button onclick="officerForm()">${tr('add')} Officer</button>`:''}${table(['Officer','Contact','Site','Supervisor','Status','Actions'], data.officers.map(o=>[`<b>${esc(o.officerId)}</b><br>${esc(o.fullName)}`, esc(`${o.mobile||''} ${o.email||''}`), esc(siteName(o.siteId)), esc(supervisorName(o.supervisorId)), badge(o.status), isManager()?`<div class="actions"><button onclick="officerForm('${o.id}')">${tr('edit')}</button><button class="danger" onclick="del('/api/officers/${o.id}')">${tr('deactivate')}</button></div>`:'']))}</div>`;
}
function officerForm(id){
  const o=data.officers.find(x=>x.id===id)||{};
  openModal(`<h3>${id?'Edit':'Add'} Officer</h3><form onsubmit="saveOfficer(event,'${id||''}')"><label>Full Name<input name="fullName" value="${esc(o.fullName||'')}" required></label><label>NIC<input name="nic" value="${esc(o.nic||'')}"></label><label>Mobile<input name="mobile" value="${esc(o.mobile||'')}"></label><label>Email<input name="email" value="${esc(o.email||'')}"></label><label>Site<select name="siteId"><option value="">None</option>${data.sites.map(s=>`<option value="${s.id}" ${o.siteId===s.id?'selected':''}>${esc(siteName(s.id))}</option>`).join('')}</select></label><label>Supervisor<select name="supervisorId"><option value="">None</option>${data.supervisors.map(s=>`<option value="${s.id}" ${o.supervisorId===s.id?'selected':''}>${esc(s.name)}</option>`).join('')}</select></label>${id?'':`<label><input type="checkbox" name="createLogin" style="width:auto"> Create login</label><label>Username<input name="username"></label><label>Password<input name="password" type="password"></label>`}<button>${tr('save')}</button></form>`);
}
async function saveOfficer(e,id){ e.preventDefault(); const b=Object.fromEntries(new FormData(e.target).entries()); b.createLogin=!!b.createLogin; try{ await api(id?'/api/officers/'+id:'/api/officers', id?'PUT':'POST', b); closeModal(); load(); }catch(err){ alert(err.message); } }
function supervisors(){
  $('#main').innerHTML = `<div class="panel"><h3>${tr('supervisors')}</h3>${isSuper()?`<button onclick="supervisorForm()">${tr('add')} Supervisor</button>`:''}${table(['Name','Contact','Sites','Status','Actions'], data.supervisors.map(s=>[esc(s.name), esc(`${s.mobile||''} ${s.email||''}`), esc((s.siteIds||[]).map(siteName).join(', ')), badge(s.status||'Active'), isSuper()?`<div class="actions"><button onclick="supervisorForm('${s.id}')">${tr('edit')}</button><button class="danger" onclick="del('/api/supervisors/${s.id}')">${tr('deactivate')}</button></div>`:'']))}</div>`;
}
function supervisorForm(id){
  const s=data.supervisors.find(x=>x.id===id)||{};
  openModal(`<h3>${id?'Edit':'Add'} Supervisor</h3><form onsubmit="saveSupervisor(event,'${id||''}')"><label>Name<input name="name" value="${esc(s.name||'')}" required></label><label>Mobile<input name="mobile" value="${esc(s.mobile||'')}"></label><label>Email<input name="email" value="${esc(s.email||'')}"></label><label>Sites</label>${data.sites.map(site=>`<label><input type="checkbox" name="siteIds" value="${site.id}" style="width:auto" ${(s.siteIds||[]).includes(site.id)?'checked':''}> ${esc(siteName(site.id))}</label>`).join('')}${id?'':`<label><input type="checkbox" name="createLogin" style="width:auto"> Create login</label><label>Username<input name="username"></label><label>Password<input name="password" type="password"></label>`}<button>${tr('save')}</button></form>`);
}
async function saveSupervisor(e,id){ e.preventDefault(); const fd=new FormData(e.target); const b=Object.fromEntries(fd.entries()); b.siteIds=fd.getAll('siteIds'); b.createLogin=!!b.createLogin; try{ await api(id?'/api/supervisors/'+id:'/api/supervisors', id?'PUT':'POST', b); closeModal(); load(); }catch(err){ alert(err.message); } }
function myOfficer(){ return data.officers.find(o=>o.id===data.user.officerId); }
function activePatrol(){ return data.patrols.find(p=>p.officerId===data.user.officerId && p.status==='In Progress'); }
function onDuty(){ return data.attendance.some(a=>a.officerId===data.user.officerId && !a.clockOut); }
function panel(){
  if(!isOfficer()){ $('#main').innerHTML = `<div class="panel"><h3>${tr('panel')}</h3><p>Security Officers use this panel after signing in.</p></div>`; return; }
  const o=myOfficer(); const p=activePatrol(); const route=p?data.routes.find(r=>r.id===p.routeId):null;
  $('#main').innerHTML = `<div class="panel"><h3>${esc(o?o.fullName:data.user.name)}</h3><p>Site: ${esc(o?siteName(o.siteId):'')}<br>Supervisor: ${esc(o?supervisorName(o.supervisorId):'')}<br>Duty: ${onDuty()?'On Duty':'Off Duty'}<br>GPS: <span id="gpsStatus">${lastGps?'Ready':'Not captured'}</span><br>Offline queue: ${offlineQueue().length}</p><div class="big-actions">
  <button class="green" onclick="clockIn()">START DUTY</button><button class="secondary" onclick="clockOut()">END DUTY</button>
  <button onclick="startPatrolForm()">START PATROL</button><button onclick="scanForm()">SCAN QR CODE</button>
  <button onclick="go('routes')">VIEW PATROL ROUTE</button><button class="amber" onclick="incidentForm()">REPORT INCIDENT</button>
  <button class="sos" onclick="sendSos()">EMERGENCY SOS</button><button class="danger" onclick="endPatrol()">END PATROL</button></div></div>
  <div class="panel"><h3>Current Patrol</h3>${p?`<p><b>${esc(p.ref)}</b> · ${esc(route?route.name:'')} · ${esc(p.status)}</p>${table(['Checkpoint','Status','Method','Distance','Time'], p.scans.map(s=>[esc(`${s.checkpointCode} ${s.checkpointName}`), badge(s.status), esc(s.manual?'Manual Submit Arrival':s.verified?'GPS Verified':s.method||''), esc(s.distanceM??''), esc(s.serverAt||'')]))}`:'<p>No active patrol.</p>'}</div>
  <div class="panel"><h3>My Patrol History</h3>${table(['Ref','Route','Status','Started','Completed'], data.patrols.filter(x=>x.officerId===data.user.officerId).map(x=>[esc(x.ref), esc((data.routes.find(r=>r.id===x.routeId)||{}).name||''), badge(x.status), esc(x.startedAt), esc(`${x.completedCheckpoints}/${x.scans.length}`)]))}</div>`;
}
function captureGps(){
  return new Promise(resolve=>{
    if(!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(pos=>{ lastGps={latitude:pos.coords.latitude, longitude:pos.coords.longitude, accuracy:pos.coords.accuracy}; const el=$('#gpsStatus'); if(el) el.textContent='Ready'; resolve(lastGps); }, ()=>resolve(null), {enableHighAccuracy:true, timeout:10000});
  });
}
function startGpsWatch(){
  if(gpsWatch || !navigator.geolocation) return;
  gpsWatch = navigator.geolocation.watchPosition(async pos=>{
    lastGps={latitude:pos.coords.latitude, longitude:pos.coords.longitude, accuracy:pos.coords.accuracy};
    if(onDuty()){ try{ await api('/api/gps','POST',{...lastGps, source:'duty'}); }catch{} }
  }, ()=>{}, {enableHighAccuracy:true, maximumAge:30000});
}
async function clockIn(){ const gps=await captureGps(); try{ await api('/api/duty/clock-in','POST',gps||{}); startGpsWatch(); load(); }catch(e){ alert(e.message); } }
async function clockOut(){ try{ await api('/api/duty/clock-out','POST',{}); if(gpsWatch){ navigator.geolocation.clearWatch(gpsWatch); gpsWatch=null; } load(); }catch(e){ alert(e.message); } }
function startPatrolForm(){
  openModal(`<h3>Start Patrol</h3><form onsubmit="startPatrol(event)"><label>Route<select name="routeId">${data.routes.filter(r=>r.status==='Active').map(r=>`<option value="${r.id}">${esc(r.name)} - ${esc(siteName(r.siteId))}</option>`).join('')}</select></label><button>START PATROL</button></form>`);
}
async function startPatrol(e){ e.preventDefault(); try{ await api('/api/patrols/start','POST',Object.fromEntries(new FormData(e.target).entries())); closeModal(); load(); }catch(err){ alert(err.message); } }
async function endPatrol(){ const p=activePatrol(); if(!p) return alert('No active patrol.'); if(!confirm('End patrol? Pending checkpoints will be marked missed.')) return; await api('/api/patrols/'+p.id+'/end','POST',{}); load(); }
function scanForm(){
  const p=activePatrol(); if(!p) return alert('Start a patrol first.');
  openModal(`<h3>Scan Checkpoint</h3><video id="cam" style="width:100%;border-radius:12px" playsinline></video><div class="actions"><button onclick="startCamera()">Start Camera</button><button class="secondary" onclick="stopCamera()">Stop Camera</button></div><form onsubmit="submitScan(event)"><label>Checkpoint Code<input id="scanCode" name="code" required placeholder="CP-0001 or SMARTPATROL:..."></label><label>Method<select name="method"><option value="gps">GPS Verify (within 5 m)</option><option value="manual">Manual Submit Arrival</option></select></label><button>Submit Scan</button></form><p class="small">If offline, scans are queued on this device and synced later.</p>`);
}
async function startCamera(){
  try{
    stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}});
    const v=$('#cam'); v.srcObject=stream; await v.play();
    if('BarcodeDetector' in window){
      const detector = new BarcodeDetector({formats:['qr_code']});
      const tick = async()=>{ if(!stream) return; try{ const codes=await detector.detect(v); if(codes.length){ $('#scanCode').value=codes[0].rawValue; stopCamera(); return; } }catch{} requestAnimationFrame(tick); };
      tick();
    } else alert('Camera QR decoding is not supported in this browser. Enter the code manually.');
  }catch{ alert('Camera permission denied. Enter the code manually.'); }
}
function stopCamera(){ if(stream){ stream.getTracks().forEach(t=>t.stop()); stream=null; } }
function offlineQueue(){ try{ return JSON.parse(localStorage.getItem('sp_offline_scans')||'[]'); }catch{ return []; } }
function setOfflineQueue(q){ localStorage.setItem('sp_offline_scans', JSON.stringify(q)); }
async function submitScan(e){
  e.preventDefault(); const p=activePatrol(); const b=Object.fromEntries(new FormData(e.target).entries()); const gps=await captureGps(); const payload={...b, ...(gps||{}), clientAt:new Date().toISOString()};
  try{ const r=await api('/api/patrols/'+p.id+'/scan','POST',payload); alert(r.scan.manual?'Manual arrival recorded.':'Checkpoint verified.'); closeModal(); load(); }
  catch(err){
    if(!navigator.onLine || /Failed to fetch/.test(err.message)){ const q=offlineQueue(); q.push({patrolId:p.id, payload}); setOfflineQueue(q); alert('Offline: scan queued and will sync later.'); closeModal(); render(); }
    else alert(err.message);
  }
}
async function syncOffline(){
  if(!navigator.onLine || !data || !isOfficer()) return;
  const q=offlineQueue(); if(!q.length) return;
  const rest=[];
  for(const item of q){ try{ await api('/api/patrols/'+item.patrolId+'/scan','POST',item.payload); }catch(e){ if(!/Duplicate scan/.test(e.message)) rest.push(item); } }
  setOfflineQueue(rest); if(rest.length!==q.length) load();
}
window.addEventListener('online', syncOffline);
function incidentForm(){
  openModal(`<h3>Report Incident</h3><form onsubmit="saveIncident(event)"><label>Title<input name="title" required></label><label>Category<select name="category"><option>Suspicious Persons</option><option>Unauthorized Entry</option><option>Theft</option><option>Fire</option><option>Property Damage</option><option>Equipment Failure</option><option>Safety Issues</option><option>Other Incidents</option></select></label><label>Site<select name="siteId">${data.sites.map(s=>`<option value="${s.id}">${esc(siteName(s.id))}</option>`).join('')}</select></label><label>Priority<select name="priority"><option>Low</option><option>Medium</option><option>High</option><option>Critical</option></select></label><label>Description<textarea name="description"></textarea></label><label>Photo<input name="photoFile" type="file" accept="image/*"></label><button>Submit Incident</button></form>`);
}
function imageToDataUrl(file){ return new Promise((resolve,reject)=>{ const r=new FileReader(); r.onload=()=>resolve(r.result); r.onerror=reject; r.readAsDataURL(file); }); }
async function saveIncident(e){ e.preventDefault(); const b=Object.fromEntries(new FormData(e.target).entries()); const f=e.target.photoFile.files[0]; if(f){ b.photoDataUrl=await imageToDataUrl(f); b.photoName=f.name; } delete b.photoFile; const gps=await captureGps(); Object.assign(b,gps||{}); try{ await api('/api/incidents','POST',b); closeModal(); load(); }catch(err){ alert(err.message); } }
async function sendSos(){ if(!confirm('Send emergency SOS now?')) return; const gps=await captureGps(); try{ await api('/api/sos','POST',gps||{}); alert('SOS sent.'); load(); }catch(e){ alert(e.message); } }
function attendance(){
  $('#main').innerHTML = `<div class="panel"><h3>${tr('attendance')}</h3>${table(['Officer','Clock In','Clock Out','Late','Overtime','Status'], data.attendance.map(a=>[esc(officerName(a.officerId)), esc(a.clockIn), esc(a.clockOut||''), esc(a.lateMinutes||0), esc(a.overtimeMinutes||0), badge(a.clockOut?'Clocked Out':'On Duty')]))}</div>`;
}
function incidents(){
  $('#main').innerHTML = `<div class="panel"><h3>${tr('incidents')}</h3><button onclick="incidentForm()">Report Incident</button>${table(['Title','Category','Officer','Site','Priority','Status','Actions'], data.incidents.map(i=>[esc(i.title), esc(i.category), esc(officerName(i.officerId)), esc(siteName(i.siteId)), badge(i.priority), badge(i.status), `<div class="actions"><button onclick="viewIncident('${i.id}')">View</button>${isManager()?`<button onclick="setIncidentStatus('${i.id}','Under Review')">Under Review</button><button class="green" onclick="setIncidentStatus('${i.id}','Resolved')">Resolved</button><button class="secondary" onclick="setIncidentStatus('${i.id}','Closed')">Closed</button>`:''}</div>`]))}</div>`;
}
function viewIncident(id){ const i=data.incidents.find(x=>x.id===id); openModal(`<h3>${esc(i.title)}</h3><p>${esc(i.description||'')}</p><p class="small">${esc(i.createdAt)} · ${esc(i.category)} · ${esc(i.status)}</p>${i.photoDataUrl?`<img class="photo" src="${esc(i.photoDataUrl)}">`:''}`); }
async function setIncidentStatus(id,status){ await api('/api/incidents/'+id,'PUT',{status}); load(); }
function sos(){
  $('#main').innerHTML = `<div class="panel"><h3>${tr('sos')}</h3>${table(['Officer','Site','GPS','Status','Created','Actions'], data.sosAlerts.map(s=>[esc(officerName(s.officerId)), esc(siteName(s.siteId)), esc(`${s.latitude??''}, ${s.longitude??''}`), badge(s.status), esc(s.createdAt), isManager()?`<div class="actions"><button onclick="setSos('${s.id}','Acknowledged')">Acknowledge</button><button class="green" onclick="setSos('${s.id}','Resolved')">Resolve</button></div>`:'']))}</div>`;
}
async function setSos(id,status){ const note=status==='Resolved'?prompt('Resolution note')||'':''; await api('/api/sos/'+id,'PUT',{status,note}); load(); }
async function reports(){
  const period = window._period || 'daily';
  let r = {summary:{}, scans:[], attendance:[], incidents:[]};
  if(isManager()) r = await api('/api/reports?period='+period);
  $('#main').innerHTML = `<div class="panel"><h3>${tr('reports')}</h3><label>Period<select onchange="window._period=this.value;reports()"><option value="daily" ${period==='daily'?'selected':''}>Daily</option><option value="weekly" ${period==='weekly'?'selected':''}>Weekly</option><option value="monthly" ${period==='monthly'?'selected':''}>Monthly</option></select></label><div class="actions no-print"><a href="/api/reports.csv?period=${period}"><button>Export CSV / Excel</button></a><button onclick="window.print()">Print / PDF</button></div><div class="cards">${Object.entries(r.summary).map(([k,v])=>`<div class="card"><span>${esc(k)}</span><b>${v}</b></div>`).join('')}</div>${table(['Checkpoint','Officer','Status','Distance','Time'], (r.scans||[]).map(s=>[esc(s.checkpointName||s.checkpointId), esc(officerName(s.officerId)), badge(s.status), esc(s.distanceM??''), esc(s.serverAt||'')]))}</div>`;
}
function notifications(){
  $('#main').innerHTML = `<div class="panel"><h3>${tr('notifications')}</h3><button onclick="markRead()">Mark All Read</button>${table(['Title','Message','Type','Read','Created'], data.notifications.map(n=>[esc(n.title), esc(n.message), esc(n.type), n.read?'Read':'Unread', esc(n.createdAt)]))}</div>`;
}
async function markRead(){ await api('/api/notifications/read','POST',{}); load(); }
function users(){
  $('#main').innerHTML = `<div class="panel"><h3>${tr('users')}</h3><button onclick="userForm()">Create Account</button>${table(['Username','Name','Role','Active','Actions'], data.users.map(u=>[esc(u.username), esc(u.name), esc(u.role), badge(u.active?'Active':'Inactive'), `<div class="actions"><button onclick="resetPw('${u.id}')">Reset Password</button><button onclick="toggleUser('${u.id}',${!u.active})">${u.active?'Deactivate':'Activate'}</button></div>`]))}</div>`;
}
function userForm(){ openModal(`<h3>Create Account</h3><form onsubmit="saveUser(event)"><label>Name<input name="name"></label><label>Username<input name="username" required></label><label>Password<input name="password" type="password" required></label><label>Role<select name="role"><option>Security Officer</option><option>Supervisor</option><option>Super Admin</option></select></label><label>Officer<select name="officerId"><option value="">None</option>${data.officers.map(o=>`<option value="${o.id}">${esc(officerName(o.id))}</option>`).join('')}</select></label><label>Supervisor<select name="supervisorId"><option value="">None</option>${data.supervisors.map(s=>`<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></label><button>Save</button></form>`); }
async function saveUser(e){ e.preventDefault(); const b=Object.fromEntries(new FormData(e.target).entries()); if(!b.officerId) b.officerId=null; if(!b.supervisorId) b.supervisorId=null; try{ await api('/api/users','POST',b); closeModal(); load(); }catch(err){ alert(err.message); } }
async function resetPw(id){ const pw=prompt('New password'); if(pw){ await api('/api/users/'+id,'PUT',{password:pw}); load(); } }
async function toggleUser(id,active){ await api('/api/users/'+id,'PUT',{active}); load(); }
function settings(){
  const s=data.settings;
  $('#main').innerHTML = `<div class="panel"><h3>${tr('settings')}</h3><form onsubmit="saveSettings(event)"><label>Website Name<input name="websiteName" value="${esc(s.websiteName)}"></label><label>Company<input name="company" value="${esc(s.company||'')}"></label><label>Logo Text<input name="logoText" value="${esc(s.logoText||'SP')}"></label><label>Owner Name<input name="ownerName" value="${esc(s.ownerName)}"></label><label>Owner Email<input name="ownerEmail" value="${esc(s.ownerEmail)}"></label><label>Owner Phone<input name="ownerPhone" value="${esc(s.ownerPhone)}"></label><button>Save Settings</button></form><p class="small">GPS tracking works only with officer permission during authorized duty. Browsers cannot guarantee continuous background tracking when the phone locks or the browser is closed; use a native mobile app later for reliable background tracking.</p></div>`;
}
async function saveSettings(e){ e.preventDefault(); await api('/api/settings','PUT',Object.fromEntries(new FormData(e.target).entries())); load(); }
function audit(){ $('#main').innerHTML = `<div class="panel"><h3>${tr('audit')}</h3>${table(['Time','Actor','Action','Details'], data.audit.map(a=>[esc(a.at), esc(a.actor), esc(a.action), esc(a.details)]))}</div>`; }
async function del(path){ if(confirm('Deactivate this record? Historical records are preserved.')){ await api(path,'DELETE'); load(); } }
boot();

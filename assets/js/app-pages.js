import { requireRole } from './app-auth.js';
import { renderShell } from './app-shell.js';
import { $, esc, dateText, toast, logActivity, statusPill, emptyRow } from './app-utils.js';
import { db, app, firebaseConfig } from './app-firebase.js';
import { renderClientDashboard, renderClientRequests, renderStaffClientRequests } from './client-system.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js';
import { getAuth, createUserWithEmailAndPassword, signOut as secondarySignOut, deleteUser } from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js';
import { collection, doc, addDoc, getDoc, getDocs, updateDoc, deleteDoc, setDoc, query, where, orderBy, limit, onSnapshot, serverTimestamp, runTransaction, writeBatch } from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js';

const auth = getAuth(app);

const ROLE_ACCESS={
 'admin-dashboard':['admin'],'admin-client-requests':['admin'],'admin-stock-monitoring':['admin'],'admin-recent-clients':['admin'],'admin-client-history':['admin'],'admin-inventory':['admin'],'admin-staff':['admin'],'admin-clients':['admin'],'admin-borrowed-items':['admin'],'admin-returns':['admin'],'admin-assignments':['admin'],'admin-leadman-reports':['admin'],'admin-leadman-locations':['admin'],'admin-duty-monitoring':['admin'],'admin-client-communication':['admin'],'admin-office-communication':['admin'],'admin-notifications':['admin'],'admin-activity-logs':['admin'],
 'office-dashboard':['office'],'office-client-requests':['office'],'office-stock-monitoring':['office'],'office-recent-clients':['office'],'office-client-history':['office'],'office-inventory':['office'],'office-clients':['office'],'office-borrowed-items':['office'],'office-returns':['office'],'office-assignments':['office'],'office-leadman-reports':['office'],'office-duty-monitoring':['office'],'office-client-communication':['office'],'office-office-communication':['office'],'office-notifications':['office'],'office-leadman-locations':['office'],
 'leadman-dashboard':['leadman'],'leadman-my-assignments':['leadman'],'leadman-submit-report':['leadman'],'leadman-duty':['leadman'],'leadman-returns':['leadman'],'leadman-my-equipment':['leadman'],'leadman-messages':['leadman'],'leadman-notifications':['leadman'],
 'crew-dashboard':['crew'],'crew-my-assignments':['crew'],'crew-submit-report':['crew'],'crew-duty':['crew'],'crew-messages':['crew'],'crew-notifications':['crew'],
 'client-dashboard':['client'],'client-requests':['client'],'client-profile':['client'],'client-communication':['client'],'client-service-history':['client'],'client-notifications':['client']
};
const TITLES={'requests':'Service Requests','client-requests':'Client Requests','stock-monitoring':'Stock Monitoring','recent-clients':'Recent Clients','client-history':'Client History','dashboard':'Dashboard','inventory':'Inventory','staff':'Staff & Team','clients':'Clients','borrowed-items':'Borrowed Items','returns':'Returns','assignments':'Site Assignments','leadman-reports':'Field Reports','leadman-locations':'Staff Locations','duty-monitoring':'Duty Monitoring','client-communication':'Client Communication','office-communication':'Office Communication','notifications':'Notifications','activity-logs':'Activity Logs','my-assignments':'My Schedule & Sites','submit-report':'Submit Field Report','duty':'Duty & Location','my-equipment':'My Equipment','messages':'Messages','profile':'My Profile','communication':'Communication','service-history':'Service History'};
const C=(name)=>collection(db,name);
async function getRows(name, constraints=[]){const snap=await getDocs(query(C(name),...constraints));return snap.docs.map(d=>({id:d.id,...d.data()}));}
function panel(title,body,actions=''){return `<section class="panel"><div class="panel-head"><h2>${title}</h2>${actions}</div>${body}</section>`;}
function table(headers,rows){return `<div class="table-scroll"><table><thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody id="table-body">${rows||emptyRow(headers.length)}</tbody></table></div>`;}
function stat(label,value,meta=''){return `<article class="stat-card"><span>${label}</span><strong>${value}</strong><small>${meta}</small></article>`;}
function formField(field){const [name,label,type='text',required=true,placeholder='',options=[]]=field;const requiredAttr=required?'required':'';if(type==='select')return `<label>${label}<select name="${name}" ${requiredAttr}>${options.map(([value,text])=>`<option value="${esc(value)}">${esc(text)}</option>`).join('')}</select></label>`;if(type==='textarea')return `<label>${label}<textarea name="${name}" ${requiredAttr} placeholder="${placeholder}"></textarea></label>`;const minAttr=type==='number'?`min="${name==='quantity'?1:0}" step="1"`:'';return `<label>${label}<input name="${name}" type="${type}" ${requiredAttr} ${minAttr} placeholder="${placeholder}"></label>`;}
function formModal(title,fields,submitLabel='Save'){return `<div class="modal-backdrop" id="modal"><form class="modal-card" id="data-form"><div class="panel-head"><h2>${title}</h2><button type="button" class="icon-btn" data-close>×</button></div><div class="form-grid">${fields.map(formField).join('')}</div><div class="modal-actions"><button type="button" class="btn secondary" data-close>Cancel</button><button class="btn primary" type="submit">${submitLabel}</button></div></form></div>`;}
function openModal(html){const host=document.createElement('div');host.innerHTML=html;document.body.append(host.firstElementChild);$('#modal').querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>$('#modal').remove());return $('#data-form');}
function values(form){const result=Object.fromEntries(new FormData(form).entries());for(const key of ['quantity','reorderLevel'])if(result[key]!==undefined)result[key]=Number(result[key]);return result;}
function dataListPage({session,content,title,collectionName,fields,columns,canAdd=true,canEdit=true,canDelete=false,filterFn,extraActions}){
  const role=session.profile.role;
  content.innerHTML=`<div class="section-toolbar"><div><h2>${title}</h2><p class="muted">Manage records and keep operational information up to date.</p></div>${canAdd?'<button class="btn primary" id="add-record">＋ Add record</button>':''}</div>${panel(title,table([...columns.map(c=>c.label),'Actions'],''))}`;
  const body=$('#table-body',content);
  async function refresh(){
    let rows=await getRows(collectionName,[orderBy('updatedAt','desc')]).catch(async()=>getRows(collectionName));
    if(filterFn)rows=filterFn(rows);
    const html=rows.map(row=>`<tr>${columns.map(c=>`<td>${c.render?c.render(row):esc(row[c.key]??'—')}</td>`).join('')}<td class="row-actions">${extraActions?extraActions(row):''}${canEdit?`<button class="text-btn" data-edit="${row.id}">Edit</button>`:''}${canDelete&&role==='admin'?`<button class="text-btn danger" data-delete="${row.id}">Delete</button>`:''}</td></tr>`).join('');
    body.innerHTML=html||emptyRow(columns.length+1);
  }
  if(canAdd)$('#add-record',content).onclick=()=>{
    const f=openModal(formModal(`Add ${title}`,fields));
    f.onsubmit=async e=>{e.preventDefault();const payload=values(f);try{await addDoc(C(collectionName),{...payload,createdAt:serverTimestamp(),updatedAt:serverTimestamp(),createdBy:session.user.uid});await logActivity(session,`Created ${collectionName}`,JSON.stringify(payload));$('#modal').remove();toast('Record added.','success');await refresh();}catch(err){toast(err.message,'error');}};
  };
  body.addEventListener('click',async event=>{
    const edit=event.target.closest('[data-edit]');
    const del=event.target.closest('[data-delete]');
    if(edit){
      try{const row=await getDoc(doc(db,collectionName,edit.dataset.edit));if(!row.exists())return;const current=row.data();const f=openModal(formModal(`Edit ${title}`,fields));for(const [k,v] of Object.entries(current))if(f.elements[k])f.elements[k].value=v??'';f.onsubmit=async e=>{e.preventDefault();try{await updateDoc(doc(db,collectionName,edit.dataset.edit),{...values(f),updatedAt:serverTimestamp()});await logActivity(session,`Updated ${collectionName}`,edit.dataset.edit);$('#modal').remove();toast('Changes saved.','success');await refresh();}catch(err){toast(err.message,'error');}};}catch(err){toast(err.message,'error');}
    }
    if(del){if(!confirm('Permanently delete this record?'))return;try{await deleteDoc(doc(db,collectionName,del.dataset.delete));await logActivity(session,`Deleted ${collectionName}`,del.dataset.delete);toast('Record deleted.','success');await refresh();}catch(err){toast(err.message,'error');}}
  });
  refresh().catch(e=>toast(e.message,'error'));
}

async function dashboard(session,content){
 const role=session.profile.role;
 const base=role==='client'?[['Service Records','serviceHistory'],['My Conversations','conversations']]:role==='leadman'?[['My Assignments','siteAssignments'],['My Reports','leadmanReports'],['Borrow Requests','borrowRecords']]:role==='crew'?[['My Assignments','siteAssignments'],['My Reports','leadmanReports']]:[['Inventory Items','inventory'],['Clients','clients'],['Open Reports','leadmanReports'],['Active Assignments','siteAssignments']];
 const cards=[];
 for(const [label,col] of base){
  try{
   let constraints=[];
   if((role==='leadman'||role==='crew')&&col==='siteAssignments')constraints=role==='leadman'?[where('assignedLeadmanUid','==',session.user.uid)]:[where('assignedCrewUids','array-contains',session.user.uid)];
   if((role==='leadman'||role==='crew')&&col==='leadmanReports')constraints=[where('submittedBy','==',session.user.uid)];
   if(role==='leadman'&&col==='borrowRecords')constraints=[where('borrowedByUid','==',session.user.uid)];
   if(role==='client'&&col==='serviceHistory')constraints=[where('clientUid','==',session.user.uid)];
   if(role==='client'&&col==='conversations')constraints=[where('clientUid','==',session.user.uid)];
   const r=await getRows(col,constraints);cards.push(stat(label,r.length,'Current records'));
  }catch{cards.push(stat(label,'—','Not available'));}
 }
 content.innerHTML=`<div class="welcome-strip"><div><span class="eyebrow">GOOD TO SEE YOU</span><h2>${esc(session.profile.displayName||session.user.email)}</h2><p>Here is the latest overview of your KLEENSURE workspace.</p></div><span class="welcome-stamp">${role.toUpperCase()}</span></div><div class="stats-grid">${cards.join('')}</div>${panel('Quick actions',`<div class="quick-actions">${quickLinks(role)}</div>`)}${panel('Recent activity',`<div id="recent-activity" class="muted">Loading latest activity…</div>`)}`;
 try{const logs=role==='admin'?await getRows('activityLogs',[orderBy('createdAt','desc'),limit(6)]):[];$('#recent-activity',content).innerHTML=logs.length?logs.map(x=>`<div class="activity-line"><b>${esc(x.action)}</b><span>${esc(x.actorName||'User')} · ${dateText(x.createdAt)}</span></div>`).join(''):'No recent activity yet.';}catch{$('#recent-activity',content).textContent='Activity feed is not available yet.';}
}
function quickLinks(role){const links={admin:[['Add inventory','inventory'],['Create staff account','staff'],['Review field reports','leadman-reports'],['View staff locations','leadman-locations']],office:[['Update inventory','inventory'],['Manage clients','clients'],['Review reports','leadman-reports'],['Schedule field team','assignments']],leadman:[['View assignments','my-assignments'],['Submit field report','submit-report'],['Start duty','duty'],['My equipment','my-equipment']],crew:[['View my schedule','my-assignments'],['Submit field report','submit-report'],['Start duty','duty'],['Messages','messages']],client:[['Message KLEENSURE','communication'],['View service history','service-history'],['Update profile','profile']]};return (links[role]||[]).map(([label,page])=>`<a class="quick-link" href="./${role}-${page}.html">${label}<span>→</span></a>`).join('');}

async function inventoryPage(session,content){
 const role=session.profile.role;
 const canManage=['admin','office'].includes(role);
 content.innerHTML=`<div class="section-toolbar"><div><h2>Inventory</h2><p class="muted">Equipment and materials available for field operations. Add a photo so field staff can identify the correct item quickly.</p></div>${canManage?'<button class="btn primary" id="add-inventory">＋ Add inventory item</button>':''}</div>${panel('Equipment & materials',`<div id="inventory-grid" class="inventory-admin-grid"><p class="muted">Loading inventory…</p></div>`)}`;
 async function refresh(){
  const rows=await getRows('inventory').catch(e=>{toast(e.message,'error');return [];});
  rows.sort((a,b)=>String(a.itemName||'').localeCompare(String(b.itemName||'')));
  $('#inventory-grid',content).innerHTML=rows.map(item=>`<article class="inventory-admin-card"><div class="inventory-admin-photo">${item.imageUrl?`<img src="${esc(item.imageUrl)}" alt="${esc(item.itemName)}">`:`<span>${esc((item.itemName||'I').slice(0,1).toUpperCase())}</span>`}</div><div class="inventory-admin-info"><h3>${esc(item.itemName||'Unnamed item')}</h3><div class="inventory-metrics"><span><b>${Number(item.quantity||0)}</b> available</span><span>Reorder at ${Number(item.reorderLevel||0)}</span></div><p>${esc(item.storageLocation||'Storage location not set')} · ${esc(item.condition||'Condition not set')}</p></div><div class="inventory-admin-actions">${canManage?`<button class="text-btn" data-inventory-edit="${item.id}">Edit</button>${role==='admin'?`<button class="text-btn danger" data-inventory-delete="${item.id}">Delete</button>`:''}`:''}</div></article>`).join('')||'<div class="empty-state">No inventory items yet.</div>';
  content.querySelectorAll('[data-inventory-edit]').forEach(b=>b.onclick=()=>openInventoryForm(rows.find(x=>x.id===b.dataset.inventoryEdit)));
  content.querySelectorAll('[data-inventory-delete]').forEach(b=>b.onclick=async()=>{if(!confirm('Delete this inventory item? Existing borrowing records will remain in history.'))return;try{await deleteDoc(doc(db,'inventory',b.dataset.inventoryDelete));toast('Inventory item deleted.','success');refresh();}catch(e){toast(e.message,'error');}});
 }
 function openInventoryForm(item=null){
  const f=openModal(`<div class="modal-backdrop" id="modal"><form class="modal-card" id="data-form"><div class="panel-head"><h2>${item?'Edit inventory item':'Add inventory item'}</h2><button type="button" class="icon-btn" data-close>×</button></div><div class="form-grid"><label>Equipment / material name<input name="itemName" required maxlength="100" value="${esc(item?.itemName||'')}"></label><label>Available quantity<input name="quantity" type="number" min="0" step="1" required value="${Number(item?.quantity||0)}"></label><label>Reorder level<input name="reorderLevel" type="number" min="0" step="1" value="${Number(item?.reorderLevel||0)}"></label><label>Storage location<input name="storageLocation" value="${esc(item?.storageLocation||'')}" placeholder="Warehouse / shelf / room"></label><label>Condition<input name="condition" value="${esc(item?.condition||'Good')}" placeholder="Good"></label><label class="file-field">Equipment / material photo<input name="imageFile" type="file" accept="image/jpeg,image/png,image/webp"><small>JPG, PNG or WebP · maximum 5 MB</small></label></div><div class="inventory-photo-preview">${item?.imageUrl?`<img src="${esc(item.imageUrl)}" alt="Current item photo">`:'<span>No photo selected</span>'}</div><div class="modal-actions"><button type="button" class="btn secondary" data-close>Cancel</button><button class="btn primary" type="submit">${item?'Save changes':'Add item'}</button></div></form></div>`);
  const file=f.elements.imageFile,preview=f.querySelector('.inventory-photo-preview');
  let previewObjectUrl = null;
  file.addEventListener('change',()=>{
   const picked=file.files?.[0];
   if(previewObjectUrl){URL.revokeObjectURL(previewObjectUrl);previewObjectUrl=null;}
   if(!picked){preview.innerHTML=item?.imageUrl?`<img src="${esc(item.imageUrl)}" alt="Current item photo">`:'<span>No photo selected</span>';return;}
   if(!['image/jpeg','image/png','image/webp'].includes(picked.type)){
    file.value='';toast('Choose a JPG, PNG or WebP image.','error');return;
   }
   if(picked.size<=0||picked.size>5*1024*1024){
    file.value='';toast('Image must be greater than 0 bytes and 5 MB or smaller.','error');return;
   }
   previewObjectUrl=URL.createObjectURL(picked);
   preview.innerHTML=`<img src="${previewObjectUrl}" alt="Selected item photo">`;
  });
  f.onsubmit=async e=>{e.preventDefault();const payload={itemName:f.elements.itemName.value.trim(),quantity:Number(f.elements.quantity.value),reorderLevel:Number(f.elements.reorderLevel.value||0),storageLocation:f.elements.storageLocation.value.trim(),condition:f.elements.condition.value.trim()||'Good',updatedAt:serverTimestamp()};
   if(!payload.itemName||!Number.isInteger(payload.quantity)||payload.quantity<0||!Number.isInteger(payload.reorderLevel)||payload.reorderLevel<0){toast('Check the item name and quantities.','error');return;}
   const submitButton=f.querySelector('button[type="submit"]');
   const originalSubmitLabel=submitButton?.textContent||'Save';
   if(submitButton){submitButton.disabled=true;submitButton.textContent='Saving…';}
   try{
    const imageFile=file.files?.[0];
    if(imageFile){
     const uploaded=await uploadInventoryImage(imageFile);
     payload.imageUrl=uploaded.imageUrl;
     payload.imagePublicId=uploaded.publicId;
     payload.imageProvider='cloudinary';
     payload.imageFormat=uploaded.format;
     payload.imageSize=uploaded.size;
     payload.imageName=imageFile.name;
    }
    if(item){
     await updateDoc(doc(db,'inventory',item.id),payload);
     await logActivity(session,'Updated inventory item',payload.itemName);
    }else{
     payload.createdAt=serverTimestamp();
     payload.createdBy=session.user.uid;
     await addDoc(C('inventory'),payload);
     await logActivity(session,'Added inventory item',payload.itemName);
    }
    if(previewObjectUrl){URL.revokeObjectURL(previewObjectUrl);previewObjectUrl=null;}
    $('#modal')?.remove();
    toast(item?'Inventory item updated.':'Inventory item added.','success');
    await refresh();
   }catch(err){
    toast(err.message||'Unable to save inventory item.','error');
   }finally{
    if(submitButton){submitButton.disabled=false;submitButton.textContent=originalSubmitLabel;}
   }
  };
 }
 if(canManage)$('#add-inventory',content).onclick=()=>openInventoryForm();
 await refresh();
}

async function staffPage(session,content){
 const roles=session.profile.role==='admin'?['office','leadman','crew']:[];
 content.innerHTML=`<div class="section-toolbar"><div><h2>Staff accounts</h2><p class="muted">Create Office, Leadman and Crew accounts. Crew members can view schedules and report, but cannot borrow inventory.</p></div><button class="btn primary" id="create-user">＋ Create staff account</button></div>${panel('Registered staff',table(['Name','Email','Role','Status','Created','Actions'],'<tr><td colspan="6" class="empty-cell">Loading staff…</td></tr>'))}`;
 async function refresh(){const users=(await getRows('users')).filter(u=>['office','leadman','crew'].includes(u.role));$('#table-body',content).innerHTML=users.map(u=>`<tr><td>${esc(u.displayName||'—')}</td><td>${esc(u.email||'—')}</td><td>${esc(u.role)}</td><td>${statusPill(u.status||'active')}</td><td>${dateText(u.createdAt)}</td><td><button class="text-btn" data-toggle="${u.id}">${u.status==='disabled'?'Enable':'Disable'}</button></td></tr>`).join('')||emptyRow(6);content.querySelectorAll('[data-toggle]').forEach(b=>b.onclick=async()=>{const u=users.find(x=>x.id===b.dataset.toggle);await updateDoc(doc(db,'users',u.id),{status:u.status==='disabled'?'active':'disabled',updatedAt:serverTimestamp()});toast('Account status updated.','success');refresh();});}
 $('#create-user',content).onclick=()=>{const f=openModal(formModal('Create staff account',[['displayName','Full name'],['email','Email','email'],['password','Temporary password','password'],['role','Staff role','select',true,'',[['office','Office'],['leadman','Leadman'],['crew','Crew']]],['phone','Phone number','text',false]]));f.onsubmit=async e=>{e.preventDefault();const v=values(f);if(!roles.includes(v.role)){toast('Only Office, Leadman or Crew roles can be created here.','error');return;}if(v.password.length<6){toast('Temporary password must be at least 6 characters.','error');return;}let secondaryApp;let secondaryAuth;try{secondaryApp=initializeApp(firebaseConfig,`user-provision-${Date.now()}`);secondaryAuth=getAuth(secondaryApp);const credential=await createUserWithEmailAndPassword(secondaryAuth,v.email,v.password);try{await setDoc(doc(db,'users',credential.user.uid),{displayName:v.displayName,email:v.email,phone:v.phone||'',role:v.role,status:'active',locationConsent:false,createdAt:serverTimestamp(),createdBy:session.user.uid});}catch(profileError){await deleteUser(credential.user);throw profileError;}await secondarySignOut(secondaryAuth);toast('Staff account created successfully.','success');$('#modal').remove();await logActivity(session,'Created staff account',`${v.email} (${v.role})`);refresh();}catch(err){toast(err.message,'error');}finally{if(secondaryApp){try{const {deleteApp}=await import('https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js');await deleteApp(secondaryApp);}catch{}}}};};refresh().catch(e=>toast(e.message,'error'));
}

async function clientsPage(session,content){
 content.innerHTML=`<div class="section-toolbar"><div><h2>Client directory</h2><p class="muted">Clients create and manage their own independent portal accounts. Admin and Office can review client records and manage account access.</p></div></div>${panel('Registered clients',table(['Client / Company','Email','Contact','Status','Registered','Actions'],'<tr><td colspan="6" class="empty-cell">Loading clients…</td></tr>'))}`;
 async function refresh(){const rows=await getRows('users');const clients=rows.filter(x=>x.role==='client');$('#table-body',content).innerHTML=clients.map(c=>`<tr><td>${esc(c.companyName||c.displayName||'—')}</td><td>${esc(c.email||'—')}</td><td>${esc(c.phone||'—')}</td><td>${statusPill(c.status||'active')}</td><td>${dateText(c.createdAt)}</td><td><button class="text-btn" data-client-toggle="${c.id}">${c.status==='disabled'?'Enable':'Disable'}</button></td></tr>`).join('')||emptyRow(6);content.querySelectorAll('[data-client-toggle]').forEach(b=>b.onclick=async()=>{const c=clients.find(x=>x.id===b.dataset.clientToggle);if(!c)return;await updateDoc(doc(db,'users',c.id),{status:c.status==='disabled'?'active':'disabled',updatedAt:serverTimestamp()});toast('Client account status updated.','success');refresh();});}
 refresh().catch(e=>toast(e.message,'error'));
}
async function assignmentsPage(session,content,leadOnly=false){
 const role=session.profile.role;
 const isField=role==='leadman'||role==='crew';
 const [staffRows,rows]=await Promise.all([
  leadOnly?Promise.resolve([]):getRows('users').catch(()=>[]),
  getRows('siteAssignments',leadOnly?(role==='crew'?[where('assignedCrewUids','array-contains',session.user.uid)]:[where('assignedLeadmanUid','==',session.user.uid)]):[]).catch(e=>{toast(e.message,'error');return [];})
 ]);
 const leadmen=staffRows.filter(u=>u.role==='leadman'&&u.status!=='disabled');
 const crew=staffRows.filter(u=>u.role==='crew'&&u.status!=='disabled');
 const cards=rows.map(r=>{
  const crewNames=Array.isArray(r.assignedCrewNames)?r.assignedCrewNames:[];
  const leadName=r.assignedLeadmanName||'Not assigned';
  const schedule=[r.scheduleDate,r.scheduleStart&&r.scheduleEnd?`${r.scheduleStart}–${r.scheduleEnd}`:r.scheduleStart].filter(Boolean).join(' · ')||r.schedule||'Schedule not set';
  return `<details class="site-assignment-card"><summary><span class="site-card-main"><small>${esc(r.clientName||'CLIENT / FACILITY')}</small><b>${esc(r.siteName||'Untitled site')}</b><span>${esc(schedule)}</span></span><span class="site-card-status">${statusPill(r.status||'Assigned')}</span><span class="site-card-open">View site details</span></summary><div class="site-card-body"><div class="site-detail-grid"><div><small>Site address</small><b>${esc(r.address||'Not provided')}</b></div><div><small>Service / cleaning type</small><b>${esc(r.serviceType||'General cleaning')}</b></div><div><small>Client contact</small><b>${esc(r.clientContactName||'—')}</b></div><div><small>Contact number</small><b>${esc(r.clientContactNumber||'—')}</b></div><div><small>Leadman</small><b>${esc(leadName)}</b></div><div><small>Crew members</small><b>${esc(crewNames.join(', ')||'No crew assigned')}</b></div><div><small>Work date</small><b>${esc(r.scheduleDate||'—')}</b></div><div><small>Time</small><b>${esc(r.scheduleStart||'—')}${r.scheduleEnd?` – ${esc(r.scheduleEnd)}`:''}</b></div></div><div class="site-notes-grid"><section><small>Site information</small><p>${esc(r.siteDescription||'No additional site information provided.')}</p></section><section><small>Scope of work</small><p>${esc(r.scopeOfWork||r.instructions||'No specific scope added.')}</p></section><section><small>Access / safety instructions</small><p>${esc(r.accessInstructions||'No additional access instructions.')}</p></section><section><small>Checklist / special notes</small><p>${esc(r.cleaningChecklist||r.notes||'No special notes.')}</p></section></div></div></details>`;
 }).join('');
 content.innerHTML=`<div class="section-toolbar"><div><h2>${leadOnly?'My schedule & assigned sites':'Site assignments & team schedule'}</h2><p class="muted">${leadOnly?'Select a site to reveal the full work brief, schedule, team and access instructions.':'Schedule Leadmen and Crew members together, then keep every site detail in one place.'}</p></div>${!leadOnly?'<button class="btn primary" id="add-assignment">＋ Schedule team / new site</button>':''}</div><div class="assignment-card-grid">${cards||'<div class="empty-state">No assignments are available yet. New schedules from the Office will appear here.</div>'}</div>`;
 if(leadOnly)return;
 $('#add-assignment',content).onclick=()=>{
  const f=openModal(`<div class="modal-backdrop" id="modal"><form class="modal-card" id="data-form"><div class="panel-head"><h2>Create site schedule</h2><button type="button" class="icon-btn" data-close>×</button></div><div class="form-grid"><label>Site / facility name<input name="siteName" required></label><label>Client / company<input name="clientName" required></label><label>Site address<input name="address" required></label><label>Service type<input name="serviceType" placeholder="Deep cleaning, office cleaning…"></label><label>Work date<input type="date" name="scheduleDate" required></label><label>Start time<input type="time" name="scheduleStart" required></label><label>End time<input type="time" name="scheduleEnd"></label><label>Client contact person<input name="clientContactName"></label><label>Client contact number<input name="clientContactNumber" type="tel"></label><label>Site description<textarea name="siteDescription" placeholder="Building, floor, rooms, size or site background"></textarea></label><label>Scope of work<textarea name="scopeOfWork" placeholder="Areas and tasks included in this cleaning assignment"></textarea></label><label>Access / safety instructions<textarea name="accessInstructions" placeholder="Gate pass, keys, PPE, restricted areas, safety reminders"></textarea></label><label>Checklist / special notes<textarea name="cleaningChecklist" placeholder="Special equipment, materials, sequence or reminders"></textarea></label><label>Assign Leadman<select name="assignedLeadmanUid" required><option value="">Select leadman</option>${leadmen.map(u=>`<option value="${u.id}">${esc(u.displayName||u.email)}</option>`).join('')}</select></label></div><div class="crew-picker"><b>Assign Crew members</b><p class="muted small">Choose one or more crew members. They will see this schedule and the assigned Leadman.</p><div class="crew-picker-list">${crew.map(u=>`<label><input type="checkbox" name="assignedCrewUids" value="${u.id}"> <span>${esc(u.displayName||u.email)}</span></label>`).join('')||'<span class="muted small">No active Crew accounts yet.</span>'}</div></div><div class="modal-actions"><button type="button" class="btn secondary" data-close>Cancel</button><button class="btn primary" type="submit">Save schedule</button></div></form></div>`);
  f.onsubmit=async e=>{e.preventDefault();const fd=new FormData(f);const leadUid=String(fd.get('assignedLeadmanUid')||'');const lead=leadmen.find(u=>u.id===leadUid);if(!lead){toast('Select an active Leadman.','error');return;}const crewUids=fd.getAll('assignedCrewUids').map(String);const crewPeople=crew.filter(u=>crewUids.includes(u.id));const scheduleDate=String(fd.get('scheduleDate')||'');const scheduleStart=String(fd.get('scheduleStart')||'');const scheduleEnd=String(fd.get('scheduleEnd')||'');if(scheduleEnd&&scheduleEnd<=scheduleStart){toast('End time must be later than start time.','error');return;}const payload={siteName:String(fd.get('siteName')||'').trim(),clientName:String(fd.get('clientName')||'').trim(),address:String(fd.get('address')||'').trim(),serviceType:String(fd.get('serviceType')||'').trim(),scheduleDate,scheduleStart,scheduleEnd,schedule:`${scheduleDate} · ${scheduleStart}${scheduleEnd?`–${scheduleEnd}`:''}`,clientContactName:String(fd.get('clientContactName')||'').trim(),clientContactNumber:String(fd.get('clientContactNumber')||'').trim(),siteDescription:String(fd.get('siteDescription')||'').trim(),scopeOfWork:String(fd.get('scopeOfWork')||'').trim(),accessInstructions:String(fd.get('accessInstructions')||'').trim(),cleaningChecklist:String(fd.get('cleaningChecklist')||'').trim(),assignedLeadmanUid:leadUid,assignedLeadmanName:lead.displayName||lead.email,assignedCrewUids:crewPeople.map(u=>u.id),assignedCrewNames:crewPeople.map(u=>u.displayName||u.email),status:'Assigned',createdAt:serverTimestamp(),updatedAt:serverTimestamp(),createdBy:session.user.uid};
   try{const ref=await addDoc(C('siteAssignments'),payload);const recipients=[{uid:leadUid,name:payload.assignedLeadmanName},...crewPeople.map(u=>({uid:u.id,name:u.displayName||u.email}))];await Promise.all(recipients.map(person=>addDoc(C('notifications'),{userUid:person.uid,title:'New site schedule',message:`You are scheduled for ${payload.siteName} on ${payload.scheduleDate} at ${payload.scheduleStart}.`,assignmentId:ref.id,read:false,createdAt:serverTimestamp(),createdBy:session.user.uid})));await logActivity(session,'Scheduled site team',`${payload.siteName} — ${recipients.map(x=>x.name).join(', ')}`);$('#modal').remove();toast('Site schedule created and team notified.','success');location.reload();}catch(err){toast(err.message,'error');}
  };
 };
}

async function reportsPage(session,content,leadSubmit=false){
 if(leadSubmit){
  const role=session.profile.role;
  const assigned=await getRows('siteAssignments',role==='crew'?[where('assignedCrewUids','array-contains',session.user.uid)]:[where('assignedLeadmanUid','==',session.user.uid)]).catch(()=>[]);
  const options=assigned.map(a=>`<option value="${a.id}">${esc(a.siteName)} — ${esc(a.scheduleDate||a.schedule||'No date')}</option>`).join('');
  content.innerHTML=`<div class="section-toolbar"><div><h2>Submit a field report</h2><p class="muted">Send completion updates, delays, issues and assistance requests to the Office.</p></div></div>${panel('New field report',`<form id="report-form" class="form-grid"><label>Report type<select name="type" required><option value="Completed">Completed work</option><option value="Has Problem">Problem / incident</option><option value="Delayed">Delayed work</option><option value="Needs Assistance">Needs assistance</option><option value="In Progress">Progress update</option></select></label><label>Assigned site<select name="assignmentId" id="report-assignment"><option value="">General / unassigned site</option>${options}</select></label><label>Site name<input name="siteName" id="report-site-name" required placeholder="Select an assignment or enter a site"></label><label class="wide-field">Details<textarea name="description" required placeholder="Describe the work completed, concern, delay or help needed."></textarea></label><label class="wide-field">Photo proof URL (optional)<input name="photoUrl" type="url" placeholder="https://…"></label><button class="btn primary" type="submit">Submit report</button></form>`)}`;
  $('#report-assignment',content).onchange=e=>{const selected=assigned.find(a=>a.id===e.target.value);if(selected)$('#report-site-name',content).value=selected.siteName||'';};
  $('#report-form',content).onsubmit=async e=>{e.preventDefault();const v=values(e.target);const assignedSite=assigned.find(a=>a.id===v.assignmentId);try{await addDoc(C('leadmanReports'),{type:v.type,siteName:v.siteName.trim(),assignmentId:v.assignmentId||'',description:v.description.trim(),photoUrl:v.photoUrl||'',submittedBy:session.user.uid,submitterRole:role,submitterName:session.profile.displayName||session.user.email,leadmanName:role==='leadman'?(session.profile.displayName||session.user.email):(assignedSite?.assignedLeadmanName||''),status:'Pending review',createdAt:serverTimestamp(),updatedAt:serverTimestamp()});await logActivity(session,'Submitted field report',`${v.type}: ${v.siteName}`);e.target.reset();toast('Report submitted to the Office.','success');}catch(err){toast(err.message,'error');}};
  return;
 }
 const rows=await getRows('leadmanReports',session.profile.role==='leadman'||session.profile.role==='crew'?[where('submittedBy','==',session.user.uid)]:[]);
 content.innerHTML=`<div class="section-toolbar"><div><h2>Field reports</h2><p class="muted">Review completion updates, field problems and requests for assistance.</p></div></div>${panel('Submitted reports',table(['Type','Submitted by','Role','Site','Details','Photo','Status','Submitted','Action'],rows.map(r=>`<tr><td>${esc(r.type)}</td><td>${esc(r.submitterName||r.leadmanName||'—')}</td><td>${esc(r.submitterRole||'leadman')}</td><td>${esc(r.siteName)}</td><td class="wrap-cell">${esc(r.description)}</td><td>${r.photoUrl?`<a class="text-btn" href="${esc(r.photoUrl)}" target="_blank" rel="noopener">Open proof</a>`:'—'}</td><td>${statusPill(r.status)}</td><td>${dateText(r.createdAt)}</td><td>${['admin','office'].includes(session.profile.role)?`<button class="text-btn" data-review="${r.id}" data-status="Reviewed">Review</button><button class="text-btn" data-review="${r.id}" data-status="Resolved">Resolve</button>`:'—'}</td></tr>`).join('')))} `;
 content.querySelectorAll('[data-review]').forEach(b=>b.onclick=async()=>{try{const report=rows.find(x=>x.id===b.dataset.review);await updateDoc(doc(db,'leadmanReports',b.dataset.review),{status:b.dataset.status,reviewedBy:session.user.uid,reviewedAt:serverTimestamp()});await addDoc(C('notifications'),{userUid:report.submittedBy,title:'Field report update',message:`Your report for ${report.siteName||'your assigned site'} is marked ${b.dataset.status}.`,read:false,createdAt:serverTimestamp(),createdBy:session.user.uid});toast(`Report marked ${b.dataset.status.toLowerCase()}.`,'success');location.reload();}catch(e){toast(e.message,'error');}});
}

async function borrowPage(session,content,returnMode=false,myOnly=false){
 const role=session.profile.role;
 const isLeadman=role==='leadman';
 const canManage=['admin','office'].includes(role);
 const coll=returnMode?'returnRecords':'borrowRecords';
 if(!returnMode&&myOnly){
  const [inventory,history]=await Promise.all([getRows('inventory'),getRows('borrowRecords',[where('borrowedByUid','==',session.user.uid)])]);
  const selected=new Map();
  content.innerHTML=`<div class="section-toolbar"><div><h2>My equipment</h2><p class="muted">Select equipment or materials, enter quantities only, and submit one request. No site details needed.</p></div></div><div id="equipment-catalog" class="equipment-card-grid">${inventory.map(item=>`<article class="equipment-select-card" data-item="${item.id}"><div class="equipment-photo">${item.imageUrl?`<img src="${esc(item.imageUrl)}" alt="${esc(item.itemName)}">`:`<span>${esc((item.itemName||'E').slice(0,1).toUpperCase())}</span>`}</div><div class="equipment-select-info"><h3>${esc(item.itemName)}</h3><p>${Number(item.quantity||0)} available</p><label>Quantity<input type="number" min="1" max="${Math.max(0,Number(item.quantity||0))}" step="1" value="1" data-qty="${item.id}" ${Number(item.quantity||0)<=0?'disabled':''}></label><button class="btn secondary" type="button" data-add-item="${item.id}" ${Number(item.quantity||0)<=0?'disabled':''}>Add to request</button></div></article>`).join('')||'<div class="empty-state">No equipment or materials are listed in inventory yet.</div>'}</div>${panel('Selected items',`<div id="borrow-selection" class="selection-summary"><p class="muted">No items selected yet.</p></div><button class="btn primary" id="submit-borrow" disabled>Submit selected request</button>`)}${panel('My request history',table(['Item','Quantity','Status','Requested','Decision'],history.sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0)).map(r=>`<tr><td>${esc(r.itemName)}</td><td>${Number(r.quantity||0)}</td><td>${statusPill(r.status)}</td><td>${dateText(r.createdAt)}</td><td>${dateText(r.reviewedAt)}</td></tr>`).join('')))} `;
  const drawSelection=()=>{const list=[...selected.values()];$('#borrow-selection',content).innerHTML=list.length?`<div class="selected-items">${list.map(x=>`<div><b>${esc(x.itemName)}</b><span>${x.quantity} requested</span></div>`).join('')}</div>`:'<p class="muted">No items selected yet.</p>';$('#submit-borrow',content).disabled=!list.length;};
  content.querySelectorAll('[data-add-item]').forEach(b=>b.onclick=()=>{const item=inventory.find(x=>x.id===b.dataset.addItem);const qty=Number(content.querySelector(`[data-qty="${item.id}"]`)?.value||0);if(!Number.isInteger(qty)||qty<1||qty>Number(item.quantity||0)){toast('Enter a quantity within the available stock.','error');return;}selected.set(item.id,{itemId:item.id,itemName:item.itemName,quantity:qty,imageUrl:item.imageUrl||''});drawSelection();toast(`${item.itemName} added to your request.`,'success');});
  $('#submit-borrow',content).onclick=async()=>{const items=[...selected.values()];if(!items.length)return;try{const batch=writeBatch(db);const requestGroupId=doc(C('borrowRecords')).id;for(const item of items){const ref=doc(C('borrowRecords'));batch.set(ref,{...item,requestGroupId,borrowedByUid:session.user.uid,borrowerName:session.profile.displayName||session.user.email,borrowerRole:role,status:'Requested',createdAt:serverTimestamp(),updatedAt:serverTimestamp()});}await batch.commit();await logActivity(session,'Requested equipment',items.map(x=>`${x.itemName} × ${x.quantity}`).join(', '));toast('Equipment request submitted to the Office.','success');location.reload();}catch(e){toast(e.message,'error');}};
  return;
 }
 if(returnMode&&myOnly){
  const [borrowed,returns]=await Promise.all([getRows('borrowRecords',[where('borrowedByUid','==',session.user.uid)]),getRows('returnRecords',[where('returnedByUid','==',session.user.uid)])]);
  const outstanding=borrowed.filter(b=>['Approved','Partially returned'].includes(b.status)&&Number(b.quantity||0)-Number(b.returnedQuantity||0)>0);
  const selected=new Map();
  content.innerHTML=`<div class="section-toolbar"><div><h2>Request return</h2><p class="muted">Only equipment issued to your account is shown. Select the items and quantities you are returning.</p></div></div><div class="equipment-card-grid">${outstanding.map(b=>{const remaining=Number(b.quantity||0)-Number(b.returnedQuantity||0);return `<article class="equipment-select-card" data-borrow="${b.id}"><div class="equipment-photo">${b.imageUrl?`<img src="${esc(b.imageUrl)}" alt="${esc(b.itemName)}">`:`<span>${esc((b.itemName||'E').slice(0,1).toUpperCase())}</span>`}</div><div class="equipment-select-info"><h3>${esc(b.itemName)}</h3><p>${remaining} unreturned · ${Number(b.quantity||0)} originally issued</p><label>Return quantity<input type="number" min="1" max="${remaining}" step="1" value="${remaining}" data-return-qty="${b.id}"></label><button class="btn secondary" type="button" data-add-return="${b.id}">Add to return</button></div></article>`;}).join('')||'<div class="empty-state">You have no approved equipment awaiting return.</div>'}</div>${panel('Selected returns',`<div id="return-selection" class="selection-summary"><p class="muted">No items selected yet.</p></div><button class="btn primary" id="submit-return" disabled>Submit return request</button>`)}${panel('My return history',table(['Item','Quantity','Status','Requested','Decision'],returns.sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0)).map(r=>`<tr><td>${esc(r.itemName)}</td><td>${Number(r.quantity||0)}</td><td>${statusPill(r.status)}</td><td>${dateText(r.createdAt)}</td><td>${dateText(r.reviewedAt)}</td></tr>`).join('')))} `;
  const draw=()=>{const list=[...selected.values()];$('#return-selection',content).innerHTML=list.length?`<div class="selected-items">${list.map(x=>`<div><b>${esc(x.itemName)}</b><span>${x.quantity} to return</span></div>`).join('')}</div>`:'<p class="muted">No items selected yet.</p>';$('#submit-return',content).disabled=!list.length;};
  content.querySelectorAll('[data-add-return]').forEach(b=>b.onclick=()=>{const record=outstanding.find(x=>x.id===b.dataset.addReturn);const available=Number(record.quantity||0)-Number(record.returnedQuantity||0);const qty=Number(content.querySelector(`[data-return-qty="${record.id}"]`)?.value||0);if(!Number.isInteger(qty)||qty<1||qty>available){toast('Return quantity exceeds the unreturned quantity.','error');return;}selected.set(record.id,{borrowRecordId:record.id,inventoryId:record.inventoryId||'',itemName:record.itemName,quantity:qty,imageUrl:record.imageUrl||''});draw();});
  $('#submit-return',content).onclick=async()=>{const items=[...selected.values()];if(!items.length)return;try{const batch=writeBatch(db);const requestGroupId=doc(C('returnRecords')).id;for(const item of items){const ref=doc(C('returnRecords'));batch.set(ref,{...item,requestGroupId,returnedByUid:session.user.uid,returnedByName:session.profile.displayName||session.user.email,condition:'Good',status:'Pending',createdAt:serverTimestamp(),updatedAt:serverTimestamp()});}await batch.commit();await logActivity(session,'Submitted equipment returns',items.map(x=>`${x.itemName} × ${x.quantity}`).join(', '));toast('Return request submitted.','success');location.reload();}catch(e){toast(e.message,'error');}};
  return;
 }
 const rows=await getRows(coll,canManage?[]:[where(returnMode?'returnedByUid':'borrowedByUid','==',session.user.uid)]).catch(e=>{toast(e.message,'error');return [];});
 if(!canManage){
  const headers=returnMode?['Item','Quantity','Status','Requested','Decision']:['Item','Quantity','Status','Requested','Decision'];
  const body=rows.sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0)).map(r=>`<tr><td>${esc(r.itemName)}</td><td>${Number(r.quantity||0)}</td><td>${statusPill(r.status)}</td><td>${dateText(r.createdAt)}</td><td>${dateText(r.reviewedAt)}</td></tr>`).join('');
  content.innerHTML=`<div class="section-toolbar"><div><h2>${returnMode?'My return history':'My borrow requests'}</h2></div></div>${panel('Request history',table(headers,body))}`;
  return;
 }

 // Group each submission by its shared requestGroupId. Older records without
 // that field are grouped by requester and Firestore creation second.
 const grouped=new Map();
 for(const record of rows){
  const uid=returnMode?(record.returnedByUid||'unknown'):(record.borrowedByUid||'unknown');
  const seconds=record.createdAt?.seconds||0;
  const groupKey=record.requestGroupId?`${uid}__${record.requestGroupId}`:`legacy__${uid}__${seconds}`;
  if(!grouped.has(groupKey))grouped.set(groupKey,{key:groupKey,uid,name:returnMode?(record.returnedByName||'Unknown staff'):(record.borrowerName||'Unknown staff'),role:record.borrowerRole||'Leadman',createdAt:record.createdAt,records:[]});
  grouped.get(groupKey).records.push(record);
 }
 const groups=[...grouped.values()].sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));
 const pendingGroups=groups.filter(g=>g.records.some(r=>r.status===(returnMode?'Pending':'Requested')));
 const historyRows=groups.filter(g=>!g.records.some(r=>r.status===(returnMode?'Pending':'Requested')));
 const groupMarkup=pendingGroups.map((g,index)=>{
  const pending=g.records.filter(r=>r.status===(returnMode?'Pending':'Requested'));
  const itemSummary=g.records.map(r=>`${esc(r.itemName)} × ${Number(r.quantity||0)}`).join(' · ');
  const groupKey=esc(g.key);
  const title=esc(g.name);
  return `<article class="panel" style="margin-bottom:14px"><div class="panel-heading" style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap"><div><h3 style="margin:0">${title}</h3><p class="muted" style="margin:5px 0 0">${g.records.length} item${g.records.length===1?'':'s'} · ${dateText(g.createdAt)}</p></div><span class="status-pill status-pending">${pending.length} pending</span></div><details style="margin-top:12px"><summary style="cursor:pointer;font-weight:600;padding:10px 0">Tap to reveal ${returnMode?'returned':'requested'} items</summary><div class="table-wrap"><table><thead><tr><th>Item</th><th>Quantity</th><th>Status</th></tr></thead><tbody>${g.records.map(r=>`<tr><td>${esc(r.itemName)}</td><td>${Number(r.quantity||0)}</td><td>${statusPill(r.status)}</td></tr>`).join('')}</tbody></table></div></details><div style="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:14px"><button class="btn secondary" data-bulk-deny="${groupKey}">Decline ${returnMode?'all returns':'all'}</button><button class="btn primary" data-bulk-approve="${groupKey}">${returnMode?'Accept all returns':'Approve all'}</button></div></article>`;
 }).join('')||'<div class="empty-state">No pending requests.</div>';
 const historyMarkup=historyRows.length?`<details class="panel" style="margin-top:16px"><summary style="cursor:pointer;font-weight:600">Processed request history (${historyRows.length})</summary><div class="table-wrap"><table><thead><tr><th>Staff</th><th>Items</th><th>Statuses</th><th>Requested</th></tr></thead><tbody>${historyRows.map(g=>`<tr><td>${esc(g.name)}</td><td>${g.records.map(r=>`${esc(r.itemName)} × ${Number(r.quantity||0)}`).join('<br>')}</td><td>${g.records.map(r=>statusPill(r.status)).join(' ')}</td><td>${dateText(g.createdAt)}</td></tr>`).join('')}</tbody></table></div></details>`:'';
 content.innerHTML=`<div class="section-toolbar"><div><h2>${returnMode?'Return requests':'Borrowed items'}</h2><p class="muted">${returnMode?'Review grouped return requests from each Leadman.':'Review grouped equipment and material requests from each Leadman.'}</p></div></div><section><h3 style="margin:0 0 14px">${returnMode?'Pending return groups':'Pending borrow groups'}</h3>${groupMarkup}</section>${historyMarkup}`;

 content.querySelectorAll('[data-bulk-deny]').forEach(button=>button.onclick=async()=>{
  const group=grouped.get(button.dataset.bulkDeny);if(!group)return;
  const pending=group.records.filter(r=>r.status===(returnMode?'Pending':'Requested'));if(!pending.length)return;
  if(!confirm(`Decline ${pending.length} ${returnMode?'return':'borrow'} item request(s) from ${group.name}?`))return;
  try{
   const batch=writeBatch(db);const collectionName=returnMode?'returnRecords':'borrowRecords';
   for(const record of pending)batch.update(doc(db,collectionName,record.id),{status:'Declined',reviewedBy:session.user.uid,reviewedAt:serverTimestamp(),updatedAt:serverTimestamp()});
   await batch.commit();
   await addDoc(C('notifications'),{userUid:group.uid,title:returnMode?'Equipment return update':'Equipment request update',message:`Your ${returnMode?'return':'borrow'} request group (${pending.length} item${pending.length===1?'':'s'}) was declined.`,read:false,createdAt:serverTimestamp(),createdBy:session.user.uid});
   toast('Request group declined.','success');location.reload();
  }catch(e){toast(e.message,'error');}
 });

 content.querySelectorAll('[data-bulk-approve]').forEach(button=>button.onclick=async()=>{
  const group=grouped.get(button.dataset.bulkApprove);if(!group)return;
  const pending=group.records.filter(r=>r.status===(returnMode?'Pending':'Requested'));if(!pending.length)return;
  if(!confirm(`${returnMode?'Accept':'Approve'} all ${pending.length} ${returnMode?'return':'borrow'} item(s) from ${group.name}?`))return;
  try{
   const collectionName=returnMode?'returnRecords':'borrowRecords';
   const inventoryRefs=new Map();
   for(const record of pending){
    let ref=(returnMode?record.inventoryId:record.itemId)?doc(db,'inventory',returnMode?record.inventoryId:record.itemId):null;
    if(!ref){
     const matches=await getDocs(query(C('inventory'),where('itemName','==',record.itemName)));
     if(matches.size!==1)throw new Error(`Could not uniquely identify inventory item: ${record.itemName}`);
     ref=matches.docs[0].ref;
    }
    inventoryRefs.set(record.id,ref);
   }
   await runTransaction(db,async tx=>{
    const snapshots=new Map();
    // Complete all reads before any writes.
    for(const record of pending){
     const recordRef=doc(db,collectionName,record.id);
     const inventoryRef=inventoryRefs.get(record.id);
     const recordSnap=await tx.get(recordRef);
     const inventorySnap=await tx.get(inventoryRef);
     let borrowRef=null,borrowSnap=null;
     if(returnMode&&record.borrowRecordId){borrowRef=doc(db,'borrowRecords',record.borrowRecordId);borrowSnap=await tx.get(borrowRef);}
     snapshots.set(record.id,{recordRef,recordSnap,inventoryRef,inventorySnap,borrowRef,borrowSnap});
    }
    const stockChanges=new Map();
    for(const record of pending){
     const x=snapshots.get(record.id);
     if(!x.recordSnap.exists()||x.recordSnap.data().status!==(returnMode?'Pending':'Requested'))throw new Error('One or more items have already been processed. Refresh and try again.');
     if(!x.inventorySnap.exists())throw new Error(`Inventory item no longer exists: ${record.itemName}`);
     const qty=Number(x.recordSnap.data().quantity);
     if(!Number.isInteger(qty)||qty<1)throw new Error(`Invalid quantity for ${record.itemName}`);
     if(returnMode){
      if(x.borrowRef){
       if(!x.borrowSnap?.exists())throw new Error(`Original borrowing record not found for ${record.itemName}`);
       const borrowed=x.borrowSnap.data();
       const outstanding=Number(borrowed.quantity||0)-Number(borrowed.returnedQuantity||0);
       if(qty>outstanding)throw new Error(`Return quantity exceeds outstanding quantity for ${record.itemName}`);
       const totalReturned=Number(borrowed.returnedQuantity||0)+qty;
       tx.update(x.borrowRef,{returnedQuantity:totalReturned,status:totalReturned>=Number(borrowed.quantity||0)?'Returned':'Partially returned',updatedAt:serverTimestamp()});
      }
      const condition=String(x.recordSnap.data().condition||'Good').toLowerCase();
      if(!/(damaged|missing|broken|unusable)/.test(condition)){
       const key=x.inventoryRef.path;const current=stockChanges.has(key)?stockChanges.get(key):Number(x.inventorySnap.data().quantity||0);
       stockChanges.set(key,{ref:x.inventoryRef,quantity:current+qty});
      }
      tx.update(x.recordRef,{status:'Accepted',reviewedBy:session.user.uid,reviewedAt:serverTimestamp(),updatedAt:serverTimestamp()});
     }else{
      const key=x.inventoryRef.path;const current=stockChanges.has(key)?stockChanges.get(key):Number(x.inventorySnap.data().quantity||0);
      if(current<qty)throw new Error(`Not enough stock for ${record.itemName}. Available: ${current}, requested: ${qty}`);
      stockChanges.set(key,{ref:x.inventoryRef,quantity:current-qty});
      tx.update(x.recordRef,{status:'Approved',inventoryId:x.inventoryRef.id,reviewedBy:session.user.uid,reviewedAt:serverTimestamp(),updatedAt:serverTimestamp()});
     }
    }
    for(const change of stockChanges.values())tx.update(change.ref,{quantity:change.quantity,updatedAt:serverTimestamp()});
   });
   await addDoc(C('notifications'),{userUid:group.uid,title:returnMode?'Equipment returns accepted':'Equipment requests approved',message:`All ${pending.length} item(s) in your ${returnMode?'return':'borrow'} request group were ${returnMode?'accepted':'approved'}.`,read:false,createdAt:serverTimestamp(),createdBy:session.user.uid});
   toast(returnMode?'All returns accepted and inventory updated.':'All requests approved and inventory updated.','success');location.reload();
  }catch(e){toast(e.message,'error');}
 });

}

async function dutyPage(session,content){
 const uid=session.user.uid;const role=session.profile.role;let active=null;
 try{let found=await getRows('dutyRecords',[where('staffUid','==',uid),where('status','==','On duty')]);if(!found.length&&role==='leadman')found=await getRows('dutyRecords',[where('leadmanUid','==',uid),where('status','==','On duty')]);active=found[0]||null;}catch{}
 let savedConsent=session.profile.locationConsent===true;
 content.innerHTML=`<div class="section-toolbar"><div><h2>Duty & location</h2><p class="muted">Check in when your shift begins. Saved location consent is remembered for future shifts and used only while on duty.</p></div>${statusPill(active?'On duty':'Off duty')}</div><section class="panel"><h2>Duty status</h2><div class="duty-status"><div><strong>${active?'You are currently on duty':'You are currently off duty'}</strong><p class="muted">${active?`Checked in ${dateText(active.checkInAt)} · ${esc(active.siteName||'See My Schedule & Sites for your assignment')}`:'Check in when your assigned shift begins.'}</p></div><button class="btn ${active?'danger-btn':'primary'}" id="duty-toggle">${active?'Check out':'Check in'}</button></div></section>${panel('Remembered location permission',`<p class="muted">When you allow location access, KLEENSURE remembers your in-app consent. Location is shared with authorized Admin and Office users only during active duty, while this page is open. Your browser can still revoke location permission at any time.</p><label class="checkbox-row"><input type="checkbox" id="remember-location" ${savedConsent?'checked':''}> Remember my location permission until I remove it</label><p id="location-message" class="muted small">${savedConsent?'Permission saved. Location sharing starts automatically when you are on duty.':'Location permission has not been saved.'}</p><button class="btn secondary" id="forget-location" ${savedConsent?'':'disabled'}>Remove saved permission</button>`)}`;
 const msg=$('#location-message',content);
 function stopWatch(){if(window.__kleensureWatch!==undefined&&navigator.geolocation){navigator.geolocation.clearWatch(window.__kleensureWatch);delete window.__kleensureWatch;}}
 function startWatch(){if(!active||!savedConsent||!navigator.geolocation||window.__kleensureWatch!==undefined)return;msg.textContent='Sharing location during your active shift…';window.__kleensureWatch=navigator.geolocation.watchPosition(async p=>{try{await setDoc(doc(db,'leadmanLocations',uid),{staffUid:uid,staffRole:role,staffName:session.profile.displayName||session.user.email,leadmanUid:uid,leadmanName:session.profile.displayName||session.user.email,latitude:p.coords.latitude,longitude:p.coords.longitude,accuracy:p.coords.accuracy,isOnDuty:true,consent:true,updatedAt:serverTimestamp()},{merge:true});msg.textContent=`Location shared during duty · accuracy ±${Math.round(p.coords.accuracy)} m · ${new Date().toLocaleTimeString()}`;}catch(e){msg.textContent=e.message;}},err=>{msg.textContent=err.code===1?'Browser location permission was denied. Allow location for this site in browser settings.':err.message;stopWatch();},{enableHighAccuracy:true,maximumAge:10000,timeout:15000});}
 if(active&&savedConsent)startWatch();
 $('#duty-toggle',content).onclick=async()=>{try{if(active){stopWatch();await updateDoc(doc(db,'dutyRecords',active.id),{status:'Off duty',checkOutAt:serverTimestamp()});await setDoc(doc(db,'leadmanLocations',uid),{staffUid:uid,staffRole:role,staffName:session.profile.displayName||session.user.email,leadmanUid:uid,leadmanName:session.profile.displayName||session.user.email,isOnDuty:false,consent:savedConsent,latitude:null,longitude:null,accuracy:null,updatedAt:serverTimestamp()},{merge:true});toast('Duty ended. Location sharing stopped.','success');}else{await addDoc(C('dutyRecords'),{staffUid:uid,staffRole:role,staffName:session.profile.displayName||session.user.email,leadmanUid:uid,leadmanName:session.profile.displayName||session.user.email,status:'On duty',checkInAt:serverTimestamp(),createdAt:serverTimestamp()});toast('Duty started.','success');}location.reload();}catch(e){toast(e.message,'error');}};
 $('#remember-location',content).onchange=async e=>{if(e.target.checked){if(!navigator.geolocation){e.target.checked=false;msg.textContent='Geolocation is not supported by this browser.';return;}msg.textContent='Requesting browser location permission…';navigator.geolocation.getCurrentPosition(async()=>{try{await updateDoc(doc(db,'users',uid),{locationConsent:true,locationConsentAt:serverTimestamp(),updatedAt:serverTimestamp()});savedConsent=true;$('#forget-location',content).disabled=false;msg.textContent='Permission saved. It will be used during active duty only.';if(active)startWatch();}catch(err){e.target.checked=false;msg.textContent=err.message;}},err=>{e.target.checked=false;msg.textContent=err.code===1?'Location permission was denied in your browser.':'Unable to read your location: '+err.message;},{enableHighAccuracy:true,maximumAge:0,timeout:15000});}else{stopWatch();savedConsent=false;try{await updateDoc(doc(db,'users',uid),{locationConsent:false,updatedAt:serverTimestamp()});await setDoc(doc(db,'leadmanLocations',uid),{staffUid:uid,staffRole:role,staffName:session.profile.displayName||session.user.email,leadmanUid:uid,leadmanName:session.profile.displayName||session.user.email,consent:false,latitude:null,longitude:null,updatedAt:serverTimestamp()},{merge:true});$('#forget-location',content).disabled=true;msg.textContent='Saved location permission removed from KLEENSURE. You can allow it again later.';}catch(err){msg.textContent=err.message;}}};
 $('#forget-location',content).onclick=async()=>{stopWatch();savedConsent=false;$('#remember-location',content).checked=false;try{await updateDoc(doc(db,'users',uid),{locationConsent:false,updatedAt:serverTimestamp()});await setDoc(doc(db,'leadmanLocations',uid),{staffUid:uid,staffRole:role,staffName:session.profile.displayName||session.user.email,leadmanUid:uid,leadmanName:session.profile.displayName||session.user.email,consent:false,latitude:null,longitude:null,updatedAt:serverTimestamp()},{merge:true});$('#forget-location',content).disabled=true;msg.textContent='Saved location permission removed. Browser site permission can be revoked separately in browser settings.';toast('Saved location consent removed.','success');}catch(e){toast(e.message,'error');}};
}

async function locationsPage(session,content){
 content.innerHTML=`<div class="section-toolbar"><div><h2>Staff locations</h2><p class="muted">Latest permission-based location updates from Leadmen and Crew on active duty.</p></div></div>${panel('Live staff location updates',table(['Staff','Role','Duty','Coordinates','Accuracy','Last update','Map'],''))}`;
 onSnapshot(C('leadmanLocations'),snap=>{const rows=snap.docs.map(d=>({id:d.id,...d.data()}));$('#table-body',content).innerHTML=rows.map(r=>`<tr><td>${esc(r.staffName||r.leadmanName||r.staffUid||r.leadmanUid)}</td><td>${esc(r.staffRole||'leadman')}</td><td>${statusPill(r.isOnDuty?'On duty':'Off duty')}</td><td>${r.isOnDuty&&r.consent&&r.latitude!=null?`${Number(r.latitude).toFixed(5)}, ${Number(r.longitude).toFixed(5)}`:'Not sharing'}</td><td>${r.accuracy?`${Math.round(r.accuracy)} m`:'—'}</td><td>${dateText(r.updatedAt)}</td><td>${r.isOnDuty&&r.consent&&r.latitude!=null?`<a class="text-btn" target="_blank" rel="noopener" href="https://www.google.com/maps?q=${r.latitude},${r.longitude}">Open map</a>`:'—'}</td></tr>`).join('')||emptyRow(7);},err=>toast(err.message,'error'));
}
async function dutyMonitor(session,content){const rows=await getRows('dutyRecords',[orderBy('checkInAt','desc'),limit(150)]);content.innerHTML=panel('Staff duty records',table(['Staff','Role','Status','Check in','Check out'],rows.map(r=>`<tr><td>${esc(r.staffName||r.leadmanName||'—')}</td><td>${esc(r.staffRole||'leadman')}</td><td>${statusPill(r.status)}</td><td>${dateText(r.checkInAt)}</td><td>${dateText(r.checkOutAt)}</td></tr>`).join('')));}

async function communicationPage(session,content,type){
 const role=session.profile.role,uid=session.user.uid,isClient=role==='client';let convs=[];
 const cons=isClient?[where('clientUid','==',uid)]:type==='field'?[where('type','==','field'),where('participants','array-contains',uid)]:type==='internal'?[where('type','in',['internal','field'])]:[where('type','==',type)];
 try{convs=await getRows('conversations',cons);}catch(e){toast('Unable to load conversations: '+e.message,'error');}
 content.innerHTML=`<div class="section-toolbar"><div><h2>${type==='internal'?'Office communication':type==='field'?'Field team messages':'Client communication'}</h2><p class="muted">${isClient?'Send a message to the KLEENSURE office.':'Manage conversations and message history.'}</p></div>${(isClient||['admin','office'].includes(role)||type==='field')?'<button class="btn primary" id="new-conversation">＋ New conversation</button>':''}</div><div class="chat-layout"><aside class="chat-list"><h3>Conversations</h3><div id="conversation-list">${convs.map(c=>`<button class="conversation-item" data-conv="${c.id}"><b>${esc(c.subject||c.clientName||'Conversation')}</b><small>${esc(c.status||'Open')}</small></button>`).join('')||'<p class="empty-cell">No conversations yet.</p>'}</div></aside><section class="chat-panel"><div id="chat-title" class="chat-title">Select a conversation</div><div id="chat-messages" class="chat-messages"><p class="empty-cell">Messages appear here.</p></div><form id="send-message" class="chat-compose"><input name="message" placeholder="Write a message…" required autocomplete="off"><button class="btn primary">Send</button></form></section></div>`;
 let selected=null,stopMessages=null;
 const list=$('#conversation-list',content);
 async function openConv(id){selected=convs.find(c=>c.id===id);if(!selected)return;$('#chat-title',content).textContent=selected.subject||selected.clientName||'Conversation';if(stopMessages)stopMessages();const q=query(collection(db,'conversations',id,'messages'),orderBy('createdAt','asc'),limit(200));stopMessages=onSnapshot(q,snap=>{$('#chat-messages',content).innerHTML=snap.docs.map(d=>{const m=d.data();return `<div class="message-bubble ${m.senderUid===uid?'mine':''}"><p>${esc(m.message)}</p><small>${esc(m.senderName||'User')} · ${dateText(m.createdAt)}</small></div>`}).join('')||'<p class="empty-cell">No messages yet. Send the first message.</p>';const box=$('#chat-messages',content);box.scrollTop=box.scrollHeight;},e=>toast(e.message,'error'));}
 list.querySelectorAll('[data-conv]').forEach(b=>b.onclick=()=>openConv(b.dataset.conv));
 $('#send-message',content).onsubmit=async e=>{e.preventDefault();if(!selected){toast('Select or create a conversation first.','warning');return;}const message=new FormData(e.target).get('message').trim();if(!message)return;try{await addDoc(collection(db,'conversations',selected.id,'messages'),{message,senderUid:uid,senderName:session.profile.displayName||session.user.email,senderRole:role,createdAt:serverTimestamp()});await updateDoc(doc(db,'conversations',selected.id),{lastMessage:message,updatedAt:serverTimestamp()});e.target.reset();}catch(err){toast(err.message,'error');}};
 $('#new-conversation',content)?.addEventListener('click',async()=>{let participants=[uid],clientUid=isClient?uid:null,clientName=isClient?(session.profile.displayName||session.user.email):'';let subject=prompt(type==='internal'?'Conversation subject':type==='field'?'What do you need to tell the office?':'What do you need help with?');if(!subject)return;
 if(type==='internal'&&!isClient){const users=(await getRows('users')).filter(u=>['admin','office'].includes(u.role)&&u.id!==uid);const target=prompt('Enter the recipient user UID. Available: '+users.map(u=>`${u.displayName||u.email} [${u.id}]`).join(', '));if(!target)return;if(!users.some(u=>u.id===target)){toast('Recipient UID not found in the Admin/Office directory.','error');return;}participants.push(target);}
 if(type==='client'&&!isClient){const target=prompt('Enter the Client UID to open a conversation with.');if(!target)return;const profile=await getDoc(doc(db,'users',target));if(!profile.exists()||profile.data().role!=='client'){toast('Client UID not found.','error');return;}clientUid=target;clientName=profile.data().displayName||profile.data().email;participants.push(target);}
 try{const ref=await addDoc(C('conversations'),{type,subject,clientUid,clientName,leadmanUid:type==='field'?uid:null,participants,status:'Open',createdBy:uid,createdAt:serverTimestamp(),updatedAt:serverTimestamp()});if(!isClient)participants.push(uid);convs.push({id:ref.id,type,subject,clientUid,clientName,participants,status:'Open'});list.innerHTML=convs.map(c=>`<button class="conversation-item" data-conv="${c.id}"><b>${esc(c.subject||c.clientName||'Conversation')}</b><small>${esc(c.status||'Open')}</small></button>`).join('');list.querySelector(`[data-conv="${ref.id}"]`).onclick=()=>openConv(ref.id);openConv(ref.id);toast('Conversation created.','success');}catch(err){toast(err.message,'error');}
 });
 if(convs.length)openConv(convs[0].id);
}
async function notificationsPage(session,content){
 const role=session.profile.role, own=role!=='admin';
 const rows=await getRows('notifications',own?[where('userUid','==',session.user.uid)]:[]);
 rows.sort((a,b)=>{const av=a.createdAt?.toDate?a.createdAt.toDate().getTime():0;const bv=b.createdAt?.toDate?b.createdAt.toDate().getTime():0;return bv-av;});
 const canSend=['admin','office'].includes(role);
 content.innerHTML=`<div class="section-toolbar"><div><h2>Notifications</h2><p class="muted">System alerts, assignment updates and office messages.</p></div>${canSend?'<button class="btn primary" id="send-notification">＋ Send notification</button>':''}</div>${panel('Your notifications',table(['Title','Message','Status','Date','Action'],rows.map(n=>`<tr><td>${esc(n.title||'Notification')}</td><td class="wrap-cell">${esc(n.message||'')}</td><td>${statusPill(n.read?'Read':'Unread')}</td><td>${dateText(n.createdAt)}</td><td>${n.read?'—':`<button class="text-btn" data-read="${n.id}">Mark read</button>`}</td></tr>`).join('')))} `;
 content.querySelectorAll('[data-read]').forEach(b=>b.onclick=async()=>{try{await updateDoc(doc(db,'notifications',b.dataset.read),{read:true});toast('Notification marked as read.','success');location.reload();}catch(e){toast(e.message,'error');}});
 if(canSend)$('#send-notification',content).onclick=async()=>{try{const users=(await getRows('users')).filter(u=>u.status!=='disabled');const target=prompt('Enter recipient UID. Available accounts: '+users.map(u=>`${u.displayName||u.email} (${u.role}) [${u.id}]`).join(', '));if(!target)return;if(!users.some(u=>u.id===target)){toast('Recipient UID not found.','error');return;}const title=prompt('Notification title:');if(!title)return;const message=prompt('Notification message:');if(!message)return;await addDoc(C('notifications'),{userUid:target,title,message,read:false,createdAt:serverTimestamp(),createdBy:session.user.uid});await logActivity(session,'Sent notification',`${target}: ${title}`);toast('Notification sent.','success');location.reload();}catch(e){toast(e.message,'error');}};
}

async function activityPage(session,content){const rows=await getRows('activityLogs',[orderBy('createdAt','desc'),limit(200)]);content.innerHTML=panel('System activity',table(['User','Role','Action','Details','Date'],rows.map(a=>`<tr><td>${esc(a.actorName)}</td><td>${esc(a.actorRole)}</td><td>${esc(a.action)}</td><td class="wrap-cell">${esc(a.details)}</td><td>${dateText(a.createdAt)}</td></tr>`).join('')));}
async function profilePage(session,content){content.innerHTML=`${panel('Profile information',`<form id="profile-form" class="form-grid"><label>Display name<input name="displayName" required value="${esc(session.profile.displayName||'')}"></label><label>Email<input value="${esc(session.user.email||'')}" disabled></label><label>Phone<input name="phone" value="${esc(session.profile.phone||'')}"></label><label>Address<textarea name="address">${esc(session.profile.address||'')}</textarea></label><button class="btn primary">Save profile</button></form>`)}`;$('#profile-form',content).onsubmit=async e=>{e.preventDefault();await updateDoc(doc(db,'users',session.user.uid),{displayName:e.target.displayName.value,phone:e.target.phone.value,address:e.target.address.value,updatedAt:serverTimestamp()});toast('Profile updated.','success');};}


async function stockMonitoringPage(session,content){
 const rows=await getRows('inventory').catch(e=>{toast(e.message,'error');return [];});
 const sorted=rows.sort((a,b)=>Number(a.quantity||0)-Number(b.quantity||0));
 const low=sorted.filter(r=>Number(r.quantity||0)<=Number(r.reorderLevel||0));
 const zero=sorted.filter(r=>Number(r.quantity||0)<=0);
 content.innerHTML=`<div class="stats-grid">${stat('Items tracked',rows.length,'Inventory records')}${stat('Low stock',low.length,'At or below reorder level')}${stat('Out of stock',zero.length,'Quantity is zero')}</div>${panel('Stock alerts',table(['Photo','Item','Available','Reorder level','Storage','Condition','Status'],sorted.map(r=>{const q=Number(r.quantity||0),level=Number(r.reorderLevel||0),state=q<=0?'Out of stock':q<=level?'Low stock':'Healthy';return `<tr><td>${r.imageUrl?`<img class="table-thumb" src="${esc(r.imageUrl)}" alt="${esc(r.itemName)}">`:'—'}</td><td>${esc(r.itemName)}</td><td>${q}</td><td>${level}</td><td>${esc(r.storageLocation||'—')}</td><td>${esc(r.condition||'—')}</td><td>${statusPill(state)}</td></tr>`;}).join('')))}<p class="muted small">Low-stock status is calculated from current quantity and each item's reorder level.</p>`;
}

async function recentClientsPage(session,content){
 const rows=await getRows('users').catch(e=>{toast(e.message,'error');return [];});
 const clients=rows.filter(x=>x.role==='client').sort((a,b)=>{const av=a.createdAt?.toDate?a.createdAt.toDate().getTime():new Date(a.createdAt||0).getTime();const bv=b.createdAt?.toDate?b.createdAt.toDate().getTime():new Date(b.createdAt||0).getTime();return bv-av;});
 content.innerHTML=`<div class="section-toolbar"><div><h2>Recently added clients</h2><p class="muted">Latest Client portal accounts, newest first.</p></div><a class="btn secondary" href="./${session.profile.role}-clients.html">Open client directory</a></div>${panel('Recent clients',table(['Client / Company','Email','Phone','Address','Account status','Added'],clients.slice(0,100).map(c=>`<tr><td>${esc(c.displayName||'—')}</td><td>${esc(c.email||'—')}</td><td>${esc(c.phone||'—')}</td><td>${esc(c.address||'—')}</td><td>${statusPill(c.status||'active')}</td><td>${dateText(c.createdAt)}</td></tr>`).join('')))} `;
}

async function clientHistoryPage(session,content){
 const rows=await getRows('serviceHistory',[orderBy('serviceDate','desc')]).catch(()=>getRows('serviceHistory'));
 content.innerHTML=`<div class="section-toolbar"><div><h2>Client service history</h2><p class="muted">Record completed services, site visits, concerns and follow-up history.</p></div><button class="btn primary" id="add-service">＋ Add service record</button></div>${panel('History records',table(['Client UID','Service','Site','Date','Status','Notes'],rows.map(r=>`<tr><td>${esc(r.clientUid)}</td><td>${esc(r.serviceName)}</td><td>${esc(r.siteName)}</td><td>${dateText(r.serviceDate)}</td><td>${statusPill(r.status)}</td><td>${esc(r.notes||'—')}</td></tr>`).join('')))} `;
 $('#add-service',content).onclick=()=>{const f=openModal(formModal('Add service history',[['clientUid','Client UID'],['serviceName','Service name'],['siteName','Site name'],['serviceDate','Service date','date'],['status','Status'],['notes','Notes','textarea',false]]));f.onsubmit=async e=>{e.preventDefault();const v=values(f);const client=await getDoc(doc(db,'users',v.clientUid));if(!client.exists()||client.data().role!=='client'){toast('Client UID not found.','error');return;}try{await addDoc(C('serviceHistory'),{...v,clientName:client.data().displayName,createdAt:serverTimestamp(),createdBy:session.user.uid});await logActivity(session,'Added client service history',v.serviceName);$('#modal').remove();toast('Service history saved.','success');location.reload();}catch(err){toast(err.message,'error');}};};
}
async function serviceHistory(session,content){const rows=await getRows('serviceHistory',[where('clientUid','==',session.user.uid)]);content.innerHTML=panel('Service history',table(['Service','Site','Date','Status','Notes'],rows.map(r=>`<tr><td>${esc(r.serviceName)}</td><td>${esc(r.siteName)}</td><td>${dateText(r.serviceDate)}</td><td>${statusPill(r.status)}</td><td>${esc(r.notes||'—')}</td></tr>`).join('')));}

async function resumeStaffLocationTracking(session){
 const role=session.profile.role;
 if(!['leadman','crew'].includes(role)||session.profile.locationConsent!==true||!navigator.geolocation||window.__kleensureWatch!==undefined)return;
 try{
  const active=await getRows('dutyRecords',[where('staffUid','==',session.user.uid),where('status','==','On duty')]);
  if(!active.length)return;
  window.__kleensureWatch=navigator.geolocation.watchPosition(async p=>{
   try{await setDoc(doc(db,'leadmanLocations',session.user.uid),{staffUid:session.user.uid,staffRole:role,staffName:session.profile.displayName||session.user.email,leadmanUid:session.user.uid,leadmanName:session.profile.displayName||session.user.email,latitude:p.coords.latitude,longitude:p.coords.longitude,accuracy:p.coords.accuracy,isOnDuty:true,consent:true,updatedAt:serverTimestamp()},{merge:true});}
   catch(error){console.warn('Unable to update on-duty location:',error.message);}
  },error=>{console.info('Location sharing paused:',error.message);if(window.__kleensureWatch!==undefined){navigator.geolocation.clearWatch(window.__kleensureWatch);delete window.__kleensureWatch;}},{enableHighAccuracy:true,maximumAge:10000,timeout:15000});
 }catch(error){console.info('Unable to resume staff location tracking:',error.message);}
}

const KLEENSURE_IMAGE_UPLOAD_ENDPOINT =
  'https://kleensure-image-upload.jommelhallig655.workers.dev/api/inventory-image-upload';

const INVENTORY_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp'
]);

async function uploadInventoryImage(file) {
  if (!file || typeof file.arrayBuffer !== 'function') {
    throw new Error('Please select an inventory image.');
  }

  if (!INVENTORY_IMAGE_TYPES.has(file.type)) {
    throw new Error('Only JPG, PNG and WebP images are accepted.');
  }

  if (file.size <= 0 || file.size > 5 * 1024 * 1024) {
    throw new Error('Image must be greater than 0 bytes and 5 MB or smaller.');
  }

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Your session has expired. Please sign in again.');
  }

  // Firebase Authentication ID token; no Cloudinary secret is exposed here.
  const idToken = await currentUser.getIdToken();
  const formData = new FormData();
  formData.append('file', file, file.name || 'inventory-image');

  let response;
  try {
    response = await fetch(KLEENSURE_IMAGE_UPLOAD_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`
      },
      body: formData
    });
  } catch (error) {
    throw new Error(
      'Cannot reach the KLEENSURE image upload service. Check the Cloudflare Worker URL, deployment and allowed origins.'
    );
  }

  const responseText = await response.text();
  let result = {};
  try {
    result = responseText ? JSON.parse(responseText) : {};
  } catch {
    throw new Error(`Image service returned an invalid response (HTTP ${response.status}).`);
  }

  if (!response.ok) {
    throw new Error(result.error || `Image upload failed (HTTP ${response.status}).`);
  }

  if (!result.success || typeof result.secure_url !== 'string') {
    throw new Error('Cloudinary did not return a valid image URL.');
  }

  let imageUrl;
  try {
    imageUrl = new URL(result.secure_url);
  } catch {
    throw new Error('Cloudinary returned an invalid image URL.');
  }

  if (imageUrl.protocol !== 'https:' || imageUrl.hostname !== 'res.cloudinary.com') {
    throw new Error('The image service returned an untrusted image URL.');
  }

  return {
    imageUrl: imageUrl.href,
    publicId: result.public_id || '',
    format: result.format || file.type.split('/')[1],
    size: Number(result.bytes || file.size)
  };
}

export async function startPage(key){const allowed=ROLE_ACCESS[key];if(!allowed)throw new Error('Unknown page: '+key);const session=await requireRole(allowed);await resumeStaffLocationTracking(session);const slug=key.replace(`${session.profile.role}-`,'');const title=TITLES[slug]||'KLEENSURE';const content=renderShell(session,title,slug);
 if(slug==='dashboard'){if(session.profile.role==='client')return renderClientDashboard(session,content);return dashboard(session,content);}
 if(slug==='requests')return renderClientRequests(session,content);
 if(slug==='client-requests')return renderStaffClientRequests(session,content);
 if(slug==='inventory')return inventoryPage(session,content);
 if(slug==='stock-monitoring')return stockMonitoringPage(session,content);
 if(slug==='recent-clients')return recentClientsPage(session,content);
 if(slug==='staff')return staffPage(session,content);
 if(slug==='clients')return clientsPage(session,content);
 if(slug==='client-history')return clientHistoryPage(session,content);
 if(slug==='assignments'||slug==='my-assignments')return assignmentsPage(session,content,slug==='my-assignments');
 if(slug==='leadman-reports')return reportsPage(session,content,false);
 if(slug==='submit-report')return reportsPage(session,content,true);
 if(slug==='borrowed-items'||slug==='my-equipment')return borrowPage(session,content,false,slug==='my-equipment');
 if(slug==='returns')return borrowPage(session,content,true,session.profile.role==='leadman');
 if(slug==='duty')return dutyPage(session,content);
 if(slug==='leadman-locations')return locationsPage(session,content);
 if(slug==='duty-monitoring')return dutyMonitor(session,content);
 if(slug==='client-communication'||slug==='communication'){if(session.profile.role==='client')return renderClientRequests(session,content);return communicationPage(session,content,'client');}
 if(slug==='messages')return communicationPage(session,content,'field');
 if(slug==='office-communication')return communicationPage(session,content,'internal');
 if(slug==='notifications')return notificationsPage(session,content);
 if(slug==='activity-logs')return activityPage(session,content);
 if(slug==='profile')return profilePage(session,content);
 if(slug==='service-history')return serviceHistory(session,content);
 toast('This page is not configured.','warning');
}

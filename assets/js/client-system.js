import { db } from './app-firebase.js';
import { $, esc, dateText, toast, statusPill, logActivity } from './app-utils.js';
import {
  collection, doc, addDoc, getDocs, getDoc, setDoc, updateDoc, query, where,
  orderBy, limit, onSnapshot, serverTimestamp
} from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js';

const requestsCol = collection(db, 'clientRequests');
const STATUS_OPTIONS = [
  ['submitted','Submitted'], ['reviewing','Under review'], ['needs_information','Needs information'],
  ['quoted','Quotation sent'], ['quote_accepted','Quote accepted'], ['quote_declined','Quote declined'],
  ['scheduled','Scheduled'], ['in_progress','In progress'], ['completed','Completed'],
  ['declined','Declined'], ['cancelled','Cancelled']
];
const SERVICE_OPTIONS = ['General cleaning','Deep cleaning','Post-construction cleaning','Office cleaning','Commercial cleaning','Residential cleaning','Disinfection / sanitation','Floor care / polishing','Carpet / upholstery cleaning','Window / facade cleaning','Other / custom service'];
const SCOPE_OPTIONS = ['Dusting and surface wiping','Floor sweeping and mopping','Vacuuming','Restroom cleaning and sanitation','Kitchen / pantry cleaning','Glass and window cleaning','Waste collection','Disinfection / high-touch surfaces','Carpet / upholstery care','Floor scrubbing / polishing','Post-construction debris cleaning','Other / to be assessed'];

function field(name,label,type='text',required=false,extra='') {
  const req = required ? 'required' : '';
  const min = type === 'date' ? `min="${new Date().toISOString().slice(0,10)}"` : '';
  if (type === 'textarea') return `<label class="client-field ${extra}"><span>${label}${required?' *':''}</span><textarea name="${name}" ${req}></textarea></label>`;
  return `<label class="client-field ${extra}"><span>${label}${required?' *':''}</span><input name="${name}" type="${type}" ${req} ${min} ${type==='number'?'min="0" step="any"':''}></label>`;
}
function selectField(name,label,options,required=true,extra='') {
  return `<label class="client-field ${extra}"><span>${label}${required?' *':''}</span><select name="${name}" ${required?'required':''}><option value="">Select ${label.toLowerCase()}</option>${options.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join('')}</select></label>`;
}
function requestForm(session) {
  const today = new Date().toISOString().slice(0,10);
  return `<section class="client-hero"><div><span class="eyebrow">KLEENSURE CLIENT SERVICES</span><h2>Tell us what your space needs.</h2><p>Share your site details and cleaning requirements. Our Admin or Office team will review your request and contact you with any questions or a quotation.</p></div><div class="client-hero-mark">K</div></section>
  <form id="client-request-form" class="client-request-form">
    <section class="client-form-section"><div class="client-section-heading"><span>01</span><div><h3>Client and contact details</h3><p>Who should our team coordinate with?</p></div></div><div class="client-form-grid">
      ${field('companyName','Company / organization name','text',true)}${field('contactPerson','Contact person','text',true)}
      ${field('contactEmail','Contact email','email',true)}${field('contactPhone','Contact number','tel',true)}
      ${field('alternatePhone','Alternate contact number','tel')}${field('billingName','Billing name (if different)','text')}
    </div></section>
    <section class="client-form-section"><div class="client-section-heading"><span>02</span><div><h3>Service location</h3><p>Where should the cleaning service be performed?</p></div></div><div class="client-form-grid">
      ${field('siteName','Site / property name','text',true)}${field('siteType','Facility type','text',true)}
      ${field('siteAddress','Complete street address','text',true,'wide')}${field('city','City / municipality','text',true)}${field('province','Province','text',true)}
      ${field('postalCode','Postal code','text')}${field('siteContact','On-site contact person','text')}${field('siteContactPhone','On-site contact number','tel')}
    </div></section>
    <section class="client-form-section"><div class="client-section-heading"><span>03</span><div><h3>Cleaning requirements</h3><p>Help us understand the property and requested work.</p></div></div><div class="client-form-grid">
      ${selectField('serviceType','Service type',SERVICE_OPTIONS,true,'wide')}${selectField('facilityType','Property category',['Office','Retail / commercial','Residential','Warehouse / industrial','School / education','Healthcare','Hospitality','Construction site','Common area / condominium','Other'])}
      ${field('approxArea','Approximate floor area (sqm)','number')}${field('floors','Number of floors','number')}${field('rooms','Number of rooms / offices','number')}${field('restrooms','Number of restrooms','number')}
      ${selectField('frequency','Service frequency',['One-time','Daily','Weekly','Twice a week','Monthly','Quarterly','Custom / to be discussed'])}${selectField('preferredTime','Preferred time',['Morning','Afternoon','Evening','Overnight','Flexible'])}
      ${field('preferredDate','Preferred start date','date',true)}${selectField('scheduleFlexibility','Schedule flexibility',['Fixed date','Within 3 days','Within 1 week','Flexible / coordinate with office'])}
    </div><div class="client-check-grid"><p class="client-check-title">Requested cleaning scope (select all that apply)</p>${SCOPE_OPTIONS.map((s,i)=>`<label><input type="checkbox" name="serviceScope" value="${esc(s)}"><span>${esc(s)}</span></label>`).join('')}</div></section>
    <section class="client-form-section"><div class="client-section-heading"><span>04</span><div><h3>Site conditions and special instructions</h3><p>Any access, safety, or supply details we should know?</p></div></div><div class="client-form-grid">
      ${selectField('suppliesProvided','Cleaning supplies / equipment',['KLEENSURE to provide','Client will provide','Shared / discuss during assessment'])}${selectField('siteAccess','Site access arrangement',['Open access during service hours','Coordinate with site representative','Security / gate pass required','Restricted access / escort required'])}
      ${field('accessInstructions','Access, parking, gate pass or entry instructions','textarea',false,'wide')}${field('specialRequirements','Special requirements, sensitive areas or safety considerations','textarea',false,'wide')}
      ${field('budgetRange','Estimated budget (optional)','text')}${field('additionalNotes','Other information / expectations','textarea',false,'wide')}
    </div><label class="client-consent"><input type="checkbox" name="accuracyConsent" required><span>I confirm that the information provided is accurate and authorize KLEENSURE Admin / Office personnel to contact me about this service request.</span></label></section>
    <div class="client-submit-row"><p>Fields marked * are required. Submitting this form does not automatically confirm a booking.</p><button class="btn primary" type="submit">Submit service request <span aria-hidden="true">→</span></button></div>
  </form>`;
}

function requestCard(r, activeId='') {
  return `<button class="client-request-card ${r.id===activeId?'selected':''}" data-request="${esc(r.id)}"><span class="client-request-card-top"><b>${esc(r.serviceType||'Cleaning service')}</b>${statusPill(labelStatus(r.status))}</span><span>${esc(r.siteName||r.companyName||'Service request')}</span><small>${esc(r.siteAddress||'')} · ${dateText(r.createdAt)}</small></button>`;
}
function labelStatus(s){return STATUS_OPTIONS.find(x=>x[0]===s)?.[1]||s||'Submitted';}
function requestSummary(r, staff=false) {
  return `<div class="client-detail-head"><div><span class="eyebrow">SERVICE REQUEST · ${esc(r.id.slice(0,8).toUpperCase())}</span><h3>${esc(r.serviceType||'Cleaning service')}</h3><p>${esc(r.siteName||r.companyName||'')} · ${esc(r.siteAddress||'')}</p></div>${statusPill(labelStatus(r.status))}</div>
  <div class="client-detail-grid">
    <div><small>Client / company</small><b>${esc(r.companyName||r.clientName||'—')}</b></div><div><small>Contact person</small><b>${esc(r.contactPerson||'—')}</b></div>
    <div><small>Email / phone</small><b>${esc(r.contactEmail||'—')}<br>${esc(r.contactPhone||'—')}</b></div><div><small>Preferred schedule</small><b>${esc(r.preferredDate||'—')} · ${esc(r.preferredTime||'—')}</b></div>
    <div><small>Frequency</small><b>${esc(r.frequency||'—')}</b></div><div><small>Property</small><b>${esc(r.facilityType||r.siteType||'—')}</b></div>
    <div><small>Area / floors</small><b>${esc(r.approxArea||'—')} sqm · ${esc(r.floors||'—')} floor(s)</b></div><div><small>Rooms / restrooms</small><b>${esc(r.rooms||'—')} / ${esc(r.restrooms||'—')}</b></div>
    <div class="wide"><small>Requested scope</small><b>${esc((r.serviceScope||[]).join(' · ')||'To be assessed')}</b></div>
    <div class="wide"><small>Supplies / access</small><b>${esc(r.suppliesProvided||'—')} · ${esc(r.siteAccess||'—')}</b></div>
    <div class="wide"><small>Access instructions</small><p>${esc(r.accessInstructions||'None provided')}</p></div>
    <div class="wide"><small>Special requirements / notes</small><p>${esc([r.specialRequirements,r.additionalNotes].filter(Boolean).join('\n\n')||'None provided')}</p></div>
  </div>
  ${r.quoteAmount!==undefined&&r.quoteAmount!==null?`<div class="client-quote"><div><small>Quotation</small><strong>₱${Number(r.quoteAmount).toLocaleString('en-PH',{minimumFractionDigits:2,maximumFractionDigits:2})}</strong></div><p>${esc(r.quoteNotes||'Please review the quotation and message our office if you have questions.')}</p></div>`:''}
  ${staff?`<div class="client-staff-actions"><label class="client-field"><span>Request status</span><select id="staff-request-status">${STATUS_OPTIONS.map(([v,t])=>`<option value="${v}" ${r.status===v?'selected':''}>${t}</option>`).join('')}</select></label><label class="client-field"><span>Quotation amount (PHP)</span><input id="staff-quote-amount" type="number" min="0" step="0.01" value="${r.quoteAmount??''}" placeholder="Enter amount"></label><label class="client-field wide"><span>Quotation / office notes</span><textarea id="staff-quote-notes" placeholder="Explain what is included, exclusions, terms or next steps">${esc(r.quoteNotes||'')}</textarea></label><button class="btn primary" id="save-request-update">Save request update</button></div>`:''}
  ${!staff&&r.status==='quoted'?`<div class="client-decision"><p>Please review the quotation. You can accept it or decline and discuss changes with our team.</p><button class="btn primary" id="accept-quote">Accept quotation</button><button class="btn secondary" id="decline-quote">Decline quotation</button></div>`:''}`;
}

function conversationPanel(requestId, session, staff=false) {
  return `<section class="client-conversation"><div class="client-conversation-title"><div><h3>Private conversation</h3><p>Only this client and KLEENSURE Admin / Office can access these messages.</p></div><span class="client-lock">PRIVATE</span></div><div class="client-message-list" id="client-message-list"><p class="muted">Loading messages…</p></div><form class="client-message-compose" id="client-message-form"><textarea name="message" maxlength="4000" required placeholder="Write a message to ${staff?'the client':'KLEENSURE Admin / Office'}…"></textarea><button class="btn primary" type="submit">Send message</button></form></section>`;
}

async function loadRequestMessages(requestId, session, staff) {
  const host = $('#client-message-list');
  if (!host) return;
  const q = query(collection(db,'clientRequests',requestId,'messages'),orderBy('createdAt','asc'),limit(200));
  return onSnapshot(q, snap => {
    host.innerHTML = snap.docs.map(d => { const m=d.data(); return `<article class="client-message ${m.senderUid===session.user.uid?'mine':''}"><p>${esc(m.message)}</p><small>${esc(m.senderName||'KLEENSURE')} · ${dateText(m.createdAt)}</small></article>`; }).join('') || '<p class="muted">No messages yet. Start the conversation here.</p>';
    host.scrollTop=host.scrollHeight;
  }, err => { host.innerHTML=`<p class="form-message">Unable to load private messages: ${esc(err.message)}</p>`; });
}

async function sendMessage(requestId, session, form) {
  const message = String(new FormData(form).get('message')||'').trim();
  if (!message) return;
  const payload={message,senderUid:session.user.uid,senderName:session.profile.displayName||session.user.email,senderRole:session.profile.role,createdAt:serverTimestamp()};
  try {
    await addDoc(collection(db,'clientRequests',requestId,'messages'),payload);
    if (session.profile.role !== 'client') await updateDoc(doc(db,'clientRequests',requestId),{lastMessage:message,lastMessageAt:serverTimestamp(),updatedAt:serverTimestamp()});
    form.reset();
  } catch(e) { toast(`Message not sent: ${e.message}`,'error'); }
}

async function clientRequestRows(uid) {
  const snap=await getDocs(query(requestsCol,where('clientUid','==',uid),limit(100)));
  return snap.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>{const av=a.createdAt?.toMillis?a.createdAt.toMillis():0;const bv=b.createdAt?.toMillis?b.createdAt.toMillis():0;return bv-av;});
}

export async function renderClientDashboard(session, content) {
  let rows=[];
  try { rows=await clientRequestRows(session.user.uid); } catch(e) { console.warn(e); }
  const open=rows.filter(r=>!['completed','declined','cancelled','quote_declined'].includes(r.status)).length;
  content.innerHTML=`<section class="client-welcome"><div><span class="eyebrow">CLIENT PORTAL</span><h2>Welcome, ${esc(session.profile.displayName||session.user.email)}</h2><p>Your service requests, quotations and private coordination with KLEENSURE in one place.</p><a class="btn primary" href="./client-requests.html">Create a service request</a></div><div class="client-welcome-art"><span>KS</span><small>CARE · CLEAN · COORDINATE</small></div></section>
  <div class="client-stats"><article><small>Total requests</small><strong>${rows.length}</strong></article><article><small>Active requests</small><strong>${open}</strong></article><article><small>Quotations to review</small><strong>${rows.filter(r=>r.status==='quoted').length}</strong></article></div>
  <div class="section-toolbar"><div><h2>Recent service requests</h2><p class="muted">Track progress and continue a private conversation with our team.</p></div><a class="btn secondary" href="./client-requests.html">View all requests</a></div>
  <div class="client-request-list">${rows.slice(0,5).map(r=>`<a class="client-request-card" href="./client-requests.html?request=${encodeURIComponent(r.id)}"><span class="client-request-card-top"><b>${esc(r.serviceType||'Cleaning service')}</b>${statusPill(labelStatus(r.status))}</span><span>${esc(r.siteName||r.companyName||'Service request')}</span><small>${esc(r.siteAddress||'')} · ${dateText(r.createdAt)}</small></a>`).join('')||'<div class="client-empty"><h3>No service requests yet</h3><p>Submit your first request and our Admin / Office team will get in touch.</p><a class="btn primary" href="./client-requests.html">Request a cleaning service</a></div>'}</div>`;
}

export async function renderClientRequests(session, content) {
  let rows=await clientRequestRows(session.user.uid).catch(e=>{toast(e.message,'error');return [];});
  let selected=rows.find(r=>r.id===new URLSearchParams(location.search).get('request'))||rows[0]||null;
  content.innerHTML=`<div class="section-toolbar"><div><h2>Service requests</h2><p class="muted">Submit detailed cleaning requirements and follow every update from KLEENSURE.</p></div><button class="btn primary" id="show-request-form">＋ New service request</button></div>
    <div class="client-request-workspace"><aside class="client-request-sidebar"><h3>My requests</h3><div id="client-request-list">${rows.map(r=>requestCard(r,selected?.id)).join('')||'<p class="muted">No requests submitted yet.</p>'}</div></aside><section class="client-request-main" id="client-request-detail">${selected?requestSummary(selected)+conversationPanel(selected.id,session):'<div class="client-empty"><h3>Start with a service request</h3><p>Fill out your site and cleaning requirements to begin.</p><button class="btn primary" id="empty-new-request">Create request</button></div>'}</section></div><div id="client-request-form-host"></div>`;
  const showForm=()=>{const host=$('#client-request-form-host',content);host.innerHTML=requestForm(session);host.scrollIntoView({behavior:'smooth',block:'start'});const form=$('#client-request-form',host);form.elements.companyName.value=session.profile.companyName||session.profile.displayName||'';form.elements.contactPerson.value=session.profile.contactPerson||session.profile.displayName||'';form.elements.contactEmail.value=session.user.email||'';form.elements.contactPhone.value=session.profile.phone||'';form.elements.siteAddress.value=session.profile.address||'';form.onsubmit=async e=>{e.preventDefault();const fd=new FormData(form);const scope=fd.getAll('serviceScope');if(!scope.length){toast('Please select at least one cleaning scope.','warning');return;}const payload={clientUid:session.user.uid,clientName:session.profile.displayName||session.user.email,companyName:String(fd.get('companyName')).trim(),contactPerson:String(fd.get('contactPerson')).trim(),contactEmail:String(fd.get('contactEmail')).trim(),contactPhone:String(fd.get('contactPhone')).trim(),alternatePhone:String(fd.get('alternatePhone')||''),billingName:String(fd.get('billingName')||''),siteName:String(fd.get('siteName')).trim(),siteType:String(fd.get('siteType')).trim(),siteAddress:String(fd.get('siteAddress')).trim(),city:String(fd.get('city')).trim(),province:String(fd.get('province')).trim(),postalCode:String(fd.get('postalCode')||''),siteContact:String(fd.get('siteContact')||''),siteContactPhone:String(fd.get('siteContactPhone')||''),serviceType:String(fd.get('serviceType')),facilityType:String(fd.get('facilityType')||''),approxArea:String(fd.get('approxArea')||''),floors:String(fd.get('floors')||''),rooms:String(fd.get('rooms')||''),restrooms:String(fd.get('restrooms')||''),frequency:String(fd.get('frequency')||''),preferredDate:String(fd.get('preferredDate')),preferredTime:String(fd.get('preferredTime')||''),scheduleFlexibility:String(fd.get('scheduleFlexibility')||''),serviceScope:scope,suppliesProvided:String(fd.get('suppliesProvided')||''),siteAccess:String(fd.get('siteAccess')||''),accessInstructions:String(fd.get('accessInstructions')||''),specialRequirements:String(fd.get('specialRequirements')||''),budgetRange:String(fd.get('budgetRange')||''),additionalNotes:String(fd.get('additionalNotes')||''),status:'submitted',createdAt:serverTimestamp(),updatedAt:serverTimestamp(),createdBy:session.user.uid};try{const ref=await addDoc(requestsCol,payload);await logActivity(session,'Submitted client service request',`${payload.serviceType} · ${payload.siteName}`);toast('Service request submitted. Our office will review it.','success');location.href=`./client-requests.html?request=${encodeURIComponent(ref.id)}`;}catch(err){toast(`Unable to submit request: ${err.message}`,'error');}};};
  $('#show-request-form',content).onclick=showForm;$('#empty-new-request',content)?.addEventListener('click',showForm);
  let activeMessageUnsub=null;
  const list=$('#client-request-list',content);
  list.addEventListener('click',async e=>{const b=e.target.closest('[data-request]');if(!b)return;selected=rows.find(r=>r.id===b.dataset.request);if(!selected)return;list.innerHTML=rows.map(r=>requestCard(r,selected.id)).join('');await showClientDetail();});
  async function showClientDetail(){
    const host=$('#client-request-detail',content);if(activeMessageUnsub){activeMessageUnsub();activeMessageUnsub=null;}host.innerHTML=requestSummary(selected)+conversationPanel(selected.id,session);
    activeMessageUnsub=await loadRequestMessages(selected.id,session,false);
    const form=$('#client-message-form',host);form.onsubmit=e=>{e.preventDefault();sendMessage(selected.id,session,form);};
    $('#accept-quote',host)?.addEventListener('click',()=>clientDecision('accepted'));
    $('#decline-quote',host)?.addEventListener('click',()=>clientDecision('declined'));
  }
  async function clientDecision(decision){
    if(!selected||!confirm(`${decision==='accepted'?'Accept':'Decline'} this quotation?`))return;
    try{const status=decision==='accepted'?'quote_accepted':'quote_declined';await updateDoc(doc(db,'clientRequests',selected.id),{status,clientDecision:decision,clientDecisionAt:serverTimestamp(),updatedAt:serverTimestamp()});selected.status=status;toast('Your decision has been sent to KLEENSURE.','success');await showClientDetail();}
    catch(err){toast(err.message,'error');}
  }
  if(selected) await showClientDetail();
}

// Staff-side view is deliberately wired to the standalone Client Portal schema:
// serviceRequests/{requestId} plus conversations/{conversationId}/messages.
const STAFF_SERVICE_STATUSES = [
  ['Pending', 'Pending review'],
  ['Under Review', 'Under review'],
  ['Needs Information', 'Needs information'],
  ['Quoted', 'Quotation sent'],
  ['Scheduled', 'Scheduled'],
  ['In Progress', 'In progress'],
  ['Completed', 'Completed'],
  ['Declined', 'Declined'],
  ['Cancelled', 'Cancelled']
];

function staffServiceRequestCard(request, activeId = '') {
  const status = request.status || 'Pending';
  const site = request.siteName || request.companyName || 'Service request';
  const address = [request.siteAddress, request.city, request.postalCode].filter(Boolean).join(', ');
  return `<button class="client-request-card ${request.id === activeId ? 'selected' : ''}" data-request="${esc(request.id)}">
    <span class="client-request-card-top"><b>${esc(request.serviceType || 'Cleaning service')}</b>${statusPill(status)}</span>
    <span>${esc(site)}</span><small>${esc(address)} · ${dateText(request.createdAt)}</small>
    <small>${esc(request.companyName || request.clientName || request.clientEmail || 'Client')}</small>
  </button>`;
}

function staffCleaningItemsTable(items = []) {
  const rows = Array.isArray(items) ? items.filter(item => item && (item.item || item.location)) : [];
  if (!rows.length) return '<p class="muted">No individual cleaning areas or items were listed by the client.</p>';
  return `<div class="client-cleaning-items-wrap"><table class="client-cleaning-items-table"><thead><tr><th>Floor / location</th><th>Item / area</th><th>Quantity</th><th>Unit</th><th>Specific details</th></tr></thead><tbody>${rows.map(item => `<tr><td>${esc(item.location || '—')}</td><td><b>${esc(item.item || '—')}</b></td><td>${esc(item.quantity ?? '—')}</td><td>${esc(item.unit || '—')}</td><td>${esc(item.notes || '—')}</td></tr>`).join('')}</tbody></table></div>`;
}

function reportDefaultComposition(request) {
  const locations = [...new Set((Array.isArray(request.cleaningItems) ? request.cleaningItems : [])
    .map(item => String(item?.location || '').trim()).filter(Boolean))];
  if (locations.length) return locations.join(', ');
  return request.floorCount ? `${request.floorCount} FLOOR(S)` : 'AREAS AS LISTED BY CLIENT';
}

function staffServiceRequestSummary(request) {
  const money = request.quotationAmount === undefined || request.quotationAmount === null || request.quotationAmount === ''
    ? null
    : Number(request.quotationAmount);
  const moneyText = money === null || !Number.isFinite(money)
    ? ''
    : `₱${money.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const rows = [
    ['Client / company', request.companyName || request.clientName],
    ['Client email', request.clientEmail],
    ['Client phone', request.clientPhone],
    ['Property type', request.propertyType],
    ['Site / property', request.siteName],
    ['Complete address', [request.siteAddress, request.city, request.postalCode].filter(Boolean).join(', ')],
    ['Floor area', request.areaSqm === null || request.areaSqm === undefined ? '' : `${request.areaSqm} sqm`],
    ['Floors', request.floorCount],
    ['Rooms / offices', request.roomCount],
    ['Restrooms', request.restroomCount],
    ['Service frequency', request.serviceFrequency],
    ['Preferred date', request.preferredDate],
    ['Preferred time', request.preferredTime],
    ['Alternative date', request.alternativeDate],
    ['On-site contact', request.onsiteContactName],
    ['On-site contact number', request.onsiteContactPhone],
    ['Cleaning supplies / equipment', request.supplyArrangement],
    ['Site operating hours', request.siteOperatingHours],
    ['Budget range', request.budgetRange]
  ];
  const display = value => value === null || value === undefined || value === '' ? '—' : String(value);
  const scope = Array.isArray(request.scope) ? request.scope.join(' · ') : display(request.scope);
  const decision = request.clientDecision && request.clientDecision !== 'Pending'
    ? `<div class="client-quote"><div><small>Client decision</small><strong>${esc(request.clientDecision)}</strong></div><p>The client has responded to the quotation.</p></div>`
    : '';
  const quote = moneyText
    ? `<div class="client-quote"><div><small>Quotation sent</small><strong>${esc(moneyText)}</strong></div><p>${esc(request.quotationNotes || 'No quotation notes provided.')}</p></div>`
    : '';
  return `<div class="client-detail-head">
      <div><span class="eyebrow">SERVICE REQUEST · ${esc(request.id.slice(0, 8).toUpperCase())}</span>
      <h3>${esc(request.serviceType || 'Cleaning service')}</h3>
      <p>${esc(request.siteName || request.companyName || '')} · ${esc(request.siteAddress || '')}</p></div>${statusPill(request.status || 'Pending')}
    </div>
    <div class="client-detail-grid">
      ${rows.map(([label, value]) => `<div><small>${esc(label)}</small><b>${esc(display(value))}</b></div>`).join('')}
      <div class="wide"><small>General cleaning tasks selected</small><b>${esc(scope || 'Not specified')}</b></div>
      <div class="wide"><small>Specific areas and items entered by the client</small>${staffCleaningItemsTable(request.cleaningItems || [])}</div>
      <div class="wide"><small>Access / parking instructions</small><p>${esc([request.accessInstructions, request.parkingInstructions].filter(Boolean).join('\n\n') || 'None provided')}</p></div>
      <div class="wide"><small>Safety considerations</small><p>${esc(request.siteSafety || 'None provided')}</p></div>
      <div class="wide"><small>Special equipment</small><p>${esc(request.specialEquipment || 'None specified')}</p></div>
      <div class="wide"><small>Additional instructions</small><p>${esc(request.specialInstructions || 'None provided')}</p></div>
      <div class="wide"><small>Submitted</small><b>${esc(dateText(request.createdAt))}</b></div>
    </div>
    ${quote}${decision}
    <div class="client-staff-actions">
      <label class="client-field"><span>Request status</span><select id="staff-request-status">${STAFF_SERVICE_STATUSES.map(([value, label]) => `<option value="${esc(value)}" ${request.status === value ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select></label>
      <label class="client-field"><span>Quotation amount (PHP)</span><input id="staff-quote-amount" type="number" min="0" step="0.01" value="${request.quotationAmount ?? ''}" placeholder="Enter amount"></label>
      <label class="client-field wide"><span>Quotation notes / inclusions / terms</span><textarea id="staff-quote-notes" placeholder="Explain the scope, inclusions, exclusions, terms and next steps">${esc(request.quotationNotes || '')}</textarea></label>
      <button class="btn primary" id="save-request-update" type="button">Save request update</button>
    </div>`;
}

async function getOrCreateServiceConversation(request, session) {
  const conversationsRef = collection(db, 'conversations');
  const existing = await getDocs(query(conversationsRef, where('requestId', '==', request.id), limit(5)));
  if (!existing.empty) return { id: existing.docs[0].id, ...existing.docs[0].data() };

  if (!request.clientUid) throw new Error('This service request has no client account ID, so a private conversation cannot be created.');
  const subject = `Service request · ${request.serviceType || 'Cleaning'} · ${request.siteName || request.id}`;
  const created = await addDoc(conversationsRef, {
    type: 'client',
    subject,
    clientUid: request.clientUid,
    clientName: request.clientName || request.clientEmail || 'KLEENSURE client',
    participants: [request.clientUid, session.user.uid],
    status: 'Open',
    requestId: request.id,
    createdBy: session.user.uid,
    lastMessage: 'KLEENSURE opened this private service-request conversation.',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  return { id: created.id, requestId: request.id, subject };
}

function staffServiceConversationMarkup() {
  return `<section class="client-conversation"><div class="client-conversation-title"><div><h3>Private conversation</h3><p>Only this client and KLEENSURE Admin / Office can access these messages.</p></div><span class="client-lock">PRIVATE</span></div><div class="client-message-list" id="client-message-list"><p class="muted">Loading private messages…</p></div><form class="client-message-compose" id="client-message-form"><textarea name="message" maxlength="4000" required placeholder="Write a message to the client…"></textarea><button class="btn primary" type="submit">Send message</button></form></section>`;
}

function listenToServiceConversation(conversationId, content) {
  const host = $('#client-message-list', content);
  if (!host) return () => {};
  const messagesQuery = query(collection(db, 'conversations', conversationId, 'messages'), orderBy('createdAt', 'asc'), limit(200));
  return onSnapshot(messagesQuery, snapshot => {
    host.innerHTML = snapshot.docs.map(item => {
      const message = item.data();
      return `<article class="client-message"><p>${esc(message.message || '')}</p><small>${esc(message.senderName || (message.senderRole === 'office' ? 'KLEENSURE Office' : 'KLEENSURE Admin'))} · ${esc(dateText(message.createdAt))}</small></article>`;
    }).join('') || '<p class="muted">No messages yet. Send a message to begin.</p>';
    host.scrollTop = host.scrollHeight;
  }, error => {
    host.innerHTML = `<p class="form-message">Unable to load private messages: ${esc(error.message)}</p>`;
  });
}

async function sendServiceConversationMessage(conversation, session, form) {
  const message = String(new FormData(form).get('message') || '').trim();
  if (!message) return;
  const button = form.querySelector('button[type="submit"]');
  if (button) button.disabled = true;
  try {
    await addDoc(collection(db, 'conversations', conversation.id, 'messages'), {
      message,
      senderUid: session.user.uid,
      senderName: session.profile.displayName || session.user.email,
      senderRole: session.profile.role,
      createdAt: serverTimestamp()
    });
    await updateDoc(doc(db, 'conversations', conversation.id), {
      lastMessage: message.slice(0, 180),
      updatedAt: serverTimestamp()
    });
    form.reset();
  } catch (error) {
    toast(`Message not sent: ${error.message}`, 'error');
  } finally {
    if (button) button.disabled = false;
  }
}


function reportDefaultProcedures(request) {
  const kind = `${request.serviceType || ''} ${(Array.isArray(request.scope) ? request.scope.join(' ') : request.scope || '')}`.toLowerCase();
  if (kind.includes('carpet')) return [
    'CARPET CLEANING',
    'a) Inspection and vacuuming of the designated carpeted areas',
    'b) Spot treatment of identified stains, where applicable',
    'c) Application of the approved cleaning solution / dry-foam method, as applicable',
    'd) Deep cleaning or extraction according to the approved scope',
    'e) Grooming / pile setting and proper drying, where applicable',
    'f) Final inspection and turnover'
  ].join('\n');
  if (kind.includes('upholstery') || kind.includes('chair')) return [
    'CHAIR / UPHOLSTERY CLEANING',
    'a) Inspection and vacuuming of the designated chairs / upholstery',
    'b) Spot treatment of identified stains, where applicable',
    'c) Application of the approved upholstery cleaning solution',
    'd) Appropriate extraction / wiping and detailing',
    'e) Proper drying and final inspection'
  ].join('\n');
  const scope = Array.isArray(request.scope) ? request.scope : [];
  const lines = scope.length ? scope.map((item, index) => `${index + 1}) ${item} — completed as confirmed onsite`) : [
    '1) Inspection and preparation of designated areas',
    '2) Removal of loose dust and debris from agreed surfaces',
    '3) Cleaning and sanitation of approved areas and fixtures',
    '4) Final quality inspection and site turnover'
  ];
  return ['CLEANING ACTIVITIES PERFORMED', ...lines].join('\n');
}

function reportDefaultMeasurements(request) {
  const clientItems = Array.isArray(request.cleaningItems) ? request.cleaningItems : [];
  const rows = clientItems.filter(item => item && (item.item || item.location)).map(item => {
    const description = [item.item, item.location, item.notes].filter(Boolean).join(' — ');
    const quantity = item.quantity === null || item.quantity === undefined || item.quantity === '' ? 'To be confirmed onsite' : item.quantity;
    return `${description} | ${quantity} | ${item.unit || 'UNIT'}`;
  });
  if (rows.length) return rows.join('\n');
  if (request.areaSqm !== null && request.areaSqm !== undefined && request.areaSqm !== '') rows.push(`General service area | ${request.areaSqm} | SQ.M.`);
  if (request.floorCount !== null && request.floorCount !== undefined && request.floorCount !== '') rows.push(`Floors covered | ${request.floorCount} | FLOOR(S)`);
  if (request.roomCount !== null && request.roomCount !== undefined && request.roomCount !== '') rows.push(`Rooms / offices | ${request.roomCount} | PCS`);
  if (request.restroomCount !== null && request.restroomCount !== undefined && request.restroomCount !== '') rows.push(`Restrooms | ${request.restroomCount} | PCS`);
  if (!rows.length) rows.push('Area / item description | To be measured onsite | UNIT');
  return rows.join('\n');
}

function parseReportMeasurements(value) {
  return String(value || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => {
    const parts = line.split('|').map(part => part.trim());
    return { description: parts[0] || '', quantity: parts[1] || '', unit: parts[2] || '' };
  });
}

function serviceReportPanelMarkup(request, report = null, feedback = null) {
  const today = new Date().toISOString().slice(0, 10);
  const val = (key, fallback = '') => esc(report?.[key] ?? fallback);
  const ready = String(request.status || '').toLowerCase() === 'completed';
  const feedbackHtml = feedback ? `
    <section class="client-feedback-review"><div class="client-conversation-title"><div><h3>Client feedback received</h3><p>${esc(dateText(feedback.submittedAt))}</p></div><span class="client-lock">RECEIVED</span></div>
      <div class="client-detail-grid">${[
        ['Arrived on time', feedback.arrivedOnTime], ['Courteous and polite', feedback.courteous], ['Professional and neat', feedback.professional],
        ['Proper uniform', feedback.uniform], ['Supervisor inspection', feedback.supervisorInspection], ['Tasks performed as expected', feedback.tasksAsExpected],
        ['No damage / service issue', feedback.noDamage], ['Overall satisfaction', feedback.satisfaction], ['Other services of interest', feedback.otherServices],
        ['Comments', feedback.comments], ['Suggestions', feedback.suggestions]
      ].map(([label, value]) => `<div><small>${esc(label)}</small><b>${esc(value || '—')}</b></div>`).join('')}</div>
    </section>` : '<p class="muted">No client feedback has been submitted yet.</p>';
  return `<section class="client-document-editor">
    <div class="client-conversation-title"><div><h3>Cleaning Service Report</h3><p>Formal service report based on verified work completed onsite. Complete and issue this after the service is finished.</p></div><span class="client-lock">${report ? 'SAVED REPORT' : 'DOCUMENT'}</span></div>
    ${!ready ? '<div class="client-document-warning">Set the request status to <b>Completed</b> and save the request update before issuing the final service report. You may preview a draft meanwhile.</div>' : '<div class="client-document-success">Request marked Completed. Review all measurements and actual work performed before issuing the report.</div>'}
    <div class="client-staff-actions client-report-fields">
      <label class="client-field"><span>Report number</span><input id="report-number" value="${val('reportNumber', `KLS-${request.id.slice(0, 8).toUpperCase()}`)}" maxlength="60"></label>
      <label class="client-field"><span>Actual service date</span><input id="report-service-date" type="date" value="${val('serviceDate', request.preferredDate || today)}" required></label>
      <label class="client-field"><span>Attention / client representative</span><input id="report-attention" value="${val('attentionName', request.clientName || '')}" maxlength="140"></label>
      <label class="client-field"><span>Company / organization</span><input id="report-company" value="${val('companyName', request.companyName || '')}" maxlength="160"></label>
      <label class="client-field wide"><span>Client / site address</span><input id="report-address" value="${val('attentionAddress', [request.siteAddress, request.city, request.postalCode].filter(Boolean).join(', '))}" maxlength="300"></label>
      <label class="client-field"><span>Service performed</span><input id="report-service-type" value="${val('serviceType', request.serviceType || '')}" maxlength="160"></label>
      <label class="client-field"><span>Site / facility</span><input id="report-site" value="${val('siteName', request.siteName || '')}" maxlength="160"></label>
      <label class="client-field wide"><span>Floor / area composition</span><input id="report-composition" value="${val('composition', reportDefaultComposition(request))}" maxlength="500"></label>
      <label class="client-field wide"><span>Measurements / quantity table — one row per line: Description | Quantity | Unit</span><textarea id="report-measurements" rows="5" placeholder="Carpet | 1,648.73 | SQ.FT.">${val('measurementsText', report?.measurements?.map(row => `${row.description} | ${row.quantity} | ${row.unit}`).join('\n') || reportDefaultMeasurements(request))}</textarea></label>
      <label class="client-field wide"><span>Cleaning activities actually performed — one item per line</span><textarea id="report-procedures" rows="8">${val('proceduresText', report?.procedures?.join('\n') || reportDefaultProcedures(request))}</textarea></label>
      <label class="client-field"><span>Assisted by</span><input id="report-assisted-by" value="${val('assistedBy')}" maxlength="140" placeholder="Printed name"></label>
      <label class="client-field"><span>Supervised by — KLEENSURE Supervisor / Leadman</span><input id="report-supervisor" value="${val('supervisorName')}" maxlength="140" placeholder="Printed name"></label>
      <label class="client-field"><span>Acknowledged by — client representative</span><input id="report-acknowledged-by" value="${val('acknowledgedBy', request.clientName || '')}" maxlength="140"></label>
      <label class="client-field"><span>Client representative's position</span><input id="report-acknowledged-position" value="${val('acknowledgedPosition')}" maxlength="120"></label>
      <label class="client-field wide"><span>Additional completion notes</span><textarea id="report-completion-notes" rows="3">${val('completionNotes')}</textarea></label>
    </div>
    <div class="client-document-actions">
      <button class="btn secondary" type="button" id="print-feedback-form">Print customer feedback form</button>
      <button class="btn secondary" type="button" id="preview-service-report">Preview / Print report</button>
      <button class="btn primary" type="button" id="save-service-report" ${ready ? '' : 'disabled'}>${report ? 'Update and issue report' : 'Save and issue report'}</button>
    </div>
    ${report ? `<p class="muted">Last issued ${esc(dateText(report.issuedAt || report.updatedAt))} · ${esc(report.reportNumber || '')}</p>` : ''}
    <div class="client-feedback-review-wrap"><h3>Customer Feedback</h3>${feedbackHtml}</div>
  </section>`;
}

function collectServiceReport(request, session, host) {
  const value = id => String($(`#${id}`, host)?.value || '').trim();
  const measurementsText = value('report-measurements');
  const proceduresText = value('report-procedures');
  return {
    requestId: request.id,
    clientUid: request.clientUid,
    clientName: request.clientName || '',
    reportNumber: value('report-number'),
    serviceDate: value('report-service-date'),
    attentionName: value('report-attention'),
    companyName: value('report-company'),
    attentionAddress: value('report-address'),
    serviceType: value('report-service-type'),
    siteName: value('report-site'),
    composition: value('report-composition'),
    clientCleaningItems: Array.isArray(request.cleaningItems) ? request.cleaningItems.map(item => ({
      location: String(item.location || ''), item: String(item.item || ''),
      quantity: item.quantity ?? null, unit: String(item.unit || ''), notes: String(item.notes || '')
    })) : [],
    measurementsText,
    measurements: parseReportMeasurements(measurementsText),
    proceduresText,
    procedures: proceduresText.split(/\r?\n/).map(line => line.trim()).filter(Boolean),
    assistedBy: value('report-assisted-by'),
    supervisorName: value('report-supervisor'),
    acknowledgedBy: value('report-acknowledged-by'),
    acknowledgedPosition: value('report-acknowledged-position'),
    completionNotes: value('report-completion-notes'),
    documentType: 'cleaning-service-report',
    generatedBy: session.user.uid,
    generatedByName: session.profile.displayName || session.user.email,
    generatedByRole: session.profile.role
  };
}

function printKleensureServiceReport(report, logoUrl) {
  const win = window.open('', '_blank', 'width=1000,height=800');
  if (!win) { toast('Please allow pop-ups to preview or print the service report.', 'warning'); return; }
  const escHtml = value => esc(value || '—');
  const measurements = (report.measurements || []).map(row => `<tr><td>${escHtml(row.description)}</td><td>${escHtml(row.quantity)}</td><td>${escHtml(row.unit)}</td></tr>`).join('');
  const clientItems = (report.clientCleaningItems || []).map(item => `<tr><td>${escHtml(item.location)}</td><td>${escHtml(item.item)}</td><td>${escHtml(item.quantity ?? '—')}</td><td>${escHtml(item.unit)}</td><td>${escHtml(item.notes)}</td></tr>`).join('');
  const procedures = (report.procedures || []).map(line => `<li>${escHtml(line)}</li>`).join('');
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${escHtml(report.reportNumber)} - KLEENSURE Service Report</title><style>
    @page{size:A4;margin:16mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#1c293a;font-size:11px;line-height:1.55;margin:0}.sheet{width:100%;max-width:780px;margin:0 auto}.brand{display:flex;align-items:center;justify-content:space-between;border-bottom:3px solid #e5b52d;padding-bottom:12px;margin-bottom:18px}.brand img{width:210px;max-height:76px;object-fit:contain;object-position:left}.brand-right{text-align:right;color:#667387;font-size:9px}.title{text-align:center;font-weight:800;font-size:16px;letter-spacing:.09em;margin:15px 0}.ref{text-align:right;font-size:9px;color:#59687a}.attention{border-left:3px solid #e5b52d;padding:9px 12px;background:#f8f9fb;margin:15px 0}.intro{margin:12px 0 18px}.section-title{font-weight:800;background:#f4d56b;padding:6px 8px;margin:16px 0 0;text-transform:uppercase;font-size:10px}table{border-collapse:collapse;width:100%;margin:0 0 14px}th,td{border:1px solid #9da7b4;padding:7px 8px;text-align:left}th{background:#f7f8fa;font-size:9px;text-transform:uppercase}td{height:25px}.scope-table td{font-size:9px}.procedures{padding:10px 14px;border:1px solid #d8dee7}.procedures ul{padding-left:18px;margin:5px 0}.procedures li{margin:3px 0;white-space:pre-wrap}.notes{border:1px solid #d8dee7;padding:10px;min-height:38px;white-space:pre-wrap}.signatures{display:grid;grid-template-columns:1fr 1fr;gap:30px;margin-top:34px}.sig{padding-top:28px;text-align:center;border-top:1px solid #596579}.sig b{display:block;font-size:10px}.sig small{display:block;color:#657287;font-size:9px}.footer{border-top:1px solid #c9d0d9;margin-top:26px;padding-top:9px;text-align:center;color:#647286;font-size:9px}.actions{display:flex;justify-content:flex-end;gap:8px;margin:12px auto;max-width:780px}.actions button{padding:8px 13px;border:0;border-radius:6px;background:#1d4ed8;color:#fff;font-weight:700}@media print{.actions{display:none}.sheet{max-width:none}}
    </style></head><body><div class="actions"><button onclick="window.print()">Print / Save as PDF</button></div><main class="sheet"><header class="brand"><img src="${logoUrl}" alt="KLEENSURE"><div class="brand-right"><b>CLEANING SERVICES</b><br>Unit 1-B Cabasaan St., Brgy. Central Signal, Taguig City<br>Tel. (02) 8563-1058</div></header>
    <div class="ref">REPORT NO.: ${escHtml(report.reportNumber)}<br>SERVICE DATE: ${escHtml(report.serviceDate)}</div><h1 class="title">CLEANING SERVICE REPORT</h1>
    <section class="attention"><b>ATTENTION:</b> ${escHtml(report.attentionName)}<br><b>COMPANY / ORGANIZATION:</b> ${escHtml(report.companyName)}<br><b>SERVICE SITE:</b> ${escHtml(report.siteName)}<br><b>ADDRESS:</b> ${escHtml(report.attentionAddress)}</section>
    <p class="intro">This is to formally submit our service report for <b>${escHtml(report.serviceType)}</b> conducted at <b>${escHtml(report.siteName)}</b> on <b>${escHtml(report.serviceDate)}</b>.</p>
    <p>KLEENSURE personnel attended to the agreed cleaning scope. The following areas, measurements, and activities are recorded based on the service details verified by the assigned team.</p>
    <div class="section-title">Composition: ${escHtml(report.composition)}</div>
    <div class="section-title">Client-identified areas and items included in the service</div><table class="scope-table"><thead><tr><th>Floor / Location</th><th>Item / Area to be cleaned</th><th>Quantity</th><th>Unit</th><th>Specific details</th></tr></thead><tbody>${clientItems || '<tr><td colspan="5">No itemized cleaning scope was supplied.</td></tr>'}</tbody></table>
    <div class="section-title">Verified measurements / quantity</div><table><thead><tr><th>Description</th><th>Measurement / Quantity</th><th>Unit</th></tr></thead><tbody>${measurements || '<tr><td colspan="3">No measurement details recorded.</td></tr>'}</tbody></table>
    <div class="section-title">Cleaning activities performed</div><div class="procedures"><ul>${procedures || '<li>No activities recorded.</li>'}</ul></div>
    <div class="section-title">Completion notes</div><div class="notes">${escHtml(report.completionNotes)}</div>
    <div class="signatures"><div class="sig"><b>ASSISTED BY</b>${escHtml(report.assistedBy)}<small>Printed Name Over Signature</small></div><div class="sig"><b>SUPERVISED BY</b>${escHtml(report.supervisorName)}<small>KLEENSURE SUPERVISOR / LEADMAN<br>Printed Name Over Signature</small></div><div class="sig"><b>ACKNOWLEDGED BY</b>${escHtml(report.acknowledgedBy)}<small>${escHtml(report.acknowledgedPosition)}<br>Client Representative</small></div><div class="sig"><b>DATE ACKNOWLEDGED</b><small>Signature / Date</small></div></div>
    <footer class="footer">KLEENSURE CLEANING SERVICES · Unit 1-B Cabasaan St., Brgy. Central Signal, Taguig City · Tel. (02) 8563-1058</footer></main><script>window.addEventListener('load',()=>setTimeout(()=>window.print(),350));</script></body></html>`;
  win.document.open(); win.document.write(html); win.document.close();
}

function printKleensureFeedbackForm(request, logoUrl, report = {}) {
  const win = window.open('', '_blank', 'width=1000,height=800');
  if (!win) { toast('Please allow pop-ups to print the customer feedback form.', 'warning'); return; }
  const questions = [
    { letter: 'A', question: 'Did the KLEENSURE crew arrive on time?', type: 'yesno' },
    { letter: 'B', question: 'Were the KLEENSURE crew courteous and polite?', type: 'yesno' },
    { letter: 'C', question: 'Did the KLEENSURE crew appear professional and neat?', type: 'yesno' },
    { letter: 'D', question: 'Did the KLEENSURE crew wear their proper uniform?', type: 'yesno' },
    { letter: 'E', question: 'Did the KLEENSURE supervisor inspect the area thoroughly?', type: 'yesno' },
    { letter: 'F', question: 'Was the KLEENSURE crew able to perform their duties as expected?', type: 'rating' },
    { letter: 'G', question: 'Have you inspected the serviced areas and confirmed that no property was broken, damaged, or lost during the service?', type: 'yesno' },
    { letter: 'H', question: 'Compared with other cleaning service providers, including doing the cleaning yourself, how would you rate the cleaning of your carpet and upholstery?', type: 'rating' }
  ];
  const answerOptions = type => type === 'rating'
    ? '<span>Excellent ____</span><span>Satisfactory ____</span><span>Needs Improvement ____</span>'
    : '<span>Yes ____</span><span>No ____</span>';
  const rows = questions.map(item => `<tr><td class="question"><b>${item.letter}.</b> ${esc(item.question)}</td><td class="answers">${answerOptions(item.type)}</td></tr>`).join('');
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>KLEENSURE Customer Satisfaction and Feedback Form</title><style>
    @page{size:A4;margin:14mm}*{box-sizing:border-box}body{font:10.5px Arial,Helvetica,sans-serif;color:#202a38;line-height:1.45;margin:0}.sheet{max-width:780px;margin:0 auto}.brand{display:flex;align-items:center;justify-content:space-between;gap:18px;border-bottom:3px solid #e5b52d;padding:0 0 10px}.brand img{width:205px;max-height:66px;object-fit:contain;object-position:left center}.brand-meta{text-align:right;color:#5e6b7c;font-size:9px;line-height:1.5}.document-title{text-align:center;font-size:15px;letter-spacing:.06em;margin:15px 0 12px;color:#1c2a3d}.letter{border:1px solid #d8dee7;padding:13px 15px;margin:0 0 13px}.letter p{margin:0 0 8px}.letter .salutation{font-weight:700}.signature{margin-top:10px}.signature strong{display:block;margin-top:3px}.signature span{color:#5c6878;font-size:9.5px}.client-meta{display:grid;grid-template-columns:1fr 1fr;gap:7px 18px;padding:10px 12px;background:#f6f8fb;border:1px solid #e3e8ef;margin:12px 0}.meta-field{border-bottom:1px solid #adb7c5;padding:2px 0 5px;min-height:22px}.meta-field b{font-size:9px;color:#67758a;text-transform:uppercase;margin-right:5px}.survey-heading{font-size:12px;font-weight:800;margin:13px 0 7px;padding-bottom:5px;border-bottom:1px solid #b8c1cd}.instructions{margin:0 0 8px;color:#596779}.survey{width:100%;border-collapse:collapse}.survey td{border:1px solid #aeb7c3;padding:8px 9px;vertical-align:middle}.survey .question{width:59%}.survey .answers{width:41%;white-space:normal}.answers span{display:inline-block;margin:2px 7px 2px 0;white-space:nowrap;font-size:9.5px}.comments{margin-top:11px}.comments b{display:block;margin-bottom:4px}.writing-line{height:23px;border-bottom:1px solid #aeb7c3}.customer-signature{display:grid;grid-template-columns:1.2fr 1fr 1fr;gap:15px;margin-top:17px}.customer-signature div{border-bottom:1px solid #68768a;padding:18px 3px 4px;font-size:9px;color:#67758a}.footer{border-top:1px solid #cbd2dc;margin-top:20px;padding-top:8px;text-align:center;color:#68768b;font-size:8.5px}.print-actions{display:flex;justify-content:flex-end;margin:10px auto;max-width:780px}.print-actions button{border:0;border-radius:5px;background:#1d4ed8;color:#fff;font-weight:700;padding:8px 14px}@media print{.print-actions{display:none}.sheet{max-width:none}}
  </style></head><body><div class="print-actions"><button onclick="window.print()">Print / Save as PDF</button></div><main class="sheet">
    <header class="brand"><img src="${logoUrl}" alt="KLEENSURE"><div class="brand-meta"><b>KLEENSURE CLEANING SERVICES</b><br>Unit 1-B Cabasaan St., Brgy. Central Signal, Taguig City<br>Tel. (02) 8563-1058</div></header>
    <h1 class="document-title">CUSTOMER SATISFACTION AND FEEDBACK FORM</h1>
    <section class="letter"><p class="salutation">Dear Valued Customer,</p><p>Thank you for choosing KLEENSURE for your professional carpet and upholstery cleaning requirements. We value the trust you place in our team. Every service engagement is an opportunity for us to demonstrate our commitment to quality, dependable service, and continuous improvement.</p><p>Your honest feedback is important to us. It helps us review our performance and continually improve the quality of our cleaning services. We appreciate the opportunity to serve you and look forward to assisting you again.</p><p class="signature">Sincerely yours,<strong>Joey Reyes</strong><span>Chief Executive Officer<br>KLEENSURE Cleaning Services</span></p></section>
    <section class="client-meta"><div class="meta-field"><b>Client / Company:</b> ${esc(request.companyName || request.clientName || '')}</div><div class="meta-field"><b>Contact Person:</b> ${esc(request.clientName || '')}</div><div class="meta-field"><b>Service:</b> ${esc(request.serviceType || 'Carpet and upholstery cleaning')}</div><div class="meta-field"><b>Service Site:</b> ${esc(request.siteName || '')}</div><div class="meta-field"><b>Service Address:</b> ${esc([request.siteAddress, request.city, request.postalCode].filter(Boolean).join(', '))}</div><div class="meta-field"><b>Service Date:</b> ${esc(report.serviceDate || request.serviceDate || request.preferredDate || '')}</div><div class="meta-field"><b>Service Time:</b> ${esc(request.serviceTime || request.preferredTime || '')}</div></section>
    <h2 class="survey-heading">CUSTOMER SERVICE EVALUATION</h2><p class="instructions">Please mark the answer that best reflects your experience with the service provided.</p>
    <table class="survey"><tbody>${rows}</tbody></table>
    <section class="comments"><b>I. Comments and Suggestions</b><div class="writing-line"></div><div class="writing-line"></div><div class="writing-line"></div><div class="writing-line"></div></section>
    <p style="margin:13px 0 4px"><b>Machine and equipment inspected by:</b></p><div class="writing-line"></div>
    <section class="customer-signature"><div>Customer Name</div><div>Signature</div><div>Date</div></section>
    <footer class="footer">KLEENSURE CLEANING SERVICES · Unit 1-B Cabasaan St., Brgy. Central Signal, Taguig City · Tel. (02) 8563-1058</footer>
  </main><script>window.addEventListener('load',()=>setTimeout(()=>window.print(),350));</script></body></html>`;
  win.document.open(); win.document.write(html); win.document.close();
}

export async function renderStaffClientRequests(session, content) {
  let rows = [];
  try {
    // This is the exact collection written by the separately deployed Client Portal.
    const snapshot = await getDocs(query(collection(db, 'serviceRequests'), orderBy('createdAt', 'desc'), limit(200)));
    rows = snapshot.docs.map(item => ({ id: item.id, ...item.data() }));
  } catch (error) {
    content.innerHTML = `<div class="client-empty"><h3>Unable to load client requests</h3><p>${esc(error.message)}. Check that the updated Firestore rules have been published and that your staff profile has the Admin or Office role.</p></div>`;
    return;
  }

  let selected = rows[0] || null;
  let activeConversation = null;
  let stopMessages = null;
  content.innerHTML = `<div class="section-toolbar"><div><h2>Client service requests</h2><p class="muted">Review standalone Client Portal submissions, prepare quotations, coordinate schedules and message clients privately.</p></div><span class="client-lock">ADMIN / OFFICE ONLY</span></div>
    <div class="client-request-workspace staff-workspace"><aside class="client-request-sidebar"><h3>All requests <span>${rows.length}</span></h3><div id="staff-request-list">${rows.map(item => staffServiceRequestCard(item, selected?.id)).join('') || '<p class="muted">No client requests yet. New submissions from the separate Client Portal will appear here.</p>'}</div></aside>
    <section class="client-request-main" id="staff-request-detail">${selected ? '<p class="muted">Opening request details…</p>' : '<div class="client-empty"><h3>No service requests yet</h3><p>New client submissions from the standalone Client Portal will appear here.</p></div>'}</section></div>`;

  const list = $('#staff-request-list', content);
  list.addEventListener('click', async event => {
    const button = event.target.closest('[data-request]');
    if (!button) return;
    const found = rows.find(item => item.id === button.dataset.request);
    if (!found) return;
    selected = found;
    list.innerHTML = rows.map(item => staffServiceRequestCard(item, selected.id)).join('');
    await showSelected();
  });

  async function showSelected() {
    const host = $('#staff-request-detail', content);
    if (!host || !selected) return;
    if (stopMessages) { stopMessages(); stopMessages = null; }
    activeConversation = null;
    let currentReport = null;
    let currentFeedback = null;
    try {
      const [reportSnap, feedbackSnap] = await Promise.all([
        getDoc(doc(db, 'serviceDocuments', selected.id)),
        selected.clientUid ? getDoc(doc(db, 'serviceDocuments', selected.id, 'feedback', selected.clientUid)) : Promise.resolve(null)
      ]);
      currentReport = reportSnap?.exists() ? reportSnap.data() : null;
      currentFeedback = feedbackSnap?.exists() ? feedbackSnap.data() : null;
    } catch (error) {
      console.warn('Service document / feedback lookup:', error);
    }
    host.innerHTML = `${staffServiceRequestSummary(selected)}${serviceReportPanelMarkup(selected, currentReport, currentFeedback)}${staffServiceConversationMarkup()}`;
    try {
      activeConversation = await getOrCreateServiceConversation(selected, session);
      stopMessages = listenToServiceConversation(activeConversation.id, content);
    } catch (error) {
      const messageHost = $('#client-message-list', content);
      if (messageHost) messageHost.innerHTML = `<p class="form-message">Unable to open conversation: ${esc(error.message)}</p>`;
    }

    const messageForm = $('#client-message-form', host);
    if (messageForm) messageForm.onsubmit = event => {
      event.preventDefault();
      if (activeConversation) sendServiceConversationMessage(activeConversation, session, messageForm);
    };

    $('#save-request-update', host)?.addEventListener('click', async event => {
      const button = event.currentTarget;
      const status = $('#staff-request-status', host).value;
      const amountText = $('#staff-quote-amount', host).value.trim();
      const notes = $('#staff-quote-notes', host).value.trim();
      const amount = amountText === '' ? null : Number(amountText);
      if (amount !== null && (!Number.isFinite(amount) || amount < 0)) {
        toast('Enter a valid quotation amount.', 'warning');
        return;
      }
      if (status === 'Quoted' && amount === null) {
        toast('Enter the quotation amount before sending a quotation.', 'warning');
        return;
      }
      button.disabled = true;
      try {
        await updateDoc(doc(db, 'serviceRequests', selected.id), {
          status,
          quotationAmount: amount,
          quotationNotes: notes,
          updatedAt: serverTimestamp(),
          lastUpdatedBy: session.user.uid
        });
        selected = { ...selected, status, quotationAmount: amount, quotationNotes: notes };
        const index = rows.findIndex(item => item.id === selected.id);
        if (index >= 0) rows[index] = selected;
        list.innerHTML = rows.map(item => staffServiceRequestCard(item, selected.id)).join('');
        await logActivity(session, 'Updated client service request', `${selected.id} · ${status}`);
        toast('Client request updated. The client can now see the latest status and quotation.', 'success');
        await showSelected();
      } catch (error) {
        console.error('Client request update failed:', error);
        toast(`Unable to update request: ${error.message}. Confirm that the published Firestore rules allow Admin / Office updates to serviceRequests.`, 'error');
      } finally {
        button.disabled = false;
      }
    });

    const reportFormValues = () => collectServiceReport(selected, session, host);
    $('#preview-service-report', host)?.addEventListener('click', () => {
      const report = reportFormValues();
      if (!report.serviceDate || !report.attentionName || !report.serviceType || !report.siteName) {
        toast('Complete the client, service, site, and service date fields before previewing.', 'warning'); return;
      }
      const logoUrl = new URL('../assets/images/kleensure-logo.webp', window.location.href).href;
      printKleensureServiceReport(report, logoUrl);
    });
    $('#print-feedback-form', host)?.addEventListener('click', () => {
      const logoUrl = new URL('../assets/images/kleensure-logo.webp', window.location.href).href;
      printKleensureFeedbackForm(selected, logoUrl, currentReport || {});
    });
    $('#save-service-report', host)?.addEventListener('click', async event => {
      const button = event.currentTarget;
      if (String(selected.status || '').toLowerCase() !== 'completed') {
        toast('Mark the request Completed and save the request update before issuing the final service report.', 'warning'); return;
      }
      const report = reportFormValues();
      if (!report.serviceDate || !report.attentionName || !report.serviceType || !report.siteName || !report.measurements.length || !report.procedures.length) {
        toast('Complete the required service report fields, including measurements and actual work performed.', 'warning'); return;
      }
      button.disabled = true;
      try {
        const reportRef = doc(db, 'serviceDocuments', selected.id);
        const existing = await getDoc(reportRef);
        await setDoc(reportRef, {
          ...report,
          issued: true,
          issuedAt: serverTimestamp(),
          createdAt: existing.exists() ? (existing.data().createdAt || serverTimestamp()) : serverTimestamp(),
          updatedAt: serverTimestamp()
        }, { merge: true });
        toast('Cleaning Service Report saved and issued to the client portal.', 'success');
        await showSelected();
      } catch (error) {
        console.error('Service report save failed:', error);
        toast(`Unable to issue service report: ${error.message}. Check the published serviceDocuments Firestore rules.`, 'error');
      } finally {
        button.disabled = false;
      }
    });
  }

  if (selected) await showSelected();
}

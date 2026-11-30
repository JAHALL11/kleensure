import { addDoc, collection, serverTimestamp } from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js';
import { db } from './app-firebase.js';
export const $=(s,root=document)=>root.querySelector(s);
export const $$=(s,root=document)=>[...root.querySelectorAll(s)];
export function esc(v=''){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
export function dateText(v){if(!v)return '—';const d=v?.toDate?v.toDate():new Date(v);return Number.isNaN(d.getTime())?'—':d.toLocaleString();}
export function toast(message,type='info'){let host=$('#toast-host');if(!host){host=document.createElement('div');host.id='toast-host';document.body.append(host);}const el=document.createElement('div');el.className=`toast ${type}`;el.textContent=message;host.append(el);setTimeout(()=>el.remove(),4200);}
export async function logActivity(session,action,details=''){try{await addDoc(collection(db,'activityLogs'),{actorUid:session.user.uid,actorName:session.profile.displayName||session.user.email,actorRole:session.profile.role,action,details,createdAt:serverTimestamp()});}catch(e){console.warn('Activity log write failed',e);}}
export function statusPill(status='Pending'){const s=String(status).toLowerCase().replace(/[^a-z0-9]+/g,'-');return `<span class="status-pill status-${esc(s)}">${esc(status)}</span>`;}
export function emptyRow(cols,msg='No records found yet.'){return `<tr><td colspan="${cols}" class="empty-cell">${esc(msg)}</td></tr>`;}

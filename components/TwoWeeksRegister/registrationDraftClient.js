import {getFunctions,httpsCallable} from 'firebase/functions';
import {auth} from 'firebaseConfig';
import {getTwoWeeksQaServices} from 'lib/twoWeeksQaSession';
import {safeLocalDraft} from './registrationDraftPolicy.mjs';
const KEY='twoweeks_register_draft_v1';
let memory=null;
let epoch=0;
let writes=Promise.resolve();
function services() {
  const qa=typeof window!=='undefined'&&/^0100000000[1-9]$/.test(new URLSearchParams(window.location.search).get('qa') || '');
  return qa?getTwoWeeksQaServices():{auth};
}
function callable() { const svc=services();return httpsCallable(getFunctions(svc.auth.app,'asia-northeast3'),'manageTwoWeeksRegistrationDraft'); }
function storageRead() {
  try {
    const raw=window.localStorage.getItem(KEY)||window.sessionStorage.getItem(KEY);
    if(!raw)return null;
    const saved=JSON.parse(raw);
    const clean=safeLocalDraft(saved);
    // Rewrite legacy drafts immediately, discarding all old personal information.
    window.localStorage.setItem(KEY,JSON.stringify(clean));window.sessionStorage.setItem(KEY,JSON.stringify(clean));
    return Date.now()-Number(clean.updatedAt || 0)>7*86400000?null:clean;
  }catch{return null;}
}
export function readTwoWeeksDraft() {
  if(typeof window==='undefined')return null;
  const uid=services().auth.currentUser?.uid || '';
  return memory&&memory.ownerUid===uid?memory:storageRead();
}
export async function loadTwoWeeksDraft() {
  const svc=services();
  await svc.auth.authStateReady();
  const uid=svc.auth.currentUser?.uid;
  const local=storageRead();
  if(!uid){memory=local?{...local,ownerUid:''}:null;return memory;}
  try {
    const {data}=await callable()({action:'load'});
    if(svc.auth.currentUser?.uid!==uid)return null;
    memory=data.draft?{...data.draft,ownerUid:uid}:local?{...local,ownerUid:uid}:null;
    return memory;
  }catch(error) {
    // Keep text in this live tab while offline; never persist it in web storage.
    console.warn('[TwoWeeksDraft] restore unavailable:',error?.code || 'network');
    return memory?.ownerUid===uid?memory:local;
  }
}
export function writeTwoWeeksDraft(payload={}) {
  if(typeof window==='undefined')return Promise.resolve(false);
  const svc=services(),uid=svc.auth.currentUser?.uid || '';
  memory={...payload,ownerUid:uid,updatedAt:Date.now()};
  const local=safeLocalDraft(memory);
  try{window.localStorage.setItem(KEY,JSON.stringify(local));window.sessionStorage.setItem(KEY,JSON.stringify(local));}catch{/* Private mode. */}
  if(!uid)return Promise.resolve(false);
  const version=epoch;
  writes=writes.catch(()=>{}).then(async()=>{
    if(version!==epoch||svc.auth.currentUser?.uid!==uid)return false;
    try{
      const {representativePhoto:_photo,additionalPhotos:_photos,verificationDocument:_document,identityVerifiedData,...fields}=payload.form || {};
      await callable()({action:'save',screenName:payload.screenName || 'identity',flowVersion:payload.flowVersion || '',resumeAfterReverify:payload.resumeAfterReverify===true,
        form:{...fields,identityVerifiedData:{identityVerificationId:identityVerifiedData?.identityVerificationId || ''}}});return true;
    }catch(error){console.warn('[TwoWeeksDraft] save unavailable:',error?.code || 'network');return false;}
  });
  return writes;
}
export function clearTwoWeeksDraft() {
  epoch+=1;memory=null;
  if(typeof window==='undefined')return Promise.resolve();
  try{window.localStorage.removeItem(KEY);window.sessionStorage.removeItem(KEY);}catch{/* Private mode. */}
  const uid=services().auth.currentUser?.uid;
  writes=writes.catch(()=>{}).then(async()=>{if(uid&&services().auth.currentUser?.uid===uid)await callable()({action:'delete'});}).catch(()=>{});
  return writes;
}

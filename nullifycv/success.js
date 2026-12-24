(async function(){
 const params=new URLSearchParams(location.search);
 const sessionId=window.ncvCheckoutSession || params.get('session_id');
 const currency=params.get('currency');
 const currencyParam=['usd','gbp'].includes(currency)?'currency='+currency:'';
 const heading=document.querySelector('.success-title')||document.querySelector('h1');
 const status=document.getElementById('plan-expiry'),button=document.getElementById('go-btn');
 const track=(name,data)=>{if(typeof window.va==='function')window.va('event',{name,...data});};
 const safeFailure=e=>['use_original_checkout_browser','payment_not_complete','payment_not_paid','payment_reversed','subscription_not_paid','subscription_expired'].includes(e?.message)?e.message:'activation_failed';
 button.href=currencyParam?'/?'+currencyParam:'/';button.textContent='Return to the tool';
 try{
  if(!sessionId)throw new Error('No checkout reference was supplied.');
  const pending=await window.ncvPending('get');
  const r=await fetch('/api/issue-licence',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({session_id:sessionId,token:pending?.token})});
  const result=await r.json();if(!r.ok)throw new Error(result.error==='use_original_checkout_browser'?'Return using the browser where you started checkout.':'Payment could not yet be verified. Please retry or contact support with your receipt.');
  const {payload,signature}=result;
  if(payload.plan==='single'){
   if(!pending?.digest||pending.workflow_id!==payload.workflow_id)throw new Error('Your original CV reference is missing. Contact support with your receipt.');
   const records=JSON.parse(localStorage.getItem('ncv_single_licences')||'{}');records[pending.digest]={payload,signature};localStorage.setItem('ncv_single_licences',JSON.stringify(records));
  }else{
   localStorage.setItem('ncv_licence_v2',JSON.stringify({payload,signature}));
  }
  history.replaceState({},'',location.pathname);
  document.getElementById('plan-name').textContent=payload.plan==='single'?'Single CV':payload.plan==='annual'?'Annual batch access':'Existing paid plan';
  document.getElementById('plan-desc').textContent=payload.plan==='single'?'All redaction options for your selected source CV. Review, correct selections and download again.':'Paid access verified. Manage your subscription from the tool.';
  status.textContent=payload.expires?'Access through '+new Date(payload.expires).toLocaleDateString():'Access saved for this CV in this browser.';
  if(heading)heading.textContent='Your access is ready.';
  document.getElementById('activation-message').textContent='Your purchase has been verified and access saved to this browser.';
  button.href=(payload.plan==='single'?'/?activated=1&reprocess=1':'/?activated=1')+(currencyParam?'&'+currencyParam:'');
  button.textContent=payload.plan==='single'?'Review premium options & reprocess →':'Continue to the tool →';
  // Analytics is best-effort and must never affect successful licence activation.
  // A local SHA-256 marker prevents repeat conversion attempts for this checkout.
  // No checkout reference, hash, document digest or token is sent to analytics.
  try {
   // Deferred analytics can finish after verification. Access is already ready.
   if(typeof window.va!=='function' && ['loading','interactive'].includes(document.readyState)){
    await new Promise(resolve=>document.addEventListener('DOMContentLoaded',resolve,{once:true}));
   }
   if(typeof window.va==='function' && typeof crypto!=='undefined' && crypto.subtle){
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(sessionId));
    const key='ncv_purchase_event_v1_'+Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
    const emitOnce=()=>{
     if(localStorage.getItem(key)!==null)return;
     // Mark before sending. If storage is unavailable, skip analytics, not access.
     localStorage.setItem(key,'1');
     const plan=payload.plan==='single'?'single_file':'annual_batch';
     track('checkout_completed',{plan});
     track('purchase_completed',{plan});
    };
    // Serialize across same-origin tabs where Web Locks are available.
    if(typeof navigator!=='undefined' && typeof navigator.locks?.request==='function'){
     await navigator.locks.request(key,emitOnce);
    }else{
     emitOnce(); // Best-effort fallback; storage check/write is not atomic across tabs.
    }
   }
  }catch{}
 }catch(e){
  track('purchase_activation_failed',{reason:safeFailure(e)});
  if(heading)heading.textContent='Access needs attention';
  document.getElementById('activation-message').textContent='Access has not been saved. Please keep your Stripe receipt.';
  status.textContent=e.name==='QuotaExceededError'?'Payment verified, but browser storage is full. Free space and reopen your Stripe return link, or contact support.':e.message;
  const a=document.createElement('a');a.href='mailto:support@nullifycv.com?subject=Payment%20access%20help';a.textContent='Contact support';status.appendChild(document.createElement('br'));status.appendChild(a);
 }
})();

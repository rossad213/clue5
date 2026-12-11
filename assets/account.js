/* Clue5 optional accounts. Guest play and local records always work without signing in.
   Public Supabase publishable key is intentionally client-visible. RLS protects user rows. */
(()=>{
 'use strict';
 const ROOT='https://rkzznvepvlzmkygcijda.supabase.co';
 const KEY='sb_publishable__knST15J5uSLdlgvJlAo0A_f5yryzVF';
 const AUTH='clue5-account-session-v1',PREF='clue5-account-preferences-v1',TABLE=ROOT+'/rest/v1/clue5_profiles';
 const button=document.getElementById('accountButton'),settingsButton=document.getElementById('settingsButton');
 if(!button||!settingsButton)return;
 let session=null,refreshPromise=null,syncTimer=null,cloudBusy=false,modal=null;
 const pref=(()=>{try{return JSON.parse(localStorage.getItem(PREF))||{}}catch{return {}}})();
 const text=(s)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function savePref(){try{localStorage.setItem(PREF,JSON.stringify(pref))}catch{}}
 function setMotion(){document.documentElement.classList.toggle('clue5-less-motion',!!pref.reducedMotion)}
 setMotion();
 function notify(message,bad=false){const area=document.getElementById('accountMessage');if(area){area.textContent=message;area.className='account-message'+(bad?' bad':'')}}
 function renderButton(){button.textContent=session?.user?.email?'◉ '+String(session.user.email).split('@')[0].slice(0,18):'♙ Sign in';button.title=session?.user?.email?'Clue5 account: '+session.user.email:'Sign in to save Clue5 progress across devices'}
 function persistSession(value){session=value||null;try{if(session)localStorage.setItem(AUTH,JSON.stringify(session));else localStorage.removeItem(AUTH)}catch{}renderButton()}
 async function request(path,opts={}){
  const r=await fetch(ROOT+'/auth/v1/'+path,{...opts,headers:{apikey:KEY,'Content-Type':'application/json',...(opts.headers||{})}});
  const v=await r.json().catch(()=>({}));
  if(!r.ok)throw Error(v.msg||v.error_description||v.message||v.error||'Account service unavailable');
  return v;
 }
 async function activeToken(){
  if(!session?.access_token)return null;
  if(Date.now()<Number(session.expires_at||0)*1000-65000)return session.access_token;
  if(refreshPromise)return refreshPromise;
  refreshPromise=(async()=>{
   if(!session?.refresh_token)return null;
   try{
    const r=await request('token?grant_type=refresh_token',{method:'POST',body:JSON.stringify({refresh_token:session.refresh_token})});
    persistSession({...r,expires_at:Math.floor(Date.now()/1000)+Number(r.expires_in||3600)});
    return session.access_token;
   }catch{persistSession(null);return null}
  })();
  try{return await refreshPromise}finally{refreshPromise=null}
 }
 function snapshot(){return {daily:data.daily||{},dailySessions:data.dailySessions||{},practice:Math.max(0,Number(data.practice)||0),practiceSeen:Array.isArray(data.practiceSeen)?data.practiceSeen:[],practiceSchema:2}}
 function safeDaily(record){return record&&typeof record==='object'&&!Array.isArray(record)?record:null}
 function mergeRecords(remote,local){
  const r=remote&&typeof remote==='object'?remote:{},l=local&&typeof local==='object'?local:{};
  const daily={...(r.daily||{})};for(const [day,rec] of Object.entries(l.daily||{})){
   if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!safeDaily(rec))continue;
   const old=safeDaily(daily[day]);const oldProgress=(old?.done?100:0)+Number(old?.clue||0)+Number(old?.used||0);
   const newProgress=(rec.done?100:0)+Number(rec.clue||0)+Number(rec.used||0);
   if(!old||newProgress>=oldProgress)daily[day]=rec;
  }
  const tokens={...(r.dailySessions||{}),...(l.dailySessions||{})};
  return {daily,dailySessions:tokens,practice:Math.max(Number(r.practice)||0,Number(l.practice)||0),
   practiceSeen:[...new Set([...(Array.isArray(r.practiceSeen)?r.practiceSeen:[]),...(Array.isArray(l.practiceSeen)?l.practiceSeen:[])])].filter(Number.isInteger).slice(0,5000),practiceSchema:2};
 }
 async function cloudCall(method,body=null,query=''){
  const token=await activeToken();if(!token)throw Error('Please sign in again');
  const response=await fetch(TABLE+query,{method,headers:{apikey:KEY,Authorization:'Bearer '+token,'Content-Type':'application/json',...(method==='POST'?{Prefer:'resolution=merge-duplicates,return=minimal'}:{})},body:body?JSON.stringify(body):undefined,cache:'no-store'});
  if(!response.ok)throw Error('Cloud sync unavailable ('+response.status+')');
  if(method==='GET')return response.json();
 }
 async function syncNow(show=false){
  if(!session?.user?.id||cloudBusy)return;
  cloudBusy=true;
  try{
   const rows=await cloudCall('GET',null,'?user_id=eq.'+encodeURIComponent(session.user.id)+'&select=saved_data&limit=1');
   const merged=mergeRecords(rows?.[0]?.saved_data,snapshot());
   data={...data,...merged};
   localStorage.setItem('clue-five-v1',JSON.stringify(data));
   if(typeof dailyStatus==='function')dailyStatus();
   await cloudCall('POST',{user_id:session.user.id,saved_data:merged,updated_at:new Date().toISOString()},'?on_conflict=user_id');
   if(show)notify('Progress synced! Your saved cases are available on this account.');
  }catch(e){if(show)notify('Saved locally. '+e.message,true);else console.warn('Clue5 cloud sync:',e.message)}
  finally{cloudBusy=false}
 }
 function scheduleSync(){if(!session?.access_token||pref.autoSync===false)return;clearTimeout(syncTimer);syncTimer=setTimeout(()=>syncNow(),1100)}
 window.addEventListener('clue5:progress',scheduleSync);
 function close(){modal?.remove();modal=null;button.focus()}
 function open(mode='account'){
  modal?.remove();
  const backdrop=document.createElement('div');backdrop.className='clue5-account-backdrop';
  backdrop.innerHTML='<section class="clue5-account-dialog" role="dialog" aria-modal="true" aria-label="Clue5 account and settings"><div class="account-head"><div><small class="eyebrow">Detective profile</small><h2>'+(mode==='settings'?'Settings':'Your Clue5 account')+'</h2></div><button type="button" id="accountClose" aria-label="Close">×</button></div><div id="accountBody"></div><p class="account-message" id="accountMessage" role="status" aria-live="polite"></p></section>';
  document.body.append(backdrop);modal=backdrop;
  backdrop.addEventListener('click',e=>{if(e.target===backdrop)close()});
  backdrop.querySelector('#accountClose').onclick=close;
  draw(mode);
  document.addEventListener('keydown',esc,{once:true});
  function esc(e){if(e.key==='Escape'&&modal)close()}
 }
 function draw(mode){
  const body=document.getElementById('accountBody');if(!body)return;
  const tabs='<div class="account-tabs"><button type="button" data-page="account" class="'+(mode==='account'?'selected':'')+'">Account</button><button type="button" data-page="settings" class="'+(mode==='settings'?'selected':'')+'">Settings</button></div>';
  if(mode==='recovery'){
   body.innerHTML='<p class="account-help">Choose a new password for your Clue5 account.</p><form id="clue5ResetForm" class="account-form"><label for="clue5NewPassword">New password</label><span class="account-password-wrap"><input id="clue5NewPassword" type="password" minlength="6" required autocomplete="new-password"><button class="account-password-eye" type="button" data-toggle-password="clue5NewPassword" aria-label="Show password" aria-pressed="false" title="Show password">👁</button></span><button type="submit" class="account-action">Update password</button></form>';
   document.getElementById('clue5ResetForm').onsubmit=async e=>{e.preventDefault();try{const token=await activeToken();if(!token)throw Error('Password reset link expired. Request another email.');const password=document.getElementById('clue5NewPassword').value;const r=await fetch(ROOT+'/auth/v1/user',{method:'PUT',headers:{apikey:KEY,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({password})});if(!r.ok)throw Error('Could not update password ('+r.status+')');draw('account');notify('Password updated. Your account is ready.')}catch(err){notify(err.message,true)}};
   return;
  }
  if(mode==='settings'){
   body.innerHTML=tabs+'<p class="account-help">You can change these settings without creating an account.</p>'+
    '<label class="account-toggle"><span>Reduce animations<small>Minimize transitions and moving effects.</small></span><input id="settingReduced" type="checkbox" '+(pref.reducedMotion?'checked':'')+'></label>'+
    '<label class="account-toggle"><span>Automatic cloud sync<small>Only applies when signed in. Guest records remain on this browser.</small></span><input id="settingSync" type="checkbox" '+(pref.autoSync===false?'':'checked')+'></label>'+
    '<h3>Daily Reminders</h3><p class="account-help" id="reminderStatus" role="status">Optional browser notifications for new daily cases. On iPhone or iPad, open Clue5 from your Home Screen.</p><button class="account-action secondary" id="reminderToggle" type="button" disabled>Checking notification availability…</button>'+
    '<h3>Email Reminders</h3><p class="account-help" id="emailReminderStatus" role="status">Optional daily email at 2 PM Central. Sign in with a verified email to subscribe.</p><button class="account-action secondary" id="emailReminderToggle" type="button" disabled>Checking email preferences…</button>'+ 
    '<h3>Calendar Reminders</h3><p class="account-help">Choose a time (2:00 PM by default), download the calendar event and import it once. It repeats every day. No Clue5 installation or account required. Your calendar controls alerts and lets you edit or remove the event.</p><label for="clue5ReminderTime">Daily reminder time (local)</label><input id="clue5ReminderTime" type="time" value="14:00"><button class="account-action secondary" id="clue5Calendar" type="button">Add daily calendar reminder</button><button class="account-action secondary" id="clue5CalendarDisable" type="button" aria-expanded="false" aria-controls="clue5CalendarRemoveHelp">Disable calendar reminders</button><div id="clue5CalendarRemoveHelp" hidden><p class="account-help">Clue5 cannot delete events from your personal calendar. To stop all future reminders, remove the recurring event named <strong>Clue5 - Play today</strong> (or the older Clue5 reminder title) in your calendar:</p><p class="account-help"><strong>Apple Calendar:</strong> Search for Clue5, open an upcoming reminder, tap Delete Event, and choose Delete All Future Events if offered.</p><p class="account-help"><strong>Google Calendar:</strong> Search for Clue5, open an upcoming reminder, select Delete, then This and following events or All events.</p><p class="account-help"><strong>Outlook:</strong> Search for Clue5, open the recurring reminder, and choose to delete the series rather than a single occurrence.</p><p class="account-help">If you imported the reminder more than once, remove each Clue5 series. Your calendar may use slightly different wording. Removing a series does not affect push or email reminders.</p></div>'+
    '<button class="account-action secondary" id="settingExport" type="button">Download my progress backup</button>'+
    '<button class="account-action secondary" id="settingStats" type="button">View my archive</button>'+
    '<p class="account-help">Your existing guest records are preserved when you create an account or sign in. You can play without signing in.</p>';
   const emailButton=document.getElementById('emailReminderToggle'),emailStatus=document.getElementById('emailReminderStatus');
   let emailEnabled=null;
   async function emailPreference(enabled){
    emailButton.disabled=true;
    try{
     const token=await activeToken();
     if(!token){emailStatus.textContent='Sign in with a verified email to receive optional daily email reminders.';emailButton.textContent='Sign in to subscribe';emailButton.onclick=()=>draw('account');return;}
     const response=await fetch('/api/email-reminders',{method:enabled===undefined?'GET':'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:enabled===undefined?undefined:JSON.stringify({enabled}),cache:'no-store'});
     const result=await response.json();
     if(!response.ok)throw Error(result.error||'Email reminders unavailable');
     if(!emailButton.isConnected)return;
     emailEnabled=result.enabled===true;
     emailStatus.textContent=emailEnabled?'Subscribed for daily email reminders at 2 PM Central. You can unsubscribe here or in any reminder email.':'Receive one daily Clue5 reminder email at 2 PM Central. Optional; unsubscribe anytime.';
     emailButton.textContent=emailEnabled?'Disable email reminders':'Enable email reminders';
     emailButton.onclick=()=>emailPreference(!emailEnabled);
    }catch(e){
     emailEnabled=null;emailStatus.textContent=e.message||'Email reminders unavailable';
     emailButton.textContent='Retry email preferences';emailButton.onclick=()=>emailPreference();
    }finally{emailButton.disabled=false}
   }
   emailPreference();
   const reminderToggle=document.getElementById('reminderToggle'),reminderStatus=document.getElementById('reminderStatus');
   const updateReminder=()=>{
    if(!reminderToggle.isConnected)return;
    const os=window.clue5Push,state=window.clue5PushState;
    if(!os){
     reminderStatus.textContent=state==='init-failed'?'Notification setup failed: '+window.clue5PushError:state==='origin'?'Open https://clue5.io to enable reminders.':state==='load-failed'?'Notification service could not load. Retry the connection.':'Connecting to notification service…';
     reminderToggle.disabled=state!=='load-failed'&&state!=='init-failed';
     reminderToggle.textContent=state==='init-failed'?'Reload app':state==='load-failed'?'Retry connection':'Connecting…';return;
    }
    if(!os.Notifications.isPushSupported()){reminderStatus.textContent='Push is unsupported here. On iPhone or iPad, open Clue5 from the Home Screen.';reminderToggle.disabled=true;return;}
    const sub=os.User.PushSubscription,permission=os.Notifications.permission;
    const registered=Boolean(permission&&sub.optedIn&&sub.id&&sub.token);
    reminderToggle.disabled=window.Notification?.permission==='denied';
    reminderToggle.textContent=registered?'Disable daily reminders':sub.optedIn?'Retry subscription':'Enable daily reminders';
    reminderStatus.textContent=(reminderToggle.disabled?'Notifications blocked in device settings.':registered?'Reminders enabled on this device.':sub.optedIn?'Registration incomplete. Retry subscription.':'Optional notifications for new daily cases.')+' Permission: '+(window.Notification?.permission||String(permission))+' · Subscription ID: '+(sub.id?'present':'missing')+' · Push token: '+(sub.token?'present':'missing');
   };
   const onReady=()=>{if(!reminderToggle.isConnected){window.removeEventListener('clue5-push-ready',onReady);return;}updateReminder();};
   window.addEventListener('clue5-push-ready',onReady);
   const interval=setInterval(()=>{if(!reminderToggle.isConnected){clearInterval(interval);window.removeEventListener('clue5-push-ready',onReady);return;}if(!reminderToggle.dataset.busy)updateReminder();},1500);
   updateReminder();
   reminderToggle.onclick=async()=>{
    const os=window.clue5Push;
    if(!os){if(window.clue5PushState==='init-failed')location.reload();else if(window.clue5LoadPush){window.clue5PushAttempts=0;window.clue5LoadPush();}return;}
    reminderToggle.disabled=true;reminderToggle.dataset.busy='1';
    try{const sub=os.User.PushSubscription;if(sub.optedIn&&sub.id&&sub.token)await sub.optOut();else {if(!os.Notifications.permission)await os.Notifications.requestPermission();if(os.Notifications.permission)await sub.optIn();}updateReminder();}
    catch(err){reminderStatus.textContent='Subscription error: '+String(err?.message||err).slice(0,160);reminderToggle.disabled=false;}
    finally{delete reminderToggle.dataset.busy;}
   };
   document.getElementById('clue5CalendarDisable').onclick=()=>{
    const button=document.getElementById('clue5CalendarDisable'),help=document.getElementById('clue5CalendarRemoveHelp');
    help.hidden=!help.hidden;button.setAttribute('aria-expanded',String(!help.hidden));
   };
   document.getElementById('clue5Calendar').onclick=()=>{
    const time=document.getElementById('clue5ReminderTime').value;
    if(!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(time)){notify('Choose a valid reminder time.');return;}
    const [hour,minute]=time.split(':').map(Number),start=new Date();start.setHours(hour,minute,0,0);if(start<=new Date())start.setDate(start.getDate()+1);
    const end=new Date(start.getTime()+300000),pad=n=>String(n).padStart(2,'0');
    const local=d=>d.getFullYear()+pad(d.getMonth()+1)+pad(d.getDate())+'T'+pad(d.getHours())+pad(d.getMinutes())+'00';
    const utc=new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d+Z$/,'Z');
    const ics=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Clue5//Daily Reminder//EN','CALSCALE:GREGORIAN','BEGIN:VEVENT','UID:daily-reminder-'+Date.now()+'@clue5.io','DTSTAMP:'+utc,'DTSTART:'+local(start),'DTEND:'+local(end),'RRULE:FREQ=DAILY','SUMMARY:Clue5 - Play today','DESCRIPTION:A new mystery awaits! Play at https://clue5.io/','URL:https://clue5.io/','TRANSP:TRANSPARENT','BEGIN:VALARM','TRIGGER:PT0M','ACTION:DISPLAY','DESCRIPTION:Your daily Clue5 mystery is ready!','END:VALARM','END:VEVENT','END:VCALENDAR',''].join('\r\n');
    const file=new Blob([ics],{type:'text/calendar;charset=utf-8'}),url=URL.createObjectURL(file),a=document.createElement('a');a.href=url;a.download='clue5-daily-reminder.ics';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);notify('Open the downloaded .ics file in your calendar and add the recurring event once. Check Repeat: Daily and enable its alert.');
   };
   document.getElementById('settingReduced').onchange=e=>{pref.reducedMotion=e.target.checked;savePref();setMotion()};
   document.getElementById('settingSync').onchange=e=>{pref.autoSync=e.target.checked;savePref();if(pref.autoSync)syncNow(true)};
   document.getElementById('settingExport').onclick=()=>{
    const blob=new Blob([JSON.stringify({app:'clue5',version:2,exportedAt:new Date().toISOString(),data:snapshot()},null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='clue5-progress.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    notify('Backup downloaded.');
   };
   document.getElementById('settingStats').onclick=()=>{close();document.getElementById('statsButton')?.click()};
  }else if(session?.user?.email){
   body.innerHTML=tabs+'<p class="account-help">Signed in as <strong>'+text(session.user.email)+'</strong>.</p>'+
    '<p class="account-help">Your daily history, streaks, practice count and completed cases can sync across devices. Guest play remains free.</p>'+
    '<button class="account-action" id="syncAccount" type="button">Sync my progress now</button>'+
    '<button class="account-action secondary" id="signOut" type="button">Sign out</button>';
   document.getElementById('syncAccount').onclick=()=>syncNow(true);
   document.getElementById('signOut').onclick=async()=>{
    const token=await activeToken();
    if(token)request('logout',{method:'POST',headers:{Authorization:'Bearer '+token},body:'{}'}).catch(()=>{});
    persistSession(null);clearTimeout(syncTimer);draw('account');notify('Signed out. Records on this device are still available.');
   };
  }else{
   body.innerHTML=tabs+'<p class="account-help">Keep playing as a guest, or sign in to save progress across your devices.</p>'+
    '<form id="clue5AuthForm" class="account-form"><label for="accountEmail">Email</label><input id="accountEmail" type="email" required autocomplete="email" maxlength="254" placeholder="you@example.com">'+
    '<label for="accountPassword">Password</label><span class="account-password-wrap"><input id="accountPassword" type="password" required minlength="6" autocomplete="current-password" placeholder="At least 6 characters"><button class="account-password-eye" type="button" data-toggle-password="accountPassword" aria-label="Show password" aria-pressed="false" title="Show password">👁</button></span>'+
    '<button class="account-action" type="submit" id="accountLoginSubmit">Sign in</button></form>'+
    '<div class="account-links"><button type="button" id="accountSignUp">Create an account</button><button type="button" id="accountRecover">Forgot password?</button></div>'+
    '<p class="account-help">No account required. Current guest history will be merged with your account after sign-in.</p>';
   const form=document.getElementById('clue5AuthForm'),submit=document.getElementById('accountLoginSubmit');
   form.onsubmit=async e=>{
    e.preventDefault();submit.disabled=true;const email=document.getElementById('accountEmail').value.trim(),password=document.getElementById('accountPassword').value;
    try{
     const result=await request('token?grant_type=password',{method:'POST',body:JSON.stringify({email,password})});
     persistSession({...result,expires_at:Math.floor(Date.now()/1000)+Number(result.expires_in||3600)});
     draw('account');await syncNow(true);
    }catch(e){notify(e.message,true)}finally{submit.disabled=false}
   };
   document.getElementById('accountSignUp').onclick=async()=>{
    const email=document.getElementById('accountEmail').value.trim(),password=document.getElementById('accountPassword').value;
    if(!document.getElementById('accountEmail').checkValidity()||password.length<6){notify('Enter a valid email and a password of at least six characters.',true);return}
    const signupButton=document.getElementById('accountSignUp');signupButton.disabled=true;signupButton.textContent='Creating account…';
    try{
     const result=await request('signup?redirect_to='+encodeURIComponent('https://clue5.io/'),{method:'POST',body:JSON.stringify({email,password})});
     if(result.access_token){persistSession({...result,expires_at:Math.floor(Date.now()/1000)+Number(result.expires_in||3600)});draw('account');await syncNow(true)}
     else notify('Account request received. Check your inbox and spam folder for the confirmation link. If no email arrives, contact support.');
    }catch(e){notify('Account could not be created: '+e.message,true)}finally{signupButton.disabled=false;signupButton.textContent='Create an account'}
   };
   document.getElementById('accountRecover').onclick=async()=>{
    const email=document.getElementById('accountEmail').value.trim();
    if(!email){notify('Enter your email address first.',true);return}
    try{await request('recover?redirect_to='+encodeURIComponent('https://clue5.io/'),{method:'POST',body:JSON.stringify({email})});notify('If this email has an account, a password reset email has been sent.')}
    catch(e){notify(e.message,true)}
   };
  }
  body.querySelectorAll('[data-toggle-password]').forEach(button=>{
   button.onclick=()=>{
    const field=document.getElementById(button.dataset.togglePassword);
    if(!field)return;
    const showing=field.type==='password';
    field.type=showing?'text':'password';
    button.setAttribute('aria-label',showing?'Hide password':'Show password');
    button.setAttribute('aria-pressed',String(showing));
    button.title=showing?'Hide password':'Show password';
    button.classList.toggle('showing',showing);
    field.focus({preventScroll:true});
   };
  });
  body.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>{draw(b.dataset.page);notify('')});
 }
 button.onclick=()=>open('account');settingsButton.onclick=()=>open('settings');
 try{const saved=JSON.parse(localStorage.getItem(AUTH));if(saved?.access_token&&saved?.refresh_token&&saved?.user?.id)persistSession(saved)}catch{}
 // Supabase confirmation/recovery redirect tokens arrive in the URL fragment, not the query.
 // Strip them immediately so no other links or screenshots disclose credentials.
 try{
  const hash=new URLSearchParams(location.hash.replace(/^#/,'')),access=hash.get('access_token'),refresh=hash.get('refresh_token'),type=hash.get('type');
  if(access&&refresh){
   history.replaceState(null,'',location.pathname+location.search);
   request('user',{method:'GET',headers:{Authorization:'Bearer '+access}}).then(user=>{
    persistSession({access_token:access,refresh_token:refresh,user,expires_at:Math.floor(Date.now()/1000)+Math.max(60,Number(hash.get('expires_in')||3600))});
    if(type==='recovery')open('recovery');else if(pref.autoSync!==false)syncNow();
   }).catch(()=>{});
  }
 }catch{}
 renderButton();
 if(session)activeToken().then(t=>{if(t&&pref.autoSync!==false)syncNow()}).catch(()=>{});
})();

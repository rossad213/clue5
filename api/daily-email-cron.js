const {timingSafeEqual}=require('node:crypto');
const SEG='9c2e5cbb-4ea3-4c80-bfb9-901e264eba19', TOP='935014e1-9d32-4deb-8efe-c59c744537b1';
const html=`<!doctype html><html lang="en"><body style="margin:0;background:#14110e;font-family:Arial,sans-serif;color:#f4e8d3"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:30px 12px"><table role="presentation" width="100%" style="max-width:600px;background:#211b16;border:1px solid #665033;border-radius:16px;text-align:center"><tr><td style="padding:32px 24px"><img src="https://clue5.io/apple-touch-icon.png" alt="Clue5" width="90" height="90"><h1 style="color:#d9b477">Clue5</h1><p style="color:#b8a48b;letter-spacing:2px">DAILY MYSTERY CHALLENGE</p><hr style="border:0;border-top:1px solid #665033"><h2 style="font-size:30px">Five Clues.<br>One Mystery.</h2><p style="color:#cdbda6;line-height:1.7">A new mystery is waiting to be solved. Put your knowledge, instincts and detective skills to the test with today's Clue5 challenge.</p><p style="color:#d9b477;font-weight:bold">5 CLUES &nbsp; | &nbsp; 6 GUESSES &nbsp; | &nbsp; 1 MYSTERY</p><p style="margin:32px 0"><a href="https://clue5.io/" style="display:inline-block;background:#a52e2e;padding:18px 32px;color:white;text-decoration:none;border-radius:8px;font-weight:bold">Play Today's Case &rarr;</a></p><p style="color:#b8a48b">Every clue counts. Can you crack the case?</p></td></tr><tr><td style="padding:24px;background:#191510;font-size:12px;color:#b8a48b;line-height:1.7"><p>Clue5 &bull; A New Mystery Every Day</p><p>You're receiving this because you subscribed to Clue5 Daily Reminders.</p><p><a style="color:#d9b477" href="mailto:support@clue5.io">Contact Support</a> | <a style="color:#d9b477" href="https://clue5.io/privacy.html">Privacy Policy</a></p><p>Clue5<br>PO Box 2417<br>Dallas, TX 75240<br>United States</p><p><a style="color:#d9b477" href="{{{RESEND_UNSUBSCRIBE_URL}}}">Unsubscribe from daily reminders</a></p></td></tr></table></td></tr></table></body></html>`;
const zone='America/Chicago';
const dayFmt=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'});
function target(now){
 const day=dayFmt.format(now);
 const base=new Date(day+'T14:00:00Z');
 const offset=new Intl.DateTimeFormat('en-US',{timeZone:zone,timeZoneName:'longOffset'}).formatToParts(base).find(p=>p.type==='timeZoneName').value.replace('GMT','');
 return {day,at:new Date(day+'T14:00:00'+offset)};
}
async function api(path,method='GET',body){
 const r=await fetch('https://api.resend.com'+path,{method,headers:{Authorization:'Bearer '+process.env.RESEND_REMINDERS_API_KEY,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(8000)});
 if(!r.ok)throw Error('Resend HTTP '+r.status);
 return r.json();
}
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET')return res.status(405).json({error:'Method not allowed'});
 const secret=process.env.CRON_SECRET;
 const expected=Buffer.from('Bearer '+(secret||'')), supplied=Buffer.from(req.headers.authorization||'');
 if(!secret||expected.length!==supplied.length||!timingSafeEqual(expected,supplied)){console.warn('Clue5 scheduler: authorization failed');return res.status(401).json({error:'Unauthorized'});}
 if(!process.env.RESEND_REMINDERS_API_KEY)return res.status(503).json({error:'Not configured'});
 // Keep public sending disabled until the owner reviews the first draft.
 const live=process.env.CLUE5_EMAIL_LIVE==='true';
 const {day,at}=target(new Date());
 if(live&&at.getTime()-Date.now()<60000){console.info('Clue5 scheduler: live scheduling window passed',day);return res.json({skipped:'Today scheduling window has passed',day});}
 const name=(live?'Clue5 Daily Reminder ':'Clue5 Daily Reminder TEST ')+day;
 console.info('Clue5 scheduler: starting',live?'live':'draft',day);
 try{
  let after='', existing=null;
  do{
   const page=await api('/broadcasts?limit=100'+(after?'&after='+encodeURIComponent(after):''));
   if(!Array.isArray(page.data))throw Error('Invalid list');
   existing=page.data.find(b=>b.name===name);
   if(existing)break;
   const next=page.has_more?page.data.at(-1)?.id:'';
   if(page.has_more&&(!next||next===after))throw Error('Invalid pagination');
   after=next;
  }while(after);
  if(existing&&existing.status!=='draft')return res.json({skipped:'Broadcast already exists',day,status:existing.status});
  if(existing)return res.json({skipped:'Existing draft requires review',day,id:existing.id});
  const draft=await api('/broadcasts','POST',{name,segment_id:SEG,topic_id:TOP,from:'Clue5 <reminders@clue5.io>',reply_to:['support@clue5.io'],subject:"🔎 Today's Clue5 mystery is waiting!",preview_text:'Five clues. Six guesses. Can you crack today’s case?',html});
  if(!draft.id)throw Error('Missing broadcast ID');
  const check=await api('/broadcasts/'+draft.id);
  if(check.topic_id!==TOP||check.segment_id!==SEG)throw Error('Broadcast audience could not be verified; left as draft');
  if(!live){console.info('Clue5 scheduler: draft created',day,draft.id);return res.json({mode:'draft',day,id:draft.id});}
  await api('/broadcasts/'+draft.id+'/send','POST',{scheduled_at:at.toISOString()});
  return res.json({mode:'scheduled',day,at:at.toISOString(),id:draft.id});
 }catch(e){console.error('Clue5 scheduler:',e.message);return res.status(502).json({error:'Broadcast scheduling failed; review Resend drafts and logs'});}
};

// Daily reminders: only the authenticated, verified account email can be changed.
const ROOT='https://rkzznvepvlzmkygcijda.supabase.co';
const KEY='sb_publishable__knST15J5uSLdlgvJlAo0A_f5yryzVF';
const SEG='9c2e5cbb-4ea3-4c80-bfb9-901e264eba19';
const TOP='935014e1-9d32-4deb-8efe-c59c744537b1';
async function api(path,method='GET',body){
 const r=await fetch('https://api.resend.com'+path,{method,headers:{Authorization:'Bearer '+process.env.RESEND_REMINDERS_API_KEY,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(8000)});
 if(!r.ok){const e=new Error('Reminder service unavailable');e.status=r.status;throw e;}
 return r.json();
}
async function contains(path,predicate){
 let after='';
 do{
  const page=await api(path+'?limit=100'+(after?'&after='+encodeURIComponent(after):''));
  if(!Array.isArray(page.data))throw Error('Invalid reminder service response');
  if(page.data.some(predicate))return true;
  const next=page.has_more?page.data.at(-1)?.id:'';
  if(page.has_more&&(!next||next===after))throw Error('Invalid pagination');
  after=next;
 }while(after);
 return false;
}
module.exports=async function(req,res){
 res.setHeader('Cache-Control','private, no-store');
 if(!['GET','POST'].includes(req.method))return res.status(405).json({error:'Method not allowed'});
 if(req.method==='POST'&&req.headers.origin&&!['https://clue5.io','https://www.clue5.io'].includes(req.headers.origin))return res.status(403).json({error:'Invalid origin'});
 const auth=req.headers.authorization;
 if(typeof auth!=='string'||!auth.startsWith('Bearer '))return res.status(401).json({error:'Sign in first'});
 if(!process.env.RESEND_REMINDERS_API_KEY)return res.status(503).json({error:'Email reminders are not configured'});
 try{
  const r=await fetch(ROOT+'/auth/v1/user',{headers:{apikey:KEY,Authorization:auth},signal:AbortSignal.timeout(8000)});
  if(!r.ok)return res.status(401).json({error:'Sign in again'});
  const user=await r.json();
  if(!user.email||!user.email_confirmed_at)return res.status(403).json({error:'Verify your account email first'});
  const email=user.email.trim().toLowerCase(), lookup='/contacts/'+encodeURIComponent(email);
  let enabled;
  if(req.method==='POST'){
   let body=req.body;
   if(typeof body==='string'){try{body=JSON.parse(body)}catch{return res.status(400).json({error:'Invalid request'})}}
   if(typeof body?.enabled!=='boolean')return res.status(400).json({error:'Choose a subscription preference'});
   enabled=body.enabled;
  }
  let contact=null;
  try{contact=await api(lookup)}catch(e){if(e.status!==404)throw e;}
  if(!contact){
   if(enabled!==true)return res.json({enabled:false});
   await api('/contacts','POST',{email,unsubscribed:false,segments:[{id:SEG}],topics:[{id:TOP,subscription:'opt_in'}]});
   return res.json({enabled:true});
  }
  const path='/contacts/'+encodeURIComponent(contact.id);
  if(enabled===false){
   await api(path+'/topics','PATCH',[{id:TOP,subscription:'opt_out'}]);
   return res.json({enabled:false});
  }
  if(contact.unsubscribed===true)return enabled===true?res.status(409).json({error:'Your address is globally unsubscribed. Use your Resend email preferences or contact support to restore delivery.'}):res.json({enabled:false});
  if(enabled===true){
   if(!await contains(path+'/segments',s=>s.id===SEG))await api(path+'/segments/'+SEG,'POST');
   await api(path+'/topics','PATCH',[{id:TOP,subscription:'opt_in'}]);
   return res.json({enabled:true});
  }
  const opted=await contains(path+'/topics',t=>t.id===TOP&&t.subscription==='opt_in');
  return res.json({enabled:opted&&await contains(path+'/segments',s=>s.id===SEG)});
 }catch(e){console.error('Daily reminder request failed',e.status||e.name);return res.status(502).json({error:'Email reminder service temporarily unavailable. Please try again.'});}
};

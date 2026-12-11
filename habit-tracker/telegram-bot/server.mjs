import http from 'node:http';
import {randomBytes,createHash,timingSafeEqual} from 'node:crypto';
const PROJECT='habit-tracker-60613', ORIGIN='https://suhanijadhav14.github.io';
const TOKEN=process.env.TELEGRAM_BOT_TOKEN, SECRET=process.env.TELEGRAM_WEBHOOK_SECRET;
const BASE=process.env.RENDER_EXTERNAL_URL||process.env.PUBLIC_URL;
let db,auth,stamp,ready=false;
const hash=s=>createHash('sha256').update(String(s)).digest('hex');
const day=(now=new Date())=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
const norm=s=>String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const help='Try water 3 (sets today’s numeric value to 3), gym done or done gym, status, help. Dates use Asia/Kolkata. Only daily numeric trackers and checkbox habits are supported. Use the exact item name if a match is ambiguous.';
function command(data,text,today=day()){
 const q=norm(text);if(q==='help'||q==='start')return {reply:help};
 const items=[...(data.habits||[]).map(x=>({item:x,kind:'habit'})),...(data.trackers||[]).filter(x=>['checkbox','numeric'].includes(x.type)).map(x=>({item:x,kind:x.type}))];
 if(q==='status')return {reply:('Today · '+today+' (IST)\n'+(items.map(({item:x,kind})=>kind==='habit'?x.name+': '+(x.days.includes(today)?'done':'not done'):x.name+': '+(x.logs?.[today]||0)+(kind==='numeric'?' '+(x.unit||'')+' / '+x.goal:' (checkbox)')).join('\n')||'No habits yet. Add one in Daily Space.')).slice(0,3900)};
 const done=/\bdone\b/i.test(text), m=text.match(/(?:^|\s)(\d+(?:\.\d+)?)(?=\s|$)/);
 if(!done&&!m)return {reply:'I didn’t understand that yet. '+help};
 if(done&&m)return {reply:'Please send either an amount or done, not both. '+help};
 const amount=done?1:Number(m[1]);if(!Number.isFinite(amount)||amount<0||amount>1e9)return {reply:'Please use an amount between 0 and 1000000000.'};
 const name=norm(text.replace(/\bdone\b/ig,' ').replace(/(?:^|\s)\d+(?:\.\d+)?(?=\s|$)/g,' '));
 const compatible=items.filter(x=>done?x.kind!=='numeric':x.kind==='numeric');
 let found=compatible.filter(x=>norm(x.item.name)===name);
 if(!found.length)found=compatible.filter(x=>{let a=norm(x.item.name).split(' '),b=name.split(' ');return a.length&&a.every(w=>b.includes(w))});
 if(!found.length)found=compatible.filter(x=>name.length>=2&&norm(x.item.name).split(' ').includes(name));
 if(found.length!==1)return {reply:found.length?'More than one item matches: '+found.map(x=>x.item.name).join(', ')+'. Please use the full name.':'I couldn’t find a '+(done?'checkbox habit':'numeric tracker')+' matching “'+name+'”. Add it in Daily Space or send status.'};
 const {item,kind}=found[0];if(kind==='habit'){item.days=[...new Set([...item.days,today])]}else{item.logs??={};item.logs[today]=amount}
 return {changed:true,reply:'Logged '+(done?'done':amount+' '+(item.unit||'').trim())+' → '+item.name+' for '+today+' (IST).'+(!done?' Today’s value is now '+amount+' (not added to the previous value).':'')};
}
function selfTest(){const fresh=()=>({habits:[{id:'gym',name:'Gym',days:[]}],trackers:[{id:'water',name:'Water',type:'numeric',goal:8,unit:'glasses',logs:{}}]});for(const s of ['gym done','done GYM','please gym done']){let d=fresh();if(!command(d,s,'2026-12-11').changed||!d.habits[0].days.includes('2026-12-11'))throw Error('Checkbox test failed')};let d=fresh();command(d,'Water 3','2026-12-11');if(d.trackers[0].logs['2026-12-11']!==3)throw Error('Numeric test failed');if(command(d,'unrelated').changed)throw Error('Unknown test failed');if(day(new Date('2026-12-10T20:00:00Z'))!=='2026-12-11')throw Error('IST test failed');console.log('Command self-tests passed')}
selfTest();
const attempts=new Map();function limit(key,max){let now=Date.now(),v=attempts.get(key);if(!v||v.until<now){v={n:0,until:now+60000};attempts.set(key,v)}if(attempts.size>10000)for(const[k,v]of attempts)if(v.until<now)attempts.delete(k);return ++v.n<=max}
const userRef=uid=>db.doc('users/'+uid+'/telegram/link');
const codeRef=code=>db.doc('telegramCodes/'+hash(code));
const chatRef=id=>db.doc('telegramChats/'+hash(id));
async function unlink(uid){await db.runTransaction(async tx=>{const ref=userRef(uid),s=await tx.get(ref);if(!s.exists)return;const x=s.data();if(x.chatId)tx.delete(chatRef(x.chatId));if(x.codeHash)tx.delete(db.doc('telegramCodes/'+x.codeHash));tx.delete(ref)})}
async function linkCode(uid){const code=randomBytes(5).toString('hex').toUpperCase(),expiresAt=Date.now()+600000;await db.runTransaction(async tx=>{let ref=userRef(uid),s=await tx.get(ref),prev=s.data();if(prev?.chatId)throw Error('Already linked. Disconnect first.');if(prev?.codeHash)tx.delete(db.doc('telegramCodes/'+prev.codeHash));tx.set(codeRef(code),{uid,expiresAt});tx.set(ref,{codeHash:hash(code),expiresAt,issuedAt:Date.now()})});return {code,expiresAt,username:'SuhaniDailySpaceBot'}}
async function update(u){const msg=u.message;if(!msg||msg.chat?.type!=='private'||typeof msg.text!=='string')return null;const chatId=String(msg.chat.id),text=msg.text.trim().slice(0,500),start=text.match(/^\/start(?:@SuhaniDailySpaceBot)?\s+([A-F0-9]{10})$/i);
 if(!limit('chat:'+hash(chatId),30))return {chatId,reply:'A little too fast — please try again in a minute.'};
 if(start){let code=start[1].toUpperCase();const reply=await db.runTransaction(async tx=>{let cr=codeRef(code),cs=await tx.get(cr),ci=await tx.get(chatRef(chatId));if(!cs.exists||cs.data().expiresAt<Date.now())return 'That code is invalid or expired. Generate a fresh code in Daily Space.';const {uid}=cs.data(),ur=userRef(uid),us=await tx.get(ur);if(!us.exists||us.data().codeHash!==hash(code))return 'That code is no longer valid.';if(ci.exists)return 'This Telegram chat is already connected. Disconnect it in Daily Space first.';tx.set(ur,{chatId,linkedAt:Date.now(),lastUpdateId:u.update_id});tx.set(chatRef(chatId),{uid});tx.delete(cr);return 'Connected to Daily Space! '+help});return {chatId,reply}}
 const reply=await db.runTransaction(async tx=>{const ci=await tx.get(chatRef(chatId));if(!ci.exists)return 'Connect your account in Daily Space → Profile → Connect Telegram, then send /start CODE. '+help;let uid=ci.data().uid,ur=userRef(uid),us=await tx.get(ur);if(!us.exists||us.data().chatId!==chatId)return 'This chat is not linked. Connect again in Daily Space.';if((us.data().lastUpdateId??-1)>=u.update_id)return null;const ref=db.doc('users/'+uid+'/state/main'),snap=await tx.get(ref);if(!snap.exists)return 'Your tracker account has no cloud data. Open Daily Space and finish cloud setup first.';const data=JSON.parse(snap.data().payload),result=command(data,text.replace(/^\/(help|status)(?:@SuhaniDailySpaceBot)?$/i,'$1'));if(result.changed){const payload=JSON.stringify(data);if(Buffer.byteLength(payload)>750000)throw Error('Cloud data too large');tx.set(ref,{payload,updatedAt:stamp()})}tx.update(ur,{lastUpdateId:u.update_id});return result.reply});return reply?{chatId,reply}:null;
}
const send=(res,status,obj)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(obj))};
async function body(req){let b='';for await(const part of req){b+=part;if(Buffer.byteLength(b)>16384)throw Error('Body too large')}return b?JSON.parse(b):{}}
const app=http.createServer(async(req,res)=>{const origin=req.headers.origin;if(origin===ORIGIN){res.setHeader('Access-Control-Allow-Origin',ORIGIN);res.setHeader('Vary','Origin');res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');res.setHeader('Access-Control-Allow-Methods','GET, POST, DELETE, OPTIONS')};if(req.method==='OPTIONS'){res.writeHead(origin===ORIGIN?204:403);return res.end()}
 const path=new URL(req.url,'http://localhost').pathname;
 if(path==='/health'&&req.method==='GET')return send(res,200,{ready,username:'SuhaniDailySpaceBot'});
 if(!ready)return send(res,503,{error:'Telegram service setup is not complete.'});
 try{if(path==='/telegram'&&req.method==='POST'){const got=Buffer.from(String(req.headers['x-telegram-bot-api-secret-token']||'')),expected=Buffer.from(SECRET);if(got.length!==expected.length||!timingSafeEqual(got,expected))return send(res,403,{error:'Forbidden'});const result=await update(await body(req));if(result){const r=await fetch('https://api.telegram.org/bot'+TOKEN+'/sendMessage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:result.chatId,text:result.reply})});if(!r.ok)console.warn('Telegram confirmation could not be delivered')}return send(res,200,{ok:true})}
 if(path!=='/link'&&path!=='/link-code')return send(res,404,{error:'Not found'});
 if(origin!==ORIGIN)return send(res,403,{error:'Origin not allowed'});
 let decoded;try{decoded=await auth.verifyIdToken(String(req.headers.authorization||'').replace(/^Bearer /,''),true)}catch{return send(res,401,{error:'Sign in again in Daily Space.'})};const uid=decoded.uid;
 if(!limit('uid:'+uid,10))return send(res,429,{error:'Please wait one minute before trying again.'});
 if(path==='/link'&&req.method==='DELETE'){await unlink(uid);return send(res,200,{linked:false})}
 if(path==='/link'&&req.method==='GET'){const s=await userRef(uid).get();return send(res,200,{linked:!!s.data()?.chatId,username:'SuhaniDailySpaceBot'})}
 if(path==='/link-code'&&req.method==='POST')return send(res,200,await linkCode(uid));
 return send(res,405,{error:'Method not allowed'});
 }catch{console.warn('Request failed; no private request data logged');return send(res,500,{error:'Could not complete this request. Try again.'})}
});
app.listen(Number(process.env.PORT||10000),'0.0.0.0',()=>console.log('Daily Space service listening'));
async function initialize(){if(!TOKEN||!SECRET||!process.env.FIREBASE_SERVICE_ACCOUNT_JSON||!BASE){console.log('Setup incomplete: add hosting environment secrets; no bot connection active.');return}try{if(!/^[A-Za-z0-9_-]{32,256}$/.test(SECRET))throw Error('Invalid webhook secret');const {initializeApp,cert}=await import('firebase-admin/app'),{getAuth}=await import('firebase-admin/auth'),{getFirestore,FieldValue}=await import('firebase-admin/firestore');const key=JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);if(key.project_id!==PROJECT)throw Error('Wrong project');initializeApp({credential:cert(key),projectId:PROJECT});db=getFirestore();auth=getAuth();stamp=()=>FieldValue.serverTimestamp();const r=await fetch('https://api.telegram.org/bot'+TOKEN+'/setWebhook',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:BASE.replace(/\/$/,'')+'/telegram',secret_token:SECRET,allowed_updates:['message'],max_connections:1,drop_pending_updates:false})});const result=await r.json();if(!result.ok)throw Error('Webhook setup failed');ready=true;console.log('Webhook configured')}catch{console.error('Secret/configuration verification failed. No credentials logged.')}}
initialize();

import 'dotenv/config';
import express from 'express';
import http from 'http';
import cors from 'cors';
import { Server } from 'socket.io';
import admin from 'firebase-admin';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const server = http.createServer(app);
const allowedOrigin = process.env.CLIENT_ORIGIN || true;
app.use(cors({ origin: allowedOrigin }));
app.use(express.json({ limit: '32kb' }));
app.use(express.static(path.join(__dirname, 'public')));

let firebaseReady = false;
if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
  try {
    const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
    admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
    firebaseReady = true;
  } catch (err) {
    console.error('Firebase Admin initialization failed:', err.message);
  }
}
const db = firebaseReady ? admin.firestore() : null;
const demoAuth = process.env.ALLOW_DEMO_AUTH === 'true' && !firebaseReady;
const io = new Server(server, { cors: { origin: allowedOrigin } });

const weapons = {
  sidearm: { name: 'Sidearm', price: 0, damage: 25, fireRate: 360, ammo: 12 },
  smg: { name: 'Vector SMG', price: 450, damage: 13, fireRate: 105, ammo: 28 },
  rifle: { name: 'Pulse Rifle', price: 900, damage: 34, fireRate: 260, ammo: 24 },
  shotgun: { name: 'Breach Shotgun', price: 1200, damage: 16, fireRate: 780, ammo: 6 },
  sniper: { name: 'Longshot', price: 1800, damage: 90, fireRate: 1100, ammo: 5 },
  rpg: { name: 'Warhead RPG', price: 2400, damage: 100, fireRate: 1400, ammo: 1 },
  s1_custom: { name: 'NEON REAPER', price: 0, damage: 38, fireRate: 220, ammo: 30 }
};
const crateThemes = [
  { id:'standard', name:'STANDARD SUPPLY', price:250, icon:'✦', theme:'Everyday finishes', skinIds:['arctic','crimson','cobalt'] },
  { id:'neon', name:'NEON CITY', price:450, icon:'▣', theme:'Bright cyberpunk colors', skinIds:['neon_pink','neon_lime','neon_blue'] },
  { id:'inferno', name:'INFERNO', price:650, icon:'♨', theme:'Heat-forged weapon skins', skinIds:['magma','ember','ash'] },
  { id:'frost', name:'FROSTBITE', price:650, icon:'❄', theme:'Ice and winter camo', skinIds:['glacier','snowfall','permafrost'] },
  { id:'royal', name:'ROYAL VAULT', price:900, icon:'♛', theme:'Gold, jewels and prestige', skinIds:['royal_gold','ruby','sapphire'] },
  { id:'toxic', name:'TOXIC WASTE', price:800, icon:'☣', theme:'Radioactive hazard styles', skinIds:['toxic','acid','hazmat'] },
  { id:'galaxy', name:'DEEP SPACE', price:1100, icon:'✧', theme:'Cosmic and celestial finishes', skinIds:['nebula','stardust','eclipse'] },
  { id:'shadow', name:'SHADOW OPS', price:950, icon:'◈', theme:'Stealth tactical finishes', skinIds:['midnight','carbon','spectre'] },
  { id:'ancient', name:'ANCIENT RELICS', price:1250, icon:'◇', theme:'Forgotten and mystical designs', skinIds:['jade_relic','sunstone','runic'] },
  { id:'prism', name:'PRISMATIC', price:1500, icon:'✺', theme:'Rare shifting-color finishes', skinIds:['prism','holo','aurora'] }
];
const crates = Object.fromEntries(crateThemes.map(c=>[c.id,c]));
const skins = [
  ['arctic','ARCTIC CAMO','#b9e8f2','COMMON'],['crimson','CRIMSON EDGE','#ef555b','COMMON'],['cobalt','COBALT STRIKE','#4d8cff','COMMON'],
  ['neon_pink','PINK PULSE','#ff4fd8','RARE'],['neon_lime','NEON VOLT','#b5ff38','RARE'],['neon_blue','CYBER BLUE','#36d9ff','RARE'],
  ['magma','MAGMA CORE','#ff572e','EPIC'],['ember','EMBER VEIL','#ff9a38','RARE'],['ash','VOLCANIC ASH','#777b86','COMMON'],
  ['glacier','GLACIER GLASS','#8cecff','EPIC'],['snowfall','SNOWFALL','#e9f5ff','RARE'],['permafrost','PERMAFROST','#7ca9d9','RARE'],
  ['royal_gold','IMPERIAL GOLD','#f5c85c','LEGENDARY'],['ruby','ROYAL RUBY','#d52b55','EPIC'],['sapphire','ROYAL SAPPHIRE','#3868d8','EPIC'],
  ['toxic','TOXIC CIRCUIT','#8df05d','RARE'],['acid','ACID SPLASH','#c5f52c','EPIC'],['hazmat','HAZMAT STRIPE','#e3d92b','COMMON'],
  ['nebula','NEBULA DRIFT','#8d69ff','LEGENDARY'],['stardust','STARDUST','#f0c8ff','EPIC'],['eclipse','SOLAR ECLIPSE','#36324f','EPIC'],
  ['midnight','MIDNIGHT BLACK','#252d3c','RARE'],['carbon','CARBON FIBER','#68717e','COMMON'],['spectre','SPECTRE VEIL','#9babc0','EPIC'],
  ['jade_relic','JADE RELIC','#36b88a','EPIC'],['sunstone','SUNSTONE','#e9a348','RARE'],['runic','RUNIC STEEL','#8795c9','LEGENDARY'],
  ['prism','PRISMATIC','#ec79e8','LEGENDARY'],['holo','HOLOGRAPHIC','#77e8d1','LEGENDARY'],['aurora','AURORA SHIFT','#83aaff','LEGENDARY']
].map(([id,name,color,rarity])=>({id,name,color,rarity}));
const ranks = [
  { name: 'BRONZE', min: 0 }, { name: 'SILVER', min: 900 }, { name: 'GOLD', min: 1100 },
  { name: 'PLATINUM', min: 1300 }, { name: 'DIAMOND', min: 1500 },
  { name: 'MASTER', min: 1750 }, { name: 'CHAMPION', min: 2000 }
];
const playerCache = new Map();
const matches = new Map();
const queue = [];
const onlineByUid = new Map();

function rankFor(elo) {
  return [...ranks].reverse().find(r => elo >= r.min) || ranks[0];
}
function publicProfile(p) {
  return { uid:p.uid, name:p.name, photoURL:p.photoURL, coins:p.coins, elo:p.elo,
    wins:p.wins, losses:p.losses, ownedWeapons:p.ownedWeapons, equippedWeapon:p.equippedWeapon,
    friends:p.friends || [], ownedSkins:p.ownedSkins || [], equippedSkins:p.equippedSkins || {},
    seasonXP:p.seasonXP || 0, battlePassPremium:!!p.battlePassPremium, claimedBattlePassTiers:p.claimedBattlePassTiers || [],
    rank:rankFor(p.elo).name };
}
async function loadProfile(user) {
  if (playerCache.has(user.uid)) return playerCache.get(user.uid);
  let p = null;
  if (db) {
    const ref = db.collection('players').doc(user.uid);
    const snap = await ref.get();
    p = snap.exists ? snap.data() : null;
  }
  p ||= { uid:user.uid, name:user.name || 'Player', photoURL:user.photoURL || '',
    coins:500, elo:1000, wins:0, losses:0, ownedWeapons:['sidearm'], equippedWeapon:'sidearm',
    friends:[], ownedSkins:[], equippedSkins:{}, seasonXP:0, battlePassPremium:false, claimedBattlePassTiers:[] };
  p.uid = user.uid; p.name = user.name || p.name || 'Player'; p.photoURL = user.photoURL || p.photoURL || '';
  p.friends ||= []; p.ownedSkins ||= []; p.equippedSkins ||= {}; p.seasonXP ||= 0; p.battlePassPremium ||= false; p.claimedBattlePassTiers ||= []; p.nameLower = String(p.name).toLowerCase();
  if (db) await db.collection('players').doc(user.uid).set(p, { merge:true });
  playerCache.set(user.uid,p);
  return p;
}
async function saveProfile(p) {
  playerCache.set(p.uid,p);
  if (db) await db.collection('players').doc(p.uid).set(p, { merge:true });
}
async function verifyToken(token) {
  if (firebaseReady) {
    const decoded = await admin.auth().verifyIdToken(token);
    return { uid:decoded.uid, name:decoded.name || 'Player', photoURL:decoded.picture || '' };
  }
  if (demoAuth && token === 'demo-local-token') return { uid:'demo-player', name:'Demo Player', photoURL:'' };
  throw new Error('Authentication is not configured. Set up Firebase Google sign-in.');
}
async function authMiddleware(req,res,next) {
  try {
    const token = (req.headers.authorization || '').replace(/^Bearer /,'');
    if (!token) return res.status(401).json({ error:'Sign in required.' });
    req.user = await verifyToken(token);
    req.profile = await loadProfile(req.user);
    next();
  } catch (e) { res.status(401).json({ error:e.message || 'Authentication failed.' }); }
}

app.get('/api/health', (_req,res) => res.json({ ok:true, firebase:firebaseReady, demoAuth }));
app.get('/api/me', authMiddleware, (req,res) => res.json(publicProfile(req.profile)));
app.post('/api/shop/buy', authMiddleware, async (req,res) => {
  const { weaponId } = req.body || {};
  const weapon = weapons[weaponId], p = req.profile;
  if (!weapon) return res.status(400).json({ error:'Unknown weapon.' });
  if (weaponId==='s1_custom') return res.status(403).json({ error:'NEON REAPER is exclusive to the Season 01 Battle Pass Tier 10 reward.' });
  if (p.ownedWeapons.includes(weaponId)) return res.status(409).json({ error:'Already owned.' });
  if (p.coins < weapon.price) return res.status(400).json({ error:'Not enough coins.' });
  p.coins -= weapon.price; p.ownedWeapons.push(weaponId);
  await saveProfile(p);
  res.json({ profile:publicProfile(p) });
});
app.post('/api/shop/equip', authMiddleware, async (req,res) => {
  const { weaponId } = req.body || {}, p = req.profile;
  if (!p.ownedWeapons.includes(weaponId)) return res.status(403).json({ error:'Weapon not owned.' });
  p.equippedWeapon = weaponId; await saveProfile(p);
  res.json({ profile:publicProfile(p) });
});

app.get('/api/leaderboard', async (_req,res) => {
  try {
    let rows=[];
    if (db) {
      const snap=await db.collection('players').orderBy('elo','desc').limit(25).get();
      rows=snap.docs.map(d=>d.data());
    } else rows=[...playerCache.values()].sort((a,b)=>b.elo-a.elo).slice(0,25);
    res.json({ leaderboard:rows.map((p,i)=>({ place:i+1, uid:p.uid, name:p.name || 'Player', photoURL:p.photoURL || '', elo:p.elo || 1000, rank:rankFor(p.elo || 1000).name, wins:p.wins || 0 })) });
  } catch(e) { res.status(500).json({error:'Could not load leaderboard.'}); }
});
app.get('/api/friends', authMiddleware, async (req,res) => {
  try {
    const ids=req.profile.friends || [];
    let friends=[];
    for (const uid of ids.slice(0,100)) {
      let p=playerCache.get(uid);
      if (!p && db) { const snap=await db.collection('players').doc(uid).get(); if(snap.exists)p=snap.data(); }
      if (p) friends.push({uid:p.uid,name:p.name || 'Player',photoURL:p.photoURL || '',elo:p.elo || 1000,rank:rankFor(p.elo || 1000).name});
    }
    res.json({friends});
  } catch(e) { res.status(500).json({error:'Could not load friends.'}); }
});
app.post('/api/friends/add', authMiddleware, async (req,res) => {
  const query=String(req.body?.name || '').trim();
  if (!query || query.length>40) return res.status(400).json({error:'Enter a valid player name.'});
  let target=null;
  if (db) {
    const snap=await db.collection('players').where('nameLower','==',query.toLowerCase()).limit(2).get();
    if (!snap.empty) target=snap.docs[0].data();
  } else target=[...playerCache.values()].find(p=>p.name.toLowerCase()===query.toLowerCase());
  if (!target) return res.status(404).json({error:'Player not found. They must sign in at least once.'});
  if (target.uid===req.profile.uid) return res.status(400).json({error:'You cannot add yourself.'});
  const me=req.profile;
  if ((me.friends||[]).includes(target.uid)) return res.status(409).json({error:'Already friends.'});
  me.friends=[...(me.friends||[]),target.uid]; target.friends=[...(target.friends||[]),me.uid];
  await Promise.all([saveProfile(me),saveProfile(target)]);
  res.json({profile:publicProfile(me),friend:{uid:target.uid,name:target.name}});
});
app.get('/api/crates', (req,res) => res.json({crates:crateThemes.map(({id,name,price,icon,theme,skinIds})=>({id,name,price,icon,theme,dropCount:skinIds.length}))}));
app.post('/api/crates/open', authMiddleware, async (req,res) => {
  const p=req.profile, crate=crates[String(req.body?.crateId||'standard')];
  if (!crate) return res.status(404).json({error:'Crate not found.'});
  if (p.coins<crate.price) return res.status(400).json({error:'Not enough coins for this crate.'});
  p.coins-=crate.price;
  const pool=crate.skinIds.map(id=>skins.find(s=>s.id===id)).filter(Boolean);
  const skin=pool[crypto.randomInt(0,pool.length)];
  const duplicate=(p.ownedSkins||[]).includes(skin.id);
  if (!duplicate) p.ownedSkins=[...(p.ownedSkins||[]),skin.id];
  else p.coins+=Math.min(100,Math.floor(crate.price*.2));
  await saveProfile(p);
  res.json({profile:publicProfile(p),skin,crate:{id:crate.id,name:crate.name},duplicate,refund:duplicate?Math.min(100,Math.floor(crate.price*.2)):0});
});
app.post('/api/skins/equip', authMiddleware, async (req,res) => {
  const {weaponId,skinId}=req.body||{},p=req.profile;
  if (!weapons[weaponId] || !skins.some(s=>s.id===skinId) || !(p.ownedSkins||[]).includes(skinId)) return res.status(400).json({error:'Skin not owned or invalid.'});
  p.equippedSkins ||= {}; p.equippedSkins[weaponId]=skinId;
  await saveProfile(p); res.json({profile:publicProfile(p)});
});


const battlePassRewards=[
  {free:{type:'coins',amount:100},premium:{type:'skin',id:'arctic'}},
  {free:{type:'coins',amount:150},premium:{type:'skin',id:'crimson'}},
  {free:{type:'coins',amount:200},premium:{type:'skin',id:'cobalt'}},
  {free:{type:'coins',amount:250},premium:{type:'skin',id:'magma'}},
  {free:{type:'coins',amount:300},premium:{type:'skin',id:'glacier'}},
  {free:{type:'coins',amount:350},premium:{type:'skin',id:'royal_gold'}},
  {free:{type:'coins',amount:400},premium:{type:'skin',id:'toxic'}},
  {free:{type:'coins',amount:450},premium:{type:'skin',id:'nebula'}},
  {free:{type:'coins',amount:500},premium:{type:'skin',id:'prism'}},
  {free:{type:'coins',amount:750},premium:{type:'customWeapon',id:'s1_custom'}}
];
app.post('/api/battle-pass/premium',authMiddleware,async(req,res)=>{
 const p=req.profile;
 if(p.battlePassPremium)return res.status(409).json({error:'Premium pass already unlocked.'});
 if(p.coins<1200)return res.status(400).json({error:'You need 1,200 coins to unlock Premium.'});
 p.coins-=1200;p.battlePassPremium=true;await saveProfile(p);
 res.json({profile:publicProfile(p)});
});
app.post('/api/battle-pass/claim',authMiddleware,async(req,res)=>{
 const p=req.profile,{tier,track}=req.body||{};
 if(!Number.isInteger(tier)||tier<0||tier>=battlePassRewards.length||!['free','premium'].includes(track))return res.status(400).json({error:'Invalid Battle Pass reward.'});
 if((p.seasonXP||0)<tier*500)return res.status(403).json({error:'Earn more Season XP to unlock this tier.'});
 if(track==='premium'&&!p.battlePassPremium)return res.status(403).json({error:'Unlock Premium to claim this reward.'});
 const key=tier+':'+track;p.claimedBattlePassTiers||=[];
 if(p.claimedBattlePassTiers.includes(key))return res.status(409).json({error:'Reward already claimed.'});
 const reward=battlePassRewards[tier][track];
 if(reward.type==='coins')p.coins+=reward.amount;
 else if(!p.ownedSkins.includes(reward.id))p.ownedSkins.push(reward.id);
 p.claimedBattlePassTiers.push(key);await saveProfile(p);
 res.json({profile:publicProfile(p),reward});
});

app.post('/api/cpu/result', authMiddleware, async (req,res) => {
  const p = req.profile;
  const { won } = req.body || {};
  if (typeof won !== 'boolean') return res.status(400).json({ error:'Invalid result.' });
  // CPU rewards are deliberately modest. Add server-side match verification before public ranked use.
  if (won) { p.coins += 100; p.wins += 1; p.seasonXP=(p.seasonXP||0)+250; }
  else { p.coins += 20; p.losses += 1; p.seasonXP=(p.seasonXP||0)+100; }
  await saveProfile(p);
  res.json({ profile:publicProfile(p), reward:won ? 100 : 20 });
});

const ioAuth = async (socket,next) => {
  try {
    const user = await verifyToken(socket.handshake.auth?.token);
    socket.user = user; socket.profile = await loadProfile(user); next();
  } catch (e) { next(new Error(e.message)); }
};
io.use(ioAuth);

function createMatch(a,b) {
  for (const player of [a,b]) { const qi=queue.findIndex(s=>s.id===player.id); if(qi>=0) queue.splice(qi,1); }
  const id = crypto.randomUUID();
  const match = { id, players:[a.id,b.id], state:new Map(), score:new Map([[a.id,0],[b.id,0]]),
    lastShot:new Map(), finished:false, createdAt:Date.now() };
  matches.set(id,match);
  for (const s of [a,b]) {
    s.join(id); s.data.matchId=id;
    match.state.set(s.id,{ x:s.id===a.id?-5:5, z:0, yaw:s.id===a.id?Math.PI/2:-Math.PI/2, health:100 });
    s.emit('match:found',{ matchId:id, opponent:s.id===a.id?b.profile.name:a.profile.name,
      weapon: s.profile.equippedWeapon, spawn:match.state.get(s.id), targetScore:5 });
  }
  io.to(id).emit('match:state',{ score:Object.fromEntries(match.score) });
}
function finishMatch(match,winnerId) {
  if (match.finished) return;
  match.finished=true;
  const loserId=match.players.find(id=>id!==winnerId);
  const sockets=match.players.map(id=>io.sockets.sockets.get(id)).filter(Boolean);
  const winSocket=sockets.find(s=>s.id===winnerId), loseSocket=sockets.find(s=>s.id===loserId);
  const winner=winSocket?.profile, loser=loseSocket?.profile;
  if (winner && loser) {
    const expected=1/(1+Math.pow(10,(loser.elo-winner.elo)/400));
    const delta=Math.max(8,Math.round(32*(1-expected)));
    winner.elo+=delta; loser.elo-=delta;
    winner.coins+=150; winner.wins+=1; winner.seasonXP=(winner.seasonXP||0)+250; loser.coins+=35; loser.losses+=1; loser.seasonXP=(loser.seasonXP||0)+100;
    Promise.all([saveProfile(winner),saveProfile(loser)]).catch(console.error);
    winSocket.emit('match:over',{won:true,delta,coins:150,profile:publicProfile(winner)});
    loseSocket.emit('match:over',{won:false,delta:-delta,coins:35,profile:publicProfile(loser)});
  } else {
    io.to(match.id).emit('match:over',{won:false,delta:0,coins:0,reason:'Opponent disconnected.'});
  }
  for (const s of sockets) { s.data.matchId=null; s.leave(match.id); }
  setTimeout(()=>matches.delete(match.id),30000);
}
io.on('connection',(socket)=>{
  onlineByUid.set(socket.user.uid,socket);
  socket.emit('profile:update',publicProfile(socket.profile));
  socket.emit('lobby:online', [...onlineByUid.values()].map(s=>({uid:s.user.uid,name:s.profile.name})));
  io.emit('lobby:presence',{uid:socket.user.uid,name:socket.profile.name,online:true});
  socket.on('friend:invite',(targetUid)=>{
    const target=onlineByUid.get(String(targetUid));
    if (!target || !(socket.profile.friends||[]).includes(String(targetUid))) return socket.emit('friend:invite-error','Friend is offline or not on your friends list.');
    target.emit('friend:invite',{fromUid:socket.user.uid,fromName:socket.profile.name});
    socket.emit('friend:invite-sent',target.profile.name);
  });
  socket.on('friend:accept',(fromUid)=>{
    const inviter=onlineByUid.get(String(fromUid));
    if (!inviter || !(socket.profile.friends||[]).includes(String(fromUid)) || !(inviter.profile.friends||[]).includes(socket.user.uid)) return socket.emit('friend:invite-error','Invite is no longer available.');
    if(socket.data.matchId || inviter.data.matchId) return socket.emit('friend:invite-error','One player is already in a match.');
    createMatch(inviter,socket);
  });
  socket.on('queue:join',()=>{
    if (socket.data.matchId) return;
    const index=queue.findIndex(s=>s.connected && s.id!==socket.id && !s.data.matchId);
    if (index>=0) createMatch(queue.splice(index,1)[0],socket);
    else { queue.push(socket); socket.emit('queue:waiting'); }
  });
  socket.on('queue:leave',()=>{
    const i=queue.findIndex(s=>s.id===socket.id); if(i>=0) queue.splice(i,1);
  });
  socket.on('player:emote',(payload)=>{
    const m=matches.get(socket.data.matchId); if(!m || m.finished) return;
    const allowed=['orange-justice','take-the-l','floss','best-mates','electro-shuffle','robot'];
    if(!payload || !allowed.includes(payload.dance)) return;
    socket.to(m.id).emit('player:emote',{dance:payload.dance,emoji:String(payload.emoji||'🪩').slice(0,4),label:String(payload.label||'DANCE').slice(0,16)});
  });
  socket.on('player:move',(payload)=>{
    const m=matches.get(socket.data.matchId); if(!m || m.finished) return;
    const x=Math.max(-14,Math.min(14,Number(payload?.x)||0));
    const z=Math.max(-14,Math.min(14,Number(payload?.z)||0));
    const yaw=Number(payload?.yaw)||0;
    const old=m.state.get(socket.id); if(!old) return;
    const next={...old,x,z,yaw};
    m.state.set(socket.id,next);
    socket.to(m.id).emit('player:state',{ id:socket.id,...next });
  });
  socket.on('player:shoot',(payload)=>{
    const m=matches.get(socket.data.matchId); if(!m || m.finished) return;
    const now=Date.now(), weapon=weapons[socket.profile.equippedWeapon]||weapons.sidearm;
    if(now-(m.lastShot.get(socket.id)||0)<weapon.fireRate*.8) return;
    m.lastShot.set(socket.id,now);
    const shooter=m.state.get(socket.id), targetId=m.players.find(id=>id!==socket.id), target=m.state.get(targetId);
    if(!shooter||!target) return;
    const dx=target.x-shooter.x, dz=target.z-shooter.z, dist=Math.hypot(dx,dz);
    const angle=Math.atan2(dx,dz), diff=Math.atan2(Math.sin(angle-shooter.yaw),Math.cos(angle-shooter.yaw));
    const isRpg=weapon.name.includes('RPG');
    const spread=weapon.name.includes('Shotgun')?0.23:(isRpg?0.2:0.12);
    const maxRange=isRpg?24:20;
    if(dist<maxRange && Math.abs(diff)<spread) {
      target.health-=weapon.damage;
      io.to(m.id).emit('combat:hit',{ targetId,health:Math.max(0,target.health),shooterId:socket.id });
      if(target.health<=0) {
        m.score.set(socket.id,(m.score.get(socket.id)||0)+1);
        io.to(m.id).emit('round:respawn',{ targetId,score:Object.fromEntries(m.score) });
        target.health=100; target.x=targetId===m.players[0]?-5:5; target.z=0;
        if(m.score.get(socket.id)>=5) finishMatch(m,socket.id);
      }
    } else socket.emit('combat:miss');
  });
  socket.on('disconnect',()=>{
    if (onlineByUid.get(socket.user.uid)?.id===socket.id) { onlineByUid.delete(socket.user.uid); io.emit('lobby:presence',{uid:socket.user.uid,name:socket.profile.name,online:false}); }
    const qi=queue.findIndex(s=>s.id===socket.id); if(qi>=0) queue.splice(qi,1);
    const m=matches.get(socket.data.matchId);
    if(m && !m.finished) {
      const otherId=m.players.find(id=>id!==socket.id);
      const other=io.sockets.sockets.get(otherId);
      if(other) { other.emit('match:over',{won:true,delta:0,coins:50,reason:'Opponent disconnected.'}); other.data.matchId=null; other.leave(m.id); }
      m.finished=true; setTimeout(()=>matches.delete(m.id),10000);
    }
  });
});

const port=process.env.PORT||3000;
server.listen(port,()=>console.log(`ACE ARENA listening on ${port}`));

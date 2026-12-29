const crypto = require('crypto');
const { createClient } = require('@libsql/client/web');
let _db;
function db(){ if(!_db){ if(!process.env.TURSO_URL) throw new Error('TURSO_URL env var is missing in Vercel settings'); _db=createClient({ url: process.env.TURSO_URL, authToken: process.env.TURSO_AUTH_TOKEN }); } return _db; }
const DEFAULTS = ["Department of Computer Science", "Department of Computer Engineering", "Department of Electrical Engineering", "Department of Civil Engineering", "Department of Mechanical Engineering", "Department of Chemical Engineering", "Department of Architectural Engineering & Design", "Department of Architecture", "Department of Chemistry", "Department of Physics", "Department of Mathematics", "Department of Geological Engineering", "Department of Metallurgical & Materials Engineering", "Department of Polymer & Process Engineering", "Department of Mining Engineering", "Department of Mechatronics & Control Engineering", "Department of Industrial & Manufacturing Engineering", "Department of Transportation Engineering & Management", "Department of City & Regional Planning", "Department of Product & Industrial Design", "Department of Humanities, Social Sciences & Modern Languages", "Institute of Data Science", "Institute of Environmental Engineering & Research", "Institute of Business & Management", "Automotive Engineering Centre", "Admin Block", "Lecture Theaters", "Computing Block", "Main Block Auditorium", "Ali Mardan Hall", "Allama Iqbal Hall", "Liaquat Hall", "Mahmood Ghaznavi Hall", "Muhammad Bin Qasim Hall", "Mumtaz Hall (East & West Wings)", "Quaid-e-Azam Hall", "Sir Syed Hall", "Zubair Hall", "Abdul Sattar Edhi Hall", "Sultan Mahmood Ghaznavi Hall", "Khalid Hall", "Tariq Hall", "Usman Hall", "Al-Zohra Hall", "Khadeeja Hall", "Ayesha Hall", "New Girls Hostel", "C Hall Girls Hostel", "Umer Hall", "D Hall", "Student Service Center (SSC)", "Boys SSC Cafeteria", "Girls Hostel Canteen", "Hostel Mess / Dining Areas", "Campus Tea & Snacks Points", "General Store / Food Shops near SSC"];
let ready;
async function init(){ if(!ready){ ready=(async()=>{
  await db().execute('CREATE TABLE IF NOT EXISTS locations (name TEXT PRIMARY KEY)');
  for(const l of DEFAULTS) await db().execute({sql:'INSERT OR IGNORE INTO locations (name) VALUES (?)',args:[l]});
  await db().execute(`CREATE TABLE IF NOT EXISTS results (id TEXT PRIMARY KEY, location TEXT NOT NULL, latency REAL NOT NULL, jitter REAL NOT NULL, packet_loss REAL NOT NULL, download REAL NOT NULL, upload REAL NOT NULL, ip TEXT, subnet TEXT, quality INTEGER, diagnosis TEXT, level TEXT, created_at TEXT NOT NULL)`);
})(); } return ready; }
const cleanIp=ip=>String(ip||'').replace('::ffff:','');
function subnetOf(ip){const p=cleanIp(ip).split('.');return p.length===4?`${p[0]}.${p[1]}.${p[2]}.0/24`:'Unknown subnet';}
function diagnose(r){
  if(r.packetLoss>=10)return{level:'red',text:'Severe packet loss. Likely weak Wi-Fi signal, interference, or an overloaded access point.'};
  if(r.latency>=180&&r.download>=10)return{level:'yellow',text:'High latency but usable speed. Likely local Wi-Fi congestion or a busy access point.'};
  if(r.download<3&&r.latency>=120)return{level:'red',text:'Low throughput with high latency. Likely congestion on the campus link or access point.'};
  if(r.jitter>=50)return{level:'yellow',text:'High jitter. Connection is unstable; voice/video calls may break.'};
  if(r.download<5)return{level:'yellow',text:'Download speed is low. Check peak-hour congestion and signal strength.'};
  return{level:'green',text:'Healthy connection. Latency, loss and throughput are within normal range.'};}
function quality(r){let s=100;s-=Math.min(35,Math.max(0,r.latency-40)/6);s-=Math.min(20,r.jitter/3);s-=Math.min(30,r.packetLoss*2.5);
  if(r.download<25)s-=(25-r.download)*0.7;if(r.upload<10)s-=(10-r.upload)*0.5;return Math.max(0,Math.min(100,Math.round(s)));}
const row=r=>({id:r.id,location:r.location,latency:+r.latency,jitter:+r.jitter,packetLoss:+r.packet_loss,download:+r.download,upload:+r.upload,ip:r.ip,subnet:r.subnet,quality:+r.quality,diagnosis:r.diagnosis,level:r.level,createdAt:r.created_at});
async function locations(){const rs=await db().execute('SELECT name FROM locations ORDER BY name');return rs.rows.map(r=>r.name);}
function analyse(rows,locs){const byLoc={};
  for(const loc of locs){const list=rows.filter(r=>r.location===loc);const latest=list[0]||null;
    const avg=k=>list.length?+(list.reduce((a,r)=>a+r[k],0)/list.length).toFixed(1):null;
    byLoc[loc]={location:loc,tests:list.length,latest,avgLatency:avg('latency'),avgDownload:avg('download'),avgUpload:avg('upload'),avgLoss:avg('packetLoss'),status:latest?latest.level:'grey'};}
  const hourly=Array.from({length:24},(_,h)=>{const list=rows.filter(r=>new Date(r.createdAt).getHours()===h);
    return{hour:h,tests:list.length,avgLatency:list.length?+(list.reduce((a,r)=>a+r.latency,0)/list.length).toFixed(1):null,avgDownload:list.length?+(list.reduce((a,r)=>a+r.download,0)/list.length).toFixed(1):null};});
  let prediction='Collect tests at different hours to predict busy hours.';
  const pts=hourly.filter(h=>h.avgLatency!==null);
  if(pts.length>=3){const n=pts.length,mx=pts.reduce((a,p)=>a+p.hour,0)/n,my=pts.reduce((a,p)=>a+p.avgLatency,0)/n;
    const den=pts.reduce((a,p)=>a+(p.hour-mx)**2,0)||1;
    const slope=pts.reduce((a,p)=>a+(p.hour-mx)*(p.avgLatency-my),0)/den,intercept=my-slope*mx;
    const ranked=Array.from({length:24},(_,h)=>({h,y:intercept+slope*h})).sort((a,b)=>b.y-a.y).slice(0,3);
    prediction=`Predicted busiest hours: ${ranked.map(r=>String(r.h).padStart(2,'0')+':00').join(', ')} (linear regression of latency vs hour).`;}
  let anomalies=[];
  if(rows.length>=5){const mean=rows.reduce((a,r)=>a+r.latency,0)/rows.length;
    const sd=Math.sqrt(rows.reduce((a,r)=>a+(r.latency-mean)**2,0)/rows.length);
    anomalies=rows.filter(r=>r.latency>mean+2*sd).slice(0,5);}
  return{locations:Object.values(byLoc),hourly,prediction,anomalies,totalTests:rows.length,
    avgQuality:rows.length?Math.round(rows.reduce((a,r)=>a+r.quality,0)/rows.length):null};}
module.exports=async(req,res)=>{
  const route=new URL(req.url,'http://x').pathname.replace(/^\/api\/?/,'');
  try{
    if(route==='ping')return res.json({pong:Date.now()});
    if(route==='download'){const size=Math.min(10,Math.max(1,Number(req.query.mb||5)))*1024*1024;
      res.setHeader('Content-Type','application/octet-stream');res.setHeader('Cache-Control','no-store');
      return res.end(crypto.randomBytes(size));}
    if(route==='upload'){let n=0;for await(const c of req)n+=c.length;return res.json({bytes:n});}
    await init();
    if(route==='health')return res.json({ok:true,database:'Turso (cloud)',time:new Date().toISOString()});
    if(route==='locations'&&req.method==='GET')return res.json(await locations());
    if(route==='locations'&&req.method==='POST'){const name=String((req.body||{}).name||'').trim().slice(0,60);
      if(name.length<2)return res.status(400).json({error:'Location name too short'});
      await db().execute({sql:'INSERT OR IGNORE INTO locations (name) VALUES (?)',args:[name]});
      return res.status(201).json({name,locations:await locations()});}
    if(route==='results'&&req.method==='GET'){
      const rs=await db().execute('SELECT * FROM results ORDER BY created_at DESC LIMIT 300');
      const rows=rs.rows.map(row);return res.json({results:rows,analysis:analyse(rows,await locations())});}
    if(route==='results'&&req.method==='POST'){const b=req.body||{};
      if(!(await locations()).includes(b.location))return res.status(400).json({error:'Invalid location'});
      const vals=['latency','jitter','packetLoss','download','upload'].map(k=>Number(b[k]));
      if(vals.some(v=>!Number.isFinite(v)||v<0||v>10000)||vals[2]>100)return res.status(400).json({error:'Invalid measurement values'});
      const [latency,jitter,packetLoss,download,upload]=vals;
      const ip=cleanIp((req.headers['x-forwarded-for']||'').split(',')[0]);
      const base={location:b.location,latency,jitter,packetLoss,download,upload};const d=diagnose(base);
      const result={id:crypto.randomUUID(),...base,ip,subnet:subnetOf(ip),quality:quality(base),diagnosis:d.text,level:d.level,createdAt:new Date().toISOString()};
      await db().execute({sql:`INSERT INTO results (id,location,latency,jitter,packet_loss,download,upload,ip,subnet,quality,diagnosis,level,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        args:[result.id,result.location,latency,jitter,packetLoss,download,upload,ip,result.subnet,result.quality,d.text,d.level,result.createdAt]});
      return res.status(201).json(result);}
    return res.status(404).json({error:'Not found'});
  }catch(e){console.error(e);return res.status(500).json({error:'Server error'});}
};

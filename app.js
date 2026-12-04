// Configure these two values from your Supabase project (Project Settings > API).
const SUPABASE_URL = "https://padvszbtltsvbbhrmzvv.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_hbwW1O8HC9yytSKlPuD6TA_VbVFQSFT";
const TABLE = "biodata";
const BUCKET = "biodata-photos";
let sb=null, currentUser=null, currentProfile=null, allAdminRecords=[];

const $=id=>document.getElementById(id);
const show=(id,on=true)=>$(id).classList.toggle("hidden",!on);
const msg=(id,text,kind="notice")=>{const el=$(id);el.textContent=text;el.className="notice "+kind;show(id,true)};
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const statusText=s=>({pending:"प्रलंबित",approved:"मंजूर",rejected:"नामंजूर"}[s]||s);
const isConfigured=()=>SUPABASE_URL.startsWith("https://")&&!SUPABASE_ANON_KEY.startsWith("PASTE_");

function setAuthTab(tab){
 const login=tab==="login";show("loginBox",login);show("signupBox",!login);
 $("loginTab").classList.toggle("active",login);$("signupTab").classList.toggle("active",!login);
}
$("loginTab").onclick=()=>setAuthTab("login");$("signupTab").onclick=()=>setAuthTab("signup");

async function boot(){
 if(!isConfigured()||!window.supabase){show("configNotice",true);return}
 show("configNotice",false);
 sb=window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY);
 const {data:{session}}=await sb.auth.getSession();
 if(session) await enterApp(session.user); else show("auth",true);
 sb.auth.onAuthStateChange((_event,session)=>{setTimeout(()=>session?enterApp(session.user):leaveApp(),0)});
}
async function enterApp(user){
 currentUser=user;show("auth",false);show("app",true);
 const {data:profile,error}=await sb.from("profiles").select("display_name,role").eq("id",user.id).single();
 if(error){msg("globalMsg","खातेची माहिती मिळाली नाही. SQL सेटअप पूर्ण झाला आहे का ते तपासा.","error");return}
 currentProfile=profile;
 $("welcome").textContent="नमस्कार, "+(profile.display_name||user.email);
 $("roleLabel").textContent=profile.role==="admin"?"मुख्य Admin":"वापरकर्ता";
 if(profile.role==="admin"){show("adminArea",true);show("userArea",false);await loadAdminRecords()}
 else{show("userArea",true);show("adminArea",false);await loadUserRecords()}
}
function leaveApp(){currentUser=null;currentProfile=null;show("app",false);show("auth",true)}
$("loginBtn").onclick=async()=>{
 const email=$("loginEmail").value.trim(),password=$("loginPass").value;
 const {error}=await sb.auth.signInWithPassword({email,password});
 if(error)msg("authMsg",error.message,"error");else show("authMsg",false);
};
$("signupBtn").onclick=async()=>{
 const name=$("signupName").value.trim(),email=$("signupEmail").value.trim(),p=$("signupPass").value,p2=$("signupPass2").value;
 if(!name||!email||p.length<8||p!==p2){msg("authMsg","नाव, योग्य ई-मेल आणि जुळणारा किमान ८ अक्षरांचा Password भरा.","error");return}
 const {error}=await sb.auth.signUp({email,password:p,options:{data:{display_name:name}}});
 if(error)msg("authMsg",error.message,"error");else msg("authMsg","नोंदणी झाली. ई-मेल पुष्टी आवश्यक असल्यास Inbox तपासा.","success");
};
$("forgotBtn").onclick=async()=>{
 const email=$("loginEmail").value.trim();if(!email){msg("authMsg","आधी ई-मेल लिहा.","error");return}
 const {error}=await sb.auth.resetPasswordForEmail(email);
 if(error)msg("authMsg",error.message,"error");else msg("authMsg","Password reset लिंक ई-मेलवर पाठवली असल्यास Inbox तपासा.","success");
};
$("logoutBtn").onclick=async()=>{await sb.auth.signOut();leaveApp()};

const formFields=["title","name","dob","time","birthplace","varna","education","height","occupation","expectations","father","father_occupation","address","farming","brothers","sisters","mama","contact_person","contact"];
function formPayload(){const o={};for(const f of formFields)o[f]=$(f).value.trim();return o}
function resetBioForm(){ $("bioForm").reset();$("recordId").value="";$("formTitle").textContent="नवीन परिचय पत्र";show("cancelEdit",false);$("adultConsent").checked=false}
$("cancelEdit").onclick=resetBioForm;
function age18(date){if(!date)return false;const d=new Date(date+"T00:00:00"),today=new Date();let age=today.getFullYear()-d.getFullYear();const m=today.getMonth()-d.getMonth();if(m<0||(m===0&&today.getDate()<d.getDate()))age--;return age>=18}
async function uploadPhoto(file,oldPath){
 if(!file)return oldPath||null;
 if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>5*1024*1024)throw new Error("फोटो JPG/PNG/WebP आणि 5 MB पेक्षा कमी असावा.");
 const ext=file.type==="image/png"?"png":file.type==="image/webp"?"webp":"jpg";
 const path=`${currentUser.id}/${crypto.randomUUID()}.${ext}`;
 const {error}=await sb.storage.from(BUCKET).upload(path,file,{upsert:false,contentType:file.type});
 if(error)throw error;
 if(oldPath)await sb.storage.from(BUCKET).remove([oldPath]);
 return path;
}
$("bioForm").onsubmit=async e=>{
 e.preventDefault();const data=formPayload(),id=$("recordId").value,file=$("photo").files[0];
 if(!age18(data.dob)){msg("userMsg","नोंदणीसाठी वय किमान १८ वर्षे असणे आवश्यक आहे.","error");return}
 if(!/^[0-9]{10}$/.test(data.contact)){msg("userMsg","१० अंकी मोबाईल क्रमांक भरा.","error");return}
 if(!$("adultConsent").checked){msg("userMsg","वय आणि संमतीची पुष्टी आवश्यक आहे.","error");return}
 const btn=$("saveBtn");btn.disabled=true;
 try{
  let oldPath=null;
  if(id){const {data:r,error}=await sb.from(TABLE).select("photo_path").eq("id",id).single();if(error)throw error;oldPath=r.photo_path}
  data.photo_path=await uploadPhoto(file,oldPath);
  if(id){const {error}=await sb.from(TABLE).update({...data,status:"pending",admin_note:null}).eq("id",id);if(error)throw error}
  else{const {error}=await sb.from(TABLE).insert({...data,user_id:currentUser.id,status:"pending"});if(error)throw error}
  msg("userMsg","माहिती जतन झाली. Admin मंजुरीनंतर स्थिती अपडेट होईल.","success");resetBioForm();await loadUserRecords();
 }catch(err){msg("userMsg",err.message||"माहिती जतन करताना अडचण आली.","error")}
 finally{btn.disabled=false}
};
async function photoUrl(path){
 if(!path)return "";
 const {data,error}=await sb.storage.from(BUCKET).createSignedUrl(path,180);
 return error?"":data.signedUrl;
}
async function loadUserRecords(){
 const {data,error}=await sb.from(TABLE).select("*").eq("user_id",currentUser.id).order("created_at",{ascending:false});
 if(error){$("userRecords").textContent=error.message;return}
 if(!data.length){$("userRecords").textContent="अजून परिचय पत्र नोंदवलेले नाही.";return}
 $("userRecords").innerHTML=`<table><thead><tr><th>नाव</th><th>स्थिती</th><th>Admin संदेश</th><th>कृती</th></tr></thead><tbody>${data.map(r=>`<tr><td>${esc(r.title)} ${esc(r.name)}</td><td><span class="pill ${esc(r.status)}">${statusText(r.status)}</span></td><td>${esc(r.admin_note||"—")}</td><td><button class="secondary" data-edit="${r.id}">Edit</button></td></tr>`).join("")}</tbody></table>`;
 $("userRecords").querySelectorAll("[data-edit]").forEach(b=>b.onclick=()=>editRecord(b.dataset.edit));
}
async function editRecord(id){
 const {data:r,error}=await sb.from(TABLE).select("*").eq("id",id).single();if(error){msg("userMsg",error.message,"error");return}
 for(const f of formFields)$(f).value=r[f]||"";
 $("recordId").value=r.id;$("formTitle").textContent="परिचय पत्र Edit करा";show("cancelEdit",true);
 $("adultConsent").checked=true;$("bioForm").scrollIntoView({behavior:"smooth"});
}
async function loadAdminRecords(){
 const {data,error}=await sb.from(TABLE).select("*").order("created_at",{ascending:false});
 if(error){$("adminRecords").textContent=error.message;return}
 allAdminRecords=data;
 $("totalCount").textContent=data.length;$("pendingCount").textContent=data.filter(x=>x.status==="pending").length;$("approvedCount").textContent=data.filter(x=>x.status==="approved").length;
 renderAdmin();
}
function renderAdmin(){
 const q=$("searchBox").value.trim().toLowerCase(),st=$("statusFilter").value;
 const rows=allAdminRecords.filter(r=>(!st||r.status===st)&&[r.name,r.birthplace,r.education,r.address].join(" ").toLowerCase().includes(q));
 if(!rows.length){$("adminRecords").textContent="या शोधासाठी नोंदी उपलब्ध नाहीत.";return}
 $("adminRecords").innerHTML=`<table><thead><tr><th>नाव / तपशील</th><th>संपर्क</th><th>स्थिती</th><th>कृती</th></tr></thead><tbody>${rows.map(r=>`<tr><td><b>${esc(r.title)} ${esc(r.name)}</b><br><span class="muted">${esc(r.birthplace||"")} • ${esc(r.education||"")}</span><br><span class="muted">${esc(r.address||"")}</span></td><td>${esc(r.contact)}<br>${esc(r.contact_person||"स्वतः")}</td><td><span class="pill ${esc(r.status)}">${statusText(r.status)}</span><br><span class="muted">${esc(r.admin_note||"")}</span></td><td><button data-view="${r.id}" class="secondary">तपशील</button> <button data-approve="${r.id}" class="ok">मंजूर</button> <button data-reject="${r.id}" class="secondary">नामंजूर</button> <button data-delete="${r.id}" class="danger">Delete</button></td></tr>`).join("")}</tbody></table>`;
 $("adminRecords").querySelectorAll("[data-view]").forEach(b=>b.onclick=()=>adminView(b.dataset.view));
 $("adminRecords").querySelectorAll("[data-approve]").forEach(b=>b.onclick=()=>changeStatus(b.dataset.approve,"approved"));
 $("adminRecords").querySelectorAll("[data-reject]").forEach(b=>b.onclick=()=>changeStatus(b.dataset.reject,"rejected"));
 $("adminRecords").querySelectorAll("[data-delete]").forEach(b=>b.onclick=()=>deleteRecord(b.dataset.delete));
}
async function adminView(id){
 const r=allAdminRecords.find(x=>x.id===id);if(!r)return;
 const photo=await photoUrl(r.photo_path);
 const lines=[["नाव",r.title+" "+r.name],["जन्म तारीख",r.dob],["जन्म वेळ",r.time],["जन्म ठिकाण",r.birthplace],["शिक्षण",r.education],["उंची",r.height],["व्यवसाय",r.occupation],["अपेक्षा",r.expectations],["वडील",r.father],["वडिलांचा व्यवसाय",r.father_occupation],["पत्ता",r.address],["शेती",r.farming],["भाऊ",r.brothers],["बहिणी",r.sisters],["मामा",r.mama],["संपर्क",r.contact],["संपर्क व्यक्ती",r.contact_person]];
 const w=window.open("","_blank");if(!w){alert("तपशील पाहण्यासाठी popup परवानगी द्या.");return}
 w.document.write(`<!doctype html><html lang="mr"><meta charset="utf-8"><title>परिचय पत्र</title><style>body{font:15px sans-serif;max-width:760px;margin:30px auto;padding:15px;color:#302719}h2{color:#80560f}table{width:100%;border-collapse:collapse}td{padding:9px;border-bottom:1px solid #ddd}td:first-child{font-weight:bold;width:35%}img{max-width:150px;max-height:190px;object-fit:cover}</style><h2>बेलदार समाज – परिचय पत्र</h2>${photo?`<img src="${photo}">`:""}<table>${lines.map(([k,v])=>`<tr><td>${esc(k)}</td><td>${esc(v||"—")}</td></tr>`).join("")}</table><p>स्थिती: ${esc(statusText(r.status))}</p></html>`);
 w.document.close();
}
async function changeStatus(id,status){
 let note="";if(status==="rejected"){note=prompt("नामंजुरीचे कारण (ऐच्छिक):")||""}
 const {error}=await sb.from(TABLE).update({status,admin_note:note||null}).eq("id",id);
 if(error)alert(error.message);else await loadAdminRecords();
}
async function deleteRecord(id){
 if(!confirm("हा परिचय पत्र कायमचा Delete करायचा आहे का?"))return;
 const r=allAdminRecords.find(x=>x.id===id);
 const {error}=await sb.from(TABLE).delete().eq("id",id);
 if(error){alert(error.message);return}
 if(r?.photo_path)await sb.storage.from(BUCKET).remove([r.photo_path]);
 await loadAdminRecords();
}
$("searchBox").addEventListener("input",renderAdmin);$("statusFilter").addEventListener("change",renderAdmin);
$("refreshBtn").onclick=loadAdminRecords;
$("csvBtn").onclick=()=>{
 const headers=["नाव","शीर्षक","जन्म तारीख","जन्म ठिकाण","शिक्षण","उंची","व्यवसाय","वडिलांचे नाव","पत्ता","मोबाईल","स्थिती"];
 const rows=allAdminRecords.map(r=>[r.name,r.title,r.dob,r.birthplace,r.education,r.height,r.occupation,r.father,r.address,r.contact,statusText(r.status)]);
 const csv="\uFEFF"+[headers,...rows].map(row=>row.map(v=>`"${String(v??"").replace(/"/g,'""')}"`).join(",")).join("\r\n");
 const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));a.download="beldar-samaj-records.csv";a.click();URL.revokeObjectURL(a.href);
};
boot();

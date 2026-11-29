
const KG_AUTH = { SESSION_HOURS: 12, MIN_PASSWORD_LENGTH: 10 };

let KG_AUTH_SS_MEMO_ = null;
function authIso_(v) { return v instanceof Date ? v.toISOString() : String(v || ''); }
function authEnsureSheets_() {
  if (KG_AUTH_SS_MEMO_) return KG_AUTH_SS_MEMO_;
  const ss = kgGetSpreadsheet_();
  const specs = {
    Users: ['user_id','email','display_name','password_salt','password_hash','role','status','created_at','last_login_at'],
    UserSessions: ['token_hash','user_id','created_at','expires_at','revoked_at']
  };
  Object.keys(specs).forEach(name => {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    if (sh.getLastRow() === 0) { sh.appendRow(specs[name]); sh.getRange(1, 1, sh.getMaxRows(), specs[name].length).setNumberFormat('@'); }
  });
  KG_AUTH_SS_MEMO_ = ss;
  return ss;
}
function authJson_(ok, data) { return Object.assign({ok:ok}, data || {}); }
function authNormalizeEmail_(email) {
  const value = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new Error('Format email tidak valid.');
  return value;
}
function authPasswordHash_(password, salt) {
  const pepper = PropertiesService.getScriptProperties().getProperty('KG_AUTH_PEPPER');
  if (!pepper) throw new Error('KG_AUTH_PEPPER belum diatur di Script Properties.');
  let value = String(password) + '|' + salt + '|' + pepper;
  for (let i=0;i<12000;i++) value = Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, value));
  return value;
}
function authFindUser_(email) {
  const sh = authEnsureSheets_().getSheetByName('Users');
  const values = sh.getDataRange().getValues();
  const headers = values[0];
  for (let i=1;i<values.length;i++) {
    const row = {};
    headers.forEach((h,j)=>row[h]=values[i][j]);
    if (String(row.email).toLowerCase()===email) return {row:i+1,data:row,headers:headers};
  }
  return null;
}
function registerStudent(payload) {
  authEnsureSheets_();
  const email = authNormalizeEmail_(payload && payload.email);
  const name = String(payload && payload.displayName || '').trim().slice(0,100);
  const password = String(payload && payload.password || '');
  if (name.length < 2) throw new Error('Nama minimal 2 karakter.');
  if (password.length < KG_AUTH.MIN_PASSWORD_LENGTH) throw new Error('Password minimal 10 karakter.');
  const lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    if (authFindUser_(email)) throw new Error('Email sudah terdaftar. Silakan masuk.');
    const salt = Utilities.getUuid();
    const sh = SpreadsheetApp.openById(KG_CONFIG.SPREADSHEET_ID).getSheetByName('Users');
    sh.appendRow([Utilities.getUuid(),email,name,salt,authPasswordHash_(password,salt),'student','active',new Date().toISOString(),'']);
    return authLoginInternal_(email,password);
  } finally { lock.releaseLock(); }
}
function loginUser(payload) {
  authEnsureSheets_();
  const email = authNormalizeEmail_(payload && payload.email);
  const password = String(payload && payload.password || '');
  const found = authFindUser_(email);
  if (!found || found.data.status !== 'active' || authPasswordHash_(password,found.data.password_salt) !== found.data.password_hash) throw new Error('Email atau password salah.');
  return authLoginInternal_(email,password);
}
function authLoginInternal_(email,password) {
  const found = authFindUser_(email);
  const token = Utilities.getUuid() + '.' + Utilities.getUuid();
  const tokenHash = Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,token));
  const now = new Date();
  const expires = new Date(now.getTime()+KG_AUTH.SESSION_HOURS*3600000);
  const sh = SpreadsheetApp.openById(KG_CONFIG.SPREADSHEET_ID).getSheetByName('UserSessions');
  sh.appendRow([tokenHash,found.data.user_id,now.toISOString(),expires.toISOString(),'']);
  const users = SpreadsheetApp.openById(KG_CONFIG.SPREADSHEET_ID).getSheetByName('Users');
  users.getRange(found.row,9).setValue(now.toISOString());
  return authJson_(true,{token:token,user:{id:found.data.user_id,email:found.data.email,name:found.data.display_name,role:found.data.role},expiresAt:expires.toISOString()});
}
function validateAuthToken(token) {
  if (!token) throw new Error('Silakan masuk kembali.');
  const tokenHash = Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,String(token)));
  const sh = authEnsureSheets_().getSheetByName('UserSessions');
  const values = sh.getDataRange().getValues();
  for (let i=1;i<values.length;i++) {
    if (String(values[i][0])===tokenHash) {
      if (values[i][4]) throw new Error('Sesi sudah berakhir. Silakan masuk kembali.');
      if (new Date(authIso_(values[i][3])).getTime()<Date.now()) throw new Error('Sesi kedaluwarsa. Silakan masuk kembali.');
      const user = authFindUserById_(String(values[i][1]));
      if (!user || user.status!=='active') throw new Error('Akun tidak aktif.');
      return {id:user.user_id,email:user.email,name:user.display_name,role:user.role};
    }
  }
  throw new Error('Sesi tidak valid. Silakan masuk kembali.');
}
function authFindUserById_(id) {
  const sh=authEnsureSheets_().getSheetByName('Users'), v=sh.getDataRange().getValues(), h=v[0];
  for(let i=1;i<v.length;i++) if(String(v[i][0])===id){const o={};h.forEach((k,j)=>o[k]=v[i][j]);return o;}
  return null;
}
function logoutUser(payload) {
  const token=String(payload && payload.token || '');
  if (!token) return {ok:true};
  const hash=Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,token));
  const sh=authEnsureSheets_().getSheetByName('UserSessions'),v=sh.getDataRange().getValues();
  for(let i=1;i<v.length;i++) if(String(v[i][0])===hash){sh.getRange(i+1,5).setValue(new Date().toISOString());break;}
  return {ok:true};
}
function getCurrentUser(payload) {
  const user=validateAuthToken(payload && payload.token);
  return {ok:true,user:user};
}
// Run once from Apps Script editor after setting KG_AUTH_PEPPER and INITIAL_ADMIN_EMAIL/PASSWORD.
// A setup key is required and consumed to prevent public callers from creating arbitrary admins.
function provisionInitialAdmin() {
  const props=PropertiesService.getScriptProperties();
  if (props.getProperty('INITIAL_ADMIN_SETUP_ENABLED') !== 'true') throw new Error('Aktifkan INITIAL_ADMIN_SETUP_ENABLED=true hanya saat membuat admin pertama.');
  const email=authNormalizeEmail_(props.getProperty('INITIAL_ADMIN_EMAIL'));
  const password=String(props.getProperty('INITIAL_ADMIN_PASSWORD')||'');
  const name=String(props.getProperty('INITIAL_ADMIN_NAME')||'Administrator');
  if(password.length<KG_AUTH.MIN_PASSWORD_LENGTH) throw new Error('INITIAL_ADMIN_PASSWORD minimal 10 karakter.');
  authEnsureSheets_();
  if(authFindUser_(email)) throw new Error('Admin dengan email tersebut sudah ada.');
  const salt=Utilities.getUuid();
  SpreadsheetApp.openById(KG_CONFIG.SPREADSHEET_ID).getSheetByName('Users')
    .appendRow([Utilities.getUuid(),email,name,salt,authPasswordHash_(password,salt),'admin','active',new Date().toISOString(),'']);
  props.deleteProperty('INITIAL_ADMIN_SETUP_ENABLED');
  props.deleteProperty('INITIAL_ADMIN_PASSWORD');
  return {ok:true,message:'Admin awal berhasil dibuat.'};
}
function listUsersForAdmin(payload) {
  const actor=validateAuthToken(payload && payload.token);
  if(actor.role!=='admin') throw new Error('Akses khusus admin.');
  const sh=authEnsureSheets_().getSheetByName('Users'),v=sh.getDataRange().getValues(),h=v[0];
  return v.slice(1).filter(r=>r[0]).map(r=>({id:r[0],email:r[1],name:r[2],role:r[5],status:r[6],createdAt:authIso_(r[7])}));
}

function requireAuth_(payload) {
  return validateAuthToken(payload && (payload.authToken || payload.token));
}

// Jalankan lewat setupDatabase(): paksa kolom Users/UserSessions menjadi teks agar tanggal/hash tidak diubah Sheets.
function authFormatPlainText_() {
  const ss = authEnsureSheets_();
  ['Users','UserSessions'].forEach(name => {
    const sh = ss.getSheetByName(name);
    if (sh) sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).setNumberFormat('@');
  });
}

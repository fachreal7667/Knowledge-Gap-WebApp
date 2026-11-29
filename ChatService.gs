// ===== AI Tutor (Gemini) =====
const KG_AI = { TIMEOUT_NOTE: 'UrlFetchApp tidak punya timeout kustom; gunakan satu retry saja.', MODEL_CACHE_KEY: 'kg_ai_model', MODEL_CACHE_SEC: 6 * 3600, MAX_OUTPUT_TOKENS: 2048, BASE: 'https://generativelanguage.googleapis.com/v1beta' };

function kgGeminiFetch_(path, apiKey, body) {
  const opts = { method: body ? 'post' : 'get', headers: { 'x-goog-api-key': apiKey }, muteHttpExceptions: true };
  if (body) { opts.contentType = 'application/json'; opts.payload = JSON.stringify(body); }
  return UrlFetchApp.fetch(KG_AI.BASE + path, opts);
}

// Pilih model yang benar-benar tersedia untuk API key ini (hindari 404 karena model dipensiunkan).
function kgPickModel_(apiKey, forceRefresh) {
  const props = PropertiesService.getScriptProperties();
  const override = props.getProperty('GEMINI_MODEL');
  if (override && !forceRefresh) return override;
  const cache = CacheService.getScriptCache();
  if (!forceRefresh) { const hit = cache.get(KG_AI.MODEL_CACHE_KEY); if (hit) return hit; }
  const res = kgGeminiFetch_('/models?pageSize=200', apiKey);
  const code = res.getResponseCode();
  if (code === 400 || code === 403) throw new Error('GEMINI_API_KEY tidak valid atau tidak punya izin (HTTP ' + code + ').');
  if (code < 200 || code >= 300) throw new Error('Tidak dapat mengambil daftar model Gemini (HTTP ' + code + ').');
  const names = (JSON.parse(res.getContentText()).models || [])
    .filter(m => (m.supportedGenerationMethods || []).indexOf('generateContent') >= 0)
    .map(m => String(m.name).replace(/^models\//, ''));
  const ver = n => { const m = n.match(/^gemini-(\d+)(?:\.(\d+))?-flash$/); return m ? Number(m[1]) * 100 + Number(m[2] || 0) : -1; };
  const flash = names.filter(n => ver(n) >= 0).sort((a, b) => ver(b) - ver(a));
  let pick = names.indexOf(KG_CONFIG.AI_MODEL) >= 0 ? KG_CONFIG.AI_MODEL : (flash[0] || names.filter(n => /^gemini-[\d.]+-flash-lite$/.test(n))[0]);
  if (!pick) throw new Error('Tidak ada model Gemini Flash yang tersedia untuk API key ini.');
  cache.put(KG_AI.MODEL_CACHE_KEY, pick, KG_AI.MODEL_CACHE_SEC);
  return pick;
}

function kgGenerate_(apiKey, body) {
  let model = kgPickModel_(apiKey, false), refreshed = false;
  for (let attempt = 0; attempt < 3; attempt++) {         // batas tegas: maksimal 3 request
    const res = kgGeminiFetch_('/models/' + encodeURIComponent(model) + ':generateContent', apiKey, body);
    const code = res.getResponseCode(), raw = res.getContentText();
    if (code >= 200 && code < 300) return { data: JSON.parse(raw), model: model };
    if (code === 404 && !refreshed) { refreshed = true; model = kgPickModel_(apiKey, true); continue; }   // model hilang -> cari ulang sekali
    if ((code === 429 || code === 503) && attempt < 2) { Utilities.sleep(1500); continue; }
    if (code === 404) throw new Error('Model Gemini "' + model + '" tidak tersedia. Setel Script Property GEMINI_MODEL ke model yang aktif.');
    if (code === 400 && /API key/i.test(raw)) throw new Error('GEMINI_API_KEY tidak valid.');
    if (code === 403) throw new Error('API key ditolak (HTTP 403). Periksa izin/kuota key di Google AI Studio.');
    if (code === 429) throw new Error('Kuota/rate limit Gemini tercapai. Coba lagi beberapa saat.');
    throw new Error('Layanan AI error ' + code + ': ' + raw.slice(0, 300));
  }
  throw new Error('Layanan AI sedang sibuk. Coba lagi beberapa saat.');
}

function askLearningTutor(payload) {
  const actor = requireAuth_(payload);
  if (!payload || !payload.message) throw new Error('Pesan tidak boleh kosong.');
  const apiKey = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  if (!apiKey) throw new Error('GEMINI_API_KEY belum diatur di Script Properties.');

  // Satu permintaan aktif per pengguna (cegah request ganda/menumpuk).
  const cache = CacheService.getScriptCache(), busyKey = 'kg_chat_busy_' + actor.id;
  if (cache.get(busyKey)) throw new Error('Pertanyaan sebelumnya masih diproses. Tunggu sebentar.');
  cache.put(busyKey, '1', 60);
  try {
    const sessionKey = actor.id + ':' + String(payload.sessionId || 'default').slice(0, 80);   // riwayat terisolasi per pengguna
    const userMessage = String(payload.message).slice(0, 3000);
    const context = payload.context || {};
    const history = getChatHistory_(sessionKey);

    const system = 'Anda adalah tutor pendamping Knowledge Gap untuk mahasiswa. Jawab dalam bahasa Indonesia yang ramah, ringkas, dan bertahap. ' +
      'Gunakan HANYA diagnosis dan evidence pada konteks sesi; jika data diagnosis tidak ada atau belum cukup, katakan terus terang dan jangan mengarang hasil asesmen. ' +
      'Jangan mengubah status diagnosis atau mengklaim root cause tanpa bukti. Beri analogi, langkah belajar, dan satu pertanyaan reflektif/latihan kecil bila relevan. ' +
      'Bimbing mahasiswa menemukan kesalahannya, jangan langsung memberi jawaban akhir tanpa proses. Periksa perhitungan matematika dengan teliti.';
    const ctx = { courseId: context.courseId, targetTopicId: context.targetTopicId, step: context.step, diagnosis: context.diagnosis || null, recoveryState: context.recoveryState || {} };
    let ctxText = JSON.stringify(ctx).slice(0, 7000);
    const ansText = JSON.stringify(context.answers || {}).slice(0, 3000);
    const contents = history.map(x => ({ role: x.role === 'assistant' ? 'model' : 'user', parts: [{ text: x.message }] }));
    contents.push({ role: 'user', parts: [{ text: 'Konteks sesi (JSON): ' + ctxText + '\nJawaban asesmen (dipotong): ' + ansText + '\n\nPertanyaan mahasiswa: ' + userMessage }] });

    const out = kgGenerate_(apiKey, { systemInstruction: { parts: [{ text: system }] }, contents: contents, generationConfig: { temperature: 0.4, maxOutputTokens: KG_AI.MAX_OUTPUT_TOKENS } });
    const cand = (out.data.candidates || [])[0] || {};
    const reply = (((cand.content || {}).parts) || []).map(p => p.text || '').join('\n').trim();
    if (!reply) {
      const why = cand.finishReason || (out.data.promptFeedback && out.data.promptFeedback.blockReason) || 'kosong';
      throw new Error('AI tidak menghasilkan jawaban (' + why + '). Coba ubah pertanyaan.');
    }
    // Simpan riwayat hanya jika sukses, agar tidak ada pesan yatim.
    const now = new Date().toISOString();
    appendObject_('ChatHistory', { session_id: sessionKey, role: 'user', message: userMessage, created_at: now });
    appendObject_('ChatHistory', { session_id: sessionKey, role: 'assistant', message: reply, created_at: new Date().toISOString() });
    return { reply: reply, model: out.model };
  } finally { cache.remove(busyKey); }
}

function getChatHistory_(sessionKey) {
  const sh = sheet_('ChatHistory');
  const last = sh.getLastRow();
  if (last < 2) return [];
  const start = Math.max(2, last - 200);                      // baca 200 baris terakhir saja (performa)
  const rows = sh.getRange(start, 1, last - start + 1, 3).getDisplayValues().filter(r => r[0] === sessionKey);
  return rows.slice(-KG_CONFIG.MAX_CHAT_HISTORY).map(r => ({ role: r[1], message: r[2] }));
}

// Jalankan dari editor Apps Script untuk menguji koneksi Gemini (lihat Execution log).
function testGemini() {
  const apiKey = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  if (!apiKey) throw new Error('GEMINI_API_KEY belum diatur.');
  const t = Date.now();
  const model = kgPickModel_(apiKey, true);
  const out = kgGenerate_(apiKey, { contents: [{ role: 'user', parts: [{ text: 'Jawab satu kata: berapa 2+3?' }] }], generationConfig: { maxOutputTokens: 256 } });
  const text = (((out.data.candidates || [])[0] || {}).content || {}).parts;
  const report = { modelTerpilih: model, modelDipakai: out.model, jawaban: (text || []).map(p => p.text || '').join('').trim(), waktuMs: Date.now() - t };
  Logger.log(JSON.stringify(report, null, 2));
  return report;
}

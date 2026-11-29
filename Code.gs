function doGet() {
  try {
    return HtmlService.createTemplateFromFile('Index').evaluate()
      .setTitle('Knowledge Gap — Root Cause Learning Diagnosis')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  } catch (err) {
    // Jangan biarkan layar putih: tampilkan penyebab error di halaman.
    const msg = String(err && err.message || err).replace(/[<>&]/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;'}[c]));
    return HtmlService.createHtmlOutput('<div style="font-family:sans-serif;max-width:560px;margin:10vh auto;padding:24px;border:1px solid #fecaca;background:#fef2f2;border-radius:16px"><h2 style="margin:0 0 8px;color:#991b1b">Aplikasi gagal dimuat</h2><p style="margin:0 0 8px;color:#7f1d1d">' + msg + '</p><p style="margin:0;color:#64748b;font-size:13px">Periksa Executions di Apps Script, pastikan semua file (.html dan .gs) lengkap, lalu deploy ulang sebagai versi baru.</p></div>').setTitle('Knowledge Gap — Error');
  }
}
function include(filename) { return HtmlService.createHtmlOutputFromFile(filename).getContent(); }
function getHealth() { return { ok:true, app:'Knowledge Gap Demo', timestamp:new Date().toISOString() }; }

// Jalankan dari editor Apps Script untuk memeriksa konfigurasi (hasil di Execution log).
function diagnoseSetup() {
  const report = {};
  const props = PropertiesService.getScriptProperties();
  report.spreadsheetIdSet = !!KG_CONFIG.SPREADSHEET_ID && KG_CONFIG.SPREADSHEET_ID !== 'PASTE_GOOGLE_SHEET_ID_HERE';
  report.pepperSet = !!props.getProperty('KG_AUTH_PEPPER');
  report.geminiKeySet = !!props.getProperty('GEMINI_API_KEY');
  try {
    const ss = kgGetSpreadsheet_();
    report.spreadsheetUrl = ss.getUrl();
    const names = ss.getSheets().map(s => s.getName());
    report.missingSheets = Object.keys(KG_HEADERS).concat(['Users','UserSessions']).filter(n => names.indexOf(n) < 0);
    const users = ss.getSheetByName('Users');
    if (users) {
      const v = users.getDataRange().getValues().slice(1).filter(r => r[0]);
      report.userCount = v.length;
      report.adminCount = v.filter(r => r[5] === 'admin' && r[6] === 'active').length;
    }
  } catch (e) { report.spreadsheetError = String(e && e.message || e); }
  report.hashBenchmarkMs = (function () {
    const t = Date.now(); let v = 'x';
    for (let i = 0; i < 1000; i++) v = Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, v));
    return Date.now() - t; // x12 ≈ waktu hash password
  })();
  Logger.log(JSON.stringify(report, null, 2));
  return report;
}

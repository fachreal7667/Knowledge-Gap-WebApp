const KG_CONFIG = {
  SPREADSHEET_ID: 'PASTE_GOOGLE_SHEET_ID_HERE',
  SHEETS: { Subjects:'Subjects', Topics:'Topics', Prerequisites:'Prerequisites', Questions:'Questions', Sessions:'Sessions', Responses:'Responses', ChatHistory:'ChatHistory', RecoveryLog:'RecoveryLog' },
  AI_PROVIDER: 'gemini',
  AI_MODEL: 'gemini-3.6-flash', // gemini-2.0-flash sudah dimatikan Google (1 Jun 2026). Bisa ditimpa via Script Property GEMINI_MODEL.
  MAX_CHAT_HISTORY: 12
};
function kgGetSpreadsheet_(){ if(!KG_CONFIG.SPREADSHEET_ID || KG_CONFIG.SPREADSHEET_ID==='PASTE_GOOGLE_SHEET_ID_HERE') throw new Error('Isi SPREADSHEET_ID pada Config.gs terlebih dahulu.'); return SpreadsheetApp.openById(KG_CONFIG.SPREADSHEET_ID); }

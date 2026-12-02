// Google Apps Script response receiver bound to the linked spreadsheet.

function setupSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let settings = ss.getSheetByName('Settings');
  if (!settings) settings = ss.insertSheet('Settings');
  if (settings.getLastRow() === 0) settings.getRange('A1:B2').setValues([['Setting','Value'],['Favorite anime','Attack on Titan']]);
  let sheet = ss.getSheetByName('Responses');
  if (!sheet) sheet = ss.insertSheet('Responses');
  sheet.getRange(1,1,1,8).setValues([['Timestamp','Username','Session ID','Question ID','Question','Typed text (deletions omitted)','Submitted answer','Status']]);
  sheet.setFrozenRows(1);
}

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.action === 'config') {
    const settings = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Settings');
    return jsonp_({favoriteAnime: settings ? settings.getRange('B2').getDisplayValue() : 'Attack on Titan'}, p.callback);
  }
  if (p.action === 'admin') {
    const expected = PropertiesService.getScriptProperties().getProperty('ADMIN_PASSKEY') || '';
    if (!expected || String(p.passkey || '') !== expected) return jsonp_({ok:false,rows:[]},p.callback);
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Responses');
    const rows = !sheet || sheet.getLastRow() < 2 ? [] : sheet.getRange(2,1,sheet.getLastRow()-1,8).getDisplayValues().reverse().map(r=>({timestamp:r[0],username:r[1],question:r[4],typed:r[5],answer:r[6],status:r[7]}));
    return jsonp_({ok:true,rows},p.callback);
  }
  return ContentService.createTextOutput('AOT response receiver is ready.');
}

function doPost(e) {
  const p = (e && e.parameter) || {};
  const action = p.action || 'submit';
  const sessionId = String(p.sessionId || '').slice(0,120);
  const questionId = String(p.questionId || '0').slice(0,30);
  const username = String(p.username || '').slice(0,80);
  const question = String(p.question || '').slice(0,1000);
  const typed = String(p.typed || '').slice(0,10000);
  const answer = String(p.answer || '').slice(0,1200);
  if (!sessionId || !questionId || !username || !question) return ContentService.createTextOutput('Missing fields.');
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Responses');
  if (!sheet) throw new Error('Run setupSheets() first.');
  const lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    const last = sheet.getLastRow();
    let row = 0;
    if (last > 1) {
      const ids = sheet.getRange(2,3,last-1,1).getDisplayValues();
      const questionIds = sheet.getRange(2,4,last-1,1).getDisplayValues();
      for (let i=ids.length-1;i>=0;i--) if (ids[i][0]===sessionId && questionIds[i][0]===questionId) { row=i+2; break; }
    }
    const now = new Date();
    if (row && sheet.getRange(row,8).getDisplayValue()==='Submitted' && action!=='submit') return ContentService.createTextOutput('Already submitted.');
    const status = action==='submit' && answer ? 'Submitted' : 'Typing';
    const submittedAnswer = action==='submit' ? answer : (row ? sheet.getRange(row,7).getValue() : '');
    const values = [now,username,sessionId,questionId,question,typed,submittedAnswer,status];
    if (row) sheet.getRange(row,1,1,8).setValues([values]); else sheet.appendRow(values);
  } finally { lock.releaseLock(); }
  return ContentService.createTextOutput('Saved.');
}

function jsonp_(data, callback) {
  const safe = /^[A-Za-z_$][A-Za-z0-9_$]{0,100}$/.test(callback || '') ? callback : '';
  const json = JSON.stringify(data);
  if (!safe) return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
  return ContentService.createTextOutput(safe+'('+json+');').setMimeType(ContentService.MimeType.JAVASCRIPT);
}

/**
 * Attach this script to a Google Sheet, run setupSheets() once, then deploy it
 * as a web app. The script stores the server-side submission timestamp.
 */
function setupSheets() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  let settings = spreadsheet.getSheetByName('Settings');
  if (!settings) settings = spreadsheet.insertSheet('Settings');
  if (settings.getLastRow() === 0) {
    settings.getRange('A1:B2').setValues([
      ['Setting', 'Value'],
      ['Favorite anime', 'Attack on Titan']
    ]);
  }

  let responses = spreadsheet.getSheetByName('Responses');
  if (!responses) responses = spreadsheet.insertSheet('Responses');
  if (responses.getLastRow() === 0) {
    responses.appendRow(['Submitted at', 'Session ID', 'Question', 'Answer']);
    responses.setFrozenRows(1);
  }
}

function doGet(e) {
  const action = e && e.parameter && e.parameter.action;
  if (action !== 'config') {
    return ContentService.createTextOutput('AOT response receiver is ready.');
  }

  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  const settings = spreadsheet.getSheetByName('Settings');
  const favoriteAnime = settings ? settings.getRange('B2').getDisplayValue() : '';
  const data = JSON.stringify({ favoriteAnime: favoriteAnime || 'Attack on Titan' });
  const callback = e.parameter.callback || '';
  if (!/^[A-Za-z_$][\w$.]*$/.test(callback)) {
    return ContentService.createTextOutput(data).setMimeType(ContentService.MimeType.JSON);
  }
  return ContentService.createTextOutput(callback + '(' + data + ');')
    .setMimeType(ContentService.MimeType.JAVASCRIPT);
}

function doPost(e) {
  const params = (e && e.parameter) || {};
  const sessionId = String(params.sessionId || '').slice(0, 120);
  const question = String(params.question || '').slice(0, 1000);
  const answer = String(params.answer || '').slice(0, 1200);
  if (!question || !answer) {
    return ContentService.createTextOutput('Missing question or answer.')
      .setMimeType(ContentService.MimeType.TEXT);
  }

  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  let responses = spreadsheet.getSheetByName('Responses');
  if (!responses) {
    responses = spreadsheet.insertSheet('Responses');
    responses.appendRow(['Submitted at', 'Session ID', 'Question', 'Answer']);
    responses.setFrozenRows(1);
  }
  responses.appendRow([new Date(), sessionId, question, answer]);
  return ContentService.createTextOutput('Saved.')
    .setMimeType(ContentService.MimeType.TEXT);
}

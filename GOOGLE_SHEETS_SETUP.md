# Connect the question page to Google Sheets

The page currently has no connected sheet. This workspace has no Google Sheets session, so the site is ready to connect but cannot send or receive sheet data until you deploy the receiver below.

## 1. Prepare the sheet

1. Create or open the Google Sheet that should receive answers.
2. Open **Extensions → Apps Script**.
3. Replace the editor contents with [`Code.gs`](Code.gs), save, and run `setupSheets` once. Approve the requested spreadsheet access.
4. In the new **Settings** tab, edit cell **B2** to the favorite anime name. The landing page reads this value.

## 2. Deploy the receiver

1. In Apps Script, choose **Deploy → New deployment**.
2. Select **Web app**.
3. Set **Execute as** to your account, and choose the access level that allows your website's visitors to submit. Apps Script's public access option may be labelled **Anyone**.
4. Deploy and copy the web app URL ending in `/exec`.
5. In `index.html`, set `SHEETS_WEB_APP_URL` to that URL.

The **Responses** tab records the server-side submission time, an anonymous per-session ID, the question, and the answer. No drafts are sent while typing. The site displays a notice that submitted answers and their submission times are saved.

Keep the Apps Script URL private to this site where practical. Anyone who can access the deployed endpoint can submit rows to the sheet.

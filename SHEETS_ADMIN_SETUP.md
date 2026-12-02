# Connect Google Sheets and the admin page

## Prepare the linked spreadsheet

1. Open the spreadsheet and choose **Extensions → Apps Script**.
2. Replace the Apps Script editor contents with [`Code.gs`](Code.gs) and save.
3. Run `setupSheets()` once and approve the requested spreadsheet access. It creates or prepares the `Settings` and `Responses` tabs. Set `Settings!B2` to the favorite anime name.
4. In Apps Script **Project Settings → Script Properties**, add `ADMIN_PASSKEY` with value `1922`.
5. Choose **Deploy → New deployment → Web app**. Execute as your account and allow the website visitors to access the web app. Deploy and copy the URL ending in `/exec`.
6. Put that URL in `config.js` as `sheetsWebAppUrl`.

## Pages

- Main page: `/`
- Admin page: `/admin.html`; enter the passkey to load the three-column response table.

The main page asks visitors for a username and agreement before starting. Inserted text (including pasted text) is sent to the sheet after about 750 ms without further typing. Backspace and deletion events are omitted. On submission, the same response row is updated with the final answer and status. The admin page polls for updates every 2.5 seconds and shows username, last activity timestamp, question, typed text, and final answer.

The passkey stays in Apps Script Script Properties rather than in the public page source. A four-digit passkey is still weak; use a stronger value if the response archive contains sensitive material.

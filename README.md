# Panna

Panna is a mobile-first worksheet reader. Students work through one question at a time and export a PDF with their answers in the original blanks.

## Run locally

Use Node.js 22 or newer and npm.

```sh
npm ci
npm run dev
npm run build
```

## Try the workflow

- The student view opens with a five-question English and Hindi sample. Answer a few questions, reload to check the local draft, then review and download the PDF.
- Choose **Open another worksheet** in Student view to import a local file and type, draw, or highlight directly on it. You can reopen it from the same menu or add guided questions later in Teacher studio.
- Use **Read question aloud** to hear the question through the browser's speech engine. Voice availability depends on the device.
- In an uploaded worksheet, choose **Full worksheet → Read an area**. Select the text on the page or choose the whole page, scan it, then use **Read scanned text aloud**.
- **Dictate your answer** appends speech to the current draft on browsers with on-device recognition. English and Hindi language packs depend on the browser. Microphone audio is processed on the device.
- Open **Full worksheet** to draw, highlight, or place text on the original page. Customize your pen width, pen color, and text style. Edit or move text from **Edit text on this page**. Marks save on this device and appear in the exported PDF. Use **Browse** to scroll, **Focus mode** to hide editing tools, and **Undo mark** or **Redo mark** to revise.
- Open **Page display** to zoom in or choose a different page color. These preferences are for reading on screen. The PDF preserves the original page colors.
- In the sample's Garden Lab, predict what will happen, change the light or water, and run the two-pot model. Choose **Write what you noticed** to return to the answer. Teacher-uploaded worksheets have general prompts for noticing, connecting, and explaining.
- In Teacher studio, import a JPG, PNG, or PDF up to 8 MB and 12 pages. For each question, choose its page, enter its text, and mark the question and answer areas. Students can browse the full worksheet and export all pages in their original order.
- Use **Manage pages** to add, reorder, or remove pages. Reordering carries each question and its marked areas to the page it belongs to.
- Use **Add thinking activity** on a guided question to write a prediction prompt, a short activity students can try, and a prompt that helps them explain what they noticed. Students' predictions and activity progress stay in their local draft. Their final answer appears in the PDF. Assignment links with activities need the current `worksheet-links` Edge Function.
- Add worksheets from the file picker, drop a file onto the upload area, take a photo on a supported phone, or start from blank, lined, or grid paper.
- After marking a question area, use **Scan question text** to extract English or Hindi locally. Review the result before inserting it. Recognition files load when you first use this tool.
- **My worksheets** keeps worksheets saved on this device. Search by title, sort by name or recent edits, organize worksheets into folders, and restore worksheets from Trash.
- The PDF preserves the visual layout as an image. Answer text stays in this browser unless the student shares their exported file.
- Use **More export options** to open the printable PDF or download an individual completed page as a PNG.
- With two or more saved worksheets, choose **Send several worksheets** to combine selected work into one PDF. You can share the file with the device share menu or download it and attach it to an email draft.

## Google Drive import

Enable the Google Picker API and Drive API on one Google Cloud project. Create a web OAuth client with the Panna origin in its authorized JavaScript origins. Restrict the browser API key to Google Picker and the website referrers for Panna and `https://docs.google.com/*`. Add the client ID, API key, and Cloud project number from that same project to the `VITE_GOOGLE_DRIVE_*` entries in `.env.local` and rebuild. During OAuth testing, add the appropriate test accounts in Google Cloud.

Choose **Connect Google Drive**, then **Choose from Google Drive** in Student view or Teacher Studio. The integration requests the `drive.file` scope and downloads the selected PDF, JPG, or PNG directly into the browser. The picker is available when these settings are configured.

## Backend

The local demo runs without backend credentials. The optional classroom pilot uses **Clerk** for teacher sign-in and roles and **Supabase** for Postgres, private worksheet images, and a single Edge Function. Only signed-in teachers with the teacher role can publish or revoke their own links. Students can open an assignment link without an account. Answers and completed PDFs are generated on the student's device.

### Connect the pilot

1. Create a Clerk application, enable invite-only access and email-code sign-in, and invite your test teachers. Set `{"role":"teacher"}` in each teacher's **public metadata**. Configure Clerk's session claims with `{"metadata":"{{user.public_metadata}}"}`. Connect Clerk to Supabase as a third-party authentication provider.
2. Apply the SQL migrations under `supabase/migrations` to the Supabase project, then deploy `worksheet-links` using the checked-in `supabase/config.toml`. The function validates Clerk's signed session itself. Keep its gateway JWT setting aligned with the config so student link requests can reach it.
3. Set the Edge Function secrets `CLERK_JWT_KEY` (Clerk's instance public PEM key) and `PANNA_ALLOWED_ORIGINS` (comma-separated exact app origins such as `https://panna.example` and `http://localhost:5173`). Supabase supplies the function's project URL and service-role key. Keep the service-role key on the server.
4. Copy `.env.example` to `.env.local`, provide the three public values and rebuild. Save and publish a blank worksheet from Teacher studio, then open the link in a signed-out browser. Confirm another teacher can't list or revoke it, and verify that reopening fails after the owner revokes it.

Assignment links support up to 12 pages, with up to 8 MB of rendered page images combined, and expire in seven days. Keep the issued URL when sharing it. The database stores a hash of the token, which means earlier links can be revoked from Teacher studio but their original URLs can't be shown again. Signed image URLs already issued can work for up to two minutes after revocation. Before a wider rollout, configure request rate limiting for the public function and separate backups for private Storage objects.

`worksheet.ts` defines the worksheet model and normalized page coordinates. `TeacherEditor.tsx` creates a local worksheet, `TeacherSharing.tsx` manages published snapshots, and `pdf.ts` owns PDF export and answer placement.

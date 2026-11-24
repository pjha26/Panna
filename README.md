# Panna

Page by Page is a mobile-first worksheet reader. Students work through one question at a time and export a PDF with their answers in the original blanks.

## Run locally

Use Node.js 22 or newer and npm.

```sh
npm ci
npm run dev
npm run build
```

## Try the workflow

- The student view opens with a five-question English and Hindi sample. Answer a few questions, reload to check the local draft, then review and download the PDF.
- In Teacher studio, import a single JPG or PNG, enter the question text, and mark the question and answer areas. Open the worksheet in student view to try it on the same device.
- The PDF preserves the visual layout as an image. Answer text stays in this browser unless the student shares their exported file.

## Backend

The current build uses browser storage. The hosted classroom pilot will use **Clerk** for teacher identity and roles, **Supabase Postgres** for worksheet versions and assignment links, and **private Supabase Storage** for page images. A Supabase Edge Function will redeem expiring, revocable assignment links. Teacher-role checks and ownership rules belong in the database and storage policies. Student drafts and PDF generation stay on the device.

`worksheet.ts` defines the shared worksheet model and normalized page coordinates. `TeacherEditor.tsx` creates those records. `pdf.ts` owns export and answer placement. The local app runs without backend credentials.


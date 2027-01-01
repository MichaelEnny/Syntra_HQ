# Widget test page

A plain HTML page for checking the widget from another origin. Paste the tag from a project's Install page (a Vercel preview or production) over the example `<script>` in `index.html`, then serve this folder on a port of its own: `npx serve apps/widget/test-page -l 4321`, and open http://localhost:4321. A Vercel preview is protected, so open it once in the same browser first. The widget's own requests carry no cookies, so a protected preview also needs the bypass header on every request to it (the end-to-end check adds it through the browser's devtools protocol).

## Phase 3 check

The same page proves the chat end to end: upload a PDF on the project's Knowledge page, wait until it's `ready`, then ask about it from this page. An unrelated question gets the "I don't know" reply, and the 21st message in a minute from one IP gets the rate-limit line. Results and screenshots are in `screenshots/phase3-*.png`.

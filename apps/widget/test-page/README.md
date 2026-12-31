# Widget test page

A plain HTML page for checking the widget from another origin. Paste the tag from a project's Install page (a Vercel preview or production) over the example `<script>` in `index.html`, then serve this folder on a port of its own: `npx serve apps/widget/test-page -l 4321`, and open http://localhost:4321. A Vercel preview is protected, so open it once in the same browser first. The widget's own requests carry no cookies, so a protected preview also needs the bypass header on every request to it (the end-to-end check adds it through the browser's devtools protocol).

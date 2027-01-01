# Widget test page

## Test the widget yourself (product owner guide)

This takes about 10 minutes. You need a normal browser and, for step 6, Python or Node.js on your computer.

1. **Open the app.** Use the latest preview address (on GitHub, open the newest pull request and click **Visit Preview** in the Vercel comment). It ends in `.vercel.app`.
   *You see:* the landing page.
2. **Sign in** (or sign up) with **Sign in** at the top right.
   *You see:* the Dashboard, with "Projects" at the top.
3. **Create a project.** Type a name, for example `Tea shop test`, and press **Create project**.
   *You see:* the project in the list.
4. **Add knowledge.** Open the project, then **Knowledge**. Under "Paste text", give it the title `Shop FAQ` and paste:

   > Bramblewick Tea ships orders on Tuesdays and Fridays. Shipping costs $4.95, and it's free on orders over $40. Unopened tea can be returned within 45 days.

   Press **Add text**.
   *You see:* "Added. It's processing now.", and `Shop FAQ` in the Sources list. Its badge turns **Ready** within a few seconds (refresh the page if it doesn't).
5. **Copy the tag.** Open **Install** and press **Copy**.
   *You see:* "Copied". The tag starts with `<script src=`.
6. **Start the test page.** Download `test.html` from this folder to its own folder. Open a terminal in that folder and run **one** of:
   - `python -m http.server 8000` (on Windows it may be `py -m http.server 8000`)
   - `npx serve -l 8000`

   *You see:* a line saying it's serving on port 8000. Leave it running.
   Don't double-click `test.html`: the chat button shows, but the panel only shows a grey broken-page icon on a page opened from a file.
7. **Open** http://localhost:8000/test.html.
   *You see:* "A plain customer website" and a box for the tag.
8. **Paste the tag** into the box.
   - If it contains `localhost:3000`, a yellow note appears. Type the address from step 1 (up to and including `.vercel.app`) into **App address**. This stops happening once the Vercel setting below is fixed.

   Press **Load the widget**.
   *You see:* a green "Loaded" note, and a **Chat with us** button in the bottom-right corner.
9. **Ask about your knowledge.** Click the button and ask `When do you ship orders?`
   *You see:* "Typing…" and then an answer mentioning **Tuesdays and Fridays**.
10. **Ask something unrelated**, for example `What is the capital of Peru?`
    *You see:* a reply saying it doesn't know, based on this site's information.
11. **Check the Dashboard.** Back in the app, open the project's **Conversations**.
    *You see:* your chat, with both questions and answers.

The test page remembers what you pasted, so you can reload it and press **Load the widget** again.

### If something doesn't work

| What you see | Why | Fix |
|---|---|---|
| No chat button, no green note | The tag points at `localhost:3000` and no app address was typed | Do step 8's App address |
| Chat button, but the panel shows a grey broken-page icon | The page was opened by double-click (`file://`) | Use step 6 and open the `localhost:8000` address |
| "I don't know" for the shipping question | The knowledge isn't Ready yet | Wait for **Ready** on the Knowledge page, then ask again |
| "You're sending messages quickly" | More than 20 messages in a minute | Wait a minute |

### Vercel setting (for the product owner)

The Install page shows `localhost:3000` on previews because the Preview environment has `NEXT_PUBLIC_APP_URL=http://localhost:3000`. In Vercel → the project → Settings → Environment Variables, remove `NEXT_PUBLIC_APP_URL` from **Preview** (keep it for Production), then redeploy. After that, the copied tag is right as it is.

## For developers

`index.html` is the plain page for checking the widget from another origin. Paste the Install page's tag over the example `<script>`, then serve the folder on a port of its own: `npx serve apps/widget/test-page -l 4321`, and open http://localhost:4321. It must be served over http(s): the panel's `frame-ancestors *` doesn't match a `file:` page.

Preview protection, when it's on, blocks the widget's own requests: they send no cookies (`credentials: "omit"`), so the end-to-end checks add the bypass header through the browser's devtools protocol.

### Running it locally instead

`vercel link` and `vercel env pull apps/web/.env.local` (needs access to the Vercel project), then `pnpm install` and `pnpm dev`. The Install page's `localhost:3000` tag is right in that case.

### Phase 3 check

The same page proves the chat end to end: upload a PDF on the project's Knowledge page, wait until it's `ready`, then ask about it from this page. An unrelated question gets the "I don't know" reply, and the 21st message in a minute from one IP gets the rate-limit line. Results and screenshots are in `screenshots/phase3-*.png`.

### Product owner guide check (P6H-T06)

Followed step by step in a fresh browser profile, with no bypass header: `screenshots/owner-*.png` (numbered by step). `owner-fail-localhost-tag.png` and `owner-fail-file-page.png` show the two failures in the table above.

# Broadcast and handoffs

The optional [User Hub](../examples/user-hub/) connects Space Wall to Herdr's `hc send` and `hc read` commands. It runs in Herdr and needs no separate chat server or Python install. The default layout leaves it off.

## Install

1. Check that `hc` is on Herdr's PATH. Copy `mod.json`, `main.js` and `helpers.js` from `examples/user-hub/` into `mods/space-wall-user-hub/` under your Herdr app folder. The default folder is `~/.config/herdr-app/` on Linux and macOS or `%USERPROFILE%\.config\herdr-app\` on Windows. If you set `HERDR_APP_HOME`, use that folder.
2. From the app folder, run `herdr-app check mods/space-wall-user-hub`.
3. Back up `layouts/space-wall.json`. Add this block to the root `children` array alongside the existing entries.

   ```json
   {
     "id": "space-wall-user-hub",
     "type": "block",
     "size": { "px": 0 },
     "content": { "mod": "space-wall-user-hub" }
   }
   ```

4. Reload Herdr and open Space Wall. Look for **Broadcast**. To disable the helper, remove the block and reload Herdr.

## Send your first message

1. Open **Broadcast** from a tile to start with that space. The titlebar opens the full list. If it shows the previous report, choose **New message**.
2. Choose **None**, then check one test recipient. Review the machine and the **Send to N** count. **All spaces** widens the list, including connected machines. **On the wall**, **Not busy** and **Everyone** are selection shortcuts. Blocked agents are excluded.
3. Try `{name}, what is one open question in {space}?` and click **Send to 1**. Broadcast expands `{name}`, `{space}` and `{terminal}` once per recipient. Replies and handoffs keep those placeholders literal.
4. Check the report. **Step through answers** takes you to the terminals. The answered count uses terminal status changes, so read the actual replies before relying on them.

For a handoff, choose **Pass work on…** from a tab's menu. Review the excerpt, remove anything the next agent should not see, then choose the destination and send. To answer an approval prompt, go directly to its terminal.

## Limits and privacy

- A broadcast can address up to **256** terminals. The helper skips duplicate addresses and runs up to **four sends per machine** at once. Larger groups wait in that machine's queue. Keep messages short. The helper truncates expanded text at 8,000 UTF-16 code units.
- Herdr's normal draft and approval guards apply. The helper never uses `--force`. Each send has a 6.5-second timeout. If a report is late, incomplete or shows a connection error, check the destination before retrying. Restarting the helper skips the last stored request.
- A peered terminal receives the message over its Herdr connection. Reading its output brings an excerpt back to this machine. A recipient may send the prompt to its model provider and incur usage charges.
- Messages are passed as `hc` command arguments and can be visible to local process inspection. Requests, reports and terminal excerpts can also appear in Herdr's shared mod state. Use trusted mods and peers. Keep secrets and private transcripts out of broadcasts and handoffs.

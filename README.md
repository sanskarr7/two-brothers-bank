
# Two Brothers Bank

Two-player financial strategy game. Each player spends from their own unlocked virtual balance and aims to hit the exact target before the cycle closes. The default monthly targets are NPR 45,000 and NPR 25,000. Both players can review the shared schedule, expenses and results.

## Start on Windows

Use Node.js 24 or newer. No package installation is required. From a PowerShell terminal in this folder:

```powershell
npm.cmd start
```

Open [http://localhost:4173](http://localhost:4173). In a second terminal in the same folder, display the access keys:

```powershell
node server.mjs --keys
```

Give each player their own key. You can use two browsers or a private window to keep separate sessions on one computer. Sign in as Player 1 to change settings.

## Play on two devices

1. Connect both devices to the same trusted Wi-Fi or local network.
2. Stop the loopback-only server with Ctrl+C. Start it on the host with:

   ```powershell
   $env:BANK_HOST = '0.0.0.0'
   npm.cmd start
   ```

3. On the second device, open the printed LAN address for the host’s Wi-Fi or Ethernet adapter, such as `http://192.168.1.12:4173`. The host can use localhost. If Windows prompts about the firewall, allow Node.js on the private network used for this game.
4. Sign in with each player's key. Both devices use the host’s single SQLite database. The dashboard checks for changes every ten seconds.

LAN mode uses HTTP for a trusted local network. Keep port 4173 off public networks. Set `PORT` before starting if you need another port.

## Game rules

- **Overview** shows unlocked spending balances, both targets, daily progress and the next scheduled releases. **Calendar** shows every day in advance. Click a day to see its unlock times and amounts, carry-in, spending, and revisions.
- **Add expense** records one expense in the signed-in player's account. A locked amount cannot fund a transaction. An expense above the available amount is declined server-side. Expense history can be searched and filtered.
- Available money equals releases to date minus expenses in the same cycle. Available money carries forward to the next day until the cycle closes. If you first start partway through a cycle, releases already scheduled for that cycle count as unlocked.
- The server may exchange equal amounts between distinct future funded days after an expense or when it first sees a new local day. A smaller available cushion can move funds earlier. A larger cushion can move funds later. Released sessions and the exact monthly total stay fixed. Calendar details retain original amounts alongside revisions.
- Each cycle starts with a fresh independent schedule. Unused money expires. Switch cycles with the top selector and open **Analytics** for spending charts, cycle results, and achievements.
- Theme changes apply immediately. Budget, clock, allocation rules and other settings apply when the active cycle ends. Changing the start day can create a short transition cycle. If the new daily limits cannot fit that transition's exact target, that cycle adjusts the limits as needed. Time-zone changes affect future cycles. Scheduled times that fall into a daylight-saving gap release at the first valid minute afterward.
- The server creates subsequent cycles on the first request after rollover. It fills in intervening cycles if you leave the app closed for several months. The server clock determines all release times and spending timestamps.

## Project layout

| Path | Purpose |
| --- | --- |
| `server.mjs` | HTTP server, static dashboard, player access keys and API routes |
| `lib/game.mjs` | Seeded schedules, release timing, ledger, rebalancing, expenses and achievements |
| `lib/store.mjs` | SQLite records, cycle rollover, historical snapshots and atomic updates |
| `public/` | Responsive dashboard, calendar, expense form, history, analytics and settings |
| `test/` | Automated accounting and persistence tests |
| `data/` | Local database and access keys, created on the first run |

Run the tests with `npm.cmd test`. Keep the SQLite database directory when moving or backing up the game. Stop the server first before copying the directory. You can set `BANK_DATA_DIR` to use another directory.

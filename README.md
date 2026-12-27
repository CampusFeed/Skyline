# Skyline

A city-building and stock game for 3 to 6 players. The computer shows the board, and each player uses their phone to play. The full rules are in [RULES.md](RULES.md).

## Start the game

1. Install **Node.js** from [nodejs.org](https://nodejs.org). Pick the LTS version. You only do this once.
2. Download this project. On GitHub, press **Code**, then **Download ZIP**, and unzip it.
3. Open a terminal in the project folder.
   - **Windows:** open the folder, click the address bar, type `cmd` and press Enter.
   - **Mac:** open Terminal, type `cd ` with a space after it, drag the folder in, and press Enter.
4. Type `npm start` and press Enter.
5. Open **http://localhost:3000** on the same computer. That's the board.
6. Scan the QR code with each phone. Phones must be on the same Wi-Fi as the computer.

There is nothing else to install. To stop, press `Ctrl+C`. Your game is saved, so `npm start` picks up where you left off.

You need at least 3 players. Add computer players to fill seats or to try the game alone.

## If a phone can't connect

- Check that the phone is on the same Wi-Fi and isn't using mobile data or a VPN. Guest Wi-Fi often blocks devices from seeing each other.
- **Windows:** when the firewall asks about Node.js, allow **private networks**. If you missed it, open "Allow an app through Windows Firewall" and tick Node.js.
- **Mac:** if asked to allow incoming connections, choose **Allow**. You can change this in System Settings, Network, Firewall.
- If the board shows "Try another address", press it and scan the new code.
- If port 3000 is busy, use another one. Mac: `PORT=3001 npm start`. Windows: `set PORT=3001&& npm start`.

If a player leaves, press **Let computer play** beside their name on the board. They can take the seat back later on the same phone.

## Change prices and settings

Everything is in `config.js`: prices, goals, starting cash, pieces, Market cards and time limits. Change a number, save, and start a **new** game. `6` means $6K.

After changing prices, run `npm run simulate` to see how often each career wins. Add a number for more games: `npm run simulate 1000`.

## Tests

`npm test` checks the rules, the server, and 800 full games between computer players. It also works out every price and payment a second time, separately from the game, and compares the two after every move.

## Choices made where the rules were open

- The audit question is skipped until round 5, because nobody can reach the goal before then. Change `auditFromRound` to turn this off.
- When a player has to sell a floor, bids are secret and made at the same time. The highest wins.
- Offers, audits, bids and tax questions have time limits. If time runs out, the answer is no, or full tax.
- A player can make up to 6 offers in a turn.
- The board says who bought or sold stock and where, but not how many shares.

## What's in the project

| File | What it does |
| --- | --- |
| `config.js` | Every price and setting |
| `src/rules.js` | The game rules, with no screen or network code |
| `src/bot.js` | Computer players |
| `src/qr.js` | Draws the QR code |
| `server.js` | Runs the game and talks to the screens |
| `public/` | The board and phone screens |
| `test/` | Tests and the career balance report |

This is made for a home network. Don't put it on the public internet as it is.

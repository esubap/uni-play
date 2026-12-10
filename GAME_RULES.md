# Uni Play — Game Rules Documentation

All 7 games support both **Practice Mode** and **2-Player Online Multiplayer** (via Room Code, Open Waiting Rooms, Random Matchmaking, or Direct Friend Invites) with real registered profiles and unified side-by-side **WINNER / LOSER / DRAW** result cards.

1. **Tic Tac Toe (XO)** (`/games/tic-tac-toe`)
   - 3×3 grid. Player 1 places **X**, Player 2 places **O**. Align 3 horizontally, vertically, or diagonally to win; 9 filled cells with no line ends in a Draw.

2. **Rock Paper Scissors** (`/games/rock-paper-scissors`)
   - Configurable **Best of 1, 3, or 5** rounds. Selections are stored privately until both players submit, then revealed simultaneously. Rock beats Scissors, Scissors beats Paper, Paper beats Rock.

3. **Connect Four** (`/games/connect-four`)
   - 7-column × 6-row grid. Players take turns dropping discs to the lowest open slot in a column. First to connect 4 horizontally, vertically, or diagonally wins; 42 discs with no line is a Draw.

4. **Checkers (Flying-King International Rules)** (`/games/checkers`)
   - 8×8 dark-square board. Regular pieces step diagonally forward and capture diagonally in all 4 directions.
   - Reaching the opponent's back row at the end of a turn promotes the piece to a **King**, which slides diagonally any number of empty squares edge-to-edge and captures from a distance, landing on any empty square beyond the captured piece. Multi-captures are mandatory.

5. **Chess** (`/games/chess`)
   - Full standard chess rules powered by `chess.js`, supporting castling, en passant, pawn promotion, check detection, checkmate, stalemate, threefold repetition, insufficient material, 50-move rule draws, and resignation.

6. **Number Guessing (1–2 Digits)** (`/games/number-guessing`)
   - Secret target is strictly a **1-digit or 2-digit number (`1–99`)** stored privately on the server until the match finishes. Players alternate guessing and receive **Too High** or **Too Low** clues plus an updated active range. Guessing the exact number wins; reaching 14 total turns ends in a Draw.

7. **Math Challenge (10 Questions)** (`/games/math-challenge`)
   - Both players answer the exact same 10 ordered mental-math questions (`+`, `−`, `×`, `÷`) using 1-digit and 2-digit operands only, exact whole-number division, and non-negative beginner subtraction.
   - Each question offers 4 choices (`A`–`D`) with 1 correct answer. Correct = 1 pt, Incorrect = 0 pts (max 10). Highest score wins; equal scores end in a Draw. Full post-match answer review is shown once both players finish.

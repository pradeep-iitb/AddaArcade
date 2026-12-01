/** Short, plain-language rules for the help sheet. Kept out of components so they stay editable. */
export const RULES: Record<string, { players: string; summary: string; points: string[] }> = {
  colorclash: {
    players: '2–10 players',
    summary: 'Empty your hand first. Match the top card by color, number or symbol.',
    points: [
      'Can’t play? Draw one. If it fits, you can play it straight away.',
      'Skip jumps the next player. Reverse flips direction (with two players it acts as a Skip).',
      '+2 makes the next player draw two and miss their turn. Wild picks the color; Wild +4 also makes them draw four.',
      'Down to one card? Tap Last card before anyone else notices. If you forget, anyone can tap Catch! and you draw two.',
      'House rules in the lobby: stack draw cards, 7-0 swaps, draw until playable, jump-in, or play to 500 points.',
    ],
  },
  nomercy: {
    players: '2–10 players',
    summary: 'The brutal 168-card version. Stack draws, swap hands, and don’t hit 25 cards.',
    points: [
      'Draw cards stack only with an equal or higher draw. Can’t stack? Take the whole pile.',
      'No match means you keep drawing until you can play.',
      'Skip Everyone gives you another turn. Discard All throws away every card of that color from your hand.',
      'Wild Reverse +4 flips direction and hits the new next player. Color Roulette makes the next player flip cards until they find your color, and they keep them all.',
      '0 passes every hand along. 7 swaps hands with a player you choose.',
      'Reach 25 cards and you’re out. First to empty their hand, or last one standing, wins.',
    ],
  },
  callbreak: {
    players: '4 seats (bots fill in)',
    summary: 'Call how many tricks you’ll win, then win at least that many. Spades are always trump.',
    points: [
      'Everyone gets 13 cards and calls 1 to 8 tricks.',
      'Follow the suit that was led, and play higher than the best card on the table if you can.',
      'Out of that suit? You must play a spade, beating any spade already down if you can. Otherwise play anything.',
      'Make your call: score the call plus 0.1 per extra trick. Miss it: lose your call.',
      'Highest total after the last round wins.',
    ],
  },
  poker: {
    players: '2–9 players',
    summary: 'No-Limit Texas Hold’em with virtual chips. Make the best five-card hand from your two cards and the five on the board.',
    points: [
      'Blinds rotate with the dealer button. Betting rounds: before the flop, flop, turn and river.',
      'Fold, check, call, bet or raise. A raise must be at least the size of the last raise. All-in any time.',
      'Side pots are worked out automatically when someone is all-in.',
      'Bust out? Rebuy if the host allows it, or watch the rest of the game.',
    ],
  },
  ludo: {
    players: '2–4 players',
    summary: 'Race all four tokens around the board and into your home.',
    points: [
      'Roll a 6 to bring a token out. A 6 also gives you another roll, but three 6s in a row loses the turn.',
      'Land on an opponent to send them back to base, unless they’re on a safe square (start squares and stars).',
      'Capturing or getting a token home gives you another roll.',
      'You need the exact number to reach home. Tap a glowing token to move it; if only one move is possible it happens on its own.',
    ],
  },
};

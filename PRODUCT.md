# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Pinned by the brief: Vite + React + TypeScript (strict), Tailwind CSS, Framer Motion, Zustand, PeerJS (WebRTC), qrcode, html5-qrcode, vite-plugin-pwa, React Router. Static SPA deployed on Vercel. No backend of our own.

## Users

A group of college friends ("adda" = a long, unhurried hangout session) sitting together or spread across a hostel, each on their own phone, playing card and board games at night. Portrait phones, 360–430px wide, often on patchy college Wi-Fi or one person's hotspot. One person creates the room (the host) and everyone else joins by code, link or QR.

## Product Purpose

One installable web app that replaces passing a physical deck around: five complete games (Color Clash, Color Clash No Mercy, Callbreak, No-Limit Hold'em, Ludo), each with private hands on each phone, played peer-to-peer. Success: a group goes from "let's play" to dealt cards in under a minute, and plays several games in a night with a running scoreboard.

## Positioning

No accounts, no server, no ads: the host's phone is the table. Hidden information stays hidden because each phone only ever receives its own view. Built for the Indian college hangout (Callbreak and Ludo sit next to poker and a shedding game).

## Operating Context

- Phones held in one hand, often in dim hostel rooms late at night (dark theme by default).
- Rooms are short-lived: a 4-digit code (ADDA-4821), a share link to WhatsApp, a QR on the host's screen.
- Players drop and rejoin; the host may refresh. State recovery matters more than speed.
- College Wi-Fi often isolates clients; a mobile hotspot is the common workaround.

## Capabilities and Constraints

- Host-authoritative game state; clients send intents only.
- Games are pure TypeScript modules behind one GameModule interface.
- Bots for Callbreak (required), Ludo, Color Clash, No Mercy.
- Virtual chips only for poker. No real money.
- Must not use the UNO name, logo or official card art.

## Brand Commitments

- Name: Adda Arcade. Game names: Color Clash, Color Clash: No Mercy, Callbreak, Poker (No-Limit Texas Hold'em), Ludo.
- Dark theme by default, optional light theme. Fun and premium; must feel like a game app, not a website.

## Evidence on Hand

No logo, art, sound or photography supplied. All card faces, board, icons and sounds are authored for this project. No testimonials or user counts exist and none may be invented.

## Product Principles

1. The table is the screen: game surfaces get the full viewport, chrome stays out of the way.
2. Every action answers back: sound, haptic and motion confirm each tap.
3. Never lose a game to a dropped connection: reconnect and resume are first-class.
4. Rules live in code, not in arguments: the app enforces them and explains illegal moves.

## Accessibility & Inclusion

Touch targets at least 44px. Card suits and colors must be distinguishable without color alone (symbols on every Color Clash card, suit glyphs on playing cards). Respect prefers-reduced-motion.

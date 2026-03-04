# Git Visual Lab

A browser-only educational simulator for understanding Git internals.

## Simplified Interface (current)

The UI is intentionally reduced to two lessons:

- Lesson 1: Hashing objects (`blob`, `tree`, `commit`)
  - You can edit object bodies/payload parts.
  - The app shows SHA-1 and the hashed payload format: `<type> <size>\0<body>`.
- Lesson 2: `git init`, `git status`, `git add .`, `git commit`
  - You can prepare example files, edit/add files, run commands.
  - You can open an interactive commit/object graph explorer:
    click commit -> tree -> related tree/blob nodes.
  - The app shows `.git/objects` entries and decompressed payload view:
    `<type> <size>\0<body>`.

## Run

```bash
npm install
npm run dev
```

## Validate

```bash
npm run check
npm run build
```

## Notes

- Frontend-only, no backend, no database.
- State is not persisted after refresh.
- The simulator is educational and may simplify selected Git details.

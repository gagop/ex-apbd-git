# Git Visual Lab

> **PL:** Ta aplikacja jest częścią przedmiotu **APBD** na uczelni **Polsko-Japońska Akademia Technik Komputerowych (PJATK)**.  
> **EN:** This application is part of the **APBD** course at the **Polish-Japanese Academy of Information Technology (PJAIT)**.

## PL - O projekcie

Git Visual Lab to przeglądarkowa aplikacja edukacyjna pokazująca, jak Git działa "pod maską".

Aplikacja koncentruje się na dwóch obszarach:
- haszowanie obiektów Git (`blob`, `tree`, `commit`),
- podstawowy przepływ pracy repozytorium (`status`, `add`, `commit`) z podglądem `.git/objects`.

To **symulator dydaktyczny**: zachowanie Gita jest odwzorowane wizualnie, bez uruchamiania prawdziwego `git`.

### PL - Lekcje

1. **Lesson 1 - Hashing Objects**
- edycja treści obiektów,
- podgląd dokładnego payloadu haszowania: `<type> <size>\0<body>`,
- obliczanie SHA-1 dla `blob`, `tree`, `commit`.

2. **Lesson 2 - Repo Flow + Objects**
- przygotowanie przykładowego repozytorium i plików,
- operacje `git status`, `git add .`, `git commit`,
- podgląd obiektów z `.git/objects` (payload przed kompresją),
- osobny ekran **Visual commit/object graph** z relacjami commit -> tree -> tree/blob.

### PL - Najważniejsze cechy

- działa w 100% w przeglądarce,
- brak backendu i bazy danych,
- brak trwałego zapisu stanu po odświeżeniu,
- interaktywny edytor plików i wizualizacja obiektów Git.

### PL - Technologie

- SvelteKit
- TypeScript
- CSS

### PL - Uruchomienie

```bash
npm install
npm run dev
```

Domyślnie aplikacja uruchamia się lokalnie przez Vite (np. `http://localhost:5173`).

### PL - Sprawdzenie jakości

```bash
npm run check
npm run build
```

## EN - Project Overview

Git Visual Lab is a browser-based educational app that explains how Git works internally.

The app focuses on two areas:
- hashing Git objects (`blob`, `tree`, `commit`),
- core repository flow (`status`, `add`, `commit`) with `.git/objects` inspection.

It is an **educational simulator**: Git behavior is represented visually without running real `git` commands.

### EN - Lessons

1. **Lesson 1 - Hashing Objects**
- edit object content,
- inspect the exact hashing payload: `<type> <size>\0<body>`,
- compute SHA-1 for `blob`, `tree`, and `commit`.

2. **Lesson 2 - Repo Flow + Objects**
- prepare a sample repository and files,
- run `git status`, `git add .`, `git commit`,
- inspect `.git/objects` entries (payload before compression),
- open a dedicated **Visual commit/object graph** screen showing commit -> tree -> tree/blob links.

### EN - Key Features

- fully browser-based,
- no backend and no database,
- no persistent state after refresh,
- interactive file editing and Git object visualization.

### EN - Tech Stack

- SvelteKit
- TypeScript
- CSS

### EN - Run

```bash
npm install
npm run dev
```

By default, Vite serves the app locally (for example `http://localhost:5173`).

### EN - Validation

```bash
npm run check
npm run build
```

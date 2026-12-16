# FinHelp

Aplikacja do zarządzania finansami osobistymi i inwestycjami, działająca lokalnie na Twoim komputerze.

## Projekt w całości wygenerowany przez AI

Cały kod i to README napisała sztuczna inteligencja: **Claude** (Anthropic). Ja nie pisałem kodu ręcznie. Moja rola to pomysł, wymagania w formie promptów, sprawdzanie działania aplikacji i zgłaszanie poprawek.

Projekt jest częścią mojego portfolio. Pokazuje, co można zbudować we współpracy człowiek + AI, mając do dyspozycji prompty.

## Funkcje

- Konta użytkowników z nickiem i hasłem.
- Przychody brutto z szacowanym wyliczeniem netto według polskich stawek z 2026 r. (umowa o pracę, zlecenie, dzieło, B2B na skali i liniowe) oraz rozbiciem na ZUS, składkę zdrowotną i PIT.
- Wydatki miesięczne i roczne.
- Inwestycje: wyszukiwanie spółek po nazwie, kupno i sprzedaż, zysk i strata liczone metodą FIFO.
- Waluty PLN, USD, EUR i JPY.
- Wykresy kołowe i historia stanu konta.
- Jasny i ciemny motyw.

## Technologie

React, Vite, Node.js, Express. Dane są zapisywane w lokalnym pliku JSON.

## Uruchomienie na macOS

1. Zainstaluj [Node.js](https://nodejs.org) (LTS).
2. Pobierz projekt i otwórz jego folder w Terminalu.
3. Wpisz `bash start.command`.
4. Aplikacja otworzy się pod adresem `http://127.0.0.1:3000`.

Na innych systemach: `npm install`, a potem `npm start`.

Plik `baza.json` tworzy się sam po założeniu pierwszego konta.

## Bezpieczeństwo

- Hasła nie są zapisywane jawnie (scrypt).
- Dane finansowe są szyfrowane (AES-256-GCM). Nicki w pliku bazy nie są szyfrowane.
- Zapomnianego hasła nie da się odzyskać.
- Aplikacja jest przeznaczona do użytku lokalnego. Nie wystawiaj jej do internetu bez dodatkowych zabezpieczeń.
- Nie publikuj plików `baza*.json`.

Projekt nie przeszedł niezależnego audytu bezpieczeństwa.

## Ograniczenia

- Wyliczenia podatków i składek są szacunkowe i nie zastępują porady księgowej. Nie obejmują m.in. ryczałtu, PPK ani zmian stawek od 2027 r.
- Notowania i kursy pochodzą z nieoficjalnego interfejsu Yahoo Finance, który może przestać działać.

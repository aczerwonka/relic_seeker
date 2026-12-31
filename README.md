# Relic Seeker: The Sunken Sanctuary

Trójwymiarowa przygodówka akcji w przeglądarce: Babylon.js + Havok, TypeScript, Vite. Modele, tekstury, shadery i dźwięk powstają w kodzie, gra nie pobiera nic z zewnątrz.

```bash
npm install
npm run dev          # http://localhost:5173
npm test             # logika, wejście, dźwięk i bot, który przechodzi całą grę na prawdziwej fizyce
npm run build && npm run test:e2e   # Playwright na SwiftShaderze, zrzuty w test-screenshots/
GPU=1 npm run test:e2e              # to samo na prawdziwej karcie
./deploy.sh          # build i wgranie na Apache: /gry/relicseeker/
```

`?debug` pokazuje licznik klatek, `?q=ultra` lub `?q=balanced` wymusza jakość.

Xbox (Edge) zaczyna od poziomu `mini`: klasyczne shadery zamiast PBR (`src/assets/PlainMaterials.ts`), jedna mapa cieni, prostsza geometria kamienia (`thinOut`). Shadery kompilują się po jednym (`src/core/Warmup.ts`), bo Direct3D liczy je przy pierwszym rysowaniu i jedna długa seria ubija grafikę w Edge. W pamięci leży tylko etap, w którym się gra; podczas budowania nic nie trafia na kartę, a gotowa geometria idzie tam porcjami w kilkunastu dużych buforach zamiast tysięcy małych (`src/core/Uploads.ts`). Rozdzielczość spada tylko wtedy, gdy to naprawdę skraca klatkę (`src/core/Resolution.ts`). Po utracie grafiki każda kolejna próba jest lżejsza (`strip` w `src/core/Tiers.ts`), po trzech minutach spokojnej gry cięcia się cofają, a po czwartej zostaje komunikat zamiast przeładowania. Konsola zostawia ślady startu w logu serwera: `grep relic- /var/log/apache2/other_vhosts_access.log` (`etap-…`, `proba-N-materiał` tuż przed każdym shaderem, `gotowe`, `stabilnie-mini-60kl-720p`, `utrata-grafiki`). Pomiary: `dev/boot-cost.mjs`, `dev/gpumem.mjs`, `dev/frame-cost.mjs`, `dev/zone-cost.mjs` (pamięć karty na etap), `dev/budget.mjs` (bufory, programy i klatka etap po etapie), `dev/xbox.mjs gra|petla` (udaje konsolę).

Pełny ekran (`src/ui/Fullscreen.ts`) włącza się w menu głównym i w pauzie. Safari na iPhonie nie daje stronom tego API, więc tam przełącznik pokazuje, jak dodać grę do ekranu początkowego (`public/app.webmanifest`, ikony z `dev/icon.mjs`). Sprawdzenie: `node dev/fullscreen.mjs [adres]`.

## Budowa
- `src/core/contracts.ts` – typy wspólne dla modułów, `docs/CONTRACTS.md` – opis i API rekwizytów
- `src/core/Session.ts` – cała gra bez rysowania i DOM; ten sam kod działa w przeglądarce i w teście bota
- `src/gameplay/PuzzleSystem.ts` – czysta logika zagadek, `CharacterController.ts` – ruch, krawędzie, pływanie, pchanie
- `src/gameplay/Beasts.ts` – zachowanie zwierząt (`NATURE`: życie, prędkość, siła ugryzienia), `src/assets/beasts/` – gatunki, szkielet i futro
- `src/world/` – strefy; `LevelKit.ts` tworzy naraz obraz i kolizję z podanej wysokości stąpania
- `src/assets/` – tekstury, materiały, modele; `src/shaders/` – woda, wodospady, ogień, smugi światła, cząsteczki
- `src/main.ts` – ładowanie, pętla, menu

## Zmiany w poziomach
Skok sięga 1,4 m w górę i ok. 4 m w dal (sprint 5,5 m), chwyt krawędzi do 3,3 m, liany z różowymi kwiatami to ściany do wspinaczki (`kit.vines`). Po każdej zmianie: `dev/zones.sh 1 2 3 4 5` (bot, strefy równolegle) albo `npx vitest run --dir tests/unit zone7` (etapy 5–8 budowane osobno, kilkanaście sekund). Trasy bota są w `tests/unit/route.ts` i `route6.ts`–`route8.ts`.
Etapy 6–8 (serce piramidy, aleja sfinksów, grobowiec faraona) to osobne wyspy: przejście robi `game.travel(strefa)`. Drzwi, ruchome platformy i kolce są w `src/world/Mechanics.ts`, zagadki w `src/gameplay/*Puzzles.ts`, rekwizyty Egiptu w `src/assets/props/egypt.ts`. `?zones=67` buduje od razu i na stałe tylko wybrane etapy.

**Ładowanie etapów.** Na starcie powstaje tylko pierwszy etap. Resztę buduje na żądanie `src/world/Stages.ts`: każdy `buildZoneN` to generator, który co kilka rzeczy oddaje sterowanie (`yield` z ułamkiem postępu), więc ekran ładowania żyje. O tym, czego brakuje, wie `Session` (`missing`, `load`). W pamięci jest zawsze jeden etap: najpierw znika stary, potem powstaje nowy. Między etapami 1–4 zmiana następuje w połowie tunelu (`PASSAGES` w `src/core/GameState.ts`; próg powrotu leży kilka metrów wcześniej, żeby krok wstecz niczego nie ładował). Każdy tunel budują oba sąsiednie etapy (`src/world/Passages.ts`), jego daleki koniec zamyka ciemność albo światło dnia. Zwolniony etap oddaje wszystko: siatki, kolizje, światła, dźwięki, zwierzęta. Co etap bierze poza `LevelKit`, musi zgłosić przez `world.own(strefa, zwolnij)`; pilnuje tego `tests/unit/stages.test.ts`. Zagadki etapów, których nie ma w pamięci, trzyma zapis gry. Pomiar w przeglądarce: `node dev/stages.mjs [jakość] [okrążenia] [etapy]`, tunele na udawanym Xboksie: `node dev/tunnel.mjs gora|dol`.
`dev/shoot.mjs` robi zrzuty z dowolnego miejsca, `dev/perf.mjs` mierzy koszt klatki.
Zwierzęta stawia `kit.den`, apteczki `kit.medkit`. `dev/shoot-fight.mjs` robi zrzut walki w wybranej chwili, `dev/shoot-beasts.mjs` samego modelu (oba potrzebują `npx vite --port 5203`).
`dev/holes.mjs <strefa>` szuka dziur i niewidzialnych ścian z miejsc, do których da się dojść; `dev/gputime.mjs` porównuje czas GPU dwóch serwerów (przed i po zmianie).
Dekoracje, do których nikt nie podejdzie, kładź przez `kit.put(..., { far: true })`: dostają tani materiał bez świateł punktowych. Podłogi i mury układa shader `StonePlugin.ts`, więc wzór się nie powtarza.
Bieg i skok przy przeszkodzie 0,45–1,2 m to przeskok (`src/gameplay/Vault.ts`), kucanie to czołganie, przejścia mają co najmniej 1,15 m. Zwierzęta można trafić tylko z 17 m (`CombatAndInteract.ts`).

# Migracja IPS 4 i IPS 5 do aplikacji VitNode

## Instrukcja dla Claude Code

Pracuj w repozytorium aplikacji utworzonej przez Create VitNode App. Zacznij od sesji 0 i 1. Przeczytaj lokalne AGENTS.md i CLAUDE.md. Ustal faktyczny katalog projektu, wersje zależności i położenie źródeł. Poniższe nazwy komend migratora są propozycją interfejsu. W pierwszej sesji przygotuj wyłącznie raport zgodności, projekt mapowań oraz listę braków. Nie uruchamiaj PHP, aplikacji, migracji bazy, seeda ani importu danych.

**Cel** — jeden zewnętrzny skrypt obsługujący dwie wersje źródła. Pierwsze wdrożenie obejmuje konta, uprawnienia, Forum i załączniki 1shot2kill. Zachowaj możliwość logowania dotychczasowym hasłem dla zgodnych kont. Zachowaj dostęp przez Steam tam, gdzie powiązanie można jednoznacznie zweryfikować. Każdy rekord źródłowy musi być rozliczony.

## 0. Ustal punkt wyjścia

- Sprawdź manifest, lockfile, rzeczywiście dostępne eksporty pakietów, konfigurację API, rejestrację Forum po obu stronach i migracje aplikacji. W wariancie jednego projektu spodziewaj się plików `src/vitnode.api.config.ts`, `src/vitnode.config.ts` i katalogu `migrations/`. Nie zmieniaj projektu w monorepo. Nie edytuj plików generowanych.
- W dostępnej podczas planowania kopii `my-vitnode` zainstalowano API, Core i Forum w wersji `2.0.0-canary.16`. Brakowało eksportów etapu 2 i jego tabel. Potwierdź to w docelowym repo. Nie zakładaj zgodności na podstawie samego numeru wydania ani obecności funkcji na gałęzi frameworka.
- Pierwszy kandydat do sprawdzenia to `2.0.0-canary.18`. W źródłach frameworka w rewizji `1d61dd478` są eksporty etapu 2 i odpowiednie opcje Forum. Sprawdź dostępność i zawartość paczek przed zmianą zależności. Ten punkt nie potwierdza jeszcze gotowości etapu 3.
- Zlokalizuj oba katalogi IPS po plikach `applications/core/data/schema.json` i `applications/forums/data/schema.json`. Sprawdź wersje na podstawie metadanych aplikacji. Ustal, czy są w Git, obrazie kontenera, katalogu publicznym lub paczce wdrożeniowej. Traktuj kod jako materiał referencyjny do odczytu. Wyklucz go z publikacji, kompilacji, indeksowania aplikacji i testów. Nie przesyłaj go do innych usług. Jeśli pliki są już śledzone, samo dopisanie reguły ignorowania nie wystarczy. Zgłoś ten stan bez przepisywania historii.
- Oddziel cztery zasoby — kod PHP, zrzut lub kopię MySQL, rzeczywiste pliki storage oraz docelową bazę PostgreSQL. Potwierdź kompletność każdego osobno. Trzymaj hasła, dane dostępowe, kopie baz, pliki użytkowników i raporty z danymi osobowymi poza repozytorium. Nie odczytuj sekretów z konfiguracji produkcyjnej IPS do raportów.
- Przygotuj tabelę zgodności z kolumnami „wymaganie”, „dowód w zainstalowanym pakiecie”, „dowód w schemacie”, „status” i „co blokuje”. Wynik ma odróżniać gotowość do analizy, próbnego zapisu i przełączenia produkcji.

### Co musi obsługiwać zainstalowana wersja VitNode

| Obszar | Dowód wymagany przed zapisem                                                                                                                                                                                                                            |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Konta  | Weryfikacja zgodnych bcrypt, scrypt dla nowych haseł, obsługa ograniczeń konta, sankcji użytkownika i ról, właściwy dostawca Steam i unikalne identyfikatory SSO.                                                                                       |
| Forum  | `forum.forums`, `forum.topic` i `forum.comment`, osobne uprawnienia dla nowych tematów i odpowiedzi, widoczność, zamknięcie, odczyt i pobieranie.                                                                                                       |
| Etap 2 | Eksporty `setContentHistoricalAttribution`, `bindContentAttachment`, `unbindContentAttachment`, `contentHistoricalAttributionEffects`. Tabele `forum_{topics,comments}_{attributions,file_bindings}`, prywatny storage i działająca ścieżka pobierania. |
| Etap 3 | Uruchomienie usług poza HTTP, zachowanie dat, wyciszenie zwykłych efektów publikacji i wznawialna finalizacja. Szczegóły w sekcji 2.                                                                                                                    |

W razie braków ustal zgodny zestaw wersji API, Core, Forum i pozostałych pluginów. Przypnij przetestowane wersje w lockfile. Jeśli zmiany są dostępne wyłącznie w źródłach frameworka, zweryfikuj zgodny zestaw lokalnie przygotowanych paczek albo zaczekaj z zapisem do wydania. Nie obchodź brakujących kontraktów przez kopiowanie kodu do aplikacji. Przed zastosowaniem migracji sprawdź różnicę SQL, również względem istniejącej migracji bazowej. Zachowaj wcześniejsze migracje.

## 1. Sporządź mapę źródeł i raport tylko do odczytu

Porównaj osobno IPS 4 i IPS 5. Zapisz w planie mapowań nazwę tabeli, klucz, powiązania, znaczenie wartości specjalnych, regułę transformacji, cel i decyzję przy braku danych. Dla każdej reguły podaj ścieżkę do źródła PHP lub definicji schematu. Kod instalatora opisuje stan bazowy. Faktyczna kopia bazy może zawierać prefiksy, aktualizacje i rozszerzenia.

| Zakres                   | Gdzie sprawdzać w każdym drzewie IPS                                                                                                                        |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Konta i logowanie        | `applications/core/data/schema.json`, `system/Member/Member.php`, `system/Login/Handler/Standard/Standard.php`, definicje dostawców i `core_login_links`.   |
| Fora i prawa             | `applications/forums/sources/Forum/Forum.php`, `core_permission_index`, grupy główne i dodatkowe, tłumaczenia nazw oraz opisy forów.                        |
| Tematy i posty           | `applications/forums/sources/Topic/Topic.php`, `Topic/Post.php`, modele treści i archiwum, `applications/forums/data/schema.json`.                          |
| Załączniki               | `applications/forums/extensions/core/EditorLocations/Forums.php`, `core_attachments_map`, `core_attachments`, konfiguracja lokalizacji plików bez sekretów. |
| Zawartość i stare adresy | Formaty edytora, własne rozszerzenia, osadzenia, wzmianki, cytaty i reguły `applications/forums/data/furl.json`.                                            |

W sprawdzonych wydaniach 4.7.25 i 5.0.21 tabela `forums_posts` ma odpowiednio 20 i 32 kolumny. IPS 5 ma m.in. pola punktacji i pomocności. W `forums_forums` zmieniły się dane ostatniego postu. Nie kopiuj agregatów do VitNode. Przygotuj osobne adaptery odczytu i wspólny model pośredni. Nie opieraj rozpoznania wersji wyłącznie na liczbie kolumn.

### Dane kontrolne z wcześniejszej analizy 1shot2kill

| Obserwacja z kopii IPS 4                                             | Co ma ustalić nowy raport                                                                                                         |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| 53 324 konta, 71 bez e-maila, 396 z konfliktami po normalizacji      | Ile kont można aktywować, ile wymaga wyjaśnienia i ile ma powiązania SSO.                                                         |
| 510 446 postów, w tym 31 251 bez dopasowanego konta                  | Rozdziel 29 918 identyfikatorów równych zero i 1 333 dodatnie bez konta. Ustal liczbę bezpiecznych podpisów i treści anonimowych. |
| 36 698 powiązań plików Forum, 2 270 wyjątków dotyczących właściciela | Rozlicz osobno brak wpisu, brak metadanych pliku, brak obiektu, innego przesyłającego i kolizje źródłowe.                         |

Przelicz wszystkie wartości na wskazanym zrzucie. Odchylenia opisz wraz z identyfikatorem kopii. To punkty odniesienia dla jednej instalacji. Dla IPS 5 przygotuj niezależne dane syntetyczne. Pełną zgodność z IPS 5 potwierdź dopiero po próbie na reprezentatywnej kopii bazy i plików.

**Odbiór sesji 0–1** — zapisz raport w `docs/migration/readiness.md` oraz mapowanie w `docs/migration/mapping.md` w repo aplikacji. Raport rozpoznaje źródła, wylicza braki i opisuje reguły mapowania. Każdy brak ma przypisany skutek. Brak plików nie blokuje analizy kont. Brak właściwych eksportów blokuje zapis zależnych danych.

## 2. Domknij wymagania frameworka w osobnym zadaniu

Wykonuj te zmiany w repo VitNode tylko dla potwierdzonych braków. Zachowaj zależność `@vitnode/core` → `@vitnode/api`. Framework nie może znać nazw tabel IPS, źródłowych ID, formatu zrzutu ani etapów konkretnej migracji. Analiza i implementacja czytników w aplikacji mogą postępować równolegle.

### Trzy poprawki po etapie 2

1. **Prawa do multimediów.** Porównaj `content/access/server/files.ts` i `download-route.ts`. Wspólna decyzja ma korzystać z MIME w bazie. Obrazy wymagają odczytu. Pozostałe pliki, w tym wideo i audio, wymagają też `downloadAttachments`. Przy odmowie usuń link i metadane z projekcji. Zachowaj kontrole rodzica, prywatnego pliku i potwierdzenia pochodzenia. Sprawdź również niezgodność typu węzła z MIME, odpowiedzi 403 i 404 oraz przeniesienie tematu.
2. **Awaria po zatwierdzeniu.** Popraw przykład w `historical-content.mdx`. W tej samej transakcji co treść i mapowanie zapisz trwałą informację o zaległej finalizacji. Ponowienie dla istniejącego mapowania musi przejąć niedokończoną pracę. Wykorzystaj zasady sekcji 3C. Nie odtwarzaj zwykłych powiadomień. Pokaż awarię po zatwierdzeniu, częściowy sukces oraz ponowienie po wykonaniu zadania, ale przed zapisaniem sukcesu.
3. **Pełny opis załącznika.** Przykład w dokumentacji ma używać docelowego `fileId`, bezpiecznej nazwy, `mimeType` i rozmiaru z zatwierdzonych metadanych pliku. Adres prywatny nadaje VitNode. Sprawdź wyrenderowaną etykietę i metadane. Nie zostawiaj działającego odnośnika po nieudanym powiązaniu.

### 3A. Kontekst serwerowy dla skryptu

Wydziel współdzielone przygotowanie usług z `config.ts` i `middlewares/global.middleware.ts`. Udostępnij serwerowy punkt wejścia, który przyjmuje konfigurację hosta, pozwala użyć zarejestrowanych modeli i transakcji oraz zwalnia zasoby w `finally`. Zapewnij dostęp do bazy, storage, cache, kolejki, logowania i usług wymaganych przez Content Engine. Zachowaj typy kontekstu i rejestrację pluginów.

Nie uruchamiaj nasłuchiwania HTTP, sesji, crona, konsumentów kolejki ani połączeń WebSocket. Nie nadawaj użytkownikowi praw administratora. Oddziel zasoby pożyczone od utworzonych przez proces. Sprawdź inicjalizację bez Redis, błąd częściowego startu, zamknięcie dwa razy i dwa kolejne wywołania. Przykład ma działać z opublikowanych eksportów w aplikacji jednopakietowej.

### 3B. Zapis treści z historycznymi datami

Dodaj jawne opcje wyłącznie dla zaufanego wywołania serwerowego. Prześledź `insert-record.ts`, `column-builders.ts`, `editorial-service.ts`, `visibility.ts` i obsługę zamknięcia. Zachowaj `createdAt`, `updatedAt`, pierwsze `publishedAt`, a w obsługiwanych typach również `hiddenAt` i `closedAt`. Ustal zasady dla pustych dat i nieznanego aktora. Odróżnij historyczną datę wpisu od czasu rzeczywistego wykonania importu w audycie.

Użyj wspólnej transakcji ze zwykłą walidacją, wersjonowaniem, kontrolą rodzica, slugiem, podpisem i plikami. Przy publikacji lub ukrywaniu nie nadpisuj zaimportowanego czasu edycji przez automatyczne `now()` lub `$onUpdate`. Odrzucaj niepoprawne daty i niespójne stany. Publiczne API i AdminCP nadal mają odrzucać próby ustawienia dat historycznych. Zweryfikuj daty po ponownym odczycie, kolejność postów i pierwszą zwykłą edycję po imporcie.

### 3C. Zapis zbiorczy i wznawialna finalizacja

- Oddziel zapis od efektów zwykłej publikacji. Prześledź `content/server/write-effects.ts`, `editorial-effects.ts` i `emit.ts`. Ogranicz tryb historyczny do jawnego wywołania serwerowego. Nie używaj globalnego przełącznika wyciszającego równoległy ruch.
- Zachowaj wymagane dane, audyt i referencje. Nie wysyłaj historycznych e-maili, powiadomień, push, komunikatów live ani zadań tłumaczenia AI. Zapisz stan historycznych wzmianek bez powiadomień, aby zwykła edycja jutro nie powiadomiła wszystkich dawnych adresatów.
- Skrypt przechowuje stan partii i wymagane działania w docelowej bazie w tej samej transakcji co dane. VitNode udostępnia operacje odbudowy niezależne od źródła. Sprawdź istniejące `QueueModel.dispatch` z `tx`, `queueSearchRebuild`, `queueReputationRecount`, unieważnianie cache i `dispatchContentRevalidation`. Nie zakładaj, że każdy wrapper przekazuje transakcję.
- Zlecaj pracę dla zamkniętej partii lub generacji danych. Rozróżnij przyjęcie zadania, deduplikację i faktyczne zakończenie. Wcześniejsza odbudowa rozpoczęta przed ostatnim zapisem nie gwarantuje objęcia kolejnych rekordów. Zapisz postęp per operacja, obsłuż ponowienia i porzucone blokady. Nie kumuluj wyników pół miliona zapisów w pamięci.
- Forum odpowiada za własne statystyki. Przeliczaj reputację dopiero po weryfikacji reguł reakcji i wpływu na istniejących użytkowników. Sprawdź liczniki, indeks, cache, sitemapę i dostępność prywatnych plików. Powtórzenie nie może sumować punktów po raz drugi. Zmiany prywatności i usunięcie nazwy na działającej stronie wymagają natychmiastowego unieważnienia cache.

**Odbiór frameworka** — na danych syntetycznych zewnętrzny proces tworzy temat, odpowiedź bez konta i prywatny plik. Zachowuje daty, nie rozsyła powiadomień, po awarii kończy wyłącznie zaległe prace. Zwykła publikacja nadal działa. Uzupełnij angielski JSDoc i MDX zgodnie z `vitnode-docs`. Dodaj testy regresji w oddzielnej sesji zgodnie z AGENTS.md frameworka.

## 3. Zbuduj osobny migrator w repo aplikacji

Proponowana lokalizacja to `scripts/ips-migration/`. Uruchamiaj go z katalogu aplikacji przez Bun. Trzymaj skrypt poza routami, modułami klienta i publicznym API. Pozostaw `migrations/` dla schematu Drizzle.

| Część                          | Odpowiedzialność                                                                                  |
| ------------------------------ | ------------------------------------------------------------------------------------------------- |
| `cli` i `config`               | Wybór źródła, jawne środowisko docelowe, ograniczenia partii i tryb tylko do odczytu.             |
| `sources/ips4`, `sources/ips5` | Odczyt MySQL przez konto tylko do odczytu, wykrycie prefiksu, normalizacja wersji, typy źródłowe. |
| `mapping` i `content`          | Czyste transformacje do wspólnego modelu, decyzje o konfliktach, HTML i BBCode do Tiptap, linki.  |
| `target`                       | Zapis przez serwerowe eksporty VitNode i pluginów. Jawnie odnotuj brakujące API.                  |
| `state` i `reports`            | Mapy ID, postęp, wyjątki, finalizacja, raport bez haseł, tokenów i treści prywatnych.             |

Proponowana kolejność komend to `inspect` → `plan` → `apply` → `resume` w razie przerwania → `finalize` → `verify`. Pierwsze dwie działają bez zapisu do baz, storage i kolejki. Nie zezwalaj na domyślny zapis przy braku konfiguracji docelowej. Rozdziel zrzut SQL od czytnika MySQL. Zrzut odtwarzaj osobno w izolowanym środowisku testowym.

Identyfikuj rekord przez stabilne źródło, typ encji i ID źródłowe. Numer uruchomienia służy do audytu. Nowe uruchomienie nie może tworzyć nowych mapowań dla tych samych danych. Zapisuj typ i ID celu, stan, wersję reguł oraz identyfikator partii. Użyj ograniczenia unikalności i stronicowania po stabilnym kluczu. Wycofanie partii wycofuje jej postęp. Pliki poza bazą wymagają osobnego rejestru etapów kopiowania i bezpiecznego sprzątania obiektów utworzonych przez konkretny import.

## 4. Najpierw przenieś jeden pełny wątek

Na syntetycznych danych obu wersji odtwórz dwa fora o różnych prawach, konto z hasłem, gościa, anonimowy wpis, ukrytą odpowiedź, cytat i plik przesłany przez inną osobę. Następnie powtórz próbę na małym, uzgodnionym wycinku kopii IPS 4. Poniższa kolejność obowiązuje też przy pełnym przebiegu.

1. **Role, konta i tożsamość.** Zabezpiecz istniejącego administratora aplikacji. Zmapuj grupy główne i dodatkowe, blokady, oczekujące potwierdzenia, zawieszenia i ich wygaśnięcie. Nie przypisuj roota według ID. Przy kolizji e-maila, nazwy lub identyfikatora SSO nie łącz kont automatycznie. Sprawdź obsługiwane formaty haseł w zainstalowanej wersji API. Bieżące źródła frameworka obsługują bcrypt 2a, 2b i 2y z kosztem 10 lub 11. Zachowaj zgodny hash, po pierwszym poprawnym logowaniu sprawdź przejście na scrypt. Dla pozostałych zaplanuj odzyskanie dostępu. Sprawdź Steam po stabilnym ID dostawcy. Nie przenoś aktywnych sesji, tokenów ani kodów odzyskiwania. Konta wymagające dodatkowej weryfikacji pozostają ograniczone do bezpiecznego odzyskania dostępu.
2. **Fora i uprawnienia.** Najpierw rodzice, potem dzieci i tłumaczenia. Rozlicz limity głębokości. W obu sprawdzonych wersjach `view`, `perm_2`, `perm_3`, `perm_4`, `perm_5` odpowiadają kolejno widoczności, odczytowi, dodawaniu tematów, odpowiedziom i załącznikom. Sprawdź skuteczne prawa po uwzględnieniu grup i wyjątków. Niedopasowane fora prywatne, chronione hasłem i ograniczone do własnych tematów pozostają niedostępne do rozstrzygnięcia.
3. **Tematy i odpowiedzi.** Zweryfikuj `topic_firstpost` względem `pid`, `topic_id` i właściwego magazynu archiwum. Post otwierający staje się treścią `forum.topic`. Zachowaj mapowanie zarówno `tid`, jak i jego `pid` do tego tematu. Pozostałe posty stają się `forum.comment`. Nie twórz drugiej kopii pierwszego postu. Rozróżnij `approved`, `queued`, anonimizację, ukrycie, zamknięcie i usunięcie. Brak konta nie potwierdza zgody na pokazanie podpisu. Nie twórz użytkownika o ID 0.
4. **Treść i pliki.** Przygotuj mapę obiektów przed zapisem dokumentów. Weryfikuj rozmiar, MIME, sumę kontrolną, faktyczną dostępność i prywatność. W `core_attachments_map` interpretuj `location_key` oraz `id1/id2/id3` według rozszerzenia danej wersji. Brak `id2` może oznaczać plik tematu. Współdzielony plik wymaga niezależnej decyzji dla każdego wpisu. Zapisuj dokument, podpis, potwierdzenie pliku i mapę w tej samej transakcji. Niejednoznaczne relacje kieruj do raportu. Usuń niebezpieczny HTML i prywatne stare URL. Zachowaj czytelną informację o niedostępnym pliku.
5. **Powiązania i adresy.** W drugim przebiegu uzupełnij wzmianki, cytaty, linki do późniejszych postów oraz zatwierdzone rozwiązania. Weryfikuj ponownie widoczność celów. Zachowaj historię dat i ręczne zmiany wykonane po imporcie. Przygotuj mapę przekierowań starych adresów tematów, odpowiedzi, profili i forów. Unikaj pętli i przekierowań prowadzących wprost do prywatnego storage.
6. **Elementy dodatkowe.** Przed pełnym przebiegiem uzgodnij zakres reakcji, ankiet, tagów, obserwowanych treści, awatarów, pól profilu, historii moderacji i wiadomości prywatnych. W raporcie pokaż liczby dla każdej domeny, również pominiętej. Prywatne dane i dodatki bez odpowiednika wymagają osobnej decyzji.

## 5. Próba generalna i przełączenie

1. W osobnej sesji dodaj regresje na syntetycznych danych obu wersji. Użyj atrap bazy, storage, kolejki i zegara. Uwzględnij przerwanie przed i po zatwierdzeniu, ponowienie po anonimizacji lub cofnięciu powiązania oraz kolizję dwóch równoczesnych zapisów. W aplikacji sprawdź dostępne skrypty testowe. W repo frameworka stosuj jego własne instrukcje.
2. Próbę operacyjną wykonaj na odizolowanej kopii z osobną bazą, cache, indeksem i storage. Wyłącz dostawy zewnętrzne. Zmierz czas, zajętość dysku i liczbę wyjątków na każdym etapie. Powtórz przebieg na tym samym celu. Oczekuj zera nowych duplikatów, cofniętych anonimizacji i podwójnie przyznanych punktów.
3. Rozlicz osobno członków, tematy, posty, powiązania i fizyczne pliki. Każdy źródłowy post ma dokładnie jeden wynik — treść tematu, komentarz, świadome pominięcie albo nierozstrzygnięty wyjątek. Nie licz linków do pliku jako osobnych obiektów. Zablokuj przełączenie przy niewyjaśnionych brakach ważnych treści, otwartych prywatnych forach lub eskalacji uprawnień.
4. Sprawdź logowanie kontrolnymi kontami, Steam, blokady, role dodatkowe, widok gościa, wyniki wyszukiwania, daty, ostatni wpis, cytaty, prywatne pliki i przekierowania. Potwierdź brak historycznych powiadomień również po pierwszej zwykłej edycji. Zapisz raport końcowy z rozróżnieniem zadań zaplanowanych, zakończonych i nieudanych.
5. Produkcja pozostaje osobną operacją po akceptacji raportu. Zaplanuj kopię i próbę odtworzenia, zatrzymanie zapisów w IPS, spójny końcowy stan bazy i storage, pełny import lub sprawdzoną synchronizację przyrostową obejmującą edycje i usunięcia, finalizację oraz kontrolę przed otwarciem zapisów. Przy wycofaniu wróć do IPS i zachowaj nowe zapisy docelowe do uzgodnienia. Nie zakładaj, że samo cofnięcie DNS pogodzi dwie bazy.

## Pierwsze polecenie dla Claude Code

> Przeczytaj ten plan i lokalne instrukcje. Wykonaj sesje 0 i 1 w repo aplikacji. Przygotuj raport zgodności VitNode, porównanie źródeł IPS 4 i 5, mapowanie kont, praw, Forum i załączników oraz listę brakujących danych. Oddziel obserwacje ze źródeł od faktów potwierdzonych na kopii bazy. Nie implementuj jeszcze migratora, nie zmieniaj zależności i nie zapisuj niczego w bazach. Zakończ rekomendacją pierwszego próbnego wątku oraz listą warunków rozpoczęcia zapisu.

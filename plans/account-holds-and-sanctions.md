# Plan dla Claude Code — Account Holds i sankcje dla kont oraz ról

Przeczytaj [AGENTS.md](../AGENTS.md), [plan Account Holds](account-holds.md)
i bieżący kod. Sprawdź zmiany w katalogu roboczym i indeksie. Zachowaj
pracę użytkownika. Realizuj kolejno sesje 1A, 1B, 2A, 2B, 2C i 2D.
Po każdej sesji podaj zmienione pliki, wyniki kontroli i otwarte ryzyka.
Sesje 1B i 2D służą do napisania regresji po uruchomieniu funkcji.

Zakres obejmuje ogólne mechanizmy VitNode. Importer IPS4/5, mapowania
kolumn, Steam i dane produkcyjne pozostają poza repozytorium. Używaj
syntetycznych danych. Zachowaj scrypt jako domyślny algorytm i obsługę
istniejących haseł bcrypt. Account Holds nadal dotyczą wyłącznie kont.

## Etap 1 — Usuń trzy wyścigi przy blokowaniu konta

### Sesja 1A — Implementacja

1. **WebSocket.** Zacznij od [handle.ts](../packages/api/src/ws/handle.ts),
   [rejestru](../packages/api/src/ws/create-registry.ts) i
   [huba Cloudflare](../packages/api/src/cloudflare/hub.ts). Obecnie
   `track(closeIfSignedOut(...))` działa równolegle z pierwszą wysyłką.
   Wprowadź stan oczekiwania na sprawdzenie sesji. Od początku musi dać
   się zamknąć połączenie po użytkowniku lub urządzeniu. Do pozytywnego
   wyniku wyklucz je z wysyłki, pokoi, powiadomień i wywołań aplikacyjnych
   `onOpen` i `onMessage`. Zachowaj kolejność pierwszych wiadomości
   z ograniczonym buforem i zamykaj przy przepełnieniu. Samo dodanie
   `async` do callbacka nie zapewnia kolejności. Po odmowie, błędzie
   lub przekroczeniu czasu zamknij i wyrejestruj połączenie. Spóźniony
   wynik nie może ponownie aktywować zamkniętego gniazda. Zachowaj
   obsługę gości, odtworzenie po hibernacji i cykl życia `keepAlive`.
2. **Aktualizacja hasła.** W [sign-in-with-passwords.ts](../packages/api/src/models/user/sign-in-with-passwords.ts)
   oblicz nowy hash poza transakcją. W warunku aktualizacji porównaj
   jednocześnie ID, poprzedni hash i `authRevision` odczytaną przed
   weryfikacją. Brak zmienionego wiersza kończy tę próbę logowania.
   Zachowaj końcową kontrolę przed wydaniem sesji, limity prób i obecne
   odpowiedzi dla błędnego hasła oraz konta na blokadzie.
3. **MFA.** W [mfa.ts](../packages/api/src/models/mfa.ts) użyj
   [lockEligibleAccount](../packages/api/src/lib/account-holds/auth-state.ts)
   z rewizją oryginalnego wyzwania. W jednej transakcji zablokuj najpierw
   konto, potem ponownie odczytaj i zablokuj wyzwanie. Zweryfikuj właściciela,
   urządzenie, ważność, limit prób oraz stan wymagany przez metodę logowania.
   Zużycie kodu odzyskiwania lub kroku TOTP i zużycie wyzwania mają zatwierdzić
   się razem. Gdy wyzwanie zniknie, wycofaj zużycie kodu. Zachowaj trwałe
   zliczanie błędnych prób i blokadę MFA. Przekazuj `tx` do operacji
   bazodanowych, a powiadomienia i zdarzenia wysyłaj po zatwierdzeniu.
   Sprawdź pozostałych wywołujących `acceptMfaCode`, w tym potwierdzanie
   tożsamości, wyłączenie MFA i odnawianie kodów.

### Sesja 1B — Regresje i odbiór

Użyj kontrolowanych obietnic, sztucznego czasu i `@/tests/memory-db`.
Sprawdź kolejność efektów oraz końcowy stan danych. Pamięciowa baza
nie dowodzi poprawności blokad PostgreSQL, więc opisz też kolejność
blokad i oba możliwe porządki zatwierdzenia transakcji.

- WebSocket oczekujący na wynik nie wysyła danych i nie uruchamia
  handlerów. Sprawdź sukces, odmowę, wyjątek, zamknięcie w trakcie
  sprawdzania, ponowne połączenie i wznowienie huba.
- Nałóż blokadę w trakcie obliczania scrypt, także w wariancie z szybkim
  zdjęciem. Stary hash pozostaje, sesja nie powstaje. Kolejne prawidłowe
  logowanie po zdjęciu blokady aktualizuje hash.
- Po wygranej blokady nie zużywaj kodu MFA. Dwie próby ukończenia tego
  samego wyzwania dają najwyżej jeden sukces i jeden zestaw efektów.
  Sprawdź wycofanie transakcji i utrzymanie liczników błędów.
- Pokryj też sam cykl blokady. Dwa różne powody, duplikat, częściowe
  zdjęcie, wygaśnięcie, ręczne `identity_review`, oba rodzaje sesji,
  reset hasła, passkey, MFA, SSO rozpoczęte przed blokadą i zachowanie
  powiązanej tożsamości. Sprawdź zimny i rozgrzany cache, uprawnienia
  AdminCP, własne konto i ostatniego dostępnego administratora root.

## Etap 2 — Sankcje dla użytkowników i ról

### Zasady działania

| Sankcja               | Dostęp do konta                                                | Nowa treść, odpowiedź i edycja własnej treści      |
| --------------------- | -------------------------------------------------------------- | -------------------------------------------------- |
| `suspension`          | Obecny tryb gościa, status konta dostępny, AdminCP zablokowany | Odmowa                                             |
| `posting_restriction` | Zwykła sesja i dotychczasowe prawo odczytu                     | Odmowa                                             |
| `content_approval`    | Zwykła sesja i dotychczasowe prawo odczytu                     | Obowiązkowa akceptacja przez inną uprawnioną osobę |

- Wszystkie trzy typy działają na koncie, roli głównej i każdej roli
  dodatkowej. Osoba dołączająca do roli podlega jej aktywnym sankcjom.
  Usunięcie roli usuwa wyłącznie wpływ tej roli. Nie kopiuj sankcji do
  wierszy użytkowników.
- Połącz wszystkie źródła. Obowiązuje kolejność z tabeli, od najsilniejszej
  sankcji. Gdy silniejsza wygaśnie, słabsza działa dalej. W obrębie typu
  pokaż najpóźniejszy koniec, a przy choć jednej bezterminowej zwróć
  `null`. Aktywność licz według czasu serwera w przedziale
  `startsAt <= now < endsAt`, z obsługą braku końca i cofnięcia.
- Sankcja nigdy nie przyznaje uprawnień. Zachowaj reguły kontenera,
  widoczności, zamknięcia, czasu edycji, filtrów i weryfikacji konta.
  Dwie łagodniejsze sankcje nie zmieniają reakcji, wiadomości prywatnych,
  profilu ani niezależnych operacji moderacyjnych na cudzych treściach.
  Account Holds mają pierwszeństwo przy uwierzytelnianiu. Ich zdjęcie
  nie cofa żadnej sankcji.

### Sesja 2A — Model danych, polityka i zarządzanie

1. Rozszerz [SANCTION_TYPES](../packages/api/src/lib/moderation/warnings.ts).
   Zachowaj [core_moderation_sanctions](../packages/api/src/database/warnings.ts)
   z wymaganym `userId`, powiązaniami ostrzeżeń i istniejącymi danymi.
   Dodaj odrębną tabelę RLS `core_moderation_role_sanctions` z FK do roli,
   typem, początkiem, końcem, autorem, czasem utworzenia i danymi cofnięcia.
   Dla obu zakresów zapewnij ograniczony długością prywatny powód nałożenia
   i cofnięcia. Dodaj indeksy po celu, typie i stanie. Ustal zachowanie
   przy usuwaniu roli, zachowaj ślad audytowy i zablokuj osierocone wpisy.
   Wygeneruj migrację CLI VitNode. Dotychczasowe rekordy, progi ostrzeżeń
   i oznaczanie spamerów nadal tworzą zwykłe zawieszenia kont.
2. Wydziel wspólną funkcję wyliczającą aktywne sankcje per typ oraz wynik
   dla operacji. Rozróżniaj identyfikatory przez zakres i ID. Zachowaj
   zgodność [findActiveSuspension](../packages/api/src/lib/moderation/warnings/suspension.ts)
   dla obecnych odbiorców. Nie wkładaj ID sankcji roli do tablicy ID sankcji
   konta. Uwzględnij [role dodatkowe](../packages/api/src/lib/user-roles.ts).
   Dla decyzji o dostępie czytaj aktualny skład ról, także po zmianie roli
   głównej przy rozgrzanym cache sesji. Pobieraj dane zbiorczo, bez zapytania
   na rolę lub użytkownika na liście.
3. Obecny cache zawieszeń przez 60 s pamięta również brak sankcji.
   Zacznij od aktualnego odczytu z bazy i współdzielenia wyniku w obrębie
   żądania. Dla zapisu odczytaj stan ponownie w transakcji. Usuń możliwość
   użycia nieaktualnej decyzji po zmianie sankcji lub członkostwa.
   Ustal kolejność blokad dla zmian konta, członkostwa, ról i treści.
   Unikaj globalnej blokady wszystkich publikacji.
4. W ModCP dodaj ręczne nakładanie na konto i rozszerz listowanie oraz
   [cofanie](../packages/api/src/modules/moderation/routes/revoke-sanction.route.ts).
   Korzystaj z `can_view_sanctions`, `can_manage_sanctions` i ochrony celu.
   W module AdminCP ról dodaj osobne operacje listowania, nakładania i
   cofania sankcji roli. Wymagaj dedykowanego uprawnienia administracyjnego
   do zarządzania sankcjami ról i uprawnienia edycji roli. Zastosuj
   [ochronę ról personelu](../packages/api/src/modules/admin/roles/lib/assert-manage-admin-role.ts).
   Zamknij możliwość zmiany sankcji przez zwykły formularz edycji roli.
5. Odrzuć sankcję na samego siebie, własną rolę, rolę gościa oraz rolę root.
   Przyjmij ochronę użytkowników root przed sankcją odziedziczoną z dowolnej
   innej roli. Sprawdzaj również personel należący do zwykłej roli i zmiany
   członkostwa, aby nie omijać ochrony celu. Dla szerokich zmian pokaż
   liczbę osób objętych decyzją i wymagaj potwierdzenia tożsamości.
   Nigdy nie pozbawiaj instalacji ostatniego dostępnego administratora.
6. Cel i aktora ustala serwer. Waliduj typ, czas i powód. Zabezpiecz
   powtórzenie żądania oraz równoległe cofnięcie. Nie pozwól cofnąć wpisu
   innego celu lub zakresu. Zachowaj niezależne sankcje z progów. Udostępnij
   wąski helper serwerowy dla zaufanego zapisu w transakcji, bez publicznego
   wyboru aktora systemowego. Zapis audytu wykonuj w transakcji, a efekty
   zewnętrzne po zatwierdzeniu. Jedna zmiana roli to jedno zdarzenie roli.

### Sesja 2B — Egzekwowanie

- W [middleware](../packages/api/src/middlewares/global.middleware.ts)
  stosuj pełne zawieszenie w sesji publicznej i AdminCP. Uwzględnij
  ponowne sprawdzenie WebSocket z etapu 1. Samo `isLiveFor` potwierdza
  istnienie sesji, a zawieszenie może ją zachować. Po zmianie rozłącz
  objęte pełnym zawieszeniem połączenia na wszystkich instancjach, również
  po dodaniu roli. Przetwarzaj duże role partiami lub sprawdzaj aktywne
  połączenia. Nie wymagaj masowego przepisania wszystkich kont.
- Popraw [isSuspended](../packages/api/src/lib/role-promotions/criteria.ts).
  Obecnie każdy aktywny wpis wyklucza z awansu. Uwzględniaj wyłącznie
  pełne zawieszenie ze wszystkich źródeł. Sprawdź podgląd awansów,
  [ochronę ostatniego root](../packages/api/src/lib/account-holds/holds.ts),
  status konta i wszystkie bezpośrednie odczyty tabeli sankcji.
- W [public-write-service.ts](../packages/api/src/content/server/public-write-service.ts)
  sprawdzaj tworzenie, odpowiedzi, aktualizacje i ponowne zgłoszenia
  w ścieżkach redakcyjnych i zwykłych. Zakaz kończy zapis przed skutkami
  ubocznymi. Zwróć stabilny kod odmowy do tłumaczenia. Obejmij także
  niestandardowe ścieżki Forum, w tym ankiety powiązane z tematem.
- Przy `content_approval` wykorzystaj istniejące zgłoszenia, również
  bez polityki kontenera i przy publikacji natychmiastowej. Uwzględnij
  `prepare`, `needsReview` i `syncDraftSubmission`. Zachowaj prywatne
  szkice. Opublikowana wersja pozostaje widoczna do akceptacji propozycji
  edycji. Nie twórz drugiego zgłoszenia przy działaniu kilku reguł.
  Jeżeli dany typ nie obsługuje wymaganej weryfikacji, odmów publikacji.
- Uwzględnij autorów z uprawnieniami moderatora. Nie pozwól ominąć
  obowiązkowej kolejki przez ścieżkę moderatora ani zatwierdzić własnego
  wymuszonego zgłoszenia w [decide.ts](../packages/api/src/content/approvals/server/decide.ts).
  Utrwal przyczynę wymaganej akceptacji bez prywatnej notatki. Zdjęcie
  sankcji nie publikuje oczekujących treści. Zachowaj standardowe efekty
  kolejki i uruchamiaj efekty publikacji dokładnie raz po zatwierdzeniu.

### Sesja 2C — Interfejs, kontrakty i dokumentacja

- W [ModCP](../packages/vitnode/src/views/moderation/warnings/modcp-warnings-member.tsx)
  pokaż aktywne typy, źródła, terminy i historię. Odziedziczone ograniczenia
  są tylko do odczytu. W [edycji roli](../packages/vitnode/src/views/admin/views/core/users/roles/role-form-content.tsx)
  dodaj sekcję sankcji z historią i potwierdzaniem zmian. Rozróżnij cofnięcie
  jednej sankcji od odzyskania możliwości publikowania.
- W statusie konta pokaż faktyczne ograniczenie i termin. Nie udostępniaj
  prywatnych notatek, danych innych osób ani nazw ukrytych ról.
  [Historia konta](../packages/api/src/modules/moderation/lib/own-standing.ts)
  obecnie opisuje każdy wpis jako zawieszenie. Zachowaj kompatybilność
  starych wpisów i wyświetlaj osobno bieżący wpływ ról. Nie przypisuj
  użytkownikowi historii roli sprzed jego dołączenia.
- Formularze tworzenia, odpowiedzi i edycji odzwierciedlają decyzję API.
  Zachowaj wpisaną treść po odmowie przy zmianie sankcji w trakcie edycji.
  Odśwież właściwe zapytania po zmianach. Sprawdź SSR, klawiaturę, telefon
  320 px, wolne ładowanie i brak przesunięć układu.
- Zaktualizuj [zdarzenia](../packages/api/src/events/moderation.ts),
  schematy, powiadomienia, dziennik, eksport danych i obsługę usuwania
  kont. Nie wysyłaj powiadomienia o pełnym zawieszeniu dla pozostałych typów.
  Zadbaj o PL i EN, JSDoc i dokumentację zdarzeń. Stosuj wskazane w
  AGENTS.md umiejętności do UI, tekstów i MDX. Regeneruj pliki generowane.

### Sesja 2D — Macierz regresji

| Przypadek                                                          | Oczekiwany wynik                                              |
| ------------------------------------------------------------------ | ------------------------------------------------------------- |
| Każdy typ × konto, rola główna, dodatkowa                          | Identyczna decyzja dla danego typu, poprawne źródło           |
| Akceptacja na koncie i zakaz na roli                               | Zakaz, po usunięciu roli pozostaje akceptacja                 |
| Pełne zawieszenie na drugiej roli                                  | Tryb gościa, odmowa AdminCP i zamknięcie WebSocket            |
| Dwie role, jedna sankcja bezterminowa                              | Cofnięcie jednej nie usuwa drugiej, poprawne terminy          |
| Zmiana roli, awans, wygaśnięcie, cofnięcie                         | Nowa decyzja bez ponownego logowania i bez oczekiwania na TTL |
| Brak prawa tworzenia, zamknięty temat, przekroczony czas edycji    | Kolejka nie omija odmowy                                      |
| Edycja opublikowanej treści, filtry i sankcja                      | Jedna propozycja, poprzednia wersja pozostaje publiczna       |
| Autor z prawem akceptacji, bezpośrednie żądanie API                | Brak samodzielnej publikacji i akceptacji                     |
| Rola personelu, root z dodatkową rolą, próba cofnięcia przez ModCP | Ochrona celu i rozdzielenie uprawnień                         |
| Awaria transakcji, ponowienie, równoległa zmiana                   | Brak częściowych zapisów i podwójnych efektów                 |
| Ostrzeżenie progowe, oznaczenie spamera, Account Hold              | Dotychczasowe zachowanie, niezależne cofanie                  |

Rozszerz istniejące testy, w tym
[permission-matrix.test.ts](../packages/api/src/content/server/permission-matrix.test.ts).
Użyj `grantStaffPermissions`, testowego cache i sztucznego czasu.
Nie podłączaj testów do działających usług. Sprawdź liczbę zapytań
dla list oraz brak masowych wpisów przy zmianie dużej roli.

## Kontrola przed zakończeniem

Uruchamiaj istniejące testy obszaru po każdej zmianie. Po odpowiednim
etapie wykonaj `bun run build:plugins`, `bun run i18n:check`, `bun run lint`
i `bun run test`. Po zmianach współdzielonego frontendu wykonaj
`bun run build` i porównaj statyczne importy oraz gzip. Po zmianach
Workera uruchom w `apps/web` również `bun run build:cloudflare` i
`bun run check:cloudflare` oraz wykonaj pomiary zgodnie z AGENTS.md.
Raportuj osobno wykonane kontrole, blokady środowiska i pozostałe ryzyka.
Nie uruchamiaj migracji na produkcji ani importu danych IPS.

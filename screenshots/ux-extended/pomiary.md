# VitNode · zakres pomiarów

[Galeria](./README.md) · [Warsztat](./warsztat.md) · [PR #1085](https://github.com/aXenDeveloper/vitnode/pull/1085)

## Wyniki po kolejnych poprawkach

[Test połączonych zmian](https://github.com/aXenDeveloper/vitnode/actions/runs/52517252104) obejmował **387 pomiarów**. Liczba adresów wejściowych wyniosła **129**. Bezpośrednio otworzyło się 86 stron, w tym 44 w panelu po zalogowaniu. Wśród 43 przekierowań było 40 odnośników do komentarzy. Po pominięciu fragmentu adresu i parametrów liczba różnych ścieżek docelowych wyniosła **92**. Te same ścieżki mogą pokazywać inny wyróżniony komentarz.

Chrome otrzymał końcowe HTTP 200 dla każdego adresu. W badanych stanach nie zarejestrowano błędów hydratacji, naruszeń włączonych reguł axe, poziomego przepełnienia dokumentu, powielonych identyfikatorów pól ani zagnieżdżonych par przycisków, linków lub formularzy. Tabele mogą przewijać się wewnątrz strony.

Kompilacja do testu powstała w odizolowanym środowisku ze zmian względem `5ead57a`. W pierwszej próbie wystąpiły konflikty w dwóch plikach panelu diagnostyki. Po rozdzieleniu logiki zegara i odświeżania zestawy dało się nałożyć bez ręcznej ingerencji. Użyliśmy `git apply --3way --index` w kopii testowej. Gałąź `canary` pozostała bez zmian.

| Zakres | Kod do testu | PR |
| --- | --- | --- |
| Walidacja CLI | `97cadd7` | [#1081](https://github.com/aXenDeveloper/vitnode/pull/1081) |
| Zapytania SQL | `02f1af9` | [#1082](https://github.com/aXenDeveloper/vitnode/pull/1082) |
| Uprawnienia | `6922a1c` | [#1083](https://github.com/aXenDeveloper/vitnode/pull/1083) |
| Kolejka zadań | `82315ec`, po formatowaniu `5b90792` | [#1084](https://github.com/aXenDeveloper/vitnode/pull/1084) · [CI](https://github.com/aXenDeveloper/vitnode/actions/runs/52518179453) |
| UX | `c2cbbfb`, po formatowaniu `1503bce` | [#1085](https://github.com/aXenDeveloper/vitnode/pull/1085) · [CI](https://github.com/aXenDeveloper/vitnode/actions/runs/52517527958) |

Każdy PR ma osobny przebieg CI. Dla #1085 przeszły 14 063 testy, a 4 zostały pominięte. Kompilacja, kontrola typów i lint zakończyły się powodzeniem. Połączony przebieg służył do sprawdzenia działania interfejsu. Nie mierzono przepustowości PostgreSQL, nie zmieniano zadań w kolejce i nie uruchamiano scenariuszy wykonujących efekty uboczne na produkcji.

### Porównanie na tych samych 18 adresach

[Wersja wyjściowa](https://github.com/aXenDeveloper/vitnode/actions/runs/52510914999) · [Szersza kontrola](https://github.com/aXenDeveloper/vitnode/actions/runs/52511847936) · [Po zmianie w panelu dokumentów](https://github.com/aXenDeveloper/vitnode/actions/runs/52513027294)

| Co policzono | Przed | Po |
| --- | ---: | ---: |
| Adresy z błędem hydratacji React #418 | 9 | 0 |
| Wskazania kontrastu w przeglądzie AI przy 390 px | 26 | 0 |
| Wskazania przewijanego obszaru w progach ostrzeżeń przy 320 px | 1 | 0 |

Z obu serii wybraliśmy te same 54 pary adresu i szerokości. Jeden przygaszony widok może dać wiele zgłoszeń. Porównania obejmują różne zakresy, więc ich wyników nie sumujemy. Historyczne porównanie 391 → 12 dotyczy innych wersji i jest dostępne poniżej.

- **Ograniczenie ruchu.** Serwer i przeglądarka rozpoczynają wyświetlanie animowanej wartości, przycisku obserwowania i paska postępu od zgodnej struktury. Test hydratacji sprawdza również zachowanie pierwotnego elementu.
- **AdminCP.** Na ekranach dodawania administratora i moderatora zakładki mieszczą się w dostępnym miejscu. Tabela progów ostrzeżeń pomija kolumnę akcji, gdy nie zawiera wierszy. Przy 320 px sprawdziliśmy zarówno odpowiedź serwera z zablokowanymi skryptami aplikacji, jak i interaktywny ekran. Sprawdziliśmy również przejścia klawiszem Tab.
- **Dokumenty.** Dane demo zawierają opublikowane wersje regulaminu i polityki prywatności. [Kontrola przed zmianą](https://github.com/aXenDeveloper/vitnode/actions/runs/52512852937) ujawniła po jednym przycisku pomocy wewnątrz paska postępu na dwóch stronach przy trzech szerokościach. Przycisk jest teraz oddzielnym elementem. Po ustawieniu na nim fokusu Enter otworzył objaśnienie, Escape je zamknął i fokus pozostał na przycisku.
- **Ścieżka w AdminCP.** Przy braku miejsca początkowo widać koniec ścieżki. Lista zachowuje kolejność elementów w DOM. Dla polityki prywatności i progów ostrzeżeń sprawdziliśmy pozycję bieżącej strony oraz pierwszego odnośnika po przeniesieniu na niego fokusu w obu kierunkach pisma.
- **Odnośniki do grup.** Dodatkowe przejście po linkach w [poprzednim przebiegu](https://github.com/aXenDeveloper/vitnode/actions/runs/52514033766) ujawniło cztery odnośniki prowadzące do 404. Grupy systemu, kadry, treści i moderacji zachowują nazwę bez odnośnika, jeśli menu nie zawiera strony o tym adresie. Nie dodawaliśmy tras pod te cztery adresy.
- **Komentarze.** Bezpośrednie odnośniki odsłoniły problem kontrastu wzmianek oraz przycisków rozwiązania na zabarwionym tle. Po zastosowaniu kolorów z domieszką koloru tekstu [kolejna seria](https://github.com/aXenDeveloper/vitnode/actions/runs/52514693816) objęła 38 odnośników do komentarzy bez tych zgłoszeń. Identyfikatory są generowane przy tworzeniu danych, więc nie są stałe pomiędzy instalacjami.
- **Panel diagnostyki.** W dwóch z ośmiu dodatkowych prób czas od ostatniego uruchomienia zadania zmienił się o sekundę między renderowaniem serwera i klienta, wywołując błąd React #418. Na początku oba renderowania korzystają teraz ze znacznika czasu tego samego zapytania. Po hydratacji panel korzysta z zegara przeglądarki. [Po pierwszej poprawce](https://github.com/aXenDeveloper/vitnode/actions/runs/52515578098) w ośmiu próbach z opóźnieniami pobierania skryptów do 6 sekund nie wystąpił błąd. Widzieliśmy prawidłowe odświeżenie tekstu po hydratacji, np. z 51 do 55 sekund. Po przeniesieniu znacznika czasu do wyniku zapytania wykonaliśmy osiem kolejnych prób. Wszystkie osiem przeszło bez błędów hydratacji. W jednej z prób po uruchomieniu skryptów opis zmienił się z minuty na dwie minuty.
- **Lokalne demo.** W [osobnej próbie wbudowanego API](https://github.com/aXenDeveloper/vitnode/actions/runs/52511353633) rejestracja zwróciła HTTP 201. Wymagało to wyjątku w konfiguracji demo tylko dla obu adresów ustawionych dokładnie na `http://localhost:3000` i obu niezdefiniowanych kluczy Turnstile. Wprowadzanie pełnego zestawu danych przekroczyło w tym wariancie limit 160 s.

- **Szczegóły użytkownika.** Nazwa użytkownika pełni funkcję głównego nagłówka. Sprawdziliśmy jej obecność przed otwarciem formularza, w trakcie edycji i po anulowaniu klawiszem Escape.
- **Kolejka zadań.** Na komputerze sprawdziliśmy szerokość kolumny z nazwą kolejki. Na telefonie widoczne są liczniki. Szczegóły pracy z zadaniami wymagają osobnych prób z różnymi uprawnieniami.

### Warunki kontroli i ograniczenia

Użyliśmy produkcyjnej kompilacji interfejsu demo i osobnego API uruchomionego lokalnie w trybie deweloperskim. Baza zawierała przykładowe dane bloga, forum i dokumentów. Chrome, Playwright 1.56.1, axe-core 4.10.3, `en-US`, `prefers-reduced-motion: reduce`. Wymiary okien w pikselach CSS wynosiły 1366 × 900, 320 × 640 i 390 × 844. Sesje obejmowały gościa, konto w aplikacji oraz osobne logowanie tego samego użytkownika w AdminCP. W trakcie kontroli otwarta karta panelu podtrzymywała sesję administratora.

W tabeli kod 200 z inną ścieżką oznacza końcową odpowiedź po przekierowaniu. Dla tych wpisów wliczyliśmy pomiary końcowego widoku do sumy pomiarów. Strona główna prowadzi do forum, panel moderacji do zgłoszeń, a próba resetu bez tokenu do logowania. Odnośniki do komentarzy prowadzą do odpowiedniego wątku lub artykułu. Każda kolumna szerokości podaje liczbę węzłów zgłoszonych przez axe dla reguł WCAG 2.0 i 2.1 poziomu A oraz AA. Ostatnia kolumna dotyczy błędów wykrytych przez obserwację wyjątków strony i wybranych komunikatów React przy wczytywaniu.

To pomiar wybranych stanów. Nie obejmuje wszystkich konfiguracji wtyczek, poziomów uprawnień, operacji po zapisie, języków, czytników ekranu ani fizycznych urządzeń. Brak wskazań automatycznych nie dowodzi pełnej zgodności z WCAG.

| Adres | HTTP i cel | 320 px | 390 px | 1366 px | Błąd w przeglądarce |
| --- | --- | ---: | ---: | ---: | --- |
| `/` | 200 → `/forum` | 0 | 0 | 0 | — |
| `/admin` | 200 | 0 | 0 | 0 | — |
| `/admin/blog/articles` | 200 | 0 | 0 | 0 | — |
| `/admin/blog/categories` | 200 | 0 | 0 | 0 | — |
| `/admin/core` | 200 | 0 | 0 | 0 | — |
| `/admin/core/ai` | 200 | 0 | 0 | 0 | — |
| `/admin/core/ai/actions` | 200 | 0 | 0 | 0 | — |
| `/admin/core/content/tags` | 200 | 0 | 0 | 0 | — |
| `/admin/core/debug` | 200 | 0 | 0 | 0 | — |
| `/admin/core/debug/ai` | 200 | 0 | 0 | 0 | — |
| `/admin/core/debug/cache` | 200 | 0 | 0 | 0 | — |
| `/admin/core/debug/cron` | 200 | 0 | 0 | 0 | — |
| `/admin/core/debug/deletions` | 200 | 0 | 0 | 0 | — |
| `/admin/core/debug/logs` | 200 | 0 | 0 | 0 | — |
| `/admin/core/debug/plugins` | 200 | 0 | 0 | 0 | — |
| `/admin/core/debug/queue` | 200 | 0 | 0 | 0 | — |
| `/admin/core/debug/search` | 200 | 0 | 0 | 0 | — |
| `/admin/core/debug/services` | 200 | 0 | 0 | 0 | — |
| `/admin/core/debug/vitnode` | 200 | 0 | 0 | 0 | — |
| `/admin/core/moderation/report-reasons` | 200 | 0 | 0 | 0 | — |
| `/admin/core/moderation/warnings` | 200 | 0 | 0 | 0 | — |
| `/admin/core/moderation/warnings/actions` | 200 | 0 | 0 | 0 | — |
| `/admin/core/moderation/word-filter` | 200 | 0 | 0 | 0 | — |
| `/admin/core/staff/admins` | 200 | 0 | 0 | 0 | — |
| `/admin/core/staff/admins/create` | 200 | 0 | 0 | 0 | — |
| `/admin/core/staff/admins/logs` | 200 | 0 | 0 | 0 | — |
| `/admin/core/staff/moderators` | 200 | 0 | 0 | 0 | — |
| `/admin/core/staff/moderators/create` | 200 | 0 | 0 | 0 | — |
| `/admin/core/staff/moderators/logs` | 200 | 0 | 0 | 0 | — |
| `/admin/core/system/files` | 200 | 0 | 0 | 0 | — |
| `/admin/core/system/general` | 200 | 0 | 0 | 0 | — |
| `/admin/core/system/legal` | 200 | 0 | 0 | 0 | — |
| `/admin/core/system/legal/privacy` | 200 | 0 | 0 | 0 | — |
| `/admin/core/system/legal/privacy/edit` | 200 | 0 | 0 | 0 | — |
| `/admin/core/system/legal/terms/edit` | 200 | 0 | 0 | 0 | — |
| `/admin/core/system/navigation` | 200 | 0 | 0 | 0 | — |
| `/admin/core/system/plugins` | 200 | 0 | 0 | 0 | — |
| `/admin/core/users` | 200 | 0 | 0 | 0 | — |
| `/admin/core/users/1` | 200 | 0 | 0 | 0 | — |
| `/admin/core/users/notifications` | 200 | 0 | 0 | 0 | — |
| `/admin/core/users/profile-fields` | 200 | 0 | 0 | 0 | — |
| `/admin/core/users/reactions` | 200 | 0 | 0 | 0 | — |
| `/admin/core/users/roles` | 200 | 0 | 0 | 0 | — |
| `/admin/core/users/roles/promotions` | 200 | 0 | 0 | 0 | — |
| `/admin/core/users/roles/temporary` | 200 | 0 | 0 | 0 | — |
| `/admin/forum/forums` | 200 | 0 | 0 | 0 | — |
| `/blog` | 200 | 0 | 0 | 0 | — |
| `/blog/article/cold-brew-season-is-coming-a-recipe-and-a-challenge` | 200 | 0 | 0 | 0 | — |
| `/blog/article/meet-the-members-sofia-s-year-of-latte-art` | 200 | 0 | 0 | 0 | — |
| `/blog/category/community` | 200 | 0 | 0 | 0 | — |
| `/blog/category/gear-reviews` | 200 | 0 | 0 | 0 | — |
| `/blog/comments/0r32q1r0n7` | 200 → `/blog/article/cold-brew-season-is-coming-a-recipe-and-a-challenge` | 0 | 0 | 0 | — |
| `/blog/comments/acvx9rdv7a` | 200 → `/blog/article/meet-the-members-sofia-s-year-of-latte-art` | 0 | 0 | 0 | — |
| `/blog/comments/d17wmrh28f` | 200 → `/blog/article/cold-brew-season-is-coming-a-recipe-and-a-challenge` | 0 | 0 | 0 | — |
| `/blog/comments/oxqtvedikw` | 200 → `/blog/article/cold-brew-season-is-coming-a-recipe-and-a-challenge` | 0 | 0 | 0 | — |
| `/blog/comments/vcygpal7fo` | 200 → `/blog/article/meet-the-members-sofia-s-year-of-latte-art` | 0 | 0 | 0 | — |
| `/blog/comments/vnabbjzbf0` | 200 → `/blog/article/cold-brew-season-is-coming-a-recipe-and-a-challenge` | 0 | 0 | 0 | — |
| `/blog/comments/ykvm81z01y` | 200 → `/blog/article/meet-the-members-sofia-s-year-of-latte-art` | 0 | 0 | 0 | — |
| `/discover` | 200 | 0 | 0 | 0 | — |
| `/files` | 200 | 0 | 0 | 0 | — |
| `/forum` | 200 | 0 | 0 | 0 | — |
| `/forum/announcements` | 200 | 0 | 0 | 0 | — |
| `/forum/comments/16ezg46586` | 200 → `/forum/topics/38-pov-the-bag-is-empty-and-it-s-monday` | 0 | 0 | 0 | — |
| `/forum/comments/ayx0i785ws` | 200 → `/forum/topics/31-iced-filter-coffee-vs-cold-brew-i-tested-both` | 0 | 0 | 0 | — |
| `/forum/comments/bwbry4d6ic` | 200 → `/forum/topics/32-spotkanie-w-warszawie-kto-wpada` | 0 | 0 | 0 | — |
| `/forum/comments/c66go1yoem` | 200 → `/forum/topics/38-pov-the-bag-is-empty-and-it-s-monday` | 0 | 0 | 0 | — |
| `/forum/comments/cng1rsfa29` | 200 → `/forum/topics/30-next-meetup-what-should-we-taste` | 0 | 0 | 0 | — |
| `/forum/comments/csbzct0wc5` | 200 → `/forum/topics/32-spotkanie-w-warszawie-kto-wpada` | 0 | 0 | 0 | — |
| `/forum/comments/dm3zn63egu` | 200 → `/forum/topics/34-what-are-you-drinking-this-week` | 0 | 0 | 0 | — |
| `/forum/comments/ech9xlvfa6` | 200 → `/forum/topics/35-the-most-beautiful-cafe-you-ve-been-to` | 0 | 0 | 0 | — |
| `/forum/comments/fbt26gzvi9` | 200 → `/forum/topics/34-what-are-you-drinking-this-week` | 0 | 0 | 0 | — |
| `/forum/comments/fc8f0ln7m2` | 200 → `/forum/topics/34-what-are-you-drinking-this-week` | 0 | 0 | 0 | — |
| `/forum/comments/h1ovwphysy` | 200 → `/forum/topics/35-the-most-beautiful-cafe-you-ve-been-to` | 0 | 0 | 0 | — |
| `/forum/comments/h4z6to5gp9` | 200 → `/forum/topics/38-pov-the-bag-is-empty-and-it-s-monday` | 0 | 0 | 0 | — |
| `/forum/comments/h6m7shm9ti` | 200 → `/forum/topics/30-next-meetup-what-should-we-taste` | 0 | 0 | 0 | — |
| `/forum/comments/hj6rkc53ek` | 200 → `/forum/topics/31-iced-filter-coffee-vs-cold-brew-i-tested-both` | 0 | 0 | 0 | — |
| `/forum/comments/iucj2idrhc` | 200 → `/forum/topics/31-iced-filter-coffee-vs-cold-brew-i-tested-both` | 0 | 0 | 0 | — |
| `/forum/comments/m7z7m5v98c` | 200 → `/forum/topics/33-cold-brew-help-pls` | 0 | 0 | 0 | — |
| `/forum/comments/minvzjyqpm` | 200 → `/forum/topics/34-what-are-you-drinking-this-week` | 0 | 0 | 0 | — |
| `/forum/comments/ncabvtql8m` | 200 → `/forum/topics/38-pov-the-bag-is-empty-and-it-s-monday` | 0 | 0 | 0 | — |
| `/forum/comments/onrwpda7x8` | 200 → `/forum/topics/37-a-grinder-for-the-home-office-does-quiet-matter` | 0 | 0 | 0 | — |
| `/forum/comments/p0r232qwjk` | 200 → `/forum/topics/33-cold-brew-help-pls` | 0 | 0 | 0 | — |
| `/forum/comments/rns2yxwuhk` | 200 → `/forum/topics/35-the-most-beautiful-cafe-you-ve-been-to` | 0 | 0 | 0 | — |
| `/forum/comments/srtokcxfgz` | 200 → `/forum/topics/37-a-grinder-for-the-home-office-does-quiet-matter` | 0 | 0 | 0 | — |
| `/forum/comments/t45z00b6pp` | 200 → `/forum/topics/31-iced-filter-coffee-vs-cold-brew-i-tested-both` | 0 | 0 | 0 | — |
| `/forum/comments/u7y6o743g1` | 200 → `/forum/topics/32-spotkanie-w-warszawie-kto-wpada` | 0 | 0 | 0 | — |
| `/forum/comments/uiwl2htwqd` | 200 → `/forum/topics/30-next-meetup-what-should-we-taste` | 0 | 0 | 0 | — |
| `/forum/comments/urckys7smv` | 200 → `/forum/topics/37-a-grinder-for-the-home-office-does-quiet-matter` | 0 | 0 | 0 | — |
| `/forum/comments/vq16tm0neq` | 200 → `/forum/topics/35-the-most-beautiful-cafe-you-ve-been-to` | 0 | 0 | 0 | — |
| `/forum/comments/vwngjap1k2` | 200 → `/forum/topics/31-iced-filter-coffee-vs-cold-brew-i-tested-both` | 0 | 0 | 0 | — |
| `/forum/comments/w39dwcv16v` | 200 → `/forum/topics/35-the-most-beautiful-cafe-you-ve-been-to` | 0 | 0 | 0 | — |
| `/forum/comments/wzlac1cm0k` | 200 → `/forum/topics/35-the-most-beautiful-cafe-you-ve-been-to` | 0 | 0 | 0 | — |
| `/forum/comments/xchb9oxhah` | 200 → `/forum/topics/33-cold-brew-help-pls` | 0 | 0 | 0 | — |
| `/forum/comments/zl7zcth3q9` | 200 → `/forum/topics/31-iced-filter-coffee-vs-cold-brew-i-tested-both` | 0 | 0 | 0 | — |
| `/forum/comments/zy23nc5evp` | 200 → `/forum/topics/34-what-are-you-drinking-this-week` | 0 | 0 | 0 | — |
| `/forum/create/topic` | 200 | 0 | 0 | 0 | — |
| `/forum/grinders` | 200 | 0 | 0 | 0 | — |
| `/forum/me/pending` | 200 | 0 | 0 | 0 | — |
| `/forum/off-topic` | 200 | 0 | 0 | 0 | — |
| `/forum/topics/24-meetup-recap-our-first-community-coffee-morning` | 200 | 0 | 0 | 0 | — |
| `/forum/topics/37-a-grinder-for-the-home-office-does-quiet-matter` | 200 | 0 | 0 | 0 | — |
| `/forum/topics/38-pov-the-bag-is-empty-and-it-s-monday` | 200 | 0 | 0 | 0 | — |
| `/forum/topics/39-espresso-machines-80-off-limited-stock` | 200 | 0 | 0 | 0 | — |
| `/forum/topics/39/edit` | 200 | 0 | 0 | 0 | — |
| `/login` | 200 | 0 | 0 | 0 | — |
| `/login/reset-password` | 200 → `/login` | 0 | 0 | 0 | — |
| `/login/verify-email` | 200 | 0 | 0 | 0 | — |
| `/modcp` | 200 → `/modcp/reports` | 0 | 0 | 0 | — |
| `/modcp/approvals` | 200 | 0 | 0 | 0 | — |
| `/modcp/approvals/23` | 200 | 0 | 0 | 0 | — |
| `/modcp/reports` | 200 | 0 | 0 | 0 | — |
| `/modcp/reports/2` | 200 | 0 | 0 | 0 | — |
| `/modcp/warnings` | 200 | 0 | 0 | 0 | — |
| `/privacy` | 200 | 0 | 0 | 0 | — |
| `/register` | 200 | 0 | 0 | 0 | — |
| `/search` | 200 | 0 | 0 | 0 | — |
| `/settings` | 200 | 0 | 0 | 0 | — |
| `/settings/ai` | 200 | 0 | 0 | 0 | — |
| `/settings/devices` | 200 | 0 | 0 | 0 | — |
| `/settings/memberships` | 200 | 0 | 0 | 0 | — |
| `/settings/notifications` | 200 | 0 | 0 | 0 | — |
| `/settings/privacy` | 200 | 0 | 0 | 0 | — |
| `/settings/security` | 200 | 0 | 0 | 0 | — |
| `/settings/sso` | 200 | 0 | 0 | 0 | — |
| `/settings/standing` | 200 | 0 | 0 | 0 | — |
| `/terms` | 200 | 0 | 0 | 0 | — |
| `/users/DemoAdmin` | 200 | 0 | 0 | 0 | — |
| `/users/Jonas-Berg` | 200 | 0 | 0 | 0 | — |
| `/users/Nadia-Haddad` | 200 | 0 | 0 | 0 | — |

<details>
<summary>Archiwum wcześniejszych przebiegów, w tym skan 1265 plików TSX i pierwotne ograniczenia</summary>

Poniżej zachowaliśmy wcześniejsze wyniki do porównań. Nowsze wyniki w tabeli powyżej mają pierwszeństwo.

Skan drzewa składniowego objął 1265 plików TSX i 18 839 elementów JSX w rdzeniu, wtyczkach, aplikacji demo i generatorze. Wyłączono testy i kod wygenerowany. Skan wskazał 110 miejsc do oceny, m.in. pola bez jawnej nazwy i kontrolki z wyłączonym domyślnym obrysem fokusu. Komponenty przekazujące właściwości, pola ukryte i fokus rysowany przez rodzica wymagają sprawdzenia w DOM.

Testy przeglądarkowe uruchomiono w Chrome przez Playwright 1.56.1, z angielskimi komunikatami i ograniczeniem animacji. W lokalnym środowisku testowym użyto sesji gościa, sesji zwykłego interfejsu i sesji panelu administratora. Dwie sesje zalogowane należały do tego samego pierwszego użytkownika demo. Dostęp kont o różnych uprawnieniach jest oddzielnym scenariuszem.

## Powtarzalne porównanie dwóch przebiegów

[Przed rozszerzeniem PR](https://github.com/aXenDeveloper/vitnode/actions/runs/52504316740) · [Po pierwszej serii poprawek](https://github.com/aXenDeveloper/vitnode/actions/runs/52505706118) · [Dodatkowa kontrola](https://github.com/aXenDeveloper/vitnode/actions/runs/52507195457)

Pierwszy przebieg używał wersji `3038eb4`. Kolejny używał wersji `cb0fbb0` przed formatowaniem włączonym do `743687e`. Dodatkowa kontrola dotyczyła zmian z `a539809`, które trafiły do `58e0832`. Podstawowe porównanie obejmuje 69 par trasa × szerokość dla 36 różnych adresów. Wliczono bezpośrednią odpowiedź HTTP 200 na tej samej ścieżce, obecność przycisków oraz ukończenie obu skanów axe-core 4.10.3. Wykluczono przekierowania i widoki bez przycisków podczas pomiaru. Przebiegi deweloperskie mogą różnić się treścią, momentem wczytania i stanem sesji.

| Reguła axe | Przed | Po pierwszej serii |
| --- | ---: | ---: |
| Kontrast tekstu | 369 | 10 |
| Nazwa dostępna przełącznika, pola wyboru lub opcji | 20 | 0 |
| Dostęp do przewijanego obszaru z klawiatury | 2 | 2 |
| **Suma wystąpień** | **391** | **12** |

Liczby dotyczą węzłów zgłoszonych przez reguły z grup WCAG 2.0 i 2.1 A/AA. Pojedynczy komponent może wystąpić wielokrotnie. Powtarzalny przykład to nazwa użytkownika w każdym wierszu listy. Wynik nie określa procentowej zgodności aplikacji z WCAG.

## Próby interakcji

- Na ekranie o szerokości 320 px wyczyszczenie frazy w palecie pozostawiło fokus w polu, a Escape zamknął paletę.
- Przy wymuszonym kierunku RTL i preferencji ciemnego motywu wykonano próby z ośmioma naciśnięciami Tab na dziesięciu ścieżkach. Dziewięć pozostało na wybranym ekranie, jedna otworzyła logowanie administratora. Na dziewięciu docelowych ekranach nie wykryto nadmiarowej szerokości dokumentu, powielonych identyfikatorów badanych pól ani zagnieżdżonych przycisków, linków lub formularzy w badanych parach. Próba nie ocenia logicznej kolejności fokusu ani jakości tłumaczenia.
- Skan nie obejmuje wszystkich konfiguracji wtyczek, przejść po zapisie, urządzeń fizycznych i czytników ekranu. Błędy hydratacji oraz przeładowania modułów na serwerze deweloperskim ograniczają wiarygodność części pomiarów.

## Podstawowy przebieg według adresu

Poniżej podano kod HTTP i ewentualny adres docelowy, a potem liczbę wystąpień przed i po. Kreska oznacza brak pomiaru, który można wliczyć do porównania. Ostatnia kolumna podaje różnicę między szerokością przewijaną a dostępną w dokumencie po pierwszej serii zmian w pikselach CSS. Wewnętrzny przewijany panel może nadal być szerszy niż jego kontener.

| Trasa | HTTP i cel | 1366 px | 320 px | Nadmiar 1366 / 320 / 390 |
| --- | --- | ---: | ---: | --- |
| <code>/</code> | 200 /forum | – → – | – → – | 0 / 0 / 0 |
| <code>/admin</code> | 200  | – → 0 | – → 0 | 0 / 0 / 0 |
| <code>/admin/core</code> | 200 /admin | – → – | – → – | 0 / 0 / 0 |
| <code>/admin/core/ai</code> | 200 /admin | – → – | – → – | 0 / 0 / 0 |
| <code>/admin/core/ai/actions</code> | 200  | 0 → 0 | 0 → 0 | 0 / 0 / 0 |
| <code>/admin/core/content/tags</code> | 200 /admin | 0 → – | – → – | 0 / 0 / 0 |
| <code>/admin/core/debug</code> | 200 /admin | – → – | – → – | 0 / 0 / 0 |
| <code>/admin/core/debug/ai</code> | 200 /admin | 0 → – | 0 → – | 0 / 0 / 0 |
| <code>/admin/core/debug/cache</code> | 200  | – → 0 | – → 0 | 0 / 0 / 0 |
| <code>/admin/core/debug/cron</code> | 200 /admin | 0 → – | 0 → – | 0 / 0 / 0 |
| <code>/admin/core/debug/deletions</code> | 200 /admin | 0 → – | 0 → – | 0 / 0 / 0 |
| <code>/admin/core/debug/logs</code> | 200 /admin | 0 → – | 0 → – | 0 / 0 / 0 |
| <code>/admin/core/debug/plugins</code> | 200 /admin | 0 → – | 0 → – | 0 / 0 / 0 |
| <code>/admin/core/debug/queue</code> | 200 /admin | 0 → – | 0 → – | 0 / 0 / 0 |
| <code>/admin/core/debug/search</code> | 200 /admin | 0 → – | 0 → – | 0 / 0 / 0 |
| <code>/admin/core/debug/services</code> | 200 /admin | 0 → – | 0 → – | 0 / 0 / 0 |
| <code>/admin/core/debug/vitnode</code> | 200 /admin | 0 → – | 0 → – | 0 / 0 / 0 |
| <code>/admin/core/moderation/report-reasons</code> | 200 /admin | 0 → – | 0 → – | 0 / 0 / 0 |
| <code>/admin/core/moderation/warnings</code> | 200 /admin | 0 → – | 0 → – | 0 / 0 / 0 |
| <code>/admin/core/moderation/warnings/actions</code> | 200  | – → 0 | – → 1 | 0 / 0 / 0 |
| <code>/admin/core/moderation/word-filter</code> | 200 /admin | 0 → – | 0 → – | 0 / 0 / 0 |
| <code>/admin/core/staff/admins</code> | 200 /admin | 1 → – | 1 → – | 0 / 0 / 0 |
| <code>/admin/core/staff/admins/create</code> | 200  | 0 → 0 | 1 → 1 | 0 / 0 / 0 |
| <code>/admin/core/staff/admins/logs</code> | 200  | – → 0 | – → 0 | 0 / 0 / 0 |
| <code>/admin/core/staff/moderators</code> | 200 /admin | 2 → – | 2 → – | 0 / 0 / 0 |
| <code>/admin/core/staff/moderators/create</code> | 200  | 0 → 0 | 1 → 1 | 0 / 0 / 0 |
| <code>/admin/core/staff/moderators/logs</code> | 200  | 25 → 0 | 25 → 0 | 0 / 0 / 0 |
| <code>/admin/core/system/files</code> | 200 /admin | 10 → – | 0 → – | 0 / 0 / 0 |
| <code>/admin/core/system/general</code> | 200 /admin | 4 → – | 0 → – | 0 / 0 / 0 |
| <code>/admin/core/system/legal</code> | 200 /admin | 0 → – | 0 → – | 0 / 0 / 0 |
| <code>/admin/core/system/legal/privacy</code> | 200  | 0 → 0 | 0 → 0 | 0 / 0 / – |
| <code>/admin/core/system/navigation</code> | 200 /admin | – → – | – → – | 0 / 0 / 0 |
| <code>/admin/core/system/plugins</code> | 200 /admin | – → – | – → – | 0 / 0 / 0 |
| <code>/admin/core/users</code> | 200 /admin | – → – | – → – | 0 / 0 / 0 |
| <code>/admin/core/users/notifications</code> | 200 /admin | – → – | – → – | 0 / 0 / 0 |
| <code>/admin/core/users/profile-fields</code> | 200 /admin | – → – | – → – | 0 / 0 / 0 |
| <code>/admin/core/users/reactions</code> | 200 /admin | – → – | – → – | 0 / 0 / 0 |
| <code>/admin/core/users/roles</code> | 200 /admin | – → – | – → – | 0 / 0 / 0 |
| <code>/admin/core/users/roles/promotions</code> | 200  | 0 → 0 | 0 → 0 | 0 / 0 / 0 |
| <code>/admin/core/users/roles/temporary</code> | 200  | 0 → 0 | 0 → 0 | 0 / 0 / 0 |
| <code>/blog</code> | 200  | – → 1 | – → 1 | 0 / 0 / 0 |
| <code>/blog/article/cold-brew-season-is-coming-a-recipe-and-a-challenge</code> | 200  | 5 → 0 | 5 → 0 | 0 / 0 / 0 |
| <code>/blog/category/community</code> | 200  | 5 → 0 | 3 → 0 | 0 / 0 / 0 |
| <code>/discover</code> | 200  | 43 → 0 | – → 0 | 0 / 0 / 0 |
| <code>/files</code> | 200  | 0 → 0 | 0 → 0 | 0 / 0 / 0 |
| <code>/forum</code> | 200  | 8 → 0 | 8 → 0 | 0 / 0 / 0 |
| <code>/forum/announcements</code> | 200  | 10 → 1 | 10 → 1 | 0 / 0 / 0 |
| <code>/forum/create/topic</code> | 200  | 0 → 0 | 0 → – | 0 / – / 0 |
| <code>/forum/me/pending</code> | 200  | 0 → 0 | 0 → 0 | 0 / 0 / 0 |
| <code>/forum/off-topic</code> | 200  | 3 → 0 | 3 → 0 | 0 / 0 / 0 |
| <code>/forum/topics/24-meetup-recap-our-first-community-coffee-morning</code> | 200  | 12 → 2 | 12 → 2 | 0 / 0 / 0 |
| <code>/forum/topics/39-espresso-machines-80-off-limited-stock</code> | 200  | 4 → 0 | 4 → 0 | 0 / 0 / 0 |
| <code>/login</code> | 200  | 1 → 0 | 1 → 0 | 0 / 0 / 0 |
| <code>/login/reset-password</code> | 200 /login | – → – | – → – | 0 / 0 / 0 |
| <code>/login/verify-email</code> | 200  | 1 → 1 | 1 → 1 | 0 / 0 / 0 |
| <code>/modcp</code> | 200 /modcp/reports | – → – | – → – | 0 / 0 / 0 |
| <code>/modcp/approvals</code> | 200  | 2 → 0 | 2 → 0 | 0 / 0 / 0 |
| <code>/modcp/reports</code> | 200  | 0 → 0 | 0 → 0 | 0 / 0 / 0 |
| <code>/modcp/warnings</code> | 200  | 3 → 0 | 3 → – | 0 / – / – |
| <code>/privacy</code> | 404  | – → – | – → – | 0 / 0 / 0 |
| <code>/register</code> | 200  | 1 → 0 | 1 → 0 | 0 / 0 / 0 |
| <code>/search</code> | 200  | 53 → 0 | 43 → 0 | 0 / 0 / 0 |
| <code>/settings</code> | 200  | 5 → 1 | 3 → 1 | 0 / 0 / – |
| <code>/settings/ai</code> | 200  | 0 → 0 | 0 → 0 | 0 / 0 / 0 |
| <code>/settings/devices</code> | 200  | 0 → 0 | 0 → 0 | 0 / 0 / 0 |
| <code>/settings/memberships</code> | 200  | 0 → 0 | 0 → 0 | 0 / 0 / 0 |
| <code>/settings/notifications</code> | 200  | 4 → 0 | 4 → 0 | 0 / 0 / 0 |
| <code>/settings/privacy</code> | 200  | 0 → 0 | 0 → 0 | 0 / 0 / 0 |
| <code>/settings/security</code> | 200  | 0 → 0 | 0 → 0 | 0 / 0 / 0 |
| <code>/settings/sso</code> | 200  | 0 → 0 | 0 → 0 | 0 / 0 / 0 |
| <code>/settings/standing</code> | 200  | 0 → 0 | 0 → 0 | 0 / 0 / 0 |
| <code>/terms</code> | 404  | – → – | – → – | 0 / 0 / 0 |
| <code>/users/DemoAdmin</code> | 200  | 18 → 0 | 18 → 0 | 0 / 0 / 0 |
| <code>/users/Jonas-Berg</code> | 200  | 22 → 0 | 21 → 0 | 0 / 0 / 0 |

## Dodatkowy przebieg panelu administratora

Logowanie przez formularz otworzyło listę użytkowników. Do kontroli HTML z serwera skopiowano stan sesji w obrębie testowej przeglądarki. Zablokowano zewnętrzne skrypty strony, pozostawiając załadowane style. Narzędzie axe uruchamiano oddzielnie. Taki pomiar pokazuje stan przed pełnym uruchomieniem JavaScriptu. Nie sprawdza działania przycisków po hydratacji.

Wszystkie 38 wybranych tras administratora zwróciło 200 pod oczekiwanym adresem. Sprawdzono szerokość dokumentu dla 320, 390 i 1366 px, a reguły dostępności dla 320 i 1366 px. Dla każdej szerokości nadmiarowa szerokość dokumentu wyniosła 0 px. Sprawdzony osobno układ wiersza tabeli ujawnił jednak problem z łamaniem adresów e-mail.

| Trasa | HTTP | 1366 px przed ostatnią korektą | 320 px przed ostatnią korektą |
| --- | ---: | --- | --- |
| /admin/core | 200 | 0 | 0 |
| /admin/core/ai | 200 | link-in-text-block × 1 | link-in-text-block × 1 |
| /admin/core/ai/actions | 200 | 0 | 0 |
| /admin/core/content/tags | 200 | 0 | 0 |
| /admin/core/debug | 200 | 0 | 0 |
| /admin/core/debug/ai | 200 | 0 | 0 |
| /admin/core/debug/cache | 200 | 0 | 0 |
| /admin/core/debug/cron | 200 | 0 | 0 |
| /admin/core/debug/deletions | 200 | 0 | 0 |
| /admin/core/debug/logs | 200 | 0 | 0 |
| /admin/core/debug/plugins | 200 | 0 | 0 |
| /admin/core/debug/queue | 200 | 0 | 0 |
| /admin/core/debug/search | 200 | 0 | 0 |
| /admin/core/debug/services | 200 | 0 | 0 |
| /admin/core/debug/vitnode | 200 | 0 | 0 |
| /admin/core/moderation/report-reasons | 200 | 0 | 0 |
| /admin/core/moderation/warnings | 200 | 0 | 0 |
| /admin/core/moderation/warnings/actions | 200 | 0 | scrollable-region-focusable × 1 |
| /admin/core/moderation/word-filter | 200 | 0 | 0 |
| /admin/core/staff/admins | 200 | 0 | 0 |
| /admin/core/staff/admins/create | 200 | 0 | scrollable-region-focusable × 1 |
| /admin/core/staff/admins/logs | 200 | 0 | 0 |
| /admin/core/staff/moderators | 200 | 0 | 0 |
| /admin/core/staff/moderators/create | 200 | 0 | scrollable-region-focusable × 1 |
| /admin/core/staff/moderators/logs | 200 | 0 | 0 |
| /admin/core/system/files | 200 | 0 | 0 |
| /admin/core/system/general | 200 | aria-toggle-field-name × 4 | aria-toggle-field-name × 4 |
| /admin/core/system/legal | 200 | 0 | 0 |
| /admin/core/system/legal/privacy | 200 | 0 | 0 |
| /admin/core/system/navigation | 200 | aria-toggle-field-name × 1, color-contrast × 4 | aria-toggle-field-name × 1, color-contrast × 3 |
| /admin/core/system/plugins | 200 | 0 | 0 |
| /admin/core/users | 200 | 0 | 0 |
| /admin/core/users/notifications | 200 | 0 | 0 |
| /admin/core/users/profile-fields | 200 | 0 | 0 |
| /admin/core/users/reactions | 200 | 0 | 0 |
| /admin/core/users/roles | 200 | 0 | 0 |
| /admin/core/users/roles/promotions | 200 | 0 | 0 |
| /admin/core/users/roles/temporary | 200 | 0 | 0 |

## Weryfikacja ostatnich korekt

[Pełne CI](https://github.com/aXenDeveloper/vitnode/actions/runs/52508487303) · [React Doctor](https://github.com/aXenDeveloper/vitnode/actions/runs/52508487184) · [Kontrola kontrastu po korekcie](https://github.com/aXenDeveloper/vitnode/actions/runs/52508311010) · [Ponowna kontrola siedmiu tras AdminCP](https://github.com/aXenDeveloper/vitnode/actions/runs/52509013371)

Wersja `e962b76` przeszła build, lint i kontrolę typów. Testy zakończyły się wynikiem 14 053 zaliczonych, 4 pominięte. React Doctor nie zgłosił nowych błędów ani ostrzeżeń względem `canary`. Skan kodu po zmianach obejmuje ten sam zakres plików. Ogólna ocena repozytorium i liczba nowych uwag w tej zmianie są odrębnymi miarami.

W całym rozszerzonym przeglądzie zbadano 74 adresy demo. Dla 69 udało się zebrać pomiary na docelowej stronie, w tym 38 w panelu administratora. Adresy `/`, `/modcp` i `/login/reset-password` prowadziły na inne ekrany, a `/terms` i `/privacy` zwróciły 404 na tej instalacji. Te pięć adresów nie wchodzi do liczby docelowych stron. Pomiar szerokości dokumentu nie wykazał poziomego przepełnienia w uwzględnionych próbach. Szersze tabele nadal przewija się wewnątrz strony.

W ostatniej serii poprawiono etykiety czterech opcji obrazu do udostępniania i przełącznika otwierania łącza w nowej karcie. W podglądzie nawigacji usunięto przygaszanie pozostałych pozycji. Łącze w opisie kosztu AI jest stale podkreślone, a kolumna e-mail ma minimalną szerokość. Kolor nazw ról uwzględnia teraz także półprzezroczyste wartości źródłowe. Ponowne badanie wątku forum przy 320 i 1366 px nie wykryło wcześniejszego problemu z kontrastem. Nie udało się ponownie zmierzyć każdej strony po tej ostatniej zmianie.

W dodatkowym przebiegu na świeżej instalacji zbadano HTML siedmiu stron AdminCP przed uruchomieniem interakcji. Dla ustawień ogólnych, nawigacji, AI oraz listy użytkowników axe nie zgłosił naruszeń badanych reguł. Przy 320 px pozostały trzy wskazania `scrollable-region-focusable` na ekranach dodawania administratora, dodawania moderatora i akcji progów ostrzeżeń. Przy 1366 px nie było tych wskazań. W próbie po uruchomieniu skryptów sesja wracała do logowania lub ekran był w trakcie ładowania. Dostęp klawiaturą w tych trzech miejscach wymaga potwierdzenia na stabilnej sesji.

W przebiegach deweloperskich Chrome zgłaszał też niezgodność HTML serwera z pierwszym renderem klienta m.in. dla profilu, ustawień, moderacji i wątku. Występowały przeładowania modułów oraz przekierowania sesji. Ich przyczyny nie zostały potwierdzone. Powyższe liczby nie są wynikiem pełnego audytu WCAG ani testu wszystkich możliwych stanów po zalogowaniu.

</details>

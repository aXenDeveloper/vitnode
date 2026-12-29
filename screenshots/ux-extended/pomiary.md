# VitNode · zakres pomiarów

[Galeria](./README.md) · [Warsztat](./warsztat.md) · [PR #1085](https://github.com/aXenDeveloper/vitnode/pull/1085)

## Co zbadano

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

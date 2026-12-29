# VitNode · ćwiczenia z przeglądu UX

[PR #1085](https://github.com/aXenDeveloper/vitnode/pull/1085) · [Galeria](./README.md) · [Poprzednie porównanie ekranów publicznych](../ux-comparison/README.md)

## Warsztat na 45 minut

Prowadź pokaz na lokalnym demo. W pierwszych pięciu minutach poproś zespół o wskazanie sytuacji, w której użytkownik mógłby pomylić dwie akcje. Z dwunastu ćwiczeń wybierz dwa po dziesięć minut, następnie poświęć dziesięć minut na testy i dziesięć na omówienie wyników.

### 1. Który formularz ma błąd?

Otwórz formularz i okno dialogowe z polem o tej samej nazwie. Wywołaj błąd walidacji w oknie i naciśnij Tab. Sprawdź, gdzie trafił fokus i z którym polem czytnik powiązał komunikat. Wcześniej identyfikator zależał od nazwy pola. Teraz zawiera również identyfikator formularza. W edytorze wielojęzycznym po błędzie pierwszeństwo ma edytowana treść przed przyciskami formatowania.

- Testy w repozytorium obejmują `components/ui/form.test.tsx` i `components/form/common/focus-target.test.tsx`.
- Dodatkowe zadanie polega na sprawdzeniu przełącznika przy użyciu klawisza spacji. Osoba korzystająca z czytnika powinna usłyszeć nazwę oraz stan.

### 2. Czy Enter zatwierdza to, co widzę?

Wpisz frazę w wyszukiwarce, zaczekaj na podpowiedzi i szybko zmień tekst. Naciśnij Enter przed otrzymaniem odpowiedzi. Wynik powinien dotyczyć bieżącej frazy. Gdy tytuł całkowicie zgadza się z tekstem, Tab powinien przejść do następnego elementu. Zaznacz część tekstu i powtórz próbę.

- Testy klawiatury są w `tanstack/search/header-search-completion.test.ts`.
- W edytorze forum sprawdź zatwierdzanie znaku w IME i głosowanie w ankiecie podczas edycji tematu. Akcja głosowania nie powinna wysyłać formularza tematu.

### 3. Co może zostać na ekranie po błędzie?

Porównaj chwilowy błąd odświeżenia z utratą uprawnień. Gdy żądanie powiadomień kończy się chwilowym błędem, użytkownik może zachować kontekst i powtórzyć operację. Po odpowiedzi 403 poprzednie dane powinny zniknąć. W historii zmian ponowienie dotyczy brakującej wersji. Nie pokazuj częściowego porównania.

- Uruchom testy `views/notifications/notifications-feed.test.tsx` i `views/admin/views/content/actions/history/revision-history.test.tsx`.
- Kontrolę dostępu sprawdza serwer. Ukrycie danych w interfejsie ogranicza ich dalsze wyświetlanie.

### 4. Jak zmieścić akcje i długą nazwę?

Porównaj widok plików na 320, 390 i 1366 px. Znajdź nazwę przyklejoną do kolumny akcji. Na małym ekranie miniatura znajduje się nad nazwą. Sprawdź, czy da się przeczytać rozszerzenie i wskazać właściwy przycisk. Zepsuj adres miniatury w lokalnym teście i podmień go na działający. Widok powinien pokazać nowy obraz.

- Test zmiany adresu miniatury znajduje się w `components/files/file-preview.test.tsx`.
- Po zmianie orientacji powtórz ćwiczenie z powiększeniem 200% i sprawdź ostatni wiersz ponad dolną nawigacją.

### 5. Co się zmienia bez myszy?

Otwórz reakcje za pomocą klawiatury. Przejdź do kolejnego wiersza, sprawdź niepełny ostatni rząd, zmień kierunek pisma na RTL i porównaj strzałki poziome. Otwórz listę reagujących. Wróć do komentarza, zacznij odpowiedź i anuluj ją. Sprawdź, gdzie widać fokus.

- Reguły przechodzenia pomiędzy rzędami sprawdza `tanstack/reactions/picker-navigation.test.ts`.
- Porównaj czytelność nazw użytkowników na jasnej i ciemnej powierzchni. Kolor roli nadal wyróżnia nazwę, a jasność zależy od motywu.

### 6. Co się dzieje, zanim aplikacja zacznie reagować?

W Chrome otwórz profil lub ustawienia na lokalnym demo. W panelu Rendering ustaw `prefers-reduced-motion: reduce`, wyczyść konsolę i odśwież stronę. Porównaj stan przycisku obserwowania w odpowiedzi serwera i po włączeniu obsługi zdarzeń. Zmień preferencję systemową bez przeładowywania strony.

W wersji wyjściowej React zgłaszał błąd #418 na 9 z 18 badanych adresów. Serwer nie zna ustawienia systemowego użytkownika. Jeśli przeglądarka już przy pierwszym renderowaniu zwróci inną strukturę, React może odtworzyć fragment strony. Wspólny hook w VitNode zapewnia tę samą wartość początkową po obu stronach. Następnie odczytuje preferencję przeglądarki i reaguje na zmiany.

- W teście `components/ui/reduced-motion-hydration.test.tsx` poszukaj porównania referencji do elementu przed i po hydratacji. Dlaczego porównanie samego tekstu mogłoby przeoczyć problem?
- Wskaż trzy miejsca korzystające z tego rozwiązania. Są to animowana wartość, przycisk obserwowania i pasek o nieznanym czasie trwania.

### 7. Jak sprawdzić poprawkę, której prawie nie widać?

Otwórz [porównanie ekranów dokumentów](./README.md#dokumenty-w-admincp). W obu wersjach widać procent, opis i znak zapytania. Poproś uczestników, aby ocenili na podstawie obrazu, czy przycisk pomocy i wskaźnik postępu mają odrębne nazwy i role. Następnie sprawdź drzewo dostępności.

1. Na instalacji z opublikowanym regulaminem przejdź do panelu dokumentów. Ustaw szerokość 320 px.
2. Przejdź do przycisku pomocy klawiszem Tab. Naciśnij Enter, a następnie Escape. Sprawdź widoczność objaśnienia i miejsce powrotu fokusu.
3. Znajdź w DOM element o roli `progressbar`. Znak zapytania powinien znajdować się poza nim. Opis powinien wskazywać, czego dotyczy wartość i pomoc. Powtórz ćwiczenie dla polityki prywatności.
4. Porównaj testy z `views/admin/views/core/system/legal/legal-editor.test.tsx` z wynikami axe. Zastanów się, jak przygotowanie pustej bazy wpłynęłoby na ten test.

### 8. Czy widzisz, w jakim miejscu jesteś?

Porównaj początek ścieżki nawigacji z jej końcem w panelu dokumentów. Przy wąskim ekranie sprawdź, czy widać bieżącą stronę, czy można odczytać nazwy rodziców i w jakiej kolejności przechodzi przez nie Tab. Zmień `dir` na `rtl` i powtórz próbę. Odróżnij zmianę położenia listy od zmiany kolejności jej elementów.

### 9. Kiedy kolor przechodzi test, a potem go oblewa?

Na forum otwórz temat w zwykły sposób. Wybierz komentarz z akcją oznaczenia rozwiązania i skopiuj jego bezpośredni adres. Otwórz adres w nowej karcie. Sprawdź kolor tekstu i rzeczywiste tło przycisku w obu stanach. Porównaj to ze wzmianką w treści komentarza.

W jednym z widoków tekst na zielonym przycisku miał kontrast 4,12∶1, a niebieski tekst na podbarwionym tle 4,28∶1. Tło wiersza wpływa na ostateczny kolor półprzezroczystej powierzchni. Zespół może dołączyć taki przypadek do testu komponentu i scenariusza przejścia po odnośniku.

### 10. Czego nie wykrywa zrzut ekranu?

W menu administratora „System” jest nazwą grupy. Kliknięcie tej nazwy w ścieżce nawigacji kończyło się odpowiedzią 404. Na tym samym poziomie „Users” może prowadzić do listy użytkowników. Poproś zespół o wskazanie danych, które pozwalają odróżnić te przypadki.

- Wybierz rolę mającą dostęp do podstrony, której nie przyznano dostępu do strony indeksowej. Sprawdź dostępne odnośniki i porównaj je z menu.
- W pliku `views/admin/layouts/breadcrumb/resolve-breadcrumb.test.ts` porównaj przypadek grupy z przypadkiem działającej strony indeksowej. W teście przeglądarkowym weryfikuj też odpowiedź HTTP po przejściu po linku.

### 11. Czy jedna sekunda ma znaczenie?

Pokaż przykład z panelu diagnostyki. Serwer zapisał „Job ran 51 seconds ago”, a w chwili pierwszego renderowania w przeglądarce minęły już 52 sekundy. Każdy z tych tekstów był poprawny w momencie obliczenia. React zgłosił błąd hydratacji, bo oczekiwał zgodności obu wyników.

1. Poproś uczestników o zaproponowanie testu. Pojedyncze odświeżenie może ominąć granicę sekundy. W [badaniu przed zmianą](https://github.com/aXenDeveloper/vitnode/actions/runs/52514033766) różnicę wykryliśmy w dwóch z ośmiu dodatkowych prób.
2. Porównaj znaczniki czasu w HTML oraz po uruchomieniu JavaScript. Podczas hydratacji aplikacja korzysta z czasu zapisanego z danymi zapytania. Po niej odlicza czas na bieżąco.
3. Uruchom test `views/admin/views/core/debug/health/deletion-clock.test.ts`. W tym przykładzie milisekunda dzieli wynik „29 dni” od „30 dni” i zmienia priorytet ostrzeżenia. Sprawdź spójność liczby i priorytetu.

### 12. Co może przejść automatyczny test, a nadal utrudniać pracę?

W galerii porównaj kolumnę z nazwą kolejki w obu wersjach na komputerze. Krótkie słowo „default” łamało się w środku, choć dokument nie miał poziomego przepełnienia. Sprawdź również bardzo długą nazwę i obecność paska przewijania wewnątrz tabeli. Na telefonie porównaj układ liczników z widokiem tabeli po przewinięciu.

W szczegółach członka otwórz listę nagłówków. Wcześniej nazwa była nagłówkiem drugiego poziomu i ekran nie miał nagłówka głównego. Rozpocznij edycję i wciśnij Escape. Sprawdź, czy przez cały czas potrafisz określić, czyje konto modyfikujesz. Test w `views/admin/views/core/users/detail/user-detail-content.test.tsx` obejmuje wszystkie trzy stany.

## Pytania na zakończenie

Które problemy dało się zobaczyć na zrzucie? Które ujawniły się dopiero po zmianie stanu? Które wymagają czytnika ekranu lub urządzenia dotykowego? Dla każdego przykładu zapisz warunek początkowy, czynność, oczekiwany wynik i test zapobiegający regresji.

Ścieżki testów rdzenia są podane względem `packages/vitnode/src/`. Scenariusze do samodzielnego przejścia stanowią propozycje ćwiczeń. Zakres wykonanych pomiarów opisuje galeria.

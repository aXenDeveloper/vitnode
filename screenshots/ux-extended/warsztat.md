# VitNode · ćwiczenia z przeglądu UX

[PR #1085](https://github.com/aXenDeveloper/vitnode/pull/1085) · [Galeria](./README.md) · [Poprzednie porównanie ekranów publicznych](../ux-comparison/README.md)

## Warsztat na 45 minut

Prowadź pokaz na lokalnym demo. W pierwszych pięciu minutach poproś zespół o wskazanie sytuacji, w której użytkownik mógłby pomylić dwie akcje. Wybierz dwa ćwiczenia po dziesięć minut, następnie poświęć dziesięć minut na testy i dziesięć na omówienie wyników.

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

## Pytania na zakończenie

Które problemy dało się zobaczyć na zrzucie? Które ujawniły się dopiero po zmianie stanu? Które wymagają czytnika ekranu lub urządzenia dotykowego? Dla każdego przykładu zapisz warunek początkowy, czynność, oczekiwany wynik i test zapobiegający regresji.

Ścieżki testów rdzenia są podane względem `packages/vitnode/src/`. Scenariusze do samodzielnego przejścia stanowią propozycje ćwiczeń. Zakres wykonanych pomiarów opisuje galeria.

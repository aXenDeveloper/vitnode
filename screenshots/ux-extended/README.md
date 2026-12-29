# VitNode · rozszerzony przegląd UX

[PR #1085](https://github.com/aXenDeveloper/vitnode/pull/1085) · [Scenariusz szkolenia](./warsztat.md) · [Wyniki według trasy](./pomiary.md) · [Wcześniejsza galeria](../ux-comparison/README.md)

W tej galerii znajduje się 40 zrzutów, w tym 16 par. [Pierwsza galeria](../ux-comparison/README.md) zawiera 28 zrzutów ekranów publicznych oraz 4 zrzuty kolejki. Źródłem obrazów jest Chrome z lokalnej instalacji testowej.

## Kolejka zadań w AdminCP

[PR #1084](https://github.com/aXenDeveloper/vitnode/pull/1084) · [Próba połączenia z pozostałymi zmianami](https://github.com/aXenDeveloper/vitnode/actions/runs/52517252104)

Spójrz na kolumnę „Queue”. W pierwszej wersji tabela dzieliła słowo „default” w środku, choć ekran miał 1366 px szerokości. Kolumna ma teraz minimalną szerokość, a dłuższe nazwy nadal mogą się zawijać. Na telefonie w pierwszym widoku znajdują się liczniki. Liczby zadań zależą od chwili wykonania zrzutu.

| Przed korektą szerokości | Po korekcie szerokości |
| --- | --- |
| [![Kolejka przed korektą](before-admin-core-debug-queue-1366.jpg)](before-admin-core-debug-queue-1366.jpg) | [![Kolejka po korekcie](after-admin-core-debug-queue-1366.jpg)](after-admin-core-debug-queue-1366.jpg) |
| ![Liczniki w pierwotnym układzie mobilnym](before-admin-core-debug-queue-320.jpg) | ![Liczniki po ponownym uruchomieniu](after-admin-core-debug-queue-320.jpg) |

Obie wersje zawierają już menedżer zadań. Pierwszą [uruchomiono po ręcznym połączeniu zmian w kopii testowej](https://github.com/aXenDeveloper/vitnode/actions/runs/52516301671). Kolejną zbudowano z pięciu zestawów zmian bez ręcznego rozwiązywania konfliktów.

## Dokumenty w AdminCP

Na ekranie o szerokości 320 px sprawdź, który fragment ścieżki w górnym pasku da się przeczytać po otwarciu widoku. W wersji po zmianach widać nazwę bieżącej strony. Do nadrzędnych stron można wrócić klawiaturą i przewijając listę.

Pod tytułem obowiązującego dokumentu znajduje się procent i przycisk pomocy. Wcześniej przycisk był częścią paska postępu w drzewie DOM. Teraz jest obok niego i korzysta z tego samego opisu. To dobry przykład do ćwiczenia z klawiaturą i drzewem dostępności. Wysokość paska i wartość procentowa nie wyjaśnią, dlaczego zmieniliśmy kod.

| Widok przy 320 px | Przed | Po |
| --- | --- | --- |
| Regulamin | ![Regulamin ze skróconą ścieżką](before-admin-core-system-legal-320.jpg) | ![Regulamin z widoczną nazwą bieżącej strony](after-admin-core-system-legal-320.jpg) |
| Prywatność | ![Podsumowanie wysyłek przed poprawką](before-admin-core-system-legal-privacy-320.jpg) | ![Podsumowanie wysyłek z odrębnym przyciskiem pomocy](after-admin-core-system-legal-privacy-320.jpg) |
| Progi ostrzeżeń | ![Końcówka nazwy strony poza kadrem](before-admin-core-moderation-warnings-actions-320.jpg) | ![Widoczna nazwa strony](after-admin-core-moderation-warnings-actions-320.jpg) |

[Zrzuty dokumentów przed zmianą](https://github.com/aXenDeveloper/vitnode/actions/runs/52512852937) i [zrzut progów](https://github.com/aXenDeveloper/vitnode/actions/runs/52513027294) porównujemy z [przebiegiem po poprawkach](https://github.com/aXenDeveloper/vitnode/actions/runs/52514693816). Na obu zdjęciach progów tabela ma już poprawiony układ.

### Formularze na wąskim ekranie po zmianach

| Dodawanie administratora | Dodawanie moderatora |
| --- | --- |
| ![Wybór roli lub osoby do administracji](after-admin-core-staff-admins-create-320.jpg) | ![Wybór roli lub osoby do moderacji](after-admin-core-staff-moderators-create-320.jpg) |

### Edytory dokumentów

| Edycja regulaminu | Edycja polityki prywatności |
| --- | --- |
| ![Projekt regulaminu](after-admin-core-system-legal-terms-edit-320.jpg) | ![Projekt polityki prywatności](after-admin-core-system-legal-privacy-edit-320.jpg) |

### Publiczne dokumenty z opublikowaną wersją

| Regulamin | Polityka prywatności |
| --- | --- |
| ![Nadchodząca i bieżąca wersja](after-terms-320.jpg) | ![Podsumowanie zmian](after-privacy-320.jpg) |

### Szczegóły konta w AdminCP

Na [ostatniej instalacji testowej](https://github.com/aXenDeveloper/vitnode/actions/runs/52517252104) nazwa konta stanowi główny nagłówek. W trakcie edycji pozostaje dostępna w drzewie dostępności. Adres e-mail na zrzucie należy do przykładowego konta.

![Karta użytkownika demo w AdminCP](after-admin-core-users-1-320.jpg)

## Co warto pokazać

- **Pliki**. Wąska tabela na telefonie oddzielała nazwę od miniatury. Przyciski po prawej zasłaniały część tekstu. Teraz miniatura znajduje się nad nazwą, nazwa może się zawinąć, a akcje mają dodatkowy opis identyfikujący plik.
- **Forum**. Przycisk otwierający listę reagujących jest widoczny także bez najechania kursorem. Kolory nazw zachowują odcień roli z korektą jasności dla bieżącego motywu.
- **Wyszukiwarka**. Przyjrzyj się nazwom na jasnym tle. Spróbuj szybko zmienić frazę i nacisnąć Enter oraz przejść klawiszem Tab poza pole z pełnym dopasowaniem.
- **Konto i moderacja**. Wiele zmian dotyczy nazw dostępnych dla czytników, zachowania po błędzie, usunięciu wpisu lub zmianie uprawnień. Dla tych ekranów zrzuty stanowią punkt odniesienia do ćwiczeń.
- **Logowanie**. Łącze pod formularzem wyróżnia się także podkreśleniem. Przed zmianą kontrast tekstu względem szarego tła wynosił 4,33∶1 w badanym motywie.

Wszystkie obrazy pochodzą z Chrome na odizolowanej instalacji z danymi demonstracyjnymi. Ten sam rozmiar okna nie emuluje fizycznego telefonu. Czasy, awatary i dane sesji mogą się różnić między uruchomieniami. Każdy obraz można otworzyć w pełnym rozmiarze.

## Jak czytać wersje

W poniższych tabelach kolumna „Przed” pochodzi z wersji PR po pierwszym przeglądzie siedmiu ekranów publicznych, przed rozszerzeniem zakresu. Kolumna „Po” pokazuje kolejne etapy pracy na tej samej gałęzi. Widoki plików, wyników wyszukiwania i moderacji zarejestrowano po korekcie tabel. Pozostałe pary pokazują pierwszą serię zmian. Niektóre różnice w zachowaniu mają postać zmian w drzewie dostępności i nie będą widoczne na obrazie. Wersje i wyłączenia znajdują się w [pomiarach](./pomiary.md).

## Podczas przeglądu

![Paleta wyszukiwania na wąskim ekranie](after-palette-320.jpg)

Paleta na szerokości 320 px w preferowanym ciemnym motywie. Automatyczna próba potwierdziła powrót fokusu po wyczyszczeniu frazy i zamknięcie palety klawiszem Escape. Po tym zrzucie dodatkowo zwiększono kontrast ostatniej akcji.

## Porównania

### Pliki na telefonie

| Przed | Po |
| --- | --- |
| ![Przed](before-files-390.jpg) | ![Po](after-files-390.jpg) |

### Pliki na komputerze

| Przed | Po |
| --- | --- |
| ![Przed](before-files-1366.jpg) | ![Po](after-files-1366.jpg) |

### Lista tematów i reakcje

| Przed | Po |
| --- | --- |
| ![Przed](before-forum-390.jpg) | ![Po](after-forum-390.jpg) |

### Profil i kolor roli

| Przed | Po |
| --- | --- |
| ![Przed](before-settings-390.jpg) | ![Po](after-settings-390.jpg) |

### Urządzenia

| Przed | Po |
| --- | --- |
| ![Przed](before-settings-devices-390.jpg) | ![Po](after-settings-devices-390.jpg) |

### Urządzenia na komputerze

| Przed | Po |
| --- | --- |
| ![Przed](before-settings-devices-1366.jpg) | ![Po](after-settings-devices-1366.jpg) |

### Preferencje powiadomień

| Przed | Po |
| --- | --- |
| ![Przed](before-settings-notifications-390.jpg) | ![Po](after-settings-notifications-390.jpg) |

### Kolejka moderacji

| Przed | Po |
| --- | --- |
| ![Przed](before-modcp-reports-390.jpg) | ![Po](after-modcp-reports-390.jpg) |

### Wyniki wyszukiwania

| Przed | Po |
| --- | --- |
| ![Przed](before-search-390.jpg) | ![Po](after-search-390.jpg) |

### Link do rejestracji

| Przed | Po |
| --- | --- |
| ![Przed](before-login-390.jpg) | ![Po](after-login-390.jpg) |

### Podgląd nawigacji w AdminCP

Ta para pokazuje zmianę podglądu nawigacji. Po zaznaczeniu Forum pozostałe linki zachowują czytelność. Zaznaczony element nadal ma obrys. Obie wersje pokazują HTML panelu z serwera przed uruchomieniem interakcji.

| Przed ostatnią korektą | Po ostatniej korekcie |
| --- | --- |
| ![Podgląd z przygaszonymi opcjami](before-admin-core-system-navigation-390.jpg) | ![Podgląd z obrysem aktywnej opcji](after-admin-core-system-navigation-390.jpg) |

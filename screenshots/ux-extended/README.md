# VitNode · rozszerzony przegląd UX

[PR #1085](https://github.com/aXenDeveloper/vitnode/pull/1085) · [Scenariusz szkolenia](./warsztat.md) · [Wyniki według trasy](./pomiary.md) · [Wcześniejsza galeria](../ux-comparison/README.md)

## Co warto pokazać

- **Pliki**. Wąska tabela na telefonie oddzielała nazwę od miniatury. Przyciski po prawej zasłaniały część tekstu. Teraz miniatura znajduje się nad nazwą, nazwa może się zawinąć, a akcje mają dodatkowy opis identyfikujący plik.
- **Forum**. Przycisk otwierający listę reagujących jest widoczny także bez najechania kursorem. Kolory nazw zachowują odcień roli z korektą jasności dla bieżącego motywu.
- **Wyszukiwarka**. Przyjrzyj się nazwom na jasnym tle. Spróbuj szybko zmienić frazę i nacisnąć Enter oraz przejść klawiszem Tab poza pole z pełnym dopasowaniem.
- **Konto i moderacja**. Wiele zmian dotyczy nazw dostępnych dla czytników, zachowania po błędzie, usunięciu wpisu lub zmianie uprawnień. Dla tych ekranów zrzuty stanowią punkt odniesienia do ćwiczeń.
- **Logowanie**. Łącze pod formularzem wyróżnia się także podkreśleniem. Przed zmianą kontrast tekstu względem szarego tła wynosił 4,33∶1 w badanym motywie.

Wszystkie obrazy pochodzą z Chrome na odizolowanej instalacji z danymi demonstracyjnymi. Ten sam rozmiar okna nie emuluje fizycznego telefonu. Czasy, awatary i dane sesji mogą się różnić między uruchomieniami. Każdy obraz można otworzyć w pełnym rozmiarze.

## Jak czytać wersje

Kolumna „Przed” pochodzi z wersji PR po pierwszym przeglądzie siedmiu ekranów publicznych, przed rozszerzeniem zakresu. Kolumna „Po” pokazuje kolejne etapy pracy na tej samej gałęzi. Widoki plików, wyników wyszukiwania i moderacji zarejestrowano po korekcie tabel. Pozostałe pary pokazują pierwszą serię zmian. Niektóre różnice w zachowaniu mają postać zmian w drzewie dostępności i nie będą widoczne na obrazie. Wersje i wyłączenia znajdują się w [pomiarach](./pomiary.md).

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

Dodatkowa para pokazuje ostatnią poprawkę. Po zaznaczeniu Forum pozostałe linki zachowują czytelność. Zaznaczony element nadal ma obrys. Obie wersje pokazują HTML panelu z serwera przed uruchomieniem interakcji.

| Przed ostatnią korektą | Po ostatniej korekcie |
| --- | --- |
| ![Podgląd z przygaszonymi opcjami](before-admin-core-system-navigation-390.jpg) | ![Podgląd z obrysem aktywnej opcji](after-admin-core-system-navigation-390.jpg) |

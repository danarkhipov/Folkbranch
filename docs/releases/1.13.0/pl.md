# Folkbranch 1.13.0 · 2027-01-01

Archiwum rodzinne: ładniejsze i bezpieczniejsze.

### Codzienne kopie na wybranym dysku

- **Siedem sprawdzonych dat.** Serwer raz dziennie kopiuje całe archiwum, razem ze zdjęciami, na podłączony dysk lub udział sieciowy. Każdą kopię sprawdza, zanim ją zachowa, i trzyma siedem ostatnich. Dowolną datę przywrócisz z ekranu konfiguracji albo z Ustawień.
- **Zdjęcia zajmują miejsce tylko raz.** Zdjęcie, które się nie zmieniło, jest zapisane jeden raz dla wszystkich siedmiu dat, na dowolnym dysku, także FAT32 i exFAT, gdzie duże pliki są dzielone na części.
- **Hasło, jeśli chcesz.** Włącz „Szyfruj hasłem”, a skradziony dysk będzie nie do odczytania. Zapomnianego hasła nie da się odzyskać.

### Drzewo, które możesz ukształtować i wydrukować

- W dużych drzewach osoby pozostają widoczne przy szybkim przybliżaniu i oddalaniu. Przejście do mapy zwalnia pamięć zajmowaną przez ukryte karty.
- **Wybierz, jak wygląda drzewo**, i użyj nowych ustawień do drukowania i zapisywania obrazów.
- **Zdrowie rodziny w genogramie.** Znaczniki zdrowia mają własną grupę: 15 częstych i 49 kolejnych, które znajdziesz wyszukiwaniem w dowolnym języku. Czytelnicy nigdy ich nie widzą. Plik GEDCOM je pomija, dopóki redaktor nie włączy „Uwzględnij dane zdrowotne”.

### Porządniejsze ekrany

Portrety na liście „Relacje” znów są okrągłe. Przypomnienie o pełnej kopii nie stoi już nad menu i oknami ani obok innego komunikatu, a długie komunikaty pokazują pięć wierszy, zanim zostaną ucięte. Wybory takie jak razem, rozstali się, rozwiedzeni i owdowiały oraz karty Legendy mieszczą się w jednym wierszu i przewijają się, gdy się nie mieszczą. Podpisy zdjęć zawijają się zamiast się urywać i żadne słowo nie jest dzielone. Menu ustawień i kart, kafelki zużycia, etykiety w „Informacjach” i lista osób na zdjęciu pokazują imiona i etykiety w całości w każdym języku. Przyciski wyglądające jak linki są podkreślone tylko wtedy, gdy najedziesz na nie wskaźnikiem.

Podpowiedzi na genogramie pojawiają się obok właściwej osoby. Duże drzewa można zapisać w pliku PDF w formacie A3 z tłem w kropki.

### Aktualizacja

- Uruchom instalator ponownie albo wykonaj `docker compose pull && docker compose up -d` w dotychczasowym katalogu Compose. Zachowaj ten sam wolumen danych.
- W usłudze Railway korzystającej z gotowego obrazu użyj przycisku aktualizacji obrazu w ustawieniach usługi. Jeśli Railway lub Render buduje aplikację z twojego repozytorium, najpierw zaktualizuj swoją kopię.
- Możesz zaktualizować bezpośrednio z wersji od 0.1.0 do 1.12.0.
- Codzienne kopie są wyłączone, dopóki właściciel ich nie skonfiguruje. Ustaw `FOLKBRANCH_BACKUP_ROOT` na folder na podłączonym dysku, a potem wybierz Ustawienia → Dane i kopie zapasowe → Codzienna pełna kopia. W Dockerze zamontuj osobny folder pod `/backups`. W Railway potrzebny jest drugi trwały wolumen. Zobacz [Self-hosting](docs/SELF_HOSTING.md#backups).
- Pliki GEDCOM pomijają teraz znaczniki zdrowia. Włącz „Uwzględnij dane zdrowotne” w oknie eksportu, aby znów je dołączać.
- Przed aktualizacją skopiuj cały folder z danymi (bazę i zdjęcia).
- Aby wrócić do 1.12.0, zainstaluj ją na tych samych danych. Wszystko zostaje. Wersja 1.12.0 nie zna 48 nowych znaczników zdrowia: zachowuje je, ale nie może edytować listy znaczników na karcie, która któryś zawiera, więc usuń je wcześniej, jeśli planujesz powrót. Ignoruje wygląd drzewa i harmonogram codziennych kopii i nie potrafi przywrócić codziennych kopii. Zobacz Kompatybilność.

### Bezpieczeństwo

- **Żyjące osoby pozostają ukryte.** Agent AI nie może już oznaczyć osoby jako niezyjącej, gdy karta nie ma daty śmierci, a urodziła się mniej niż 110 lat temu, co pokazałoby czytelnikom imię i rok urodzenia.
- **Znaczniki zdrowia pozostają prywatne także przy dostępie agentów.** Dane drzewa, które otrzymuje token, pomijają znaczniki zdrowia, wrażliwe i tylko dla redaktorów, tak jak już robiły to narzędzia agenta.
- Żądania logowania, udostępniania i linków do opowieści z treścią o nieznanym lub bardzo dużym rozmiarze są odrzucane, zanim zostaną odczytane.

### Dodano

- **Codzienna pełna kopia** na dysk lub udział, który zamontujesz, z siedmioma sprawdzonymi datami, wspólnym miejscem na niezmienione pliki, plikami dzielonymi na części po 1 GiB dla FAT32, opcjonalnym hasłem i przypomnieniem w aplikacji, dopóki kopia nie istnieje. Zobacz [Self-hosting](docs/SELF_HOSTING.md#backups).
- **Przywracanie z codziennej kopii.** Wybierz folder z datą na swoim komputerze i datę. Wysyłane są tylko pliki, których ta data potrzebuje. Nie jest potrzebny żaden sekret starego serwera, tylko hasło, jeśli je ustawiono.
- **Znaczniki zdrowia w genogramie.** Grupa Zdrowie z 15 częstymi znacznikami i 49 kolejnymi przez wyszukiwanie, obejmująca serce i naczynia krwionośne, płuca, kości i stawy, odporność i alergie, psychikę i rozwój oraz nawyki. Wyszukiwarka rozumie nazwy we wszystkich dziesięciu językach aplikacji.
- **Uwzględnij dane zdrowotne** w oknie eksportu GEDCOM. Domyślnie jest wyłączone.

### Zmieniono

- Wygląd drzewa oraz nowe ustawienia druku i obrazu są włączone dla wszystkich.
- Karta Genogram wyświetla znaczniki według grup.

### Poprawiono

- **Zdjęcia nie są już usuwane przy starcie**, gdy baza danych jest pusta albo starsza niż leżące obok pliki zdjęć, na przykład po przywróceniu starszego `family.db`. Pliki, na które nie wskazuje żaden zapis, trafiają do `media-orphans` w folderze z danymi, aplikacja nigdy ich nie usuwa, i wracają same, gdy używana jest baza, która je zna.
- Portrety na liście „Relacje” znów są okrągłe.
- Komunikaty nie zasłaniają już menu i okien. Długi komunikat pokazuje pięć wierszy.
- Słowa nie są już ucinane ani dzielone w podpisach zdjęć, menu, kafelkach zużycia, etykietach w „Informacjach” i na liście osób na zdjęciu. Długie imię kończy się wielokropkiem tam, gdzie kolumna jest wąska, a pełne imię widać w podpowiedzi.
- Wiersze wyboru i karty Legendy mieszczą się w jednym wierszu.
- Na telefonie wskaźnik „teraz edytuje” stoi na końcu wiersza stron, a nie nad jego ostatnim przyciskiem.
- Obrys fokusu klawiatury na pasku narzędzi drzewa pozostaje wewnątrz paska.
- Linki wyglądające jak przyciski są podkreślone tylko pod wskaźnikiem.
- Panele boczne nie są już przezroczyste. Kroki konfiguracji reagują na kliknięcie, a strona „nie znaleziono” wygląda jak inne strony z linkami.
- „Ukryj przed czytelnikami” mówi teraz, kogo dotyczy: osobę widzą tylko redaktorzy, a osoby z linkiem do podglądu jej nie widzą.

### Kompatybilność

- Zanim Folkbranch doda tabelę `assistant_chats` na rozmowy z asystentem, zapisze kopię bazy danych w `backups/before-migration`. Przed aktualizacją zachowaj też osobną kopię całego folderu danych ze zdjęciami.
- **Starsze wersje.** 1.12.0 otwiera folder z danymi, którego używała 1.13.0, i dalej działa. Nie rozpoznaje 48 nowych znaczników zdrowia: pozostają zapisane (jej historia pokazuje je jako „?”), ale w 1.12.0 nie da się edytować listy znaczników na karcie zawierającej któryś z nich. Usuń je wcześniej w 1.13.0, jeśli chcesz wrócić. Wygląd drzewa wybrany w 1.13.0 pozostaje zapisany i jest ignorowany przez 1.12.0. Zaplanowane pełne kopie przestają powstawać, a ich plik ustawień `full-backup.json` zostaje nietknięty w folderze z danymi.
- **Kopie archiwum.** Kopia pobrana z Ustawień w 1.13.0 odtwarza się w 1.12.0, a kopie wykonane w wersjach od 0.6.0 do 1.12.0 odtwarzają się w 1.13.0. Foldery codziennej pełnej kopii może przywrócić tylko 1.13.0 i nowsze.
- **GEDCOM.** Ta sama rodzina jest teraz domyślnie eksportowana bez znaczników zdrowia; wcześniej 1.12.0 je zawierała.
- **Zdjęcia.** 1.12.0 i starsze wersje przy starcie usuwają pliki zdjęć, o których baza danych nie ma zapisu (na przykład po przywróceniu starszego `family.db`). 1.13.0 odkłada je na bok.

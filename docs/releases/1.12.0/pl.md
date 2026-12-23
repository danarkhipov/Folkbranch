# Folkbranch 1.12.0 · 2026-12-24

Drzewo pod ręką. Nawet bez internetu.

### Na telefonie, tablecie i komputerze

Dotknij portretu, aby otworzyć kartę osoby. Aby ją przenieść, przytrzymaj palec na portrecie, aż karta się uniesie, i przeciągnij ją. Przesuwaj zakładki w bok. Długie listy otwierają się w panelu, który możesz zamknąć ruchem w dół.

Po obróceniu tabletu panele już się nie zasłaniają. Pisany wiersz pozostaje widoczny nad klawiaturą. Na komputerze zaznacz tekst, aby go sformatować. W menu Więcej możesz przenieść akapit, zamienić go w nagłówek lub dodać źródło.

### Bez internetu i przy słabym połączeniu

Przed podróżą otwórz drzewo i poczekaj, aż pliki będą gotowe. Zostaw kartę przeglądarki otwartą. Możesz przeglądać drzewo, korzystać z otwartych okien i zapisać schemat jako PDF do druku lub PNG do wysłania rodzinie.

Jeśli poprawisz imię bez dostępu do sieci, zostaw kartę otwartą, aż połączenie wróci i zmiana się zapisze. Gdy zdjęcie się nie wczyta, aplikacja spróbuje ponownie. Brakujące dane możesz wczytać ponownie w tym samym oknie.

Ponowne otwarcie archiwum rodzinnego lub odświeżenie strony wymaga internetu. Po przygotowaniu wersję demonstracyjną można ponownie otworzyć bez sieci na tym samym urządzeniu. Odświeżenie przywraca początkowy stan przykładowej rodziny.

### Pozostałe zmiany w drzewie i archiwum

- Krewni są rozmieszczeni bliżej siebie. Krótsze linie ułatwiają śledzenie gałęzi i pozwalają uniknąć przecięć w prostych drzewach.
- Imiona i nazwiska są wyrównane nad zwięzłymi datami. Stuknij znacznik genogramu, aby zobaczyć jego szczegóły.
- Duże drzewa najpierw ładują widoczne portrety i szybciej reagują podczas powiększania.
- Wyszukiwarka wyświetla pierwszy ekran wyników, a kolejne doczytuje podczas przewijania. Listy osób pokazują portrety i lata; możesz szukać po imieniu, nazwisku panieńskim lub roku.
- Historia pokazuje, co się zmieniło. Mniejsze powiadomienia pozwalają cofnąć opisaną w nich zmianę.
- Wybieraj spośród 48 nowych znaczników genogramu, w tym więzi rodzinnych, mocnych stron i wiary.
- Eksportuj drzewo genealogiczne jako GEDCOM 7.0 lub 5.5.1.
- Z uprawnieniami redaktora czat AI i MCP mogą teraz odczytywać i zmieniać dodatkowe pola faktów oraz źródła. Nie otrzymują wrażliwych znaczników z kart osób.
- W sekcji Moje konto możesz ponownie połączyć Yandex ID. Podziękowania dla `dpolyakov`.

### Aktualizacja

- Uruchom instalator ponownie albo wykonaj `docker compose pull && docker compose up -d` w dotychczasowym katalogu Compose. Zachowaj ten sam wolumen danych.
- W usłudze Railway korzystającej z gotowego obrazu użyj przycisku aktualizacji obrazu w ustawieniach usługi. Jeśli Railway lub Render buduje aplikację z twojego repozytorium, najpierw zaktualizuj swoją kopię.
- To wydanie nie dodaje żadnych migracji bazy danych. Aktualizacja z wersji od 0.1.0 do 1.11.0 zachowuje wszystkie wpisy.
- Ukryte warstwy drzewa pozostają ukryte. Jeśli masz ukrytą warstwę Role w rodzinie, Więź z rodziną też startuje jako ukryta. Jeśli masz ukrytą warstwę Tożsamość, wiara, imię, nowe warstwy Wiara i religia oraz Seksualność i płeć również startują jako ukryte. Możesz włączyć je ponownie w Warstwach drzewa.
- Przed powrotem do starszej wersji sprawdź widoczność znaczników. Wersja 1.11.0 może pokazać czytelnikom znacznik LGBTQ+ lub Transpłciowość, który został im wcześniej udostępniony.

### Bezpieczeństwo

- **Tylko redaktorzy.** Czytelnicy nie widzą już znaczników LGBTQ+ ani Transpłciowość, nawet jeśli redaktor wybrał wcześniej «Także czytelnicy». To samo ograniczenie dotyczy wszystkich znaczników z grupy Seksualność i płeć, w tym własnych, oraz znacznika Świadkowie Jehowy.
- Serwer usuwa te znaczniki z widoków tylko do odczytu i odrzuca próby udostępnienia ich czytelnikom. Właściciel musi włączyć wbudowane znaczniki seksualności i płci w Ustawieniach, zanim redaktorzy będą mogli ich używać.
- **Bezpieczeństwo zależności.** Zaktualizowano Vite z 8.3.5 do 8.3.7 w związku z ostrzeżeniem bezpieczeństwa. Usunięto wyjątek dla `GHSA-fc5q-39xc-vjpf`. Codzienny audyt zależności oznacza teraz wysokie i krytyczne podatności.

### Dodano

- **48 nowych znaczników zwiększa ich liczbę do 128.** Obejmują wiarę, seksualność i płeć, więzi rodzinne, mocne strony, zdrowie i dziedzictwo — między innymi podtrzymywanie tradycji rodzinnych, przyjmowanie krewnych pod swój dach, życie z cukrzycą i zachowanie języka ojczystego.
- Trzy nowe grupy ułatwiają szukanie znaczników według tematu: Mocne strony, Wiara i religia oraz Seksualność i płeć.
- **Eksport do GEDCOM 7.0** jest dostępny obok 5.5.1. Cytowania źródeł wskazują na rekordy źródeł, a imiona i notatki zachowują dosłowne znaki `@`.
- Przesyłanie zdjęć pokazuje postęp i przycisk «Anuluj». Zamknij kartę, aby śledzić przesyłanie w powiadomieniu.
- Historia pozwala porównać akapity zmienione w biografii.

### Zmieniono

- **Układ drzewa.** Dzieci znajdują się bliżej środka linii rodziców. Układ trzyma gałęzie razem i ogranicza załamania linii łączących. W złożonych rodzinach przecięcia mogą nadal występować.
- Imiona i daty mają osobne wiersze. Krótkie daty utrzymują zwięzłe podpisy, a pełne informacje są na karcie osoby.
- Drzewo pobiera widoczne portrety wspólnie. Kolejność w dużych rodzinach wylicza w tle, a samo drzewo rysuje mniejszymi krokami.
- Portrety występują w pięciu rozmiarach, od 32 do 512 pikseli. Podczas przybliżania obecne zdjęcie pozostaje na ekranie, dopóki nie będzie gotowe ostrzejsze.
- Ekran ładowania pokazuje bieżący etap i pasek postępu. Po otwarciu drzewa aplikacja doczytuje pozostałe panele w tle.
- Wyszukiwarka wyświetla pierwszy ekran wyników, a kolejne doczytuje podczas przewijania. Listy osób pokazują portrety i lata; możesz szukać po imieniu, nazwisku panieńskim lub roku.
- **Nawigacja na telefonie.** Dolny pasek mieści Szukaj, Kogo pokazać, asystenta, Weryfikację i Więcej. Menu Więcej pokazuje stan zapisu i prowadzi do sekcji O Folkbranch.
- Menu i małe karty mieszczą się w granicach ekranu. Otwarcie kolejnego menu zamyka poprzednie. Na ekranach dotykowych przesuń zakładki palcem, aby dotrzeć do tych poza krawędzią.
- **Edycja.** Menu bloku zbiera działania na akapitach w jednym miejscu. Na telefonie możesz otworzyć listę stron, pracować na zagnieżdżonych stronach i wrócić do tekstu w tym samym miejscu.
- W zakładce „Informacje” znajdziesz daty, miejsca, źródła i różne wersje tego samego zdarzenia. Na telefonie lub tablecie wybierz Edytuj, aby zmienić podstawowe dane.
- Historia podaje nazwę zmienionego pola i przenosi akcje do menu przy każdym wierszu. Powiadomienia zajmują mniej miejsca na wąskich ekranach.
- **Grupy znaczników.** Spoiwo rodziny i Rozjemca zostały przeniesione do grupy Więź z rodziną. Duchowieństwo i Zmiana wiary trafiły do Wiara i religia. LGBTQ+ i Transpłciowość trafiły do Seksualność i płeć.
- Grupa Tożsamość, wiara, imię nazywa się teraz Pochodzenie, język, imię. Istniejące znaczniki pozostają na swoich kartach.

### Poprawiono

- **Telefony i tablety.** Na ekranach logowania, zaproszenia, konfiguracji i nagrywania opowieści można przewinąć do ostatniego przycisku.
- Obrót tabletu nie zostawia już paneli bocznych jeden na drugim. Na węższych ekranach otwarcie Historii, Weryfikacji lub asystenta zamyka pozostałe panele.
- Pojedyncze stuknięcie otwiera kartę osoby. Przesunięcie palcem po portrecie nie wywołuje już przycisków edycji.
- Długie imiona i nazwiska nie nachodzą na zakładki. W układzie poziomym karta przewija się w całości, więc po wyszukiwaniu łatwo dotrzeć zarówno do nazwy, jak i do wybranej zakładki.
- Przeglądarka zdjęć i okno importu plików mieszczą się na telefonie trzymanym poziomo. Możesz przeczytać długi podpis zdjęcia i nadal sięgnąć przycisku «Zamknij».
- Asystent nie zostawia już drugiego odstępu nad tytułem. Otwarcie okna z menu Więcej nie pozostawia menu widocznego pod spodem.
- Na mniejszych ekranach oś czasu mapy zostawia miejsce na kartę osoby. Powiadomienia nie zasłaniają już przycisków sterowania mapą.
- **Edytor.** Klawiatura tabletu nie zasłania już wpisywanego wiersza. Pasek dla zaznaczonego tekstu zawija się do drugiego wiersza, dzięki czemu linki, źródła i Cofnij pozostają w zasięgu.
- Długie tytuły stron zawijają się bardziej naturalnie. Wysokie menu stron można przewijać, a zmieniona nazwa strony utrzymuje się na liście.
- **Drzewo i zdjęcia.** Portrety i linie łączące pojawiają się razem. Przesuwanie lub powiększanie zaraz po otwarciu dużego drzewa nie zostawia już pustych miejsc zamiast twarzy.
- Linie pozostają widoczne przy oddalaniu. Kropkowana siatka podąża za drzewem podczas powiększania, także w Safari.
- Podpowiedzi relacji mieszczą się na ekranie przy krawędziach drzewa. Daty znaczników trzymają się razem, a przycisk zamykania pozostaje w zasięgu.
- Brakujący portret wyświetla sylwetkę. Chwilowy błąd połączenia uruchamia kolejną próbę wczytania zdjęcia.
- Zdjęcia w biografiach rezerwują miejsce podczas ładowania, więc tekst nie skacze. Przeglądarka zdjęć utrzymuje przyciski w stałym miejscu i pozwala spróbować ponownie, jeśli obraz nie chce się załadować.
- **Ładowanie.** Nieudane pobranie pokazuje przycisk ponowienia w odpowiednim oknie. Nie wywołuje już fałszywego komunikatu o aktualizacji ani pustego dema.
- Zdjęcia, opowieści i historia rozróżniają ładowanie, pustą listę i nieudane żądanie. Wolne przesyłanie zdjęcia nie pokazuje już przedwcześnie błędu zapisu.
- Wyniki wyszukiwania podają pasujące pole w twoim języku. Historia importu używa formy «1 osoba» dla pojedynczego wpisu.
- **Cofnij i Ponów.** Ctrl+Z lub ⌘Z cofa teraz po jednej zmianie naraz. Naciśnięcie od razu po edycji nie cofa już do wcześniejszej zmiany.
- Cofnij w powiadomieniu cofa dokładnie wskazaną tam zmianę, nawet jeśli w międzyczasie wprowadzono kolejną.
- Zmiany różnych pól na karcie mają osobne kroki cofania. Ponów przywraca kilka cofniętych zmian we właściwej kolejności.
- Przeniesienie karty i zresetowanie pozycji trafiają do Historii. Cofnij od razu przywraca poprzednie pozycje.
- **Logowanie.** Łączenie z Yandex ID znów działa, gdy wybierzesz je wprost w sekcji Moje konto.
- **Aktualizacje.** Ustawienia pokazują, jak wrócić do poprzedniej wersji. Jeśli aktualizacja nie uruchomi się poprawnie, instalator wypisuje polecenie powrotu.
- Instrukcje aktualizacji odróżniają gotowe obrazy Railway od budowania z repozytorium, podają polecenie PowerShell dla Windows i pokazują jedno polecenie dla Docker Compose.
- Czas pobierania nie wlicza się już do limitu czasu ponownego uruchomienia. Instalacja nowszej wersji niż ogłoszona nie wygląda już jak nieudana aktualizacja.
- Powiadomienie o aktualizacji prowadzi do listy zmian wyłącznie przez HTTPS.

### Kompatybilność

- **API GEDCOM.** `GET /api/v1/gedcom/export` domyślnie nadal zwraca 5.5.1. Użyj `?version=7.0`, aby pobrać GEDCOM 7.0. Nazwa pliku to teraz `family-5.5.1.ged` lub `family-7.0.ged` zamiast `family.ged`. Nagłówek `X-Export-Size` podaje rozmiar pliku w bajtach.
- **Kopie zapasowe archiwum.** Kopie zapasowe utworzone w wersjach od 0.6.0 do 1.11.0 odtwarzają się w 1.12.0. Wersje 1.10.0 i 1.11.0 potrafią też otworzyć kopię zapasową z 1.12.0.
- **Starsze wersje.** Wersja 1.11.0 nie rozpoznaje 48 nowych znaczników. Pozostają one zapisane, ale w 1.11.0 nie da się edytować listy znaczników na karcie zawierającej któryś z nich.

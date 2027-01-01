<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/logo-dark.svg">
    <img src="docs/brand/logo.svg" alt="Logo Folkbranch" width="96" height="96">
  </picture>
</p>

# Folkbranch: darmowy program do drzewa genealogicznego na własnym serwerze

Oficjalne źródła to [github.com/danarkhipov/folkbranch](https://github.com/danarkhipov/folkbranch) i [folkbranch.com](https://folkbranch.com/). Repozytoria o tej samej nazwie na innych kontach to kopie. Sprawdź tag w [Releases](https://github.com/danarkhipov/folkbranch/releases) i porównaj sumę SHA-256 archiwum z dołączonym plikiem `.sha256`.

**Zbuduj drzewo genealogiczne rodziny, zachowaj stare zdjęcia i głosowe opowieści bliskich w prywatnym archiwum, które należy do Waszej rodziny.**

Zapraszaj krewnych linkiem. Oglądają drzewo na telefonie i wysyłają opowieść jednym przyciskiem, bez instalowania czegokolwiek. Folkbranch jest darmowy, ma otwarty kod i działa na Twoim komputerze lub serwerze.

<div align="center">

[Strona](https://folkbranch.com) · [Zacznij](#install) · [Zobacz, jak to działa](docs/images/demo.webp) · [Wydania](https://github.com/danarkhipov/folkbranch/releases/latest)

Języki README: [English](README.md) · [Русский](README.ru.md) · [Українська](README.uk.md) · [Deutsch](README.de.md) · [Español](README.es.md) · [Català](README.ca.md) · **Polski** · [Italiano](README.it.md) · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · [Pomóż w tłumaczeniu](docs/TRANSLATING.md)

</div>

![Drzewo rodziny w Folkbranch: krewni opisani od wybranej osoby, ze znacznikami genogramu obok portretów i liniami relacji między osobami, a karta osoby otwarta na zakładce Biografia](docs/images/hero-pl.png)

[![CI](https://github.com/danarkhipov/folkbranch/actions/workflows/ci.yml/badge.svg)](https://github.com/danarkhipov/folkbranch/actions/workflows/ci.yml) [![Release](https://img.shields.io/github/v/release/danarkhipov/folkbranch)](https://github.com/danarkhipov/folkbranch/releases) [![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)

| Zbuduj drzewo rodziny | Zbieraj opowieści | Zachowaj swoją historię |
|:--|:--|:--|
| Pokolenia, pokrewieństwa i portrety, ze znacznikami genogramu i liniami relacji, oraz miejsca, w których mieszkali krewni: na jednym ekranie albo na mapie, rok po roku. | Wyślij krewnemu link z pytaniami. Klika „Zacznij nagrywać”, a Ty sprawdzasz opowieść, zanim trafi do archiwum. | Biografie, zeskanowane dokumenty, źródła i zdjęcia w jednym pliku SQLite i folderze, które należą do Ciebie, wraz z historią zmian. |

**Skróty:** [Instalacja](#install) · [Funkcje](#features) · [Porównanie](#how-it-compares) · [Czego nie robi](#what-it-does-not-do) · [Agenci AI](#ai-agents) · [FAQ](#faq)

<a id="install"></a>
## Instalacja

Archiwum instaluje i prowadzi jedna osoba w rodzinie. Krewni tylko otwierają link w przeglądarce. Podczas konfiguracji możesz wczytać fikcyjną rodzinę, żeby się rozejrzeć.

### 1. Jedno polecenie na komputerze z macOS lub Linuksem

```bash
curl -fsSL https://raw.githubusercontent.com/danarkhipov/folkbranch/main/install.sh | sh
```

Nie potrzeba Dockera ani Node: program przynosi własne. Wypisze link; otwórz go, nazwij swoją rodzinę i, jeśli chcesz najpierw się rozejrzeć, wczytaj wymyśloną rodzinę demonstracyjną.

Chcesz najpierw przeczytać skrypt? [`install.sh`](install.sh) to jeden zwykły skrypt powłoki, a w [wydaniach](https://github.com/danarkhipov/folkbranch/releases/latest) znajdziesz archiwa i ich sumy kontrolne.

### 2. Jedno polecenie na serwerze z Linuksem, żeby krewni mieli dostęp

```bash
curl -fsSL https://raw.githubusercontent.com/danarkhipov/folkbranch/main/install.sh | sudo sh -s -- --server
```

Natywny instalator serwerowy wymaga systemd oraz dostępnych portów 80 i 443. HTTPS konfiguruje się samo, a aplikacja startuje razem z serwerem. Dla własnej domeny dodaj `--domain family.example.com`. Sprawdzone w kontenerach z 512 MB pamięci, razem z restartem, na Ubuntu, Debianie, AlmaLinux, Rocky, Fedorze i Amazon Linux.

### 3. Albo poproś swoje AI o instalację (Claude Code, Codex, Cursor)

Wklej tę linijkę swojemu agentowi:

```text
Zainstaluj Folkbranch https://github.com/danarkhipov/folkbranch/blob/main/skills/folkbranch/SKILL.md
```

Agent przeczyta otwartą instrukcję instalacji z tego repozytorium, zapyta, czy zainstalować na tym komputerze, czy na serwerze, zainstaluje, otworzy archiwum i sam się połączy. Zatrzyma się przed wszystkim, co wymaga Twojego hasła lub pieniędzy.

W **Claude Code** możesz też dodać wtyczkę, a potem poprosić *„Zainstaluj Folkbranch”*:

```text
/plugin marketplace add danarkhipov/folkbranch
/plugin install folkbranch@folkbranch
```

<details>
<summary>Inne sposoby: Docker, Windows, Railway i inne hostingi</summary>

- Z Dockerem na serwerze: `curl -fsSL https://raw.githubusercontent.com/danarkhipov/folkbranch/main/install.sh | sh -s -- --domain family.example.com` uruchamia obraz z automatycznym HTTPS.
- Windows: archiwum i instalator `install.ps1` są przy każdym wydaniu budowane i uruchamiane na serwerze budowania z Windows, ale nikt jeszcze nie wypróbował ich na prawdziwym komputerze z Windows. Pewną drogą jest tam Docker.
- Railway, Render, Fly.io i inne hostingi, po jednej stronie na każdy: [wdrażanie](docs/DEPLOY.md) (po angielsku).

</details>

Kopie zapasowe, aktualizacje i serwery: [poradnik samodzielnego hostingu](docs/SELF_HOSTING.md) (po angielsku). Program potrzebuje niewiele pamięci: około 70 MB w naszej małej próbie, blisko 130 MB przy 1000 osób i 20 oglądających naraz.

![Drzewo rodzinne, biografia, znaczniki i linia relacji na genogramie, mapa z osią czasu i podgląd wydruku](docs/images/demo.webp)

## Jak to wygląda

| Rodzina na mapie | Krewny na telefonie, proszony o opowieść |
|:--|:--|
| ![Rodzina na mapie w jednej chwili: ludzie tam, gdzie mieszkali, a poniżej oś czasu](docs/images/map-en.png) | <img src="docs/images/story-phone-en.png" alt="Telefon z linkiem, który otworzył krewny: jedno pytanie i duży przycisk „Zacznij nagrywać”" width="260"> |
| Naciśnij „Odtwórz”, a ludzie przenoszą się między miejscami swojego życia. Wszyscy na tych obrazach są wymyśleni. | Bez konta i bez aplikacji: jedno pytanie, jeden przycisk, a opowieść czeka na Twoją akceptację. |


## Dlaczego rodziny go wybierają

- **Krewni dołączają linkiem.** Nie trzeba pamiętać hasła. Widzą schemat opisany z ich perspektywy: „Twój dziadek”, „Twoja ciocia”. Potem logują się przez Google, kod z e-maila, Telegram, Yandex ID lub VK ID, zależnie od tego, co włączysz.
- **Babcia opowie historię jednym przyciskiem.** Wyślij jej link: bez konta, jeden duży przycisk, a jej głos czeka na Twoją akceptację, zanim trafi do archiwum.
- **Krewni dostają kopię, która niczego nie wymaga.** Jeden plik ze schematem, kartami i zdjęciami otwiera się w każdej przeglądarce, bez serwera i bez internetu, a osoby żyjące są w nim ukryte.
- **Żyjący pozostają prywatni.** Czytelnicy, goście i agenci tylko do odczytu nie dostają żyjących krewnych ani żadnej osoby czy opowieści, które postanowisz ukryć. Filtruje to serwer, nie strona; to, co ktoś wpisał na stronie lub w podpisie zdjęcia, pokazuje się tak, jak zostało napisane.
- **Oznaczaj to, co niesie rodzina, tak jak robi to genogram.** Znaczniki przy osobach i linie pokazujące, jak układa się relacja dwóch osób, z własnymi zasadami prywatności i jedną legendą, która je objaśnia.
- **Pisz stronę razem z innymi.** Dwie lub więcej osób może pisać na tej samej stronie i widzieć nawzajem swoje kursory, a nic z wpisanego nie ginie, gdy zniknie sieć.
- Otwórz zakładkę **Historia zmian** na karcie osoby, aby sprawdzić, kto zmienił datę. Jeśli widzisz przycisk **Cofnij**, możesz przywrócić poprzednią wartość. Każda wersja ma własne źródło.

<a id="features"></a>
## Funkcje

- **Drzewo genealogiczne.** Wybierz osobę, aby zobaczyć jej pokrewieństwo z innymi. Wyświetl samych przodków lub potomków, otwórz wachlarz przodków albo prześledź drogę między dwiema osobami. Zapisz widok na później.
- **Drukowanie.** Zapisz drzewo jako obraz lub PDF. Po załadowaniu narzędzi do druku możesz to zrobić bez internetu.
- **Daty i miejsca.** Dodaj urodziny i rocznice do kalendarza w telefonie. Śledź na mapie losy jednej osoby lub kilku pokoleń rok po roku. Wpisz Carycyn, aby znaleźć Wołgograd.
- **Genogram.** Dodaj symbole przy portretach i zaznacz liniami bliskie więzi lub konflikty. Legenda objaśnia drzewo i mapę. Czytelnicy nie widzą prywatnych oznaczeń.
- **Biografia.** Utwórz strony poświęcone nauce, pracy i rodzinie. Wstaw zdjęcia i użyj `@`, aby dodać odnośniki do krewnych i stron. Zmiany zostaną przesłane po odzyskaniu połączenia.
- **Wydarzenia i źródła.** Zapisz świadków ślubu lub rodziców chrzestnych. Zachowaj rozbieżne daty wraz ze źródłami. Wydrukuj kartę lub zapisz ją jako PDF.
- **Twoje archiwum.** Dane i zdjęcia pozostają u Ciebie. Serwer codziennie kopiuje bazę danych. W ustawieniach możesz pobrać pełną kopię ze zdjęciami. Tylko za zgodą właściciela aplikacja wysyła [dzienne zestawienie użycia funkcji](docs/PRIVACY.md) bez nazwisk, miejsc ani treści archiwum.
- **Import i eksport.** Przed importem sprawdź dane z [Gramps lub webtrees](docs/MOVING.md), GEDCOM, Excela, CSV, JSON lub zwykłego tekstu. Połącz wpisy z kartami lub zastąp całe drzewo. Eksport do GEDCOM 5.5.1.
- **Na tym urządzeniu, jeśli chcesz.** Twarze na zdjęciach są wykrywane i rozpoznawane na podstawie tych, które już oznaczyłeś. Imię pojawia się dopiero po Twoim potwierdzeniu. Mowa zamienia się w tekst na potrzeby opowieści i rozmowy z asystentem, dzięki GigaAM dla rosyjskiego lub Whisper. Właściciel może podłączyć usługę rozpoznawania mowy, żeby edytorzy mogli z niej dyktować. Dźwięk jest wysyłany do wybranego dostawcy, u którego obowiązują jego zasady przechowywania. Rozpoznawanie twarzy i transkrypcja mogą działać lokalnie. Jeśli edytor wybierze skonfigurowaną usługę w chmurze, zdjęcia lub dźwięk są wysyłane do tego dostawcy. Zobacz [AI i formaty](docs/AI_AND_FORMATS.md).

<details>
<summary>Wszystkie funkcje</summary>

**Drzewo**
- Wszystkie pokolenia na jednym ekranie, każdy krewny opisany od osoby, którą otwierasz.
- Dodaj krewnego z dowolnej strony karty albo przeciągnij linię między dwiema osobami. Przeciągnij dowolny koniec linii, żeby ją przesunąć, albo uchwyt dziecka na rodzica lub na kropkę między dwojgiem rodziców, żeby zmienić, czyim jest dzieckiem.
- Związki i dzieci rysowane jak na genogramie: niezamężni partnerzy linią przerywaną, rozwód dwiema kreskami, separacja jedną, a dzieci adoptowane, w rodzinie zastępczej i przyrodnie każde w swoim stylu, z legendą na schemacie.
- Znaczniki genogramu przy osobach, z katalogu 176 lub własne z dowolną ikoną, kolorem czy zdjęciem, każdy z latami, notatką i źródłem, oraz linie relacji między dwiema osobami (40 rodzajów: bliskość, zerwanie kontaktu, konflikt, troska i inne). Linię narysujesz, przytrzymując Alt i przeciągając między dwiema osobami. Wrażliwe, w tym zdrowie rodziny, pozostają ukryte przed czytelnikami i poza plikami GEDCOM, dopóki redaktor ich nie uwzględni, a jedna legenda objaśnia i schemat, i mapę.
- Warstwy schematu: włączaj i wyłączaj znaczniki, linie, legendę, zdjęcia, lata i nazwy pokrewieństwa. Wydruk i obraz zawierają znaczniki, linie i legendę, a mogą też zawierać małą ramkę z kluczem.
- Zobacz, jak spokrewnione są dwie osoby, i jaką drogą.
- Wachlarz przodków dla każdego: cała linia na jednym obrazie.
- Miejsca z informacją, do czego należały, ze starymi nazwami i punktem na mapie, więc wyszukanie historycznej nazwy miejsca znajdzie ludzi powiązanych z jego późniejszą nazwą.
- Rodzina na mapie, rok po roku: naciśnij „Odtwórz”, a ludzie przenoszą się między miejscami swojego życia, prześledź całą drogę jednej osoby albo linię od przodka do Ciebie. Mapa jest w aplikacji, więc nie pyta o nic żadnego innego serwera.
- Kronika dodaje wpisy z datami obok mapy rodziny. Wpisy mogą zawierać miejsca, trasy i zmieniające się regiony.
- Daty i liczby: urodziny i rocznice na najbliższe dwa miesiące, rodzina w liczbach i plik do kalendarza w telefonie.
- Zapisuj widoki gałęzi. Drukuj schemat do PDF na jednej kartce albo na kilku.
- Kliknij schemat prawym przyciskiem: na osobie, żeby otworzyć, dodać rodzica, małżonka lub dziecko albo usunąć; na pustym miejscu, żeby dodać tam kogoś lub wczytać plik. Najedź na osobę, a cała jej linia się podświetli.

**Strona dla każdego krewnego**
- Notatnik: jedna główna strona dla każdej osoby z pozostałymi stronami w środku, ścieżka nawigacji nad stroną zagnieżdżoną, `@` dla osób i stron oraz oznaczenia (niezweryfikowane, źródło) w menu akapitu.
- Edytor blokowy z nagłówkami, zdjęciami w tekście i linkami do innych krewnych, strony ułożone w drzewo, które można przeciągać, spis treści i indeks wszystkich stron.
- Wspólna edycja strony i praca offline: dwie lub więcej osób pisze na tej samej stronie, nic z wpisanego nie ginie, gdy zniknie sieć, a po jej powrocie strona zapisuje się sama.
- Zapis, któremu można zaufać: jeden wskaźnik na głównym pasku, lista Odzyskiwania w Ustawieniach, a strona zostawiona otwarta podczas aktualizacji serwera zachowuje wszystko, co wpisano.
- Życie po kolei, odczytane z karty: narodziny, ślub, dzieci, fakty i śmierć, oraz jego miejsca na mapie.
- Sprzeczne wersje daty lub miejsca, każda ze swoim źródłem, więc nic nie jest nadpisywane.
- Fakty z własnymi polami (jednostka i stopień dla służby wojskowej) oraz osoby przy wydarzeniu w ich rolach: chrzestni, świadkowie, ksiądz.
- Źródła z numerem aktu, datą dokumentu, transkrypcją i archiwum, które go przechowuje.
- Oznaczaj osoby na zdjęciach, nagrywaj opowieści głosowe albo wpisuj to, co ktoś Ci opowiedział.
- Drukuj osobę albo zachowaj ją jako PDF: życie, rodzina, fakty, biografia, opowieści i źródła na jednej lub dwóch stronach.
- Znajduj i łącz zduplikowane karty, z możliwością cofnięcia.

**Dla całej rodziny**
- Poproś o opowieść, z maksymalnie pięcioma pytaniami, z karty osoby, której dotyczy. Krewny wybiera jedno, odpowiada i przechodzi do następnego, a nagranie czeka na karcie, aż je zaakceptujesz.
- Role właściciela, edytora i czytelnika. Czytelnicy proponują poprawki, które Ty akceptujesz.
- Asystent wysuwa się obok schematu i można go wyłączyć dla każdej osoby.
- Logowanie przez Google, kod z e-maila, Telegram, Yandex ID lub VK ID, każde włączane w ustawieniach, z krokami na ekranie. Zobacz [sposoby logowania](docs/SIGN_IN.md).
- Ukryj przed czytelnikami zmarłą osobę albo pojedynczą opowieść. Adresy i telefony żyjących widzą tylko edytorzy.
- Link tylko do przeglądania, opcjonalnie z hasłem i datą ważności.
- Działa w przeglądarce na telefonie lub komputerze. Interfejs jest dostępny po angielsku, hiszpańsku, katalońsku i rosyjsku, a po portugalsku (Brazylia), francusku, niemiecku, włosku, ukraińsku i polsku w wersji beta. W językach beta nazwy pokrewieństwa na razie pojawiają się po angielsku. [Pomóż sprawdzić tłumaczenie](docs/TRANSLATING.md). Krótki przewodnik przedstawia aplikację podczas pierwszej wizyty.

**Twoje dane zostają Twoje**
- Jeden plik SQLite i folder ze zdjęciami na Twoim serwerze. Bez telemetrii, i zamknięte dla wyszukiwarek. Jedyne zapytanie, które serwer wysyła sam, pyta GitHub, czy jest nowsze wydanie: gdy właściciel otwiera aplikację (najwyżej co 12 godzin, a dopóki nie ma odpowiedzi, co godzinę) i bez żadnych informacji o Twoim archiwum; `FOLKBRANCH_UPDATE_CHECK=off` je wyłącza.
- Import GEDCOM 5.5.1 i 7.0, plików Gramps (.gramps i Gramps XML), Excela, CSV, JSON i zwykłego tekstu: dodaj do rodziny, połącz z osobami, które już są, albo zastąp wszystko, a zdjęcia przynieś razem z plikiem. Eksport GEDCOM lub pełnej kopii archiwum. [Przeprowadzka z Gramps lub webtrees](docs/MOVING.md) jest sprawdzona na plikach, jakie te programy tworzą.
- Serwer sam kopiuje bazę każdego dnia, a ustawienia pokazują, kiedy zrobił to ostatnio.
- Wczytaj sprawę badawczą z [umiejętności ex-USSR kinship](https://github.com/DenisSergeevitch/ex-ussr-kinship-research): to, co udowodniono, trafia na schemat, reszta zostaje notatką.

**Na tym urządzeniu, jeśli chcesz**
- Twarze na zdjęciach są wykrywane i rozpoznawane na podstawie tych, które już oznaczyłeś. Imię pojawia się dopiero po Twoim potwierdzeniu.
- Mowa zamienia się w tekst na potrzeby opowieści i rozmowy z asystentem, dzięki GigaAM dla rosyjskiego lub Whisper.
- Właściciel może podłączyć usługę rozpoznawania mowy, żeby edytorzy mogli z niej dyktować. Dźwięk jest wysyłany do wybranego dostawcy, u którego obowiązują jego zasady przechowywania.
- Rozpoznawanie twarzy i transkrypcja mogą działać lokalnie. Jeśli edytor wybierze skonfigurowaną usługę w chmurze, zdjęcia lub dźwięk są wysyłane do tego dostawcy. Zobacz [AI i formaty](docs/AI_AND_FORMATS.md).

![Cały schemat rodziny na jednym ekranie, ze znacznikami genogramu obok portretów, liniami relacji między osobami i otwartą legendą](docs/images/chart-en.png)

</details>

<a id="how-it-compares"></a>
## Porównanie

Folkbranch jest dla rodziny, która wspólnie prowadzi swoją historię na własnym serwerze. [Gramps Web](https://www.grampsweb.org/) i [webtrees](https://webtrees.net/) to dojrzałe projekty open source z większą liczbą narzędzi do badań. MyHeritage, Ancestry i FamilySearch to usługi, do których idzie się po ich zbiory akt; porównujemy je [niżej](#and-the-big-services).

| | Folkbranch | Gramps Web | webtrees |
|---|---|---|---|
| **Uruchomienie** | | | |
| Czego potrzeba | Jedno polecenie na macOS lub Linuksie, bez Dockera. Jeden proces z SQLite, około 70 MB pamięci¹ | Docker Compose: aplikacja, Celery i Valkey, albo płatny hosting od Grampshub (od 4 € miesięcznie) | PHP i serwer WWW, z SQLite lub inną bazą |
| **Rodzina** | | | |
| Dołączanie krewnych | ✓ Linkiem, bez hasła i e-maila. Potem Google, kod z e-maila, Telegram, Yandex ID lub VK ID, co włączysz | Hasło albo usługa logowania, którą skonfigurujesz | Nazwa użytkownika i hasło |
| Czytanie bez konta | ✓ Link, w razie potrzeby z hasłem i datą ważności | ✗ Każdy czytelnik się loguje | ✓ Publiczne strony, otwarte dla wszystkich |
| Krewny opowiada historię | ✓ Link z Twoimi pytaniami, jeden przycisk do mówienia, bez konta. Najpierw sprawdzasz Ty | Wgranie nagrania zrobionego gdzie indziej | Wgranie nagrania zrobionego gdzie indziej |
| Strona dla każdej osoby | ✓ Edytor blokowy, zdjęcia w tekście, linki do krewnych | ✓ Sformatowane notatki z obrazami i blog | Notatki i blok HTML |
| Proponowane zmiany czekają na akceptację | ✓ Od czytelników i agentów | ✗ Współtwórcy dodają bezpośrednio | ✓ Moderowane zmiany, ustawiane dla każdego użytkownika |
| Historia i cofanie | ✓ Cofana z karty, jeśli nie edytowano jej później | ✓ Zmiany porównywane i cofane | Częściowo: historia, a oczekujące zmiany można odrzucić |
| Żyjący pozostają prywatni | ✓ Na serwerze, razem z każdą osobą i opowieścią, które wybierzesz | ✓ Znaczniki prywatności przy rekordach | ✓ Reguły prywatności, dla każdej osoby i według pokrewieństwa |
| Kopia, która niczego nie wymaga | ✓ Jeden plik HTML ze schematem, kartami i zdjęciami, bez żyjących | Raporty w PDF i HTML | Raporty w PDF i HTML |
| **AI na Twoich warunkach** | | | |
| Agenci AI przez MCP | ✓ Wbudowane. Zmiany domyślnie czekają na akceptację; właściciele mogą przyznać bezpośredni dostęp do zapisu | Serwer zewnętrzny, odczyt i zapis | Moduł zewnętrzny, zapisy są moderowane |
| Asystent w aplikacji | ✓ Czyta i edytuje po Twoim potwierdzeniu. Twój klucz lub lokalny model | ✓ Odpowiada na pytania i proponuje zmiany, które stosujesz jednym kliknięciem, gdy administrator to włączy. Twój klucz lub lokalny model | ✗ |
| Twarze na zdjęciach | ✓ Wykrywane i dopasowywane lokalnie lub przez skonfigurowaną usługę w chmurze. Każde imię potwierdzasz Ty | ✓ Wykrywane na serwerze, imiona ręcznie | Oznaczane ręcznie, z modułem |
| Mowa na tekst | ✓ Na Twoim urządzeniu: GigaAM dla rosyjskiego, Whisper dla innych, albo usługa mowy, za którą płacisz | ✗ | ✗ |
| **Gdzie idą dalej** | | | |
| Schematy | Cała rodzina na jednym ekranie albo przodkowie lub potomkowie osoby. Wachlarz przodków, droga pokrewieństwa, PDF | ✓ Przodkowie, potomkowie, klepsydra, wachlarz, pokrewieństwa | ✓ Wachlarz, klepsydra, pokrewieństwa i więcej |
| Raporty i książki | Schemat i strona osoby w PDF. Asystent przygotowuje szkic biografii ze źródeł, a Ty go sprawdzasz | ✓ Wiele raportów | ✓ Wiele raportów |
| Mapy i osie czasu | ✓ Rodzina na mapie przez lata, ludzie przenoszą się między miejscami swojego życia, a miejsca każdego życia idą po kolei. Ta mapa jest w aplikacji; mapa w sekcji „Miejsca” pojawia się, gdy urządzenie zezwoli na OpenStreetMap | ✓ Mapy i osie czasu | ✓ Mapy i osie czasu |
| Czytanie dokumentów | ✓ Asystent czyta skany, także pismo odręczne, i proponuje to, co pokazują, z dokumentem jako źródłem. Potrzebny model, który widzi obrazy | ✓ Tekst ze skanów (OCR) na serwerze. Asystent może też odczytać zrzut ekranu źródła i zaproponować wpisy, gdy administrator włączy model, który widzi obrazy | ✗ |
| DNA | ✗ | ✓ Dopasowania, przeglądarka chromosomów, Y-DNA | Tylko przechowuje notatki o DNA |

Sprawdzono 6 grudnia 2026 roku na podstawie kodu i oficjalnej dokumentacji: Gramps Web 26.11.3 z API 3.26 oraz webtrees 2.2.6. Serwery i moduły zewnętrzne są tak nazwane. „—” oznacza, że nie sprawdzaliśmy, a nie że czegoś brakuje. Ostatecznym źródłem jest dokumentacja każdego projektu.

¹ Nasz własny pomiar, przy limicie 256 MB, z 8 wgraniami, 40 odsłonami stron i importem. Pozostałych nie mierzyliśmy przy tym samym obciążeniu, więc nie podajemy dla nich liczb.

**Wybierz Gramps Web**, jeśli używasz Gramps Desktop, potrzebujesz DNA lub wielu rodzajów raportów albo chcesz, żeby ktoś go dla Ciebie hostował (Grampshub, osobna płatna usługa).
**Wybierz webtrees**, jeśli publikujesz swoje badania dla innych, potrzebujesz precyzyjnych reguł dostępu, wielu drzew, modułów albo wielu języków.
**Wybierz Folkbranch**, jeśli archiwum jest dla rodziny: działa na małej maszynie po jednym poleceniu, krewni dołączają z telefonów bez haseł, a zmiany agentów są domyślnie sprawdzane.

<a id="and-the-big-services"></a>
### A duże serwisy

MyHeritage, Ancestry i FamilySearch mają miliardy rekordów, testy DNA i cudze drzewa. Folkbranch nie ma nic z tego. Robią jednak dla rodzin więcej, niż się często sądzi:

- **Bez konta.** Funkcja Ancestry *Ask someone for info* pozwala każdemu przesłać linkiem fakty lub zdjęcia, a właściciel je przyjmuje. Rodzinną stronę MyHeritage można otworzyć dla gości, z ukrytymi osobami żyjącymi.
- **Głos.** MyHeritage MyStories nagrywa w przeglądarce i zapisuje słowa. FamilySearch nagrywa do pięciu minut w przeglądarce, Ancestry w swojej aplikacji.
- **AI.** MyHeritage GAIA, wydane 4 listopada 2026 roku, znajduje rekordy i pozwala wybrać, co trafi do drzewa. FamilySearch i Ancestry podpowiadają krewnych i rekordy do Twojej akceptacji, a MyHeritage i Ancestry czytają dokumenty pisane odręcznie.

Różnica polega na tym, gdzie leży archiwum i kto decyduje. Tutaj jest to Twój serwer, krewni dołączają bez kont w usłudze, przetwarzanie twarzy i mowy może odbywać się na urządzeniu, a zmiany agentów są domyślnie sprawdzane. Jedno drugiemu nie przeszkadza: badaj tam, eksportuj GEDCOM, a rodzinne archiwum trzymaj tutaj.

<a id="what-it-does-not-do"></a>
## Czego nie robi

Celowo, bo wymaga to czegoś, czego rodzinny serwer nie ma:

- **Zbiorów akt i podpowiedzi.** Wymagają miliardów zeskanowanych rekordów i licencji. Szukaj ich w FamilySearch lub Ancestry albo zleć to agentowi przez zewnętrzne serwery MCP tych serwisów.
- **DNA.** Potrzebny jest test laboratoryjny, a to najbardziej wrażliwe dane, jakie istnieją. Gramps Web robi to dobrze.
- **Światowego drzewa i dopasowań do obcych ludzi.** Potrzeba do tego milionów użytkowników, a to archiwum jest z założenia zamknięte dla wyszukiwarek i obcych.
- **Wersji hostowanej.** Uruchamiasz go sam, w domu lub na serwerze.
- **Animacji zdjęć.** Nie pomaga rodzinie zachować historii, a zmarłym wkłada w usta cudze słowa.

Jeszcze nie, a może później:

- Brak raportów poza schematem i stroną osoby w PDF. Książka rodzinna jest w [planie rozwoju](docs/ROADMAP.md).
- Jedno drzewo na instalację. Interfejs jest po angielsku, rosyjsku, hiszpańsku i katalońsku, a w sześciu kolejnych językach jako tłumaczenia maszynowe w wersji beta.
- Brak synchronizacji z programami na komputer i brak wtyczek.

<a id="ai-agents"></a>
## Agenci AI

```bash
cd ~/folkbranch && ./folkbranch connect
```

Polecenie tworzy klucz i łączy przez MCP znalezione na Twoim komputerze Claude Code lub Codex. Dla Cursora, Windsurfa i innych aplikacja podaje dokładny tekst do wklejenia w **Ustawienia → AI → Serwer MCP i tokeny dostępu**.

Potem poproś agenta o coś w rodzaju *„Find what is missing in the archive and suggest sources”*. Każda proponowana zmiana jest pokazana słowami, a Ty ją akceptujesz lub odrzucasz. Opcjonalny asystent w aplikacji korzysta z Twojego własnego klucza do OpenRouter, Anthropic, OpenAI, Google, Yandex AI Studio, Cloud.ru (GigaChat), DeepSeek lub Moonshot (Kimi). Pokazuje modele, które usługa naprawdę ma, poleca tanie, przez nas przetestowane ([wyniki](docs/MODEL_BENCHMARK.md)), może sam trzymać się najnowszego z nich, a jeśli usługa zabierze model, jego miejsce zajmuje inny. Role i narzędzia opisuje [poradnik o agentach](docs/AGENTS.md).

<a id="faq"></a>
## FAQ

**Czy to jest darmowe?**
Tak, na licencji AGPL-3.0. Płacisz tylko za własny serwer, jeśli z niego korzystasz. Opcjonalny asystent i mowa w chmurze używają Twoich własnych kluczy u ich dostawców, którym płacisz bezpośrednio.

**Czy potrzebuję własnego serwera albo umiejętności technicznych?**
Nie. Twoje AI może zainstalować program na komputerze, z którego już korzystasz, albo zrobi to jedno polecenie, a otwierasz go w przeglądarce. Serwer jest potrzebny tylko wtedy, gdy krewni mają mieć dostęp do archiwum z dowolnego miejsca, i to samo polecenie lub Twoje AI też go skonfiguruje.

**Czy mogę przenieść drzewo z Ancestry, MyHeritage lub Gramps?**
Tak, jeśli serwis eksportuje GEDCOM. Folkbranch pokazuje, co zawiera plik, zanim cokolwiek się zmieni. GEDCOM przenosi osoby, powiązania, wydarzenia i źródła, ale nie same zdjęcia: wrzuć zdjęcia razem z plikiem, a zostaną przypisane do właściwych osób. Zobacz [przeprowadzka z Gramps lub webtrees](docs/MOVING.md).

**Kto widzi dane mojej rodziny?**
Zalogować mogą się osoby, które zaprosisz. Ważny link tylko do przeglądania daje też dostęp do treści, na które pozwala, łącznie ze zdjęciami. Strona jest zamknięta dla wyszukiwarek, a czytelnicy nie widzą żyjących krewnych.

**Czy coś opuszcza mój serwer?**
Serwer sprawdza w GitHubie, czy są nowe wydania, chyba że ustawisz `FOLKBRANCH_UPDATE_CHECK=off`. Podłączenie dostawcy AI wysyła do niego to, co czyta asystent, także zdjęcie lub skan, na który patrzy. Po wybraniu mowa w chmurze wysyła dźwięk do swojego dostawcy, a rozpoznawanie twarzy w chmurze wysyła zdjęcie i oznaczone twarze. Model lokalny pobiera się do przeglądarki na żądanie z Hugging Face (lub jego kopii lustrzanej hf-mirror.com) oraz z unpkg.com albo jsDelivr. Jeśli włączone jest logowanie przez Telegram, strona logowania wczytuje skrypt Telegrama. Mapa rodziny jest w aplikacji. Ekran „Miejsca” może wczytać mapę z OpenStreetMap, który widzi obszar na ekranie i adres Twojej aplikacji.

**Czego potrzebuje do działania?**
Komputera z macOS lub Linuksem albo obsługiwanego serwera z Linuksem z systemd i 512 MB pamięci. Sama aplikacja utrzymywała się w okolicach 130 MB w teście z rodziną liczącą 1000 osób i 20 jednoczesnymi oglądającymi.

**Jak zrobić kopię zapasową?**
Serwer sam kopiuje bazę każdego dnia i przechowuje ostatnie siedem kopii oraz kopię przed każdą aktualizacją, która ją zmienia. Te kopie leżą na tym samym dysku, więc skonfiguruj też **Codzienną pełną kopię** na podłączonym dysku w **Ustawienia → Dane i kopie zapasowe** (siedem sprawdzonych dat ze zdjęciami, opcjonalnie chronione hasłem), pobierz tam pełną kopię albo uruchom `./folkbranch backup` i trzymaj ją gdzie indziej.

## Dokumentacja

- [Tłumaczenia](docs/TRANSLATING.md): sprawdź lub popraw język
- [Przeprowadzka z innej aplikacji](docs/MOVING.md): import GEDCOM i Gramps
- [Samodzielny hosting](docs/SELF_HOSTING.md): instalacja, serwery, domeny, Railway, kopie zapasowe, aktualizacje
- [Sposoby logowania](docs/SIGN_IN.md): Google, kod z e-maila, Telegram, Yandex ID i VK ID
- [Agenci](docs/AGENTS.md): klucze, role, asystent
- [AI i formaty](docs/AI_AND_FORMATS.md): narzędzia MCP, REST API, format tekstowy, GEDCOM
- [Testy modeli](docs/MODEL_BENCHMARK.md): które modele asystenta wypróbowano i jak sobie poradziły
- [Architektura](docs/ARCHITECTURE.md): jak to jest zbudowane i dlaczego
- [Wydania](docs/RELEASING.md): jak wybiera się wersję i przygotowuje wydanie
- [Plan rozwoju](docs/ROADMAP.md) i [lista zmian](CHANGELOG.md)

## Współpraca

```bash
pnpm install && pnpm dev
```

Aplikacja otwiera się pod adresem http://localhost:3417, a jej dane leżą w `./data`. W `main` jest to, co wydane, a praca idzie do `develop`. Zobacz [CONTRIBUTING.md](CONTRIBUTING.md). Znalazłeś lukę w zabezpieczeniach? Zobacz [SECURITY.md](SECURITY.md). [Wydania](docs/RELEASING.md) · [CHANGELOG.md](CHANGELOG.md).

## Jak cytować Folkbranch

Arkhipov, Daniel (2027-01-01). *Folkbranch* 1.13.0. [Oficjalne wydanie](https://github.com/danarkhipov/folkbranch/releases/tag/v1.13.0).

Do programów bibliograficznych służy [CITATION.cff](CITATION.cff). W przypadku innej wersji podaj jej tag i datę wydania.

## Licencja

Dodatkowe warunki zgodnie z sekcją 7 AGPL zawiera [NOTICE](NOTICE), a zasady nazewnictwa forków opisuje [TRADEMARKS.md](TRADEMARKS.md).

[AGPL-3.0](LICENSE). Nazwy firm i produktów oraz logotypy w aplikacji należą do ich właścicieli i jedynie wskazują, o jaką usługę chodzi.

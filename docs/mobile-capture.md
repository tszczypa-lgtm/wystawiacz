# Telefon: zdjecia, komentarze i sesje

## Uruchomienie

1. W Supabase SQL Editor wykonaj `supabase/030_mobile_capture.sql`. Migracja jest powtarzalna. Tworzy osobna tabele sesji oraz prywatny bucket nagran, nie zmienia aukcji ani stabilnych sesji Wystawiacza.
2. Wdroz kod zwyklym procesem GitHub/Cloudflare. Serwer korzysta z istniejacego SUPABASE_SERVICE_ROLE_KEY; nie umieszczaj go w telefonie ani QR. Nie potrzeba nowego konta deweloperskiego lub klucza OpenAI.
3. W panelu komputera wybierz Aplikacja na telefon / QR (`/telefon`). Zeskanuj QR, otworz adres w przegladarce i dodaj aplikacje do ekranu. QR zawiera tylko publiczny adres witryny, bez logowania/tokena.
4. iPhone: Safari, Udostepnij, Do ekranu poczatkowego; w razie potrzeby Edytuj czynnosci. Wlacz Otworz jako aplikacje, jezeli jest dostepne. Nie instaluj z wewnetrznego okna komunikatora/skanera. Po uruchomieniu ikony moze byc potrzebne osobne logowanie. Nie jest to aplikacja App Store ani plik IPA/APK.

## Telefon

- `/panel/mobile` zachowuje dotychczasowa liste czesci, wyszukiwanie i jawnie potwierdzane wycofywanie. Dodano przejscie do zdjec i instrukcji instalacji.
- `/panel/mobile/capture`: glowny ekran to podglad aparatu i cztery przyciski: Zdjecie, Komentarz / Stop, Usun ostatnie, Nastepna. U gory sa tylko numer czesci, galeria z licznikiem i ustawienia. Przy obroceniu telefonu przyciski przechodza obok podgladu.
- Galeria pokazuje duze zdjecie, poprzednie/nastepne, Usun to zdjecie oraz wybor czesci. Usuwanie usuwa wpis i lokalny plik z aplikacji, nie oryginal w systemowej galerii ani wczesniej pobrane ZIP-y.
- Ustawienia: Kadr zdjec, sesja/nazwa/wybor czesci, tekst i odsluch komentarza, zapis na serwerze oraz zwijane Zdjecia i eksport. Domyslny kadr Automatycznie zachowuje orientacje aparatu. Zawsze poziomo (4:3) daje poziomy centralny wycinek takze przy pionowym telefonie; przycina gore/dol lub boki, nigdy nie obraca zdjecia bokiem. Podglad odpowiada zapisanemu kadrowi. Preferencja jest lokalna, osobna dla konta, i dotyczy tylko nowych zdjec. Import z galerii nie przerabia istniejacych JPEG/PNG/WebP.
- Kamera wymaga zgody i HTTPS; jest zwalniana w galerii/ustawieniach, po ukryciu aplikacji i jej zamknieciu. Blad uprawnien pozwala ponowic podglad albo uzyc aparatu systemowego. Kazda czesc ma osobne zdjecia i komentarze. Nie mozna przelaczac czesci/sesji podczas nagrania. Audio maks. 2 minuty i 8 MB.
- Komentarz jest dla AI, ale telefon nie uruchamia platnej analizy ani publikacji. Nagranie jest transkrybowane dopiero w Becie po zgodzie uzytkownika.
- Zmiany sa zapisywane lokalnie w IndexedDB osobno dla wlasciciela konta. Nastepna czesc zapisuje lokalnie nowy szkic i, jesli jest siec, synchronizuje sesje oraz nagrania. Ostatnia czesc: w ustawieniach kliknij Zapisz sesje i nagrania na serwerze. Pelny sukces jest pokazywany dopiero po potwierdzeniu takze nagran. Uproszczenie aparatu nie wymaga dodatkowego SQL ponad migracje 030 z pierwszego uruchomienia.
- Bez sieci mozna kontynuowac przygotowanie w juz otwartej karcie. Brak automatycznego odtwarzania zapisow po powrocie sieci: uzyj przycisku synchronizacji. Pierwsze otwarcie, logowanie i ponowne uruchomienie aplikacji wymagaja internetu. Nie ma jeszcze service workera gwarantujacego start offline lub wysylanie po zamknieciu aplikacji.
- Serwer przechowuje teksty, manifest zdjec i prywatne nagrania. ZDJECIA NIE SA WYSYLANE NA SERWER (same sumy SHA-256, nazwy, rozmiary i typy). Podglad zapisuje JPEG z dostepnej rozdzielczosci strumienia; poziomy kadr zmniejsza ja o przyciecie. Importowane JPEG/PNG/WebP w trybie automatycznym pozostaja bez rekompresji. Inne formaty, np. HEIC, wymagaja dekodowania przez telefon i sa konwertowane do JPEG; brak obslugi daje blad zamiast udawania sukcesu.
- Przygotuj ZIP dzieli zdjecia sesji na paczki ok. 60 MB; kazda ma manifest JSON. Potem kliknij Pobierz ZIP / Zapisz w Plikach. Dwa osobne kroki utrzymuja jawny gest pobrania na iOS. Nazwy zdjec sa generowane z ID czesci i zdjecia. ZIP nie nadpisuje oryginalow aparatu.
- Pamiec przegladarki to nie kopia zapasowa: iOS/Android, brak miejsca, usuniecie aplikacji lub wyczyszczenie witryny moga ja usunac. Pobierz i sprawdz ZIP na komputerze przed czyszczeniem danych. Po bledzie lokalnego zapisu nie kontynuuj ani nie zamykaj karty. Po konflikcie wersji zachowaj lokalny ZIP/manifest; nie edytuj tej samej sesji na dwoch telefonach jednoczesnie.
- Limity: 100 sesji/konto, 200 czesci i 2000 zdjec/sesje, 40 zdjec/czesc, 20 MB/zdjecie, 1 MB opisu/manifestu sesji w pojedynczym zapisie. Nie ma jeszcze usuwania/archiwizacji sesji w UI ani automatycznego czyszczenia starych nagran po ich zastapieniu. Administrator powinien kontrolowac zuzycie Storage i polityke retencji; nie jest to nieograniczony magazyn danych.

## Komputer / Beta

1. Rozpakuj pobrane ZIP-y do folderu na komputerze. Zachowaj wygenerowane nazwy plikow.
2. Otworz Bete i przywroc jej dotychczasowy lokalny zapis, jesli jest dostepny. Wskaz folder ze zdjeciami zwyklym przyciskiem importu folderu.
3. Rozwin Sesje z telefonu, kliknij Odczytaj sesje telefonu, wybierz sesje i Importuj / uzupelnij zdjecia.
4. Zdjecia sa dopasowane do konkretnej czesci po nazwie ORAZ SHA-256, z zachowaniem kolejnosci manifestu. Niezgodna suma przerywa dopisanie aukcji. Nie zgadujemy podzialu z kolejnosci nazw ani dat plikow.
5. Brakujace zdjecia nie sa zastepowane innymi. Powstaje szkic z komunikatem o brakach; po wskazaniu folderu ponow import tej samej sesji. Nie tworzymy duplikatow i nie nadpisujemy juz poprawionego komentarza/pol na komputerze. Ponowiony import dopina tylko brakujace zdjecia i nagranie, jesli nie ma go lokalnie.
6. Nagrania sa pobierane z serwera do lokalnego zapisu Bety i trafiaja do tej samej obslugi transkrypcji/AI co nagrania komputerowe. Brak nagrania na serwerze jest raportowany; zsynchronizuj telefon i ponow import. Telefon nie musi pozostawac otwarty po prawidlowej synchronizacji nagran.

Import jest na razie w Becie, ktora nadal jest tylko dla administratora i nie publikuje ofert. Nie otwierano stabilnego importera na format Bety. Telefon jest dostepny dla zalogowanych, niezawieszonych kont; zapis serwerowy respektuje obowiazujacy dostep/abonament. Nie ma laczenia roznych kont Wystawiacza.

## Bezpieczenstwo i testy

- API `/api/capture/*` korzysta z accountContext. Kazdy odczyt sesji filtruje owner_id. Zapis sprawdza Origin i wersje. ID nagran musza wystepowac w konkretnej czesci zapisanej sesji. Serwer sprawdza rozmiar, typ i SHA-256 przed uploadem.
- Prywatny bucket ma limit 8 MB i dozwolone typy audio. Restrictive policy blokuje anon/authenticated nawet przy starej szerokiej polityce Storage; dostep prowadzi przez serwer z kontrola wlasciciela. Brak publicznych URL nagran. Odpowiedzi maja no-store, audio dodatkowo nosniff.
- RPC blokuje wiersz konta i sesji, inkrementuje revision i odrzuca stara wersje. Podwojne wyslanie identycznego audio jest bezpieczne (ten sam ID i hash). Po niepewnym zapisie klient probuje odczytu wersji zamiast nadpisywania cudzych zmian. Zmiana zalogowanego konta zatrzymuje wysylanie lokalnych danych.
- `scripts/test-mobile-capture-api.mjs`: granice kont, CSRF, konflikty, audio/hash, rozmiary, ponowienia, ZIP CRC. Serwisy sa atrapami.
- `scripts/test-mobile-camera.mjs`: geometria kadru, orientacja, granice obrazu i dopasowanie podgladu.
- `scripts/test-mobile-capture-browser.mjs`: syntetyczny pionowy strumien video, zapis pionowy i poziomy 4:3 bez obrotu, galeria/usuwanie wybranego i ostatniego zdjecia, zwalnianie pamieci i kamery, odmowa uprawnien/ponowienie, maly ekran pionowo i poziomo. Ponadto prawdziwy IndexedDB, nagrania/guard, kopia po odswiezeniu, offline, ZIP, zmiana konta, QR i instrukcja iPhone. Mikrofon i backend sa atrapami, nie jest to test fizycznego aparatu.
- `scripts/test-mobile-capture-sql.sql`: TYLKO izolowana baza testowa; wykonuje migracje dwa razy, sprawdza revision, odrebne konta, zawieszenie, granty i prywatnosc bucketu przy szerokiej polityce testowej. Nie uruchamiac tego pliku testowego w produkcji. Produkcja dostaje tylko `supabase/030_mobile_capture.sql`.
- `scripts/test-beta-browser.mjs`: import telefonu, odmowa przy blednym SHA, raport brakujacych zdjec, odsluch zaimportowanego nagrania i uzupelnienie bez dublowania/utraty poprawionego komentarza. Stara mobilna lista ma osobny test regresji.

Test na fizycznym iPhonie i Samsungu jest nadal konieczny: uprawnienia aparatu/mikrofonu, wybrany format zdjec, pobieranie ZIP w systemowym oknie i polityka pamieci nie sa w pelni odtwarzane przez desktopowy Chrome. Migracja produkcyjna i wdrozenie wymagaja osobnego wykonania; testy lokalne nie potwierdzaja stanu produkcji.

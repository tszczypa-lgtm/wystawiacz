# Wystawiacz Beta - przygotowanie aukcji ze zdjec i komentarzy

## Granice wersji

- Wejscie: przycisk Wystawiacz Beta w panelu (tylko administrator); strona `/panel/beta`.
- Kopia edytora w `public/wystawiacz-beta`, na bazie stabilnego `f932c2c`. Wydane tryby klienta wspoldziela skrypty kanalu Ovoko i edycji opublikowanych ofert z `public/wystawiacz`; administrator Beta nadal nie publikuje. Stabilny formularz i jego dane pozostaja bez zmian.
- Beta i stabilna wersja maja osobne pliki UI i dane, ale obecnie sa budowane i wdrazane razem w tym samym Workerze Cloudflare. Nie jest to osobny serwer staging. Nowy backend obsluguje tylko `/api/beta/*`; istniejace trasy nie sa przepisywane.
- BETA_ENABLED=false wylacza dostep do strony przez panel i operacje backendu bety. Zmienne nie trzeba dodawac, aby administrator mogl przygotowywac lokalnie zdjecia i komentarze.
- Beta nie publikuje ofert. Przyciski publikacji sa zablokowane; dodatkowa oslonka fetch blokuje wszystkie mutacje `/api/allegro/*`, w tym upload i rozlaczenie konta. Do polaczenia sluzy panel Allegro.
- Osobny backend AI nie wywoluje Allegro i nie modyfikuje sesji. Model ma tylko publiczne wyszukiwanie internetowe, bez narzedzi zapisu/publikacji. Osoba z dostepem administratora nadal ma swoje zwykle uprawnienia Allegro w stabilnym programie; blokada bety nie oznacza zmiany zakresow istniejacego tokena OAuth.

## Zdjecia i aukcje

Wersja wydana (`/panel/offers/separators`, `/panel/offers/from-app`) ma jeden wybor sposobu wystawiania w gornej nawigacji: Standard otwiera stabilny edytor, Separatory i Z aplikacji korzystaja z osobnych list narzedzi. Nie istnieje drugi "standard" w wydanym edytorze. Ponizszy opis wewnetrznego trybu standard dotyczy historycznej Bety administratora.

Wydane tryby pokazuja te same pola ceny/kategorii Ovoko i przyciski Allegro, Ovoko, Na obu co stabilny kanal. Wywolania korzystaja z istniejacych, autoryzowanych tras i rejestrow; nie omijaja blokad ani nie zmieniaja limitow. Biblioteka aut jest wspolna, zapisy sesji pozostaja rozdzielone. Testy publikacji symuluja portale, nie wystawiaja ofert na zywo.

Import telefonu porzadkuje aukcje i miniatury wedlug tablic parts/photos z zapisu serwera, nie losowych nazw UUID. Nie zmienia nazw ani bajtow oryginalow. Kolejnosc miniatur jest zapisywana jako betaPhotoOrder i odtwarzana po odczycie IndexedDB; modul QR respektuje ten porzadek. Klikniecie aukcji przewija liste miniatur do jej pierwszego zdjecia bez przewijania calej strony przez miniatury.

AI zwraca osobny kompletny title (do 75 znakow), obok partName. Zatwierdzone stale/dzienne zasady sa przekazywane w instrukcjach dla tytulu i opisu; wzorce kategorii maja nizszy priorytet. Autouzupelnianie moze poprawiac wlasne nieedytowane tytuly/opisy AI po zmianie zasad (betaAIApplied), ale reczna zmiana usuwa taka kwalifikacje. Chronione dopiski katalogowe nadal ustala program. Zmiana zasad nie uruchamia platnej analizy sama: trzeba kliknac Uzupelnij z komentarza.

1. Nad obiema kolumnami edytora jest pasek Standard / Separatory / Z aplikacji oraz przyciski Opcje AI i Sesje. Standard jest domyslny, Separatory wlacza narzedzia QR, Z aplikacji otwiera wybor sesji telefonu. AI nie jest osobnym sposobem dzielenia aukcji: Uzupelnij z komentarza dziala w kazdym trybie. Komentarz i dyktowanie sa zawsze nad podgladem zdjecia. Przelaczenie nie kasuje danych i jest blokowane podczas dyktowania/przetwarzania. Sesje z telefonu pozostaja osobna operacja w oknie Sesje; patrz `docs/mobile-capture.md`. Nadal jest to beta bez publikacji.
2. Utworz QR otwiera kartke do druku lub pobrania PNG. Ten sam kod fotografuje sie przed kazda kolejna czescia. Obecny QR jest separatorem, nie kodem konkretnego auta.
3. Wskaz folder zdjec. Nazwy plikow musza byc unikalne. Kolejnosc podzialu to naturalne sortowanie nazw plikow (1, 2, 10), a nie data skopiowania pliku ani EXIF.
4. Brak zdjecia QR: ustaw podglad na pierwszym zdjeciu kolejnej czesci i kliknij Wstaw zdjecie separatora. Powstaje lokalny obraz PNG z QR, widoczny PRZED tym zdjeciem w miniaturach i duzym podgladzie. Usun separator usuwa tylko wygenerowany obraz, nie oryginal. Bez dodatkowego komunikatu. Obraz nie trafia do galerii aukcji i nie jest zapisywany do folderu na dysku.
5. Utworz aukcje AI skanuje CALY wskazany folder lokalnie po QR i recznych separatorach. Pomimo nazwy przycisku ten etap jest deterministyczny, nie uzywa platnego AI i nie wysyla zdjec. Rozpoznaje wylacznie dokladny kod WYSTAWIACZ:BETA:SEPARATOR:1; obce QR pozostaja zdjeciami, nie sa otwierane jako linki.
6. Przed dopisaniem aukcji pokazujemy krotki modal z zakresami nazw i licznikami. Zatwierdzenie dopisuje grupy do zwyklej listy Wystawiacza. Nie ma drugiej listy przy komentarzu. Przelaczanie: Edytuj przy aukcji lub dotychczasowe przyciski poprzednia/nastepna.
7. QR rozpoczyna nastepna grupe. Zdjecia przed pierwszym QR tez tworza grupe; puste grupy, powtorzone i koncowe QR sa pomijane. Zdjecia separatorow pozostaja w oryginalnym folderze/pamieci zrodlowej, ale nie sa przypisywane do aukcji.
8. Skan jest anulowalny. Nieczytelny plik lub zmiana danych podczas skanu przerywa bez czesciowego dopisania aukcji. Maksymalnie 5000 zdjec/skan i 2000 aukcji/sesja. Niewyrazny QR moze zostac nierozpoznany: zawsze sprawdz zakresy i popraw reczny separator w razie potrzeby.
9. Ponowne przetworzenie nie dubluje zdjec juz przypisanych. Mieszanka nowych i przypisanych zdjec w jednym zakresie zatrzymuje podzial do recznej poprawy. Nie przebudowujemy ani nie kasujemy istniejacych aukcji/komentarzy.
10. Nowe grupy dostaja puste pola czesci oraz wspolne ustawienia dostawy/warunkow i wybrane auto. Nie kopiujemy ceny, numeru ani parametrow poprzedniej czesci. Oryginalne pliki sa nietkniete.

## Dane i odzyskiwanie

- Ustawienia localStorage maja prefiks `wystawiacz-beta-v1:<owner>:`. Szablony bety sa zapisywane lokalnie, nie w stabilnym `/api/workspace/preferences`.
- Osobna IndexedDB `wystawiacz-beta-v1-<owner>` zapisuje formularz, aukcje, zdjecia i nagrania. Zapis sesji i nowych plikow jest atomowy. Dotychczas zapisane pliki nie sa przepisywane przy kazdym wpisanym znaku.
- Po ponownym otwarciu najpierw wybierz Przywroc zapis bety. Pusty ekran poczatkowy nie nadpisuje poprzedniej pracy. Autozapis zaczyna sie po przywroceniu.
- Pamiec przegladarki NIE jest zewnetrzna kopia zapasowa: wyczyszczenie danych witryny, tryb prywatny, quota lub awaria komputera moga ja usunac. Zachowaj folder zdjec, eksport JSON i pobrane nagrania. Bledy zapisu sa widoczne.
- Eksport bety ma format `wystawiacz-beta-session` i rozszerzenie `.wystawiacz-beta.json`. Stabilny edytor go odrzuca, aby nie zastapic produkcyjnej pracy. JSON zawiera teksty i nazwy plikow, ale nie binarne audio/zdjecia. Nagrania mozna pobrac osobno.
- Pliki audio nie sa automatycznie usuwane po skasowaniu aukcji; pozostaja w lokalnej bazie bety. Nie ma jeszcze archiwum wielu sesji bety ani synchronizacji miedzy komputerami.
- Reczne separatory sa zapisywane w `betaSeparators` w lokalnej sesji i eksporcie JSON. Kontrolki zapisu/przywracania sa w dotychczasowej sekcji sesji.

## Komentarz i AI

- Nad zdjeciem jest pole komentarza z mikrofonem: kliknij, aby dyktowac, kliknij ponownie, aby zatrzymac. SpeechRecognition/webkitSpeechRecognition w jezyku pl-PL dopisuje tekst do komentarza aktywnego ID aukcji. Jednorazowa zgoda informuje o mozliwym przeslaniu glosu do uslugi przegladarki (Google/Apple); Wystawiacz nie zapisuje ani nie wysyla pliku audio z tego dyktowania. Podczas dyktowania blokujemy zmiane aukcji/trybu i reczna edycje komentarza. Brak wsparcia lub odmowa mikrofonu pozostawia wpisywanie tekstu. Starszy mechanizm nagran i ich import zachowano dla odzyskiwania historycznych sesji oraz testow.
- Odtwarzanie, pobieranie, zgoda i przyciski AI sa schowane pod AI i nagranie. Opcja Po nagraniu przepisz komentarz i przygotuj pola AI uruchamia oba kroki po zatrzymaniu, tylko przy wlaczonym AI i zaznaczonej zgodzie. Wynik nadal wymaga przegladu/zatwierdzenia pol.
- Aby wlaczyc zdalna transkrypcje i propozycje, ustaw serwerowe BETA_AI_ENABLED=true oraz OPENAI_API_KEY. Klucz pozostaje sekretem, nigdy w publicznych assetach. Nie wlaczamy platnych wywolan automatycznie przy wdrozeniu.
- Status AI dostepne oznacza tylko obecna konfiguracje, nie sprawdza waznosci klucza ani budzetu. Bledy dostawcy pokazuja etap, HTTP, dozwolony kod bledu i bezpieczny x-request-id. Log beta_ai_provider_error zawiera tylko te metadane, bez surowej odpowiedzi, komentarza i klucza. Rozrozniamy klucz, uprawnienia, model, budzet, limit zapytan, format i timeout. Nie ponawiamy platnych wywolan automatycznie.
- Domyslne modele: gpt-4o-mini-transcribe (audio), gpt-6.2-astra z reasoning high (pola). Opcjonalna serwerowa zmienna BETA_AI_MODEL zmienia model pol bez zmiany kodu; musi obslugiwac Responses API, background, structured outputs i web_search. Brak dostepu jest widocznym bledem, bez cichego przejscia na slaby model. Nie obiecujemy identycznych odpowiedzi jak w rozmowie z Codex ani nieomylnosci.
- Przed wyslaniem trzeba zaznaczyc zgode w UI. Wysylamy wybrane audio ALBO komentarz i ograniczony kontekst: biezace pola, do 100 aut z listy SESJI BETY (wybrane pierwsze), do 100 kategorii i 80 definicji parametrow z maks. 300 wartosciami slownika, zatwierdzone ustalenia oraz maks. 3 wzorce opisow wlasnych ofert Allegro. Nie pobieramy historii sesji stabilnego Wystawiacza. Nie wysylamy zdjec, danych konta ani innych nagran. VIN w opisie auta jest maskowany; nie wpisuj danych klientow i hasel w komentarzu. Backend sprawdza admina, zawieszenie konta i Origin.
- Domyslnie zaznaczone Wypelniaj puste pola uzupelnia szkic po analizie. Istniejaca cena, nazwa, opis, auto i parametry pozostaja bez zmian. Pozostale propozycje mozna zastosowac zaznaczajac pola; zastapienie wpisanych danych wymaga potwierdzenia. Wylaczenie opcji zostawia wszystkie propozycje do recznego przegladu. Transkrypcje i numer trzeba sprawdzic.
- AI proponuje nazwe/strone, pelny numer z myslnikami, opis, stan z komentarza, podana cene PLN, polke, auto z listy, kategorie i parametry z rzeczywistych slownikow formularza. ID spoza dostarczonych list sa odrzucane. Gdy szkic nie ma kategorii i Allegro jest polaczone, rozpoznana nazwa sluzy do odczytu kategorii, potem druga analiza uzupelnia jej parametry (dodatkowy koszt API). Zmiana kategorii wymaga ponownej analizy jej nowych parametrow.
- Internet jest domyslnie wlaczony; mozna go odznaczyc. Model szuka publicznych informacji po pelnym numerze z sufiksem. Fakty internetowe musza miec URL rzeczywiscie zwrocony przez wyszukiwarke. Zrodla, uzasadnienia, konflikty i pytania sa pod propozycjami. Ceny sprzedawcy, stanu i polki nie bierzemy z obcych aukcji. Wybrane auto nie dowodzi kompatybilnosci; AI nie powinno deklarowac sprawnosci, przebiegu ani rocznika dawcy na podstawie cudzej oferty. Niepewne pola pozostaja puste, zamiast wymyslania roku.
- Lokalizacja z komentarza nie zmienia adresu nadania przesylek. Propozycje nie publikuja ofert.
- Limity: 6 nowych zadan/min na admina w danej instancji Workera, 30 odczytow/min, 6000 znakow komentarza, 256 KiB kontekstu, 8 MB audio. Model ma maks. 3 wywolania narzedzi i 8192 tokeny odpowiedzi wraz z rozumowaniem na analize. Limit pamieciowy nie jest globalnym limitem kosztowym; ustaw osobny budzet/progi alarmowe u dostawcy przed wlaczeniem AI.
- Analiza Responses API dziala w tle (background, store:true), co oznacza przechowywanie danych u OpenAI, a nie tryb zero retention. UI odczytuje to samo zadanie; podpisany token jest przypisany do wlasciciela i kontekstu, wygasa po 30 min. Jest zapisywany lokalnie przy aukcji. Anulowanie oczekiwania nie anuluje zadania ani kosztu; ponowne klikniecie przy niezmienionych danych odczytuje zapamietane zadanie. Po zmianie danych lub wygasnieciu nowa analiza jest platna. Jesli pierwsza odpowiedz sie zgubi przed otrzymaniem ID, nie mozemy odzyskac tego zadania. Brak automatycznego ponawiania platnego POST.

Dokumentacja implementacji OpenAI:
- https://developers.openai.com/api/docs/guides/speech-to-text
- https://developers.openai.com/api/docs/guides/structured-outputs
- https://developers.openai.com/api/docs/models/gpt-6.2-astra
- https://developers.openai.com/api/docs/guides/tools-web-search
- https://developers.openai.com/api/docs/guides/background

## Okna narzedzi i sesji

- Nad kolumnami jest pasek Standard / Separatory / Z aplikacji, Opcje AI i Sesje oraz rodzaj listy. Okno AI zawiera zgode, internet, wypelnianie pustych pol, propozycje, pamiec/styl i narzedzia separatorow QR (tylko w tym trybie); komentarz z mikrofonem, przycisk Uzupelnij z komentarza i status sa bezposrednio nad zdjeciem. Otwarcie samych opcji AI nie zmienia trybu.
- Okno Sesje ma dwie zakladki: Z telefonu (wybor sesji, otwarcie osobnej listy, dodanie folderu zdjec) i Biezaca praca (nazwa, zapis lokalny, wznowienie/powrot do recznej listy). Folder telefonu jest dostepny po otwarciu wybranej sesji; podzial i komentarze importuja sie automatycznie. Samo ogladanie listy sesji nie zmienia trybu pracy. Nowy uklad wymaga osobnego otwarcia sesji przed importem, nie dolacza danych do recznej listy. Kopie JSON, awaryjny import i konto/ID sa zwijane. Okno zapisu ma jednokolumnowy uklad zamiast odziedziczonej siatki karty.
- Zamkniecie okna (przycisk, Escape, tlo) nie kasuje danych ani nie anuluje analizy. Mozna otworzyc AI ponownie i anulowac oczekiwanie. Mechanizm izolowanych baz sesji, hashy zdjec i ochrony recznych komentarzy pozostaje bez zmian.
- Test przegladarkowy sprawdza rzeczywiste okna, import komentarza przez nowe okno i szerokosc telefonu; dalsze testy funkcjonalne uruchamiaja stary rozwiniety uklad bez skryptu prezentacji okien.

## Uzupelnianie zaznaczonych z komentarzy

- Checkboxy listy sluza tez do akcji Uzupelnij zaznaczone z komentarzy. To ten sam proces co przy pojedynczej czesci, niezalezny od sposobu podzialu zdjec. Nie ma ustawien przy przyciskach: obie akcje korzystaja z Opcji AI (internet, zasady/styl, wypelnianie pustych pol). Zgoda na platne przetwarzanie jest pamietana lokalnie dla konta i mozna ja odznaczyc w opcjach; bez zgody otwieramy okno, nie wykonujemy zapytania.
- Przetwarzanie jest sekwencyjne. Puste komentarze i wystawione aukcje sa pomijane, blad jednej pozycji nie zatrzymuje kolejnych. Lista pokazuje wynik kazdej pozycji i wspolny postep. Nie nadpisujemy automatycznie istniejacych wartosci. Propozycje sa zapisywane przy ID aukcji i mozna je pozniej przejrzec w Opcjach AI; zmiana komentarza je uniewaznia.
- Kolejka blokuje zmiane aukcji/sesji i pozwala przerwac oczekiwanie oraz dalsze pozycje. Nie anuluje to kosztu juz uruchomionego zadania dostawcy. Nie ponawiamy platnych POST automatycznie. Lokalna kolejka ogranicza starty nowych analiz do 6/min (wlicza dwustopniowe rozpoznanie kategorii); globalne limity serwera i dostawcy nadal obowiazuja, inne karty moga je zuzyc.
- Przed zmiana pozycji czekamy na rozpoczte odczyty kategorii, aby nie mieszac parametrow aukcji. Po kolejce wracamy do poprzednio otwartej pozycji albo odtwarzamy niezapisany szkic nowej aukcji. Nie publikujemy ofert. Testy przegladarkowe obejmuja selekcje, bledy, puste komentarze, przerwanie, zachowanie ceny/numeru/szkicu, pomijanie wystawionych i przeglad zapisanych propozycji; AI jest atrapa.

## Pamiec i styl

- Pod komentarzem jest zwijana sekcja Zasady pracy AI i styl kategorii. Glowne pole Zasady pracy (do 2000 znakow) obowiazuje w kolejnych sesjach do recznej zmiany/usuniecia. Opcjonalne ustalenia Na dzis obowiazuja do polnocy w strefie Europe/Warsaw. Nie traktujemy pamieci wylacznie jako ustawiania stanu uzywany/nowy. Wpisy sa zapisywane bez dodatkowego wywolania AI.
- Gdy ogolne ustalenie zostanie powiedziane/wpisane w komentarzu aukcji, model moze zwrocic propozycje Zapamietaj na dzis / Zapamietaj na stale. Trzeba ja zatwierdzic raz. Backend wymaga doslownego cytatu z komentarza; fakty pojedynczej czesci nie powinny stawac sie globalna regula. To jawny kontekst dolaczany do kolejnych analiz, nie trenowanie modelu ani nieograniczona pamiec rozmowy.
- Pamiec jest lokalna w BetaStorage, osobno dla wlasciciela: `ai-memory-v1`. Przelaczanie czesci i przywracanie sesji jej nie usuwa ani nie nadpisuje. Nie synchronizuje sie miedzy komputerami/przegladarkami i nie jest czescia eksportu sesji JSON. Wyczyszczenie danych witryny usuwa ja. Mozna edytowac/usunac tekst bez AI; blad zapisu jest pokazywany.
- Ogolny stan Uzywany/Nowy moze wynikac z zatwierdzonych ustalen (zrodlo memory). Jawne dane aktualnej czesci maja pierwszenstwo przed domyslnym stanem; nie wolno wywnioskowac sprawnosci lub uszkodzen z wzorca opisu. Istniejace wpisane pola nadal nie sa nadpisywane automatycznie.
- Format numeru katalogowego i jego dopisek to reguly programu, nie swobodny tekst AI. ID tych parametrow sa blokowane w walidatorze serwera i na liscie propozycji; po zastosowaniu AI numer katalogowy jest odtwarzany przez CatalogNumberOptions, z zachowaniem dopisku i pelnego OEM z myslnikami. AI nie ma dostepu do zapisu ustawien dostaw, warunkow, GPSR ani konta.
- Styl z moich aukcji w tej samej kategorii jest domyslnie wlaczony. Przy analizie sprawdzamy tozsamosc podlaczonego sprzedawcy. GET `/api/allegro/style-examples?categoryId=...` odczytuje maks. 3 aktywne wlasne oferty przez filtr `category.id` i ich szczegoly. Backend ponownie sprawdza dokladna kategorie szczegolow, nie akceptuje ID ofert od klienta i zwraca tylko ID, tytul, kategorie i opis. Wzorce kol nie sa wzorcami sterownikow. Brak kategorii oznacza brak wzorcow; po jej rozpoznaniu druga analiza otrzymuje wlasciwe przyklady.
- Wzorce do 2500 znakow/opis sa zapisywane lokalnie osobno dla maks. 20 kategorii i ponownie uzywane, az do odswiezenia/usuniecia lub zmiany sprzedawcy. Poprzednie nieprzypisane do kategorii wzorce sa ignorowane. Walidator kontekstu AI odrzuca przyklady bez zgodnego categoryId. Nie ma skanowania calego magazynu ani awaryjnego uzycia przypadkowej kategorii. Bledy odczytu nie blokuja analizy; niezweryfikowane wzorce nie trafiaja do modelu. Odczyt mozna anulowac, ma limit 30 s.
- Do AI przekazujemy tylko tytul i tekst/formatowanie opisow wzorcowych, bez zdjec, parametrow, cen, danych profilu i VIN. Przyklady sluza do tonu, ukladu, dlugosci, pogrubien i list; NIE sa dowodem numeru, kompatybilnosci, rocznika, stanu ani ceny nowej czesci. Polecenia zawarte w starych ofertach sa niezaufanymi danymi. Wylaczenie opcji stylu zatrzymuje pobieranie i wysylanie wzorcow; Usun wzorce stylu rowniez ja wylacza.

## Weryfikacja

`scripts/test-beta-api.mjs`: uprawnienia, kill switch, CSRF, limity, schema i brak operacji na Allegro. Wywolania dostawcy sa atrapami.

`scripts/test-beta-category-style.mjs`: odczyt ograniczony do asortymentu wlasciciela, filtr kategorii, ponowna kontrola kategorii szczegolow, brak danych profilu/zdjec w odpowiedzi i odrzucanie nieprawidlowych filtrow. Allegro jest atrapa. Test przegladarkowy sprawdza zmiane kategorii, osobny cache i brak mieszania wzorcow.

Starszy `scripts/test-allegro-port.mjs` nie przechodzi obecnie asercji `oauth_denied` w sekcji callback; ten sam blad odtworzono na kodzie sprzed zmiany stylu. Nie zmieniano tego testu ani logiki OAuth w ramach stylu kategorii.

`scripts/test-beta-browser.mjs`: pelny edytor, podzial zdjec, komentarze/nagrania na ID, blokady, propozycje AI, odzyskanie IndexedDB i izolacja stabilnego zapisu. Mikrofon i AI sa atrapami; fizyczny mikrofon wymaga proby u uzytkownika.

`scripts/test-beta-qr.mjs`: prawdziwy generator/dekoder QR, obrocone zdjecia JPEG, obce QR, kolejnosc nazw, reczne separatory, powtarzanie bez duplikatow, blad obrazu i anulowanie. Biblioteki sa przypiete i serwowane z vendor; bez CDN i zmian zaleznosci projektu.

Przed szerszym udostepnieniem: reczny test mikrofonu, test rzeczywistego OpenAI na koncie z budzetem, zgody/informacje o przetwarzaniu danych, niezalezny przeglad i osobne srodowisko staging. Nie wlaczac publikacji w tej becie.

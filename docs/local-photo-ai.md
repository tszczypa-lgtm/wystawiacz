# Wlasny komputer AI przez internet

## Aktualna obsluga: jeden program

W Opcjach AI sa tylko `OpenAI` i `Moj komputer`. Pierwszy wybor lokalny
wymaga zgody na przekazanie ograniczonego kontekstu aukcji i ustawia jedna
kolejke zdjec oraz jedna opisow; aktywne zadania blokuja zmiane. Dawny wybor
samego OCR lokalnego jest traktowany jako pelny tryb lokalny.

Panel `/panel/local-ai` udostepnia `komputer-ai.zip`. Rozpakuj go obok
istniejacego `komputer-ai.json`, bez tworzenia nowego klucza. Po zakonczeniu
starych zadan zatrzymaj stare programy i uruchom `START-KOMPUTER-AI.cmd`.
Program automatycznie rozpoznaje model VL na pierwszym porcie i tekstowy
Qwen3-4B-Instruct-2507 na drugim. Nie uruchamia serwerow modeli ani nie
wybiera fizycznej karty; to jednorazowe przygotowanie komputera. Pelna
instrukcja: `public/KOMPUTER-AI-START.md`.

Normalne przyciski wypelniaja aukcje, zachowujac reczne pola i ceny.
Nie ma przycisku osobnej proby ani automatycznego fallbacku do OpenAI.
Stary podglad probny pozostaje tylko wewnetrznie dla kompatybilnosci.

Internet: istniejace polaczenie Allegro pobiera katalog po dokladnym numerze
czesci. Serwer odrzuca niedokladne dopasowania i nie ufa zrodlom podanym
przez przegladarke. Brak katalogu nie zatrzymuje analizy OCR, ale wynik
zawiera ostrzezenie. Nie jest to pelna wyszukiwarka WWW ani potwierdzenie
producenta. Klucze Allegro nigdy nie trafiaja do modelu.

Wyszukiwanie WWW jest obslugiwane po stronie serwera przez Brave Search.
Wymaga sekretu `BRAVE_SEARCH_API_KEY` na Workerze; brak sekretu jest jawnie
pokazywany w panelu i raporcie. Nie ma nowego trybu ani fallbacku do OpenAI.
Do wyszukiwarki trafia wylacznie dokladny numer z OCR/formularza, bez zdjec,
komentarzy, cen i kluczy portali. Maksymalnie dwa zapytania i cztery zrodla,
limit czasu/rozmiaru, cache i limit na konto. Przekierowania sa odrzucane.
Serwer nie otwiera adresow zwroconych przez model; przekazuje mu tylko
tytuly i krotkie fragmenty wynikow z dokladnym dopasowaniem numeru.
Nie omijamy CAPTCHA i nie uznajemy blokady wyszukiwarki za pusty sukces.
Konfiguracja sekretu nie wymaga zmiany programu na komputerze z kartami.

Przycisk `Sprawdz WWW` wykonuje po stronie serwera test po publicznym
numerze `98221SG230` i pokazuje dokladne zrodla. Rozroznia brak klucza,
odrzucenie uprawnien, limit i brak dopasowania od gotowych wynikow.
Nie uruchamia modeli i nie tworzy ani nie zapisuje zadania aukcji.
Test jest uwierzytelniony, chroniony kontrola origin i tym samym limitem
oraz cache co normalne wyszukiwanie. Nie zwraca wartosci klucza.

Lokalny prompt nie przekazuje zastepczych tytulow typu `Czesc 66` jako
poprawnej nazwy. Wymaga oddzielnej nazwy, tytulu i opisu, niezaleznie od
brakujacej ceny/kategorii. Gdy model pominie opis, ale zwroci nazwe z
zaakceptowanym pochodzeniem, serwer moze zbudowac prosty opis z tej nazwy,
OEM i oznaczen dostawcy. Nie dopisuje stanu, zgodnosci ani ceny. Bez nazwy
zwraca jawnie wynik czesciowy, nie fikcyjna kompletna aukcje. Znane formaty
Bosch sa oddzielane od OEM auta, nawet jesli OCR blednie oznaczyl je `oem`.

Testy regresji: `test-local-listing-trial.mjs`, `test-local-web.mjs`,
`test-local-listing-trial-browser.mjs`, `test-background-ai-browser.mjs`.
Testy WWW uzywaja atrap; nie potwierdzaja waznosci realnego klucza Brave.

Wyniki o plikach kalibracji, firmware i dumpach sa umieszczane za
wynikami o fizycznych czesciach. Wszystkie piec wynikow pierwszej
odpowiedzi jest ocenianych przed wyborem czterech zrodel dla modelu;
nie wymaga to dodatkowych zapytan API. Samo wystepowanie numeru w ofercie
pliku nie oznacza, ze sfotografowany przedmiot jest plikiem.
Walidator dopuszcza dokladny URL dostarczonego zrodla jako dowod,
normalizujac go do wewnetrznego ID. Obce adresy sa nadal odrzucane.
Przy pominietej nazwie moze odzyskac podstawowy typ sterownika/panelu
z jednoznacznej frazy w tytule fizycznej czesci z dokladnie tym samym
odczytanym numerem. Konflikt typow lub zrodla wylacznie plikowe nie
upowazniaja do takiego odzyskania. Nie dopisuje to zgodnosci, stanu ani ceny.

Lokalny szkic zawiera tez `application` (marka i model, nie ID dawcy).
Model ma przygotowac tytul: nazwa czesci + potwierdzona marka/model + OEM.
Serwer sprawdza model auta w wybranym przez sprzedawce dawcy, komentarzu
lub tytule fizycznej czesci po dokladnym odczytanym numerze. Nie korzysta
do tego z ofert plikow. Nie ustawia przy okazji przypadkowego vehicleId.
Proste modele literowo-numeryczne z nazwa marki, np. Fiat 500L, mozna
odzyskac z jednoznacznego tytulu zrodla nawet przy pominietym polu modelu.
Opis rozroznia `Auto dawca` i `Zastosowanie wg zrodla`. Reczne dane nadal
chroni formularz; silnikow i rocznikow nie dopisuje sie bez potwierdzenia.
Przy limicie 75 znakow skraca sie nazwe czesci, nie model ani numer OEM.
Zmiana nie wymaga aktualizacji programu na drugim komputerze ani migracji.

Jezyk i styl lokalnego szkicu: polski z polskimi znakami, krotki opis
sprzedawcy zamiast artykulu o produkcie. Lokalna kolejka pobiera te same
wlasne wzorce Allegro danej kategorii przez `memory.loadStyle` co sciezka
OpenAI, takze po dopasowaniu nowej kategorii. Serwer zachowuje maksymalnie
dwa wzorce kategorii i dwa najblizsze przyklady biezacej sesji; kazdy opis
wzorca jest ograniczony do 1200 znakow. Instrukcje sprzedawcy maja
pierwszenstwo przed wzorcami, a wzorce potwierdzaja tylko styl, nie fakty.
Nie kopiuje sie cudzych aut, OEM, cen, wysylki, gwarancji ani sprawnosci.
W tresci oferty nie zamieszcza sie diagnostyki zrodel i odczytu etykiety.
Znane obce nazwy sterownikow sa tlumaczone bez zmiany producenta lub
numeru; obcy/ponad 1500-znakowy wygenerowany opis ma krotki polski
fallback z zachowaniem rozpoznanej czesci. Reczne opisy sa nadal chronione.

Lokalna analiza odrzuca jako nazwe takze `Czesc uzywana` oraz tytuly
zlozone tylko z numeru i takiego ogolnika. Fragmenty dluzszych oznaczen
(np. `150800` przy odczytanym `150800-3650`) nie sa samodzielnymi
kandydatami na OEM ani zapytaniami wyszukiwarki. Pelen odczyt pozostaje.
Przy ponowieniu lokalnym poprzedni automatyczny numer/tytul/opis nie sa
przekazywane jako recznie potwierdzone fakty. Numer moze zostac zastapiony
tylko jesli nadal jest identyczny z poprzednim automatycznym wpisem i
nie zmienil sie podczas zadania. Reczne numery i tryb OpenAI bez zmian.
Wynik bez nazwy/opisu ma status czesciowy, nie komunikat pelnego sukcesu.

Ponizsze sekcje dokumentuja poprzednie etapy i pliki zachowane do wycofania;
ich przyciski i dodatkowe wybory nie sa juz aktualna instrukcja obslugi.

## Zwykle Wypelnij AI bez OpenAI

W Opcjach AI wybierz `AI: moj komputer (zdjecia i opisy)`. Zwykly przycisk
oraz kolejka zaznaczonych aukcji korzystaja wtedy z lokalnego OCR i modelu
tekstowego. Checkbox wypelniania pustych pol i ochrona recznych wartosci
pozostaja bez zmian. Brak internetu/katalogu i transkrypcji nagran.
Nie ma platnego fallbacku, selektora OEM ani ponownej analizy przez OpenAI.
Niedostepny lub niewlaczony model tekstowy zatrzymuje kolejke przed OCR.
Wybor silnika jest zapisany lokalnie dla konta; zmiana jest blokowana
podczas pracy kolejki. Stary wybor samego OCR lokalnego pozostaje osobny.
Wymagana jest ta sama konfiguracja i zgoda urzadzenia z migracji 036,
ale normalna praca nie wymaga osobnego okna proby ani importu plikow.

## Pelna lokalna propozycja - opcjonalna proba

Migracja `036_local_listing_trial.sql` dodaje osobne prywatne tabele i RPC
do przetwarzania tekstu jednej aukcji. Stara kolejka OCR pozostaje bez zmian.
Domyslnie OFF. W panelu Komputer AI wlasciciel jawnie zezwala swojemu
urzadzeniu na odbieranie komentarza, zasad opisu i ograniczonego kontekstu
wybranej aukcji. Zgoda jest przypisana do urzadzenia i resetuje sie przy
ponownym utworzeniu klucza. Odlaczenie urzadzenia uniewaznia dostep.

`local-draft-worker.mjs` wymaga obecnego `komputer-ai.json` oraz osobnego
serwera tekstowego na `127.0.0.1:1235`. Importuje wspolne funkcje z
`local-photo-worker.mjs`, dlatego pobierz obydwa pliki. Nigdy nie otrzymuje
kluczy portali, Supabase lub OpenAI. Nie ma narzedzi ani uprawnien publikacji.
Przesyla wynik do serwera; serwer waliduje go wobec zapisanego kontekstu,
nie wobec danych dostarczonych w odpowiedzi przez model.

W pierwszej probie wymagany jest 1 wykonawca OCR. Nowy parametr
`--first-only` programu zdjec ignoruje drugi wpis konfiguracji bez zmieniania
oryginalnego pliku; brak parametru zachowuje stary tryb 1/2 kart.
Instrukcja, skroty i przycisk kopiowania dla drugiego GPT sa w panelu.

Przycisk `Pelna propozycja lokalna (proba)` jest w Opcjach AI. Czyta wszystkie
zdjecia lokalnym OCR, wykorzystuje poprawne zapisane odczyty, nie wywoluje
OpenAI OCR/selektora/analizy. Tytul, OEM, dodatkowe oznaczenia, opis i
pozostale pola pokazywane sa w osobnym oknie. Zastosowanie wymaga klikniecia
i potwierdzenia, chroni reczne pola i odrzuca zmieniony kontekst. Proba nie
nadpisuje chmurowej propozycji, nie uruchamia publikacji ani zmiany portali.

Model tekstowy NIE ma internetu/katalogu: wynik oznaczony jako
`catalogVerified:false`. Nie gwarantujemy trafnosci OEM, zastosowania ani
tej samej wiedzy co usluga chmurowa. Brak danych/listy kategorii daje puste
pole, a nie wymyslone ID. Potrzebny jest pomiar na prawdziwych etykietach.
Maks. 1 aktywny szkic, 6 prob/min, leasing 8 minut, TTL 20 minut.
Kontekst znika po odebraniu wyniku; cleanup obejmuje rowniez nowa kolejke.
Zalecane przygotowanie: `public/PROBA-PELNEJ-AUKCJI.md`.

Ponizszy opis dotyczy dotychczasowego trybu OCR, nie pelnej proby tekstowej.

Opcjonalny provider OCR zdjec. Nie zmienia publikowania, rezerwacji, VAT,
autorespondera, logowania ani formatu sesji. Dotychczasowy OpenAI pozostaje
domyslny. Opisy, transkrypcja i wyszukiwanie nadal dzialaja jak dotychczas.
Wybor lokalnego OCR nigdy nie uruchamia zapasowego OpenAI dla zdjec.

## Wdrozenie

1. Uruchom cala migracje `supabase/034_local_photo_ai.sql` w odpowiednim
   projekcie Supabase. Tylko nowe tabele i service-only RPC; bez modyfikacji
   danych sesji i rezerwacji. GitHub push nie wykonuje migracji.
2. Wdroz kod normalnym procesem GitHub -> Cloudflare.
3. Ustaw `LOCAL_PHOTO_AI_ENABLED=true` w Cloudflare. Brak zmiennej oznacza OFF.
4. Otworz `/panel/local-ai`, utworz klucz i pobierz `komputer-ai.json`.
   Nowy klucz uniewaznia poprzedni i anuluje jego zadania.
5. Na komputerze GPU pobierz z tej strony `local-photo-worker.mjs` oraz
   `URUCHOM-KOMPUTER-AI.cmd` do folderu z konfiguracja. Wymagany Node.js >=22.
6. W LM Studio zaladuj model wizyjny, wlacz serwer na `127.0.0.1:1234`.
   Nie zmieniaj portow obecnych integracji. CORS oraz Serve on Local Network
   pozostaja OFF. Nie otwieraj portow routera i nie dodawaj tunelu publicznego.
7. Uruchom CMD, wybierz numer modelu VL. Program nie wyladowuje ani nie
   konfiguruje innych modeli. Wybrany model moze zostac zaladowany przez JIT
   LM Studio; wybierz juz zaladowany VL, jesli nie chcesz zuzycia dodatkowego RAM.
   Przy wlaczonej autoryzacji LM Studio ustaw `LM_STUDIO_API_TOKEN` w srodowisku
   tego procesu. Nie jest wysylany na serwer Wystawiacza.
8. Odswiez status i w opcjach AI trybu Separatory / Z aplikacji wybierz
   `Zdjecia: moj komputer`. Klasyczny formularz bez AI pozostaje bez zmian.
   Pierwszy test: jedna aukcja, jedno ostre zdjecie, bez publikacji.

## Granice i prywatnosc

Komputer sam pobiera zadania przez HTTPS; nie otwiera zadnego portu.
Jego losowy klucz jest wazny 30 dni, w bazie przechowywany tylko jako SHA-256.
Klucz umozliwia tylko pobranie zdjec wlasnego konta i oddanie wyniku OCR.
Nie przekazujemy kluczy Supabase/OpenAI/Allegro, komentarzy, sesji ani innych kont.
Plik konfiguracji jest sekretem: nie commituj go i nie wysylaj na czat.
Brak CORS na endpointach workera; nie przyjmuja zadania z przegladarki.

Maks. 5 aktywnych zdjec na konto, do 30 nowych zadan na minute, domyslnie jedno przetwarzane naraz, obraz do 4 MiB
w base64. Leasing trwa 5 minut; spozniony lub obcy wynik jest odrzucany.
Kopia do lokalnego modelu jest zmniejszana do maks. 1280 px dluzszego boku
dla ograniczenia pamieci GPU; oryginal i rozdzielczosc OCR OpenAI bez zmian.
Zadanie wygasa po 20 minutach, regularne zadanie serwera usuwa wygasle wpisy.
Oryginaly nie sa zmieniane. Obraz w kolejce jest kasowany przy potwierdzonym
wyniku; przegladarka usuwa zadanie po odczycie/anulowaniu. Model moze miec
wlasne logi LM Studio: sprawdz jego ustawienia logowania osobno.
Po wylaczeniu flagi pozostaw `LOCAL_PHOTO_AI_ENABLED=false`, nie usuwaj jej,
aby sprzatanie kolejki nadal dzialalo. Usuwanie danych z kopii zapasowych
podlega zasadom Supabase. Nie deklarujemy przetwarzania calkowicie offline.

Wyniki sa ograniczone walidatorem istniejacego OCR. Zachowujemy czytelnosc
zwracana przez model (`clear` lub `uncertain`), tak jak w chmurowym OCR.
`clear` oznacza czytelny odczyt, nie potwierdzenie katalogowe. Nie mozna zagwarantowac
poprawnego odczytu OEM ani zgodnosci z autem. Lokalny model nie ma narzedzi
wyszukiwania, dostepu do plikow ani uprawnien publikacji.

Gdy OCR nie sklasyfikuje glownego numeru jako OEM, Wystawiacz wybiera go
niezaleznie od tworzenia opisu. Jeden kandydat jest wybierany bez dodatkowego
zapytania. Dla kilku oznaczen /select-number wysyla tylko tekst kandydatow
i wierszy do modelu BETA_OCR_MODEL (domyslnie gpt-4.1-mini), bez zdjec,
internetu, narzedzi ani zapisu odpowiedzi u dostawcy. To dodatkowe, krotkie
platne zapytanie tekstowe; obrazy lokalnego OCR nie trafiaja do OpenAI.
Model moze zwrocic tylko indeks istniejacego kandydata. Nie poprawiamy cyfr.
Przy niedostepnosci selektora dziala ujawniony wybor regulowy, rozrozniajacy
typowe numery katalogowe od dat, HW/SW i nazw modulow. Nie oznacza to
potwierdzenia katalogowego. Metoda, powod i potrzeba sprawdzenia sa w raporcie.
Reczny numer nie jest nadpisywany; tryb samych propozycji pozostaje zachowany.
Wybor jest zapamietywany dla tej samej listy OCR, a jego numer zapisywany
przed analiza tytulu i opisu. Blad suggest 502 nie cofa zapisanego numeru.

Lokalny OCR najpierw sprawdza kazde zdjecie jeden raz. Gdy cala aukcja nie
ma zadnego odczytanego numeru, wybiera najwyzej jedna fotografie z wierszami
zawierajacymi cyfry lub wykrytym kodem i probuje obrotow 180, 90 i 270 stopni.
Puste fotografie obudowy nie sa automatycznie odczytywane cztery razy.
Pierwszy odczyt z numerem zatrzymuje ponawianie. Kopie sa przygotowywane w
przegladarce; oryginaly i kolejnosc zdjec oferty nie sa zmieniane. Wyniki
sprzed tej strategii sa odczytywane ponownie. Nie jest to korekcja perspektywy
ani gwarancja skutecznosci OCR. Szczegoly AI pokazuja numery i wiersze etykiet.

## Wycofanie

W formularzu wybierz `Zdjecia: OpenAI`. W `/panel/local-ai` odlacz komputer.
Zatrzymaj CMD przez Ctrl+C. Zadna migracja wsteczna ani zmiana sesji nie jest
potrzebna. Do potwierdzenia na sprzecie pozostaje jakosc i czas odczytu GTX 1070;
testy z mockami nie zastapia tego kroku.

## Diagnostyka LM Studio

Aktualny program pokazuje staly kod bledu, np. `lm_projector`, `lm_no_vision`,
`lm_memory`, `lm_context`, `lm_timeout`, `lm_json`, `lm_output_limit`,
`lm_schema`. Ten sam kod i wskazowka trafiaja do Szczegolow AI danej aukcji.
Nie przesylamy surowych logow LM Studio, sciezek, tokenow ani tresci bledow
dostawcy. Stara kopia programu nie raportuje etapu: pobierz ponownie tylko
`local-photo-worker.mjs`, bez generowania nowego klucza, i uruchom ja z ta sama
konfiguracja. Brak czerwonego logu LM Studio nie potwierdza poprawnosci JSON
ani zgodnosci wyniku z walidatorem Wystawiacza. Nie ponawiaj calej listy,
dopoki proba jednej aukcji nie przejdzie.

Lokalny schemat numerow ma takie same limity znakow i dlugosci jak walidator.
Puste wpisy, nazwy producentow bez cyfr i inne wadliwe kandydatury sa pomijane
z ostrzezeniem; nie uzupelniamy ich ani nie poprawiamy znakow. Dowod w wierszu
etykiety, odrzucanie VIN i zakaz automatycznego wpisywania niepewnych numerow
pozostaja obowiazkowe. Walidator OpenAI nie zostal zmieniony.

Przetwarzane sa wszystkie przypisane zdjecia czesci. Blad formatu
jednego odczytu nie pomija kolejnych zdjec. Niekompletna seria ma jawne
liczniki sukcesow/bledow i nie uruchamia automatycznego wypelniania pol.
Ponowienie korzysta z zapisanych poprawnych odczytow tych samych plikow,
ale ponawia zdjecia z bledem. Brak przypisanego pliku blokuje udawanie
kompletnego odczytu. Awaria calego komputera (offline, autoryzacja, pamiec)
zatrzymuje serie z komunikatem; nigdy nie przelacza zdjec do chmury.

## Opcjonalnie dwie karty

Po migracji `supabase/035_local_photo_parallel.sql` panel Komputer AI pozwala
wybrac 1 lub 2 wykonawcow. Migracja domyslnie pozostawia 1. Bez niej stary
worker i stara konfiguracja dzialaja dalej; proba jawnego wlaczenia dwoch
zwraca blad z nazwa migracji. Zmiana trybu wymaga pustej aktywnej kolejki.
Nie trzeba obracac klucza ani modyfikowac sesji. Nowe kolumny dotycza tylko
tabel lokalnego OCR; stare RPC i ich protokol pozostaja zgodne.

Instrukcja dla komputera z kartami: `public/KOMPUTER-AI-DWIE-KARTY.md`.
Program v3 z opcjonalnym polem `workers` uruchamia dwie petle, kazda z
osobnym serwerem HTTP na 127.0.0.1. Serwery, modele i fizyczne przypisanie
GPU trzeba skonfigurowac na tym komputerze. Nie deklarujemy automatycznej
obslugi drugiej karty przez samo wskazanie portu.

Przegladarka pobiera szerokosc kolejki ze statusu wlasnego konta i uruchamia
maks. dwa odczyty. Numery, cache i rezultaty pozostaja przypisane do plikow,
a agregacja zachowuje ich kolejnosc. Blad globalny przerywa pozostale zadania
i czeka na usuniecie ich tymczasowych obrazow. Blad formatu pojedynczego
odczytu zachowuje dotychczasowe zasady niekompletnej serii. Jedna aukcja bez
kompletnego OCR nie otrzymuje automatycznych uzupelnien.

Nowa funkcja `local_photo_lanes` serializuje przydzial blokada wiersza
urzadzenia, ogranicza globalna liczbe aktywnych dzierzaw do 1/2 i jedna
dzierzawe na slot. Ten sam id/lease chroni odbior wyniku w oryginalnym RPC.
Stary worker tez zajmuje miejsce w limicie; nie uruchamiaj go razem z nowym.
Nie ma gwarancji dokladnie jednego obliczenia po awarii: po wygasnieciu
dzierzawy zdjecie moze byc odczytane ponownie, ale stary wynik jest odrzucany.

Kolejka aukcji ma jeden odczyt do przodu: gdy trwa analiza tekstowa aukcji A,
komputer moze juz czytac zdjecia nastepnej lokalnej aukcji B. Tylko jedna
aukcja jest przygotowywana do przodu, nadal maksymalnie dwa obrazy naraz.
OCR B zapisuje jedynie odczyt, nie pola formularza. Zastosowanie odbywa sie
dopiero w jej kolejce, po ponownej kontroli snapshotu. Przerwij AI anuluje
takze odczyt do przodu i czeka na usuniecie jego tymczasowych obrazow.
Analizy tekstowe pozostaja sekwencyjne; limity i koszt platnego API nie sa
zwiekszane przez spekulacyjne zapytania. Status rozroznia OCR, tekst i limit.

## Dokumentacja dostawcy

- https://lmstudio.ai/docs/developer/openai-compat/structured-output
- https://lmstudio.ai/docs/developer/core/server/settings

## Weryfikacja implementacji

Lokalny wybor modelu sprawdza najpierw cala liste pomocnicza (do 100 aut),
zanim kontekst modelu zostanie ograniczony do 12. Reczny selectedVehicleId
ma pierwszenstwo. Automatyczne dopasowanie wymaga marki i modelu/generacji
w komentarzu, recznym tytule lub odczycie etykiety; sama obecnosc auta na
liscie nie wystarcza. Nie wybieramy losowo przy kilku roznych modelach.
Numery OEM nie sa tu zamieniane na zgadywana marke.

Katalog po OEM nadal rozpoznaje sama czesc. Jego wyniki rowniez porownujemy
z pelna lista przed uruchomieniem Brave. Gdy znamy model z listy i typ
czesci, pomijamy wyszukiwarke WWW. Gdy model jest znany, ale typu czesci
nie udalo sie rozpoznac, WWW sluzy tylko identyfikacji czesci i nie zmienia
dopasowanego modelu. Brak lub niejednoznacznosc dopasowania pozostawia
dotychczasowe wyszukiwanie internetowe jako fallback.

Dopasowanie modelu nie przypisuje dawcy: vehicleId pozostaje null i nie
kopiujemy VIN, silnika ani innych danych konkretnego auta do opisu.
Raport i kontekst zadania zawieraja vehicleLookup oraz webPurpose.
Zachowanie obejmuja `test-local-vehicle-lookup.mjs` i testy enqueue/finish
w `test-local-listing-trial.mjs`, w tym liczniki faktycznych wywolan
zamockowanej wyszukiwarki. Brak dodatkowych opcji, migracji i zmian OCR.

Lokalny opis sprzedazy skladamy z walidowanych pol: nazwa, marka/model,
pelny numer, doslowny stan z komentarza lub zatwierdzonej pamieci i dodatkowe
oznaczenia czesci. Nie przenosimy swobodnego opisu modelu, ceny/rocznika
cudzej oferty, zrodel web-N ani komentarzy diagnostycznych do aukcji.
Nazwy popularnych podzespolow normalizujemy po tresci dokladnego zrodla;
zbieznosc kodu z produktem pozamotoryzacyjnym nie dowodzi nazwy czesci.
Surowy OCR nie jest zmieniany. Daty, napiecia i wieloslowne serie pozostaja
w odczycie, ale nie sa dopisywane hurtem do opisu jako dodatkowe numery.
Naglowek i jego pogrubienie odwzorowuja wzorzec wlasnej aukcji; niezatwierdzone
automatyczne opisy lokalne nie sa wzorcami nastepnych pozycji.

Dobor kategorii lokalnego AI uzywa nazwy podzespolu, synonimu i tytulu bez
OEM, sprawdza sciezke czesci samochodowych / car audio i buforuje udane
dopasowania. Nie wymysla ID kategorii. Nieudany odczyt parametrow lub druga
analiza nie usuwa juz dopasowanej kategorii; zachowujemy konkretny komunikat
bledu. Reczne kategorie pozostaja chronione. Dodatkowy filtr Ovoko dla
lokalnego modelu odrzuca m.in. turbine dla keyless i zaplon dla kamery;
standardowy formularz nie korzysta z tego filtra.

Regresje tresci i kategorii: `test-local-listing-trial.mjs`,
`test-local-listing-categories.mjs`, `test-local-listing-trial-browser.mjs`.
Testy opieraja sie na zanonimizowanych przypadkach, nie pobieraja platnych
wynikow wyszukiwarki i nie publikuja ofert.

Most wewnetrzny do Allegro musi kierowac odczyt `/api/catalog-products`
na rzeczywisty handler `/api/allegro/catalog-products`. Test enqueue
sprawdza pelny adres przekazanego Request i dane katalogowe zadania.
Poprawne tlumaczenie nazwy z istniejacego zrodla nie musi miec wspolnych
slow z obcojezycznym tytulem. Szczegolowe opisy maja pierwszenstwo nad
ogolnym "center console" lub "relay" dla tego samego oznaczenia; nadal
nie rozstrzygamy sprzecznych szczegolowych typow. Uwzgledniamy opis wyniku
wyszukiwarki, gdy sam naglowek zrodla jest zbyt ogolny. Nie ma tabeli
wymuszajacej nazwe na podstawie konkretnych numerow OEM.

Testy `test-local-photo-ai.mjs`, `test-local-photo-ai-browser.mjs` oraz
`test-local-photo-ai-db.mjs` obejmuja walidacje, konta, tokeny, leasing,
odlaczenie, TTL, kolejke, brak fallbacku i oddzielenie cache providerow.
Baza testowa jest osobnym tymczasowym PostgreSQL, bez danych produkcyjnych.
Tryb dwoch wykonawcow obejmuja dodatkowo `test-local-photo-parallel.mjs`,
`test-local-photo-parallel-sql.sql` i przypadki dwoch jednoczesnych odczytow
oraz anulowania obu obrazow w tescie przegladarkowym. Testy nie potwierdzaja
wydajnosci GTX 1070 / RX 580 ani konfiguracji runtime'u drugiego komputera.
Regresje: `test-beta-api.mjs`, `test-background-ai-browser.mjs` oraz
`test-inventory-batch.mjs`; TypeScript, ESLint i build.

Nie potwierdzono pelnego E2E publikacji: stary `test-listing-tools-browser.mjs`
ma nieaktualny fixture (nie serwuje wspoldzielonych skryptow, w tym
`invoice-options.js`). Tymczasowe rozszerzenie fixture przechodzi inicjalizacje,
ale zatrzymuje sie na nieobslugiwanym zapisie sesji przed publikacja; zmiana
fixture nie jest czescia tej poprawki. Testy nowego modulu oraz kolejek AI
korzystaja z aktualnych zasobow. Nie wykonano prawdziwego wystawienia oferty
ani testu GPU na drugim komputerze.

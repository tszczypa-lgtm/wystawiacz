# Wspolne rozpoznanie aukcji

## Poprawka zgodnosci 2026-12-14

Faktura i VAT PL sa w jednym kompaktowym rzedzie (kontrolki 30 px).
Ostatni reczny wybor zapisujemy w localStorage osobno dla konta Wystawiacza
(UUID wlasciciela, nie login Allegro). Nowy/czysty formularz korzysta z tego
wyboru. Odtworzenie aukcji zachowuje jej jawne ustawienia i nie zmienia
preferencji nowych ofert. Nie przenosimy zagranicznych stawek z otwartej
aukcji do domyslnych ustawien innych produktow. Pozne odczytanie konta
nie nadpisuje odtworzonego formularza ani nowszego recznego wyboru.
Przy zablokowanej pamieci przegladarki edycja nadal dziala bez trwalej
preferencji. Ta pamiec domyslnego wyboru nie jest synchronizacja serwerowa.

Faktura i stawka VAT sa osobnymi polami Allegro. Nowe aukcje z formularza,
separatorow i nowe pozycje telefonu dziedzicza jawne `invoice:VAT` oraz
`taxSettings:{subject:GOODS,rates:[{rate:23.00,countryCode:PL}]}`.
Pole VAT PL obok faktury pozwala wybrac 23/8/5/0% lub brak deklaracji.
Nie doliczamy VAT ponownie do ceny brutto. Przy zwyklej stawce nie wysylamy
wymyslonej podstawy zwolnienia (`exemption`). Allegro nadal weryfikuje,
czy wskazana kombinacja jest dostepna w kategorii; nie ma ponowienia bez VAT.
Przy odczycie/kopiowaniu zachowujemy zapisane taxSettings, w tym kraje
zagraniczne. Starszej sesji bez deklaracji nie przypisujemy po cichu 23%:
stawke wybiera sie w polu VAT PL. Juz opublikowanych ofert nie zmieniamy
automatycznie; edycja podatku na nich pozostaje zablokowana w formularzu.
Dokumentacja: https://developer.allegro.pl/documentation#operation/createProductOffers

Konflikty STANDARD: checkpoint zawiera teraz bazowy payload przypisany
do potwierdzonej wersji. Po 409 odczytujemy aktualny zapis. Jezeli odpowiada
wyslanej tresci (utracone potwierdzenie) lub niezmienionej bazie (nowszy
numer wersji bez zmiany tresci), mozna bez nadpisywania obcej pracy
potwierdzic wersje i kontynuowac CAS. Porownania ignoruja kolejnosc kluczy
JSON i savedAt, ale nie ignoruja zmian aukcji, opisu, cen ani identyfikatorow.
Rzeczywiste roznice nadal nie sa automatycznie rozstrzygane. Przy Otworz/Nowa
uzytkownik moze potwierdzic przejscie z zachowaniem osobnego, niezmiennego
checkpointu `owner:recovery:session:uuid`. Historia i odzyskiwanie pokazuje
go jako Kopia sprzed rozstrzygniecia konfliktu; mozliwy jest eksport JSON.
Pozniejsze otwarcie tego samego ID nie nadpisuje tej kopii. Serwerowy zapis
nie jest zmieniany podczas takiego otwierania; aktualna publikacja wymaga
ponownego sprawdzenia danych. Zmiany formularza podczas zabezpieczania
kopii anuluja przejscie. Nie ma resetowania rewizji ani wymuszonego PUT.

Sciezka bez skonfigurowanego Ovoko nie dopisuje ani nie przestawia
`ovokoListing` przy publikacji Allegro. Dotyczy kolejki i samego wykonania:
pomijamy rowniez preflight, notatki i publikacje Ovoko. Zapisane dane kanalu
pozostaja nienaruszone na wypadek przyszlego ponownego polaczenia.
Blad potwierdzenia sesji zawiera teraz rzeczywisty komunikat autozapisu
i status HTTP, zamiast samego ogolnego komunikatu przy Allegro.
Test `test-session-speed-workflow` obejmuje STANDARD bez Ovoko: zapis,
kilkukrotne przejscie Nowa/Otworz, publikacje, zachowanie starej konfiguracji
oraz odmowe HTTP 503 bez publikacji i bez utraty niezapisanej lokalnej pracy.
Dokladna przyczyna zgloszonego problemu klienta wymaga nadal komunikatu
z jego okna Sesje; czysta konfiguracja testowa przechodzila juz przed zmiana.

Druga diagnoza, potwierdzona w otwartym oknie produkcyjnego STANDARD:
`Nie wysylamy pustego formularza startowego` blokowalo Otworz i Nowa sesja.
Domyslne pola dostawy/katalogu moga przyjsc po inicjalizacji, przez co pusty
formularz ma inny fingerprint bez zadnej edycji uzytkownika. Przy przelaczaniu
takiego formularza zachowujemy checkpoint, pomijamy pusty PUT i pozwalamy
przejsc dalej. Zwykly save nadal nie wysyla niejawnego pustego formularza.
Nie omijamy konfliktow, nieudanego zapisu niepustej pracy ani kontroli konta.
Przycisk Nowa sesja zamyka okno dopiero po udanym zapisie nowej sesji.
Regresja klika rzeczywiste przyciski Otworz/Nowa po poznym zaladowaniu
domyslnych pol; sprawdza zamkniecie okna, brak pustego PUT, stary zapis
125 aukcji oraz zachowanie blokad przy konflikcie/offline.

Starsze pozycje z czesciowym `ovokoListing` (np. tylko `enabled:false`
i `target:allegro`) sa odczytywane z domyslnymi brakujacymi polami.
Nie usuwamy pozycji, potwierdzen publikacji, nazw zdjec ani pozostalych
metadanych. Nieprawidlowe jawne wartosci i powtorzone ID nadal sa odrzucane.
Porownanie synchronizacji traktuje brakujaca opcje faktury jako dotychczasowe
`VAT`, bez przepisywania starych rekordow ani falszywego konfliktu.
Nazwa sesji w katalogu jest przyciskiem; STANDARD pokazuje bledy rowniez
wewnatrz okna sesji. Zapis faktury obejmuje pozycje i aktywny formularz.
Ta poprawka nie wykonuje migracji SQL, kasowania sesji ani zmian na portalach.
Edycja juz opublikowanej oferty nie zmienia automatycznie rodzaju faktury.

Weryfikacja: `test-legacy-session-settings`, `test-standard-cloud-sessions`,
`test-shared-listing-sessions`, `test-unified-sessions-browser`,
`test-unified-session-workflow-browser`, `test-session-speed-workflow`,
`test-session-rollover-atomicity`, `test-publishing` i `test-workspace-server`
przeszly na lokalnych danych testowych. Nie wykonywano publikacji na zywo.
Starszy `test-approved-workspace` zatrzymuje sie przy oczekiwaniu zapisu
z nieprawidlowym tokenem `test` (linia 279); dalsze asercje nadal zakladaja
usuniety przelacznik opcjonalnego autozapisu. Ten test wymaga osobnego
dostosowania do obecnego stalego autozapisu; nie uznano go za zaliczony.

Tryb produkcyjny z aplikacji / separatorow zapisuje dane listy i wyniki AI
w `workspace_sessions`, na uwierzytelnionym koncie Wystawiacza. Zdjecia
i nagrania nadal sa lokalne. Zamknieta Beta pozostaje odizolowana.
Nie potrzeba nowej migracji: wykorzystujemy tabele i wersjonowane RPC z 004.

- Po wdrozeniu otworz na pierwszym komputerze poprzednia lokalna prace
  (Sesje / Biezaca praca / Wznow poprzednia prace). Nie czysc danych witryny.
- Autozapis przesle rozpoznane pola bez ponownego wywolywania AI.
- Na drugim komputerze otworz te sama sesje telefonu i jej folder zdjec.
  Import pobierze uzupelnienia z konta przed tworzeniem pustych pozycji.
- Inne listy mozna otworzyc przez Sesje / Otworz z konta.
- Oba komputery musza korzystac z tego samego konta firmy. Inne konta nie
  otrzymuja dostepu do listy, nawet znajac jej identyfikator.
- Przy konflikcie wersji zapis zostaje zatrzymany. Zachowaj lokalny JSON
  przed otwarciem wspolnej wersji. Nie ma automatycznego nadpisywania
  roznych recznych poprawek. To nie jest edytor czasu rzeczywistego.

Sesja telefonu ma deterministyczny UUID SHA-256 z osobna przestrzenia nazw.
Zapis obejmuje wszystkie pola produktu (rowniez OEM, opis, propozycje AI,
oznaczenia zdjec i identyfikatory publikacji), ale bez obiektu `image`.
Nowe endpointy `/api/workspace/tool-session` akceptuja format Bety;
stabilny format i listy pozostaja osobne. Zapis korzysta z istniejacego
CAS `revision`, limitu 5 MB i historii poprzednich wersji.

Testy:

```text
node scripts/test-shared-listing-sessions.mjs
node scripts/test-shared-listing-api.mjs
node scripts/test-shared-listing-browser.mjs
node scripts/test-beta-browser.mjs
```

Testy przegladarki wymagaja `PLAYWRIGHT_MODULE` wskazujacego modul Playwright.
Korzystaja z lokalnych atrap API, bez platnych wywolan AI i bez publikacji.

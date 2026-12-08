# Wystawiacz Mobile 0.2.4

Osobny projekt Expo/React Native, niezalezny od wdrozenia Cloudflare. Project ID:
`133a4035-85cd-4246-8ce4-22f3ac8f0266`, slug `tymo`. ID jest publiczne, nie jest tokenem.
Identyfikatory Android/iOS `pl.wystawiacz.mobile` sa wstepne; dostepnosc w sklepach nie zostala potwierdzona.

## Funkcje

- Ekran glowny z kontem oraz dwoma wejsciami: Przygotuj aukcje i Lista czesci. Aparat nie uruchamia sie na ekranie glownym. Powrot przyciskiem lub systemowym Wstecz nie usuwa sesji.
- Lista: wyszukiwarka i Opcje nad pelnoekranowa lista. Filtry, odswiezanie i historia w opcjach; wycofanie pojawia sie dopiero po zaznaczeniu. Przewijanie dodaje kolejne pozycje po 20, odswiezanie gestem w dol. Wiersze sa zwarte, tytul do dwoch linii.
- Aparat: Opcje na gorze, mikrofon bezposrednio obok komentarza, duzy podglad i duza okragla migawka na dole. Osobny rzad Poprzednia / Zdjecia (liczba) / Usun / Nastepna. Nastepna przechodzi do istniejacej aukcji, nowa tworzy tylko na koncu; cofanie nie duplikuje aukcji. Zdjecia otwieraja tylko biezaca aukcje z mozliwoscia odpiecia wybranego zdjecia; Usun odpina ostatnie po potwierdzeniu. Oryginaly galerii pozostaja bez zmian. Sesje i dodatkowe akcje znajduja sie w opcjach.
- Opcje aparatu: lampa off/auto/on, latarka, zoom, aparat przedni/tylny, siatka oraz dotychczasowe kadrowanie. Lampa i latarka sa wylaczone dla aparatu przedniego; latarka wylacza lampe przy zdjeciu. Dostepnosc zalezy od sprzetu. Opcja Otworz aparat telefonu uzywa systemowego aparatu, zachowuje powiazanie z czescia i automatyczny zapis kopii WYST do galerii.

- Natywny aparat tylny, JPEG quality=1, bez klatki z przegladarki i bez base64 w stanie React.
- Trwala kopia pliku w katalogu dokumentow aplikacji, SHA-256 oryginalnych bajtow oraz automatyczne dodanie do galerii przez MediaLibrary Asset.create po zgodzie na zapis. Brak szerokiego odczytu galerii/video. Sukces galerii wymaga potwierdzonej odpowiedzi natywnej.
- Kolejne czesci, edytowalny komentarz, podglad zdjec, odpiecie wybranego lub ostatniego. Kopie galerii i lokalne oryginaly nie sa kasowane przy odpinaniu; komunikat mowi o tym wprost.
- Lokalny zapis danych w dwoch naprzemiennych plikach. Nieczytelne oba zapisy nie sa automatycznie nadpisywane nowa pusta sesja.
- Logowanie kontem Wystawiacza. Haslo nie jest zapisywane, odswiezanie sesji korzysta z systemowego SecureStore. Lokalne dane kazdego konta sa oddzielone; zdjecia mozna robic takze offline.
- Jedna lista sesji konta, scalona z kopiami offline po identyfikatorze, nie nazwie. Automatyczny zapis podzialu i komentarzy na serwer jest stale wlaczony. Sesje komputerowe bez zapisu aparatu maja bezpieczny podglad danych, bez tworzenia fikcyjnych zdjec. Zapis korzysta z rewizji i odczytu potwierdzajacego. Konflikt nie nadpisuje zmian. Nie wysylamy zdjec ani nowych nagran audio.
- Natywne dyktowanie komentarza z podgladem tekstu. Usluga telefonu wymaga jednorazowej zgody na mozliwe przetwarzanie glosu przez Google/Apple. Tryb tylko lokalny odmawia pracy, jezeli telefon nie gwarantuje takiego rozpoznawania. Nie zapisujemy plikow dzwiekowych.
- Pelne zdjecie aparatu lub poziomy srodkowy kadr 4:3 przy pionowo trzymanym telefonie. Import systemowym wyborem galerii tworzy osobne kopie WYST do powiazania z komputerem; oryginalow nie zmieniamy. Brak szerokiego odczytu galerii.
- Udostepnianie oryginalnych bajtow zdjec w paczkach ZIP do 60 MB oraz awaryjnego manifestu JSON. Przy eksporcie sprawdzamy SHA-256. Na komputerze normalny import bierze sesje i komentarze z serwera, a zdjecia ze wskazanego folderu; JSON nie jest wymagany.
- Lista czesci Allegro/Ovoko ze wspolnym wyszukiwaniem nazwy i numeru, filtrami kanalow, stronicowaniem po 20 oraz zaznaczaniem. Wycofanie wymaga potwierdzenia docelowych kanalow. Historia operacji jest trwala, niepewny wynik mozna sprawdzic bez ponowienia wysylki. Obowiazuja istniejace blokady wlasnosci i grup zapasu.
- Te same czyste funkcje laczenia list i walidacji co w wersji webowej. `node scripts/sync-native-inventory.mjs` generuje lokalne kopie dla samodzielnego archiwum EAS; test pilnuje ich zgodnosci.

## Aktualizacja i istniejace dane

### Przygotowanie do Google Play (zmiany po APK 0.2.3)

Kod zawiera publicznie dostepne ekrany Prywatnosc i dane / Usun konto i dane oraz linki w zarzadzaniu kontem. Strony `/prywatnosc-aplikacji` i `/usun-konto` nie wymagaja logowania. Zgloszenie usuniecia to przygotowanie wiadomosci na biuro@tymogarage.pl, nie automatyczne kasowanie ani potwierdzenie wyslania. Alternatywny adres jest widoczny, gdy nie ma klienta poczty. Obsluga musi rzeczywiscie weryfikowac i realizowac te zgloszenia w istniejacym recznym procesie, uwzgledniajac wspolne konto, powiazanych dostawcow, wymagane wyjatki retencji i potwierdzenie dla uzytkownika.

Te zmiany sa przygotowane do APK 0.2.4 (Android versionCode 7). Uzytkownik zlecil build APK, bez AAB i bez wysylania do Google Play. Publiczne strony prywatnosci i usuwania konta zwrocily HTTP 200 podczas kontroli 2026-12-08. Pakiet i istniejacy klucz podpisujacy pozostaja bez zmian. Nadal pozostaja deklaracje Play Console, rzeczywiste dane do konta demonstracyjnego, materialy sklepu i walidacja wynikowego AAB (API docelowe, uprawnienia, biblioteki natywne/16 KB). Zmiany informacyjne nie stanowia potwierdzenia pelnej zgodnosci z zasadami Google ani przegladu prawnego.

Instalowac APK na istniejacej aplikacji, z tym samym podpisem, bez odinstalowania i kasowania danych. Wersja 0.2.3 ma Android versionCode 6. Dzialajaca poprawka kopiowania i zapisu galerii z 0.1.1 zostaje zachowana; uzytkownik potwierdzil jej dzialanie na telefonie. Nowe ustawienia aparatu sa opcjonalne, wiec zapisane ustawienia 0.2.0 nie wymagaja migracji.

Stary zapis 0.1.1 jest importowany lokalnie bez kasowania plikow. Po zalogowaniu przycisk Przypisz stare sesje z telefonu wymaga potwierdzenia konta. Sesja nie jest automatycznie przypisywana innemu kontu. Oryginaly galerii pozostaja bez zmian. Nieczytelnych zapisow nie zastepujemy pusta lista.

To rozszerzenie aplikacji mobilnej, nie przebudowa standardowego wystawiania na komputerze. Publikacja ofert i AI pozostaja w obecnym Wystawiaczu. Natywna lista mobilna sluzy do przegladania i wycofywania, jak poprzednia mobilna wersja webowa. Nowych migracji bazy nie wymaga.

## Logowanie i build

1. Otworz `EXPO.cmd`, wybierz 1 i zaloguj sie w przegladarce na konto posiadajace projekt. Nie wysylaj hasla/tokena w rozmowie. Sam wpis ID w app.json nie dowodzi uprawnien do projektu; sprawdza je `eas project:info` po logowaniu.
2. Opcja 2 pokazuje konto i projekt. Slug `tymo` wynika z ekranu onboardingu; trzeba go porownac z wynikiem zdalnym.
3. Dopiero potem opcja 3 tworzy testowy APK. Osobne potwierdzenie ostrzega o limicie/koszcie buildu. Nie uruchamia publikacji do sklepu. Instalacja APK/realny aparat wymagaja fizycznego Samsunga.
4. Profil development wymaga Metro (opcja 4); profil preview to samodzielny APK bez serwera programistycznego. iOS preview wymaga konta Apple, podpisu i rejestracji urzadzenia. TestFlight/App Store to osobny etap.

Standardowa instalacja w folderze `mobile`: `npm ci`; kontrola typow: `npm run typecheck`.
Nie uruchamiac ponownie create-expo-app ani eas init nad tym projektem. Webowy package.json i lockfile sa niezalezne. Webowy tsconfig/eslint pomijaja mobile.

Na tym komputerze instalacja npm bezposrednio w katalogu projektu zwracala EPERM. Lokalne zaleznosci przygotowano przez instalacje w katalogu tymczasowym i kopie w ramach tej samej sesji narzedzia. To obejscie lokalnego instalatora, nie element buildu w chmurze.

## Weryfikacja i granice

Build APK 0.2.4 `747ba8d4-8e18-4930-baf3-7affbca8781a` zakonczyl sie FINISHED 2026-12-08. Android versionCode 7, profil preview, niezmieniony pakiet i istniejacy klucz podpisujacy. Lokalnie przeszly testy natywnego manifestu, odzyskiwania/synchronizacji/konfliktow i ekranow, kontrola TypeScript oraz eksport Android/Hermes (691 modulow). Nie testowano na fizycznym telefonie. APK: https://expo.dev/artifacts/eas/J1hcNfKPBXT5I1eri2fKTxpO__UP66IX34bU5vT_Et0.apk .

Build 0.2.3 `8ccf1f84-be86-4eaa-95d9-6fbaede4b814` zakonczyl sie FINISHED. Android versionCode 6, niezmieniony pakiet i istniejacy klucz podpisujacy. Testy katalogu sesji, konfliktow, autozapisu wielu lokalnych sesji, odzyskiwania offline, logowania i manifestu, TypeScript oraz eksport Android/Hermes (688 modulow) przeszly. Nie testowano na fizycznym telefonie. APK: https://expo.dev/artifacts/eas/8pmShlwy5aFbrk1TW1lbSjiBRW_w4HSXXjhFcGy_tUw.apk . Wspolny katalog wymaga wdrozenia nowego API; starszy serwer pokazuje jawny komunikat i tylko dotychczasowe sesje telefonu.

Build 0.2.2 `2ca1a220-f709-40b6-a95a-f1fe2ed3f5cc` zakonczyl sie FINISHED. Android versionCode 5, ten sam klucz podpisujacy. Testy ekranow obejmuja mikrofon obok komentarza, osobna dolna migawke, poprzednia/nastepna bez duplikatow, galerie tylko biezacej aukcji i potwierdzane usuwanie bez naruszania innych aukcji. Testy zapisu/synchronizacji/wycofywania, TypeScript oraz eksport Android/Hermes (687 modulow) przeszly. Sprzet i siec w testach sa symulowane; nowy uklad nie byl sprawdzony na fizycznym telefonie. APK: https://expo.dev/artifacts/eas/50EJLt5SPAa-HfeI_TUDivyTxJXaF6K-YIskZDC9q6U.apk .

Build 0.2.1 `6266178f-ee00-48b2-8bbe-c826c561aa2b` zakonczyl sie FINISHED. Android versionCode 4, ten sam klucz podpisujacy. Testy natywne obejmuja ekran glowny, bramke logowania listy, schowanie opcji, cztery akcje aparatu, uklad poziomy, przekazanie zoom/lampa/latarka/aparat do CameraView, siatke, systemowy aparat i dotychczasowe operacje na danych. TypeScript i eksport Android/Hermes (687 modulow) przeszly. Sprzet i siec w testach sa symulowane; nowy wyglad i sterowanie aparatem nie byly sprawdzone na fizycznym telefonie. APK: https://expo.dev/artifacts/eas/wohUutdI62hb6tytAT5q_CUYWV3B60FyBjPVNDmmwIs.apk . Nie zmieniano wersji webowej ani API.

Build 0.2.0 `f136c12b-683e-448a-9fc5-197181278047` zakonczyl sie FINISHED. Android versionCode 3, preview APK, istniejacy klucz podpisujacy. Lokalny eksport Android/Hermes (687 modulow), kontrola wersji zaleznosci Expo, npm 10.9.10 ci --dry-run, testy natywne i regresji mobilnej wersji webowej oraz kontrole TypeScript obu aplikacji przeszly. APK: https://expo.dev/artifacts/eas/OaJdP4kUZF-NSlwkC2NJRJepgdaS2OiyuAO4fERqjD0.apk . Nowych funkcji sprzetowych tej wersji nie potwierdzono jeszcze na fizycznym telefonie.

Poprawka 0.1.1 (Android versionCode 2): oczekiwanie na asynchroniczne File.copy przed odczytem rozmiaru i SHA-256, synchroniczny zapis malego manifestu sesji przed zmiana stanu UI oraz komunikaty rozrozniajace bledy kopii, sesji i galerii. Wersja 0.1.0 mogla odrzucic zdjecie jako nieprawidlowe z powodu rozmiaru odczytanego przed koncem kopiowania. Test z opozniona kopia odtwarza ten przypadek; nie oslabiono walidacji pustych/uszkodzonych plikow. Aktualizacje APK instalowac na istniejacej aplikacji (ten sam podpis), bez odinstalowania i kasowania danych.

Build poprawki 0.1.1 `579ae1ba-aa7f-4dc6-8c3e-d6a3d0a84ef7` zakonczyl sie FINISHED. Profil preview, ten sam klucz podpisujacy co 0.1.0, versionCode 2. Uzytkownik potwierdzil zapis do galerii. Podglad: https://expo.dev/accounts/tymo-garage/projects/tymo/builds/579ae1ba-aa7f-4dc6-8c3e-d6a3d0a84ef7 .

Kontrole 0.2.0: `test-native-mobile.mjs`, `test-native-workflows.mjs`, `test-native-screens.mjs` i TypeScript. Testy obejmuja odzyskiwanie dysku, migracje miedzy kontami, konflikty i edycje podczas synchronizacji, tozsamosc logowania, brak ponawiania niepewnego wycofania, oryginalne bajty ZIP oraz rzeczywiste komponenty React z atrapami urzadzenia i sieci. Test ekranow wymaga `NATIVE_RENDERER_MODULE` wskazujacego React Test Renderer 19.3.0. Te testy NIE zastepuja fizycznego sprawdzenia nowego dyktowania, kadrowania, uprawnien i galerii na konkretnym telefonie. iOS nie zostal zbudowany ani przetestowany.

`node scripts/test-native-mobile.mjs` z katalogu repo sprawdza ID projektu, profil APK, walidacje danych i przyjecie manifestu przez istniejacy walidator serwera. Nie testuje fizycznego aparatu, uprawnien systemowych, galerii ani chmury Expo.

Lokalnie przeszly: TypeScript aplikacji, publiczna konfiguracja Expo, skladnia helpera PowerShell i eksport Android JS/Hermes (652 moduly). Po logowaniu potwierdzono zdalny projekt `@tymo-garage/tymo` i utworzono klucz podpisujacy Androida na serwerze Expo.

Pierwszy build `60b672e4-e3ef-48ef-a21f-9cd1dd791aa9` (2026-12-02) po kolejce zakonczyl sie na npm ci: brak opcjonalnego peera typescript@5.9.3 w lockfile. Uzupelniono lockfile dla npm 10.9.10 uzywanego przez obraz Expo; glowny TypeScript aplikacji pozostaje 6.0.3. Test regresji pilnuje peera oraz braku lokalnych zaleznosci file/link. Nie jest to jeszcze potwierdzenie dzialania aparatu na telefonie.

Ponowny build Android preview 0.1.0 `10d9bfa5-893d-41c4-8cb5-5417c8816037` zakonczyl sie statusem FINISHED i wygenerowal APK. Czysta instalacja npm 10.9.10, test manifestu oraz TypeScript przeszly lokalnie. Podglad: https://expo.dev/accounts/tymo-garage/projects/tymo/builds/10d9bfa5-893d-41c4-8cb5-5417c8816037 . Wersja historyczna, zastapiona poprawka 0.1.1.

W sandboxie agenta Git/MSYS nie mogl utworzyc obiektu systemowego podczas plytkiego klonowania do archiwum. Uzyto obslugiwanego trybu EAS_NO_VCS=1 z EAS_PROJECT_ROOT ustawionym wylacznie na folder mobile. Archiwum ma ok. 111 KB i respektuje mobile/.gitignore (w tym wykluczenia .env, kluczy i node_modules). To lokalne zmienne procesu, nie globalne ustawienia uzytkownika.

Audyt poczatkowego lockfile: 20 zgloszen (3 high), w tym narzedziowe eas-cli/tar/ws. Nie uruchamiano `audit fix --force` ani nie obnizano automatycznie EAS CLI. Przed dystrybucja dla klientow potrzebny jest przeglad zaleznosci i rozwiazanie tych zgloszen; to nie jest potwierdzenie bezpieczenstwa wersji produkcyjnej.

Oficjalne API: https://docs.expo.dev/versions/latest/sdk/camera/ oraz https://docs.expo.dev/versions/latest/sdk/media-library/.

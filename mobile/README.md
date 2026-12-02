# Wystawiacz Mobile - pierwszy natywny etap

Osobny projekt Expo/React Native, niezalezny od wdrozenia Cloudflare. Project ID:
`133a4035-85cd-4246-8ce4-22f3ac8f0266`, slug `tymo`. ID jest publiczne, nie jest tokenem.
Identyfikatory Android/iOS `pl.wystawiacz.mobile` sa wstepne; dostepnosc w sklepach nie zostala potwierdzona.

## Co jest przygotowane

- Natywny aparat tylny, JPEG quality=1, bez klatki z przegladarki i bez base64 w stanie React.
- Trwala kopia pliku w katalogu dokumentow aplikacji, SHA-256 oryginalnych bajtow oraz automatyczne dodanie do galerii przez MediaLibrary Asset.create po zgodzie na zapis. Brak szerokiego odczytu galerii/video. Sukces galerii wymaga potwierdzonej odpowiedzi natywnej.
- Kolejne czesci, edytowalny komentarz, podglad zdjec, odpiecie wybranego lub ostatniego. Kopie galerii i lokalne oryginaly nie sa kasowane przy odpinaniu; komunikat mowi o tym wprost.
- Lokalny zapis danych w dwoch naprzemiennych plikach. Nieczytelne oba zapisy nie sa automatycznie nadpisywane nowa pusta sesja.
- Manifest zgodny z lib/mobile-capture.ts i formatem importera komputera. To zgodnosc formatu, NIE gotowa synchronizacja.

## Czego jeszcze nie ma

Logowania do konta Wystawiacza, wysylania sesji/komentarzy na serwer, wlasnego przycisku rozpoznawania mowy, wyboru kadru poziomego, listy czesci i wycofywania ofert. Tekst mozna na razie dyktowac mikrofonem klawiatury systemowej. Ekran jawnie pokazuje, ze sesja jest lokalna. To test aparatu, nie wersja dla klientow.

## Logowanie i build

1. Otworz `EXPO.cmd`, wybierz 1 i zaloguj sie w przegladarce na konto posiadajace projekt. Nie wysylaj hasla/tokena w rozmowie. Sam wpis ID w app.json nie dowodzi uprawnien do projektu; sprawdza je `eas project:info` po logowaniu.
2. Opcja 2 pokazuje konto i projekt. Slug `tymo` wynika z ekranu onboardingu; trzeba go porownac z wynikiem zdalnym.
3. Dopiero potem opcja 3 tworzy testowy APK. Osobne potwierdzenie ostrzega o limicie/koszcie buildu. Nie uruchamia publikacji do sklepu. Instalacja APK/realny aparat wymagaja fizycznego Samsunga.
4. Profil development wymaga Metro (opcja 4); profil preview to samodzielny APK bez serwera programistycznego. iOS preview wymaga konta Apple, podpisu i rejestracji urzadzenia. TestFlight/App Store to osobny etap.

Standardowa instalacja w folderze `mobile`: `npm ci`; kontrola typow: `npm run typecheck`.
Nie uruchamiac ponownie create-expo-app ani eas init nad tym projektem. Webowy package.json i lockfile sa niezalezne. Webowy tsconfig/eslint pomijaja mobile.

Na tym komputerze instalacja npm bezposrednio w katalogu projektu zwracala EPERM. Lokalne zaleznosci przygotowano przez instalacje w katalogu tymczasowym i kopie w ramach tej samej sesji narzedzia. To obejscie lokalnego instalatora, nie element buildu w chmurze.

## Weryfikacja i granice

`node scripts/test-native-mobile.mjs` z katalogu repo sprawdza ID projektu, profil APK, walidacje danych i przyjecie manifestu przez istniejacy walidator serwera. Nie testuje fizycznego aparatu, uprawnien systemowych, galerii ani chmury Expo.

Lokalnie przeszly: TypeScript aplikacji, publiczna konfiguracja Expo, skladnia helpera PowerShell i eksport Android JS/Hermes (652 moduly). Nie zbudowano natywnego APK ani nie potwierdzono konta zdalnego. `eas whoami` w srodowisku agenta zatrzymal sie na ograniczeniu dostepu do katalogu AppData; logowanie trzeba wykonac w zwyklym oknie przez EXPO.cmd.

Audyt poczatkowego lockfile: 20 zgloszen (3 high), w tym narzedziowe eas-cli/tar/ws. Nie uruchamiano `audit fix --force` ani nie obnizano automatycznie EAS CLI. Przed dystrybucja dla klientow potrzebny jest przeglad zaleznosci i rozwiazanie tych zgloszen; to nie jest potwierdzenie bezpieczenstwa wersji produkcyjnej.

Oficjalne API: https://docs.expo.dev/versions/latest/sdk/camera/ oraz https://docs.expo.dev/versions/latest/sdk/media-library/.

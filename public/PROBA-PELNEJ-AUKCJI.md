# Proba pelnej aukcji: GTX 1070 + RX 580

Cel: GTX odczytuje zdjecia, RX dostaje SAM TEKST oznaczen i kontekst
jednej aukcji. RX proponuje tytul, nazwe, OEM, numery dodatkowe (np. Bosch),
opis, strone, stan, cene, magazyn, auto, kategorie i parametry.
Brak danych oznacza puste pole, NIE zgadywanie. Model nie ma internetu
ani katalogu; wynik jest propozycja do sprawdzenia, nie potwierdzeniem OEM.
Nie obiecuj tej samej jakosci lub wiedzy co usluga OpenAI.

## Instrukcja dla GPT na komputerze z kartami

1. Nie zmieniaj modelu Coder, tokenow, oryginalnych zdjec ani starej konfiguracji.
   Nie pokazuj komputer-ai.json ani kluczy w odpowiedzi lub logach.
2. Najpierw zakoncz/anuluj aktywne analizy w Wystawiaczu. Zachowaj kopie
   konfiguracji. Zatrzymaj stary program OCR przez Ctrl+C dopiero po
   zakonczeniu zadan. Nie uruchamiaj dwoch kopii tego samego programu.
3. Na GTX 1070 zachowaj obecny model WIZYJNY i serwer 127.0.0.1:1234.
   Na RX 580 przygotuj osobny serwer tekstowy 127.0.0.1:1235, tylko
   Qwen3-4B-Instruct-2507-Q4_K_M.gguf. To model TEKSTOWY, nie do zdjec.
   Zrodlo: https://huggingface.co/lmstudio-community/Qwen3-4B-Instruct-2507-GGUF
   Zacznij od kontekstu 16384; pomierz pamiec, czas i dzialanie Vulkan na RX.
   Zweryfikuj faktyczne przypisanie obu serwerow do kart. Sam inny port
   nie przypisuje GPU. Nie deklaruj, ze serwery sa rozdzielone bez sprawdzenia.
   Jezeli uzyty LM Studio nie pozwala obsluzyc dwoch osobnych serwerow,
   zatrzymaj konfiguracje i ustal zgodny sposob uruchomienia. Nie przelaczaj
   dzialajacego OCR ani Codera w tle i nie otwieraj publicznych portow.
4. Pobierz z panelu Komputer AI do folderu z obecnym komputer-ai.json:
   local-photo-worker.mjs, local-draft-worker.mjs,
   URUCHOM-ZDJECIA-GTX.cmd, URUCHOM-PROBE-AUKCJI.cmd.
   Wymagany Node.js >=22. Nie generuj nowego klucza tylko dla aktualizacji.
5. W panelu Komputer AI wlasciciel uruchamia migracje 036_local_listing_trial.sql
   w Supabase, ustawia 1 wykonawce OCR oraz jawnie wlacza probe tekstowa.
   Zgoda obejmuje przesylanie komentarza, zasad opisu i ograniczonego kontekstu
   wybranej aukcji. Dotychczasowy klucz OCR NIE dostaje tego dostepu domyslnie.
6. Uruchom URUCHOM-ZDJECIA-GTX.cmd i wybierz obecny model VL.
   Parametr --first-only ignoruje drugiego wykonawce starej konfiguracji
   bez zmieniania pliku. Zwykly stary skrot nadal ma dotychczasowe zachowanie.
7. Uruchom URUCHOM-PROBE-AUKCJI.cmd i wybierz tekstowy Qwen na porcie 1235.
   Jesli lokalne API wymaga tokenu, uzyj LM_STUDIO_DRAFT_API_TOKEN tylko
   w srodowisku tego procesu. Token LM Studio nie jest wysylany na internet.
   Programy lacza sie WYCHODZACO HTTPS z Wystawiaczem. CORS, Serve on Local
   Network i przekierowania routera pozostaja OFF.
8. W Wystawiaczu w Opcjach AI wybierz raz "AI: moj komputer (zdjecia i opisy)".
   Potem uzywaj zwyklego "Wypelnij AI" oraz "Wypelnij AI zaznaczone".
   Sprawdzane sa wszystkie przypisane zdjecia; poprawne odczyty sa uzywane
   ponownie. Nie wywolujemy OpenAI, nawet gdy komputer jest offline.
   Zaznaczenie "Wypelniaj puste pola" dziala jak dotychczas i chroni reczne
   wartosci. Bez tego zaznaczenia wynik czeka w Opcjach AI.
   Internet i transkrypcja nagran sa w tym trybie wylaczone.
   Publikacja nigdy nie jest automatyczna. Zacznij od JEDNEJ aukcji.
9. Zmierz 20 etykiet: zgodnosc wszystkich znakow OEM, rozdzielenie dostawcy,
   poprawna nazwa, brak wymyslonej ceny/stanu/zastosowania, czas. Nie wlaczaj
   masowego uzupelniania na podstawie jednej udanej proby.

## Wycofanie

Wylacz probe tekstowa w panelu, zamknij tylko program proby, przywroc stary
program i konfiguracje OCR po zatrzymaniu aktywnych zadan. Nie usuwaj sesji
ani danych przegladarki. Migracja tworzy tylko prywatna, osobna kolejke
tekstowa; nie trzeba jej cofac, aby stary OCR dzialal.

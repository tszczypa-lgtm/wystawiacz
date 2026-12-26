# Komputer AI - jeden start

Jednorazowe przygotowanie na komputerze GTX 1070 + RX 580.
Codzienna obsluga: tylko START-KOMPUTER-AI.cmd. W Wystawiaczu tylko wybor
OpenAI / Moj komputer i zwykle Wypelnij AI. Nie wlaczaj osobnej proby.

1. Zachowaj komputer-ai.json i modele. Nie obracaj ani nie zmieniaj
   oryginalnych zdjec. Nie pokazuj klucza, konfiguracji lub danych sesji.
2. Dokoncz/anuluj stare zadania AI i zamknij stare programy kolejek Ctrl+C.
   Nie uruchamiaj starego programu rownoczesnie z nowym.
3. Rozpakuj komputer-ai.zip do folderu z obecnym komputer-ai.json.
   Pakiet nie zawiera i nie nadpisuje tego pliku. Wymaga Node.js >=22.
4. Zachowaj model wizyjny na GTX, lokalny serwer 127.0.0.1:1234.
   Na RX uruchom pobrany tekstowy Qwen3-4B-Instruct-2507-Q4_K_M,
   lokalny serwer 127.0.0.1:1235, kontekst 16384. Nie ruszaj Codera.
   Przy innych portach program bierze je z pierwszego i drugiego wpisu
   workers w obecnej konfiguracji. Zweryfikuj faktyczne przypisanie do GPU.
   Sam port nie wybiera karty. Nie zmieniaj dzialajacego modelu w tle.
   Gdy LM Studio nie pozwala na dwa osobne serwery, ustal obslugiwany
   sposob uruchomienia. Nie deklaruj gotowosci bez sprawdzenia.
5. Uruchom tylko START-KOMPUTER-AI.cmd. Modele rozpoznaje automatycznie.
   Nie pobiera modeli, nie przelacza GPU, nie otwiera portow publicznych.
   Serve on Local Network, CORS i porty routera zostaja OFF.
   Tokeny tylko lokalnie: LM_STUDIO_API_TOKEN dla zdjec,
   LM_STUDIO_DRAFT_API_TOKEN dla tekstu; nie wysylaj ich na czat.
6. W Opcjach AI wybierz Moj komputer. Przy pierwszym wyborze potwierdz
   przeslanie ograniczonego kontekstu aukcji do swojego komputera.
   Kolejki ustawia automatycznie: GTX zdjecia, RX opisy.
7. Sprawdz jedna aukcje, OEM, dodatkowy numer Bosch, tytul i opis.
   Pelna wyszukiwarka WWW nie jest podlaczona. Dane katalogu Allegro
   pobiera istniejace polaczenie konta, bez klucza OpenAI. Brak dopasowania
   nie uprawnia do wymyslania rocznika, ceny ani zgodnosci.
   Lokalny model nie gwarantuje jakosci duzego modelu OpenAI.

Wycofanie: zatrzymaj program Ctrl+C i wybierz OpenAI. Nie usuwaj sesji,
zdjec ani konfiguracji. Stare pliki zachowaj jako kopie; nie uruchamiaj
kilku programow na tej samej kolejce. Publikacja nigdy nie jest automatyczna.

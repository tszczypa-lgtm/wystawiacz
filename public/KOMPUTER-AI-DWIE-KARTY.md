# Komputer AI v3: GTX 1070 + RX 580 8 GB

## Zadanie dla GPT na komputerze z kartami

Przygotuj DWA niezalezne lokalne serwery wizyjne, jeden na GTX 1070,
drugi na RX 580. Nie zmieniaj Wystawiacza, bazy, sesji ani klucza.
Nie usuwaj obecnego modelu ani nie zmieniaj konfiguracji Codera.

1. Zapisz dotychczasowe ustawienia i zaczekaj na zakonczenie zadania.
   Zatrzymaj dotychczasowy program Komputer AI (Ctrl+C).
2. Sprawdz wersje LM Studio, dostepne runtime'y i identyfikatory GPU.
   Nie zakladaj, ze dwa zaladowane modele automatycznie trafia na rozne karty.
3. Przygotuj dwa zgodne z OpenAI API serwery:
   - http://127.0.0.1:1234 - tylko GTX 1070;
   - http://127.0.0.1:1235 - tylko RX 580.
   Oba musza udostepniac GET /v1/models i POST /v1/chat/completions,
   przyjmowac image_url data URI i json_schema (structured output).
   Dla AMD mozna wykorzystac lokalny serwer llama.cpp z Vulkanem, jesli
   LM Studio nie potrafi uruchomic dwoch niezaleznie przypisanych instancji.
   Uzywaj dokumentacji i --help faktycznie zainstalowanej wersji; nie zgaduj
   identyfikatorow GPU ani flag. Instalacje nowego oprogramowania uzgodnij
   z uzytkownikiem. Nie otwieraj LAN, CORS ani portow routera.
4. Kazdy model musi miec swoj zgodny modul wizyjny mmproj. Przetestuj oba
   na tej samej lokalnej etykiecie bez podawania numeru w pytaniu.
   Sprawdz obciazenie kazdej karty oddzielnie. Sam wzrost VRAM nie dowodzi
   rownoleglej analizy. Nie laduj dwoch modeli na obu kartach jednoczesnie.
5. Pobierz aktualny program local-photo-worker.mjs v3 ze strony Wystawiacza
   (menu Komputer AI), zachowujac obecny komputer-ai.json i skrot CMD.
6. W istniejacym komputer-ai.json zachowaj server i token BEZ ZMIAN.
   Dodaj tylko pole workers, uzywajac parsera JSON:

   "workers": [
     { "endpoint": "http://127.0.0.1:1234" },
     { "endpoint": "http://127.0.0.1:1235" }
   ]

   Opcjonalne pole model w kazdym wpisie moze zawierac dokladne id modelu
   zwrocone przez dany /v1/models. Bez niego program zapyta o wybor modelu.
   Nie wypisuj tokenu, calej konfiguracji ani kluczy w logach lub na czacie.
   Jezeli lokalne serwery wymagaja kluczy, uzyj zmiennych srodowiskowych
   LM_STUDIO_API_TOKEN i LM_STUDIO_API_TOKEN_2; nie dopisuj kluczy do URL.
7. Po stronie Wystawiacza administrator musi wczesniej uruchomic migracje
   supabase/035_local_photo_parallel.sql (po 034), a w menu Komputer AI
   wybrac 2 wykonawcow. Zmiana trybu jest blokowana przy aktywnych zadaniach.
   Nie generuj nowego klucza komputera: obecny dziala dla obu wykonawcow.
8. Uruchom JEDNA kopie URUCHOM-KOMPUTER-AI.cmd. Wybierz model dla kazdego
   serwera. Program sam uruchamia dwie petle gpu-1 / gpu-2. Nie uruchamiaj
   dodatkowej starej kopii programu. Testuj jedna aukcje z kilkoma zdjeciami.

## Jak to dziala

Przegladarka kolejkuje maksymalnie dwa zdjecia tej samej aukcji naraz.
Kazdy wykonawca otrzymuje inne zadanie, z osobnym id i dzierzawa.
Wyniki wracaja w kolejnosci zdjec, nawet jesli drugie skonczy sie pierwsze.
Wszystkie zdjecia pozostaja objete odczytem; nie wybieramy etykiety po pozycji.
Nie ma cichego przelaczenia zdjec na OpenAI. Opisy i wyszukiwanie tekstowe
dzialaja jak dotychczas. GPU, ktora zakonczy szybciej, bierze nastepne zadanie.
Awaria lokalnego serwera przerywa automatyczne uzupelnianie tej aukcji.
Zadanie moze zostac obliczone ponownie po wygasnieciu dzierzawy, ale stary
wynik nie moze nadpisac nowego. Przypisanie i kolejnosc zdjec sie nie zmieniaja.

## Powrot

Zakoncz zadania, zatrzymaj program, wybierz 1 wykonawce w panelu. Usun tylko
pole workers z lokalnego JSON i uruchom obecny serwer 127.0.0.1:1234 oraz CMD.
Nie usuwaj tokenu, modeli, zdjec ani sesji. Zmiana nie zapewnia dwukrotnej
szybkosci i nie poprawia sama z siebie jakosci OCR.

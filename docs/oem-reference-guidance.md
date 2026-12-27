# Wskazowki formatow numerow

`lib/oem-reference.ts` opisuje niewykluczajace sie rodziny oznaczen. To pomoc
w kolejnosci wyszukiwania i wejsciu modelu tekstowego, nie katalog OEM ani
dowod zastosowania czesci. Nie zmienia OCR, zdjec, sortowania ani konfiguracji GPU.
Nie dodaje ustawien uzytkownika.

- Znane rodziny pelnych numerow maja pierwszenstwo przed ogolnymi oznaczeniami.
- Numery dostawcow (np. Bosch) pozostaja dostepne do wyszukania i opisu.
- Daty, napiecie, material, jawne wersje i placeholdery nie sa numerami czesci.
- Nieznany poprawny odczyt nadal jest kandydatem; lista nie jest zamknieta.
- Format nie ustala marki auta, modelu, dawcy ani zgodnosci katalogowej.
- Nie dopisujemy brakujacych prefiksow, sufiksow i zer ani nie poprawiamy 0/O.
- Model otrzymuje wskazowki dla maksymalnie 12 rzeczywistych odczytow,
  zamiast wielkiej tabeli przykladow, z ktorej moglby kopiowac obce numery.

## Rozszerzanie

Nowy przypadek od sprzedawcy powinien zawierac doslowny numer, marke,
zdjecie lub wiersz etykiety oraz wyjasnienie roli oznaczenia: numer auta,
dostawcy, konstrukcyjny, seryjny, HW/SW. Po potwierdzeniu dodajemy profil
i test regresji w `scripts/test-oem-reference.mjs`. Nie uczymy bazy
automatycznie z poprzednich odpowiedzi AI. Same cyfry sa czesto niejednoznaczne.
Przyklady BMW i MAN moga pasowac do tego samego ukladu.

## Material odniesienia

Profile lacza doslowne odczyty dostarczone przez sprzedawce z ponizszymi
przykladami. Nie stanowia pelnej specyfikacji wszystkich marek i generacji.

- [VW: biuletyn czesci z pelnymi sufiksami](https://static.nhtsa.gov/odi/rcl/2021/RCRIT-21V492-1470.pdf)
- [Ford/Carlex: numery konstrukcyjne i serwisowe](https://fordcrashparts.com/wp-content/uploads/2021/08/Carlex-Dual_Flyer_2020.pdf)
- [BMW: przyklady starszych i nowszych numerow](https://www.partsarehere.com/guides/how-to-find-bmw-oem-part-number/)
- [Honda: numery w katalogu czesci](https://www.hondapartsnow.com/parts-list/2003-honda-accord--2dr_ex_v6_navi-kl_5at/electrical_exhaust_heater_fuel/control_unit_cabin.html)
- [Nissan: przyklady numerow w katalogu](https://www.nissanpartsdeal.com/parts-list/2017-nissan-sentra/fuel_engine_control/air_cleaner.html)

Testy nie zastepuja proby rzeczywistego modelu na konkretnej aukcji.

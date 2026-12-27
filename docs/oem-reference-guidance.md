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

BMW/Mini: na czesci moze byc tylko ostatnie 7 znakow pelnego numeru
11-znakowego, bez pierwszych 4 znakow grupy katalogowej. Skrot pozostaje
kandydatem, nie dopisujemy brakujacego prefiksu. Dwie cyfry po myslniku
moga byc indeksem rewizji, oddzielnym od bazowego numeru katalogowego.
Nie sa bez znaczenia technicznego: zachowujemy je w oryginalnym OCR.
Ta wskazowka nie wprowadza globalnego obcinania sufiksow ani domyslnego
przypisania BMW kazdemu 7-znakowemu odczytowi.

## Material odniesienia

Profile lacza doslowne odczyty dostarczone przez sprzedawce z ponizszymi
przykladami. Nie stanowia pelnej specyfikacji wszystkich marek i generacji.

- [VW: biuletyn czesci z pelnymi sufiksami](https://static.nhtsa.gov/odi/rcl/2021/RCRIT-21V492-1470.pdf)
- [Ford/Carlex: numery konstrukcyjne i serwisowe](https://fordcrashparts.com/wp-content/uploads/2021/08/Carlex-Dual_Flyer_2020.pdf)
- [BMW: przyklady starszych i nowszych numerow](https://www.partsarehere.com/guides/how-to-find-bmw-oem-part-number/)
- [FCP Euro: skrot 7 cyfr i indeks rewizji po myslniku](https://www.fcpeuro.com/blog/understanding-the-madness-or-brilliance-behind-bmws-part-numbering-system)
- [Garagistic: wyszukiwanie ostatnich 7 cyfr w RealOEM](https://garagistic.zendesk.com/hc/en-us/articles/360052042593-How-to-Use-Realoem-com)
- [Honda: numery w katalogu czesci](https://www.hondapartsnow.com/parts-list/2003-honda-accord--2dr_ex_v6_navi-kl_5at/electrical_exhaust_heater_fuel/control_unit_cabin.html)
- [Nissan: przyklady numerow w katalogu](https://www.nissanpartsdeal.com/parts-list/2017-nissan-sentra/fuel_engine_control/air_cleaner.html)

Testy nie zastepuja proby rzeczywistego modelu na konkretnej aukcji.

## Powiazanie numeru ze zrodlem

Wersja `oem-source-binding-2` przekazuje i zapisuje numer preferowany,
jednoznacznie dominujacy kandydat regulowy oraz ID zrodel uzytych do
rozpoznania. Jesli glowny numer ma wyraznie silniejszy format, trafienia
dla slabszych oznaczen nie moga ustalac jego nazwy i modelu auta.
Sam odczyt dominujacego numeru moze wypelnic numer formularza, ale nie
upowaznia do zgadywania nazwy lub modelu. Rownorzedne numery nadal
wymagaja rozstrzygniecia; reczny numer jest chroniony.

Regresja: `98249153DX` plus `181024`, `28581371`, `1381`, `CEM 00`,
`G00/08.0`. Oferta klockow Hondy znaleziona po `181024` nie jest zrodlem
tozsamosci panelu pod `98249153DX`. Przy braku rozpoznanej nazwy dla
glownej referencji pozostaje wynik czesciowy, nie przypadkowa inna czesc.

Klient lokalnego AI ogranicza slowniki parametrow przed wyslaniem zadania,
rowniez przy drugim przebiegu po dopasowaniu kategorii. Pelne definicje
formularza pozostaja lokalnie, a OCR i reczne pola nie sa zmieniane przez
to zmniejszenie zapytania. Ponowienie uzywa nowego ID zadania; zachowuje
OCR, nie gotowa odpowiedz poprzedniej analizy.

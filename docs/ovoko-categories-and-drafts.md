# Kategorie i szkice w wystawianiu na oba portale

## Kategorie

Przy kategorii Ovoko jest jedno male pole z podpowiedziami pod polem.
Wyszukiwanie obejmuje koncowe kategorie i sciezki, odmiany polskich nazw,
fragmenty slow, ID oraz skroty (np. ECU, PDC). Strzalki i Enter wybieraja
wynik, Escape zamyka liste. Przycisk Auto usuwa reczny wybor.

Reczny wybor i nazwa zapisuja sie z aukcja. Zmiana tytulu go nie nadpisuje.
Opozniona odpowiedz wyszukiwania lub automatu nie zmienia innej aukcji.
Lista ma maksymalnie 12 wynikow i 230 px wysokosci, bez osobnego okna.

Automat korzysta z tego samego rankingu przy podgladzie i publikacji.
Slownik dostawcy jest buforowany przez 5 minut osobno dla wlasciciela
i odcisku aktualnego polaczenia. Przed uzyciem cache nadal sprawdzane
jest aktywne polaczenie. To lokalny ranking, bez dodatkowych wywolan AI.

## Publikacja ze szkicu

W edytorze Na obu / Ovoko statusy zrodla Allegro INACTIVE i ACTIVATING
nie blokuja juz Ovoko. Oferta musi byc odczytywalna na polaczonym koncie
i miec prawidlowe dane, zdjecia, dodatni zapas, cene oraz wymagane pola
Ovoko. Bledy walidacji dotyczace aktywacji Allegro nie sa walidacja Ovoko.
Brak odczytu, cudze konto, ENDED, nieznany status, zero sztuk i zestawy
nadal blokuja wysylke. Nie wymyslamy brakujacych danych szkicu.

Zezwolenie na szkic jest argumentem serwerowym tylko tej sciezki, a nie
parametrem JSON. Dawny transfer z asortymentu nadal wymaga ACTIVE.
Zmiana szkicu na ACTIVE podczas przygotowania jest dozwolona, ale zmiana
zapasu, ceny, zdjec, konta lub zakonczenie oferty nadal zatrzymuje wysylke.

Dotychczasowe klucze i rejestry publikacji pozostaja bez zmian. Nie ma
przelaczenia na inna tozsamosc publikacji ani drugiego importu przy retry.
Status Allegro pozostaje rzeczywisty: nie oznaczamy szkicu jako aktywnego,
gdy publikacja Ovoko sie powiedzie.

Testy: test-ovoko-category-search, test-ovoko-suggestions,
test-workspace-listing-activation, test-ovoko-publish oraz
test-listing-ovoko-browser w scripts/ (wszystkie z rozszerzeniem .mjs).
Zewnetrzne API sa atrapami; testy nie publikuja prawdziwych ofert.

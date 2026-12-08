import { LegalPage, SellerDetails } from '@/components/legal-page';

export const metadata = { title: 'Prywatnosc aplikacji | Wystawiacz by Tymo' };
export default function MobilePrivacyPage() {
  return <LegalPage title="Prywatność aplikacji Wystawiacz by Tymo">
    <p>Informacja o aplikacji mobilnej Android, aktualizacja: 8 grudnia 2026 r. Uzupełnia <a href="/prywatnosc">politykę prywatności usługi</a>, która opisuje podstawy przetwarzania, prawa osób, odbiorców i okresy przechowywania.</p>
    <section><h2>Administrator</h2><SellerDetails /></section>
    <section><h2>Co pozostaje na telefonie, a co trafia na serwer?</h2>
      <p>Zdjęcia części są przechowywane lokalnie w aplikacji i, po udzieleniu uprawnienia, jako kopie w galerii. Nie są automatycznie wysyłane razem z sesją. Po zalogowaniu podział na części, nazwy zdjęć, sumy kontrolne plików i komentarze zapisują się automatycznie na koncie. Kopie offline, ustawienia oraz historia operacji pozostają również na urządzeniu.</p>
      <p>Logowanie przetwarza e-mail i hasło przez Supabase. Aplikacja nie zapisuje hasła; token odświeżania logowania przechowuje w systemowym bezpiecznym magazynie. Serwer Cloudflare i baza Supabase obsługują konto, synchronizację i odczyt danych. Infrastruktura może przetwarzać adres IP i logi techniczne.</p>
      <p>Lista części wyświetla dane własnych ofert z połączonych kont Allegro/Ovoko. Zatwierdzone operacje mogą zmieniać stan ofert w tych portalach. Hasła portali nie są podawane w aplikacji mobilnej. Dane autoryzacji połączeń są przechowywane po stronie serwera.</p>
    </section>
    <section><h2>Aparat, zdjęcia i mikrofon</h2>
      <p>Aparat służy do wykonywania zdjęć części. Uprawnienie galerii służy zapisowi kopii; import używa systemowego wyboru zdjęć wskazanych przez użytkownika, nie skanowania całej galerii. Uprawnieniami można zarządzać w ustawieniach Androida.</p>
      <p>Mikrofon jest używany do dyktowania komentarza po uruchomieniu tej funkcji. Usługa rozpoznawania mowy telefonu Google/Apple może przesyłać głos do swojego dostawcy po zgodzie użytkownika. Tryb lokalny wymaga obsługi przez telefon. Wystawiacz zapisuje wynikowy tekst, nie tworzy nowych plików nagrań. Zamiast mikrofonu można wpisać komentarz ręcznie.</p>
    </section>
    <section><h2>AI, udostępnianie i portale</h2>
      <p>Samo wykonanie zdjęcia w APK nie uruchamia analizy AI. W wersji przeglądarkowej, po uruchomieniu funkcji i wymaganej zgodzie, zdjęcia, komentarze oraz dane części mogą być przekazywane do OpenAI do OCR i przygotowania propozycji. Wynik może zawierać błędy i wymaga sprawdzenia. Przy publikacji użytkownik przekazuje zdjęcia i treść oferty do wybranego portalu Allegro/Ovoko. Usługa i dostawcy mogą działać poza EOG; zasady przekazywania danych opisuje polityka usługi.</p>
      <p>Eksport i udostępnienie ZIP/JSON przekazują dane do wybranej przez użytkownika aplikacji. Należy sprawdzić odbiorcę i zawartość, szczególnie gdy zdjęcia lub komentarze zawierają dane innych osób. Aplikacja nie zawiera własnych trackerów reklamowych. Nie umieszczaj w sesjach haseł, tokenów, danych płatniczych ani zbędnych danych osobowych.</p>
    </section>
    <section><h2>Usunięcie konta i prawa do danych</h2>
      <p><a href="/usun-konto">Zgłoś usunięcie konta i powiązanych danych</a>. Zgłoszenie jest obsługiwane ręcznie i nie wymaga logowania ani abonamentu. Strona opisuje zakres usunięcia, wyjątki i dane pozostające na urządzeniach.</p>
      <p>Wylogowanie i odinstalowanie aplikacji nie usuwają konta na serwerze. Zdjęcia w galerii mogą pozostać po odinstalowaniu. Szczegóły retencji, dostępu, sprostowania, usunięcia, sprzeciwu i skargi do organu nadzorczego opisuje <a href="/prywatnosc">polityka prywatności usługi</a>. Z żądaniem można skontaktować się bezpośrednio z administratorem.</p>
    </section>
  </LegalPage>;
}

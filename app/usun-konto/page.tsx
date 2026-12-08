import { LegalPage, SellerDetails } from '@/components/legal-page';
import { salesPolicy } from '@/lib/sales-policy';

export const metadata = { title: 'Usuniecie konta i danych | Wystawiacz by Tymo' };
const subject = encodeURIComponent('Usuniecie konta i danych - Wystawiacz by Tymo');
const body = encodeURIComponent('Prosze o usuniecie mojego konta Wystawiacz by Tymo i powiazanych danych.\nE-mail konta: [wpisz e-mail konta]\nProsze o potwierdzenie realizacji oraz informacje o danych, ktore musza pozostac i okresie ich przechowywania.');

export default function DeleteAccountPage() {
  return <LegalPage title="Usunięcie konta i danych Wystawiacz by Tymo">
    <section><h2>Zgłoś usunięcie konta</h2>
      <p>Zgłoszenie jest obsługiwane ręcznie. Napisz z adresu e-mail konta Wystawiacza na <a href={`mailto:${salesPolicy.email}?subject=${subject}&body=${body}`}>{salesPolicy.email}</a>, wpisując w temacie „Usunięcie konta i danych – Wystawiacz by Tymo”. Podaj adres konta i poproś o usunięcie konta oraz powiązanych danych.</p>
      <p><a className="inline-block rounded-xl bg-orange-600 px-5 py-3 font-bold !text-white" href={`mailto:${salesPolicy.email}?subject=${subject}&body=${body}`}>Otwórz wiadomość z żądaniem usunięcia</a></p>
      <p>Nie musisz się logować, instalować aplikacji ani mieć aktywnego abonamentu. Jeśli przycisk nie otwiera poczty, napisz na podany adres samodzielnie. Nie wysyłaj hasła, tokenów ani kluczy API.</p>
      <p>Przycisk przygotowuje wiadomość, ale jej nie wysyła. Samo otwarcie tej strony lub projektu wiadomości nie oznacza złożenia ani wykonania żądania. Zweryfikujemy uprawnienie do konta, przekażemy informację o realizacji i potwierdzimy wynik. Jeżeli nie masz dostępu do adresu konta, napisz do obsługi w celu ustalenia bezpiecznej weryfikacji.</p>
    </section>
    <section><h2>Jakie dane obejmuje żądanie?</h2>
      <p>Usunięcie obejmuje wspólne konto Wystawiacza, dane profilu, ustawienia, sesje robocze i ich historię, zapisane dane pojazdów oraz połączenia i tokeny Allegro/Ovoko. Dotyczy całego konta używanego także na innych urządzeniach, a nie tylko jednej instalacji aplikacji. Zawieszenie konta nie zastępuje jego usunięcia.</p>
      <p>Wyjątki i okresy przechowywania są opisane w <a href="/prywatnosc">polityce prywatności</a>: dokumenty podatkowe i niezbędne dane transakcji zasadniczo przez 5 lat od końca roku, w którym upłynął termin płatności podatku; niezbędne dane konkretnego sporu przez właściwy okres; minimalny zapis wykorzystanej próby najwyżej 3 lata po zamknięciu konta. Nie jest to podstawa do zachowania całej zawartości sesji. Kopie bezpieczeństwa wygasają w cyklach dostawców; po ich odtworzeniu żądania usunięcia muszą zostać ponownie uwzględnione.</p>
      <p>Żądanie nie wycofuje automatycznie ofert z Allegro/Ovoko, nie usuwa kont w tych portalach ani oryginałów zdjęć z galerii. Lokalne kopie na telefonach i komputerach wymagają osobnego usunięcia na tych urządzeniach. Zachowaj potrzebne kopie przed zamknięciem konta.</p>
    </section>
    <section><h2>Administrator i kontakt</h2><SellerDetails /><p><a href="/prywatnosc-aplikacji">Prywatność aplikacji mobilnej</a></p></section>
  </LegalPage>;
}

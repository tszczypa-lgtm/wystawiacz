import { APP_ORIGIN } from './api';

export const privacyUrl = APP_ORIGIN + '/prywatnosc-aplikacji';
export const deletionUrl = APP_ORIGIN + '/usun-konto';
export const supportEmail = 'biuro@tymogarage.pl';
export function deletionEmail(accountEmail = '') {
  const subject = 'Usuniecie konta i danych - Wystawiacz by Tymo';
  const body = `Prosze o usuniecie mojego konta Wystawiacz by Tymo i powiazanych danych.\nE-mail konta: ${accountEmail || '[wpisz e-mail konta]'}\nProsze o potwierdzenie realizacji oraz informacje o danych, ktore musza pozostac i okresie ich przechowywania.\n`;
  return `mailto:${supportEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

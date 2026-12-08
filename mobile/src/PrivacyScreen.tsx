import { useState } from 'react';
import { Linking, ScrollView, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, ui } from './ui';
import { deletionEmail, deletionUrl, privacyUrl, supportEmail } from './privacy';

export function PrivacyScreen({ deletion, email, onClose }: { deletion: boolean; email?: string; onClose: () => void }) {
  const [error, setError] = useState('');
  async function open(url: string) {
    setError('');
    try { await Linking.openURL(url); }
    catch { setError(`Nie otwarto aplikacji zewnetrznej. Mozesz napisac samodzielnie na ${supportEmail}. Samo klikniecie niczego nie wyslalo ani nie usunelo.`); }
  }
  return <SafeAreaView style={ui.screen}><ScrollView contentContainerStyle={{ gap: 16, paddingVertical: 16 }}>
    <Text style={ui.heading}>{deletion ? 'Usun konto i dane' : 'Prywatnosc i dane'}</Text>
    <Text style={ui.text}>Wystawiacz by Tymo. Administrator: Tymo Garage Tymoteusz Szczypka, NIP 5482566629, ul. Debowa 40, 43-520 Mnich.</Text>
    {!deletion && <>
      <Text style={ui.text}>Zdjecia i kopie sesji pozostaja na telefonie. Po zalogowaniu podzial i komentarze zapisuja sie automatycznie na koncie. Samo robienie zdjec nie wysyla ich do analizy AI.</Text>
      <Text style={ui.text}>Aparat sluzy do zdjec czesci. Dostep do galerii sluzy zapisowi kopii i wyborowi wskazanych zdjec. Mikrofon wlacza sie do dyktowania na Twoje zadanie. Usluga telefonu Google/Apple moze przetwarzac glos po zgodzie; zapisujemy tekst, nie nowe nagrania.</Text>
      <Text style={ui.text}>Logowanie i baza: Supabase. Obsluga serwera: Cloudflare. Token odswiezania logowania jest w systemowym bezpiecznym magazynie. Haslo nie jest zapisywane. Dane ofert pochodza z polaczonych kont Allegro/Ovoko; zmiany i udostepnianie wymagaja odpowiednich dzialan uzytkownika.</Text>
      <Button secondary onPress={() => void open(privacyUrl)}>Pelna polityka prywatnosci</Button>
    </>}
    <Text style={ui.heading}>Zgloszenie usuniecia konta</Text>
    <Text style={ui.text}>Obsluga reczna: napisz z adresu konta na ponizszy e-mail i popros o usuniecie konta oraz powiazanych danych. Nie wymaga to logowania ani aktywnego abonamentu. Nie podawaj hasla, tokenow ani kluczy API.</Text>
    <Text selectable style={ui.text}>{supportEmail}</Text>
    <Text style={ui.text}>Przycisk otworzy projekt wiadomosci. Musisz go wyslac w swojej poczcie. Otwarcie wiadomosci nie jest potwierdzeniem zlozenia ani wykonania zgloszenia. Obsluga zweryfikuje uprawnienie do konta i potwierdzi wynik.</Text>
    <Text style={ui.text}>Wniosek dotyczy wspolnego konta Wystawiacza, nie tylko tego telefonu. Obejmuje dane konta, sesje i powiazane dane robocze oraz polaczenia portali. Wyjatki dotyczace obowiazkow prawnych, rozliczen, sporow i minimalnego zapisu wykorzystanej proby opisuje polityka prywatnosci.</Text>
    <Text style={ui.text}>Wylogowanie, odinstalowanie aplikacji i usuniecie danych telefonu nie zastepuja wniosku. Zgloszenie nie usuwa automatycznie ofert z Allegro/Ovoko ani oryginalow zdjec z galerii. Przed zamknieciem konta zachowaj potrzebne kopie; lokalne kopie na urzadzeniach wymagaja osobnego usuniecia przez ich uzytkownika.</Text>
    <Button onPress={() => void open(deletionEmail(email))}>Otworz wiadomosc o usuniecie</Button>
    <Button secondary onPress={() => void open(deletionUrl)}>Strona usuniecia konta</Button>
    {deletion && <Button secondary onPress={() => void open(privacyUrl)}>Polityka prywatnosci</Button>}
    {error !== '' && <Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
    <Button secondary onPress={onClose}>Wroc</Button>
  </ScrollView></SafeAreaView>;
}

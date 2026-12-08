export function LegalLinks() {
  return <nav aria-label="Informacje o usłudze i dokumenty" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
    <a href="/oferta" className="underline underline-offset-4">Oferta i cena</a>
    <a href="/kontakt" className="underline underline-offset-4">Kontakt</a>
    <a href="/regulamin" className="underline underline-offset-4">Regulamin</a>
    <a href="/prywatnosc" className="underline underline-offset-4">Polityka prywatności</a>
    <a href="/prywatnosc-aplikacji" className="underline underline-offset-4">Prywatność aplikacji</a>
    <a href="/usun-konto" className="underline underline-offset-4">Usunięcie konta i danych</a>
  </nav>;
}

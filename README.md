# Volt

Persoonlijke krachttraining-app: een rustige, duidelijke interface tijdens het sporten en statistieken
over je voortgang achteraf. Gebouwd als installeerbare web-app (PWA) voor de iPhone.

## Wat het doet

- **Vandaag** – de volgende trainingsdag, één grote Start-knop, je week in één oogopslag.
- **Training** – één oefening per scherm, gewicht en herhalingen vooraf ingevuld, één tik per set.
  Rusttimer loopt mee zonder iets te blokkeren. Geen meldingen midden op het scherm.
- **Samenvatting** – duur, getild volume, records en het advies voor de volgende keer.
- **Schema** – dagen en oefeningen aanpassen, slepen om te ordenen.
- **Voortgang** – trainingen en volume per week, progressie per oefening, records, consistentie.

Het advies per oefening beweegt mee: haal je alle herhalingen, dan gaat het gewicht de volgende keer
één stap omhoog; anders blijft het staan op wat je werkelijk gebruikte.

Alle gegevens staan lokaal op het toestel (geen account, geen server). Via *Instellingen → Back-up
bewaren* exporteer je alles als JSON.

## Ontwikkelen

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # rekenlogica: progressie, weken, records, back-up
npm run build    # productie-build in dist/
```

In de dev-console laadt `__volt.getState().loadDemo()` tien weken voorbeelddata.

## Venice API

De scripts in `scripts/` praten met de [Venice API](https://docs.venice.ai): afbeeldingen maken en een
chatmodel iets vragen. Venice is OpenAI-compatibel; `scripts/venice.mjs` maakt de client aan met het
adres van Venice en de sleutel uit de omgeving.

1. Maak een API-sleutel aan op https://venice.ai/settings/api (type *Inference Only*).
2. Kopieer `.env.example` naar `.env` en vul de sleutel in. `.env` wordt niet meegecommit.

   ```
   VENICE_API_KEY=jouw-sleutel
   ```

3. Controleer of het werkt:

   ```bash
   npm run chat                                    # korte testvraag aan GLM 5.2
   npm run chat -- "Geef drie tips voor een goede deadlift"
   ```

4. Maak een afbeelding:

   ```bash
   npm run image -- "a matte black kettlebell, soft studio light, 3D render" --out public/img/kettlebell.webp
   ```

   Andere modellen, met prijs per afbeelding en de maten die ze aankunnen: `npm run image -- --models`.
   Alle opties: `npm run image -- --help`. Zonder `--out` komt het resultaat in `design/`.

De sleutel hoort alleen op je eigen computer; de app zelf praat niet met Venice.

## Op de iPhone zetten

1. Zet de inhoud van `dist/` op een https-adres (elke statische host werkt; de build gebruikt
   relatieve paden).
2. Open dat adres in Safari → Deel → **Zet op beginscherm**.
3. Start de app vanaf het beginscherm: schermvullend, werkt offline en het scherm blijft aan tijdens
   een training.

## Opbouw

| Pad | Inhoud |
| --- | --- |
| `src/lib` | Datamodel, opslag (zustand + localStorage), statistiek, progressie, voorbeelddata |
| `src/ui` | Bouwstenen: knoppen, stepper, sheet, ring, tikkende cijfers, confetti |
| `src/screens` | Vandaag, Training, Samenvatting, Schema, Voortgang, Instellingen |
| `src/charts` | Grafieken (SVG + motion) |
| `design/` | Ontwerpconcepten en het app-icoon (gegenereerd met ElevenLabs Image) |
| `public/` | Iconen, 3D-illustraties, manifest, service worker |
| `scripts/` | Venice API: afbeeldingen maken en een chatmodel bevragen |

De eerste dag van het meegeleverde schema volgt het schema van de sportschool; de overige dagen zijn
een startpunt om zelf in te vullen.

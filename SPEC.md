# Stima Alcolemia — specifica

Progetto didattico/personale, pubblicato su GitHub Pages. Interfaccia solo in italiano, risultati in g/L.
Tutto il calcolo avviene nel browser: nessun server, nessun dato salvato (nemmeno `localStorage`).

## Input

- **Profilo**: sesso, età, altezza, peso.
  - Limiti di validità (vedi `src/model/profile.ts`, costante `LIMITS`):
    - età 18–86 anni (popolazione di Watson: 17–86 anni; minimo 18 per scelta);
    - altezza 145–210 cm e peso 40–150 kg: limiti prudenziali (gli estremi esatti della popolazione di Watson non sono stati verificati sulla fonte originale).
  - Fuori limite il calcolo non parte e accanto al campo compare un messaggio che spiega il motivo.
- **Orari**: inizio e fine (`<input type="time">`).
  - Valgono sempre nelle ultime 24 ore; il passaggio della mezzanotte è automatico; la fine non può essere nel futuro.
  - Valori iniziali: fine = adesso arrotondato per difetto ai 5 minuti, inizio = fine − 2 h.
- **Cibo**: "A stomaco vuoto" (predefinito) / "Dopo aver mangiato".
- **Drink**: predefiniti con tasti + / −, volume e gradazione modificabili. Si possono aggiungere più drink personalizzati, ognuno con nome facoltativo ed eliminabile.

| Drink | Volume | Gradi |
|---|---|---|
| Birra piccola | 200 ml | 5% |
| Birra media | 400 ml | 5% |
| Calice di vino | 125 ml | 12% |
| Spritz | 200 ml | 7% |
| Cocktail / long drink | 200 ml | 10% |
| Negroni | 90 ml | 27% |
| Shot | 40 ml | 40% |
| Amaro / digestivo | 40 ml | 30% |

## Modello

- Grammi di alcol = ml × gradi/100 × 0,789.
- Acqua corporea totale (TBW) secondo Watson et al. (1980):
  - uomini: `2,447 − 0,09516·età + 0,1074·altezza + 0,3362·peso`;
  - donne: `−2,097 + 0,1069·altezza + 0,2466·peso`.
- Fattore di Widmark: `r = TBW / (0,8 · peso)` (0,8 = frazione d'acqua del sangue).
- L'alcol si considera ingerito a ritmo costante tra inizio e fine.
- Assorbimento di primo ordine: `ka` = 3,0 h⁻¹ a stomaco vuoto, 1,2 h⁻¹ dopo aver mangiato.
- Eliminazione lineare `β` (g/L/h); il tasso non scende mai sotto zero.
- Fascia di incertezza solo su `β`: 0,20 (ottimistico) / 0,15 (centrale) / 0,10 (pessimistico).
- Simulazione numerica a passi di 1 minuto.

## Risultato (ricalcolato a ogni modifica e ogni minuto)

1. Tasso adesso: intervallo + valore centrale.
2. Picco stimato: valore centrale, intervallo e orario.
3. Grafico (Chart.js + `chartjs-plugin-annotation`): curva centrale, fascia di incertezza, linea del limite (0,5 g/L, oppure 0 sotto i 21 anni), segno su "adesso".
4. Orario ipotetico di discesa sotto 0,5 g/L (scenario pessimistico), mostrato a tutti; sotto i 21 anni con la nota "per te il limite legale è 0 g/L". Casi particolari: "La stima non supera 0,5 g/L"; "(già passato)".
5. Orario di smaltimento completo (scenario pessimistico).
6. Totale in grammi e unità alcoliche (1 UA = 12 g).

Il sito non dice mai "puoi guidare". Sotto il risultato c'è un'avvertenza sempre visibile e una nota fissa: per neopatentati e conducenti professionali il limite è 0 g/L.

## Interfaccia

- Mobile-first: una colonna su telefono, due colonne su desktop (dati a sinistra, risultato fisso a destra).
- Su mobile, barra fissa in basso con il risultato principale (nascosta quando la sezione risultato è visibile).
- Elementi toccabili ≥ 44 px, tastierino numerico, tema chiaro/scuro automatico.
- Sezione "Come funziona" richiudibile con formule, parametri, fonti, artt. 186 e 186-bis del Codice della Strada.

## Tecnica

- Vite + TypeScript, nessun framework UI. Chart.js + `chartjs-plugin-annotation`.
- Calcolo in moduli puri (`src/model/`) testati con Vitest.
- Pubblicazione su GitHub Pages con GitHub Actions a ogni push su `main` (`.github/workflows/deploy.yml`).

## Esclusi (per ora)

Altre unità e lingue, simulazioni future, salvataggio dei dati, PWA/offline, casella neopatentati, variazione di `r`.

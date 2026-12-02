# Stima Alcolemia

Sito statico che stima il tasso alcolemico (g/L) a partire da drink, orari, sesso, età, altezza e peso.
Modello di Widmark con fattore `r` ricavato dall'acqua corporea di Watson, assorbimento graduale ed eliminazione lineare.
Tutto il calcolo avviene nel browser; nessun dato viene inviato o salvato.

La specifica completa è in [SPEC.md](SPEC.md).

> Stima indicativa: non sostituisce l'etilometro e non va usata per decidere se guidare.

## Sviluppo

```powershell
npm install
npm run dev      # server locale
npm test         # test del modello di calcolo (Vitest)
npm run build    # controllo dei tipi + build in dist/
```

## Pubblicazione

A ogni push su `main` il workflow `.github/workflows/deploy.yml` esegue test e build e pubblica `dist/` su GitHub Pages.
Nelle impostazioni del repository, in **Settings → Pages**, la sorgente deve essere **GitHub Actions**.
Il sito è configurato per essere servito da `/stima-alcolemia/` (`base` in `vite.config.ts`).

/** The comment of PB-61 that Oscar saw with its symbols (24/12/2026), as the agent wrote it. */
export const MARKDOWN_COMMENT = `**Recomendación: a Settings movería solo API tokens. Además, quitaría la rueda dentada de la fila de espacios, que está repetida.** Falta que decida Óscar.

Revisado en el código de \`v2\` (640cc25) y en las capturas de iPhone y Mac de esa versión. Dónde está cada cosa y a quién afecta está comprobado; la recomendación es opinión.

**De la persona**

| Opción | Hoy | Recomendación | Razón |
|---|---|---|---|
| Tema | Settings | Se queda | Se elige una vez. Se guarda en cada navegador. |
| API tokens (personales y de agentes) | Menú de la cuenta | **A Settings (M)** | Se crean una vez y se olvidan, y son de cada uno. |
| Sign out | Menú de la cuenta | Se queda | Es una acción, no un ajuste. |
| Tema en la pantalla de entrada | Botón arriba a la derecha | Se queda | Ahí todavía no hay menú de la cuenta. |
| Buscar, New issue, campana | Cabecera | Se quedan | Uso diario. |`;

/** What a reader must never see of it. */
export const SYMBOLS = /\*\*|\||---|`/;

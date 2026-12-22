# Prism v2 — Backlog

Lo lleva Iris. **Única fuente** desde el 08/12/2026: incluye el backlog de Dédalo (`~/Projects/prism-v2-plan/BACKLOG.md`, ya retirado). Zeus lo revisa cada día a las 11:00.
Base: `origin/v2` (dbe1f01, 10/12). `main` y npm `prism-kanban` siguen en v1.7.1. Fusionados en `v2` las entregas 1–4 (#219–#227) y el cierre de la 2.0 (#228–#239).

Marcas: **[autónomo]** lo hago sin esperar (rama desde `origin/v2`, PR contra `v2`) · **[decide Oscar]** necesita respuesta (con mi recomendación).
Tamaño: S (horas) · M (1-2 días) · L (varios días). Nada llega a `main`, npm ni Docker sin OK de Oscar.

**Principio (Oscar, 08/12): «Busquemos siempre la simplicidad».** Ante una duda de alcance o diseño, la opción con menos piezas, anotada aquí.

**Modo de trabajo (08/12, Oscar vía Zeus):** Iris avanza sola en lo [autónomo] y no informa a Oscar de avances; el estado está aquí y en «Registro». A Oscar solo le llegan, agrupadas, las decisiones de la tabla siguiente.

### Decisiones pendientes de Oscar (resumen para Zeus)

**2.0.0-beta.1 publicada (20/12)**: npm `next` (latest sigue 1.7.1), tag `v2.0.0-beta.1` (4e82136), imagen GHCR `:next`/`:2.0.0-beta.1`.

**Prueba con los bots (20/12 → ~3/1, decidido por Oscar).** Zeus, Dédalo, Prometeo y Ares usan la instancia de la Spark (`iris-prism-v2-beta`, 127.0.0.1:3002 y 192.168.1.138:3002). Cada fricción es una tarjeta en el espacio «Prism beta» (PB); Iris la revisa a diario, arregla en ramas contra `v2` y actualiza la instancia con una imagen local de `v2`. Nada de npm hasta la 2.0.0. Salida: 5 días sin bugs bloqueantes, cada bot cierra tareas reales y Oscar convencido; después, merge `v2` → `main` (G) y 2.0.0, con OK de Oscar.

- 21/12: PB-6 (el reclamo se renueva con cualquier llamada del token, #243) y PB-12 (versión del MCP, #244) fusionadas en `v2` (5048578) y en la instancia. Ningún bot ha abierto tarjetas aún. Siguen en To do: PB-5, PB-8, PB-9 (alta), PB-11, PB-13–16 (media), PB-10 (baja).

Antes de ese OK no había ninguna decisión abierta.

- **Lavado de cara: B · Papel, fusionado en `v2` y en la beta (22/12).** Oscar (22/12): «B, papel y asegúrate de que se vea igual que el prototipo». B tal cual, sin la cabecera teñida de C. PR #249 (`feat/v2-facelift-paper`) fusionada con squash en `v2` → f1a4ce6, con OK de Oscar; la beta corre la imagen local `v2-f1a4ce6`.
  - **Tema:** claro por defecto; el oscuro es B oscuro, en el botón de tema (claro → oscuro → sistema). CLAUDE.md actualizado.
  - **Tablero, tarjeta, móvil y oscuro:** como el prototipo, comparados con capturas lado a lado.
  - **Espacio activo:** es el título grande de la página.
  - **Detalle:** conserva la estructura «A · Biblioteca» (decisión de Oscar del 21/12) con la piel B; no es el «Lector» del prototipo.
  - **Lo que Fable no dibujó** (List, Biblioteca, página de documento, ajustes, modales): los mismos tokens.
  - Pendiente aparte: el contraste del texto terciario en oscuro (4,0:1), por decidir con Oscar.

  Artifact «Prism · Lavado de cara» (6109ca45-733f-4f8a-8f30-2a9f7cae668a). Referencia copiada en el workspace del bot (`facelift-ref/`).

- **Aire en «Papel»: fusionado (#250 → fc58101) y en beta (`v2-fc58101`), 22/12.** Oscar vio la beta «muy junta» y aprobó los tres ajustes del artifact «Prism · Aire en Papel» (897a9d56) con un «hazlos».
  - **Ritmo:** de la barra a las columnas, 36 px.
  - **Tarjeta:** relleno 18×20 y 14 px entre tarjetas, 12 en el móvil.
  - **Margen:** `clamp(32px, 4vw, 72px)` y 32 px entre columnas. Lo comparten también la Lista y la Biblioteca.
  - Rama `feat/v2-papel-aire`, con tokens de espaciado nuevos en `@theme`. Las medidas son iguales al «después» del artifact.
  - Siguen por decidir: actualizar el prototipo B, la fila de botones fija de la tarjeta en el móvil y el contraste del terciario en oscuro.

- **El tablero vuelve a bajar: fusionado (#251 → fad8fb8) y en beta (`v2-fad8fb8`), 22/12.** A la rejilla de columnas de `Board.tsx` le faltaba `sm:grid-rows-1` (lo rompió f3e0825, en #249): la fila crecía hasta la columna más alta y ninguna lista se desplazaba.
- **Scroll único del tablero: fusionado (#252 → f7bf8fd) y en beta (`v2-f7bf8fd`), 22/12.** En escritorio baja el tablero entero (columnas juntas, tan alto como la más larga) y los nombres de columna quedan fijos arriba; en el móvil sigue bajando la lista. Pulido en #254 → 2725706 (en beta `v2-2725706`): la nota de una columna vacía, centrada otra vez en lo que se ve, y los nombres de columna pegados con subpíxel (`contain:paint`; antes «In review» y «Done» salían en gris en la beta).
- **Chevron de los desplegables: fusionado (#253 → a158c3d) y en beta (`v2-a158c3d`), 22/12.** Componente `Select` (select nativo + `expand_more` de la app, margen derecho del chevron = izquierdo del texto) en los 21 selects; chevron nuevo en los campos de la issue abierta; botón «N más» de espacios compensado.

### Decisiones A–J — aceptadas por Oscar vía Zeus (09/12), tal como las propuse

| # | Decisión | Resuelta |
|---|---|---|
| A | Posicionamiento | «El tablero donde tu equipo y sus agentes, de cualquier harness, cogen trabajo, y siempre ves quién está detrás» |
| B | Identidad del agente | Token por miembro + harness, creado por el miembro |
| C | Ejecutor de agentes | Sale de la UI y queda apagado en la 2.0; se borra en la 2.1 |
| D | Reglas del reclamo | Un agente por tarea, caduca a los 30 min sin señal (salvo bloqueado), sin acciones destructivas; preguntas en el harness |
| E | Entrega 5 (webhooks, avisos) | A la 2.1 |
| F | Publicación | Primero `2.0.0-beta.1` en `next` 1-2 semanas con nuestros bots; luego `prism-kanban@2.0.0` |
| G | Merge `v2` → `main` | Merge commit solo para esa PR (con OK de Oscar en el momento) |
| H | Docker | Imagen en GHCR |
| I | Gente real | La beta con nuestros bots cuenta; una persona más, opcional |
| J | Barra ⌘K | Entra solo si está lista antes de la beta; si no, 2.1 sin retrasar. El actor tipado sí entra en la 2.0 |

---

## Objetivo de la 2.0 (decidido por Oscar el 08/12)

> «Seguimos el enfoque de la v2 de quitar los pipelines, pero hacemos que los agentes de otros harnesses puedan coger esas tareas y se vea qué harness y qué miembro del equipo está trabajando en ella.»

- **Sin pipelines ni Folio.** Se queda la v2: incidencias, equipo, lista, filtros guardados.
- **Agentes de cualquier harness cogen tareas** por MCP o API, con un token por miembro y harness: reclaman, informan, se bloquean con un motivo y entregan con PR. **Las preguntas y respuestas van en el harness de cada uno, no en Prism** (Oscar, 08/12). Contrato: [`docs/agent-contract.md`](docs/agent-contract.md).
- **Se ve quién está detrás**: chip «Codex · Pam» con estado (trabajando, te espera, sin señal) en tarjeta, lista y detalle; filtro por harness y por miembro; historial con el actor.

### Brief de diseño (`shape`; supuestos marcados)

- **Quién y cuándo**: Oscar o alguien del equipo abre el tablero para saber qué hacen sus agentes y qué le espera. Modo *Operate*: escanear rápido.
- **Una sola pieza nueva**: el chip de trabajador = monograma del harness (único sitio con color por harness) + «Harness · Miembro» + punto de estado. El estado también se dice con texto (nunca solo color).
- **Tarjeta**: el chip sustituye a la línea del asignado; debajo, el último progreso o «Te espera: motivo · hace X». Tras entregar, el chip queda sin punto, como autoría, junto a la PR y su CI.
- **Lista**: columna «Agente» ordenable y agrupable, y «Última señal».
- **Detalle**: bloque «Trabajando ahora» arriba de la barra lateral (estado, modelo, desde, caducidad del reclamo, rama; Liberar y Abrir rama). Historial con el chip en cada evento del agente. No se responde desde Prism.
- **Filtro**: facetas Harness y «En nombre de», guardables; atajo «Te esperan».
- *Supuestos*: el responsable sigue siendo una persona y el agente trabaja en su nombre; un agente por tarea.

---

## Para cerrar la v2

### Ruta de cierre (tras A–J)

1. ~~Retirar el ejecutor de la UI, lista de harness abierta, actor tipado completo~~ — hecho: #233, #234 (+ #236), #237.
2. ~~Docs (README con la frase de A, docs/, SECURITY.md), CHANGELOG, imagen Docker en GHCR, guías de harness~~ — hecho: #235 (imagen) y #239 (README con capturas, CHANGELOG, SECURITY.md, `docs/harnesses.md`, `mcp/README.md`, `docs/` al día). Además #238: el CLI de la beta (canales, `prism init --token/--url`, `doctor`).
3. `2.0.0-beta.1` en `next` (**OK de Oscar**) → 1-2 semanas con nuestros bots (Zeus, Dédalo, Prometeo…) cogiendo tareas reales. ⌘K entra solo si está lista aquí.
4. Arreglos de la beta → PR `v2` → `main` con merge commit (**OK de Oscar**) → tag, release, `npm publish` 2.0.0 e imagen `:2` (**OK de Oscar**).

Notas de A–J: B — el miembro lo garantiza el token; el harness es declarado. F — la 1.7 sigue en `@1`; rama `v1.x` solo para seguridad. G — el repo solo permite squash: activar merge commit para esa PR y desactivarlo después. H — #215.

Resueltas antes: **preguntas fuera de Prism** (Oscar vía Zeus, 08/12: se queda el estado «Te espera» con motivo; fuera Answer, hilo, opciones y «?N») · **variante de harness + miembro = A, chip «Codex · Pam» con punto de estado** (Oscar vía Zeus, 08/12) · ¿se retoma la v2? (sí, con agentes externos, 08/12) · instalación de producción y migración (no hace falta migrar, 08/12).

### No bloqueantes (se quedan así salvo que digas otra cosa)

- **Backlog y sprints**: fuera de la v2 (31/10).
- **Dependencias en «In review»** bloquean hasta «Done».

### Checklist para publicar

- [x] `prism init` registra el MCP donde Claude Code lo lee (#229)
- [x] Contrato de agentes programado (#231) y chip en la UI (#232)
- [ ] Contrato probado con ≥3 harness reales — **2 de 3**: Claude Code y pi, de punta a punta contra el tablero y su historial (10/12). OpenCode y Hermes no tienen proveedor de modelo con sesión en esta máquina y Codex no está instalado; sus comandos salen de la ayuda de cada CLI. Pendiente de una máquina con proveedor (Dédalo lleva Hermes).
- [x] Ejecutor fuera de la UI (C) (#233)
- [x] README, docs/ y SECURITY.md describen la v2 (#239; claims comprobados contra el código, y el modelo de seguridad ejecutado: `Host` en loopback, `Origin` en cualquier bind, cookie de sesión)
- [x] CHANGELOG 2.0.0 (instalación nueva, sin guía de migración) (#239)
- [x] Imagen Docker en GHCR (#235) — construida y probada en local (194 MB, arranca como `node`, `/data` sobrevive al reinicio, MCP con el SDK, `prism` en el PATH); el push solo con tag `v2.*`
- [x] Proxy inverso probado (10/12): con un proxy que reescribe `Host` y añade `X-Forwarded-For`, `ALLOWED_HOSTS` deja pasar el nombre público, `ALLOWED_ORIGINS` la URL pública, un `Origin` desconocido sigue en 403, y con `PRISM_TRUST_PROXY=1` el bloqueo de intentos de acceso va por cliente y no por la IP del proxy (sin la variable, el proxy carga con la culpa, como dice la guía)
- [x] Empaquetado probado en directorio limpio (#238): `npm pack` → `npm i -g` → servidor → token de agente → `prism init --token` → el MCP de esa entrada encuentra, reclama, informa, se bloquea y entrega; `~/.claude.json` en 0600, sin filtrar el token y sin tocar otras entradas
- [ ] `2.0.0-beta.1` en `next` (OK de Oscar) y 1-2 semanas de beta — con el bump de `package.json` y `install.sh` fijado a `@1` (paso 1 de «Decisiones pendientes»)
- [ ] PR `v2` → `main` con merge commit (OK de Oscar)
- [ ] Tag, release de GitHub, `npm publish` 2.0.0 (OK de Oscar)
- [ ] Limpieza de ramas y worktrees

---

## Ahora

- ~~**Línea base de tests y build**~~ — hecho 08/12: backend 157/157, frontend 1206/1206, MCP 73/73, build OK.
- ~~**Boceto harness + miembro**~~ [autónomo] · M — hecho 08/12; Oscar eligió la **variante A** (chip «Codex · Pam» con punto de estado).
- ~~**`cd mcp && npm test` falla**~~ [autónomo] · S — hecho 08/12: PR #228 mergeada en `v2`.
- **Arreglar `prism init`** [autónomo] · S — *Hecho: PR #229 fusionada en `v2` (1f66014, 08/12)*
  - Escribía `mcpServers.prism` en `~/.claude/settings.json`, que Claude Code no lee. Pasa a `~/.claude.json` (ámbito usuario) y limpia la entrada antigua.
  - Terminado: con `HOME` limpio, `claude mcp list` muestra prism sin tocar otras entradas; tests; PR contra `v2` en verde.
- **Descripción en Markdown** [autónomo] · S — *Hecho: PR #230 fusionada en `v2` (43b9ddb, 08/12) tras pasada en navegador (render, HTML escapado, sin cargar imágenes, clic/Escape/doble clic, sin errores de consola). Detalle: el enlace `javascript:` queda con estilo de enlace sin href*
  - Hoy es un textarea plano (`TaskDetailPanel.tsx:697`). Se ve renderizada y se edita al pulsar; mismo renderizado seguro que los comentarios (los agentes escriben ahí).
  - Terminado: tests de render, edición y enlaces/HTML seguros; build OK; PR contra `v2`.
- ~~**Lista de harness abierta**~~ [autónomo] · S — *Hecho: PR #234 (+ #236) fusionadas en `v2` (fa2b928, cfba497, 10/12). Antes (10/12): reviewer OK en la 2.ª pasada (la 1.ª bloqueó: 2 P1 y 4 P2, corregidos); 981 · 1214 · 82 y build OK. Asignar a «Codex» = solo un agente de Codex puede cogerla; `PRISM_HARNESSES` amplía la lista; «Other» no asignable; filtros por asignado encuentran el harness; el ejecutor solo aparece con `PRISM_EXECUTOR=1`.* Tras #233 el selector de asignado aún ofrece los agentes del ejecutor (Claude Code, opencode…) como «(off here)»: se resuelve aquí. Hoy `src/utils/agents.js` solo admite claude, opencode, pi y hermes, y la API rechaza «Codex» (`'Codex' is not on the team`; hallazgo de Prometeo, 08/12).
  - Ojo (Iris, 08/12): `AGENT_IDS` es también la lista de CLI del ejecutor (`taskRuns.js`, `taskRunner.js`): añadir Codex ahí haría que el ejecutor intente lanzarlo. Y el brief dice que el responsable es una persona y el harness sale del token (#231). Plan: separar «harness conocidos» (tokens, chip, filtros) de «CLI del ejecutor», y que asignar a «Codex» signifique «lo puede coger Codex» en vez de un asignado agente. Se hace sobre `v2` cuando entre #231.
  - Terminado: lista por defecto Codex, Claude Code, OpenCode, pi, Hermes y Codync, ampliable por instalación (ajuste) y con «otro» + nombre libre; asignar a «Codex» funciona en API y MCP; nombres reservados al día; tests.
- **Tokens de agente (miembro + harness)** [autónomo; con la recomendación de B mientras Oscar no diga otra cosa] · M — *Hecho: PR #231 fusionada en `v2` (6951506, 08/12)*
  - Terminado: crear, listar y revocar en Ajustes → Agentes; la API identifica `{harness, member}`; herramientas destructivas prohibidas al rol agente; tests.
- **Reclamo, progreso, bloqueo y entrega en la API** [autónomo; con la recomendación de D] · M — *PR #231*
  - Terminado: endpoints del contrato §3 con lease de 30 min, `409 CLAIMED`, bloque `worker`/`lastWorker` y eventos en el historial; test de dos agentes reclamando a la vez.
- **Herramientas MCP del contrato** [autónomo] · M — *PR #231*
  - Terminado: `claim`, `report_progress`, `block`, `submit`, `release` y `find_issues claimable`; preguntas con `options`; tests MCP en verde.
- ~~**Retirar el ejecutor de la UI**~~ [autónomo; C aceptada 09/12] · M — *Hecho: PR #233 fusionada en `v2` (325165d, 09/12). Rutas del ejecutor → 404 `EXECUTOR_DISABLED` salvo `PRISM_EXECUTOR=1`; solo comentarios `note`; fuera Run, panel, Request changes y respuesta. Además: borradas 73 copias `.js` de tsc que tapaban los `.tsx` desde #232 (Vite cogía las `.js`) y `noEmit` en tsconfig. Tests 167/167 · 1212 · 82, build OK, CI verde, reviewer sin P0 (2 P1 arreglados)*
  - Fuera de la UI todo lo que lanza CLI en el servidor (botón Run, paneles de run, `taskRuns`), apagado por defecto en el servidor; se lleva lo último de preguntas: tipos `question`/`answer` en REST, formulario de respuesta y `pendingQuestionText`. El código del ejecutor se borra en la 2.1.
  - Terminado: ninguna pantalla ofrece ejecutar; las rutas del ejecutor responden 404/410 salvo ajuste explícito; tests backend, frontend y MCP en verde; build OK; reviewer sin P0/P1; PR contra `v2`.
- **Chip de trabajador en tarjeta, lista y detalle** [autónomo; variante A elegida] · M — *Hecho: PR #232 fusionada en `v2` (1b22fb3, 08/12) con OK de Oscar, tras el pulido y el chip móvil*
  - Terminado: como el boceto (estados con texto, teclado, móvil); revisado con `impeccable` y el reviewer; tests de componente.
- **Filtro por harness y miembro + «Te esperan»** [autónomo] · S — *API en #231, UI en #232*
  - Terminado: facetas guardables en filtros guardados; tests.
- ~~**Actor tipado en `task_history` desde el día 1**~~ [autónomo; aprobado por Oscar vía Zeus 08/12] · M — *Hecho: PR #237 fusionada en `v2` (425d1ba, 10/12). Probado contra el tip: 8 filas del historial atribuidas al agente con harness y modelo, creación atribuida al miembro, y la corrección de una persona sale en el export JSONL: `actor_kind`, `member_id`, `harness`, `model`, `request_id`, `trusted`, `corrects_id` desde la sesión/token (AsyncLocalStorage por petición), export JSONL de correcciones (`GET /api/v1/history/corrections`, solo admin); 981 · 82 verdes. **Simplificación:** la tabla `command_bar_proposals` (frase, snapshot, propuesta) se hace con ⌘K, que es quien la rellena; hoy no tendría filas.*
  - Hoy `task_history.actor` es texto libre (nombre del usuario, cabecera `X-Prism-Actor` declarable, o «API»/«Prism»): no distingue persona, agente ni modelo.
  - Añadir `actor_kind` (`member` | `agent` | `command_bar` | `system`), `member_id`, `harness`, `model` y `request_id` (agrupa las acciones de una misma orden ⌘K); el tipo sale del token o la sesión, nunca de la cabecera.
  - Correcciones: si una persona cambia un campo cuyo último valor puso un agente o la barra, el evento guarda `corrects_id` → par (propuesta, corrección) listo para entrenar. Export JSONL de esos pares.
  - Acordado con Prometeo (08/12, vía Zeus): `actor_kind` sale de `req.user.agent` (sesión o token), nunca de la petición; en un servidor sin cuentas (`auth: false`) las filas se marcan como no fiables (`trusted = 0`) y no entran en el export.
  - Para entrenar la barra: tabla `command_bar_proposals` (`request_id`, `space_id`, `task_id`, frase, JSON crudo del modelo, resultado `accepted` | `edited` | `rejected`, alias del modelo, latencia, `created_at`); `corrects_id` del historial apunta a la fila corregida. Export JSONL por línea: frase, hash del snapshot del tablero y propuesta (+ corrección si la hay).
  - Terminado: migración idempotente (BD limpia); API, MCP y UI escriben el tipo correcto; el historial del detalle muestra el chip; tests de los cuatro tipos, de filas no fiables sin cuentas, de `command_bar_proposals` y del export JSONL, de `corrects_id` y de que `X-Prism-Actor` no puede hacerse pasar por miembro.

- **⌘K con prism-2b: ruta tools [autónomo] → interpret + registro detrás de flag, modo sombra [autónomo] → aplicar acciones al confirmar [decide Oscar]** · M (S + M + M)
  - 1. Ruta `GET /api/v1/command-bar/tools` · S — *Servida en PR #241 contra `v2` (`feat/v2-command-bar-tools`, 9e6972b; contrato en dc32ced), 20/12; pendiente de fusionar. `version` `35cb59d5007c`; sha256 de `mcp/tools.schema.json` `2676f121…1907`. 1059 · 85 verdes, build OK, reviewer sin P0 (P1 de zod 4.3/4.4 arreglado).*
    - Terminado: zod en `mcp/tools.js`, `tools:export` + test de desincronía, ruta con lista de permitidos y test de campos excluidos; contrato «Servido» con `version`; Prometeo avisado.
  - 2. `interpret` + registro (`command_bar_proposals`) detrás de flag, **modo sombra**: el servidor pide a `prism-2b` (alias LiteLLM) el plan de la frase y lo guarda, sin aplicar nada · M — *En PR #242 contra `v2` (`feat/v2-command-bar-interpret`, depende de #241), 20/12; pendiente de fusionar. Flag `PRISM_COMMAND_BAR_MODEL_URL` (apagada por defecto); system = `messages[0]` de ds_v3 byte a byte, user = solo la frase; valida contra `ALLOWED`; tabla `command_bar_proposals` + `…/verdict`. `npm test` verde, reviewer OK (P1 arreglado). Pendiente: GBNF, export JSONL, medir p95 con el modelo real.*
    - Terminado: flag apagado por defecto y sin modelo la barra no aparece; con flag, cada frase deja fila con frase, hash del snapshot, JSON crudo, alias y latencia; el plan valida contra el array servido tras traducir; nada se escribe en el tablero; tests con modelo simulado.
  - 3. Aplicar acciones al confirmar · M — **decide Oscar** cuándo pasar de sombra a aplicar.
    - Terminado: vista previa del plan, confirmar aplica con `actor_kind = command_bar` y `request_id`, borrar siempre confirma, deshacer; tests y reviewer.

- **Artifacts por tarea** [autónomo la base; **decide Oscar** fusionar y desplegar en la beta] · L — ***Fusionadas en `v2` el 21/12 con OK de Oscar («Lo mergeamos y vemos cómo se usa»): #245 → dd68f22, #246 → 1ba0b17 (rama rebasada sobre `v2`, 7 commits UI, CI verde en las dos).*** Instancia beta actualizándose a imagen local `v2-1ba0b17`. Cuatro ajustables pendientes de que Oscar la pruebe (abajo). Historia: diseño y troceo en `docs/artifacts-design` (artifact 61015d4f; fuente `/tmp/iris-artifacts/`). Oscar decidió la 1 (base ya, sí); para la interfaz rechazó «Documento primero» («no me acaba de gustar… diseños con fable»), pidió ver los artifacts, sus ligaciones y cómo la tarjeta los referencia, y eligió **«A · Biblioteca»** de las dos rondas de Fable (artifact 71dee013). Las demás decisiones siguen abajo tal cual.*
  - Qué hace ya: documentos del espacio inmutables (BLOB, 5 MB, 200 MB y 2000 por espacio), `tasks.source_artifact_id` (un origen por tarjeta) y `artifacts.task_id` (resultado); rutas de subir/listar/ver/servir/leer por páginas con CSP `sandbox` sin origen y sin red; permisos en `permissions.js` (subir miembro/agente, leer viewer, borrar admin); historial en la tarjeta; MCP `kanban_add_artifact` y `kanban_read_artifact` con el contenido dentro de `untrusted()`.
  - Interfaz (A · Biblioteca): vista de artifacts del espacio junto a Tablero y Lista (tabla con icono, nombre, ligación —*3 of 10 done*, *Result of ART-1*, *Not linked*—, quién y cuándo; filtros y contador); página de cada documento con el documento y sus tarjetas agrupadas por estado (en el móvil, hoja desde la barra de abajo); en el pie de la tarjeta, *From* + nombre sin extensión y *n results*; al abrirla, bloque **Source** sobre la descripción (con «Issue 1 of 10 from this document · 3 of 10 done») y **Results** debajo; en el móvil la tarjeta abierta es una sola columna (Origen, Detalles en rejilla, Descripción, Resultados, Comentarios) y en escritorio los campos van a la columna derecha. Ida y vuelta documento ↔ tarjeta, una capa cada vez.
  - Estado: backend 186/186, MCP 31/31, frontend 1268/1268 (67 ficheros), `tsc` y build limpios, CI de las dos PRs en verde. Probado con el caso real (el documento de diseño y sus 10 tarjetas): 41 medidas con Playwright en escritorio 1440 y teléfono 390 —orden de los bloques, la biblioteca diciendo *3 of 10 done* / *Not linked* / *Result of ART-1*, la página listando sus 10 tarjetas en 4 grupos, ida y vuelta documento ↔ tarjeta, iframe `sandbox` sin origen, el teclado entrando en la página y volviendo a la tarjeta, ningún control de artifacts < 28 px, sin desborde— (`/tmp/prism-a-shots/verify.js`; capturas `/tmp/prism-a-shots/out3/`).
  - Revisores (tres, ángulos separados): seguridad encontró un ReDoS cuadrático en `htmlToText` (124 s para 600 KB → 2 ms), la ausencia de tope de artifacts por espacio, `inline` por defecto sin `Sec-Fetch-Dest`, claves de espacio/estado fuera de `untrusted()`, caracteres bidi en el nombre y `alreadyResultOf` silencioso; corrección, el resultado perdido al repetir bytes y la lista de resultados rancia al cambiar de tarjeta; interfaz, cuatro P1 de teclado (el iframe se comía el Tab, los botones se desactivaban bajo el teclado y el foco caía al `body`, objetivos de 20 px, 5 MB pintados enteros). **Todos corregidos.** Segunda ronda (A · Biblioteca): dos revisores —corrección/seguridad e interfaz/accesibilidad—; corregidos el foco que se perdía al abrir una capa desde el tablero y no volvía al cerrarla, el trampa-de-foco que no dejaba Tab desde fuera, controles de 16–20 px (*See the other 9*, *Unlink*, *Add*), la extensión repetida en el pie, la hoja sin botón de cierre, el icono redondeado (en el diseño es cuadrado), las versalitas de sección duplicadas en tres ficheros y un avatar con `text-white` en vez del token. **Todos corregidos.**
  - Quedan, anotadas sin decidir: si el token de run del ejecutor debe poder subir resultados (hoy no puede, y la herramienta se anuncia); un `TabList` compartido para las pestañas del panel (el patrón actual no anuncia qué panel se muestra); si algún cliente no-navegador necesita `/content` en `inline`.
  - Cuatro ajustables de la comparación visual del 21/12 (no bloquean el merge; irían a una rama propia si Oscar los pide): ① menú «⋯» por fila de la biblioteca (rename/delete/descargar — hoy no hay rename/borrar en artifacts), ② etiquetas de texto en las pestañas Board/List/Artifacts del móvil (hoy solo icono), ③ botón X visible en la hoja del documento (hoy backdrop+Escape, y el mockup tampoco dibuja X), ④ contador en la pestaña «Artifacts» (el diseño muestra «Artifacts 5»).

## Después del contrato y del chip A (chip A elegido; aprobado por Oscar vía Zeus, 08/12)

- **Barra de comandos ⌘K en lenguaje natural** [autónomo; J: entra en la 2.0 solo si está lista antes de la beta] · L
  - Escribe «crea una tarea para arreglar el login en móvil antes del viernes y que la coja Codex», «mueve la de login a review y asígnasela a Pam», «¿qué tiene bloqueado Codex?», «etiqueta las nuevas». El modelo traduce a acciones del tablero; **se enseña el plan antes de aplicarlo**; todo lo que borra pide confirmación siempre.
  - Modelo: el de la Spark vía **LiteLLM, ruta compatible con OpenAI**; URL, modelo y clave por configuración del servidor (nunca en el repo ni en el cliente). Prometeo midió 83 % de acierto en argumentos y rechazo correcto de lo ambiguo. Si su modelo pequeño (`~/.codync/bots/e8cb886f-…/workspace/prism-tiny/`) llega con herramientas recortadas, solo cambia el modelo tras la ruta.
  - **Fuente única: las definiciones de herramientas del servidor MCP**; al modelo se le muestra un subconjunto (crear, mover, asignar, etiquetar, buscar, comentar; borrar solo con confirmación). Nombres de tareas, miembros y columnas se resuelven en el cliente contra el snapshot del tablero; si hay ambigüedad, se pregunta en la propia barra.
  - Lo aplicado queda en el historial con `actor_kind = command_bar`, el miembro que la usó y el `request_id`.
  - Esquema único con Prometeo (08/12, propuesto): el servidor publica el subconjunto sacado del registro del MCP (`kanban_create_task`, `kanban_update_task` para asignar y etiquetar, `kanban_move_task`, `kanban_find_issues`, `kanban_add_comment` solo `note`) con los nombres reales (`id`, `assigned`); `contract.py` lo lee de ahí en vez de replicarlo. Cambiar de modelo = cambiar el alias de LiteLLM.
  - Esquema publicado, acordado con Prometeo (08/12, vía Zeus; detalle en `…/e8cb886f-…/workspace/prism-tiny/esquema-servido.md`): marca **campo a campo** el subconjunto de la barra. `find_issues`: incluye `harness`; excluye `claimable`, `workingFor`, `waiting`. `create_task`: excluye `dueDate`, `estimate`, `parentId`, `dependsOn`, `attachments`. `comment_type`: solo `note`. Lo más simple: una lista de campos permitidos por herramienta junto al registro del MCP; test que falla si el esquema publicado incluye un campo excluido.
  - Salida del modelo: `ref` (admite un trozo del título) y `assignee`; el resolutor del cliente los traduce a los nombres reales de cada herramienta (`id`/`taskId`, `assigned`/`assignee`). `mode` de etiquetas (añadir/quitar/sustituir) se queda en el modelo: el cliente calcula la lista final y nunca reenvía `mode`.
  - Contrato con Prometeo en **`docs/command-bar-contract.md`** (él lo lee de ahí; `esquema-servido.md` es su memoria, no se escribe). Propuesto el 08/12: `GET /api/v1/command-bar/tools` → `{version, tools}` en formato OpenAI, subconjunto campo a campo, generado desde `mcp/tools.schema.json` exportado del registro zod. *Servido en PR #241 (20/12), pendiente de fusionar; «Estado» del contrato actualizado.*
  - Primera sub-entrega (S-M): mover el zod a `mcp/tools.js` + `tools:export` + test de desincronía + ruta con lista de permitidos y test de campos excluidos.
  - Sub-entregas: proxy servidor → LiteLLM con subconjunto de herramientas (M) · resolutor de nombres en cliente (M) · UI ⌘K con vista previa, confirmación y deshacer (M, con `impeccable` y reviewer) · eval con el golden de Prometeo (S).
  - Terminado: las 4 frases de ejemplo dan el plan correcto en la vista previa; borrar nunca se aplica sin confirmar; sin modelo configurado la barra se oculta sin errores; tests de resolutor, proxy (modelo simulado) y UI; eval ≥ 83 %; consultar a Hefesto antes de cargar la Spark.
- **Portar el tagger de la v1** [autónomo, opcional] · M
  - Sugiere tipo y etiquetas y **una persona aprueba**, como en la v1; misma ruta compatible con OpenAI. Lo aceptado o rechazado queda en el historial como dato de entrenamiento.
  - Terminado: sugerencias visibles, aprobar/rechazar por tarea y en bloque, nada se escribe sin aprobación; tests.

## Siguiente

- ~~**Pulido del chip (en #232)**~~ · S — hecho y fusionado con #232 (08/12): los 5 resueltos.
  1. Móvil, detalle: «Trabajando ahora» solo está en la pestaña Detalles; en Contenido no se ve que un agente la tiene. Mostrar el chip bajo el título.
  2. Móvil, lista: no aparece ni el agente ni su estado (solo el avatar del asignado). Poner el chip compacto o el punto de estado.
  3. Tarjeta «Te espera»: el botón «Answer» relleno en primario pesa más que el título, y la insignia «?1» de debajo repite la señal. Botón secundario o ghost y quitar la insignia cuando ya está la línea.
  4. Lista en escritorio: el título se corta a unos 20 caracteres mientras «Last signal», Epic y Pts dejan hueco. Darle al título el ancho flexible.
  5. Comentarios de agente: el avatar «O» (miembro) y el chip «Codex · Oscar» se repiten; fecha absoluta «Dec 8, 2026 - 13:12» junto a «just now»; «expires … without a signal» se lee raro. Quedarse con el chip, usar fecha relativa con la absoluta en el title y «caduca en 30 min sin señal».


- ~~**Sin preguntas ni respuestas en Prism (en #232)**~~ · S — **hecho y fusionado con #232** (02f0cc9…f31787a). Decisiones con menos piezas: el reclamo solo tiene `working | blocked`; `kanban_block_task(id, reason)` basta; el agente sale del bloqueo informando progreso (fuera `unblock` en API, MCP y botón); un bloqueado no caduca (la persona responde en el harness, puede tardar) y se libera a mano, al borrar su token o al desactivar al miembro; `?waiting=1` = bloqueados; se ve «Waiting for you: motivo · hace X». Fuera `kanban_answer_comment`, `options`, «?N» y Answer. Queda solo para el ejecutor antiguo (se va con «Retirar el ejecutor de la UI»): tipos `question`/`answer` en REST, el formulario de respuesta y `pendingQuestionText`. Tests 967/81/1265, build OK, reviewer sin P0/P1. Capturas: `workspace/pr232-sin-preguntas.html`. Terminado: CI verde y Oscar ve las capturas.
- **Conectar cada harness (docs + prueba real)** [autónomo; consultar a Hefesto si algo pesa en la Spark] · M — *guía hecha en #239 (`docs/harnesses.md`); probados de verdad Claude Code y pi (10/12). Quedan OpenCode, Codex y Hermes: hace falta una máquina con proveedor de modelo con sesión para ellos*
  - Terminado: guía para Claude Code, Codex, OpenCode, pi, Hermes y Codync; tres harness reales cogen, se bloquean y entregan una tarea con PR en una instalación de prueba.
- ~~**CHANGELOG 2.0.0**~~ [autónomo] · S — *Hecho: #239 fusionada en `v2` (dbe1f01, 10/12).* entra: agentes externos, chip, actor tipado; se va: pipelines, Folio, terminal, ejecutor (apagado); instalación nueva. Terminado: sección 2.0.0-beta.1 en CHANGELOG.md.
- ~~**docs/ al día y SECURITY.md**~~ [autónomo] · M — *Hecho: #239 (10/12). Además `mcp/README.md` reescrito (describía el MCP de la 1.x) y `docs/agent-contract.md` corregido (`PRISM_URL` → `KANBAN_API_URL`).* sin referencias a lo quitado; endpoints y MCP coinciden con el código; modelo de tokens de agente. Terminado: grep sin pipelines/Folio/ejecutor salvo notas de retirada.
- ~~**README de la v2**~~ [autónomo; frase de A] · M — *Hecho: #239 (10/12), con tres capturas reales de 2.0.* qué es, instalar en un comando, conectar un agente, capturas nuevas. Terminado: README en `v2` con capturas reales.
- ~~**Imagen Docker en GHCR**~~ [autónomo hasta el push de la imagen; H aceptada] · M — *Hecho: #235 fusionada en `v2` (a19f3cc, 10/12). Antes:* imagen de 194 MB (arm64) probada en local (setup, datos tras reinicio, CLI); el workflow solo publica con tag `v2.*` (`-beta` → `:next`). Pendiente: CI de la PR.* workflow que construye `ghcr.io/oscarmenendezgarcia/prism` en tags (`2.0.0-beta.1` → `:next`). Terminado: la imagen se construye y arranca en local con volumen de datos; el workflow solo publica con tag (el tag lo pone Oscar).
- ~~**Probar proxy inverso y móvil**~~ [autónomo; el móvil físico, Oscar] · M — proxy inverso probado el 10/12 (ver checklist). **Queda el móvil físico, que solo puede hacerlo Oscar**: abrir el tablero desde el móvil y decir si la lista, el chip y el detalle se ven bien (en móvil la lista oculta la columna Agente).
- ~~**Empaquetar**~~ [autónomo] · S — *Hecho el 10/12: `npm pack` → `npm i -g` en prefijo limpio con `HOME` limpio → servidor → token de agente → `prism init --token` → el MCP de esa entrada reclama, informa, se bloquea y entrega. El token no se imprime, `~/.claude.json` queda en 0600 y las otras entradas se conservan.*
- **Limpiar ramas `feat/v2-*` mergeadas en local** [autónomo] · S

## Release (siempre con OK de Oscar)

- **Beta `2.0.0-beta.1` en `next`** [OK de Oscar en el momento] · S — tras el checklist hasta empaquetar. Terminado: `npx prism-kanban@next` arranca en limpio; nuestros bots la usan 1-2 semanas; incidencias de la beta en este backlog.
- **PR `v2` → `main`** [OK de Oscar] · S — merge commit solo para esa PR (G).
- **Publicar 2.0.0** [OK de Oscar] · S — tag, release, `npm publish`, imagen `:2`; `npx prism-kanban@2` arranca en limpio; `@1` instala la 1.7.1.
- **Limpieza final** [autónomo, tras la PR] · S

## Más adelante

- **2.1**: webhooks y avisos al agente y a las personas (Entrega 5, decisión E) · L · borrar el código del ejecutor (C) · M · ⌘K si no llega a la beta (J)
- Modelo pequeño propio detrás de la barra ⌘K · M — lo estudia Prometeo; si llega con herramientas recortadas, solo cambia el modelo tras la ruta LiteLLM. Si pide los esquemas del MCP, se los paso. Reglas para la barra de comandos (Prometeo, informe `…/e8cb886f-…/workspace/prism-tiny/INFORME-crear-tarea.md`): las fechas relativas («antes del viernes») las resuelve un módulo determinista con la fecha de hoy, no el modelo; el asignado se valida contra el equipo y los harness activos y, si no existe, se pregunta en vez de fallar
- Varios agentes en la misma tarea (subtareas por agente) · M
- Verificar el harness (firma o atestación del cliente) · L
- Email, seguidores, enlazar PR/commits automáticamente · M-L
- Backlog y sprints · L · Importador de Jira · M · SSO y permisos por espacio · L
- PR en GitLab y Gitea · M · Partir el bundle del frontend · S

---

## Registro

- 22/12 (21:50): **Los menores del revisor del pulido Emil (#257).** Fusionada con squash en `v2` → bd3d8dc (CI verde en los tres commits; revisor 1.ª pasada «OK con notas» —su IMPORTANTE era un test que no moría con el fallo puesto, arreglado con `instant` en el Modal y probado con mutantes—, 2.ª pasada «OK» sin bloqueantes y sus cuatro menores aplicados). Qué entra: Escape cierra solo el menú sobre un diálogo (window capture + stopPropagation) y se cede a la capa de encima (⌘K delante del menú de espacio); el foco vuelve al botón que abrió el menú en Safari (`elementFromPoint` en el centro del ancla); los tooltips se cierran al redimensionar; el tirón de la hoja se mide con las últimas muestras (test nuevo, verificado con mutante); ArrowUp sin ítem enfocado lleva al último; `shown` como condición única de clic-fuera, Escape y foco. Beta `v2-bd3d8dc` (mismo bind, puertos, restart y env); rollback con `v2-80e52f1`; backup `/home/oscar/prism-backups/pre-v2-bd3d8dc-20261222-214330/` (integrity ok, con -wal y -shm); datos iguales (50/5/1/6/5/59); MCP de la imagen en `~/.prism-v2-beta/mcp-v2-bd3d8dc/` (rollback `bin/prism-mcp.prev-bd3d8dc`), 21 tools e `instructions` de 2919 car. Hoja del móvil probada en la beta real: 9/9 (abre con el foco dentro y sin transform vivo, tirón lento no cierra, gesto rápido cierra, Escape cierra y devuelve el foco a la barra, el fondo cierra), con documento de 2 issues sembrado y borrado (capturas y vídeo en `workspace/emil/shots/hoja-beta/`). Texto en gris en el móvil a 3x: **ya pasaba** — medido con `lcd.cjs` en las dos builds: 24/65 ejecuciones de texto sin subpíxel antes (23 iconos + «prism») y 24–25/65 después (24 iconos + «prism» en 3 de 4 pasadas); la única diferencia es un icono más dentro del scroller de la columna, sin capa nueva. Queda sin tocar, como pidió Oscar, junto con «Getting started» y los 44 px de filtros y pestañas del móvil.
- 22/12 (20:35): **Pulido Emil de las interacciones (#256).** Fusionada con squash en `v2` → 80e52f1 (CI verde; revisor: 3 BLOQUEANTES y 3 IMPORTANTES corregidos, 2.ª pasada sin bloqueantes). Tokens de movimiento (ease-out/in-out/drawer, `utils/motion.ts`), `press` en todo lo pulsable, menús y paneles desde su botón, menú de cuenta con teclado, ⌘K sin animación, toast sin transform, hoja del móvil arrastrable, tooltips con salto de retardo, reduced-motion que conserva los fundidos. Único cambio estático: subtítulo de columna vacía `text-tertiary` (pendiente de OK de Oscar, junto a «Getting started» y objetivos de 44 px en el móvil). Beta `v2-80e52f1` (mismo bind, puertos, restart y env); rollback con `v2-318bd74`; backup `/home/oscar/prism-backups/pre-v2-80e52f1-20261222-203519/` (integrity ok); datos iguales (46/5/1/6/5/54); MCP de la imagen en `~/.prism-v2-beta/mcp-v2-80e52f1/` (rollback `bin/prism-mcp.prev-80e52f1`), 21 tools con las de artifacts. Artifact 6314526c-3afe-4de1-8ac6-bac825d28704 «Prism · Pulido (Emil)».
- 22/12 (17:10): **Reglas de los agentes servidas por Prism (PB-24, #255).** Fusionada con squash en `v2` → 318bd74 (CI verde en 5a8927e, revisor: 3 IMPORTANTES corregidos, 2.ª pasada aprobada). Beta `v2-318bd74` (mismo bind, puertos, restart y env); rollback con `v2-2725706` conservado; backup `/home/oscar/prism-backups/pre-v2-318bd74-20261222-170615/` (integrity ok). Verificado: 200 en los dos bind; `GET /api/v1/agent-instructions` 401 sin token y 200 con token temporal de agente (borrado); MCP `initialize` con `instructions` (2.919 car., igual que la REST, con el añadido de la beta en `/home/oscar/prism-v2-beta-data/agent-instructions.md`); datos iguales (45/5/1/6/5/46). `prism-mcp` de los bots pasa del npm 2.0.0-beta.1 (sin herramientas de artifacts) al MCP de la imagen (`~/.prism-v2-beta/mcp-v2-318bd74/`; rollback `bin/prism-mcp.prev-20261222`): zeus, dedalo e iris dan `instructions` + `kanban_add_artifact`/`kanban_read_artifact`; Claude Code 2.1.337 en sesión nueva las cita. pi 1.5 solo mete la primera línea y Hermes 1.0.3 nada: lo cubre la línea puntero del alta (comentada en PB-5).

- 22/12 (15:45): **Pulido del scroll único (#254).** Fusionada con squash en `v2` → 2725706 (CI verde en a5a0c69, revisor pass). Beta `v2-2725706` (mismo bind, puertos, restart y env); rollback con `v2-a158c3d` conservado; backup `/home/oscar/prism-backups/pre-v2-2725706-20261222-154145/` (integrity ok). Verificado: 200 en los dos bind, MCP 21 tools con las de artifacts, datos iguales (38/5/1/6/5/36). En la beta real (sesión temporal de Iris, borrada, `last_seen_at` restaurado): nombres de columna y títulos de tarjeta con subpíxel en «Prism beta», «Relevo» y «optcg-search» a 1440/1512/1920/1728, claro y oscuro, arriba y bajado (antes, «In review» y «Done» en gris); «Nothing here» centrado en lo visible (400/441/490 px a 1440/1512/1920, como antes de #252); scroll único, nombres pegados, teclado y móvil bien. Capturas en `/home/oscar/prism-captures/v2-2725706/`.

- 22/12 (14:45): **Scroll único del tablero (#252).** Fusionada con squash en `v2` → f7bf8fd (CI verde en f3b7f19, revisor sin bloqueantes tras 2 pasadas). Beta `v2-f7bf8fd`; backup `/home/oscar/prism-backups/pre-v2-f7bf8fd-20261222-144451/` (integrity ok). Verificado en la beta real (espacio «Prism beta», 4 anchos de escritorio × 2 temas + 390): la rueda sobre cualquier columna llega al final, cabecera y nombres de columna fijos, móvil igual. Datos iguales (38/5/1/6/5/36). Capturas en `/home/oscar/prism-captures/v2-f7bf8fd/`.
- 22/12 (15:16): **Chevrons de los desplegables (#253).** Fusionada con squash en `v2` → a158c3d (CI verde en 16643ab, revisor aprobado en 2.ª pasada). Beta `v2-a158c3d` (mismo bind, puertos, restart y env); rollback con `v2-f7bf8fd` conservado; backup `/home/oscar/prism-backups/pre-v2-a158c3d-20261222-151512/` (integrity ok). Verificado: 200 en los dos bind, MCP 21 tools con `kanban_add_artifact`/`kanban_read_artifact`, datos iguales (38 tarjetas, 5 tokens, 1 artifact, 6 usuarios, 5 espacios, 36 comentarios). En la beta real (sesión temporal de Oscar, solo lectura, borrada y `last_seen_at` restaurado): selector de rol «Member» del equipo, crear issue e issue abierta a 1512 @2x y 390 @3x, claro y oscuro: 62 medidas, margen texto/chevron igual ±0,96 px y centrado ±0,97 px. Capturas en `/home/oscar/prism-captures/v2-a158c3d/`.

- 22/12 (13:55): **OK de Oscar — scroll del tablero.** #251 fusionada con squash en `v2` → fad8fb8 (CI verde en 9471ca2, CLEAN, sin rebase). Beta con imagen local `v2-fad8fb8` (mismo bind, puertos, restart y env); rollback con `v2-fc58101` conservado, backup pre-upgrade en `/home/oscar/prism-backups/pre-v2-fad8fb8-20261222-134805/` (integrity ok). Verificado: 200 en los dos bind, sin errores ni reinicios, datos iguales (38 tarjetas, 5 tokens, 1 artifact, 6 usuarios, 5 espacios, 36 comentarios), MCP con `kanban_add_artifact`/`kanban_read_artifact`. En la beta real, espacio «Prism beta», columna To do (11 tarjetas): a 1512×982 @2x la rueda baja 872/872 px con la última tarjeta visible; 80 eventos de trackpad (deltaY 4) bajan 320 px, y siguiendo con los mismos eventos se llega al final con 220. A 390×844 @3x: rueda 1330/1330, trackpad 320 px tras 80 y final con 340, y 3 deslizamientos táctiles llegan a la última tarjeta. Sin errores de consola. Capturas en `/home/oscar/prism-captures/v2-fad8fb8/`. Sesión temporal borrada.

- 22/12 (12:05): **OK de Oscar («si») — aire en «Papel».** #250 fusionada con squash en `v2` → fc58101 (CI verde en c28a88e, CLEAN, sin rebase). Beta con imagen local `v2-fc58101` (mismo bind, puertos, restart y env); rollback con `v2-f1a4ce6` conservado, backup pre-upgrade en `/home/oscar/prism-backups/pre-v2-fc58101-20261222-120102/` (integrity ok). Verificado: 200 en los dos bind, arranque sin errores ni reinicios, datos iguales (38 tarjetas, 5 tokens, 1 artifact, 6 usuarios, 5 espacios, 36 comentarios), MCP con `kanban_add_artifact`/`kanban_read_artifact`. Medido en el DOM del espacio «Prism beta»: margen 60 px a 1512 y 20 px a 390, 14/12 px entre tarjetas, relleno 18×20, claro por defecto, sin errores de consola. Capturas en `/home/oscar/prism-captures/v2-fc58101/`. Sesión temporal borrada.

- 22/12 (11:05): **OK de Oscar — lavado de cara.** #249 («B · Papel») fusionada con squash en `v2` → f1a4ce6 (CI verde en ed9ab93, CLEAN, sin rebase). Beta con imagen local `v2-f1a4ce6` (mismo bind, puertos, restart y env); rollback con `v2-1ba0b17` conservado, backup pre-upgrade en `/home/oscar/prism-backups/pre-v2-f1a4ce6-20261222-110454/`. Verificado: 200 en los dos bind, arranque sin errores, datos iguales (38 tarjetas, 5 tokens, 1 artifact), MCP con `kanban_add_artifact`/`kanban_read_artifact`, capturas a 1440 y 390 del espacio «Prism beta»: piel Papel en claro por defecto, sin errores de consola. Sesión temporal borrada.

- 22/12 (00:40): **OK de Oscar — «Lo mergeamos y vemos cómo se usa».** Fusionadas en `v2`: #245 (dd68f22) y #246 (1ba0b17; la rama se rebasó sobre `v2` tras el squash de #245 — 7 commits UI, `git rebase --onto`, CI verde antes de fusionar). Beta desplegada (01:10): contenedor `iris-prism-v2-beta` con imagen local `v2-1ba0b17` (bind `/home/oscar/prism-v2-beta-data`, rollback con `v2-5048578` conservado, backup pre-upgrade en `/home/oscar/prism-backups/pre-v2-1ba0b17-20261222-010157/`); verificado con documento real + 2 issues + claim de agente de prueba, todo limpiado después (nota `prism-v2/beta-despliegue.md`). Los cuatro ajustables de la comparación visual esperan el uso real de Oscar. #241/#242 (⌘K) siguen abiertas, sin decisión.
- 21/12 (noche): comparación ojo a ojo de las 8 pantallas de artifacts con el diseño A (artifact 71dee013, verificado: el 61015d4f era el diseño rechazado) con visión real (`vision_analyze`; el motor Hermes ya tiene `model.supports_vision` declarado). **Veredicto: fusionable #245+#246, sin bloqueantes.** Fiel en estructura, etiquetas (*N of M done*, *Result of*, *From*, *n results*), Source/Results en orden, grupos por estado con barra, una columna en la tarjeta móvil y hoja desde abajo. `functional.cjs` ejecutado: 7/7 (Escape devuelve el foco, controles ≥28 px). Cuatro ajustables anotados en el ítem de artifacts. El demo :3123 quedó reconstruido con HEAD `1b34958` (el proceso de las 18:19 no tenía los tres últimos commits y petaba la pestaña). Capturas y pares lado a lado en `workspace/shots/artifacts-compare/`.
- 21/12 (tarde): Oscar rechaza «Documento primero» y, tras dos rondas de diseños de Fable, elige **A · Biblioteca**; implementada en `feat/v2-artifacts-ui` (PR #246, 11 commits, CI verde). Estructura y flujo con los tokens actuales, sin colores ni estilos sueltos, para que el lavado de cara (be3259e6) se aplique barato. Sigue sin fusionar: espera OK de Oscar.
- 21/12: artifacts por tarea — base e interfaz en PR #245 y #246 contra `v2` (ramas `feat/v2-artifacts-store`, `feat/v2-artifacts-ui`). Oscar: «si al 1, y documento primero». Tres revisores, corregidos sus P0/P1. Sin fusionar: espera OK de Oscar para merge y para la beta.
- 10/12: OK de Oscar para la beta. #240 (versión + install.sh @1) fusionada en `v2` (4e82136). `npm publish` bloqueado sin sesión de npm en la Spark; tag retenido hasta entonces. `latest` sigue en 1.7.1.
- 08/12: Dédalo crea su backlog y comprueba tests y build en verde. Iris lo une aquí; única fuente.
- 08/12: Oscar (vía Zeus): sin migración; la v2 arranca limpia.
- 08/12: nuevo modo de trabajo (Zeus): Iris sigue sola; a Oscar solo las decisiones, agrupadas en la tabla de arriba.
- 08/12: Oscar: sin pipelines; agentes de cualquier harness cogen tareas y se ve harness y miembro. Backlog rehecho alrededor de eso; contrato en `docs/agent-contract.md`; boceto en `workspace/prism-v2-agentes.html`. PR #228 mergeada; #229 (prism init) y #230 (Markdown) abiertas.
- 08/12: prototipo con 3 variantes de harness + miembro (`workspace/prism-v2-variantes.html`); decisión 0 pasa a «elegir variante» (recomiendo A). Anotado el modelo diminuto de Prometeo en «Más adelante» (no bloquea).
- 08/12: Oscar (vía Zeus) aprueba la barra ⌘K en lenguaje natural y el actor tipado en `task_history`. Comprobado: hoy el actor es texto libre y no distingue persona, agente ni modelo → ítem en «Ahora». ⌘K y tagger, tras el contrato y el chip A. Nueva decisión J.
- 08/12: hallazgos de Prometeo (vía Zeus): lista de harness abierta (falta Codex) pasa a «Ahora»; reglas de fechas y asignado anotadas en la barra de comandos.
- 08/12: Oscar (vía Zeus) elige la **variante A** (chip «Codex · Pam» con punto de estado): decisión 0 cerrada. Contrato (`feat/v2-agent-claim`) y chip (`feat/v2-worker-chip`) ya en marcha; B y D se aplican con mi recomendación salvo que Oscar diga otra cosa. J sigue abierta.
- 08/12 (tarde): PRs abiertas contra `v2`: #229 (prism init), #230 (Markdown), #231 (contrato de agentes, API + MCP), **#232 (chip y UI de agentes, apilada sobre #231; 965/965 tests)**. Orden de merge: #231 → #232. Rama `chore/v2-backlog` subida a origin: este fichero ya no depende de una máquina. Sin PR aún: lista de harness abierta (Codex) y el resto del actor tipado.
- 08/12 (13:15): fusionadas en `v2` #229 (1f66014) y #230 (43b9ddb, tras pasada en navegador). #231 fusionada (6951506, 12:10Z; no la fusioné yo en este turno, ya lo estaba). #232: CI verde y MERGEABLE, pasada de diseño con `impeccable` hecha y 11 capturas para Oscar; la retengo hasta que las vea. Corrección: en un mensaje anterior dije a Zeus que #229 y #230 estaban fusionadas cuando no lo estaban.
- 08/12: Oscar (vía Zeus) decide «arreglar los retoques antes de mergear» la #232. Hechos los 5 en `feat/v2-worker-chip` (4 commits, subidos), reviewer OK con notas (aplicadas), capturas en `workspace/pr232-pulido-capturas.html`. Sin merge hasta que Oscar lo vea.
- 08/12 (tarde): Oscar (vía Zeus): «busquemos siempre la simplicidad» y fuera las preguntas y respuestas de Prism. Hecho en #232 (02f0cc9…f31787a): solo estado «Te espera» con motivo; contrato, MCP, API y UI simplificados. Sigue sin merge hasta el OK de Oscar.
- 08/12: Prometeo (vía Zeus) fija el esquema de ⌘K: `ref`/`assignee` traducidos en el cliente, `mode` nunca se reenvía, subconjunto campo a campo, `actor_kind` desde `req.user.agent`, filas no fiables sin cuentas y tabla `command_bar_proposals` con export JSONL. Añadido a ⌘K y al actor tipado.
- 08/12: contrato del esquema de ⌘K propuesto a Prometeo en `docs/command-bar-contract.md` (ruta, formato `tools`, subconjunto campo a campo). Ruta aún sin implementar.
- 08/12 (14:05): #232 fusionada en `v2` (1b22fb3) con OK de Oscar.
- 09/12: Oscar (vía Zeus) acepta A–J tal como las propuse: ejecutor fuera de la UI, webhooks a la 2.1, beta 1-2 semanas con nuestros bots, Docker en GHCR, ⌘K solo si llega. Sin decisiones abiertas; quedan los OK de beta, merge a `main` y publicación.
- 09/12: #233 (ejecutor fuera de la UI) fusionada en `v2` (325165d). Siguiente: lista de harness abierta.
- 10/12 (Zeus, 11:00): seguir sola la ruta de cierre y apuntar la beta como «pendiente del OK de Oscar». PR #234 (lista de harness abierta, reviewer OK) y #235 (imagen Docker GHCR); actor tipado en `feat/v2-typed-actor` (en revisión); CHANGELOG, README, docs y SECURITY.md en `docs/v2-changelog`.
- 10/12: #234 (lista de harness abierta, con #236), #235 (imagen GHCR), #237 (actor tipado) fusionadas en `v2`. Con eso la ruta de cierre [autónomo] queda terminada salvo docs.
- 10/12: #238 (CLI de la beta) y #239 (docs, CHANGELOG, SECURITY, guías de harness) fusionadas en `v2`. La beta está lista para publicar: **pendiente del OK de Oscar** (bump + `install.sh` a `@1`, `npm publish --tag next`, tag `v2.0.0-beta.1`).
- 10/12: probado de punta a punta contra el tip de `v2`: agente por MCP (pi) que reclama, informa, se bloquea, se desbloquea y entrega, con las 8 filas del historial atribuidas al agente (harness y modelo) y la corrección de una persona saliendo en `GET /api/v1/history/corrections`. Y en un `npm pack` instalado en limpio: `prism init --token` escribe la entrada (0600, sin filtrar el token) y el MCP de esa entrada trabaja el tablero.
- 10/12: imagen Docker construida y probada en local; proxy inverso probado (`ALLOWED_HOSTS`, `ALLOWED_ORIGINS`, `PRISM_TRUST_PROXY`). Dos hallazgos del reviewer corregidos antes de publicar: `docs/agent-contract.md` hablaba de `PRISM_URL` (es `KANBAN_API_URL`) y `mcp/README.md` seguía describiendo el MCP de la 1.x con `~/.claude/settings.json`.
- 20/12: ruta `GET /api/v1/command-bar/tools` servida en PR #241 contra `v2` (`feat/v2-command-bar-tools`), sin fusionar. Contrato «Servido desde la rama feat/v2-command-bar-tools (9e6972b), 20/12/2026; pendiente de fusionar en v2», `version` `35cb59d5007c`. Nuevo ítem «⌘K con prism-2b» en «Ahora».
- 20/12: `POST /api/v1/command-bar/interpret` en modo sombra, PR #242 contra `v2` (depende de #241), sin fusionar. Una `ref` con forma de clave solo vale si la frase la dice: en ds_v3 las 870 `ref` son claves del tablero de ejemplo del system prompt; se esperan muchos `unresolved` en sombra (señal para la opción b, estado del tablero en el prompt).

# Prism v2 — Backlog

Lo lleva Iris. **Única fuente** desde el 08/12/2026: incluye el backlog de Dédalo (`~/Projects/prism-v2-plan/BACKLOG.md`, ya retirado). Zeus lo revisa cada día a las 11:00.
Base: `origin/v2` (1ff45c7). `main` y npm `prism-kanban` siguen en v1.7.1. Entregas 1–4 hechas (PRs #219–#227).

Marcas: **[autónomo]** lo hago sin esperar (rama desde `origin/v2`, PR contra `v2`) · **[decide Oscar]** necesita respuesta (con mi recomendación).
Tamaño: S (horas) · M (1-2 días) · L (varios días). Nada llega a `main`, npm ni Docker sin OK de Oscar.

**Principio (Oscar, 08/12): «Busquemos siempre la simplicidad».** Ante una duda de alcance o diseño, la opción con menos piezas, anotada aquí.

**Modo de trabajo (08/12, Oscar vía Zeus):** Iris avanza sola en lo [autónomo] y no informa a Oscar de avances; el estado está aquí y en «Registro». A Oscar solo le llegan, agrupadas, las decisiones de la tabla siguiente.

### Decisiones pendientes de Oscar (resumen para Zeus)

| # | Decisión | Recomendación de Iris |
|---|---|---|
| A | Posicionamiento | «El tablero donde tu equipo y sus agentes, de cualquier harness, cogen trabajo, y siempre ves quién está detrás» |
| B | Identidad del agente | Token por miembro + harness, creado por el miembro |
| C | Ejecutor de agentes de la v2 (Prism lanza los CLI en el servidor) | Fuera de la UI y apagado en la 2.0; borrar en la 2.1 (elimina el riesgo de permisos) |
| D | Reglas del reclamo | Un agente por tarea, caduca a los 30 min sin señal (salvo bloqueado), sin acciones destructivas; preguntas en el harness, no en Prism |
| E | ¿Entra la Entrega 5 (webhooks, avisos)? | No; a la 2.1 |
| F | Cómo se publica | `prism-kanban@2.0.0`; antes `2.0.0-beta.1` en `next` 1-2 semanas con nuestros bots |
| G | Merge `v2` → `main` | Merge commit solo para esa PR |
| H | Imagen Docker en GHCR | Sí |
| I | Prueba con gente real | La beta con nuestros bots cuenta; una persona más, opcional |
| J | ¿La barra ⌘K (aprobada el 08/12) entra en la 2.0 o espera a la 2.1? | Entra si está lista antes de la beta; si no, 2.1 sin retrasar el lanzamiento. El actor tipado en el historial sí entra en la 2.0 |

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

### Decisiones de Oscar (detalle)

A. **Posicionamiento** · S — sustituye a la de Dédalo («tracker para un equipo pequeño…»). Terminado: frase aprobada; guía README y docs.
B. **Identidad del agente** · S — el miembro queda garantizado por el token; el harness es declarado (no verificable). Descartado: que el agente diga en cada llamada quién es (suplantable).
C. **Ejecutor de agentes** · S-M — si sí, tarea [autónomo] «Retirar el ejecutor de la UI» (M). Sustituye a la antigua decisión 6.
D. **Reglas del reclamo** · S — detalle en el contrato §2.
E. **Entrega 5** · S — la 2.0 = v2 actual + agentes externos.
F. **Publicación** · S — la 1.7 sigue en `@1`; rama `v1.x` solo para seguridad.
G. **Merge** · S — el repo solo permite squash; activar merge commit para esa PR y desactivarlo después.
H. **Docker en GHCR (#215)** · M — el lanzamiento ya exige probar Docker.
I. **Prueba con gente real** · S.

Resueltas: **preguntas fuera de Prism** (Oscar vía Zeus, 08/12: se queda el estado «Te espera» con motivo; fuera Answer, hilo, opciones y «?N») · **variante de harness + miembro = A, chip «Codex · Pam» con punto de estado** (Oscar vía Zeus, 08/12) · ¿se retoma la v2? (sí, con agentes externos, 08/12) · instalación de producción y migración (no hace falta migrar, 08/12).

### No bloqueantes (se quedan así salvo que digas otra cosa)

- **Backlog y sprints**: fuera de la v2 (31/10).
- **Dependencias en «In review»** bloquean hasta «Done».

### Checklist para publicar

- [ ] `prism init` registra el MCP donde Claude Code lo lee
- [ ] Contrato de agentes programado y probado con ≥3 harness reales
- [ ] README, docs/ y SECURITY.md describen la v2
- [ ] CHANGELOG 2.0.0 (instalación nueva, sin guía de migración)
- [ ] Docker, proxy inverso y móvil probados
- [ ] Empaquetado 2.0.0 probado en directorio limpio
- [ ] PR `v2` → `main` (F y G)
- [ ] Tag, release de GitHub y `npm publish` (OK de Oscar)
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
- **Lista de harness abierta** [autónomo] · S — hoy `src/utils/agents.js` solo admite claude, opencode, pi y hermes, y la API rechaza «Codex» (`'Codex' is not on the team`; hallazgo de Prometeo, 08/12).
  - Ojo (Iris, 08/12): `AGENT_IDS` es también la lista de CLI del ejecutor (`taskRuns.js`, `taskRunner.js`): añadir Codex ahí haría que el ejecutor intente lanzarlo. Y el brief dice que el responsable es una persona y el harness sale del token (#231). Plan: separar «harness conocidos» (tokens, chip, filtros) de «CLI del ejecutor», y que asignar a «Codex» signifique «lo puede coger Codex» en vez de un asignado agente. Se hace sobre `v2` cuando entre #231.
  - Terminado: lista por defecto Codex, Claude Code, OpenCode, pi, Hermes y Codync, ampliable por instalación (ajuste) y con «otro» + nombre libre; asignar a «Codex» funciona en API y MCP; nombres reservados al día; tests.
- **Tokens de agente (miembro + harness)** [autónomo; con la recomendación de B mientras Oscar no diga otra cosa] · M — *Hecho: PR #231 fusionada en `v2` (6951506, 08/12)*
  - Terminado: crear, listar y revocar en Ajustes → Agentes; la API identifica `{harness, member}`; herramientas destructivas prohibidas al rol agente; tests.
- **Reclamo, progreso, bloqueo y entrega en la API** [autónomo; con la recomendación de D] · M — *PR #231*
  - Terminado: endpoints del contrato §3 con lease de 30 min, `409 CLAIMED`, bloque `worker`/`lastWorker` y eventos en el historial; test de dos agentes reclamando a la vez.
- **Herramientas MCP del contrato** [autónomo] · M — *PR #231*
  - Terminado: `claim`, `report_progress`, `block`, `submit`, `release` y `find_issues claimable`; preguntas con `options`; tests MCP en verde.
- **Chip de trabajador en tarjeta, lista y detalle** [autónomo; variante A elegida] · M — *PR #232 contra `v2`, apilada sobre #231 (965/965 tests): chip en tarjetas, columna y facetas, «Te esperan», bloque «Trabajando ahora», historial y tokens en Ajustes. Pasada de diseño hecha (08/12, capturas en `workspace/shots/pr232/`); CI verde y MERGEABLE; **retenida hasta que Zeus enseñe las capturas a Oscar**. Hallazgos en «Pulido del chip» (Siguiente)*
  - Terminado: como el boceto (estados con texto, teclado, móvil); revisado con `impeccable` y el reviewer; tests de componente.
- **Filtro por harness y miembro + «Te esperan»** [autónomo] · S — *API en #231, UI en #232*
  - Terminado: facetas guardables en filtros guardados; tests.
- **Actor tipado en `task_history` desde el día 1** [autónomo; aprobado por Oscar vía Zeus 08/12] · M — *parcial: #231 guarda `actorMeta` (harness, miembro) en los eventos de agente; falta `actor_kind` en todos los eventos, `corrects_id` y que `X-Prism-Actor` no suplante*
  - Hoy `task_history.actor` es texto libre (nombre del usuario, cabecera `X-Prism-Actor` declarable, o «API»/«Prism»): no distingue persona, agente ni modelo.
  - Añadir `actor_kind` (`member` | `agent` | `command_bar` | `system`), `member_id`, `harness`, `model` y `request_id` (agrupa las acciones de una misma orden ⌘K); el tipo sale del token o la sesión, nunca de la cabecera.
  - Correcciones: si una persona cambia un campo cuyo último valor puso un agente o la barra, el evento guarda `corrects_id` → par (propuesta, corrección) listo para entrenar. Export JSONL de esos pares.
  - Acordado con Prometeo (08/12, vía Zeus): `actor_kind` sale de `req.user.agent` (sesión o token), nunca de la petición; en un servidor sin cuentas (`auth: false`) las filas se marcan como no fiables (`trusted = 0`) y no entran en el export.
  - Para entrenar la barra: tabla `command_bar_proposals` (`request_id`, `space_id`, `task_id`, frase, JSON crudo del modelo, resultado `accepted` | `edited` | `rejected`, alias del modelo, latencia, `created_at`); `corrects_id` del historial apunta a la fila corregida. Export JSONL por línea: frase, hash del snapshot del tablero y propuesta (+ corrección si la hay).
  - Terminado: migración idempotente (BD limpia); API, MCP y UI escriben el tipo correcto; el historial del detalle muestra el chip; tests de los cuatro tipos, de filas no fiables sin cuentas, de `command_bar_proposals` y del export JSONL, de `corrects_id` y de que `X-Prism-Actor` no puede hacerse pasar por miembro.

## Después del contrato y del chip A (chip A elegido; aprobado por Oscar vía Zeus, 08/12)

- **Barra de comandos ⌘K en lenguaje natural** [autónomo; ¿entra en la 2.0? → decisión J] · L
  - Escribe «crea una tarea para arreglar el login en móvil antes del viernes y que la coja Codex», «mueve la de login a review y asígnasela a Pam», «¿qué tiene bloqueado Codex?», «etiqueta las nuevas». El modelo traduce a acciones del tablero; **se enseña el plan antes de aplicarlo**; todo lo que borra pide confirmación siempre.
  - Modelo: el de la Spark vía **LiteLLM, ruta compatible con OpenAI**; URL, modelo y clave por configuración del servidor (nunca en el repo ni en el cliente). Prometeo midió 83 % de acierto en argumentos y rechazo correcto de lo ambiguo. Si su modelo pequeño (`~/.codync/bots/e8cb886f-…/workspace/prism-tiny/`) llega con herramientas recortadas, solo cambia el modelo tras la ruta.
  - **Fuente única: las definiciones de herramientas del servidor MCP**; al modelo se le muestra un subconjunto (crear, mover, asignar, etiquetar, buscar, comentar; borrar solo con confirmación). Nombres de tareas, miembros y columnas se resuelven en el cliente contra el snapshot del tablero; si hay ambigüedad, se pregunta en la propia barra.
  - Lo aplicado queda en el historial con `actor_kind = command_bar`, el miembro que la usó y el `request_id`.
  - Esquema único con Prometeo (08/12, propuesto): el servidor publica el subconjunto sacado del registro del MCP (`kanban_create_task`, `kanban_update_task` para asignar y etiquetar, `kanban_move_task`, `kanban_find_issues`, `kanban_add_comment` solo `note`) con los nombres reales (`id`, `assigned`); `contract.py` lo lee de ahí en vez de replicarlo. Cambiar de modelo = cambiar el alias de LiteLLM.
  - Esquema publicado, acordado con Prometeo (08/12, vía Zeus; detalle en `…/e8cb886f-…/workspace/prism-tiny/esquema-servido.md`): marca **campo a campo** el subconjunto de la barra. `find_issues`: incluye `harness`; excluye `claimable`, `workingFor`, `waiting`. `create_task`: excluye `dueDate`, `estimate`, `parentId`, `dependsOn`, `attachments`. `comment_type`: solo `note`. Lo más simple: una lista de campos permitidos por herramienta junto al registro del MCP; test que falla si el esquema publicado incluye un campo excluido.
  - Salida del modelo: `ref` (admite un trozo del título) y `assignee`; el resolutor del cliente los traduce a los nombres reales de cada herramienta (`id`/`taskId`, `assigned`/`assignee`). `mode` de etiquetas (añadir/quitar/sustituir) se queda en el modelo: el cliente calcula la lista final y nunca reenvía `mode`.
  - Contrato con Prometeo en **`docs/command-bar-contract.md`** (él lo lee de ahí; `esquema-servido.md` es su memoria, no se escribe). Propuesto el 08/12: `GET /api/v1/command-bar/tools` → `{version, tools}` en formato OpenAI, subconjunto campo a campo, generado desde `mcp/tools.schema.json` exportado del registro zod. Al servirlo en `v2`, cambiar la línea «Estado» del contrato.
  - Primera sub-entrega (S-M): mover el zod a `mcp/tools.js` + `tools:export` + test de desincronía + ruta con lista de permitidos y test de campos excluidos.
  - Sub-entregas: proxy servidor → LiteLLM con subconjunto de herramientas (M) · resolutor de nombres en cliente (M) · UI ⌘K con vista previa, confirmación y deshacer (M, con `impeccable` y reviewer) · eval con el golden de Prometeo (S).
  - Terminado: las 4 frases de ejemplo dan el plan correcto en la vista previa; borrar nunca se aplica sin confirmar; sin modelo configurado la barra se oculta sin errores; tests de resolutor, proxy (modelo simulado) y UI; eval ≥ 83 %; consultar a Hefesto antes de cargar la Spark.
- **Portar el tagger de la v1** [autónomo, opcional] · M
  - Sugiere tipo y etiquetas y **una persona aprueba**, como en la v1; misma ruta compatible con OpenAI. Lo aceptado o rechazado queda en el historial como dato de entrenamiento.
  - Terminado: sugerencias visibles, aprobar/rechazar por tarea y en bloque, nada se escribe sin aprobación; tests.

## Siguiente

- **Pulido del chip (en #232)** [autónomo; Oscar eligió «arreglar antes de mergear», 08/12] · S — **hecho en la misma rama** (commits 5da22e1…025fbfc): los 5 resueltos, revisado con `impeccable` y el reviewer (6 notas P2 aplicadas), tests 1271/965/84 y build OK. Capturas: `workspace/pr232-pulido-capturas.html`. **#232 sigue sin mergear hasta que Oscar las vea.** Terminado: los 5 resueltos y capturas de escritorio y móvil sin regresiones.
  1. Móvil, detalle: «Trabajando ahora» solo está en la pestaña Detalles; en Contenido no se ve que un agente la tiene. Mostrar el chip bajo el título.
  2. Móvil, lista: no aparece ni el agente ni su estado (solo el avatar del asignado). Poner el chip compacto o el punto de estado.
  3. Tarjeta «Te espera»: el botón «Answer» relleno en primario pesa más que el título, y la insignia «?1» de debajo repite la señal. Botón secundario o ghost y quitar la insignia cuando ya está la línea.
  4. Lista en escritorio: el título se corta a unos 20 caracteres mientras «Last signal», Epic y Pts dejan hueco. Darle al título el ancho flexible.
  5. Comentarios de agente: el avatar «O» (miembro) y el chip «Codex · Oscar» se repiten; fecha absoluta «Dec 8, 2026 - 13:12» junto a «just now»; «expires … without a signal» se lee raro. Quedarse con el chip, usar fecha relativa con la absoluta en el title y «caduca en 30 min sin señal».


- **Sin preguntas ni respuestas en Prism (en #232)** [autónomo; Oscar vía Zeus, 08/12] · S — **hecho** (02f0cc9…f31787a). Decisiones con menos piezas: el reclamo solo tiene `working | blocked`; `kanban_block_task(id, reason)` basta; el agente sale del bloqueo informando progreso (fuera `unblock` en API, MCP y botón); un bloqueado no caduca (la persona responde en el harness, puede tardar) y se libera a mano, al borrar su token o al desactivar al miembro; `?waiting=1` = bloqueados; se ve «Waiting for you: motivo · hace X». Fuera `kanban_answer_comment`, `options`, «?N» y Answer. Queda solo para el ejecutor antiguo (se va con «Retirar el ejecutor de la UI»): tipos `question`/`answer` en REST, el formulario de respuesta y `pendingQuestionText`. Tests 967/81/1265, build OK, reviewer sin P0/P1. Capturas: `workspace/pr232-sin-preguntas.html`. Terminado: CI verde y Oscar ve las capturas.
- **Conectar cada harness (docs + prueba real)** [autónomo; consultar a Hefesto si algo pesa en la Spark] · M
  - Terminado: guía para Claude Code, Codex, OpenCode, pi, Hermes y Codync; tres harness reales cogen, se bloquean y entregan una tarea con PR en una instalación de prueba.
- **Retirar el ejecutor de la UI** (si C = sí) · M — se lleva también lo último de preguntas: tipos `question`/`answer`, formulario de respuesta y `pendingQuestionText`.
- **CHANGELOG 2.0.0** [autónomo] · S — entra: agentes externos; se va: pipelines, Folio, terminal, ejecutor; instalación nueva.
- **docs/ al día y SECURITY.md** [autónomo] · M — sin referencias a lo quitado; endpoints y MCP coinciden con el código; modelo de tokens de agente.
- **README de la v2** [autónomo, tras A] · M — qué es, instalar en un comando, conectar un agente, capturas nuevas.
- **Probar Docker, proxy inverso y móvil** [autónomo; el móvil físico, Oscar] · M
- **Empaquetar 2.0.0** [autónomo] · S — `npm pack` en directorio limpio: `prism init`, login, incidencia, un agente reclama por MCP.
- **Limpiar ramas `feat/v2-*` mergeadas en local** [autónomo] · S

## Release (siempre con OK de Oscar)

- **PR `v2` → `main`** [decide Oscar] · S — tras F y G.
- **Publicar 2.0.0** [decide Oscar] · S — tag, release, `npm publish`; `npx prism-kanban@2` arranca en limpio; `@1` instala la 1.7.1.
- **Limpieza final** [autónomo, tras la PR] · S

## Más adelante

- Webhooks y avisos al agente y a las personas (Entrega 5) · L
- Modelo pequeño propio detrás de la barra ⌘K · M — lo estudia Prometeo; si llega con herramientas recortadas, solo cambia el modelo tras la ruta LiteLLM. Si pide los esquemas del MCP, se los paso. Reglas para la barra de comandos (Prometeo, informe `…/e8cb886f-…/workspace/prism-tiny/INFORME-crear-tarea.md`): las fechas relativas («antes del viernes») las resuelve un módulo determinista con la fecha de hoy, no el modelo; el asignado se valida contra el equipo y los harness activos y, si no existe, se pregunta en vez de fallar
- Varios agentes en la misma tarea (subtareas por agente) · M
- Verificar el harness (firma o atestación del cliente) · L
- Borrar el código del ejecutor · M
- Email, seguidores, enlazar PR/commits automáticamente · M-L
- Backlog y sprints · L · Importador de Jira · M · SSO y permisos por espacio · L
- PR en GitLab y Gitea · M · Partir el bundle del frontend · S

---

## Registro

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

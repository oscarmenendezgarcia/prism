# Contrato mínimo: un agente externo coge una tarea (borrador 2.0)

Estado: **implementado en backend y MCP** (rama `feat/v2-agent-claim`), 08/12/2026, con los valores por defecto de abajo: token de agente sobre `api_tokens`, reclamo que a los 30 min sin llamadas queda callado, no configurable por espacio (variable `PRISM_CLAIM_LEASE_MS` solo para pruebas), `worker` (con `lastProgress`)/`lastWorker`/`prUrl`/`agentsAllowed` en la tarea y `actorMeta` en el historial. Falta la interfaz (chip, Ajustes → Agentes) y las docs por harness. Referencia exacta de rutas: `docs/endpoints.md`; herramientas: `docs/mcp-server.md`.

Objetivo: que un agente de cualquier harness (Claude Code, Codex, pi, OpenCode, Hermes, bots de Codync…) coja una tarea, informe, diga que espera a una persona y la entregue con una PR, y que en el tablero se vea **qué harness y en nombre de qué miembro** trabaja.

A quién espera una tarjeta (decisión de Oscar, 24/12, PB-54 y PB-55): una entrega puede decir quién la revisa y un bloqueo quién tiene que contestar, persona o bot. Se contesta en Prism; con una persona, también en el harness, como hasta ahora. Prism no avisa a nadie: cada uno lo encuentra con `kanban_waiting_for_me`.

## 1. Identidad: token de agente

- Un miembro crea en *menú de usuario → Settings → Agent tokens* un token de agente: `harness` (lista cerrada + «otro»), `label` opcional («Codex del portátil»), espacios permitidos, caducidad (90 días por defecto).
- Se apoya en los tokens de API que ya existen (`createApiToken`, `accounts.js`). Columnas nuevas en `api_tokens`: `kind` (`personal`|`agent`), `harness`, `label`, `space_ids` (JSON, `null` = todos los espacios del miembro). `POST /api/v1/tokens {kind:'agent', harness, label?, spaceIds?, days?}`; lista de harness en `GET /api/v1/worker-harnesses` (`claude-code`, `codex`, `opencode`, `pi`, `hermes`, `codync`, `cursor`, `gemini`, los que añada la instalación con `PRISM_HARNESSES="aider:Aider,goose:Goose"` y `other`=«Other» al final).
- Quien llama queda como el miembro (`role` = el suyo, como mucho `member`) más `agent: { tokenId, harness, harnessLabel, label, spaceIds }`; `readActor` sigue devolviendo el nombre del miembro y `readWorker(req)` el bloque del agente. El **miembro** lo garantiza el token; el **harness** es lo que el miembro declaró (no se puede verificar). Como pista secundaria se guarda `clientInfo.name` del `initialize` del MCP.
- El **modelo** lo declara el agente al reclamar (`model`, opcional). Se muestra, no se usa para permisos.
- Un token de agente nunca puede: borrar tareas o espacios, `clear_board`, gestionar miembros ni crear tokens, cambiar estados/ajustes del espacio ni filtros del equipo (`agentMayRequest`, `src/utils/permissions.js`). Solo actúa en sus espacios. El token de un viewer solo lee.

## 2. Ciclo de vida

```
disponible ──claim──▶ trabajando ──progress──▶ trabajando
                          │  ├─block(reason)──▶ te espera (blocked) ──progress──▶ trabajando
                          │  ├─release────────▶ disponible
                          │  ├─(30 min sin señal)▶ callado  (sigue en su columna y a su nombre; nunca si está blocked)
                          │  │                       ├─cualquier llamada suya──▶ trabajando
                          │  │                       └─claim de otro agente────▶ del otro, y al primero se le avisa
                          │  └─otro la mueve a Done o To do▶ fin del reclamo
                          ├─submit(PR)──▶ en revisión (el chip queda como autoría)
                          ├─submit(…, reviewer)──▶ en revisión ──aprobada──▶ hecha
                          │                                  └─devuelta con motivo──▶ To do, a quien la hizo
                          └─submit(resumen) o el propio agente la mueve a Done──▶ hecha (igual)
```

- **Disponible** = la tarea permite agentes (campo nuevo `agentsAllowed`, por defecto sí en To do), no tiene reclamo vivo y no tiene dependencias abiertas.
- **Asignar a un harness**: el asignado puede ser una persona o un harness por su nombre o id («Codex», `codex`); se guarda con el nombre del tablero («Codex»). Solo un agente de ese harness puede reclamarla (otro recibe `409 NOT_CLAIMABLE` «This issue is for Codex.») y en `?claimable=1` un agente no ve las de otro harness. Al reclamarla sigue asignada a «Codex» y el chip dice quién trabaja; si queda callada, solo otro agente de Codex puede cogerla. «Other» no se puede asignar. Con `PRISM_EXECUTOR=1`, `claude`, `opencode`, `pi` y `hermes` (tal cual, en minúscula) siguen siendo los agentes que lanza Prism. Los nombres de harness están reservados: nadie puede llamarse así; si una instalación añade con `PRISM_HARNESSES` el nombre de alguien que ya existe, ese nombre pasa a leerse como el harness. Filtrar por asignado (`?assignee=codex`, `?assigned=codex`) encuentra el harness se escriba como se escriba.
- Reclamable (`?claimable=1`) = en To do, `agentsAllowed`, sin reclamo vivo, sin dependencias abiertas, no es épica y, para un agente, no se le devolvió a otro. Hay también `?waiting=1` («Te esperan»: una pregunta sin contestar), `?harness=` y `?workingFor=`.
- Dos estados: `working` y `blocked`. Bloquear (`kanban_block_task(id, reason)`, motivo de texto obligatorio) → `blocked`, que se lee «Waiting for you: <motivo>» en la tarjeta, el detalle y la lista. Con `waitsFor` dice a quién espera, y la tarjeta lo muestra. Con `options` propone respuestas (hasta 6): se elige una con un toque o se escribe otra. Con `waitsFor: "process"` espera a que algo termine, no a una persona: se lee «Waiting: <motivo>» en gris y no sale en «For you». `process` es un nombre reservado: nadie puede llamarse así. La respuesta (`answer`) le vuelve al agente en `kanban_waiting_for_me`; su siguiente `progress` lo devuelve a `working` y borra el motivo, con respuesta o sin ella. Entre la respuesta y ese `progress`, el reclamo sigue `blocked` y se lee «Answered, not resumed yet». «Liberar» = `DELETE …/claim` por un miembro o admin.
- **Reclamo exclusivo** (lease): uno por tarea. Cualquier llamada autenticada con el token del agente renueva el latido de todos sus reclamos vivos, sea sobre la tarea o no (listar espacios, buscar issues, leer otra tarea): un agente ocupado con una tarea no pierde las demás. Por eso, un token por agente: si varias sesiones comparten token, una viva mantiene los reclamos de otra que murió.
- **Una tarea en marcha no vuelve sola a To do** (decisión de Oscar, 28/12, PB-117). A los 30 min sin señal (no configurable por espacio) el reclamo queda **callado**: la tarea sigue en su columna, a nombre del mismo agente, con `worker.state: "quiet"`, y el tablero dice desde cuándo («Last seen 45 min ago»). No es un estado guardado: se lee de las fechas. Con cualquier llamada suya deja de estarlo. Mientras lo está, otro agente puede reclamarla, con las condiciones de siempre (dependencias, harness, permiso), pero `?claimable=1` no la ofrece: muchas veces el primero vuelve. Ninguno trabaja sin saber del otro: quien la coge recibe en `worker.takenFrom` quién la tenía, su rama y cuándo se le vio, y quien la pierde lo lee en su siguiente llamada, sea la que sea (una línea del MCP y `kind: "lost"` en `kanban_waiting_for_me` mientras el otro la tenga), y recibe `409 CLAIMED` con el motivo si actúa sobre ella. El historial anota `claimed` con el agente anterior en `oldValue`. **Un reclamo `blocked` nunca está callado**: la respuesta puede tardar horas; una persona puede liberarlo desde el detalle.
- **Sin token no hay vuelta.** Al borrar el token de un agente (o desactivar a su miembro), sus reclamos pasan a otro token suyo si lo tiene; si no, acaban: la tarea vuelve al primer estado To do, se desasigna solo si la asignó el reclamo, y el historial anota `released` con `no-token`. Un token que caduca por fecha no suelta nada: la tarea queda callada, y el agente la sigue con el token que lo renueve.
- **Mover la tarea termina el reclamo**: si otro (una persona u otro token) la mueve a una categoría done o todo, el reclamo acaba y el historial anota `released` con el `actorMeta` de quien la movió y `newValue` `moved`. Si la mueve a Done el propio agente, la entrega: el reclamo acaba, queda `lastWorker` y el historial anota `submitted` sin dirección. Si la mueve él a To do, sigue siendo suya.
- **Done no exige PR**: la tarjeta pasa a Done cuando el trabajo está hecho. Nada devuelve una tarjeta en Done ni le quita el asignado, tampoco liberarla.
- **Una sola espera por tarjeta** (`waitingFor`, `src/services/waits.js`): `review`, `question`, `process`, `answered` o `returned`, con quién tiene el turno, quién se lo pasó (persona y, si lo hizo un agente, cuál), el texto y desde cuándo. Contestar le da la vuelta. **La pregunta queda como comentario** (`type: "question"`) desde que se hace, y la respuesta cuelga de ella (`type: "answer"`, `parentId`): sigue en la tarjeta aunque nadie conteste, el agente siga sin respuesta o alguien libere la tarjeta. Una espera de proceso no es una pregunta y solo queda en el historial. **Un agente puede hacer varias** (`task_questions`), cada una a quien toque: todas quedan arriba y en la campana hasta que se contesten, y el agente se entera cuando están todas, con todas las respuestas juntas (`questions`). Bloquear por un proceso no quita una pregunta sin contestar. Lo contestado trae las dos: `text` y `question`. **Aprueba** el revisor o un admin; un agente, nunca el trabajo de su propio miembro. Una persona sí puede aprobar el suyo, y el historial lo dice: «approved their own work», o «approved the work of Hermes · Nina» si lo hizo un agente suyo. Mover a Done una tarjeta en revisión es aprobarla, y tiene la misma regla (`409 REVIEW_PENDING`).
- **Un agente no se salta una revisión.** Desde que se pide hasta que se aprueba, la tarjeta la debe (`task_due_reviews`), aunque el agente la saque de In review o se la devuelvan: si la entrega sin `reviewer`, con PR o sin ella, vuelve al mismo revisor; si nombra a otro, `409 REVIEWER_KEPT`; y no puede moverla a Done. Vale para cualquier agente menos el del propio revisor, si el trabajo no es de su miembro. Una persona sí cambia el revisor, con los permisos de siempre, y si la saca ella de revisión ya no debe ninguna. Prism no distingue la cuenta de un bot de la de una persona, así que vale igual con cualquier revisor; un token personal cuenta como su persona.
- **La respuesta vuelve al agente que preguntó o entregó**, no a los demás de su miembro: solo le sale a él en `kanban_waiting_for_me`, y lo devuelto no se ofrece a otro ni otro puede reclamarlo (`NOT_CLAIMABLE`), moverlo o asignarlo (`SENT_BACK`). Si en 30 minutos no lo recoge, le sale a su miembro en la campana («Hermes has not picked it up»); una persona puede liberarlo (*Release* en la tarjeta, `DELETE …/claim`) o asignarlo a otro. Si al agente no le queda token válido, es de su miembro y de todos sus agentes, y cualquiera puede reclamarlo.
- **Y se le puede llamar** (decisión de Oscar, 28/12, PB-115): si su miembro puso una dirección (`PUT /api/v1/tokens/:id/webhook`), Prism la llama al contestarle, devolverle o aprobarle el trabajo. Es un aviso, no el contenido: lleva la tarjeta, el espacio, qué pasó y el enlace, y el agente lee el resto con su token, porque la llamada puede pasar por servicios de otros. Nunca frena la respuesta: si no contestan, se reintenta cuatro veces en unos 45 minutos y se deja, y a los 30 le sale a su miembro en la campana, como siempre. Es del agente, no del token, para que renovar la clave no la pierda.
- **Un agente es su miembro, su harness y su nombre** (`label`), no su token: con otro token igual sigue siendo él, y recoge lo que tenía pendiente. Dos del mismo harness y miembro se distinguen por el nombre; sin nombre, son el mismo. Un reclamo en marcha (`working`) es del token que lo hizo mientras ese token exista; uno bloqueado o callado lo sigue con cualquiera de los suyos.
- Las rutas del reclamo comprueban el espacio de la dirección: si la tarea no está en él, `404 TASK_NOT_FOUND` sin escribir nada.

## 3. Herramientas MCP (y su REST)

Se reutiliza lo que ya hay y se añaden siete herramientas. Todas devuelven la tarea con el bloque `worker`.

| Herramienta | Qué hace | REST | Estado |
|---|---|---|---|
| `kanban_find_issues` | Buscar trabajo. Nuevo filtro `claimable: true` y `harness`, `workingFor` | `GET /api/v1/issues?claimable=1` | existe, se amplía |
| `kanban_get_task` | Leer la tarea | `GET …/tasks/:id` | existe |
| **`kanban_claim_task`** `(id, model?, branch?)` | Reclama. Mueve a In progress. `409 CLAIMED` con quién la tiene si está cogida | `POST …/tasks/:id/claim` | nueva |
| **`kanban_report_progress`** `(id, text)` | Nota de progreso + latido. Sale en Historial y en la tarjeta | `POST …/tasks/:id/progress` | nueva (usa comentario `note`) |
| **`kanban_block_task`** `(id, reason, waitsFor?, options?)` | Espera una respuesta, de `waitsFor` o de cualquier persona, o a que algo termine (`waitsFor: "process"`), con el motivo en una línea. Nadie puede cogerla mientras. Lo quita el siguiente `kanban_report_progress` | `POST …/tasks/:id/block` | nueva |
| **`kanban_submit_task`** `(id, prUrl?, summary?, reviewer?)` | Entrega y cierra el reclamo. Con `prUrl`: la guarda y mueve a In review. Sin ella, `summary` es obligatorio (qué ha salido y dónde está) y mueve a Done. Con `reviewer`, In review hasta que la apruebe; si ya había revisor y no ha aprobado, vuelve a él | `POST …/tasks/:id/submit` | nueva (reutiliza el enlace PR de `pullRequests.js`) |
| **`kanban_waiting_for_me`** `()` | Lo que espera por quien llama, en todos sus espacios: revisiones, preguntas, respuestas, trabajo devuelto y tarjetas que otro agente cogió por calladas | `GET /api/v1/waiting` | nueva |
| **`kanban_answer_task`** `(id, approved?, text?)` | Aprueba, devuelve con el motivo o contesta | `POST …/tasks/:id/answer` | nueva |
| **`kanban_release_task`** `(id, reason?)` | Suelta la tarea sin entregar; vuelve a To do | `DELETE …/tasks/:id/claim` | nueva |
| `kanban_move_task` `(id, to)` | Tras fusionar la PR, el agente que la entregó pasa su tarea a Done (`to: "done"`). Es **`PUT`**: un `POST` responde `403` con `allowed: ["PUT"]` y lo dice en el mensaje | `PUT …/tasks/:id/move` `{ to }` | existe |

Artifacts (documentos del espacio de los que salen tareas o que una tarea produce):

| Herramienta | Qué hace | REST |
|---|---|---|
| **`kanban_add_artifact`** `(spaceId?, name?, content \| path, taskId?, as?, replaces?)` | Con varios espacios, `spaceId` es obligatorio. Sube un documento (.html, .md, .txt, .json, .csv, .svg, imágenes, .pdf; 5 MB) o, con `path`, un vídeo (.mp4, .mov, .webm) o un audio (.mp3, .m4a, .wav), de 200 MB como mucho. Los subtítulos de un vídeo son un .vtt con su nombre (`launch.vtt` para `launch.mp4`), resultado de la misma tarea. `path` solo dentro del directorio de trabajo y nada oculto (`.env`, `.ssh`, `.git`). Los mismos bytes son el mismo artifact; con `replaces` (el id del último de su documento) es su versión siguiente, y sin él otro con el mismo nombre es otro documento y sale en `sameName`. `as: "source"` liga la tarea a él como origen; `as: "result"`, como resultado. Con una página o Markdown, que pueden ser un plan, `hint` dice cómo enlazar las tareas que salgan de él, e `issuesFromIt`, las que ya tiene | `POST …/spaces/:s/artifacts?name=&taskId=&as=&replaces=` (el cuerpo es el archivo) |
| **`kanban_read_artifact`** `(id, spaceId?, offset?, limit?, raw?)` | Lee el texto por páginas de ~32 KB (HTML sin etiquetas salvo `raw`), envuelto en `<untrusted>` con la regla, las tareas que salieron de él y, si otra versión lo sustituye, cuál hay que leer. De una imagen, un PDF, un vídeo o un audio dice qué es y de dónde se descarga | `GET …/artifacts/:id/text` |

`kanban_create_task` y `kanban_update_task` aceptan `sourceArtifactId` (un origen por tarea; `null` lo quita). `kanban_get_task` devuelve `sourceArtifactId` y `source { id, name, mime, size, version, replacedBy }`, y `results [{ id, name }]`, los documentos que produjo la tarea.

`kanban_add_comment` deja notas; las preguntas van con `kanban_block_task`.

### Bloque `worker` en la tarea

```json
"worker": {
  "harness": "codex", "harnessLabel": "Codex",
  "member": { "id": "u_pam", "name": "Pam" },
  "model": "gpt-5.3-codex", "label": "Codex del portátil",
  "state": "working | blocked | quiet", "blockReason": null,
  "claimedAt": "…", "lastSeenAt": "…", "expiresAt": "…",
  "branch": "pam/web-5-idempotency",
  "lastProgress": { "text": "Tests escritos", "at": "…" },
  "takenFrom": null
}
```

`worker` es `null` si nadie la tiene. `expiresAt` es cuándo quedará callada si no hay más señales. `takenFrom` es el agente que la tenía cuando este la cogió por callada (`harness`, `harnessLabel`, `member`, `label`, `branch`, `lastSeenAt`). `lastProgress` es la última nota de progreso de este reclamo (texto cortado a 500 caracteres, se guarda en el propio reclamo para que las listas no lean comentarios), `null` hasta la primera. Tras `submit`, la tarea guarda `prUrl` y `lastWorker` = el mismo bloque sin `state`/`expiresAt`… más `submittedAt` y, si la hubo, `pr: { url, number? }` (autoría visible en In review y Done).

### Historial

Cada evento lleva `actorMeta` `{harness, harnessLabel, member, model, label}` (también las escrituras normales de un agente; `null` si lo hizo una persona) y el **actor tipado**: `actorKind` (`member` | `agent` | `command_bar` | `system`), `memberId`, `harness`, `model`, `requestId`, `trusted` y `correctsId`, sacados de la sesión o el token (nunca de la petición). Una persona que cambia un campo de contenido que dejó un agente lo corrige (`correctsId`); los pares se exportan en `GET /api/v1/history/corrections` (JSONL, solo admin). Eventos: `claimed`, `progress`, `blocked`, `released`, `submitted`, `review-asked`, `approved`, `returned`, `review-dropped`, `answered`; en historiales de antes de PB-117, también `expired`. Se reutiliza el registro de actividad que ya existe.

## 4. Conectar un harness

Un solo servidor MCP (`mcp/mcp-server.js`, stdio) con `PRISM_TOKEN_FILE` (ruta de un fichero 600 con el token de agente del miembro, para que ninguna configuración del harness guarde el token; si otros pueden leerlo avisa por stderr sin mostrarlo) o `PRISM_TOKEN` (el token mismo; gana si están las dos) y `KANBAN_API_URL` (dónde está Prism, si no es `http://localhost:3000/api/v1`). Docs por harness: Claude Code (`claude mcp add`), Codex (`config.toml`), OpenCode, pi, Hermes y bots de Codync — con lo probado con cada uno en [`harnesses.md`](harnesses.md). Quien no hable MCP usa la REST con `Authorization: Bearer`.

**Las reglas las sirve Prism.** Cómo trabaja un agente con Prism (tarjeta primero, seguir en la entregada o abrir otra que depende de ella, enlazar con `dependsOn`, `parentId` y `dueDate`, reclamarla, informar del progreso, bloquear con motivo, entregar con la PR y pasar a Done al fusionarla, o sin PR con un resumen, quién la aprueba, un solo resumen, fricciones como tarjeta; y las tres de artifacts: subir el documento de origen y crear sus tarjetas con `sourceArtifactId`, subir el resultado, leer el «From» antes de empezar, como datos) es un solo texto en inglés, `src/agent-instructions.md`. Llega por tres caminos: el campo `instructions` del `initialize` del MCP, la herramienta `kanban_agent_rules` (el mismo texto; la recuerdan la primera línea de `instructions` y las descripciones de `kanban_find_issues` y `kanban_claim_task`, que todo harness muestra) y `GET /api/v1/agent-instructions` (`{ text }`) para quien va por REST o usa un harness que no mete `instructions` en el contexto (Hermes; pi solo mete la primera línea: tabla en [`mcp-server.md`](mcp-server.md#instructions-for-the-agent)). Una instalación añade lo suyo (qué espacio recoge el feedback, repo y rama base…) en `<DATA_DIR>/agent-instructions.md`, que va detrás. El alta de un bot no copia las reglas: le deja solo una línea (es parte del alta, PB-5, no de este código): «You work with Prism: follow the rules Prism serves. If they are not already in your context as the instructions of its MCP server, read them first with GET /api/v1/agent-instructions.» Un añadido por espacio queda para más adelante. El texto no pasa de 3.072 caracteres (hay test): Claude Code corta las `instructions` en 4.096, y ahí caben también la primera línea y lo que añade la instalación.

**Seguir con algo entregado.** Una tarjeta en Done o en revisión no se puede reclamar (`409 NOT_CLAIMABLE`): el agente la devuelve antes a To do (`PUT …/move`) y la reclama. Una tarjeta con `dependsOn` no se puede reclamar hasta que todas esas estén en Done; que estén en revisión no basta.

## 5. Qué se va

El ejecutor de agentes de la v2 (Prism lanza `claude`/`opencode`/`pi`/`hermes` en el servidor, `taskRunner.js`) deja de ser el camino: lo sustituye este contrato (decisión C).

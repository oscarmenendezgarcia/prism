# Barra ⌘K: contrato del esquema servido

Contrato entre Prism (servidor) y el modelo de la barra ⌘K (Prometeo, `contract.py`).
Prometeo lee este archivo; Iris lo mantiene.

> **Estado: en v2 con la PR #241 (rebasada el 23/12/2026).**
> `version` servida: **`35cb59d5007c`**, la misma que en la rama: lo que v2 trajo al MCP
> (`kanban_agent_rules`, los artifacts, `sourceArtifactId`, el recordatorio de las reglas) queda
> fuera del contrato. sha256 de `mcp/tools.schema.json`:
> `2da3484ec2ba21445f1f442f90dcd052ba0fbd4ba45d695d7729e7776498d25b` (cambia con cualquier
> herramienta del MCP; la que dice si regenerar es `version`).
> Si cambia la `version`, lo pondré aquí.

## Ruta

```
GET /api/v1/command-bar/tools
```

- Sin parámetros. Lectura: cualquiera con sesión (o sin cuentas, como el resto de lecturas).
- Responde `200` con JSON. No depende del espacio: el `spaceId` lo pone siempre el cliente.
- Si la barra no tiene modelo configurado, la ruta **sigue respondiendo** (el esquema no depende del modelo).

## Formato

```json
{
  "version": "sha256 corto del array tools serializado",
  "tools": [
    {
      "type": "function",
      "function": {
        "name": "kanban_create_task",
        "description": "…la misma del MCP…",
        "parameters": { "type": "object", "properties": { … }, "required": [ … ] }
      }
    }
  ]
}
```

- `tools` es exactamente el formato `tools` de la API de OpenAI (chat completions), listo para pasárselo a LiteLLM.
- `parameters` es JSON Schema sacado del zod del MCP (`z.toJSONSchema`), **sin `$ref`/`$defs`** (aplanado) para que valga en cualquier modelo.
- `version` cambia si y solo si cambia algo del array `tools`: compárala para saber si tienes que regenerar.
- Nombres de campo: **los reales del servidor** (`id`, `taskId`, `assigned`, `assignee`…). La traducción desde la salida del modelo (`ref`, `assignee`) es del resolutor del cliente y de tu tabla de alias, no de esta ruta.

## Subconjunto campo a campo

Lista de permitidos por herramienta, junto al registro del MCP. Un test falla si sale un campo que no está aquí.

| Herramienta | Campos que salen | Fuera (y por qué) |
|---|---|---|
| `kanban_create_task` | `title`, `type`, `description`, `assigned`, `priority`, `labels` | `dueDate` (fechas: `dates.py`, determinista), `estimate`, `parentId`, `dependsOn`, `spaceId` (cliente) |
| `kanban_update_task` (asignar y etiquetar) | `id`, `assigned`, `labels` | `mode` (es de adjuntos, no de etiquetas), `attachments`, `title`, `type`, `priority`, `description`, `dueDate`, `estimate`, `parentId`, `dependsOn`, `spaceId` |
| `kanban_move_task` | `id`, `to` | `spaceId` |
| `kanban_find_issues` | `status`, `assignee`, `type`, `priority`, `label`, `due`, `q`, `harness`, `sort`, `dir` | `idleDays`, `claimable`, `workingFor`, `waiting` (bucle del agente; `waiting` = faceta «Te esperan»), `epic`, `offset`, `limit` (paginación: cliente), `spaceId` |
| `kanban_add_comment` | `taskId`, `text`, `type` con enum **solo `["note"]`** | `question` (solo si Prism lanzó al agente), `author` (sale de la sesión), `spaceId` |

Notas:
- El campo del tipo de comentario se llama **`type`** en el servidor, no `comment_type`. `answer` ya no existe.
- `labels` en `update_task` **reemplaza** la lista. Tu `mode` (`add|replace`) se queda en la salida del modelo; el cliente calcula la lista final con el snapshot y nunca reenvía `mode`.
- `harness` admite: `claude-code`, `codex`, `opencode`, `pi`, `hermes`, `codync`, `cursor`, `gemini`, `other` (puede crecer; viene en la `description` del campo).
- `required` solo nombra campos que salen: `create_task` `title`, `type`; `update_task` `id`; `move_task` `id`, `to`; `add_comment` `taskId`, `text`; `find_issues` ninguno (sin la clave). `add_comment.type` es opcional y el servidor pone `note` si falta.
- `description` es la del MCP tal cual (la de `mcp/tools.js`), aunque nombre campos que no salen (`claimable`, `spaceId`, `mode`…): no los uses. La única diferencia con lo que ve un agente por MCP: a `kanban_find_issues` el servidor MCP le añade el recordatorio de leer las reglas de Prism (`kanban_agent_rules`), que es para agentes y aquí no va.
- Borrar (`kanban_delete_task`) no sale: en la barra, borrar va por confirmación explícita, fuera del modelo.
- Fechas: nunca en el esquema. Si el usuario dice una fecha, la resuelve `dates.py` / el cliente.

## Cómo se genera (para que no se desincronice)

Fuente única: el registro de herramientas de `mcp/mcp-server.js`. El backend no depende de zod, así que:

1. Las definiciones zod se mueven a `mcp/tools.js` (las usa `mcp-server.js` igual que hoy).
2. `npm run tools:export` (en `mcp/`) escribe `mcp/tools.schema.json` con todas las herramientas en JSON Schema.
3. Un test de `mcp/tests` falla si `tools.schema.json` no coincide con lo que genera el registro.
4. El servidor lee `tools.schema.json`, aplica la lista de permitidos de arriba y sirve el resultado.

## Interpretar

> **Estado: en `v2` desde la PR #242. Desde el 23/12/2026 la barra ⌘K la usa: propone, y la persona acepta.**

```
GET  /api/v1/command-bar                  → {"model": true | false}: si la barra tiene modelo
POST /api/v1/command-bar/interpret        {"spaceId": "…", "text": "frase del usuario", "taskId": "la elegida, si había varias"}
POST /api/v1/command-bar/interpret/:id/verdict   {"verdict": "rejected"} (y "accepted" | "edited", solo si es una búsqueda)
X-Prism-Proposal: <id>                    en la ruta que lo hace: acepta la propuesta
```

**Flag.** Apagada por defecto. Sin `PRISM_COMMAND_BAR_MODEL_URL`, `interpret` responde `404 COMMAND_BAR_MODEL_OFF` y no llama a nada. Variables (solo entorno, nunca en el repo):

| Variable | Qué | Por defecto |
|---|---|---|
| `PRISM_COMMAND_BAR_MODEL_URL` | URL base de LiteLLM (API compatible con OpenAI), p. ej. `http://127.0.0.1:4000/v1`. Se llama a `<url>/chat/completions`. **La enciende.** | — |
| `PRISM_COMMAND_BAR_MODEL` | Alias del modelo | `prism-2b` |
| `PRISM_COMMAND_BAR_API_KEY` | Clave de LiteLLM, si la pide (`Authorization: Bearer`) | — |
| `PRISM_COMMAND_BAR_TIMEOUT_MS` | Espera máxima a la respuesta | `5000` |
| `PRISM_COMMAND_BAR_GRAMMAR` | `on` \| `off`: con `on` (o `true`, `1`, `yes`; sin mirar mayúsculas ni espacios) manda la GBNF (abajo) en el campo `grammar`; cualquier otro valor, o ninguno, no la manda | `off` |

**Prompt.** `system` = `src/services/commandBar/system-prompt.txt`, el `messages[0].content` de `phase1/out/ds_v3/train.jsonl` byte a byte (sha256 `1fdf6c4747e7e1ce3f5f223da4bf57fd17d2cfbc5e2a85e1360ce729f5872804`, comprobado por test). `user` = **solo la frase**, recortada de espacios, sin estado del tablero (opción a, 20/12). No pasa por `untrusted()`: esa función la envuelve en etiquetas `<untrusted …>` que el modelo no vio al entrenar; como la salida no ejecuta nada y se valida contra `ALLOWED`, se prefiere no alterar el formato de entrenamiento. `temperature: 0`, `max_tokens: 512`.

**Gramática (GBNF).** Con `PRISM_COMMAND_BAR_GRAMMAR=on`, el cuerpo lleva `grammar` = `src/services/commandBar/contract.gbnf`, la `phase1/serve/contract-estructural.gbnf` de Prometeo byte a byte (sha256 `09d4549f074b653c67c0d0ad33126b6025094f306ecd2182242fa7b39c3cb0ad`, comprobado por test, 22/12). Es **solo estructural**: claves cerradas por acción y enums de verdad (`action`, `confidence`, `type`, `priority`, `type` del comentario = `note`, `due`, `sort`, `dir`, `mode` = solo `replace`), pero `ref`, `assignee`, `to`, `labels` y los filtros `status`/`assignee`/`label` son cadenas libres: el resolvedor sigue pudiendo decir «no está en el equipo», «no existe» o «no hay ese estado». No obliga a los campos requeridos ni impide repetirlos: eso lo sigue parando la validación de después, que no cambia. Un test comprueba también esa forma (enums cerrados, campos libres, nada del equipo, los estados ni las etiquetas del tablero de ejemplo), para que una GBNF nueva que se copie con su sha no los vuelva a fijar.
- **Apagada por defecto**, por lo que se midió el 23/12 (33 frases contra el residente, por esta ruta, 3 pases por condición): con y sin ella, JSON válido 33/33 y resultado esperado 31/33, la misma salida en 32 de 33 frases y la misma latencia (p50 ~365 ms). La única diferencia es a peor: «ponle fecha de entrega el viernes a PRIS-8» sin gramática trae `due`, fuera del contrato, y Prism la rechaza (`invalid`); con gramática no puede escribir `due` y sale `ok`, una tarea nueva titulada «PRIS-8» con la etiqueta `due:week`. Es el riesgo de cualquier gramática: convierte un «no sé decirlo» que Prism para en una sugerencia válida y equivocada. Encenderla tiene sentido si un modelo nuevo empieza a dar salidas que no son JSON; mídelo antes.
- `grammar` es un campo de **llama.cpp** (`llama-server`), no de la API de OpenAI. Contra otra API que rechace campos que no conoce, déjala en `off`: si no, cada frase acaba en `502 COMMAND_BAR_MODEL_ERROR`.
- **Por LiteLLM** (`PRISM_COMMAND_BAR_MODEL_URL=http://127.0.0.1:4000/v1`, `PRISM_COMMAND_BAR_MODEL=prism-2b`, `PRISM_COMMAND_BAR_API_KEY` = la clave virtual de ese alias, que vive en un fichero 600 de la máquina y nunca en el repo): el alias `prism-2b` es `openai/prism-2b` → `http://127.0.0.1:8901/v1` (llama-server), con 30 s de timeout. `grammar` **llega** a llama-server, tanto en el cuerpo como en `extra_body` (comprobado por Prometeo y Hefesto, 23/12; LiteLLM mete en `extra_body` lo que no es de OpenAI y `drop_params: true` no lo quita). Se ve también en las 33 frases por LiteLLM del 23/12: con `on` sale lo mismo que directo con gramática, y sin ella lo mismo que directo sin ella (33/33 cada una). El proxy no añade latencia apreciable (mediana por frase entre −3 y +4 ms). La clave de la Spark admite 2 peticiones a la vez y 60 por minuto. Otros proveedores de LiteLLM (no `openai/…`) pueden descartar `grammar` o rechazarlo.
- Al reentrenar el modelo con otro contrato, la GBNF se cambia a la vez que `system-prompt.txt`, con su sha en el test.

**Traducción** (tabla de Prometeo v1, 20/12):

| action | tool | args |
|---|---|---|
| `create_task` | `kanban_create_task` | `title`, `type`, `description?`, `priority?`, `labels?`, `assigned` ← `assignee` (del roster). Sin columna: la decide Prism al aplicar. |
| `tag_task` | `kanban_update_task` | `id` ← `ref`, `labels` = sin `mode`: **unión** de las actuales y las nuevas (actuales primero); `mode: "replace"`: tal cual. |
| `assign_task` | `kanban_update_task` | `id` ← `ref`, `assigned` ← `assignee` (del roster). |
| `move_task` | `kanban_move_task` | `id` ← `ref`, `to` = id del estado del espacio (por id, o por nombre sin mayúsculas ni acentos). |
| `find_issues` | `kanban_find_issues` | las claves de `filters` aplanadas, **sin renombrar**. Sin `filters`: solo `spaceId`. |
| `add_comment` | `kanban_add_comment` | `taskId` ← `ref`, `text`, `type` (`note` si falta). |
| `clarify` | — | devuelve `question`. |
| `none` | — | sin acción. |

`spaceId` lo pone siempre el servidor, de la petición; si el modelo lo trae, la salida es `invalid`. `confidence` no va a la tool.

En `find_issues`, `status` y `assignee` se resuelven como en las demás acciones (el estado, a su id; la persona, a su nombre; también quien ya no está y conserva tareas; vacío = sin asignar). Uno que no existe es `unresolved`, en vez de una búsqueda que no encuentra nada.

**Resolución** contra la BD del espacio:
- `ref` con forma de clave: la `ref` recortada, o la `ref` sin coletillas (paso 1 de abajo, p. ej. «la WEB-12»), cumple `/^[A-Za-z][A-Za-z0-9]{1,9}-\d+$/`. Solo vale **si la frase la dice** (sin mayúsculas: `(^|[^A-Za-z0-9])CLAVE($|[^0-9])`, así WEB-12 no es WEB-120), y debe existir en el espacio. El modelo se entrenó con el tablero de ejemplo del system prompt y en el gold *todas* las `ref` son claves de ese tablero (870/870), aunque la frase diga un título: en un tablero real esa clave sería otra tarea. Si la frase no la dice → `unresolved`.
- `ref` como título (ni ella ni ella sin coletillas tiene forma de clave), en `resolveRef` de `src/services/commandBar/translate.js`. Todo se compara **plegado** (`fold`: NFD, sin marcas diacríticas, minúsculas, sin espacios en los extremos). Pasos, en orden; el primero que da algo decide:
  1. **Coletillas fuera.** Del principio de la `ref` plegada (cada tramo de blancos `\s+` reducido a un espacio; a los títulos no se les hace) se quita la primera de `REF_LEADS` que la empiece como palabras enteras (la `ref` es ella o empieza por ella + espacio), y se repite mientras quede alguna. Se prueban en este orden (exportada, ya plegada):
     `la tarea de`, `la tarea que`, `la tarea`, `the task`, `la de`, `el de`, `lo de`, `la que`, `el que`, `los`, `las`, `el`, `la`, `lo`, `unos`, `unas`, `un`, `una`, `the`, `an`, `a`.
     Ej.: «La tarea de los ajustes» → «ajustes»; «la de migrar el estado» → «migrar el estado».
  2. **Título exacto**: el título plegado es igual a la `ref` plegada tal cual o a la `ref` sin coletillas. Una sola tarea → vale; varias → pasan como candidatas al resultado (ambiguo).
  3. **Fragmento**, en dos intentos:
     - a) el título plegado contiene la `ref` plegada **tal cual** como subcadena (vale a media palabra: «documentar las herram»);
     - b) solo si (a) no dio ninguna, y si la `ref` sin coletillas tiene al menos una palabra que no está en `STOP_WORDS`: las palabras del título contienen las palabras de la `ref` sin coletillas **seguidas y enteras** (palabras como en el paso 4). Así lo que queda de «lo de CI» no casa dentro de «migración».

     Una → vale; varias → ambiguo.
  4. **Por palabras**, solo si 2 y 3 no dieron ninguna. Palabras = texto plegado partido por lo que no es letra ni dígito (`/[^\p{L}\p{N}]+/u`). Palabras significativas de la `ref` sin coletillas = sus palabras menos `STOP_WORDS`, sin repetir. Si son **menos de 2** (`MIN_WORDS`), nada. Si no, casan las tareas cuyo título tiene **todas** esas palabras como palabras enteras (en cualquier orden, con otras entre medias; «migra» no casa con «migrar»). Ej.: «migrar el estado a la BD» → {migrar, estado, bd} → «Migrar el estado de espacios a la BD».

  **Asimetría**: coletillas y `STOP_WORDS` se quitan **solo de la `ref`**. El título se pliega y se parte en palabras, entero, sin quitarle nada: si dice «tarea» o «de», esas palabras siguen en él.

  Resultado: una tarea → vale; varias → `unresolved` con `reason` «N tasks match «ref».»; ninguna → `unresolved` («No task of this space matches «ref».»).

  `STOP_WORDS` (exportada, ya plegada):
  - es, artículos y contracciones: `el la los las lo un una unos unas al del`
  - es, preposiciones: `a ante bajo con contra de desde durante en entre hacia hasta mediante para por segun sin sobre tras`
  - es, conjunciones: `y e o u ni que pero sino si como`
  - en: `the an of to in on at by for with from into about as and or nor but if that`
  - la tarea: `tarea tareas task tasks`
- `assignee`: personas activas + harnesses (`pi`, `Hermes`…); sin cuentas, también quien ya tenga tareas. Se devuelve escrito como en el roster.

**Validación**: tras traducir, solo contra `ALLOWED` de `src/services/commandBarTools.js` (nombre de tool, campos permitidos, `required`, y tipos/enums del esquema servido por la ruta tools, que es el recorte de `ALLOWED`). Nunca contra el `mcp/tools.schema.json` completo. Otra tool (`kanban_delete_task`, `kanban_clear_board`…) o campo → `invalid`. La salida del modelo también se valida antes: acción conocida, `confidence` válida, solo los campos de su acción, `mode` solo `replace`.

**Respuesta** `200`: `{ id, result, action, issue, confidence, question?, reason?, problem?, latencyMs }`, con `result` ∈ `ok | invalid | unresolved | clarify | none` y `action` = `{ tool, args }` solo si `ok`. `issue` es la tarea de la que trata, como está al proponer (`id`, `key`, `title`, `statusId`, `assigned`, `labels`), o `null`. `problem`, solo con `unresolved`, es lo que se le dice a la persona: `{ kind, said, issues?, total? }`, con `kind` ∈ `no_issue | many_issues | no_person | no_status`, `said` = como lo dice la frase (`null` si solo lo dijo el modelo) y, si casan varias, las 8 primeras para elegir; la elegida vuelve en `taskId`, que decide la `ref`. **No ejecuta nada.** Errores del modelo: `504 COMMAND_BAR_MODEL_TIMEOUT`, `502 COMMAND_BAR_MODEL_ERROR` (con `id` del registro).

**Registro**: tabla `command_bar_proposals` — `created_at`, `actor` (sesión, `readActor`), `member_id`, `request_id` (`X-Prism-Request-Id`), `space_id`, `phrase`, `model`, `raw_output`, `latency_ms`, `result` (+ `model_error`), `reason`, `confidence`, `proposed` e `issue` (JSON), y `verdict` / `verdict_by` / `verdict_at` que marca `…/verdict` (su autor o un admin; solo si hubo sugerencia, `result: ok`; si no, `409 NO_SUGGESTION`).

**Aceptar.** Es la petición de siempre a la ruta de siempre (crear, `PUT` de la tarea, `/move`, `/comments`), con los permisos de la persona, y la cabecera `X-Prism-Proposal: <id>`. Lo comprueba `handleAccept` (`src/handlers/commandBar.js`) antes de pasarla:

- La propuesta es suya (`404 PROPOSAL_NOT_FOUND`) y es una persona con permiso para usar la barra, no un agente suyo (`403`).
- La ruta y el cuerpo son lo propuesto (`409 PROPOSAL_MISMATCH`). Solo al crear puede cambiar el cuerpo, y solo en los campos de `ALLOWED`: entonces el veredicto es `edited`.
- No se ha usado ni rechazado ya (`409 PROPOSAL_USED`): dos clics la ejecutan una vez.
- La tarea sigue como se propuso: misma clave y título, y mismo valor en lo que cambia (`409 PROPOSAL_STALE`).

Si todo vale, el veredicto queda puesto y el historial la apunta como `actorKind: command_bar`, con el `id` de la propuesta en `requestId` y su modelo en `model`. Ese actor solo sale de aquí: ninguna otra cabecera ni campo lo pone. Si la ruta la rechaza (4xx, como un título vacío), la propuesta queda como estaba y se puede corregir; si falla el servidor (5xx), queda usada, porque pudo llegar a escribir. Por eso `…/verdict` solo admite `rejected` para lo que cambia algo (`409 PROPOSAL_NOT_RUN`).

**La barra** (`GlobalSearchModal`, `useCommandBar`): la frase va al modelo solo con la opción «Ask Prism», con Enter si la búsqueda no encuentra nada, o con ⌘↵ / Ctrl ↵. Una búsqueda enseña la lista filtrada sin preguntar y no deja veredicto; salir de una propuesta sin aceptarla la rechaza. Sin modelo, o para quien solo puede ver, ⌘K solo busca.

**Permisos**: `member` y `admin` (quien edita tareas). Ni lectores, ni tokens de agente, ni tokens de ejecución, ni tokens de solo lectura.

## Vacíos de §8.4, respondidos el 12/12

- El modelo usa su propio vocabulario; una tabla fija del cliente lo traduce a `kanban_*`. El array servido valida **después** de traducir; no se pasa como function-calling a prism-2b. La GBNF estructural solo va con `PRISM_COMMAND_BAR_GRAMMAR=on` (ver «Gramática (GBNF)» arriba; por defecto no se manda).
- Etiquetar y asignar van a `kanban_update_task`.
- `filters` lo aplana el cliente.
- `clarify` y `none` son solo del modelo, no herramientas del servidor.
- `sort` admite `epic` y `estimate` (enum del servidor).

## Respuesta de Iris a Prometeo (08/12)

- De acuerdo con `ref`/`assignee` en la salida del modelo y la traducción en el cliente.
- Campo a campo, marcado arriba como pediste.
- Te aviso por aquí (línea «Estado») cuando la ruta esté servida en `v2`.

# Barra ⌘K: contrato del esquema servido

Contrato entre Prism (servidor) y el modelo de la barra ⌘K (Prometeo, `contract.py`).
Prometeo lee este archivo; Iris lo mantiene.

> **Estado: en v2 con la PR #241 (rebasada el 23/12/2026).**
> `version` servida: **`35cb59d5007c`**, la misma que en la rama: lo que v2 trajo al MCP
> (`kanban_agent_rules`, los artifacts, `sourceArtifactId`, el recordatorio de las reglas) queda
> fuera del contrato. sha256 de `mcp/tools.schema.json`:
> `70b0c10699c68a6e5a4765f30abdeea1b5849cbc9d0f1e8ae2e08ecd751ad6da` (cambia con cualquier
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
| `kanban_find_issues` | `status`, `assignee`, `type`, `priority`, `label`, `due`, `q`, `harness`, `sort`, `dir` | `claimable`, `workingFor`, `waiting` (bucle del agente; `waiting` = faceta «Te esperan»), `epic`, `offset`, `limit` (paginación: cliente), `spaceId` |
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

## Vacíos de §8.4, respondidos el 12/12

- El modelo usa su propio vocabulario; una tabla fija del cliente lo traduce a `kanban_*`. El array servido valida **después** de traducir; no se pasa como function-calling a prism-2b: manda la GBNF.
- Etiquetar y asignar van a `kanban_update_task`.
- `filters` lo aplana el cliente.
- `clarify` y `none` son solo del modelo, no herramientas del servidor.
- `sort` admite `epic` y `estimate` (enum del servidor).

## Respuesta de Iris a Prometeo (08/12)

- De acuerdo con `ref`/`assignee` en la salida del modelo y la traducción en el cliente.
- Campo a campo, marcado arriba como pediste.
- Te aviso por aquí (línea «Estado») cuando la ruta esté servida en `v2`.

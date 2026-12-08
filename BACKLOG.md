# Prism v2 — Backlog

Lo lleva Iris. Actualizado: 08/12/2026. Base: `origin/v2` (1ff45c7). `main` sigue en v1.7.1.

Marcas: **[autónomo]** lo hago sin esperar · **[decide Oscar]** necesita respuesta (con mi recomendación).
Tamaño: S (horas) · M (1-2 días) · L (varios días).

---

## Para cerrar la v2

### Bloqueante: decidir antes de seguir

1. **¿Se retoma la v2?** [decide Oscar] · S
   - Contexto: pausada el 7-8/11. No la usabas a diario, no se distinguía de otros trackers y echabas de menos pipelines y Folio.
   - Ojo: la v2 **quitó** ambos (`43a7c84` cambió los pipelines por un ejecutor de una sola tarea y Folio se recortó; solo quedan restos en el esquema). Apoyarse en ellos es **volver a meterlos**, no solo destacarlos.
   - Opciones: A) retomar con pipelines y Folio de vuelta (L, cambia el plan) · B) retomar como está, cerrar entregas 5-6 (M-L) · C) no retomar; llevar lo mejor de la v2 (equipo, lista, filtros, rendimiento) a la v1.x.
   - **Recomiendo A recortada**: restaurar pipelines de varios agentes encima del ejecutor actual y dejar Folio para la v2.1. Es lo que te hacía usar Prism.
   - Terminado: respuesta tuya A/B/C.

2. **Posicionamiento** [decide Oscar] · S
   - Propuesta de Dédalo: «tracker para un equipo pequeño que cabe en una máquina».
   - **Recomiendo**: «el tablero donde tu equipo pequeño y sus agentes de IA trabajan juntos, en tu máquina». Une la propuesta de Dédalo con lo que hacía única a la v1. Solo encaja si en la 1 eliges A.
   - Terminado: frase aprobada; guía README y la entrega 5.

### No bloqueantes (se quedan así salvo que digas otra cosa)

3. **Backlog y sprints**: aplazados sin fecha. [decide Oscar] · —
   - Recomiendo dejarlo fuera de la v2.
4. **Dependencias en «In review»** bloquean hasta «Done». [decide Oscar] · —
   - Recomiendo dejarlo así.
5. **El agente corre con todos los permisos del servidor.** [decide Oscar] · M
   - Recomiendo para la v2: documentarlo en un SECURITY.md con el aislamiento recomendado (usuario aparte o contenedor) y dejar el aislamiento real para después.
   - Terminado: SECURITY.md enlazado desde el README.

---

## Ahora

- **Limpiar ramas feat/v2-* mergeadas** [autónomo] · S
  - Terminado: borradas en local (saved-filters, list, perf, motion, team, card-description, polish, cut, issue, phase-*). Las remotas, solo con tu OK.
- **Arreglar `prism init`** [autónomo] · S
  - Hoy escribe `mcpServers.prism` en `~/.claude/settings.json` (`bin/init.js:157`), que Claude Code no lee para MCP. Debe registrarlo con `claude mcp add` o en `~/.claude.json`.
  - Terminado: tras `prism init`, `claude mcp list` muestra prism; test que lo cubre.
- **Línea base de tests y build en origin/v2** [autónomo] · S
  - Terminado: `npm test`, `node --test mcp/tests/*.test.js`, tests y build del frontend, con resultado anotado aquí.

## Siguiente (depende de las decisiones 1 y 2)

- **Entrega 5: avisos y conexiones** · L
  - Plan: menciones, seguidores, bandeja en la app, email opcional, webhooks, enlazar PR/commits por clave.
  - [decide Oscar] Recomiendo un mínimo para la v2: bandeja + menciones + webhooks salientes. Email y seguidores, para la v2.1.
  - Terminado: test de cada uno y webhook probado contra un receptor local.
- **Pipelines de varios agentes de vuelta** (solo si 1 = A) · L
  - Terminado: una tarea pasa por ≥2 etapas con relevo y se ve en el tablero; tests.
- **Entrega 6: README de la v2** [autónomo, tras la 2] · M
  - Terminado: README y docs/ describen la v2 (equipo, lista, filtros, agentes); nada de la v1 que ya no exista.
- **Pruebas reales pendientes** [autónomo] · M
  - Docker (`docker compose up`), proxy inverso real, móvil físico (pediré que lo pruebes tú), opencode/pi/Hermes de verdad si están instalados.
  - Terminado: informe con qué funciona y qué no; cada fallo, como ítem.

## Más adelante

- Folio de vuelta (si 1 = A) · L
- Email y seguidores (resto de la entrega 5) · M
- Aislamiento real del agente (contenedor o usuario aparte) · L
- Backlog y sprints · L
- SSO y permisos por espacio · L
- Adaptador de Codex; PR en GitLab y Gitea · M

## Release (siempre con OK de Oscar)

- PR `v2` → `main`, tag, publicación npm y notas. Sin fecha hasta cerrar lo de arriba.

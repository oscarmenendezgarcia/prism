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
6. **Cómo se publica** [decide Oscar] · S
   - La v2 rompe (sin pipelines ni Folio, tareas → incidencias, agentes apagados por defecto). npm `latest` es 1.7.1.
   - **Recomiendo**: `2.0.0-beta.1` con tag npm `next` una o dos semanas, luego `2.0.0` en `latest`. Al integrar `v2` en `main`, crear antes la rama `v1.x` desde v1.7.1 solo para arreglos de seguridad.
   - Terminado: canal y fecha aprobados.
7. **¿Cuál es la instalación «de producción»?** [decide Oscar] · S
   - El encargo dice v1.5.0, pero npm publica 1.7.1 y el checkout `~/Projects/Prism` está en `chore/prepare-v1.5.0` con una BD de junio. No veo Prism corriendo en la Spark.
   - **Recomiendo**: confirmar dónde la usas; migraré antes una copia de esa BD (la migración ya hace backup `prism.db.before-v2`).
   - Terminado: ruta de la instancia y OK para migrarla.
8. **Imagen Docker en GHCR (issue #215) en el lanzamiento** [decide Oscar] · M
   - **Recomiendo sí**: el plan de lanzamiento ya exige instalar desde cero en Docker; publicar la imagen con el release cuesta poco más.

---

## Ahora

- **Limpiar ramas feat/v2-* mergeadas** [autónomo] · S
  - Terminado: borradas en local (saved-filters, list, perf, motion, team, card-description, polish, cut, issue, phase-*). Las remotas, solo con tu OK.
- **Arreglar `prism init`** [autónomo] · S
  - Hoy escribe `mcpServers.prism` en `~/.claude/settings.json` (`bin/init.js:157`), que Claude Code no lee para MCP. Debe registrarlo con `claude mcp add` o en `~/.claude.json`.
  - Terminado: tras `prism init`, `claude mcp list` muestra prism; test que lo cubre.
- ~~**Línea base de tests y build en origin/v2**~~ [autónomo] · S — **hecho 08/12**
  - Backend 157/157 archivos OK · frontend 1206/1206 · build OK (aviso: chunk > 500 kB) · MCP 73/73 con `node --test mcp/tests/*.test.js`. CI de `v2` en verde.
- ~~**`cd mcp && npm test` falla**~~ [autónomo] · S — **hecho 08/12**, rama local `fix/v2-mcp-test-script` (a4cbbd1), 73/73. Sin push: pendiente de PR a `v2` con tu OK.
- **Migrar una copia de una BD real de v1** [autónomo] · S — **a medias**
  - Copia de `~/Projects/Prism/data/prism.db`: migra de versión 0 a 5 sin errores y deja `prism.db.before-v2`. Pero esa BD tiene 1 espacio y 0 tareas, así que no prueba datos reales.
  - Falta: una BD con datos de verdad (depende de la decisión 7).
  - Terminado: incidencias, comentarios e historial presentes tras migrar una BD con uso real.
- **CHANGELOG 2.0.0 y guía de actualización** [autónomo] · S
  - Qué desaparece (pipelines, Folio, terminal), backup automático, agentes apagados por defecto, primer admin.
  - Terminado: sección `[2.0.0] — sin publicar` en CHANGELOG.md y `docs/upgrading-to-v2.md`.
- **docs/ al día** [autónomo] · M
  - architecture, endpoints, mcp-server e installation aún hablan de pipelines/Folio.
  - Terminado: sin referencias a lo quitado; endpoints y herramientas MCP coinciden con el código.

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

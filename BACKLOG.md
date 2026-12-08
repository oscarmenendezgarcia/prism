# Prism v2 — Backlog

Lo lleva Iris. **Única fuente** desde el 08/12/2026: incluye el backlog de Dédalo (`~/Projects/prism-v2-plan/BACKLOG.md`, ya retirado). Zeus lo revisa cada día a las 11:00.
Base: `origin/v2` (1ff45c7, 54 commits por delante de `main`). `main` y npm `prism-kanban` siguen en v1.7.1. Entregas 1–4 hechas (PRs #219–#227); faltan la 5 (avisos y conexiones) y la 6 (lanzamiento).

Marcas: **[autónomo]** lo hago sin esperar (rama desde `origin/v2`, PR contra `v2`) · **[decide Oscar]** necesita respuesta (con mi recomendación).
Tamaño: S (horas) · M (1-2 días) · L (varios días). Nada llega a `main`, npm ni Docker sin OK de Oscar.

**Modo de trabajo (08/12, Oscar vía Zeus):** Iris avanza sola en lo [autónomo] y no informa a Oscar de avances; el estado está aquí y en «Registro». A Oscar solo le llegan, agrupadas, las decisiones de la sección siguiente: boceto/prototipo de harness + miembro, posicionamiento, cómo se publica, merge a `main` y release.

### Decisiones pendientes de Oscar (resumen para Zeus)

| # | Decisión | Recomendación de Iris |
|---|---|---|
| 0 | Aprobar el boceto/prototipo de cómo se ve **harness + miembro** | Lo preparo yo (prototipo navegable con 2-3 variantes); en cuanto esté, enlace aquí |
| 1 | ¿Se retoma y con qué enfoque? | Probar D (bandeja de mando) 1 semana antes de construir |
| 2 | Posicionamiento | «El sitio donde ves y decides sobre el trabajo de tus agentes, vengan del harness que vengan» |
| 3 | ¿Entra la Entrega 5? | No; a la 2.1 |
| 4 | Cómo se publica | `prism-kanban@2.0.0`, antes `2.0.0-beta.1` en `next` 1-2 semanas |
| 5 | Merge `v2` → `main` | Merge commit solo para esa PR |
| 6 | Permisos del agente | Desaparece con D; con B, aviso en README/SECURITY |
| 7 | Prueba con gente real | Opcional |
| 9 | Imagen Docker en GHCR | Sí |

---

## Para cerrar la v2

### Bloqueante: decidir antes de seguir

1. **¿Se retoma la v2?** [decide Oscar] · S
   - Contexto: pausada el 7/11 («Déjalo pausado, sin nota»). No la usabas a diario y perdió lo que hacía única a la v1 (pipelines, Folio). La v2 los **quitó** (`43a7c84`): apoyarse en ellos es volver a meterlos.
   - Dato nuevo (08/12, vía Zeus): los harness (Claude Code, Codex, pi) ya traen subagentes y workflows; los pipelines «dejaron de tener sentido». **Descarto A.** Tu dolor real: tiempo gestionando bots y validando su trabajo.
   - Sin migración que conservar (decisión 8), todo enfoque arranca con BD limpia y cuesta menos.
   - Opciones: B) cierre mínimo tal cual: tracker de equipo pequeño (2-3 días; nadie lo usaría a diario) · C) archivar `v2` y quedarse en la v1.7.1 · **D) bandeja de mando de agentes**: los agentes, vengan del harness que vengan, publican por MCP/API «decisión pendiente», «PR para validar», «bloqueado»; tú decides en un sitio y la respuesta vuelve al agente. Reutiliza incidencias, asignados agente, tokens, texto no fiable, lista y filtros guardados. Falta: tipo «decisión» con opciones, PR con estado de CI y diff, y el camino de vuelta (webhook, o sea, la Entrega 5). El ejecutor de agentes se apagaría.
   - Riesgo de D: se solapa con Codync (tarjetas de decisión, revisión diaria de Zeus) y con GitHub. Solo compensa si quieres un único sitio para varios harness, incluidos los que no pasan por Codync.
   - **Recomiendo probar D antes de construir** (1 semana, S): la v2 actual en la Spark (puerto con Hefesto); Iris, Dédalo y Ares publican ahí sus decisiones y PRs con el MCP que ya existe. Si la abres a diario → D (M-L; la 2.0 es D). Si no → C. B no lo recomiendo.
   - Terminado: respuesta B/C/D o «prueba primero».

2. **Posicionamiento** [decide Oscar] · S
   - Dédalo: «tracker para un equipo pequeño que cabe en una máquina» (lo sostiene `prism-v2-plan/mercado.html`).
   - **Recomiendo** (si 1 = D): «el sitio donde ves y decides sobre el trabajo de tus agentes, vengan del harness que vengan». Con B, la frase de Dédalo.
   - Terminado: frase aprobada; guía README y docs.

3. **Alcance de la 2.0: ¿entra la Entrega 5?** [decide Oscar] · S
   - **Recomiendo no** (coincido con Dédalo): se publica con 1–4 (+ pipelines si 1 = A). Avisos y webhooks a la 2.1.
   - Terminado: alcance cerrado y fecha estimada.

4. **Cómo se publica** [decide Oscar] · S
   - La v2 rompe: sin pipelines/Folio/terminal, tareas → incidencias, agentes apagados por defecto.
   - **Recomiendo**: mismo paquete `prism-kanban`, versión mayor 2.0.0; la 1.7 sigue con `npm i prism-kanban@1`. Antes, `2.0.0-beta.1` en el tag `next` 1-2 semanas. Al integrar en `main`, crear antes la rama `v1.x` desde v1.7.1 solo para arreglos de seguridad.
   - Terminado: canal y fecha aprobados.

5. **Merge de `v2` a `main`** [decide Oscar] · S
   - El repo solo permite squash: 54 commits se quedarían en uno.
   - **Recomiendo**: activar merge commit solo para esa PR y desactivarlo después. Ajuste del repo: lo haces o lo apruebas tú.

6. **El agente corre con todos los permisos del servidor** (puede leer `prism.db` y sus claves) [decide Oscar] · M
   - Con D desaparece: Prism deja de ejecutar agentes.
   - **Recomiendo** (si B): publicar avisándolo en README y SECURITY.md (solo equipos de confianza; aislamiento sugerido: usuario aparte o contenedor). El aislamiento real, a «Más adelante».

7. **¿Prueba con gente real antes de publicar?** [decide Oscar] · S
   - **Recomiendo opcional**: tú y una persona más, 2-3 días, instalación aparte en la Spark (puerto consultado antes con Hefesto). Si no hay nadie, se publica sin ella.

8. **¿Cuál es tu instalación «de producción»?** [decide Oscar] · S
   - npm publica 1.7.1, pero `~/Projects/Prism` está en `chore/prepare-v1.5.0` con una BD de junio. No veo Prism corriendo en la Spark.
   - **Resuelta 08/12 (vía Zeus)**: la usabas en tu Mac con la 1.7.1, pero «no hace falta migrar nada»: no hay instalación que conservar. No se pide la `prism.db`. La v2 arranca con BD limpia.

9. **Imagen Docker en GHCR por release (issue #215)** [decide Oscar] · M
   - **Recomiendo sí**: el lanzamiento ya exige probar Docker; publicar `ghcr.io/oscarmenendezgarcia/prism:<versión>` en cada tag cuesta poco más.

### No bloqueantes (se quedan así salvo que digas otra cosa)

- **Backlog y sprints**: aplazados por ti el 31/10. Fuera de la v2.
- **Dependencias en «In review»** bloquean hasta «Done». Se queda así.

### Checklist para publicar

- [ ] `prism init` registra el MCP donde Claude Code lo lee
- [ ] README, docs/ y SECURITY.md describen la v2
- [ ] CHANGELOG 2.0.0 (instalación nueva, sin guía de migración)
- [ ] Docker, proxy inverso, agentes reales y móvil probados
- [ ] Empaquetado 2.0.0 probado en directorio limpio
- [ ] PR `v2` → `main` (decisiones 4 y 5)
- [ ] Tag, release de GitHub y `npm publish` (OK de Oscar)
- [ ] Limpieza de ramas y worktrees

---

## Ahora

- ~~**Línea base de tests y build en origin/v2**~~ [autónomo] · S — **hecho 08/12**
  - Backend 157/157 archivos · frontend 1206/1206 · MCP 73/73 (`node --test mcp/tests/*.test.js`) · build OK (aviso: chunk > 500 kB). CI de `v2` en verde. Dédalo obtuvo lo mismo.
- **Boceto/prototipo harness + miembro** [autónomo; lo aprueba Oscar] · M
  - Terminado: prototipo navegable (2-3 variantes) de cómo un harness (Claude Code, Codex, pi…) aparece como miembro del equipo y qué publica en el tablero; enlazado en la decisión 0.
- **Arreglar `prism init`** [autónomo] · S — *en curso (rama `fix/v2-prism-init`, worktree `prism-wt/init`)*
  - Escribe `mcpServers.prism` en `~/.claude/settings.json` (`bin/init.js:157`), que Claude Code no lee para MCP. Debe usar `claude mcp add` o `~/.claude.json`.
  - Terminado: con un `HOME` limpio, tras `prism init`, `claude mcp list` muestra prism sin romper otras entradas; test que lo cubre; PR contra `v2` en verde.
- **Descripción en Markdown en el detalle** [autónomo] · S — *en curso (rama `feat/v2-description-markdown`)*
  - Hoy es un textarea sin Markdown (`TaskDetailPanel.tsx:697`). Terminado: se ve renderizado y se edita al pulsar; tests; PR contra `v2`.
- **`cd mcp && npm test` falla** [autónomo] · S — *PR #228 abierta contra `v2`, CI en curso; la mergeo en verde*
  - `node --test tests/` no acepta un directorio en Node 22. CI no lo nota porque usa el glob.
  - Terminado: el script usa el glob y pasa 73/73.
- ~~**Migración 1.7 → 2.0 con datos reales**~~ — **quitada 08/12** (Oscar: «no hace falta migrar nada»). `migrateToIssues` y su test unitario se quedan como están, sin más inversión.
- **CHANGELOG 2.0.0** [autónomo] · S
  - Qué entra, qué se va y por qué (pipelines, Folio, terminal), agentes apagados por defecto, primer admin. La 2.0 es instalación nueva: migrar desde 1.x no está soportado oficialmente; quien quiera la 1.x, `@1`.
  - Terminado: sección `[2.0.0] — sin publicar` en CHANGELOG.md con esa nota (sin guía de actualización).
- **docs/ al día y SECURITY.md** [autónomo] · M
  - architecture, endpoints, mcp-server e installation aún hablan de pipelines/Folio/terminal.
  - Terminado: sin referencias a lo quitado; endpoints y herramientas MCP coinciden con el código; SECURITY.md con el riesgo de la decisión 6.
- **Limpiar ramas `feat/v2-*` mergeadas en local** [autónomo] · S
  - Terminado: borradas en local las 12 (todas a 0 commits por delante de `v2`). Las remotas, tras la PR a `main`.

## Siguiente

- **Pipelines de varios agentes de vuelta** (solo si 1 = A) · L
  - Terminado: una incidencia pasa por ≥2 etapas con relevo y se ve en el tablero; tests.
- **README de la v2** [autónomo, tras la decisión 2] · M
  - Terminado: qué es, instalar en un comando, primer admin, agentes como asignados, límites conocidos; capturas nuevas; sin el aviso «v2 in progress».
- **Probar lo que nunca se probó** [autónomo; el móvil físico lo haces tú] · M
  - Terminado: Docker arranca con datos persistentes; login y tiempo real detrás de Caddy o nginx; una incidencia asignada a opencode, pi y Hermes se ejecuta de verdad. Cada fallo, PR o nota en «Límites conocidos». Informe con capturas.
- **Empaquetar 2.0.0** [autónomo] · S
  - Terminado: `package.json` en 2.0.0 (o beta, según decisión 4); `npm pack` instalado en un directorio limpio: `prism init`, login, crear incidencia, tablero, lista y handshake MCP (`initialize` + `tools/list`). Sin `node_modules` ni datos en el paquete.
- **Entrega 5 mínima** (solo si la decisión 3 la mete) · L
  - Bandeja + menciones + webhooks salientes. Terminado: tests y webhook probado contra un receptor local.

## Release (siempre con OK de Oscar)

- **PR `v2` → `main`** [decide Oscar] · S — tras decisiones 4 y 5. Terminado: PR con CI en verde y resumen frente a la 1.7; mergeada por Oscar.
- **Publicar 2.0.0** [decide Oscar] · S — Terminado: tag `v2.0.0`, release de GitHub con las notas, `npm publish`; `npx prism-kanban@2` arranca en limpio y `npm i prism-kanban@1` instala la 1.7.1.
- **Limpieza final** [autónomo, tras la PR] · S — ramas `feat/v2-*` y `v2` borradas en remoto; `~/Projects/Prism` vuelve a `main`; se retira el worktree `Prism-v2`.

## Más adelante

- Folio de vuelta (si 1 = A) · L
- Entrega 5 completa: email, seguidores, enlazar PR/commits · M-L
- Aislamiento real del agente (contenedor o usuario sin acceso a `prism.db`) · L
- Backlog y sprints · L
- Importador de Jira · M
- SSO y permisos por espacio · L
- Adaptador de Codex; PR en GitLab y Gitea · M
- Partir el bundle del frontend (chunk > 500 kB) · S

---

## Registro

- 08/12: Dédalo crea su backlog en `prism-v2-plan/` y comprueba tests y build en verde.
- 08/12: Iris crea este backlog, repite la línea base (verde) y une el de Dédalo aquí. Es la única fuente desde hoy.
- 08/12: Oscar (vía Zeus): sin migración. Fuera el test con datos reales y la guía de actualización; decisión 8 resuelta; la v2 arranca limpia.
- 08/12: nuevo modo de trabajo (Zeus): Iris sigue sola; a Oscar solo las decisiones, agrupadas en la tabla de arriba. Añadida la decisión 0 (boceto harness + miembro) y su tarea. En curso: `prism init`, Markdown en la descripción, PR #228.

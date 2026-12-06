<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

<!-- BEGIN:cross-machine-sync-rules -->
# Sincronización Continua entre Equipos (Portátil Mac ↔ PC Oficina)

El usuario trabaja alternando entre dos computadores sincronizados a través de GitHub (`origin/main`): su **Portátil Mac** y su **PC de Oficina** (Windows). Como el historial de conversaciones locales del agente no viaja entre computadores:

1. **Al iniciar una nueva conversación o retomar pendientes:** Lee siempre `docs/BITACORA-ENTRE-EQUIPOS.md` para conocer de inmediato qué se avanzó en el otro equipo, qué decisiones de arquitectura/negocio tomó el usuario y qué tareas quedaron pendientes.
2. **Al terminar cambios o antes de hacer `git push`:** Actualiza `docs/BITACORA-ENTRE-EQUIPOS.md` añadiendo una entrada fechada con el resumen de lo implementado, archivos creados/modificados y pendientes abiertos, e inclúyelo en el commit hacia `origin/main`.
<!-- END:cross-machine-sync-rules -->

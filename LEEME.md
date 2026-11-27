# Maqueta clicable — Plataforma de Control y Seguimiento CONALEP Querétaro

Abrir `index.html` con doble clic (no necesita servidor). Requiere internet para cargar Bootstrap, FontAwesome y Chart.js desde CDN.

| Archivo | Contenido |
|---|---|
| `index.html` | Tablero maestro: OB1–OB3, 4 ejes, PTCI/PTAR/PASM, riesgos, principales atrasos y acuerdos |
| `eje.html?id=eje-N` | Detalle de eje: árbol objetivos → estrategias → incisos, proyectos, detalle e historial, **captura de avance con recálculo** |
| `indicadores.html` | 7 indicadores estratégicos con histórico 2021-2025 y metas 2026-2027 |
| `acuerdos.html` | Acuerdos por reunión y estado; formulario de referencia para registrar reunión y acuerdos |
| `atrasos.html` | ¿Quién y en qué se está retrasando? Tabla ordenada por días de atraso y ranking por responsable |
| `datos-pei.json` | Datos de la maqueta (estructura real del PEI + avances ilustrativos). Base para los seeds de la Fase 2 |
| `datos-pei.js` | Mismo contenido como `window.DATOS` (para abrir sin servidor) |
| `maqueta.js`, `maqueta.css` | Lógica de cálculo (avance ponderado, semáforos) y estilos |

**Reales (del PEI):** objetivos estratégicos, 7 indicadores con histórico y metas, 4 ejes, 13 objetivos, 48 estrategias con incisos, 20 proyectos de la Tabla 3, 10 riesgos con su valoración, acuerdos de las Sesiones 1 y 2 de Planeación 2026.
**Ilustrativos:** avances, fechas, áreas responsables, ramas de PTCI/PTAR/PASM, estados de acuerdos y la reunión de noviembre.

Fecha de corte simulada: 27/11/2026. Umbrales en `datos-pei.json → config`.
Los cambios capturados en la maqueta viven solo en memoria (se pierden al recargar).

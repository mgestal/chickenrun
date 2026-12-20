# Chicken Run — Instrucciones para agentes

> Sigue estas reglas cuando trabajes en Chicken Run.

## Antes de empezar

- Lee las [notas de sesión](docs/process/session.notes.txt). Escribe cada acción siguiente en NEXT en cuanto la sepas. El [Playbook](docs/process/process.playbook.md#registros-de-sesión) explica las otras secciones.
- Comprueba el [alcance del producto](docs/product/product.brief.md#alcance).
- Revisa la [arquitectura](docs/programming/programming.blueprint.md#arquitectura).
- Sigue el camino de cambio que pida el usuario ([caminos de cambio](docs/process/process.playbook.md#caminos-de-cambio)).

## Reglas del proyecto

- Escribe los documentos y las instrucciones en español sencillo, con frases cortas (estilo ASD-STE100).
- Escribe la interfaz de la app en español de España.
- Haz los cambios solo en `app/`, `docs/` y los documentos de la raíz.
- Nunca subas al repositorio una base de datos, sesiones, copias, nombres reales de la familia, correos, la URL del hosting ni coordenadas. Este repositorio es público.
- Prueba siempre en una copia aislada con datos de prueba. Nunca escribas datos de prueba en una base de datos real.
- Pide aprobación al propietario antes de cambiar la configuración del servidor, tareas programadas, paquetes del sistema o permisos globales.
- Pide aprobación al propietario antes de copiar una base de datos de una instalación a otra.
- Usa siempre `esc()` al poner texto en plantillas HTML.
- Guarda los importes en céntimos enteros y las fechas como `AAAA-MM-DD`.

<!-- Añade un documento solo cuando un cambio lo necesite. Catálogo: https://aiddlabs.github.io/AIDDbook/AIDD-Catalog.html -->
<!-- Plantillas: https://github.com/AIDDlabs/AIDDbook/tree/main/examples/templates. Enlaza el documento nuevo desde su documento base. -->

## Verificación

Ejecuta desde la raíz:

```sh
for f in app/api/*.php app/tools/*.php; do php -l "$f" || exit 1; done && for f in app/js/*.js; do node --check "$f" || exit 1; done
```

Después prueba el cambio en la copia aislada (ver [Blueprint](docs/programming/programming.blueprint.md#desarrollo-local)). Informa de los comandos, sus resultados y qué pantallas comprobaste.

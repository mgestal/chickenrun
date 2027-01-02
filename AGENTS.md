# Chicken Run — Instrucciones para agentes

> Chicken Run debe ayudar a una familia a llevar su gallinero con datos fiables y sin esfuerzo. Elige cómo llegar a ese objetivo dentro de los límites de abajo.

## Contexto

Lee primero `SESSION.txt`. Sigue el [Playbook](docs/process/process.playbook.md) en cada cambio.

- [Brief](docs/product/product.brief.md): usuarios, funciones y lo que queda fuera del alcance.
- [Blueprint](docs/programming/programming.blueprint.md): arquitectura y límites del sistema.
- Features en `docs/product/features/`: el contrato de comportamiento.
- Specs en `docs/programming/specs/`: acuerdos temporales para cambios que no caben en una conversación, si existen.
- `FINDINGS.md`: problemas abiertos, riesgos y deuda.

## Límites

El propietario fija el objetivo, las prioridades y los límites. Tú eliges cómo, y das pruebas. Pregunta cuando se aplique un límite.

- Pide aprobación antes del commit y del push.
- Pide aprobación antes de salir del alcance del Brief.
- Pide aprobación antes de cambiar la configuración del servidor, tareas programadas, paquetes del sistema o permisos globales.
- Pide aprobación antes de copiar una base de datos de una instalación a otra.
- Nunca escribas datos de prueba en una base de datos real. Prueba siempre en una copia aislada.
- Nunca subas al repositorio una base de datos, sesiones, copias, nombres reales de la familia, correos, la URL del hosting ni coordenadas. Este repositorio es público.
- Haz los cambios solo en `app/`, `tests/`, `docs/` y los documentos de la raíz.
- Usa siempre `esc()` al poner texto en plantillas HTML.
- No escribas código para una Spec en `draft`. Solo una persona cambia su estado a `approved`.
- Escribe los documentos en español sencillo, con frases cortas (estilo ASD-STE100), y la interfaz en español de España.

## Hecho

- Estos comandos pasan, desde la raíz:

```sh
for f in app/api/*.php app/tools/*.php; do php -l "$f" || exit 1; done && for f in app/js/arcade*.js app/sw.js; do node --check "$f" || exit 1; done
php tests/ejecutar.php
```

  `node --check` no detecta errores en los módulos ES. Los comprueba `tests/modulos.js`, que lanza `ejecutar.php`.

- **Excepción, cambios solo de presentación** (etiquetas, pequeños retoques de estilo, controles web): no hace falta pasar `php tests/ejecutar.php`. Como mucho, comprueba que lo cambiado cabe y se ve bien en cada vista (móvil a 400 px, escritorio). Si también cambian cálculos, datos o la API, pasa la suite.
- Cada Escenario que cambió tiene un test con su ID. Los que dependen del navegador van en `tests/pantallas.mjs`; si falta Chromium, se comprueban en la copia aislada.
- Los documentos coinciden con el código: la Feature, `CHANGELOG.md`, `SESSION.txt` y `FINDINGS.md`.
- Tu informe dice qué cambió, las pruebas, qué no comprobaste y cada decisión que el propietario tiene que confirmar.

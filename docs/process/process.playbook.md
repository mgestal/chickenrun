# Chicken Run — Playbook

> Este playbook dice cómo actuar en cada paso de un cambio, del acuerdo a la entrega.

## Sesión

`SESSION.txt` dice por dónde seguir. Es el estado actual, no un historial. Sobrescríbelo en cada uno de estos momentos, sin esperar al final:

| Cuándo | Qué hacer |
|---|---|
| Empiezas | Léelo. Compáralo con Git y corrígelo si no está al día. |
| Terminas un paso | Escribe el resultado en LAST y el paso siguiente en NEXT. |
| No puedes seguir | Escribe la causa en BLOCK. |
| Tiene que decidir una persona | Escríbelo en QUESTION. Quítalo cuando tengas la respuesta. |
| Haces un commit | Inclúyelo, con el estado de después del commit. |

`docs/process/logs/` es historial hasta el 25 de diciembre de 2026. No añadas más.

## 1. Acordar

¿Cabe el cambio en la conversación? Si cabe, sigue sin Spec. Si no cabe, escribe una Spec en `docs/programming/specs/` por uno de estos motivos:

- **Validar:** el propietario tiene que aprobar el cambio escrito antes del código.
- **Delegar:** lo hace otra persona, otro agente u otra sesión.
- **Controlar:** el trabajo tiene muchas partes y hay que ver lo que falta.

El agente propone la respuesta en una frase y sigue. El propietario puede corregirla. El agente solo se para si cree que el propietario tiene que aprobar el cambio antes del código.

Si cambia el comportamiento, cambia antes su fichero en `docs/product/features/`. Si un Escenario contradice el cambio, dilo al propietario.

### Escribe cada dato en un solo sitio

Si alguien rompe una regla dentro de seis meses, ¿es un fallo? Si no lo es, la regla es temporal: va en la Spec, en EARS. Si lo es, tiene que durar. Escríbela una vez, en su sitio:

| Dato | Sitio | Sintaxis |
|---|---|---|
| Para quién y para qué | Descripción de la Feature | Historia de usuario |
| Regla de negocio | `Rule` en la Feature | RuleSpeak |
| Un caso | Escenario en la Feature | Given, When, Then |
| Límite del sistema | [Blueprint](../programming/programming.blueprint.md#requisitos) | EARS |
| Elección entre alternativas | [Blueprint](../programming/programming.blueprint.md#arquitectura) | Contexto, decisión, consecuencia |

Los ID son únicos y no se reutilizan: Features `F01`, Escenarios `F01-S1`, límites `B1`, Specs `S0001`.

## 2. Desarrollar

Trabaja solo en la copia maestra `app/`. Una regla de negocio va en un `*_lib.php`.

| Cambio | Rama | Ejemplo |
|---|---|---|
| Pequeño: cabe en un commit | `main` | — |
| En varios pasos, sin Spec | `tipo/descripción` | `refactor/dividir-app-js` |
| Con Spec | `tipo/id-descripción` | `feat/S0001-avisos` |

El tipo es `feat`, `fix`, `refactor`, `test`, `docs` o `chore`. `main` siempre se puede publicar.

## 3. Verificar

Cumple la [lista de «Hecho»](../../AGENTS.md#hecho). Comprueba cada Escenario que cambió. Los cambios solo de presentación no necesitan la suite: mira la excepción en esa lista.

- Una regla de negocio nueva o cambiada lleva un test en `tests/`: las funciones, en `reglas.php`; los Escenarios, en `api.php` o, si dependen del navegador, en `pantallas.mjs`, con el ID al principio del nombre.
- Calcula a mano el resultado esperado. Haz fallar el test una vez para ver que detecta el error.
- Los tests usan datos y carpetas temporales. No necesitan una copia de la base de datos.

Si cambia la interfaz, pruébala también en una copia aislada:

1. Copia `app/` a una carpeta de pruebas, con una base de datos de prueba en `datos/ponedero.db`.
2. Crea un administrador con `php tools/crear_usuario.php [nombre]`, desde la carpeta `app/` de esa copia.
3. Arranca `php -S 127.0.0.1:8099` desde la carpeta que contiene `app/` y abre `http://127.0.0.1:8099/app/`.

Escribe en `FINDINGS.md` solo lo que no pudiste corregir.

## 4. Entregar

1. Cierra la Spec: archívala o bórrala. La Feature sigue vigente.
2. Si cambia un fichero de la interfaz, sube el número de versión N en `app/index.html` (`?v=N`) y en `app/sw.js` (`CACHE` y `SHELL`). Los módulos no llevan versión; uno nuevo va en las dos listas.
3. Si cambia el esquema, sube `ESQUEMA_VERSION` en `app/api/comun.php`.
4. Apunta en `CHANGELOG.md` lo que ven los usuarios. Si cambia una función del README, actualízalo.
5. Pide la aprobación del propietario. Después haz el commit y el push. Si hay una rama, intégrala en `main` después de la aprobación.
   - El mensaje sigue Conventional Commits, en español: `tipo(ámbito): resultado (vN)`. Ejemplo: `fix(puestas): sin desplazamiento a lo ancho (v146)`.
   - Pon la versión solo si cambia N, y el ID de la Spec o del Escenario si lo hay: `(S0001, v150)`.
   - Haz un commit por cada cambio distinto. El cuerpo da el motivo y la prueba. No los copies en otro documento.
6. Dile al propietario qué ficheros de `app/` tiene que subir por FTP, y en qué orden si importa. En `app/js/`: primero los módulos que otros importan (`nucleo/`, `comun/`, `pantallas/`), después `index.html`, `app.js` y `sw.js`. Nunca se sobrescribe la carpeta `datos/` del servidor.
7. Abre la app y comprueba que carga la versión nueva.

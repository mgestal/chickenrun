# Chicken Run — Playbook

> Cambia, verifica y publica Chicken Run de forma que cada cambio tenga un motivo, una prueba y un registro.

## Objetivos

- Cada cambio tiene un motivo claro y una comprobación que lo demuestra.
- La sesión siguiente, de una persona o de un agente, puede seguir sin preguntas.
- Los documentos son cortos porque los agentes los cargan como contexto. Cada documento base tiene de 10 a 100 frases. Los demás documentos tienen 100 líneas o menos. El changelog y los logs diarios pueden ser más largos.
- Los documentos base muestran primero lo esencial y enlazan a los detalles. Cada detalle enlaza hacia arriba.

## Caminos de cambio

Usa el camino que elija el usuario. Si no elige, usa el más ligero que deje el cambio trazable. Ver el [flujo de trabajo](workflow.diagram.md).

- **Sin Spec:** el cambio no altera un Escenario ni una restricción. Ejemplos: texto, estilo, un arreglo que devuelve el comportamiento esperado.
- **Spec primero:** una Spec temporal ayuda a acordar el cambio antes del código. Archívala después de verificar.
- **Spec anclada:** el cambio altera los Escenarios de una Feature o una restricción `B` del Blueprint. Abre una petición y actualiza las Features afectadas.

Conserva en todos los caminos las Features que siguen vigentes. Los ID son únicos en el proyecto: Features `F01`, Escenarios `F01-S1`, problemas `I1`, restricciones `B1`. Busca también en los archivos antes de dar un ID nuevo.

<!-- Si un cambio necesita un diagrama, un ADR, un sistema de diseño, una Spec o una petición, usa su plantilla de https://github.com/AIDDlabs/AIDDbook/tree/main/examples/templates/docs -->

## Flujo de git

Trabaja en la rama `main`. Escribe los mensajes de commit como «Área: cambio (vN)», en español; por ejemplo «Informes: gráfica de puestas por gallina (v124)». El propietario revisa y aprueba cada cambio antes del commit y del push.

## Verificación y publicación

- Un cambio está hecho cuando pasa el comando de verificación de [AGENTS.md](../../AGENTS.md#verificación), se ha probado en la copia aislada y el [log diario](logs/) registra el resultado.
- Antes de publicar, sube el número de versión N (ver [Despliegue](../programming/programming.blueprint.md#despliegue)).
- Apunta los cambios que ve el usuario en el [changelog](../../CHANGELOG.md), con la versión y la fecha.
- Publica: commit y push a `main`. Después sube los ficheros cambiados de `app/` al hosting y abre la app para comprobar la versión nueva.
- Dile al propietario qué ficheros concretos tiene que subir.
- Si el cambio altera una función descrita en el [README](../../README.md), actualízalo.
- Archiva las peticiones cerradas y las Specs temporales terminadas.

## Registros de sesión

- **Notas de sesión** ([session.notes.txt](session.notes.txt)): léelas primero. Escribe NEXT en cuanto lo sepas, porque una sesión se puede parar en cualquier momento. Si nadie dio la acción siguiente, usa el trabajo sin terminar, un problema abierto o el objetivo actual del [roadmap](../../ROADMAP.md). Antes de parar, pasa lo terminado a LAST.
- **Log diario** (`logs/AAAA-MM-DD.log`): apunta lo que hiciste y la prueba.
- **Registro de problemas** ([ISSUELOG.md](../../ISSUELOG.md)): apunta los problemas abiertos. Quita cada uno cuando su arreglo pasa la verificación.

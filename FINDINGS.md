# Chicken Run — Hallazgos

> Qué está mal, o puede mejorar, en Chicken Run. Quita cada hallazgo cuando su corrección pasa la verificación.

## Riesgo

> [!WARNING]
> Ahora funciona, pero puede fallar.

### El límite de inicio de sesión podría ser común a todos los visitantes

- **Encontrado por:** revisión del límite por IP (`B3`).
- **Efecto:** si la IP que ve PHP en el hosting (`REMOTE_ADDR`) es la de un proxy, 10 fallos de una persona bloquean a todas. Falta comprobarlo en el hosting.

## Deuda

> [!NOTE]
> Funciona, pero cada cambio cuesta más.

### Dos tests de pantallas fallan en los primeros días de enero

- **Encontrado por:** la suite, el 2 de enero de 2027 (también con la v214).
- **Efecto:** F23-S6 busca un día lluvioso que ya es del año anterior, y F11-S13 no encuentra en el calendario el día 1. Fallan los tests; no se ha visto un fallo en la app.

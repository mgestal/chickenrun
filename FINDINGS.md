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

- La interfaz no tiene tests automáticos de comportamiento: `tests/modulos.js` solo comprueba cómo encajan los módulos, y las pantallas se comprueban a mano. **Encontrado por:** revisión externa.

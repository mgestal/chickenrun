# Chicken Run — Registro de problemas

> Solo los problemas abiertos. Cuando un arreglo pasa la verificación, se apunta en el log diario y se quita de aquí.

Siguiente ID: I3

## Índice

| ID | Encontrado | Tipo | Problema |
|---|---|---|---|
| [I2](#i2-la-hucha-deja-intuir-los-ingresos) | 2026-12-11 12:00 | funcional | La hucha deja intuir los ingresos a quien no es administrador |

## I2 La hucha deja intuir los ingresos

- Encontrado: 2026-12-11 12:00
- Tipo: funcional
- Referencias: Brief (usuarios), `juego_lib.php` (`con_hucha`), `app.js` (clasificación del ranking y resumen del mes)

### Problema

En Juegos → Ranking → Clasificación, todos ven el 💰 de cada persona y el texto «el X % de lo vendido se reparte…». La suma de los 💰 es el bote, y bote ÷ X % son las ventas del periodo. También sale con el 💰 propio: 💰 ÷ mis huevos × huevos de todos = bote.

### Esperado

Quien no es administrador no puede deducir los ingresos.

### Causa

El reparto es un porcentaje fijo (`hucha_pct`) de los ingresos.

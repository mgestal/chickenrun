# Chicken Run — Registro de problemas

> Solo los problemas abiertos. Cuando un arreglo pasa la verificación, se apunta en el log diario y se quita de aquí.

Siguiente ID: I3

## Índice

| ID | Encontrado | Tipo | Problema |
|---|---|---|---|
| [I1](#i1-límite-de-inicio-de-sesión-global) | 2026-12-11 12:00 | implementación | El límite de intentos de inicio de sesión es global, no por IP |
| [I2](#i2-la-hucha-deja-intuir-los-ingresos) | 2026-12-11 12:00 | funcional | La hucha deja intuir los ingresos a quien no es administrador |

## I1 Límite de inicio de sesión global

- Encontrado: 2026-12-11 12:00
- Tipo: implementación
- Referencias: `B3` (Blueprint)

### Problema

Con 10 fallos en 15 minutos, desde cualquier sitio, nadie puede entrar durante un rato. Una persona de fuera puede bloquear a la familia.

### Esperado

El límite se aplica a la IP que falla. La familia puede entrar desde otra IP.

### Causa

La tabla `login_fallos` solo guarda la hora (`ts`), no la IP.

## I2 La hucha deja intuir los ingresos

- Encontrado: 2026-12-11 12:00
- Tipo: funcional
- Referencias: Brief (usuarios), `juego_lib.php` (hucha)

### Problema

La hucha reparte un porcentaje de los ingresos del periodo. Quien no es administrador ve su parte y puede calcular los ingresos totales.

### Esperado

Quien no es administrador no puede deducir los ingresos.

### Causa

El reparto es un porcentaje fijo (`hucha_pct`) de los ingresos.

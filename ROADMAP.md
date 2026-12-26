# Chicken Run — Roadmap

> Qué objetivos queremos cumplir en Chicken Run.

## Ahora

> [!IMPORTANT]
> Trabajamos en estos objetivos. El objetivo 1 tiene la prioridad más alta.

### 1. La familia se fía de los datos del día a día

- **Medida:** el stock de la app coincide con los huevos de casa en la revisión mensual, y todas las recogidas tienen autor.
- **Funciones:** recogidas, salidas y stock apuntados al momento, con copias diarias y copia externa.

### 2. Quien retoma el proyecto puede seguir sin preguntas

- **Medida:** una sesión nueva sigue el trabajo solo con `SESSION.txt` y los documentos.
- **Funciones:** documentación AIDD al día en cada cambio.

## Siguiente

> [!NOTE]
> Planeamos estos objetivos, por orden de prioridad, pero antes hay que responder una pregunta.

### 1. El propietario sabe que las cuentas están bien antes de publicar

Tests automáticos de las reglas de negocio: stock por origen, sacos, amortización, coste por docena y previsiones.

- **Incógnita:** ¿basta un script PHP propio con una base de datos temporal, para no añadir dependencias?

### 2. Quien cambia una pantalla no rompe las demás

Dividir `app/js/app.js` poco a poco en ficheros por funcionalidad, sin frameworks ni compilación. Primero, utilidades y gráficas; después, Informes.

- **Incógnita:** ¿módulos ES o scripts clásicos? Los ficheros se suben a mano, y con módulos ES olvidar uno puede impedir que arranque la app.

## Más adelante

> [!TIP]
> Son ideas, no planes. Añade la tuya en una línea.

- Saber con un año de datos si la luz, la temperatura o la edad de las gallinas explican la puesta, y si Gallinator puede usarlo.
- Guardar también la radiación solar y la lluvia de la estación, para compararlas con la puesta.

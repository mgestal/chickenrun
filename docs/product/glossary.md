# Chicken Run — Glosario

> Términos del negocio de Chicken Run. Úsalos igual en el código, la interfaz y los documentos.

Ver el [Brief](product.brief.md).

## Huevos

### Recogida (puesta)
Huevos que una persona recoge en el gallinero y apunta. Puede haber varias al día. La puesta del día es la suma. En el código: tabla `puestas`.
Ejemplo: «Leo recogió 5 huevos a las 9:10».

### Recibidos
Huevos que da otra persona. Suman al stock, pero no a la producción propia ni al coste por docena. En el código: tabla `entradas`.
Ejemplo: «La vecina nos dio 12 huevos».

### Origen
Si un huevo es **propio** (de nuestras gallinas) o **recibido**.
Ejemplo: «Esta venta lleva 6 propios y 6 recibidos».

### Salida mixta
Salida con origen **Ambos**: lleva una parte de huevos propios y el resto recibidos, con el reparto que se elige. En el código: `origen = 'mixto'` y `ventas.propios_fijos`.

### Salida
Huevos que dejan el stock: venta, regalo, autoconsumo o descarte. En el código: tabla `ventas`.
Ejemplo: «Salida de 12 huevos a un comprador».

### Autoconsumo
Huevos que se queda la familia. Siempre gratis. Por defecto salen los más recientes.
Ejemplo: «6 huevos para casa».

### Descarte
Huevos que se tiran: pasados, rotos, sucios o para los animales. Restan stock, pero no cuentan como venta ni consumo.
Ejemplo: «Descarte de 3 pasados».

### Stock
Recogidas + recibidos − salidas, hasta hoy.
Ejemplo: «Stock: 27 huevos (21 propios, 6 recibidos)».

### Frescura
Edad del huevo desde la puesta (o desde que se recibió). Grados: recién puestos (0-3 días), extrafrescos (4-9), frescos (10-21), consumir pronto (22-28) y pasados (más de 28).
Ejemplo: «Huevera de 12 días: frescos».

### Encargo
Petición de huevos de un comprador. Al entregarla se crea la venta.
Ejemplo: «Encargo de 2 docenas; habrá huevos hacia el jueves».

## Dinero

### Saco
Gasto de una categoría con sacos (pienso, saneamiento). Su precio se reparte entre los días que dura.
Ejemplo: «Saco de pienso de 25 kg abierto el 3 dic».

### Inmovilizado
Compra que dura años (gallinero, comederos). Se amortiza de forma lineal, por días, durante su vida útil.
Ejemplo: «Comedero de 40 €, 5 años».

### Coste según consumo
Gastos del periodo con los sacos y el inmovilizado repartidos por días. Es distinto del gasto de caja.
Ejemplo: «Caja 60 €, según consumo 23 €».

### Coste por docena
Coste según consumo ÷ docenas propias puestas en el periodo.
Ejemplo: «Costes producción: 1,85 €/docena».

## Juego

### Medalla única
Medalla que solo tiene quien tiene la mejor marca. En empate, quien llegó antes.
Ejemplo: «🪶 Pollito volador: mejor puntuación de Vuela, pollito».

### Adivina
Apuesta diaria sobre los huevos del día. Se cierra a la hora de cierre o con la primera recogida del día, lo que llegue antes. También hay una apuesta semanal.
Ejemplo: «Leo apostó 5 y salieron 5: +3 puntos».

### Gallinator
Bot que apuesta en Adivina con la media de puesta y las horas de luz.
Ejemplo: «Gallinator apostó 4».

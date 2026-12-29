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
Huevos que se tiran: fuera de fecha preferente, rotos, sucios o para los animales. Restan stock, pero no cuentan como venta ni consumo.
Ejemplo: «Descarte de 3 fuera de fecha preferente».

### Stock
Recogidas + recibidos − salidas, hasta hoy.
Ejemplo: «Stock: 27 huevos (21 propios, 6 recibidos)».

### Revisión de stock
Contar los huevos de casa y compararlos con el stock de la app. La diferencia se apunta como movimientos de hoy: los que faltan, como autoconsumo o descarte; los que sobran, como recogida sin autor o como recibidos. En el código: tabla `revisiones`.
Ejemplo: «La app dice 20 y hay 18: faltan 2».

### Frescura
Edad del huevo desde la puesta (o desde que se recibió). Grados: extrafrescos (recién puestos) (0-2 días), extrafrescos (3-9), frescos (10-21), consumir pronto (22-28) y fuera de fecha preferente (más de 28).
Ejemplo: «Huevera de 12 días: frescos».

### Enlace de la huevera
Página pública con los huevos de una venta o un regalo, del más antiguo (arriba a la izquierda) al más reciente, por columnas. Los días se cuentan desde que el huevo está en casa. En el código: tabla `enlaces`.
Ejemplo: «Le mandé el enlace de la huevera a la vecina».

### Encargo
Petición de huevos de un comprador. Al entregarla se crea la venta.
Ejemplo: «Encargo de 2 docenas; habrá huevos hacia el jueves».

## Gallinero

### Tarea periódica
Trabajo que toca cada cierto tiempo: limpiar el gallinero, revisar el agua o revisar la comida. El plazo cuenta desde la última vez que se hizo. Solo la limpieza sale en el diario. Abrir un saco de saneamiento no cuenta como limpieza. En el código: tabla `tareas_hechas`.
Ejemplo: «Revisar el agua: toca en 2 días».

### Hito
Suceso del gallinero que puede cambiar la puesta: abrir un saco de pienso, una limpieza, o un alta o baja de gallinas. En las gráficas de puesta es una línea vertical. En el código: `hitos_puesta()`.
Ejemplo: «🌾 Saco de pienso abierto el 16 dic».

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

### Ahorro frente al supermercado
Precio de supermercado de los huevos propios comidos en casa − su coste. Se muestra de dos maneras:
- **Solo producción:** el coste es el de producir esos huevos (sus docenas × coste por docena). Las ventas no cuentan.
- **Todo el gallinero:** el coste es el de todo el periodo − los ingresos de huevos propios.

Ejemplo: «Comprar 10 docenas: 33,50 €; producirlas costó 18,50 €, ahorro 15 €; el gallinero costó 21,50 €, ahorro 12 €».

### Si se vendiera todo
Huevos que entran en el año × precio medio de lo vendido ese año, sin regalos. Es un máximo teórico, no un objetivo.
Ejemplo: «Ingresos 120 €; si se vendiera todo, 310 €».

## Juego

### Medalla única
Medalla que solo tiene quien tiene la mejor marca. En empate, quien llegó antes.
Ejemplo: «🪶 Pollito volador: mejor puntuación de Vuela, pollito».

### Adivina
Apuesta diaria sobre los huevos del día. Se cierra a la hora de cierre o con la primera recogida del día, lo que llegue antes. Una apuesta hecha se puede cambiar hasta las 23:59 del día anterior. También hay una apuesta semanal.
Ejemplo: «Leo apostó 5 y salieron 5: +3 puntos».

### Gallinator
Bot que apuesta en Adivina con la media de puesta y las horas de luz.
Ejemplo: «Gallinator apostó 4».

### Índice de conversión
Kilos de pienso consumidos ÷ docenas recogidas en el periodo. También en gramos por gallina y día. Los kg de cada saco se reparten por igual entre los días que dura. Solo cuentan los sacos de la categoría «Pienso» y los días cubiertos por sacos con peso. Referencia: 1,3-1,6 kg por docena en líneas comerciales intensivas; 1,8-2,5 kg en gallinas camperas, razas autóctonas o lotes caseros.
Ejemplo: «3,58 kg por docena, 160 g por gallina y día».

## Tiempo

### Estación meteorológica
Estación del gallinero que mide la temperatura y la humedad. Desde el 28 de diciembre de 2026 son las de un sensor dentro del gallinero; si falla, las de la estación, fuera. Un equipo de casa envía cada 2 horas, de 8:07 a 0:07, un resumen por día con un token de ámbito «tiempo». Los días sin datos de la estación salen de Open-Meteo. El calendario dice el origen de cada día. En el código: tabla `tiempo`; `horas_sensor`, las horas del sensor.
Ejemplo: «📡 Estación exterior: máx. 33°, mín. 11°».

### ITH (índice de temperatura y humedad)
Mide el calor que sienten las gallinas con la temperatura y la humedad de cada hora: ITH = (1,8·T + 32) − (0,55 − 0,0055·HR)·(1,8·T − 26). El ITH del día es el máximo de sus horas.
Ejemplo: «ITH máx. 80 (peligro, 8 h de estrés)».

### Estrés por calor
Hora o día con un ITH de 75 o más. Niveles: alerta (75-78), peligro (79-83) y emergencia (84 o más). Son niveles de referencia para el ganado; en las gallinas son orientativos.
Ejemplo: «19 días con estrés por calor en julio y agosto».

# Alcance del producto: [Brief](../product.brief.md#alcance)
# Código: gallinas_lib.php (tasa_por_dia, puesta_por_dia_semana, control_puesta, tendencia_puesta, reparto_puesta), diario_lib.php (hitos_puesta) y gallinas.php. Las líneas se dibujan en js/nucleo/graficas.js; el control y el reparto, en js/comun/control.js, tendencia.js, reparto.js, cresta.js (por meses) y velas.js (por semanas), con los cálculos de js/nucleo/estadistica.js.
# Cambia este fichero antes que el código. Sigue vigente después de la entrega.

@F08
Feature: Gráficas de puesta con los hitos del gallinero
  Como miembro de la familia
  quiero ver en las gráficas de puesta qué pasó en el gallinero
  para saber si un saco nuevo, una limpieza o una gallina menos cambian la puesta

  Rule: Las gráficas deben marcar los sacos de pienso abiertos, las limpiezas y las altas y bajas de gallinas

    @F08-S1
    Scenario: Los hitos del periodo, por fecha
      Given se abrió un saco de pienso hace 5 días y otro de saneamiento hace 4 días
      And Leo limpió el gallinero hace 3 días y murió una gallina hace 2 días
      When Leo abre Puestas con los últimos 7 días
      Then hay tres hitos, en este orden: pienso, limpieza y gallinas
      And ningún hito dice cuánto costó el saco

  Rule: La tasa de un día debe ser los huevos de ese día entre las gallinas que había

    @F08-S2
    Scenario: Muere una gallina
      Given hay 5 gallinas y ponen 4 huevos al día
      When muere una gallina y al día siguiente ponen 4 huevos
      Then la tasa pasa de 0,8 a 1 huevo por gallina

    @F08-S3
    Scenario: Los días sin recoger al final no cuentan como cero
      Given la última recogida es de ayer
      When una persona abre Puestas
      Then la gráfica de la tasa no tiene dato de hoy

  Rule: La media de 7 días debe salir solo cuando hay 7 días seguidos con dato

    @F08-S4
    Scenario: La media usa también los días anteriores al periodo
      Given 5 gallinas ponen 5 huevos el primer día y 4 cada uno de los 7 siguientes
      When una persona mira solo los dos últimos días
      Then la media de 7 días es 0,83 el primero y 0,8 el segundo

  Rule: El reparto por día de la semana debe usar siempre el último año, no el periodo elegido, y solo días terminados

    @F08-S5
    Scenario: Cinco semanas con puestas distintas
      Given las gallinas pusieron 3, 5, 6, 2 y 4 huevos el mismo día de cinco semanas seguidas
      And hoy ya se han recogido 20 huevos
      When una persona mira solo la última semana
      Then ese día de la semana tiene mediana 4, mitad central de 3 a 5 y bigotes de 2 a 6
      And los 20 huevos de hoy no cuentan

    @F08-S6
    Scenario: Un día fuera de lo normal
      Given las gallinas pusieron 4, 4, 5, 4 y 20 huevos el mismo día de la semana
      When una persona abre Puestas
      Then los 20 huevos salen como un punto suelto
      And el bigote llega solo hasta 5

  Rule: El gráfico de control debe comparar la media de 3 días con las 4 semanas anteriores, solo con días terminados

    @F08-S7
    Scenario: La puesta baja de lo normal
      Given 10 gallinas que pusieron 6 y 8 huevos, un día sí y otro no, durante 28 días
      When ponen 4 huevos cada uno de los 3 días siguientes
      Then lo normal es de 5,5 a 8,5 huevos por cada 10 gallinas
      And el tercer día sale marcado por debajo de lo normal

    @F08-S8
    Scenario: Aún no se sabe qué es lo normal
      Given solo hay 16 días con puestas terminados
      When una persona abre Puestas
      Then ningún día tiene banda ni sale marcado
      And con un día más, el último ya tiene banda

    @F08-S15
    Scenario: Las cifras se leen en huevos
      Given hay 8 gallinas y el gráfico de control tiene banda
      When una persona toca un día
      Then la media de 3 días y lo normal salen en huevos al día con las gallinas de ese día
      And la media sale también por cada 10 gallinas, que es la medida del eje

    @F08-S9
    Scenario: Un día se olvida la recogida
      Given 10 gallinas que pusieron 6 y 8 huevos, un día sí y otro no, durante 30 días
      When un día no se recoge, al siguiente se recogen los 14 huevos de los dos y después ponen 6 y 8
      Then ninguno de esos cuatro días sale marcado

  Rule: El reparto debe contar huevos por cada 10 gallinas, del último año, y decir si se parece a una distribución normal

    @F08-S10
    Scenario: Los días sin recogida no deforman el reparto
      Given 5 días seguidos con 6, 6, 0, 12 y 6 huevos recogidos, y hoy 20
      When una persona abre Puestas
      Then el reparto cuenta 3 días
      And dice que ha dejado fuera 2

    @F08-S14
    Scenario: La conversión a huevos usa las gallinas de hoy
      Given hubo 7 gallinas durante 5 días y después 6 durante 3 días
      When una persona abre Puestas
      Then cada barra del reparto es un huevo de las 6 gallinas que hay ahora

    @F08-S11
    Scenario: Un reparto compatible con la normal
      Given 40 días de 10 gallinas: 4 con 3 huevos, 8 con 4, 16 con 5, 8 con 6 y 4 con 7
      When se compara con la normal
      Then la media es 5, la desviación típica 1,11 y el valor p 0,81
      And el reparto es compatible con una normal
      And un día con otro número de gallinas se reparte entre las barras que abarca

    @F08-S12
    Scenario: Un reparto que no es normal
      Given 40 días de 10 gallinas: 35 con 8 huevos y 5 con ninguno
      When se compara con la normal
      Then el reparto no es compatible con una normal
      And se alarga hacia los días con pocos huevos

    @F08-S13
    Scenario: Las dos gráficas en el móvil
      Given 60 días con puestas
      When una persona abre Puestas con las fechas del mes
      Then el gráfico de control enseña al menos 30 días, con su banda
      And el reparto enseña las barras, la curva normal, N(media; desviación típica) y el parecido

  Rule: El reparto por meses debe enseñar solo los meses con datos, y como mucho los 12 últimos

    @F08-S16
    Scenario: Los meses que salen
      Given puestas desde el 20 de noviembre hasta el 3 de enero, y ninguna en diciembre
      When una persona mira el reparto por meses
      Then salen noviembre y enero, del más antiguo al más reciente, y diciembre no
      And con más de 12 meses de datos salen los 12 últimos
      And no cuentan hoy, los días sin recogida ni los siguientes

    @F08-S17
    Scenario: La curva de un mes
      Given un mes con 8 días o más
      When se dibuja su curva
      Then encierra la misma superficie que la de los demás meses
      And un mes con menos de 8 días enseña solo sus días, como puntos

    @F08-S18
    Scenario: Ver el reparto por meses y cambiar el color
      Given 60 días con puestas y tiempo
      When una persona pulsa «Por meses» en el reparto
      Then sale una fila por cada mes con datos, con su temperatura media
      And al elegir «Horas de luz», cada fila enseña las horas de luz del mes

  Rule: La tendencia debe cambiar solo cuando la media de 14 días se aleja un huevo al día, con su fecha en el calendario

    @F08-S19
    Scenario: La puesta sube de verdad
      Given 10 gallinas que ponen 5 huevos al día durante 20 días y después 7 durante 20 días
      When una persona abre Puestas
      Then hay un escalón de 5 a 6 el séptimo día de la subida y otro de 6 a 7 el decimocuarto
      And la tendencia es «Subiendo» desde el primero

    @F08-S20
    Scenario: El ruido de cada día no hace escalones
      Given 10 gallinas que ponen 6 y 8 huevos, un día sí y otro no, durante 60 días
      When una persona abre Puestas
      Then no hay ningún escalón y la tendencia es «Estable»
      And con menos de 14 días aún no hay tendencia

    @F08-S21
    Scenario: Cambiar de sentido cuesta el doble
      Given una tendencia que acaba de subir a 7 huevos al día con 10 gallinas
      When la puesta baja a 6 durante 20 días
      Then no hay ningún escalón nuevo
      And si después baja a 5, hay un escalón de 7 a 5

    @F08-S22
    Scenario: Comprar gallinas no es una tendencia
      Given 10 gallinas que ponen 6 huevos al día durante 30 días
      When llegan otras 10 y ponen 12 entre todas durante 30 días
      Then no hay ningún escalón

    @F08-S23
    Scenario: La escalera en el móvil
      Given 60 días con puestas
      When una persona abre Puestas
      Then la tarjeta dice si la puesta sube, baja o está estable, y desde cuándo
      And cada escalón sale en verde o en rojo, con su fecha

  Rule: Las velas deben comparar la media de cada semana terminada con la de la anterior, y no dar color a un cambio pequeño

    @F08-S24
    Scenario: El color de cada vela
      Given 10 gallinas y cinco semanas con medias de 5, 6, 6,5, 4 y 5 huevos al día
      When una persona mira las velas
      Then la segunda semana es alcista, la tercera no tiene cambio claro, la cuarta es bajista y la quinta es alcista
      And cada vela empieza en la media de la semana anterior y su línea va del peor al mejor día
      And la primera semana no tiene vela

    @F08-S25
    Scenario: Lo que no cambia el color
      Given semanas de 10 gallinas con 6 huevos al día
      When llegan otras 10 gallinas y ponen 12 entre todas
      Then la vela no tiene cambio claro
      And un domingo sin recogida reparte los huevos del lunes entre los dos días
      And la semana que no ha terminado no sale

    @F08-S26
    Scenario: Cambiar entre barras y velas
      Given 60 días con puestas y tiempo
      When una persona pulsa «Velas» en «Huevos por semana»
      Then sale una vela por semana, con su temperatura media y sus horas de luz medias debajo
      And al pulsar «Barras» vuelven las barras

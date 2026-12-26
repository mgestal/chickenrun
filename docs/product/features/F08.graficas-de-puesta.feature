# Alcance del producto: [Brief](../product.brief.md#alcance)
# Código: gallinas_lib.php (tasa_por_dia, puesta_por_dia_semana), diario_lib.php (hitos_puesta) y gallinas.php. Las líneas se dibujan en js/nucleo/graficas.js.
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

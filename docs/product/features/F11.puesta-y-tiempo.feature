# Alcance del producto: [Brief](../product.brief.md#alcance)
# Código: js/nucleo/estadistica.js (cálculos), js/comun/clima.js (barras) y js/comun/dispersion.js (gráfica de puntos).
# Cambia este fichero antes que el código. Sigue vigente después de la entrega.

@F11
Feature: Relación de la puesta con el tiempo
  Como miembro de la familia
  quiero ver cada día como un punto, con la luz, la temperatura o el ITH y los huevos por gallina
  para entender qué hay detrás de cada valor R

  Rule: La puesta se debe medir en huevos por gallina, no en huevos, porque el número de gallinas cambia

    @F11-S1
    Scenario: La recta de regresión
      Given cuatro días con 10, 12, 14 y 16 horas de luz, y 0,5, 0,5, 0,7 y 0,7 huevos por gallina
      When una persona abre la gráfica de las horas de luz
      Then la recta sube 0,04 huevos por gallina por cada hora más de luz
      And pasa por 0,6 huevos por gallina a las 13 horas
      And el valor R es 0,89

    @F11-S2
    Scenario: Un factor que no cambia no tiene recta
      Given cuatro días con 12 horas de luz y puestas distintas
      When se calcula la relación
      Then no hay recta ni valor R

    @F11-S3
    Scenario: Abrir la gráfica de cada factor
      Given hay 14 días o más con puestas, gallinas y tiempo
      When una persona pulsa uno de los factores
      Then se abre una gráfica con un punto por día y la recta de regresión
      And el eje horizontal es el factor y el vertical, los huevos por gallina
      And usa los mismos días que el valor R que se ha pulsado
      And explica qué parte de la variabilidad corresponde al factor (R²) y cuál a otros motivos

# Alcance del producto: [Brief](../product.brief.md#alcance)
# Código: tiempo_remoto.php y tiempo.php (temperatura media y lluvia), js/nucleo/estadistica.js (cálculos), js/comun/clima.js (barras), js/comun/violin.js (violines) y js/comun/dispersion.js (gráfica de puntos). La lluvia del calendario, en js/comun/tiempo.js (textoLluvia).
# Cambia este fichero antes que el código. Sigue vigente después de la entrega.

@F11
Feature: Relación de la puesta con el tiempo
  Como miembro de la familia
  quiero ver cada día como un punto, con la luz, la temperatura, el ITH o la lluvia y los huevos por gallina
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

    @F11-S7
    Scenario: La fórmula de la recta
      Given cuatro días con 10, 12, 14 y 16 horas de luz, y 0,5, 0,5, 0,7 y 0,7 huevos por gallina
      When una persona abre la gráfica de las horas de luz
      Then la gráfica muestra la fórmula «Y = 0,08 + 0,04 · x»
      And si la recta baja, la fórmula lleva un signo menos delante de la pendiente

  Rule: La temperatura media debe ser la medida a lo largo del día, no la mitad entre la máxima y la mínima

    @F11-S4
    Scenario: La estación envía la media del día
      Given la estación midió ayer 14 grados de máxima, 4 de mínima y 7,5 de media
      When la estación envía el resumen de ayer
      Then la temperatura media de ayer es 7,5 grados

    @F11-S5
    Scenario: Un envío sin media sigue valiendo
      Given el equipo de la estación usa todavía el programa de envío anterior
      When envía ayer una máxima de 14 grados y una mínima de 4, sin media
      Then el día se guarda, sin temperatura media

    @F11-S6
    Scenario: Una media imposible se rechaza
      Given ayer la máxima fue de 14 grados y la mínima de 4
      When la estación envía una media de 20 grados
      Then la app no guarda el día

  Rule: La lluvia debe ser la caída en todo el día, en milímetros

    @F11-S8
    Scenario: La estación envía la lluvia del día
      Given ayer cayeron 12,4 mm de lluvia
      When la estación envía el resumen de ayer
      Then la lluvia de ayer es 12,4 mm

    @F11-S9
    Scenario: Un envío sin lluvia no es un día seco
      Given el equipo de la estación usa todavía el programa de envío anterior
      When envía el resumen de ayer sin la lluvia
      Then el día se guarda y su lluvia queda sin saber, no en 0 mm

    @F11-S10
    Scenario: Una lluvia imposible se rechaza
      When la estación envía ayer una lluvia de −1 mm
      Then la app no guarda el día

    @F11-S11
    Scenario: La lluvia en el calendario
      Given el día 10 cayeron 12,4 mm y el día 11 no llovió
      When una persona mira esos días en el calendario
      Then el día 10 muestra «🌧️ 12,4 mm»
      And el día 11 no muestra nada de lluvia

  Rule: Un día que la estación dejó a medias no debe pasar por un día completo

    @F11-S12
    Scenario: La estación se quedó sin datos a mitad del día
      Given ayer la estación solo envió 10 horas de datos
      When una persona mira el tiempo de ayer
      Then la app no usa el resumen de la estación y completa el día con Open-Meteo
      And si la estación envió 18 horas o más, la app usa la estación
      And el día de hoy usa la estación aunque lleve menos horas

  Rule: Cada día debe decir de dónde salen su temperatura y su humedad

    @F11-S13
    Scenario: El origen de las temperaturas en el calendario
      Given un día con 24 horas del sensor del gallinero, otro con 20 horas del sensor y 4 de la estación, y otro con 24 horas de la estación
      When una persona mira esos días en el calendario
      Then el primero muestra «🐔 Sensor del gallinero»
      And el segundo muestra «🐔📡 Sensor del gallinero 20 h, estación exterior 4 h»
      And el tercero muestra «📡 Estación exterior»
      And la ficha del día muestra el mismo origen

    @F11-S14
    Scenario: Un envío que no dice el origen
      Given el equipo de la estación usa todavía el programa de envío anterior
      When envía el resumen de ayer sin las horas del sensor
      Then el día se guarda y su origen es «📡 Estación del gallinero», sin decir cuál

    @F11-S15
    Scenario: Unas horas del sensor imposibles se rechazan
      When la estación envía ayer 10 horas con datos y 11 del sensor
      Then la app no guarda el día

  Rule: Los violines deben comparar la puesta de los días según la lluvia o la temperatura, sin inventar una forma con pocos días

    @F11-S16
    Scenario: Cada día va a su grupo
      Given días terminados con 0,9, 1, 10 y 10,1 mm de lluvia
      When una persona mira los violines de la lluvia
      Then el primero es «Secos», los dos siguientes «Lluvia débil» y el último «Lluvia fuerte»
      And por temperatura, una mínima de 0° es «Con helada», una máxima de 24° es «Calor» y el resto es «Templados»
      And un día sin lluvia conocida no va a ningún grupo
      And con «Al día siguiente», la puesta de cada día va al grupo del tiempo del día anterior

    @F11-S17
    Scenario: Un grupo con pocos días no tiene violín
      Given hay 59 días secos y 1 con lluvia fuerte
      When una persona abre Puestas
      Then los días secos tienen su violín, con un punto por día y la mediana
      And la lluvia fuerte enseña solo el punto de su día
      And la lluvia débil dice que no hay días

    @F11-S18
    Scenario: Elegir entre lluvia y temperatura
      Given los violines enseñan la lluvia
      When una persona elige «Temperatura» en el desplegable
      Then los grupos son «Con helada», «Templados» y «Calor»
      And la tarjeta avisa de que los días fríos son también los de menos luz

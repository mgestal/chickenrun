# Alcance del producto: [Brief](../product.brief.md#alcance)
# Código: arcade.php, juego_lib.php (ARCADE_JUEGOS, ARCADE_MEDALLAS, titulos).
# Cambia este fichero antes que el código. Sigue vigente después de la entrega.

@F03
Feature: Récords y medallas de Arcade
  Como miembro de la familia
  quiero que mis partidas de Arcade guarden récords y den medallas
  para competir con los demás

  Rule: Una partida se debe guardar solo si el juego existe y la puntuación es posible en el tiempo jugado

    @F03-S2
    Scenario: Una puntuación imposible para el tiempo jugado no se guarda
      Given la velocidad de Arcade es 100 %
      When llega una partida de «Vuela, pollito» de 200 puntos en 20 segundos
      Then la API responde «Puntuación no válida»
      And la partida no se guarda

    @F03-S3
    Scenario: Un juego que no existe no se guarda
      When llega una partida de un juego que no está en ARCADE_JUEGOS
      Then la API responde «Juego desconocido»

  Rule: La medalla de un juego debe ser de quien tiene la mejor puntuación; en empate, de quien llegó antes

    @F03-S1
    Scenario: Un récord absoluto da la medalla única del juego
      Given nadie ha jugado a «Vuela, pollito»
      When una persona termina una partida de 12 puntos en 20 segundos
      Then la partida se guarda
      And es su récord personal y el récord absoluto
      And esa persona gana la medalla «🪶 Pollito volador»

    @F03-S4
    Scenario: Si otra persona supera el récord, la medalla cambia de dueño
      Given una persona tiene la medalla de un juego con 30 puntos
      When otra persona termina una partida de 31 puntos en ese juego
      Then la medalla pasa a la segunda persona

    @F03-S5
    Scenario: En empate, la medalla se queda con quien llegó antes
      Given una persona tiene la medalla de un juego con 30 puntos
      When otra persona termina una partida de 30 puntos en ese juego
      Then la medalla sigue con la primera persona

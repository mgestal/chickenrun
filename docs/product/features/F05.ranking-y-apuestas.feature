# Alcance del producto: [Brief](../product.brief.md#alcance)
# Código: juego_lib.php (juego_diario, puntos_adivina, adivina_resueltas, guardar_apuesta, semana_objetivo).
# Cambia este fichero antes que el código. Sigue vigente después de la entrega.

@F05
Feature: Ranking y puntos de las apuestas
  Como miembro de la familia
  quiero que mis recogidas y mis aciertos cuenten
  para competir con los demás

  Rule: Una recogida debe contar en el ranking solo si tiene autor

    @F05-S1
    Scenario: Una recogida sin autor suma al stock, pero no al ranking
      Given una recogida de 5 huevos sin autor y otra de 3 huevos de Leo, el mismo día
      When una persona abre el ranking de esa semana
      Then Leo tiene 3 huevos
      And los 5 huevos sin autor no salen en el ranking

  Rule: El resumen del mes debe mostrar a todos los participantes, no solo el podio

    @F05-S3
    Scenario: Quien no ha recogido también sale
      Given un mes en el que Leo recogió 3 huevos un día y 2 otro, y Ana ninguno
      When una persona abre el resumen de ese mes
      Then Leo es el primero, con 5 huevos en 2 días
      And Ana sale sin puesto, con 0 huevos

  Rule: Los puntos de una apuesta se deben calcular al leer, con las reglas actuales de Ajustes

    @F05-S2
    Scenario: Un cambio de puntos afecta a las apuestas ya resueltas
      Given Leo acertó una apuesta cuando un acierto exacto daba 3 puntos
      When el administrador cambia el acierto exacto a 5 puntos
      Then esa apuesta de Leo vale 5 puntos

  Rule: Una apuesta se debe poder cambiar hasta las 23:59 del día anterior al primer día por el que se apuesta

    @F05-S4
    Scenario: Cambiar la apuesta de mañana
      Given Leo ha apostado 4 huevos para mañana
      When Leo cambia su apuesta a 24
      Then la apuesta de Leo para mañana es de 24 huevos
      And sigue siendo una sola apuesta

    @F05-S5
    Scenario: El mismo día ya no se cambia
      Given Leo apostó ayer 4 huevos para hoy
      When Leo intenta cambiar su apuesta a 24
      Then la app no lo permite
      And la apuesta de Leo sigue siendo de 4 huevos

    @F05-S6
    Scenario: El mismo día se puede apostar por primera vez
      Given Leo no ha apostado para hoy, las apuestas de hoy siguen abiertas y no hay recogidas de hoy
      When Leo apuesta 5 huevos para hoy
      Then la apuesta de Leo para hoy es de 5 huevos

    @F05-S7
    Scenario: La apuesta de la semana se cambia hasta el domingo a las 23:59
      Given Leo apostó el sábado 4 huevos para la semana que empieza el lunes
      When Leo la cambia a 24 el domingo a las 23:59
      Then la apuesta de Leo para esa semana es de 24 huevos
      And el lunes a las 00:00 ya no se puede cambiar

    @F05-S8
    Scenario: Una pantalla antigua no cambia la apuesta de otro día
      Given Leo ha apostado 4 huevos para mañana y tiene abierta la pantalla de ayer
      When Leo envía desde esa pantalla una apuesta de 24 huevos
      Then la app no lo permite
      And la apuesta de Leo para mañana sigue siendo de 4 huevos

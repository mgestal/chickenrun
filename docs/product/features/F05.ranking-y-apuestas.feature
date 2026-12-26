# Alcance del producto: [Brief](../product.brief.md#alcance)
# Código: juego_lib.php (juego_diario, puntos_adivina, adivina_resueltas).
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

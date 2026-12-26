# Alcance del producto: [Brief](../product.brief.md#alcance)
# Código: diario_lib.php (diario_dias), informes.php (tipo=calendario) y js/pantallas/calendario.js (la ventanita del día).
# Cambia este fichero antes que el código. Sigue vigente después de la entrega.

@F10
Feature: Notas del diario en el calendario
  Como administrador
  quiero leer las notas de un día al pasar el ratón por el calendario
  para saber qué pasó sin abrir el diario

  Rule: El calendario debe traer el texto de lo apuntado cada día, solo para los administradores

    @F10-S1
    Scenario: Un día con dos notas y una limpieza
      Given Ana apuntó hoy en el diario «Una gallina clueca» y «Empieza la muda»
      And Leo limpió hoy el gallinero
      When Ana abre el calendario
      Then hoy trae la limpieza y las dos notas
      And ayer no trae nada

    @F10-S2
    Scenario: Quien no es administrador no recibe las notas
      Given Ana apuntó hoy una nota en el diario
      When Leo abre el calendario
      Then ningún día trae notas

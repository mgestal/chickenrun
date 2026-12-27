# Alcance del producto: [Brief](../product.brief.md#alcance)
# Código: notas.php y js/pantallas/notas.js, dentro de Calendario (js/app.js).
# Cambia este fichero antes que el código. Sigue vigente después de la entrega.

@F20
Feature: Notas del gallinero
  Como administrador
  quiero guardar notas sin fecha, como la mezcla del pienso o cómo germinar semillas
  para tenerlas a mano cuando hagan falta

  Rule: Una nota debe tener título y texto, con sus líneas

    @F20-S1
    Scenario: Guardar una nota
      When Ana guarda la nota «Mezcla de pienso» con un texto de tres líneas
      Then sale en Notas con su título y las tres líneas

    @F20-S2
    Scenario: Corregir una nota
      Given las notas «Mezcla de pienso» y «Germinar semillas», en ese orden de creación
      When Ana corrige «Mezcla de pienso»
      Then pasa a ser la primera, porque es la última que ha cambiado

    @F20-S3
    Scenario: Una nota sin título o sin texto
      When Ana guarda una nota sin título, o sin texto
      Then la app no la guarda

  Rule: Todos deben ver las notas, pero solo los administradores las cambian

    @F20-S4
    Scenario: Un usuario que no es administrador
      Given la nota «Mezcla de pienso»
      When Leo abre Calendario → Notas
      Then la puede leer
      But no puede añadir, corregir ni borrar notas

    @F20-S5
    Scenario: Notas dentro de Calendario
      When Ana pulsa «Notas» en Calendario y guarda «Germinar semillas»
      Then la ve en la lista, abierta, y al pulsar el título se pliega
      When la borra
      Then ya no sale

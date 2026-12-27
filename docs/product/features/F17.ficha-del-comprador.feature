# Alcance del producto: [Brief](../product.brief.md#alcance)
# Código: compradores_lib.php, compradores.php (?ficha=ID, nota) y js/comun/comprador.js.
# Cambia este fichero antes que el código. Sigue vigente después de la entrega.

@F17
Feature: Ficha del comprador
  Como administrador
  quiero ver en un solo sitio todo lo de un comprador
  para saber cuánto se lleva y preparar su próxima entrega

  Rule: La ficha debe reunir sus entregas, encargos, enlaces y notas

    @F17-S1
    Scenario: Resumen de un comprador
      Given Carmen se llevó 12 huevos hace 20 días, 12 hace 10 días y 6 de regalo hoy
      And tiene un encargo pendiente de 12 y un enlace en vigor
      When Ana abre su ficha
      Then ve 3 entregas, 30 huevos, 6 de ellos gratis, y una entrega cada 10 días
      And ve el encargo pendiente y el enlace con su último día
      And no ve nada de otros compradores
      And la ficha cabe a lo ancho en el móvil y en el ordenador

    @F17-S2
    Scenario: Cantidad habitual
      Given las últimas entregas de Carmen fueron de 12, 6, 12 y 18 huevos
      When Ana abre su ficha
      Then su cantidad habitual son 12 huevos
      And con dos cantidades repetidas las mismas veces, vale la más reciente
      And solo cuentan las 6 últimas entregas

    @F17-S3
    Scenario: Notas del comprador
      When Ana escribe «Prefiere los sábados» en las notas de Carmen
      Then la nota sale en su ficha
      And cambiar solo su precio no borra la nota
      And la nota no sale en la página pública del enlace

    @F17-S4
    Scenario: Solo para administradores
      When Leo pide la ficha de Carmen
      Then la app no lo permite

    @F17-S5
    Scenario: Un comprador que no existe
      When Ana pide la ficha de un comprador borrado, o la de los descartes
      Then la app dice que no existe

  Rule: Desde la ficha se debe poder apuntar su próxima entrega

    @F17-S6
    Scenario: Venta y encargo ya rellenados
      Given la cantidad habitual de Carmen son 12 huevos
      When Ana abre su ficha desde «Por comprador» en Salidas y pulsa «+ Venta» o «+ Encargo»
      Then el formulario trae a Carmen y 12 huevos
      And al guardar, la ficha se actualiza

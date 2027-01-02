# Alcance del producto: [Brief](../product.brief.md#alcance)
# Código: sacos_lib.php (coste_segun_consumo, costes_periodo, coste_acumulado), stock_lib.php (precio_medio_venta, ingresos_ideales), super_lib.php, informes.php?tipo=balance|acumulado y las tarjetas de Informes. El semáforo: salud_financiera() de sacos_lib.php y js/comun/salud.js. Por meses y semanas: resultados_periodos() y js/comun/resultados.js.
# Cambia este fichero antes que el código. Sigue vigente después de la entrega.

@F02
Feature: Coste de los huevos propios por docena
  Como administrador
  quiero ver cuánto cuesta cada docena propia con los gastos repartidos por consumo
  para decidir el precio de venta y saber si el gallinero sale a cuenta

  @F02-S5
  Scenario: Las explicaciones están plegadas
    Given el administrador no ha abierto antes las explicaciones
    When abre Informes
    Then las fórmulas de las tarjetas y la lista de explicaciones no se ven
    And al pulsar «Ver explicaciones» se ven, y la app lo recuerda

  @F02-S27
  Scenario: El coste de lo que no se vende no se llama autoconsumo
    Given un periodo con huevos propios de autoconsumo, regalados o en stock
    When el administrador abre Informes
    Then la tarjeta que reparte el coste entre todos ellos se llama «Coste de no vendido»
    And debajo, «Solo autoconsumo» cuenta solo los de autoconsumo

  Rule: El precio de un saco se debe repartir por igual entre los días que dura

    @F02-S1
    Scenario: Costes de producción con un saco repartido por días
      Given la categoría Pienso tiene una duración por saco de 30 días y no hay sacos terminados
      And un saco de pienso de 30 € abierto el 1 de diciembre
      And no hay otros gastos
      And las gallinas ponen 120 huevos del 1 al 10 de diciembre
      When el administrador abre Informes del 1 al 10 de diciembre
      Then el coste según consumo es 10 €
      And «Costes producción» es 1,00 € por docena

  Rule: El coste por docena debe ser el coste según consumo entre las docenas propias puestas

    @F02-S2
    Scenario: Los huevos recibidos no cuentan en el denominador
      Given en el periodo hay 120 huevos propios puestos y 60 huevos recibidos
      And el coste según consumo es 10 €
      When el administrador abre Informes del periodo
      Then «Costes producción» es 1,00 € por docena

    @F02-S3
    Scenario: Sin puestas no hay coste por docena
      Given en el periodo no hay huevos puestos
      When el administrador abre Informes del periodo
      Then «Costes producción» muestra «—»

  Rule: El inmovilizado se debe amortizar por igual entre los días de su vida útil

    @F02-S4
    Scenario: El interruptor «Sin amortización» quita el inmovilizado
      Given un comedero de 365 € con 1 año de vida útil, comprado el 1 de diciembre
      And las gallinas ponen 120 huevos del 1 al 10 de diciembre y no hay otros gastos
      When el administrador activa «Sin amortización»
      Then «Costes producción» es 0,00 € por docena
      And sin el interruptor es 1,00 € por docena

    @F02-S6
    Scenario: El balance sin amortización quita el inmovilizado
      Given un comedero de 365 € con 1 año de vida útil, comprado el 1 de diciembre
      And no hay otros gastos ni ingresos del 1 al 10 de diciembre
      When el administrador activa «Sin amortización» en la tarjeta Balance
      Then el balance según consumo es 0,00 €
      And la caja es 0,00 €
      And sin el interruptor son − 10,00 € y − 365,00 €

    @F02-S10
    Scenario: El acumulado del año sin amortización quita el inmovilizado del coste
      Given un comedero que se amortiza a 1 € al día, comprado hoy, y un medicamento de 5 €
      When el administrador activa «Sin amortización» en «Acumulado del año»
      Then el coste acumulado hasta hoy es 5 €
      And sin el interruptor es 6 €

  Rule: Los ingresos si se vendiera todo deben ser los huevos del año al precio medio de lo vendido ese año

    @F02-S7
    Scenario: Los regalos y el autoconsumo no cambian el precio medio
      Given las gallinas ponen 48 huevos y no hay huevos recibidos
      And se venden 12 huevos por 3 €, se regalan 12 y la familia come 6
      When el administrador abre «Acumulado del año»
      Then los ingresos son 3 € y, si se vendiera todo, serían 12 €

    @F02-S8
    Scenario: «Solo huevos propios» decide qué huevos y qué ventas cuentan
      Given las gallinas ponen 24 huevos y se reciben 24
      And se venden 12 huevos propios por 4 € y 12 recibidos por 2 €
      When el administrador abre «Acumulado del año»
      Then si se vendiera todo, los ingresos serían 12 €
      And con «Solo huevos propios» serían 8 €

    @F02-S9
    Scenario: Sin ventas no hay precio medio
      Given las gallinas ponen 48 huevos y este año no hay ventas
      When el administrador abre «Acumulado del año»
      Then el bloque «Si se vendieran todos los huevos» y su línea en la gráfica no se muestran

    @F02-S17
    Scenario: El equilibrio se explica en dos bloques
      Given este año los ingresos no cubren el coste y hay ventas
      When el administrador abre «Acumulado del año»
      Then «Con las ventas reales» dice cuánto falta hasta hoy y cuándo se cubriría al ritmo de los últimos 30 días
      And «Si se vendieran todos los huevos» dice lo mismo como si se hubieran vendido todos los huevos del año al precio medio
      And si a ese ritmo entra menos de lo que se gasta, el bloque dice que no se alcanza

    @F02-S26
    Scenario: El acumulado empieza con los últimos 365 días
      Given hubo ventas hace 364 días y también hace 365
      When el administrador abre «Acumulado del año»
      Then entre las flechas dice «Últimos 365 días», y no se puede avanzar más
      And cuenta la venta de hace 364 días y no la de hace 365
      And con ‹ pasa a este año, desde el 1 de enero, y después a los anteriores

  Rule: El ahorro frente al supermercado debe ser lo que costaría comprar los huevos propios comidos en casa menos su coste, visto de dos maneras: lo que costó producirlos y lo que costó todo el gallinero menos las ventas

    @F02-S11
    Scenario: Ahorro contando solo el coste de producción
      Given los camperos cuestan 3,00 € por docena y la talla M el 80 %
      And las gallinas ponen 60 huevos y el coste según consumo es 5 €
      And la familia come 24 huevos propios, regala 12 y vende 12 por 4 €
      When el administrador abre Informes del periodo
      Then producir los huevos comidos costó 2 €, sin contar lo ingresado por las ventas
      And el ahorro es 4,00 € frente a los camperos y 2,80 € frente a la talla M
      And contando también los regalados, 6,00 € y 4,20 €

    @F02-S14
    Scenario: Ahorro contando los gastos y las ventas de todo el gallinero
      Given los camperos cuestan 3,00 € por docena y la talla M el 80 %
      And las gallinas ponen 60 huevos y el coste según consumo es 5 €
      And la familia come 24 huevos propios, regala 12 y vende 12 por 4 €
      When el administrador abre Informes del periodo
      Then el gallinero costó 1 €
      And el ahorro es 5,00 € frente a los camperos y 3,80 € frente a la talla M
      And contando también los regalados, 8,00 € y 6,20 €

    @F02-S12
    Scenario: Los huevos recibidos no cuentan como ahorro
      Given la familia come 12 huevos propios y 12 recibidos
      When el administrador abre Informes del periodo
      Then solo se comparan 12 huevos con el supermercado
      And la tarjeta dice que la familia comió 24: 12 propios y 12 recibidos, que no cuentan

    @F02-S13
    Scenario: Un precio nuevo no cambia lo comido antes
      Given los camperos costaban 3,00 € por docena y desde hoy cuestan 4,00 €
      And la familia comió 12 huevos ayer y come 12 hoy
      When el administrador abre Informes de los dos días
      Then comprarlos habría costado 7,00 €

  Rule: El aviso de pienso debe contar lo que queda del saco abierto y los sacos sin abrir, al ritmo de los terminados

    @F02-S15
    Scenario: Queda poco pienso y no hay reserva
      Given el saco de pienso abierto se acabará dentro de 6 días
      When el administrador abre Inicio
      Then la app avisa de que queda pienso para unos 6 días

    @F02-S16
    Scenario: Con un saco sin abrir no hay aviso
      Given el saco de pienso abierto se acabará dentro de 6 días y hay otro igual sin abrir de 10 días
      When el administrador abre Inicio
      Then queda pienso para unos 16 días y la app no avisa

  Rule: El semáforo debe ser verde si se ganan más de 4 €, rojo si se pierden más de 4 € y ámbar entre medias, con los gastos según consumo y sin el inmovilizado

    @F02-S18
    Scenario: El mes en curso, frente a los mismos días del anterior
      Given es 10 de diciembre y este mes se ha vendido por 9 €, con 5 € de gastos y un comedero nuevo
      And del 1 al 10 de noviembre se ganaron 7 €, y el 20 de noviembre se gastaron 50 €
      When el administrador abre Informes
      Then el semáforo del mes está en ámbar, con 4 € de beneficio
      And dice que son 3 € menos que del 1 al 10 de noviembre
      And el de los últimos 30 días está en rojo, con 46 € de pérdida y sin comparación, porque faltan datos

    @F02-S19
    Scenario: Un saco cuenta por lo consumido
      Given un saco de pienso de 30 € que dura 30 días, abierto el 1 de diciembre, y 20 € de ventas ese mes
      When el administrador abre Informes el 10 de diciembre
      Then el semáforo del mes está en verde, con 10 € de beneficio

    @F02-S20
    Scenario: El semáforo no depende de las fechas elegidas
      Given el administrador elige otro periodo en Informes
      When mira el semáforo
      Then sigue enseñando lo mismo, con su color escrito también en palabras

    @F02-S22
    Scenario: El semáforo del mes sale desde el día 5
      Given es día 4
      When el administrador abre Informes
      Then solo ve el semáforo de los últimos 30 días, y que el del mes sale a partir del día 5
      And el día 5 ve los dos

  Rule: El margen neto por huevo debe ser lo cobrado por los huevos propios menos el coste, entre los huevos propios puestos

    @F02-S21
    Scenario: El margen por huevo, junto al de la docena
      Given en el periodo hay huevos puestos
      When el administrador abre Informes
      Then la tarjeta de beneficio o pérdida por docena dice también el margen neto por huevo, en céntimos
      And lo cobrado por los huevos recibidos no cuenta

  Rule: Los ingresos y el beneficio de cada mes y cada semana deben salir con las cuentas del semáforo

    @F02-S23
    Scenario: El beneficio de cada mes
      Given la primera recogida fue el 9 de noviembre y es 10 de diciembre
      And en noviembre se cobraron 10 € y se gastaron 53 €, y en diciembre se han cobrado 9 € y gastado 5 €, más un comedero
      When el administrador mira los meses
      Then noviembre tiene 43 € de pérdida y diciembre, aún en curso, 4 € de beneficio
      And octubre no sale, porque aún no había recogidas

    @F02-S24
    Scenario: El beneficio de cada semana
      Given la primera recogida fue el lunes 9 de noviembre y es jueves 10 de diciembre
      When el administrador mira las semanas
      Then salen 5, de lunes a domingo, y la última llega hasta hoy
      And suman lo mismo que los meses desde la primera recogida
      And nunca salen más de 12

    @F02-S25
    Scenario: Cambiar entre meses y semanas
      Given el administrador abre Informes
      When pulsa «Por semanas» en «Ingresos y beneficio»
      Then ve lo cobrado, lo gastado y el beneficio de cada semana
      And no cambia al elegir otras fechas

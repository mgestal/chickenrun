# Alcance del producto: [Brief](../product.brief.md#alcance)
# Código: huevera_lib.php, enlaces.php (administradores), huevera.php (público), huevera.html, js/huevera.js, js/comun/cartones.js (dibujo), js/comun/enlace.js, js/comun/etiqueta.js (etiqueta para imprimir) y js/nucleo/qr.js (código QR).
# Cambia este fichero antes que el código. Sigue vigente después de la entrega.

@F14
Feature: Enlace de la huevera
  Como administrador
  quiero mandar un enlace con los huevos de una venta
  para que quien los recibe sepa cuáles son los más antiguos y dónde están

  Rule: El enlace debe mostrar los huevos sin decir de dónde vienen, y del comprador solo su nombre de pila

    @F14-S1
    Scenario: Una venta con huevos propios y recibidos
      Given una venta de hoy con 2 huevos puestos hace 9 días, 2 recibidos hace 9 días y 2 puestos hace 4
      When alguien sin usuario abre el enlace de la venta
      Then ve 4 huevos en casa desde hace 9 días y 2 desde hace 4, entregados hoy
      And no ve si son propios o recibidos, ni los apellidos del comprador, ni el precio

    @F14-S2
    Scenario: Un enlace que no existe
      When alguien abre un enlace con un código inventado
      Then la página dice que el enlace no existe, ha caducado o se ha anulado

    @F14-S3
    Scenario: Solo los administradores crean enlaces
      When Leo intenta crear el enlace de una venta
      Then la app no lo permite

    @F14-S4
    Scenario: Anular un enlace
      Given una venta con enlace
      When Ana anula el enlace
      Then el enlace deja de funcionar
      And si crea otro, el código es distinto

  Rule: Los enlaces deben anularse solos al acabar su vigencia, que fijan los administradores

    @F14-S19
    Scenario: Vigencia de 3 semanas
      Given la vigencia es de 21 días, la que trae la app
      And un enlace creado hace 21 días y otro creado hace 22
      When alguien abre los dos
      Then el primero funciona y es su último día, y la página lo dice
      And el segundo ya no existe, y si Ana crea otro para la misma venta el código es distinto

    @F14-S20
    Scenario: Cambiar la vigencia
      Given un enlace creado hace 10 días
      When Ana pone una vigencia de 30 días
      Then el enlace caduca dentro de 20 días
      And con 0 días los enlaces no caducan y la página no pone ninguna fecha
      And con 7 días el enlace se anula
      And Leo no puede cambiar la vigencia

  Rule: Los administradores deben poder anular a la vez los enlaces de un comprador, o todos

    @F14-S21
    Scenario: Anular los enlaces de un comprador
      Given Carmen tiene 2 enlaces y la vecina 1
      When Ana anula los de Carmen
      Then los 2 de Carmen dejan de funcionar y el de la vecina sigue
      And las ventas no cambian
      And Leo no puede anularlos

    @F14-S22
    Scenario: Anular los enlaces de todos los compradores
      Given Carmen tiene 2 enlaces y la vecina 1
      When Ana elige «Todos los compradores» y los anula
      Then no queda ningún enlace

    @F14-S23
    Scenario: Confirmar antes de anular
      Given un enlace creado hace 10 días
      When Ana pone una vigencia de 7 días, o pulsa anular los de un comprador
      Then la app dice cuántos enlaces se anulan y pide confirmación
      And el desplegable solo tiene los compradores con enlaces y «Todos los compradores»

  Rule: La página debe dar las gracias al comprador por su nombre de pila

    @F14-S17
    Scenario: El nombre del saludo
      Given compradores llamados «Carmen Pérez», «María José Pérez», «Ana de la Torre», «Tía Carmen», «Vecina del 3» y «Bar La Plaza»
      When cada uno abre su enlace
      Then lee gracias a «Carmen», «María José», «Ana», «Tía Carmen», «Vecina del 3» y «Bar La Plaza»
      And el apellido no se envía a la página
      And el administrador ve el saludo en la ventana del enlace antes de crearlo

  Rule: Los huevos del enlace deben quedar fijos, salvo que se corrija la propia venta

    @F14-S5
    Scenario: Una recogida corregida después
      Given una venta con enlace
      When Ana corrige una recogida anterior a la venta
      Then el enlace muestra los mismos huevos

    @F14-S6
    Scenario: Cambia la cantidad de la venta
      Given una venta de 6 huevos con enlace
      When Ana la corrige a 4 huevos
      Then el mismo enlace muestra 4 huevos

    @F14-S7
    Scenario: Una venta borrada
      Given una venta con enlace
      When Ana borra la venta
      Then el enlace deja de funcionar

  Rule: Solo deben tener enlace las ventas y los regalos con todos sus huevos identificados

    @F14-S8
    Scenario: Faltan huevos por apuntar
      Given una venta de 12 huevos cuando en la app solo había 6
      When Ana intenta crear su enlace
      Then la app no lo crea y dice que faltan huevos por apuntar

    @F14-S9
    Scenario: El autoconsumo no tiene enlace
      Given la familia comió 2 huevos
      When Ana intenta crear su enlace
      Then la app no lo permite

    @F14-S14
    Scenario: Abrir el enlace desde el listado de Salidas
      Given el listado de Salidas muestra una venta, un regalo y un autoconsumo
      When Ana pulsa «Enlace» en la venta
      Then se abre la ventana del enlace, no la de editar la venta
      And el regalo también tiene el botón y el autoconsumo no

  Rule: Los administradores deben poder ver la huevera tal como se entregó, sin crear el enlace

    @F14-S15
    Scenario: La huevera de una venta de hace días
      Given una venta de hace 3 días con 2 huevos que entonces llevaban 6 días en casa y 2 que llevaban 1
      When Ana pide ver la huevera entregada
      Then recibe los huevos por día y la fecha de la venta
      And la venta sigue sin enlace
      And Leo no puede verla

    @F14-S16
    Scenario: Los días que tenían al entregarlos
      Given una venta de hace 3 días, con enlace o sin él
      When Ana pulsa «Ver huevera entregada» en la ventana del enlace
      Then cada huevo sale con los días y la frescura que tenía el día de la venta, no los de hoy

  Rule: El código QR debe abrir el mismo enlace y crearse sin enviarlo a ningún servicio externo

    @F14-S12
    Scenario: Un código QR correcto
      Given textos de 15, 106 y 213 letras
      When la app crea sus códigos QR
      Then son iguales que los de un programa de referencia

    @F14-S13
    Scenario: El QR de una venta
      Given una venta con enlace
      When Ana abre la ventana del enlace
      Then ve su código QR, que lleva a la misma página, y lo puede descargar como imagen

  Rule: La etiqueta para la huevera debe llevar el QR, la fecha de entrega y el número de huevos

    @F14-S25
    Scenario: Imprimir la etiqueta de una venta
      Given una venta de 18 huevos con enlace
      When Ana pulsa «Etiqueta» en la ventana del enlace
      Then ve la etiqueta con el QR, el saludo, los 18 huevos, la fecha de entrega y hasta cuándo funciona el enlace
      And la app propone 2 copias, una por huevera, y se puede cambiar
      And la puede imprimir o descargar como imagen

  Rule: Los huevos se deben colocar del más antiguo al más reciente, por columnas

    @F14-S10
    Scenario: Una docena en la huevera
      Given una venta de 12 huevos
      When alguien abre su enlace
      Then el más antiguo está arriba a la izquierda, el segundo debajo de él y el tercero arriba en la columna siguiente
      And el más reciente está abajo a la derecha

    @F14-S11
    Scenario: Frescura de cada huevo
      Given una venta con un huevo que hoy lleva 5 días en casa y otro que lleva 12
      When alguien abre su enlace
      Then el primero sale como extrafresco y el segundo como fresco
      And cada huevo lleva solo su número de días, sin fecha
      And la etiqueta del más antiguo va en la misma línea que sus días

    @F14-S24
    Scenario: Cuándo se entregaron
      Given una venta entregada hace 3 días, otra ayer y otra hoy
      When alguien abre sus enlaces
      Then junto a la fecha de entrega lee «hace 3 días», «ayer» y «hoy»

    @F14-S18
    Scenario: Qué significa cada etiqueta
      When alguien abre un enlace, o Ana ve la huevera entregada
      Then ve los días de cada etiqueta: 0-2, 3-9, 10-21, 22-28 y más de 28
      And puede leer de qué norma salen los límites de 9, 21 y 28 días

  Rule: Si la entrega lleva más de una huevera, cada una debe tener su número en un recuadro

    @F14-S26
    Scenario: Una venta de 18 huevos
      Given una venta de 18 huevos y otra de 12, con enlace
      When alguien abre los dos enlaces
      Then en el de 18 las hueveras llevan un recuadro con el 1 y con el 2, y la 1 tiene los más antiguos
      And en el de 12 no hay número
      And la ventana del enlace recuerda escribir su número en cada huevera al entregarlas

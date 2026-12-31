# Alcance del producto: [Brief](../product.brief.md#alcance)
# Código: js/nucleo/util.js (urlMapa), js/pantallas/ajustes.js (enlaceMapa) y js/pantallas/calendario.js.
# Cambia este fichero antes que el código. Sigue vigente después de la entrega.

@F24
Feature: El gallinero en el mapa
  Como persona de la familia
  quiero abrir en Google Maps el punto donde está el gallinero
  para comprobar que está bien puesto o para llegar hasta él

  Rule: La app debe enlazar al mapa y no incrustarlo: las coordenadas solo salen de la app al pulsar

    @F24-S1
    Scenario: Comprobar la ubicación en Ajustes
      Given la ubicación guardada es 40,4168 y -3,7038
      When Ana abre Ajustes → Gallinero
      Then «Ver en el mapa» abre Google Maps en ese punto, en otra pestaña
      And si cambia la latitud a 41,5, el enlace lleva al punto nuevo antes de guardar
      And si las casillas están vacías o no son válidas, no hay enlace

    @F24-S2
    Scenario: Ver el mapa desde el calendario
      Given la ubicación del gallinero está guardada
      When Leo, que no es administrador, abre el calendario
      Then ve «Ver el gallinero en el mapa»

# Alcance del producto: [Brief](../product.brief.md#alcance)
# Código: gallinas_lib.php (records_puesta) e informes.php (tipo=records). La ventana está en js/comun/records.js.
# Cambia este fichero antes que el código. Sigue vigente después de la entrega.

@F09
Feature: Récords de puesta
  Como miembro de la familia
  quiero ver el mejor día, la mejor semana, el mejor mes y el mejor año
  para saber cuándo han puesto más las gallinas

  Rule: Los récords deben contar todas las recogidas, de cualquier fecha y con o sin autor

    @F09-S1
    Scenario: Mejor día, semana, mes y año
      Given 5 huevos el 30 y 4 el 31 de diciembre de 2024, y 6 huevos el 1 y 2 el 6 de enero de 2025
      When Leo abre los récords
      Then el mejor día es el 1 de enero de 2025, con 6 huevos
      And la mejor semana es la del 30 de diciembre de 2024, con 15 huevos
      And el mejor mes es diciembre de 2024, con 9 huevos
      And el mejor año es 2024, con 9 huevos

    @F09-S2
    Scenario: Un récord repetido
      Given 6 huevos el 1 de enero y otros 6 el 3 de enero de 2025
      When Leo abre los récords
      Then el mejor día es el último, el 3 de enero de 2025, y se ha repetido 1 vez
      And lo mismo vale para la semana, el mes, el año, los 7 días por gallina y la racha

  Rule: La racha debe contar días seguidos con huevos

    @F09-S3
    Scenario: Un día sin huevos corta la racha
      Given hay huevos del 1 al 3 y del 5 al 6 de enero de 2025
      When Leo abre los récords
      Then la mejor racha es de 3 días, del 1 al 3 de enero

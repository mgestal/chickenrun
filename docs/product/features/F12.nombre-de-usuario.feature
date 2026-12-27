# Alcance del producto: [Brief](../product.brief.md#alcance)
# Código: auth.php (accion=nombre), comun.php (leer_nombre_usuario) y js/pantallas/ajustes.js (ventana Perfil).
# Cambia este fichero antes que el código. Sigue vigente después de la entrega.

@F12
Feature: Cambiar el nombre propio
  Como miembro de la familia
  quiero cambiar mi nombre en el perfil
  para no tener que pedírselo a un administrador

  Rule: Cada persona puede cambiar su nombre, que es también con el que entra en la app

    @F12-S1
    Scenario: Leo cambia su nombre
      Given Leo tiene 3 huevos apuntados
      When Leo cambia su nombre a «Leonardo»
      Then entra con «Leonardo» y su contraseña de siempre, y ya no con «Leo»
      And sus 3 huevos salen a nombre de «Leonardo»

    @F12-S2
    Scenario: Un nombre que ya existe
      Given hay otra persona que se llama Ana
      When Leo intenta llamarse «ana»
      Then la app no lo permite
      And Leo conserva su nombre

    @F12-S3
    Scenario: Un nombre vacío
      When Leo intenta guardar un nombre con solo espacios
      Then la app no lo permite

    @F12-S4
    Scenario: Un administrador que ha entrado como otra persona
      Given Ana ha entrado como Leo
      When Ana intenta cambiar el nombre en el perfil
      Then la app no lo permite
      And Ana puede cambiar el nombre de Leo en Administración

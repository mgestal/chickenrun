# Alcance del producto: [Brief](../product.brief.md#alcance)
# Código: tareas_lib.php (tareas_estado, tarea_proxima), tareas.php y diario_lib.php.
# Cambia este fichero antes que el código. Sigue vigente después de la entrega.

@F06
Feature: Tareas periódicas del gallinero
  Como miembro de la familia
  quiero que la app diga qué tarea toca
  para que a las gallinas no les falte agua, comida ni limpieza

  Rule: Una tarea debe tocar cuando pasa su periodo desde la última vez, o si nunca se ha hecho

    @F06-S1
    Scenario: El agua toca a los 2 días
      Given Leo revisó el agua hace 2 días y la comida hace 2 días
      When una persona abre Inicio
      Then toca revisar el agua
      And la comida toca dentro de 3 días

    @F06-S2
    Scenario: Un periodo a cero quita la tarea
      Given el administrador pone a 0 los días de la comida
      When una persona abre Inicio
      Then la tarea de la comida no sale

    @F06-S5
    Scenario: La revisión de stock toca cada mes, solo para los administradores
      Given la última revisión de stock fue hace más de un mes, o nunca se ha hecho
      When Ana abre Inicio
      Then toca revisar el stock, y su botón abre la ventana para contar los huevos
      And al guardar la revisión, la tarea queda al día
      And Leo no ve esa tarea
      And no se puede marcar como hecha sin contar

  Rule: De las tareas de todos, solo la limpieza se debe apuntar en el diario

    @F06-S3
    Scenario: La limpieza sale en el diario y el agua no
      Given Leo apunta hoy la limpieza con la nota «paja nueva» y revisa el agua
      When el administrador abre el diario
      Then el diario tiene una entrada de limpieza con esa nota y ninguna del agua

  Rule: Una persona debe poder corregir solo lo que ha apuntado ella, salvo los administradores

    @F06-S4
    Scenario: Leo no puede deshacer lo que apuntó Ana
      Given Ana ha apuntado que ha revisado el agua
      When Leo intenta deshacerlo
      Then la API responde con el código 403

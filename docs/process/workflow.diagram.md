# Chicken Run — Flujo de trabajo

> Cómo pasa un cambio de la idea a la publicación.

Ver el [Playbook](process.playbook.md).

## Documentos del cambio

```mermaid
flowchart TD
  A[Cambio nuevo] --> B{¿Altera un Escenario<br>o una restricción B?}
  B -- No --> C[Sin Spec]
  B -- Hay que acordarlo antes --> D[Spec primero:<br>Spec temporal]
  B -- Sí --> E[Spec anclada:<br>petición y Features actualizadas]
  C --> F[Implementar]
  D --> F
  E --> F
```

## Implementar y verificar

```mermaid
flowchart TD
  F[Implementar en app/] --> V[Comando de verificación<br>y prueba en la copia aislada]
  V --> P{¿Pasa?}
  P -- No --> F
  P -- Sí --> R[Revisión del propietario]
  R -- Cambios --> F
  R -- Aprobado --> L[Subir versión N, commit, push<br>y subir ficheros al hosting]
```

## Cerrar el cambio

- El log diario registra la verificación.
- El changelog tiene la versión y la fecha.
- Las notas de sesión tienen el cambio en LAST y la acción siguiente en NEXT.
- El ISSUELOG ya no tiene el problema arreglado.

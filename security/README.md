# Evidencia de Modelado de Amenazas (STRIDE) — `opencitaseg`

Esta carpeta contiene la evidencia de aplicación de la metodología **STRIDE** sobre el
plugin `opencitaseg`, en el marco del control **A.8.25 (Ciclo de vida de desarrollo
seguro)** del SGSI de OPENSA.

El modelado se realiza en la fase de diseño / revisión de cambios significativos y se
versiona junto al código, de modo que el análisis de amenazas quede trazable respecto
del estado real del plugin.

## Contenido

| Archivo | Descripción |
| --- | --- |
| `stride/opencitaseg-modelado-stride.md` | Documento principal del análisis: alcance y contexto de confianza, elementos del DFD y límites de confianza, matriz STRIDE × componente (Anexo 1), fichas de amenaza (Anexo 3) y checklist de auditoría (Anexo 2). |
| `stride/opencitaseg-threat-model.json` | Modelo editable de OWASP Threat Dragon (v2.6.2). Es la **fuente** del diagrama; se abre y edita con Threat Dragon. |
| `stride/opencitaseg-dfd.png` | Exportación del Diagrama de Flujo de Datos (DFD) con sus límites de confianza. Se **deriva** del `.json`; no se edita a mano. |

## Cómo abrir / editar el modelo

1. Instalar **OWASP Threat Dragon 2.6.2** (versión de escritorio) desde el sitio oficial del proyecto OWASP.
2. Abrir `stride/opencitaseg-threat-model.json` (*Open Existing Threat Model*).
3. Editar el diagrama y/o las amenazas según corresponda.
4. Al terminar: re-exportar el PNG a `stride/opencitaseg-dfd.png` y, si cambió el análisis, actualizar `stride/opencitaseg-modelado-stride.md` en consecuencia.

> Ante cualquier cambio arquitectónico del plugin, el orden de actualización es:
> primero el `.json` (fuente), luego el PNG (derivado) y por último el `.md` (análisis).

## Relación con el procedimiento y con otras evidencias

- **Procedimiento (el "cómo"):** la metodología general de modelado STRIDE está definida en el documento formal del SGC **PR-GLP-145 — Modelado de Amenazas STRIDE para Desarrollo**. Este documento y sus anexos son la **evidencia aplicada** de ese procedimiento sobre un desarrollo concreto.
- **A.8.29 — Análisis automatizado de seguridad:** el modelado complementa la evidencia del pipeline de CI/CD (SonarQube SAST + Psalm *taint analysis*). El modelado identifica las amenazas de **diseño**; el análisis automatizado verifica el **código**.
- **Trazabilidad:** las amenazas cuya remediación se gestiona en código se enlazan con su hallazgo mediante la cadena issue → commit → tag, vinculando el análisis de diseño con la corrección efectiva.

## Mantenimiento y revisión

El modelo se revisa como mínimo ante cada cambio arquitectónico significativo del plugin
y durante la revisión periódica del análisis de riesgos, conforme al procedimiento STRIDE
de OPENSA. En particular, debe actualizarse antes de publicar la línea 12.3.x (citas de
seguimientos y soluciones de otros objetos ITIL), que hoy queda fuera de alcance.

---
*Fecha de última actualización: 02/12/2026 · Responsable: Joaquín Etchegaray*

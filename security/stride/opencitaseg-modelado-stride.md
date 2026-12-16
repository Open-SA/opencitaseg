# Modelado de amenazas STRIDE — Plugin `opencitaseg`

> **Evidencia aplicada del procedimiento PR-GLP-145 – Modelado de Amenazas STRIDE para Desarrollo.**
> Estado: BORRADOR de evidencia. Pendiente: Aprobación formal del procedimiento.
> Ubicación de registro: `security/stride/` del repositorio `opencitaseg`.
> Fecha de análisis: 11/12/2026 · Analista: Joaquín Etchegaray · Versión del plugin analizada: 11.2.7 (GLPI 11, línea 11.2.x)
> Adaptado del modelado de la línea 12.2.x (análisis 02/12/2026, revisión 11/12/2026). Las dos líneas comparten la misma lógica; la diferencia que afecta al modelo es el CSRF de la configuración (PLG-STRIDE-007).
> Revisión: 14/12/2026 · Versión 11.2.8 · Citar desde una tarea, al crearla o al editarla (issue #54): PLG-STRIDE-002, 003, 004 y 010.
> Revisión: 16/12/2026 · Versión 11.2.9 · Cita de texto seleccionado, port de la 11.3.0 sin tickets vinculados (issue #56): PLG-STRIDE-001, 006, 008, 009 y nueva PLG-STRIDE-011.

---

## 1. Alcance y contexto de confianza

Plugin GLPI que agrega un botón **Citar** a los seguimientos y tareas del timeline de Tickets, Cambios y Problemas. Al citar, el navegador arma un bloque con el texto del ítem citado, completo o solo el fragmento que el usuario seleccionó (desde 11.2.9, issue #56), dentro de un seguimiento o una tarea, nuevos o en edición (seguimientos en edición desde issue #52; tareas desde 11.2.8, issue #54); en servidor, el plugin valida la referencia, fuerza la privacidad si corresponde, registra la relación en `glpi_plugin_opencitaseg_cites` y notifica por correo al autor de lo citado. La activación se configura por entidad, con herencia.

Puntos clave del modelo:

- **No hay endpoints anónimos.** Todo pasa por la sesión GLPI: el alta del seguimiento sigue el flujo y los derechos del core, `ajax/isactive.php` exige sesión y `front/config.form.php` exige `entity UPDATE`.
- **El plugin no crea contenido por su cuenta.** La cita viaja dentro del contenido de un seguimiento que el usuario igual podría escribir a mano; los controles del plugin apuntan a que la cita no sirva para **ampliar** lo que el usuario puede ver o divulgar.
- **Alcance de esta versión:** solo se citan ítems del **mismo** objeto ITIL. La línea 11.3.x (citar seguimientos y soluciones de otros objetos ITIL) queda **fuera de alcance** y requiere actualizar este modelo antes de publicarse, con foco en la verificación de visibilidad del usuario sobre el objeto origen y el riesgo de fuga a los demás participantes del objeto destino.

## 2. Elementos del DFD y límites de confianza

| Elemento | Tipo | Detalle |
| --- | --- | --- |
| Usuario GLPI (navegador) | Entidad externa | Técnico o solicitante con sesión; usa el botón Citar o el botón flotante sobre el texto seleccionado (`citas.js`, #56) |
| Administrador de entidad | Entidad externa | Usuario con derecho `entity UPDATE` |
| Autor de lo citado (correo) | Entidad externa | Destinatario de la notificación, vía el servidor de correo de GLPI |
| **Límite 1** | Frontera de confianza | Navegador → aplicación (POST del seguimiento, GET a `ajax/isactive.php`, POST de configuración) |
| Hooks `pre_item_add` / `item_add` / `pre_item_update` / `item_update` (`hook.php`) | Proceso | Sobre seguimientos y tareas (#54): validación de la referencia, privacidad forzada, alta o reemplazo de la cita |
| `ajax/isactive.php` | Proceso | Estado de las citas para el objeto abierto (seguimientos, tareas y texto seleccionado) y etiquetas traducidas |
| Config por entidad (`front/config.form.php`) | Proceso | Activar citas, citas sobre tareas, citas de texto seleccionado (#56), privacidad por defecto, herencia |
| `CiteNotification` | Proceso | Evento `opencitaseg_cite`, destinatario y tags `##opencitaseg.*##` |
| **Límite 2** | Frontera de confianza | Aplicación → base de datos |
| Base de datos GLPI | Almacén de datos | `glpi_itilfollowups`, `glpi_*tasks`, `glpi_plugin_opencitaseg_cites` (origen y destino como itemtype + id), `glpi_plugin_opencitaseg_configs`, `glpi_queuednotifications` |
| **Límite 3** | Frontera de confianza | Aplicación → servidor de correo saliente |

> El diagrama gráfico correspondiente se edita en OWASP Threat Dragon (`opencitaseg-threat-model.json`) y su exportación PNG (`opencitaseg-dfd.png`) se guarda en esta misma carpeta.

## 3. Anexo 1 — Matriz STRIDE aplicada a `opencitaseg`

Categorías marcadas como relevantes (✔), evaluadas y no aplicables (—). Cada ✔ tiene ficha o justificación abajo.

| Componente | S | T | R | I | D | E |
| --- | --- | --- | --- | --- | --- | --- |
| Botón Citar, botón flotante de selección + POST del seguimiento (`citas.js`) | ✔ | ✔ | — | — | — | — |
| Hooks `pre_item_add` / `item_add` / `pre_item_update` / `item_update` | — | — | — | ✔ | — | ✔ |
| Registro de citas (`glpi_plugin_opencitaseg_cites`) | — | — | ✔ | — | — | — |
| Notificación (`CiteNotification`) | — | ✔ | — | ✔ | — | — |
| Config por entidad (`config.form.php`) | — | ✔ | — | — | — | ✔ |
| `ajax/isactive.php` | — | — | — | ✔ | — | — |

**Justificación de categorías no aplicables (—):**
- **Spoofing (S) fuera del contenido de la cita:** la identidad del usuario la resuelve la sesión GLPI; el autor del seguimiento y de la cita se toman del core, no del input. Los únicos puntos de suplantación son el texto visible de la cita (PLG-STRIDE-001) y el recorte de un fragmento seleccionado (PLG-STRIDE-011).
- **Repudiation (R) en hooks, notificación y configuración:** el seguimiento que cita queda en el histórico de GLPI con su autor; la configuración es un `CommonDBTM` del plugin y la notificación queda registrada en la cola del core.
- **Denial of Service (D):** los hooks solo trabajan cuando el POST trae `_quoted_followup_id` o, al editar, cuando se pasa a público un seguimiento con citas guardadas, y hacen lecturas puntuales por clave; `resolveForEntity()` recorre la jerarquía con un tope de 50 niveles y cachea el resultado por request; `ajax/isactive.php` es una consulta liviana por carga de ticket.
- **Elevation of privilege (E) en la notificación:** el destinatario sale del ítem citado, que ya fue validado (PLG-STRIDE-003); no hay forma de elegirlo desde el input.

## 4. Anexo 3 — Fichas de amenaza

### PLG-STRIDE-001

| Campo | Descripción |
| --- | --- |
| ID | PLG-STRIDE-001 |
| Componente afectado | `citas.js` + flujo POST del seguimiento (bloque de la cita) |
| Categoría STRIDE | S (Spoofing) |
| Descripción de la amenaza | El texto citado y la etiqueta "Citando a ‹autor›" se construyen en el navegador (`citas.js`) y viajan como parte del contenido del seguimiento. Un usuario puede editar el bloque o enviar el POST a mano y atribuirle a otra persona un texto que no escribió. |
| Probabilidad | Baja |
| Impacto | Medio |
| Riesgo resultante | **Bajo** |
| Mitigación | Riesgo aceptado: el registro en `glpi_plugin_opencitaseg_cites` apunta al ítem real, el enlace de la cita navega al original y el seguimiento queda en el historial con su autor real. Mejora propuesta: reconstruir el bloque de la cita en servidor (`pre_item_add`) a partir del ítem citado, descartando el HTML enviado por el cliente. Desde #56 también se cita un fragmento seleccionado: el bloque lo sigue armando el cliente y aplica el mismo riesgo aceptado; el recorte en sí se trata en PLG-STRIDE-011. |
| Responsable | Equipo de desarrollo GLPI |
| Estado | Aceptado (mejora propuesta) |
| Fecha de identificación / revisión | 11/12/2026 / 16/12/2026 |

### PLG-STRIDE-002

| Campo | Descripción |
| --- | --- |
| ID | PLG-STRIDE-002 |
| Componente afectado | `plugin_opencitaseg_pre_item_add()` / `plugin_opencitaseg_pre_item_update()` (hook.php) |
| Categoría STRIDE | I (Information disclosure) |
| Descripción de la amenaza | Citar un seguimiento o una tarea privados en un seguimiento público expondría su contenido a usuarios sin derecho a ver ítems privados (por ejemplo, solicitantes). |
| Probabilidad | Media |
| Impacto | Alto |
| Riesgo resultante | **Bajo (mitigado)** |
| Mitigación | `plugin_opencitaseg_pre_item_add()` fuerza `is_private = 1` en servidor cuando el ítem citado es privado. El checkbox que marca `citas.js` es solo UX; el control real es el hook, y no se puede saltear enviando el POST a mano. Verificado en GLPI 12.0.2 sobre la línea 12.2.x, que comparte este código (ticket de prueba 2, cita de tarea privada → seguimiento privado y sin notificación). Al editar un seguimiento (issue #52), `plugin_opencitaseg_pre_item_update()` aplica el mismo forzado y además impide pasar a público un seguimiento cuyo contenido conserva una cita a un ítem privado: antes de #52, citar algo privado y destildar "Privado" al editar publicaba la cita. Verificado en GLPI 12.0.2 el 11/12/2026 (ticket 2, seguimiento 30: cita del 29 privado con el switch destildado → se guarda privado; nueva edición a público sin cita nueva → sigue privado). En GLPI 11.0.11 se verificó la cita desde la edición (ticket 101, seguimiento 22 citando al 20: la fila de la cita se reemplaza y no se crea un seguimiento nuevo). Desde #54 las tareas también citan (al crearlas y al editarlas) y pasan por los mismos controles: `plugin_opencitaseg_pre_item_add()` / `plugin_opencitaseg_pre_item_update()` se registran también sobre `TicketTask`, `ChangeTask` y `ProblemTask`. Verificado en GLPI 11.0.11 el 14/12/2026 (ticket 101, tarea 241: cita del seguimiento 20 privado con el switch destildado → se guarda privada; nueva edición a pública sin cita nueva → sigue privada). |
| Responsable | Equipo de desarrollo GLPI |
| Estado | Mitigado |
| Fecha de identificación / revisión | 11/12/2026 / 14/12/2026 |

### PLG-STRIDE-003

| Campo | Descripción |
| --- | --- |
| ID | PLG-STRIDE-003 |
| Componente afectado | `plugin_opencitaseg_item_add()` / `plugin_opencitaseg_item_update()` / `plugin_opencitaseg_validate_quote()` (hook.php) / `Cite::loadQuotable()` |
| Categoría STRIDE | E (Elevación de privilegios) |
| Descripción de la amenaza | Un usuario puede alterar `_quoted_followup_id` / `_quoted_itemtype` para apuntar a un ítem de otro ticket, de otro tipo o sobre el que no tiene derechos, buscando registrar la cita o disparar la notificación. |
| Probabilidad | Baja |
| Impacto | Medio |
| Riesgo resultante | **Bajo (mitigado)** |
| Mitigación | `Cite::loadQuotable()` acepta solo `ITILFollowup`, `TicketTask`, `ChangeTask` y `ProblemTask` y castea el id a entero. `item_add` exige que el padre del citado sea el mismo objeto ITIL del seguimiento nuevo, que el usuario pueda ver el citado (`canViewItem()`) y que la configuración de la entidad lo admita (`isActiveForItem()` / `acceptsQuote()`). Si algo falla, no se registra la cita ni se notifica. Desde #52 el alta y la edición comparten `plugin_opencitaseg_validate_quote()`, que toma el objeto ITIL padre de la base (`$item->fields`) y no del input, y rechaza que un seguimiento se cite a sí mismo. Desde #54 la validación (`plugin_opencitaseg_validate_quote()`) cubre también a las tareas como origen: el objeto ITIL padre sale de `Cite::parentOf()` sobre lo guardado en la base, y una tarea no puede citarse a sí misma. |
| Responsable | Equipo de desarrollo GLPI |
| Estado | Mitigado |
| Fecha de identificación / revisión | 11/12/2026 / 14/12/2026 |

### PLG-STRIDE-004

| Campo | Descripción |
| --- | --- |
| ID | PLG-STRIDE-004 |
| Componente afectado | `CiteNotification` (evento `opencitaseg_cite`) |
| Categoría STRIDE | I (Information disclosure) |
| Descripción de la amenaza | El evento `opencitaseg_cite` envía un correo al autor del seguimiento o la tarea citados. El correo podría revelar contenido a alguien que ya no debería verlo, o contenido privado. |
| Probabilidad | Baja |
| Impacto | Bajo |
| Riesgo resultante | **Bajo** |
| Mitigación | La plantilla solo incluye quién citó, la fecha, el título y la URL del objeto ITIL; no incluye el texto citado ni el del seguimiento nuevo. Fail-closed: si el seguimiento que cita es privado no se notifica (y al citar algo privado el seguimiento queda privado, ver PLG-STRIDE-002). `addToRecipientsList()` descarta usuarios inactivos, borrados, fuera de vigencia o sin perfil en la entidad. La autocita no se notifica. Riesgo residual aceptado: un destinatario con perfil en la entidad pero sin visibilidad sobre ese ticket puede conocer su título. Al citar desde la edición de un seguimiento (#52) se notifica solo si cambia lo citado; volver a citar el mismo ítem no reenvía el correo. Desde #54 la notificación también se levanta cuando cita una tarea, con el mismo fail-closed: si la tarea que cita es privada no se notifica. Verificado en GLPI 11.0.11 el 14/12/2026: las tareas 242 y 243 de glpi citando la tarea 240 de tech encolaron "glpi quoted one of your tasks" solo para tech. |
| Responsable | Equipo de desarrollo GLPI |
| Estado | Mitigado |
| Fecha de identificación / revisión | 11/12/2026 / 14/12/2026 |

### PLG-STRIDE-005

| Campo | Descripción |
| --- | --- |
| ID | PLG-STRIDE-005 |
| Componente afectado | `CiteNotification::raiseForCite()` — tag `##opencitaseg.citedby##` |
| Categoría STRIDE | T (Tampering) |
| Descripción de la amenaza | `##opencitaseg.citedby##` toma el nombre del usuario que cita, que es dato de entrada (LDAP o alta manual). El reemplazo de tags de `NotificationTemplate` no escapa, por lo que un nombre con HTML podría inyectarse en el correo. |
| Probabilidad | Baja |
| Impacto | Medio |
| Riesgo resultante | **Bajo (mitigado)** |
| Mitigación | `CiteNotification::raiseForCite()` escapa el nombre con `htmlspecialchars()` antes de levantar el evento. `##opencitaseg.quoteditem##` sale del catálogo gettext del plugin (texto propio, no dato de usuario) y `##opencitaseg.citedate##` de `Html::convDateTime()`. |
| Responsable | Equipo de desarrollo GLPI |
| Estado | Mitigado |
| Fecha de identificación / revisión | 11/12/2026 |

### PLG-STRIDE-006

| Campo | Descripción |
| --- | --- |
| ID | PLG-STRIDE-006 |
| Componente afectado | `citas.js` — armado de la cita en el editor |
| Categoría STRIDE | T (Tampering) |
| Descripción de la amenaza | `citas.js` copia el HTML del ítem citado al editor y arma la etiqueta con el nombre del autor tomado del DOM. Un contenido o un nombre malicioso podría terminar ejecutando script al mostrarse la cita. Desde #56 el contenido puede ser un fragmento de la selección del usuario (`Range.cloneContents()`) y las etiquetas de los botones pueden venir de overrides de traducción cargados por un administrador (#55). |
| Probabilidad | Baja |
| Impacto | Medio |
| Riesgo resultante | **Bajo (mitigado)** |
| Mitigación | El HTML copiado es el ya renderizado y saneado por GLPI en el timeline; la etiqueta se escapa con `escaparHtml()`; el seguimiento se guarda por el flujo normal del core, que sanea el texto enriquecido al mostrarlo. El plugin no imprime el contenido de la cita por su cuenta. El fragmento seleccionado (#56) sale del mismo DOM ya saneado del timeline: `cloneContents()` no crea marcado nuevo, los contenedores de listas y tablas que se reconstruyen son copias superficiales de elementos existentes, y el resultado pasa por `podarCitasAnidadas()`, que lo parsea con `DOMParser` en un documento inerte. Los textos del botón Citar y del botón flotante se insertan como nodos de texto, no con `innerHTML`. |
| Responsable | Equipo de desarrollo GLPI |
| Estado | Mitigado |
| Fecha de identificación / revisión | 11/12/2026 / 16/12/2026 |

### PLG-STRIDE-007

| Campo | Descripción |
| --- | --- |
| ID | PLG-STRIDE-007 |
| Componente afectado | `front/config.form.php` / `templates/config.html.twig` |
| Categoría STRIDE | T (Tampering) |
| Descripción de la amenaza | `front/config.form.php` modifica la configuración de la entidad por POST. Un sitio externo podría intentar forzar a un administrador logueado a enviar ese POST (CSRF). |
| Probabilidad | Baja |
| Impacto | Medio |
| Riesgo resultante | **Bajo (mitigado)** |
| Mitigación | La plantilla `config.html.twig` incluye el token `_glpi_csrf_token` y `setup.php` declara el plugin `csrf_compliant`. En GLPI 11 el core valida ese token en todo POST no stateless antes de llegar al controlador (`Glpi\Kernel\Listener\ControllerListener\CheckCsrfListener`); un POST sin token válido se rechaza y no modifica la configuración. (En la línea 12.2.x el token se reemplazó por la validación por headers del navegador del core de GLPI 12, issue #43.) |
| Responsable | Joaquín Etchegaray |
| Estado | Mitigado |
| Fecha de identificación / revisión | 11/12/2026 |

### PLG-STRIDE-008

| Campo | Descripción |
| --- | --- |
| ID | PLG-STRIDE-008 |
| Componente afectado | `front/config.form.php` / `Config::saveForEntity()` |
| Categoría STRIDE | E (Elevación de privilegios) |
| Descripción de la amenaza | Un usuario podría intentar cambiar la configuración de citas de una entidad sobre la que no tiene derechos manipulando `entities_id`. |
| Probabilidad | Baja |
| Impacto | Medio |
| Riesgo resultante | **Bajo (mitigado)** |
| Mitigación | `config.form.php` exige `Session::checkRight('entity', UPDATE)` y `Session::haveAccessToEntity()` sobre el `entities_id` recibido, que se castea a entero. `saveForEntity()` solo persiste los cinco campos conocidos (`is_active_selection` desde #56), casteados a entero, e ignora el resto del POST. |
| Responsable | Equipo de desarrollo GLPI |
| Estado | Mitigado |
| Fecha de identificación / revisión | 11/12/2026 / 16/12/2026 |

### PLG-STRIDE-009

| Campo | Descripción |
| --- | --- |
| ID | PLG-STRIDE-009 |
| Componente afectado | `ajax/isactive.php` / `Config::resolveForItem()` |
| Categoría STRIDE | I (Information disclosure) |
| Descripción de la amenaza | `ajax/isactive.php` responde si las citas están activas para un `itemtype` / `items_id` arbitrario; podría usarse para enumerar objetos ITIL o inferir su configuración. |
| Probabilidad | Baja |
| Impacto | Bajo |
| Riesgo resultante | **Bajo (mitigado)** |
| Mitigación | Requiere sesión (`Session::checkLoginUser()`), acepta solo `Ticket`, `Change` y `Problem` con id entero positivo, y `Config::resolveForItem()` devuelve `null` si el usuario no puede leer el objeto (`can(READ)`). La respuesta son cuatro booleanos (`active_selection` desde #56) y las etiquetas traducidas del catálogo del plugin (#55), sin datos del objeto. |
| Responsable | Equipo de desarrollo GLPI |
| Estado | Mitigado |
| Fecha de identificación / revisión | 11/12/2026 / 16/12/2026 |

### PLG-STRIDE-010

| Campo | Descripción |
| --- | --- |
| ID | PLG-STRIDE-010 |
| Componente afectado | Tabla `glpi_plugin_opencitaseg_cites` |
| Categoría STRIDE | R (Repudiation) |
| Descripción de la amenaza | La tabla `glpi_plugin_opencitaseg_cites` no tiene histórico propio y el plugin no registra un hook de purga: si se purga el seguimiento que cita o el citado, la fila queda huérfana. |
| Probabilidad | Media |
| Impacto | Bajo |
| Riesgo resultante | **Bajo** |
| Mitigación | Riesgo aceptado: la autoría y la fecha quedan en el histórico del seguimiento (core) y las filas huérfanas no exponen contenido. Mejora propuesta: registrar `item_purge` sobre `ITILFollowup` y las tareas para borrar las filas relacionadas. Desde #52, al citar desde la edición la fila anterior del seguimiento se reemplaza (una cita por seguimiento), sin duplicados. Desde #54 el origen se registra como `itemtype_source` + `items_id_source` (la migración renombra `itilfollowups_id_source` y marca las filas existentes como `ITILFollowup`). |
| Responsable | Equipo de desarrollo GLPI |
| Estado | Aceptado (mejora propuesta) |
| Fecha de identificación / revisión | 11/12/2026 / 14/12/2026 |

### PLG-STRIDE-011

| Campo | Descripción |
| --- | --- |
| ID | PLG-STRIDE-011 |
| Componente afectado | `citas.js` — cita de texto seleccionado (botón flotante, issue #56) |
| Categoría STRIDE | S (Spoofing) |
| Descripción de la amenaza | Con la cita de texto seleccionado un usuario puede citar solo una parte de un seguimiento o una tarea y cambiarle el sentido, o seleccionar texto de una cita anidada y atribuírselo al seguimiento que la contiene en lugar de a su autor original. |
| Probabilidad | Baja |
| Impacto | Medio |
| Riesgo resultante | **Bajo** |
| Mitigación | Riesgo aceptado: la etiqueta marca el recorte ("Citando a X (fragmento)") y el enlace navega al ítem completo. Si la selección cae dentro de una cita anidada, `citas.js` resuelve el original por el enlace del encabezado de esa cita y cita al original; si no puede resolverlo (original filtrado o fuera de la timeline) no ofrece el botón, para no atribuir el texto a otro autor. Una selección que abarca más de un ítem tampoco se ofrece. En servidor la referencia pasa por las mismas validaciones que la cita completa (PLG-STRIDE-002 y PLG-STRIDE-003). La entidad puede apagar la función con `is_active_selection` sin afectar el botón Citar. Verificado en GLPI 11.0.11 el 16/12/2026 (MR !83). |
| Responsable | Equipo de desarrollo GLPI |
| Estado | Aceptado |
| Fecha de identificación / revisión | 16/12/2026 |

## 5. Anexo 2 — Checklist de auditoría (para `opencitaseg`)

| Verificación | Cumple (Sí/No/N-A) |
| --- | --- |
| Existe un DFD actualizado del plugin, con límites de confianza marcados. | Sí |
| Se recorrió cada componente del DFD contra las 6 categorías STRIDE (ficha o "no aplica" justificado). | Sí |
| Todo endpoint revalida autenticación y derechos en servidor, no solo en la interfaz. | Sí (sesión GLPI; `can(READ)` en `isactive.php`; `entity UPDATE` + `haveAccessToEntity()` en la configuración; privacidad forzada en `pre_item_add` y `pre_item_update`) |
| Toda consulta SQL propia usa la capa parametrizada de GLPI (`$DB`), sin concatenación de entrada de usuario. | Sí (`CommonDBTM::find()` / `getFromDBByCrit()`; las sentencias DDL del install no usan input) |
| Toda acción de escritura relevante queda registrada en el histórico (Log) de GLPI. | Sí para el seguimiento (core); la tabla de citas no tiene histórico propio (ver PLG-STRIDE-010) |
| Toda vista que muestre datos de un ítem valida `canView()`/entidad sobre ese ítem. | Sí (`canViewItem()` sobre el citado; `can(READ)` sobre el objeto ITIL) |
| Las plantillas de notificación se revisaron para evitar fuga de datos. | Sí (sin contenido de la cita; nombre escapado; fail-closed con privados, ver PLG-STRIDE-004/005) |
| Los hooks de alto tráfico fueron revisados por impacto de rendimiento/DoS. | Sí |
| Los derechos por defecto de la instalación siguen mínimo privilegio. | Sí (el plugin no crea derechos propios; usa `entity`) |
| Los formularios propios están protegidos contra CSRF. | Sí (token `_glpi_csrf_token` validado por el core, ver PLG-STRIDE-007) |
| No quedan funciones de depuración o bypass de autenticación en la versión publicada. | Sí |
| Las amenazas de riesgo Medio/Alto tienen mitigación documentada, responsable y estado. | Sí |
| El modelo de amenazas fue revisado en la última modificación arquitectónica. | Sí (análisis de la línea 11.2.x sobre 11.2.7, adaptado del de 12.2.x; incluye la notificación al citar tareas, issue #41, y la cita desde la edición de un seguimiento, issue #52; revisión 14/12/2026 por la cita desde tareas, issue #54; revisión 16/12/2026 por la cita de texto seleccionado, issue #56) |

---
*Este documento constituye la evidencia de aplicación del procedimiento STRIDE sobre el plugin `opencitaseg` para la auditoría A.8.25. Complementa la evidencia de análisis automatizado (SonarQube + Psalm) del control A.8.29.*

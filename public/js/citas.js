/**
 * -------------------------------------------------------------------------
 * opencitaseg plugin for GLPI
 * -------------------------------------------------------------------------
 *
 * LICENSE
 *
 * This file is part of opencitaseg.
 *
 * opencitaseg is free software; you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation; either version 2 of the License, or
 * any later version.
 *
 * opencitaseg is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with opencitaseg. If not, see <http://www.gnu.org/licenses/>.
 * -------------------------------------------------------------------------
 * @copyright Copyright (C) 2013-2026 by opencitaseg plugin team.
 * @license   GPLv2 https://www.gnu.org/licenses/gpl-2.0.html
 * @link      https://github.com/Open-SA/opencitaseg
 * -------------------------------------------------------------------------
 */

document.addEventListener("DOMContentLoaded", function () {
  // Textos traducidos en el servidor por ajax/isactive.php, con los overrides
  // de files/_locales aplicados (#55). El diccionario estatico de
  // public/js/locales queda como respaldo si la consulta falla o no trae el
  // texto. Los botones se dibujan recien despues de esa consulta.
  let etiquetasServidor = {};
  const t = (msgid) =>
    etiquetasServidor[msgid] || (window.OPENCITASEG_I18N || {})[msgid] || msgid;

  const TIPOS_CITABLES = [
    "ITILFollowup",
    "TicketTask",
    "ChangeTask",
    "ProblemTask",
  ];

  const SELECTOR_CITABLES = TIPOS_CITABLES.map(
    (tipo) => `.timeline-item[data-itemtype="${tipo}"]`,
  ).join(", ");

  // Formularios donde se puede citar: la edicion de un seguimiento o una tarea
  // (#52, #54) y los paneles de seguimiento o tarea nuevos (#54).
  const SELECTOR_EDICION = TIPOS_CITABLES.map(
    (tipo) => `.timeline-item[data-itemtype="${tipo}"] .edit-content`,
  ).join(", ");

  const SELECTOR_PANELES_NUEVOS = TIPOS_CITABLES.map(
    (tipo) => `#new-${tipo}-block`,
  ).join(", ");

  // Enlace del encabezado de una cita. El segundo selector cubre las citas de
  // versiones anteriores, que no llevaban la clase.
  const SELECTOR_ENLACE_CITA =
    'a.opencitaseg-quote-link, a[href^="#ITILFollowup_"]';

  // Colores del bloque de cita segun lo citado. Van inline para que se vean
  // en mails y PDF, donde citas.css no se carga; en el timeline los pisa la
  // clase modificadora con los colores de la paleta activa de GLPI.
  const ESTILO_CITA_SEGUIMIENTO = {
    clase: "",
    borde: "#0078d4",
    fondo: "#f8f9fa",
    texto: "#555",
  };
  const ESTILO_CITA_TAREA = {
    clase: " opencitaseg-quote--task",
    borde: "#dd9d27",
    fondo: "#ffe8b9",
    texto: "#38301f",
  };
  const estiloCita = (itemtype) =>
    itemtype.endsWith("Task") ? ESTILO_CITA_TAREA : ESTILO_CITA_SEGUIMIENTO;

  let citasHabilitadas = null;
  let citaPrivadaPorDefecto = false;

  function tipoHabilitado(itemtype) {
    if (citasHabilitadas === null) return false;

    return itemtype === "ITILFollowup"
      ? citasHabilitadas.seguimientos
      : citasHabilitadas.tareas;
  }

  function contextoItil() {
    const form = document.querySelector("#new-ITILFollowup-block form");
    if (form) {
      const itemtype = form.querySelector('input[name="itemtype"]')?.value;
      const itemsId = form.querySelector('input[name="items_id"]')?.value;
      if (itemtype && itemsId) return { itemtype, itemsId };
    }

    // Desde GLPI 11.0.9 el formulario de respuesta no esta en el DOM hasta que
    // el usuario abre el panel, asi que no sirve como fuente del contexto. El
    // formulario principal del objeto ITIL si esta, y lleva los mismos hidden.
    const principal = document.getElementById("new-itilobject-form");
    if (!principal) return null;

    const itemtype = principal.querySelector('input[name="itemtype"]')?.value;
    const itemsId = principal.querySelector('input[name="items_id"]')?.value;
    if (!itemtype || !itemsId) return null;

    return { itemtype, itemsId };
  }

  // La ruta base se deriva del src de este mismo script: GLPI instala los
  // plugins del marketplace en marketplace/ y no en plugins/, asi que
  // hardcodear /plugins/ rompe esa instalacion.
  function rutaBasePlugin() {
    const script = document.querySelector(
      'script[src*="opencitaseg"][src*="citas.js"]',
    );
    if (!script) return null;

    return script.src.replace(/\/(public\/)?js\/citas\.js.*$/, "");
  }

  // Citas de versiones anteriores del plugin, que no llevaban la clase
  // opencitaseg-quote. Se reconocen por el borde izquierdo del estilo inline,
  // que se mantuvo igual en todas las generaciones del markup.
  function esCitaDelPlugin(blockquote) {
    if (blockquote.classList.contains("opencitaseg-quote")) return true;

    const estilo = (blockquote.getAttribute("style") || "")
      .replace(/\s+/g, " ")
      .toLowerCase();

    return (
      estilo.includes("3px solid #0078d4") ||
      estilo.includes("3px solid rgb(0, 120, 212)")
    );
  }

  // Poda las citas que el seguimiento citado ya tenia adentro. Sin esto, citar
  // una respuesta que a su vez citaba a otra arrastra las dos, y el contenido
  // crece en cada vuelta del intercambio.
  //
  // Devuelve null cuando el seguimiento citado no tenia texto propio (era solo
  // una cita), para que el llamador use el placeholder en vez de un bloque
  // vacio.
  function podarCitasAnidadas(html) {
    const doc = new DOMParser().parseFromString(html, "text/html");

    doc.body.querySelectorAll("blockquote").forEach((cita) => {
      if (!esCitaDelPlugin(cita)) return;

      // El template anterior agregaba un <p>&nbsp;</p> despues de cada cita:
      // si queda, el contenido podado arranca con una linea en blanco.
      const siguiente = cita.nextElementSibling;
      if (siguiente && esParrafoVacio(siguiente)) {
        siguiente.remove();
      }

      cita.remove();
    });

    if (doc.body.textContent.trim() === "" && !doc.body.querySelector("img")) {
      return null;
    }

    return doc.body.innerHTML;
  }

  // Saca las citas que ya haya en el editor antes de insertar una nueva.
  //
  // Cerrar el panel de respuesta no limpia TinyMCE, asi que citar A, cerrar y
  // citar B dejaba las dos. Y como el blockquote es mceNonEditable, el usuario
  // no puede borrar a mano la que no queria.
  //
  // Se reemplaza en lugar de acumular porque el formulario manda un solo
  // _quoted_followup_id: la tabla cites nunca registro mas de una cita por
  // respuesta, asi que mostrar dos era incoherente con lo que se persiste.
  //
  // Solo se quitan los bloques del plugin. El texto que el usuario haya
  // escrito se conserva.
  function quitarCitasDelEditor(editor) {
    editor
      .getBody()
      .querySelectorAll("blockquote.opencitaseg-quote")
      .forEach((cita) => {
        // El template agrega un <p>&nbsp;</p> despues de cada cita; sin esto,
        // cada cita descartada deja una linea en blanco acumulada.
        const siguiente = cita.nextElementSibling;
        if (
          siguiente &&
          siguiente.tagName === "P" &&
          siguiente.textContent.replace(/\u00a0/g, "").trim() === "" &&
          !siguiente.querySelector("img")
        ) {
          siguiente.remove();
        }

        cita.remove();
      });
  }

  // Quita los parrafos vacios que quedan al principio del cuerpo, tanto el que
  // TinyMCE crea por defecto como los que dejan las citas descartadas. Se corta
  // en el primer nodo con contenido, asi no toca el texto del usuario.
  function limpiarParrafosVaciosIniciales(editor) {
    const cuerpo = editor.getBody();

    while (cuerpo.firstElementChild) {
      const primero = cuerpo.firstElementChild;

      const vacio =
        primero.tagName === "P" &&
        primero.textContent.replace(/\u00a0/g, "").trim() === "" &&
        !primero.querySelector("img");

      if (!vacio) break;

      primero.remove();
    }
  }

  function esParrafoVacio(nodo) {
    return (
      nodo.tagName === "P" &&
      nodo.textContent.replace(/\u00a0/g, "").trim() === "" &&
      !nodo.querySelector("img")
    );
  }

  // Etiqueta del bloque de cita. Las tareas que crean las acciones automaticas
  // (cron_RecurrentItems, tickets recurrentes) no tienen autor: con "Citando a
  // Usuario" parecia que la habia escrito alguien (#29). No se usa el tecnico
  // asignado porque tampoco es el autor.
  //
  // El reemplazo va con funcion para que un nombre con "$&" o "$1" no se
  // interprete como patron de String.replace().
  //
  // Con parcial (texto seleccionado) la etiqueta lo aclara con "(fragmento)".
  // La tarea automatica no tiene variante: no hay autor al que atribuirle el
  // recorte.
  function etiquetaDeCita(itemtype, autor, parcial = false) {
    const plantilla = parcial ? "Quoting %s (excerpt)" : "Quoting %s";

    if (autor) return t(plantilla).replace("%s", () => autor);

    if (itemtype.endsWith("Task")) return t("Quoting an automatic task");

    return t(plantilla).replace("%s", () => t("User"));
  }

  // #48: lo que el usuario escribio en el editor, sin contar los bloques de
  // cita del plugin. Una respuesta que es solo la cita no aporta nada.
  function tieneContenidoPropio(cuerpo) {
    const copia = cuerpo.cloneNode(true);
    copia
      .querySelectorAll("blockquote.opencitaseg-quote")
      .forEach((cita) => cita.remove());

    if (copia.querySelector("img")) return true;

    return copia.textContent.replaceAll("\u00a0", "").trim() !== "";
  }

  function avisarSinContenidoPropio() {
    const mensaje = t("Write your reply below the quote");
    if (typeof glpi_toast_warning === "function") {
      glpi_toast_warning(mensaje);
    } else {
      alert(mensaje);
    }
  }

  function escaparHtml(texto) {
    const div = document.createElement("div");
    div.textContent = texto;
    return div.innerHTML;
  }

  function inyectarBotones() {
    if (citasHabilitadas === null) return;

    const citables = document.querySelectorAll(SELECTOR_CITABLES);

    citables.forEach((item) => {
      if (item.querySelector(".btn-citar-seguimiento")) return;

      const idItem = item.getAttribute("data-items-id");
      const itemtype = item.getAttribute("data-itemtype");
      if (!idItem || !itemtype) return;

      if (!tipoHabilitado(itemtype)) return;

      const contenedorAcciones = item.querySelector(".timeline-item-buttons");

      if (contenedorAcciones) {
        const boton = document.createElement("a");
        boton.href = "#";
        boton.className =
          "btn btn-sm btn-ghost-secondary btn-citar-seguimiento me-2";
        boton.setAttribute("data-id", idItem);
        boton.setAttribute("data-itemtype", itemtype);
        boton.title =
          itemtype === "ITILFollowup"
            ? t("Quote this followup")
            : t("Quote this task");
        // El texto va como nodo de texto: con los overrides (#55) lo carga un
        // administrador y no tiene que poder meter HTML en el boton.
        const icono = document.createElement("i");
        icono.className = "ti ti-quote";
        boton.append(icono, " " + t("Quote"));

        contenedorAcciones.insertBefore(boton, contenedorAcciones.firstChild);
      }
    });
  }

  let resolucionEnCurso = false;

  // La timeline puede renderizarse despues del DOMContentLoaded, asi que la
  // resolucion se intenta tambien desde el MutationObserver. Se ejecuta una
  // sola vez: el guard corta tanto si ya hay resultado como si hay un fetch
  // en vuelo.
  function resolverHabilitacion() {
    if (citasHabilitadas !== null || resolucionEnCurso) return;

    const contexto = contextoItil();
    if (!contexto) return;

    resolucionEnCurso = true;

    const base = rutaBasePlugin();
    if (!base) {
      citasHabilitadas = { seguimientos: true, tareas: true, seleccion: true };
      inyectarBotones();
      return;
    }

    fetch(
      base +
        "/ajax/isactive.php?itemtype=" +
        encodeURIComponent(contexto.itemtype) +
        "&items_id=" +
        encodeURIComponent(contexto.itemsId),
      { credentials: "same-origin" },
    )
      .then((r) => (r.ok ? r.json() : { active: false }))
      .then((data) => {
        citasHabilitadas = {
          seguimientos: data.active === true,
          tareas: data.active_tasks === true,
          seleccion: data.active_selection === true,
        };
        citaPrivadaPorDefecto = data.default_private === true;
        if (data.labels && typeof data.labels === "object") {
          etiquetasServidor = data.labels;
        }
        inyectarBotones();
      })
      .catch(() => {
        citasHabilitadas = {
          seguimientos: true,
          tareas: true,
          seleccion: true,
        };
        inyectarBotones();
      });
  }

  resolverHabilitacion();

  const observer = new MutationObserver(function (mutations) {
    let deberiamosInyectar = false;
    mutations.forEach(function (mutation) {
      if (mutation.addedNodes.length > 0) deberiamosInyectar = true;
    });
    if (deberiamosInyectar) {
      resolverHabilitacion();
      inyectarBotones();
    }
  });

  observer.observe(document.body, { childList: true, subtree: true });

  // Al cerrar el panel de respuesta descartamos la cita pendiente.
  //
  // El bloque es mceNonEditable, asi que el usuario no puede borrarlo a mano:
  // si cito por error y cierra, al reabrir con Responder se encontraba la cita
  // ahi sin forma de sacarla, y los inputs ocultos seguian apuntando al objeto
  // citado.
  //
  // En el #6 habiamos descartado limpiar al cerrar porque se llevaba puesto el
  // borrador. Ya no aplica: quitarCitasDelEditor() saca solo los bloques del
  // plugin y el texto escrito se conserva, que es el comportamiento nativo de
  // GLPI para el borrador.
  function descartarCitaPendiente(panel) {
    const form = panel.querySelector("form");
    if (!form) return;

    form
      .querySelectorAll(
        'input[name="_quoted_followup_id"], input[name="_quoted_itemtype"]',
      )
      .forEach((input) => input.remove());

    const textarea = form.querySelector('textarea[name="content"]');
    if (!textarea || typeof tinymce === "undefined") return;

    const editor = tinymce.get(textarea.id);
    if (editor && editor.initialized) {
      quitarCitasDelEditor(editor);
      limpiarParrafosVaciosIniciales(editor);
    }
  }

  document.body.addEventListener("hidden.bs.collapse", function (e) {
    if (e.target?.matches?.(SELECTOR_PANELES_NUEVOS)) {
      descartarCitaPendiente(e.target);
    }
  });

  // #48: si la respuesta es solo la cita, se frena el envio y se avisa. El
  // servidor la rechaza igual (plugin_opencitaseg_pre_item_add); esto es para
  // que el usuario no pierda lo que tiene en el editor con el ida y vuelta.
  // Va en captura para correr antes que los handlers de submit de GLPI.
  document.addEventListener(
    "submit",
    function (e) {
      const form = e.target;
      if (
        !form.closest?.(SELECTOR_PANELES_NUEVOS) &&
        !form.closest?.(SELECTOR_EDICION)
      )
        return;
      // Desde la edicion, "Eliminar permanentemente" tambien hace submit del
      // formulario: borrar no es responder, no hay que frenarlo.
      if (e.submitter?.name === "purge") return;
      if (!form.querySelector('input[name="_quoted_followup_id"]')) return;

      const textarea = form.querySelector('textarea[name="content"]');
      const editor =
        textarea && typeof tinymce !== "undefined"
          ? tinymce.get(textarea.id)
          : null;
      if (!editor?.initialized) return;

      if (tieneContenidoPropio(editor.getBody())) return;

      e.preventDefault();
      e.stopImmediatePropagation();
      avisarSinContenidoPropio();
      editor.focus();
    },
    true,
  );

  // Polls until the given TinyMCE editor has finished its async init, then
  // calls onReady(editor). Calling editor.focus()/execCommand() before this
  // (e.g. right after Bootstrap starts opening the reply panel) can hit the
  // editor mid-initialization and throw, so this replaces a flat delay with
  // an actual readiness check.
  function esperarEditor(
    textareaId,
    onReady,
    onTimeout,
    intentosRestantes = 30,
  ) {
    const editor =
      typeof tinymce !== "undefined" ? tinymce.get(textareaId) : null;

    if (editor && editor.initialized) {
      onReady(editor);
      return;
    }

    if (intentosRestantes <= 0) {
      onTimeout();
      return;
    }

    setTimeout(
      () =>
        esperarEditor(textareaId, onReady, onTimeout, intentosRestantes - 1),
      100,
    );
  }

  // Llama a onReady(form) cuando el formulario de respuesta esta en el DOM.
  //
  // Desde GLPI 11.0.9 el formulario se trae por AJAX la primera vez que se
  // abre el panel, y el shown.bs.collapse llega al terminar la animacion,
  // muchas veces antes que esa respuesta. Sin esperar, la primera cita de la
  // pagina no se insertaba: recien andaba con el panel ya abierto una vez.
  // 50 intentos de 100 ms porque el AJAX puede tardar bastante mas que la
  // animacion en un servidor cargado.
  //
  // Si no existe ni el panel, GLPI no ofrece responder y no hay nada que
  // esperar.
  function esperarFormulario(
    idPanel,
    onReady,
    onTimeout,
    intentosRestantes = 50,
  ) {
    const panel = document.getElementById(idPanel);
    if (!panel) {
      onTimeout();
      return;
    }

    const form = panel.querySelector("form");
    if (form) {
      onReady(form);
      return;
    }

    if (intentosRestantes <= 0) {
      onTimeout();
      return;
    }

    setTimeout(
      () =>
        esperarFormulario(idPanel, onReady, onTimeout, intentosRestantes - 1),
      100,
    );
  }

  // Seguimiento o tarea que se esta editando en el timeline (#52, #54).
  //
  // Al tocar Editar, GLPI carga el formulario por AJAX dentro del
  // .edit-content del mismo timeline-item, le esconde los botones y muestra su
  // .close-edit-content. Ese boton visible es la marca de que el item esta en
  // edicion: al cerrar, GLPI lo vuelve a esconder y vacia el formulario.
  //
  // Mientras se edita, GLPI esconde tambien el boton Responder, pero el
  // click() por JS lo abria igual: por eso la cita terminaba en un seguimiento
  // nuevo en lugar del que se estaba editando.
  let ultimoItemEditado = null;

  document.addEventListener(
    "click",
    function (e) {
      const editar = e.target.closest?.(".edit-timeline-item");
      if (!editar) return;

      const item = editar.closest(SELECTOR_CITABLES);
      if (item) ultimoItemEditado = item;
    },
    true,
  );

  function estaEnEdicion(item) {
    const cerrar = item.querySelector(".close-edit-content");
    return cerrar !== null && !cerrar.classList.contains("d-none");
  }

  // Con mas de un item abierto en edicion, el destino es el del ultimo editor
  // que tuvo el foco y, si no, el ultimo que se abrio.
  function itemEnEdicion() {
    const abiertos = [...document.querySelectorAll(SELECTOR_CITABLES)].filter(
      estaEnEdicion,
    );

    if (abiertos.length === 0) return null;

    const activo = typeof tinymce === "undefined" ? null : tinymce.activeEditor;
    const conFoco = activo?.getElement?.()?.closest?.(".timeline-item");
    if (conFoco && abiertos.includes(conFoco)) return conFoco;

    if (abiertos.includes(ultimoItemEditado)) {
      return ultimoItemEditado;
    }

    return abiertos[abiertos.length - 1];
  }

  // Como esperarFormulario(), para el formulario de edicion, que tambien llega
  // por AJAX: si se cita apenas se toco Editar, puede no estar todavia.
  function esperarFormularioEdicion(
    item,
    onReady,
    onTimeout,
    intentosRestantes = 50,
  ) {
    if (!estaEnEdicion(item)) {
      onTimeout();
      return;
    }

    const form = item.querySelector(".edit-content form");
    if (form?.querySelector('textarea[name="content"]')) {
      onReady(form);
      return;
    }

    if (intentosRestantes <= 0) {
      onTimeout();
      return;
    }

    setTimeout(
      () =>
        esperarFormularioEdicion(
          item,
          onReady,
          onTimeout,
          intentosRestantes - 1,
        ),
      100,
    );
  }

  let citaOperacionEnCurso = false;

  document.body.addEventListener("click", function (e) {
    const enlaceNavegacion = e.target.closest(SELECTOR_ENLACE_CITA);
    if (enlaceNavegacion) {
      e.preventDefault();

      const targetId = enlaceNavegacion.getAttribute("href").substring(1);
      const targetElement = document.getElementById(targetId);

      if (targetElement) {
        targetElement.scrollIntoView({ behavior: "smooth", block: "center" });

        const card = targetElement.querySelector(".card") || targetElement;
        // Transient highlight handled via a CSS class instead of inline styles.
        card.classList.add("opencitaseg-highlight");

        setTimeout(() => {
          card.classList.remove("opencitaseg-highlight");
        }, 1500);
      }
      return;
    }

    const botonCitar = e.target.closest(".btn-citar-seguimiento");
    if (citasHabilitadas === null) return;
    if (!botonCitar) return;

    e.preventDefault();

    citarDeTimeline(
      botonCitar.getAttribute("data-itemtype") || "ITILFollowup",
      botonCitar.getAttribute("data-id"),
    );
  });

  // Cita un seguimiento o tarea de la timeline en el formulario que
  // corresponda: el que se esta editando, el de tarea nueva si esta abierto o
  // el de seguimiento nuevo.
  //
  // Sin contenidoParcial se cita el contenido completo, que es lo que hace el
  // boton Citar. Con contenidoParcial se cita solo ese fragmento (el texto
  // seleccionado). Lo que se persiste es lo mismo en los dos casos: el hook
  // solo registra el par origen/destino y nunca mira el texto citado.
  function citarDeTimeline(
    itemtypeCitado,
    idSeguimiento,
    contenidoParcial = null,
  ) {
    if (citaOperacionEnCurso) return;
    citaOperacionEnCurso = true;
    const liberarGuard = () => {
      citaOperacionEnCurso = false;
    };

    const elementoCitado = document.getElementById(
      `${itemtypeCitado}_${idSeguimiento}`,
    );

    // GLPI marca los seguimientos y tareas privadas con un span .is-private
    // dentro del timeline-item, igual en GLPI 10 y 11.
    const citadoEsPrivado = elementoCitado
      ? elementoCitado.querySelector(".is-private") !== null
      : false;

    const itemEdicion = itemEnEdicion();
    const esEdicion = itemEdicion !== null;

    // Sin edicion abierta, la cita va al panel de tarea nueva si es el que
    // esta abierto (#54) y, si no, como siempre, al de seguimiento nuevo.
    // GLPI muestra un solo panel nuevo a la vez (comparten data-bs-parent).
    const panelTareaAbierto = [
      ...document.querySelectorAll(SELECTOR_PANELES_NUEVOS),
    ].find(
      (panel) =>
        panel.id !== "new-ITILFollowup-block" &&
        panel.classList.contains("show"),
    );
    const idPanel = panelTareaAbierto?.id ?? "new-ITILFollowup-block";

    const insertarCita = () =>
      esperarFormulario(idPanel, insertarEnFormulario, liberarGuard);

    const insertarEnFormulario = (formularioRespuesta) => {
      aplicarPrivacidadPorDefecto(
        formularioRespuesta,
        citadoEsPrivado,
        esEdicion,
      );

      let inputOculto = formularioRespuesta.querySelector(
        'input[name="_quoted_followup_id"]',
      );
      if (!inputOculto) {
        inputOculto = document.createElement("input");
        inputOculto.type = "hidden";
        inputOculto.name = "_quoted_followup_id";
        formularioRespuesta.appendChild(inputOculto);
      }
      inputOculto.value = idSeguimiento;

      let inputTipo = formularioRespuesta.querySelector(
        'input[name="_quoted_itemtype"]',
      );
      if (!inputTipo) {
        inputTipo = document.createElement("input");
        inputTipo.type = "hidden";
        inputTipo.name = "_quoted_itemtype";
        formularioRespuesta.appendChild(inputTipo);
      }
      inputTipo.value = itemtypeCitado;

      const elementoSeguimiento = document.getElementById(
        `${itemtypeCitado}_${idSeguimiento}`,
      );
      let textoCitado = contenidoParcial ?? "...";
      let autorCita = null;

      if (elementoSeguimiento) {
        const nodoTexto = elementoSeguimiento.querySelector(
          ".read-only-content .rich_text_container",
        );
        if (contenidoParcial === null && nodoTexto) {
          textoCitado = podarCitasAnidadas(nodoTexto.innerHTML) ?? "...";
        }

        // Solo el primer badge de .creator, el de creacion. El de "Ultima
        // actualizacion" trae al usuario que edito (users_id_editor), y en un
        // item sin autor terminaba citado como si lo hubiera escrito (#29).
        //
        // El nombre se toma del span del usuario y no del <a>: GLPI arma el
        // link solo si quien mira tiene derecho de lectura sobre usuarios
        // (CommonDBTM::getLink). Sin ese derecho el nombre va como texto y la
        // cita salia como de una tarea automatica (#53).
        const autorNodo = elementoSeguimiento
          .querySelector(".creator > .badge")
          ?.querySelector('span[id^="user_"]');
        if (autorNodo && autorNodo.textContent.trim() !== "") {
          autorCita = autorNodo.textContent.trim();
        }
      }

      const etiquetaCita = etiquetaDeCita(
        itemtypeCitado,
        autorCita,
        contenidoParcial !== null,
      );
      const estilo = estiloCita(itemtypeCitado);
      const htmlCita =
        `<blockquote contenteditable="false" class="mceNonEditable opencitaseg-quote${estilo.clase}" style="border-left: 3px solid ${estilo.borde}; padding-left: 10px; margin-left: 0; color: ${estilo.texto}; background-color: ${estilo.fondo}; padding: 10px; border-radius: 4px; user-select: none;">` +
        '<p style="margin: 0 0 6px;"><strong>' +
        `<a href="#${itemtypeCitado}_${idSeguimiento}" class="opencitaseg-quote-link" style="text-decoration: none; color: #0078d4;">${escaparHtml(etiquetaCita)}</a>:` +
        "</strong></p>" +
        textoCitado.trim() +
        "</blockquote>";

      const textarea = formularioRespuesta.querySelector(
        'textarea[name="content"]',
      );

      if (!textarea || typeof tinymce === "undefined") {
        liberarGuard();
        return;
      }

      esperarEditor(
        textarea.id,
        (editor) => {
          (esEdicion
            ? formularioRespuesta
            : document.getElementById("new-itilobject-form")
          )?.scrollIntoView({ behavior: "smooth", block: "center" });

          editor.focus();
          quitarCitasDelEditor(editor);
          limpiarParrafosVaciosIniciales(editor);
          editor.selection.setCursorLocation(editor.getBody(), 0);
          editor.execCommand("mceInsertContent", false, htmlCita);

          // Un solo parrafo vacio despues de la cita, sin &nbsp;, con el
          // cursor adentro (mismo arreglo que la 11.3.1 y la 12.2.x).
          const bloqueCita = editor
            .getBody()
            .querySelector("blockquote.opencitaseg-quote");
          if (bloqueCita) {
            while (
              bloqueCita.nextElementSibling &&
              esParrafoVacio(bloqueCita.nextElementSibling)
            ) {
              bloqueCita.nextElementSibling.remove();
            }
            const linea = editor.dom.create("p", {}, '<br data-mce-bogus="1">');
            editor.dom.insertAfter(linea, bloqueCita);
            editor.selection.setCursorLocation(linea, 0);
            editor.undoManager.add();
          }

          liberarGuard();
        },
        () => {
          console.error("TinyMCE no reconoció el ID: " + textarea.id);
          liberarGuard();
        },
      );
    };

    if (esEdicion) {
      // Un item no se cita a si mismo. GLPI ya le esconde los botones al que
      // se esta editando; esto cubre lo que quede en el DOM.
      if (
        itemtypeCitado === itemEdicion.getAttribute("data-itemtype") &&
        idSeguimiento === itemEdicion.getAttribute("data-items-id")
      ) {
        liberarGuard();
        return;
      }

      esperarFormularioEdicion(itemEdicion, insertarEnFormulario, liberarGuard);
      return;
    }

    const panelSeguimiento = document.getElementById("new-ITILFollowup-block");
    if (
      !panelTareaAbierto &&
      panelSeguimiento &&
      !panelSeguimiento.classList.contains("show")
    ) {
      const btnToggle = document.querySelector(
        '[data-bs-target="#new-ITILFollowup-block"]',
      );

      if (btnToggle) {
        panelSeguimiento.addEventListener("shown.bs.collapse", insertarCita, {
          once: true,
        });
        btnToggle.click();
      } else {
        liberarGuard();
        return;
      }
    } else {
      insertarCita();
    }

    function aplicarPrivacidadPorDefecto(form, citadoEsPrivado, esEdicion) {
      // En la edicion el seguimiento ya tiene su privacidad: solo se fuerza
      // si lo citado es privado, sin aplicar el valor por defecto ni desmarcar.
      if (esEdicion && !citadoEsPrivado) {
        form
          .querySelector('input[type="checkbox"][name="is_private"]')
          ?.removeAttribute("title");
        return;
      }

      const debePrivado = citadoEsPrivado || citaPrivadaPorDefecto;

      const checkbox = form.querySelector(
        'input[type="checkbox"][name="is_private"]',
      );

      if (checkbox) {
        // Se sincroniza en los dos sentidos: si la cita anterior era privada y
        // esta no lo es, hay que desmarcar. Sin esto la respuesta se guardaba
        // privada sin que el usuario lo pidiera.
        if (checkbox.checked !== debePrivado) {
          checkbox.checked = debePrivado;
          checkbox.dispatchEvent(new Event("change", { bubbles: true }));
        }

        if (citadoEsPrivado) {
          checkbox.title = t(
            "The quoted item is private, so this reply will be private too",
          );
        } else {
          checkbox.removeAttribute("title");
        }

        return;
      }

      const hidden = form.querySelector(
        'input[type="hidden"][name="is_private"]',
      );
      if (hidden) hidden.value = debePrivado ? "1" : "0";
    }
  }

  // -------------------------------------------------------------------------
  // Citar el texto seleccionado (#56, port de la 11.3.0)
  // -------------------------------------------------------------------------
  //
  // Al soltar una seleccion dentro del contenido de un seguimiento o tarea
  // citable aparece un boton chico debajo del final de la seleccion. Se evalua
  // en el mouseup y no en cada selectionchange para que no parpadee mientras
  // se arrastra, y se esconde ante cualquier cosa que indique que el usuario
  // estaba haciendo otra cosa (Esc, scroll, copiar, deseleccionar).

  const MIN_CARACTERES_SELECCION = 3;

  // cloneContents() no incluye al ancestro comun del rango: si la seleccion
  // abarca varios items de una lista o varias celdas, sus hijos quedan sueltos
  // (<li> sin <ul>, <td> sin <tr>) y el parser de podarCitasAnidadas() los
  // descarta o los aplana. Estos se reconstruyen alrededor del fragmento.
  const ESTRUCTURALES = ["UL", "OL", "TABLE", "THEAD", "TBODY", "TFOOT", "TR"];

  const ANCLA_CITABLE = new RegExp(
    "^#(" + TIPOS_CITABLES.join("|") + ")_(\\d+)$",
  );

  // El contenido de cada elemento de la timeline, citable o no (las
  // soluciones, por ejemplo, tambien lo tienen).
  const SELECTOR_CONTENIDO = ".read-only-content .rich_text_container";

  let botonSeleccion = null;
  let seleccionPendiente = null;
  let pulsandoBotonSeleccion = false;

  // Copia del rango recortada a lo que cae dentro del contenedor.
  function recortarA(rango, contenedor) {
    const recortado = rango.cloneRange();
    const contenido = document.createRange();
    contenido.selectNodeContents(contenedor);

    if (recortado.compareBoundaryPoints(Range.START_TO_START, contenido) < 0) {
      recortado.setStart(contenedor, 0);
    }
    if (recortado.compareBoundaryPoints(Range.END_TO_END, contenido) > 0) {
      recortado.setEnd(contenedor, contenedor.childNodes.length);
    }

    return recortado;
  }

  // El unico contenido de la timeline que la seleccion toca con texto, con
  // el rango recortado a el. null si no toca ninguno o toca mas de uno.
  //
  // Que un extremo caiga afuera del contenido es lo normal: al soltar el
  // mouse debajo de la ultima linea, o con el triple click, el navegador
  // lleva el extremo al nodo siguiente (el card-body, los botones del item).
  // En vez de descartar la seleccion se recorta al contenido que toca.
  //
  // Se cuentan los contenidos que toca con texto y no solo los extremos para
  // no perder nada sin aviso: arrastrando desde el encabezado de A hasta el
  // medio de B, el inicio cae afuera de todo pero el rango cruza A entero.
  // Y se exige texto porque el triple click puede dejar el final en el
  // offset 0 del bloque siguiente, que lo toca sin seleccionar nada de el.
  function contenidoSeleccionado(rango) {
    const tocados = [];

    for (const contenedor of document.querySelectorAll(SELECTOR_CONTENIDO)) {
      if (!rango.intersectsNode(contenedor)) continue;

      const recortado = recortarA(rango, contenedor);
      if (recortado.toString().trim() === "") continue;

      tocados.push({ contenedor, rango: recortado });
      if (tocados.length > 1) return null;
    }

    if (tocados.length !== 1) return null;

    const item = tocados[0].contenedor.closest(SELECTOR_CITABLES);

    return item ? { ...tocados[0], item } : null;
  }

  // La cita del plugin mas interna que contiene al nodo, sin salir del
  // contenido del seguimiento.
  function citaAnidadaQueContiene(nodo, contenedor) {
    const elemento =
      nodo.nodeType === Node.ELEMENT_NODE ? nodo : nodo.parentElement;
    let cita = elemento?.closest("blockquote");

    while (cita && contenedor.contains(cita)) {
      if (esCitaDelPlugin(cita)) return cita;
      cita = cita.parentElement?.closest("blockquote");
    }

    return null;
  }

  // Si el usuario selecciono texto de una cita que ya estaba dentro del
  // seguimiento, lo que quiere citar es el original. Se resuelve por el
  // enlace del encabezado de la cita, y solo si el original sigue en la
  // timeline (puede estar filtrado).
  function originalDeCitaAnidada(cita) {
    const enlace = cita.querySelector(SELECTOR_ENLACE_CITA);
    const ancla = enlace?.getAttribute("href")?.match(ANCLA_CITABLE);
    if (!ancla) return null;

    const original = document.getElementById(`${ancla[1]}_${ancla[2]}`);
    if (!original || !original.matches(SELECTOR_CITABLES)) return null;

    return { itemtype: ancla[1], id: ancla[2] };
  }

  // Seleccionando dentro de una cita anidada se puede arrastrar su
  // encabezado ("Citando a X:"), que no es parte del texto citado. En el
  // markup de la 11.2.x el encabezado va en su propio <p>, y en el de
  // versiones anteriores seguido de un <br>: se saca lo que quede vacio al
  // principio en cualquiera de los dos casos.
  function quitarEncabezadosDeCita(envoltorio) {
    envoltorio
      .querySelectorAll(SELECTOR_ENLACE_CITA)
      .forEach((enlace) => (enlace.closest("strong") || enlace).remove());

    while (envoltorio.firstChild) {
      const primero = envoltorio.firstChild;
      const vacio =
        primero.nodeName === "BR" ||
        (primero.nodeType === Node.TEXT_NODE &&
          primero.textContent.trim() === "") ||
        (primero.nodeType === Node.ELEMENT_NODE && esParrafoVacio(primero));

      if (!vacio) break;

      primero.remove();
    }
  }

  // HTML del rango, sin citas anidadas, o null si no queda contenido propio.
  function fragmentoHtml(rango, contenedor, dentroDeCita) {
    let nodo = rango.cloneContents();

    let ancestro = rango.commonAncestorContainer;
    if (ancestro.nodeType !== Node.ELEMENT_NODE) {
      ancestro = ancestro.parentElement;
    }

    // Se sube mientras el ancestro sea estructural, asi una seleccion entre
    // celdas de la misma fila queda como <table><tbody><tr>. Las copias son
    // superficiales: llevan los atributos pero no el resto de los hijos.
    while (
      ancestro &&
      ancestro !== contenedor &&
      ESTRUCTURALES.includes(ancestro.tagName)
    ) {
      const copia = ancestro.cloneNode(false);
      copia.appendChild(nodo);
      nodo = copia;
      ancestro = ancestro.parentElement;
    }

    const envoltorio = document.createElement("div");
    envoltorio.appendChild(nodo);

    if (dentroDeCita) quitarEncabezadosDeCita(envoltorio);

    return podarCitasAnidadas(envoltorio.innerHTML);
  }

  // Devuelve { itemtype, id, html, rect } si la seleccion actual se puede
  // citar, o null.
  function analizarSeleccion() {
    const seleccion = window.getSelection();
    if (!seleccion || seleccion.isCollapsed || seleccion.rangeCount === 0) {
      return null;
    }

    const destino = contenidoSeleccionado(seleccion.getRangeAt(0));
    if (!destino) return null;

    const { contenedor, rango, item } = destino;

    if (rango.toString().trim().length < MIN_CARACTERES_SELECCION) return null;

    let itemtype = item.getAttribute("data-itemtype");
    let id = item.getAttribute("data-items-id");

    // El texto de una cita anidada es de otro autor: se cita al original, y
    // si no se puede resolver no se ofrece, para no atribuirselo al
    // seguimiento que lo contiene.
    const citaAnidada = citaAnidadaQueContiene(
      rango.commonAncestorContainer,
      contenedor,
    );
    if (citaAnidada) {
      const original = originalDeCitaAnidada(citaAnidada);
      if (!original) return null;
      ({ itemtype, id } = original);
    }

    if (!id || !tipoHabilitado(itemtype)) return null;

    // Un item no se cita a si mismo mientras se edita (#52, #54):
    // citarDeTimeline() lo descartaria sin aviso, asi que no se ofrece.
    const edicion = itemEnEdicion();
    if (
      edicion &&
      edicion.getAttribute("data-itemtype") === itemtype &&
      edicion.getAttribute("data-items-id") === id
    ) {
      return null;
    }

    const html = fragmentoHtml(rango, contenedor, citaAnidada !== null);
    if (html === null) return null;

    return { itemtype, id, html, rect: ultimoRectangulo(rango) };
  }

  // El rectangulo de la ultima linea de la seleccion. Se descartan los de
  // ancho cero, que aparecen al final de un parrafo seleccionado entero.
  function ultimoRectangulo(rango) {
    const rects = [...rango.getClientRects()].filter((r) => r.width > 0);

    return rects[rects.length - 1] || rango.getBoundingClientRect();
  }

  function botonFlotante() {
    if (botonSeleccion) return botonSeleccion;

    botonSeleccion = document.createElement("button");
    botonSeleccion.type = "button";
    botonSeleccion.className =
      "btn btn-sm btn-primary opencitaseg-selection-btn";
    botonSeleccion.title = t("Quote selection");
    // Texto como nodo, igual que el boton Citar: con los overrides (#55) lo
    // carga un administrador y no tiene que poder meter HTML.
    const icono = document.createElement("i");
    icono.className = "ti ti-quote";
    botonSeleccion.append(icono, " " + t("Quote"));
    botonSeleccion.hidden = true;

    // Sin esto el mousedown colapsa la seleccion antes del click.
    botonSeleccion.addEventListener("mousedown", (e) => e.preventDefault());

    // En pantallas tactiles el toque puede colapsar la seleccion igual, y el
    // selectionchange resultante esconderia el boton antes de que llegue el
    // click. Mientras se esta pulsando, ese selectionchange se ignora.
    botonSeleccion.addEventListener("pointerdown", () => {
      pulsandoBotonSeleccion = true;
    });
    botonSeleccion.addEventListener("pointercancel", () => {
      pulsandoBotonSeleccion = false;
    });

    botonSeleccion.addEventListener("click", (e) => {
      e.preventDefault();

      const cita = seleccionPendiente;
      ocultarBotonSeleccion();
      if (!cita) return;

      window.getSelection()?.removeAllRanges();
      citarDeTimeline(cita.itemtype, cita.id, cita.html);
    });

    document.body.appendChild(botonSeleccion);

    return botonSeleccion;
  }

  // position: fixed con coordenadas de viewport, centrado bajo el final de la
  // seleccion y sin salirse de la pantalla.
  function mostrarBotonSeleccion(rect) {
    const boton = botonFlotante();
    boton.hidden = false;

    const margen = 8;
    const separacion = 6;
    const anchoVista = document.documentElement.clientWidth;
    const altoVista = document.documentElement.clientHeight;

    const left = Math.max(
      margen,
      Math.min(
        rect.right - boton.offsetWidth / 2,
        anchoVista - boton.offsetWidth - margen,
      ),
    );

    // Abajo de la seleccion salvo que no entre: arriba queda tapado por el
    // menu nativo de seleccion en pantallas tactiles.
    let top = rect.bottom + separacion;
    if (top + boton.offsetHeight > altoVista - margen) {
      top = rect.top - boton.offsetHeight - separacion;
    }

    boton.style.left = `${left}px`;
    boton.style.top = `${top}px`;
  }

  function ocultarBotonSeleccion() {
    seleccionPendiente = null;
    pulsandoBotonSeleccion = false;
    if (botonSeleccion) botonSeleccion.hidden = true;
  }

  function evaluarSeleccion() {
    // La entidad puede apagar solo el boton flotante (is_active_selection):
    // el boton Citar de cada item sigue funcionando igual.
    const cita = citasHabilitadas?.seleccion ? analizarSeleccion() : null;

    if (!cita) {
      ocultarBotonSeleccion();
      return;
    }

    seleccionPendiente = cita;
    mostrarBotonSeleccion(cita.rect);
  }

  document.addEventListener("mouseup", (e) => {
    if (botonSeleccion?.contains(e.target)) return;

    // Un click dentro de una seleccion existente la colapsa recien despues
    // del mouseup.
    setTimeout(evaluarSeleccion, 0);
  });

  // Seleccion con Shift + flechas, Inicio o Fin.
  document.addEventListener("keyup", (e) => {
    if (e.shiftKey || e.key === "Shift") evaluarSeleccion();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") ocultarBotonSeleccion();
  });

  let ultimoPuntero = "mouse";
  let esperaTactil = null;

  document.addEventListener(
    "pointerdown",
    (e) => {
      ultimoPuntero = e.pointerType;
    },
    true,
  );

  document.addEventListener("selectionchange", () => {
    if (pulsandoBotonSeleccion) return;

    const seleccion = window.getSelection();
    if (!seleccion || seleccion.isCollapsed) ocultarBotonSeleccion();

    // En pantallas tactiles la seleccion se ajusta con los manejadores del
    // sistema y no hay un mouseup confiable al terminar.
    if (ultimoPuntero === "touch") {
      clearTimeout(esperaTactil);
      esperaTactil = setTimeout(evaluarSeleccion, 400);
    }
  });

  // El boton es position: fixed y no sigue a la seleccion, asi que cualquier
  // scroll lo esconde. Los eventos scroll no burbujean, pero la captura en
  // document recibe tambien los de los contenedores con scroll propio.
  document.addEventListener("scroll", ocultarBotonSeleccion, {
    capture: true,
    passive: true,
  });
  window.addEventListener("resize", ocultarBotonSeleccion);
  document.addEventListener("copy", ocultarBotonSeleccion);
});

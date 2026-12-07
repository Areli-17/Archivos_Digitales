// Conexión con Supabase y configuración del proyecto
const SUPABASE_URL = "https://ndzjyacetwqznsrsqcnh.supabase.co";
const SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5kemp5YWNldHdxem5zcnNxY25oIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU2MTg0MTksImV4cCI6MjExMTE5NDQxOX0.o3STk7Mlq6ar-XW9xIRoUi1KYCy2KgiNbxh-S1y77-s";
const archivosDB = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const TABLA = "areli_ismerai_alejo_gines";
const BUCKET = "archivos_digitales";
const ALUMNA = "Areli Ismerai Alejo Gines";

// Referencias del DOM
const $ = (id) => document.getElementById(id);
const loginForm = $("login-form");
const registerBtn = $("register-btn");
const authMsg = $("auth-msg");
const logoutBtn = $("logout-btn");
const folderList = $("folder-list");
const currentFolderTitle = $("current-folder-title");
const searchInput = $("search-input");
const docForm = $("doc-form");
const docTitleInput = $("doc-title") || $("doc-name");
const docTypeSelect = $("doc-type");
const docFolderSelect = $("doc-folder");
const docFileInput = $("doc-file");
const submitBtn = $("doc-submit-btn");
const statusMsg = $("status-msg");
const docsContainer = $("docs-container");

let usuarioActual = null;
let carpetaActiva = "ALL";
let documentosCache = [];
let idEditando = null;
let urlActual = null;
let fotoActual = null;

// Normaliza texto (quita acentos y pasa a minúsculas) para buscar sin problemas
function limpiarTexto(valor) {
  return String(valor || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

// Muestra mensajes en login o en el panel principal
function pintarMensaje(el, texto, esError = false) {
  if (!el) return;
  el.textContent = texto;
  el.className = esError ? "mt-3 small fw-semibold text-danger" : "mt-3 small fw-semibold text-success";
}

// Inicia sesión y entra a index.html
async function iniciarSesion(e) {
  e.preventDefault();
  try {
    const email = $("email")?.value.trim() || "";
    const password = $("password")?.value || "";
    const { data, error } = await archivosDB.auth.signInWithPassword({ email, password });
    if (error) throw error;
    usuarioActual = data.session.user;
    location.replace("index.html");
  } catch (err) {
    pintarMensaje(authMsg, `No se pudo iniciar sesión: ${err.message}`, true);
  }
}

// Registra un usuario nuevo en Supabase Auth
async function registrarUsuario() {
  const email = $("email")?.value.trim() || "";
  const password = $("password")?.value || "";
  if (!email || password.length < 6) {
    return pintarMensaje(authMsg, "Ingresa un correo y contraseña de mínimo 6 caracteres.", true);
  }

  try {
    if (registerBtn) registerBtn.disabled = true;
    const { data, error } = await archivosDB.auth.signUp({ email, password });
    if (error) throw error;

    if (data?.session) {
      location.replace("index.html");
    } else {
      pintarMensaje(authMsg, "¡Cuenta creada! Revisa tu correo (si aplica) o inicia sesión.", false);
    }
  } catch (err) {
    pintarMensaje(authMsg, `Error al crear cuenta: ${err.message}`, true);
  } finally {
    if (registerBtn) registerBtn.disabled = false;
  }
}

// Cierra sesión y vuelve a sesion.html
async function cerrarSesion() {
  try {
    await archivosDB.auth.signOut();
  } finally {
    location.replace("sesion.html");
  }
}

// Protege la app (incluyendo la ruta raíz "/" en GitHub Pages) y mantiene la sesión activa
async function verificarSesion() {
  const ruta = location.pathname.toLowerCase();
  const esLogin = ruta.endsWith("/sesion.html") || ruta.endsWith("sesion.html");
  const esApp = !esLogin && (ruta.endsWith("/index.html") || ruta.endsWith("index.html") || ruta.endsWith("/"));

  const { data } = await archivosDB.auth.getSession();
  const sesion = data?.session;

  if (esLogin && sesion) {
    location.replace("index.html");
    return null;
  }

  if (esApp && !sesion) {
    location.replace("sesion.html");
    return null;
  }

  archivosDB.auth.onAuthStateChange((_ev, nuevaSesion) => {
    if (!nuevaSesion && esApp) {
      location.replace("sesion.html");
    }
  });

  return sesion?.user || null;
}

// Sube archivo al bucket y retorna su URL pública
async function subirArchivo(file) {
  const ext = file.name.split(".").pop() || "bin";
  const ruta = `${usuarioActual.id}/${Date.now()}.${ext}`;
  const { error } = await archivosDB.storage.from(BUCKET).upload(ruta, file);
  if (error) throw error;
  return archivosDB.storage.from(BUCKET).getPublicUrl(ruta).data.publicUrl;
}

// Consulta documentos ordenados por fecha de creación
async function cargarDocumentos() {
  try {
    const { data, error } = await archivosDB.from(TABLA).select("*").order("creado_en", { ascending: false });
    if (error) throw error;
    documentosCache = data || [];
    mostrarDocumentos();
  } catch (err) {
    pintarMensaje(statusMsg, `Error al cargar documentos: ${err.message}`, true);
  }
}

// Filtra por carpeta y buscador y dibuja las tarjetas
function mostrarDocumentos() {
  if (!docsContainer) return;
  if (currentFolderTitle) {
    currentFolderTitle.textContent = carpetaActiva === "ALL" ? "Todos los documentos" : carpetaActiva;
  }

  const filtro = limpiarTexto(searchInput?.value);
  const lista = documentosCache.filter((d) => {
    const okCarpeta = carpetaActiva === "ALL" || limpiarTexto(d.carpeta) === limpiarTexto(carpetaActiva);
    if (!okCarpeta) return false;
    if (!filtro) return true;

    const textoRegistro = [d.titulo_archivo, d.tipo_documento, d.carpeta, d.nombre_completo]
      .map(limpiarTexto)
      .join(" ");
    return textoRegistro.includes(filtro);
  });

  if (!lista.length) {
    docsContainer.innerHTML = `<div class="neo-panel p-3 text-muted">No hay archivos para mostrar en esta carpeta.</div>`;
    return;
  }

  docsContainer.innerHTML = lista.map((doc) => {
    const esImg = doc.archivo_url && /\.(jpg|jpeg|png|gif|webp)$/i.test(doc.archivo_url);
    const preview = esImg
      ? `<img src="${doc.archivo_url}" alt="${doc.titulo_archivo}" class="doc-preview-img" />`
      : !doc.archivo_url
      ? `<p class="small text-muted mb-0">Sin archivo adjunto</p>`
      : "";

    return `
      <article class="doc-item-card">
        <div>
          <div class="doc-meta-pills mb-2">
            <span class="doc-pill">${doc.carpeta || "Sin carpeta"}</span>
            <span class="doc-pill">${doc.tipo_documento || "Documento"}</span>
          </div>
          <h3 class="doc-item-title">${doc.titulo_archivo || "Sin título"}</h3>
        </div>
        ${preview}
        <div class="doc-actions">
          ${doc.archivo_url ? `<a href="${doc.archivo_url}" target="_blank" rel="noopener" class="btn btn-sm btn-doc-view">Ver</a>` : ""}
          <button type="button" class="btn btn-sm btn-doc-edit btn-edit" data-id="${doc.id}">Editar</button>
          <button type="button" class="btn btn-sm btn-doc-delete btn-del" data-id="${doc.id}">Eliminar</button>
        </div>
      </article>
    `;
  }).join("");
}

// Carga el documento en el formulario para editarlo
function iniciarEdicion(id) {
  const doc = documentosCache.find((item) => String(item.id) === String(id));
  if (!doc) return;

  idEditando = doc.id;
  urlActual = doc.archivo_url || null;
  fotoActual = doc.foto_url || null;

  if (docTitleInput) docTitleInput.value = doc.titulo_archivo || "";
  if (docTypeSelect) docTypeSelect.value = doc.tipo_documento || "";
  if (docFolderSelect) docFolderSelect.value = doc.carpeta || "Documentos Privados";
  if (docFileInput) docFileInput.value = "";
  if (submitBtn) submitBtn.textContent = "Actualizar";

  docForm?.scrollIntoView({ behavior: "smooth", block: "center" });
}

// Limpia el formulario y sale del modo edición
function resetFormulario() {
  docForm?.reset();
  idEditando = null;
  urlActual = null;
  fotoActual = null;
  if (submitBtn) submitBtn.textContent = "Guardar";
}

// Guarda un documento nuevo (INSERT) o actualiza uno existente (UPDATE)
async function guardarDocumento(e) {
  e.preventDefault();
  if (!usuarioActual) return;

  const titulo = docTitleInput?.value.trim() || "";
  const tipo = docTypeSelect?.value || "";
  const carpeta = docFolderSelect?.value || "Documentos Privados";
  if (!titulo || !tipo) return pintarMensaje(statusMsg, "Completa nombre y tipo.", true);

  try {
    const archivo = docFileInput?.files?.[0] || null;
    const archivoUrl = archivo ? await subirArchivo(archivo) : urlActual;
    const fotoUrl = archivo
      ? (archivo.type.startsWith("image/") ? archivoUrl : null)
      : fotoActual;

    const payload = {
      user_id: usuarioActual.id,
      nombre_completo: ALUMNA,
      tipo_documento: tipo,
      carpeta,
      titulo_archivo: titulo,
      archivo_url: archivoUrl,
      foto_url: fotoUrl
    };

    const query = idEditando
      ? archivosDB.from(TABLA).update(payload).eq("id", idEditando)
      : archivosDB.from(TABLA).insert([payload]);

    const { error } = await query;
    if (error) throw error;

    pintarMensaje(statusMsg, idEditando ? "Documento actualizado." : "Documento guardado.", false);
    resetFormulario();
    await cargarDocumentos();
  } catch (err) {
    pintarMensaje(statusMsg, `Error al guardar: ${err.message}`, true);
  }
}

// Eventos
loginForm?.addEventListener("submit", iniciarSesion);
registerBtn?.addEventListener("click", registrarUsuario);
logoutBtn?.addEventListener("click", cerrarSesion);
docForm?.addEventListener("submit", guardarDocumento);
searchInput?.addEventListener("input", mostrarDocumentos);

folderList?.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-folder]");
  if (!btn) return;
  folderList.querySelectorAll("button").forEach((b) => b.classList.remove("active-folder"));
  btn.classList.add("active-folder");
  carpetaActiva = btn.dataset.folder;
  mostrarDocumentos();
});

docsContainer?.addEventListener("click", async (e) => {
  const editBtn = e.target.closest(".btn-edit");
  if (editBtn) return iniciarEdicion(editBtn.dataset.id);

  const delBtn = e.target.closest(".btn-del");
  if (!delBtn || !confirm("¿Deseas eliminar este documento?")) return;

  try {
    const { error } = await archivosDB.from(TABLA).delete().eq("id", delBtn.dataset.id);
    if (error) throw error;
    if (String(idEditando) === String(delBtn.dataset.id)) resetFormulario();
    pintarMensaje(statusMsg, "Documento eliminado.", false);
    await cargarDocumentos();
  } catch (err) {
    pintarMensaje(statusMsg, `Error al eliminar: ${err.message}`, true);
  }
});

// Inicio de la aplicación
(async function init() {
  usuarioActual = await verificarSesion();
  if (usuarioActual && docsContainer) await cargarDocumentos();
})();
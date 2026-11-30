# FullCap Desk — Extensión para Chrome y Edge

> Desarrollado por **Jesus Faustino Hernandez Conde** · GitHub: [@jesusfhdzcnd-ML](https://github.com/jesusfhdzcnd-ML) · Repositorio: [fullcap-desk-extension](https://github.com/jesusfhdzcnd-ML/fullcap-desk-extension)

Extensión Manifest V3 compatible con **Google Chrome** y **Microsoft Edge** (en **Windows** y **macOS**) capaz de capturar en una sola imagen continua:

1. **Toda la página web desplazable** (incluyendo contenedores SPA con desplazamiento interno).
2. **La barra superior del navegador (Hudbar)**: pestañas abiertas, barra de URL/direcciones, marcadores, pestañas verticales/barra lateral de Edge y barra de menú de macOS.
3. **La barra de tareas del sistema operativo**: barra de tareas de Windows o Dock de macOS.

Guías de uso incluidas en el repositorio:
- [Guía de Uso en Español (PDF)](./Guia_Uso_FullCap_Desk.pdf)
- [User Guide in English (PDF)](./FullCap_Desk_User_Guide_EN.pdf)

---

## Instalación en Google Chrome

1. Clona o descarga este repositorio (`git clone https://github.com/jesusfhdzcnd-ML/fullcap-desk-extension.git`).
2. Abre Google Chrome y ve a `chrome://extensions`.
3. Activa el interruptor **Modo de desarrollador** (esquina superior derecha).
4. Haz clic en **Cargar descomprimida**.
5. Selecciona la carpeta del repositorio (`fullcap-desk-extension`).
6. *(Opcional)* Haz clic en **Detalles** de la extensión y activa **Permitir acceso a las URL de archivo** si deseas capturar archivos `.html` locales (`file://`).
7. Fija el icono de **FullCap Desk** en la barra de herramientas para acceso rápido.

## Instalación en Microsoft Edge

1. Clona o descarga este repositorio (`git clone https://github.com/jesusfhdzcnd-ML/fullcap-desk-extension.git`).
2. Abre Microsoft Edge y ve a `edge://extensions`.
3. Activa **Modo de desarrollador** en el panel lateral izquierdo (o parte superior).
4. Haz clic en **Cargar desempaquetada**.
5. Selecciona la carpeta del repositorio (`fullcap-desk-extension`).
6. *(Opcional)* Haz clic en **Detalles** y activa **Permitir el acceso a las direcciones URL de archivo** para capturar archivos `file://` locales.

---

## Permisos requeridos en macOS

Si utilizas la extensión en **macOS**, el sistema operativo requiere permiso explícito para capturar la barra de menú, el Dock y la ventana completa del navegador:

1. Abre **Ajustes del Sistema** → **Privacidad y seguridad** → **Grabación de pantalla y audio del sistema**.
2. Activa el interruptor para **Google Chrome** y/o **Microsoft Edge**.
3. Reinicia el navegador si macOS lo solicita.

---

## Cómo usar la extensión

### Modos de captura

Haz clic en el icono de **FullCap Desk** (o presiona **`Alt+Shift+S`** para lanzar el modo completo directamente):

- **Capturar Página Completa + Hudbar + Barra de tareas** *(Principal)*:
  1. Cuando el navegador abra el diálogo para compartir pantalla, selecciona la pestaña **"Toda la pantalla"** (o *Entire Screen*) y elige el monitor donde está abierta la ventana.
  2. La extensión captura el escritorio completo (hudbar + barra de tareas) y después desplaza automáticamente toda la página web de arriba a abajo sin mostrar barras ni superposiciones invasivas (el progreso se muestra únicamente en el icono de la extensión).
- **Solo Página Completa**: captura únicamente el contenido desplazable de la página web sin pedir selector de pantalla.
- **Solo Pantalla Visible**: captura instantáneamente lo visible en el monitor (hudbar + viewport actual + barra de tareas) sin desplazar la página.

### Opciones configurables

- **Ocultar elementos fijos/sticky repetidos**: mantiene cabeceras fijas solo en el bloque superior y evita que barras o menús `fixed`/`sticky` se dupliquen a lo largo de la página.
- **Espera por desplazamiento**: `550 ms` (rápido), `800 ms` (estándar) o `1200 ms` (para páginas pesadas o con carga diferida de imágenes).
- **Formato rápido predeterminado**: resalta tu formato favorito en la vista previa (`PNG`, `JPG` o `WebP`).

### Traducción de página

En el panel **Traducción de página** del popup (visible sin desplazarse y sin claves API):

- **Traducir al Inglés (EN) / Traducir al Español (ES)**: botones directos en 1 clic que traducen la página actual al instante y dejan ese idioma seleccionado como destino.
- **Otros idiomas y Restaurar original**: permite elegir otro idioma (Portugués, Francés, Alemán, Italiano, Japonés, Chino simplificado, Coreano o Ruso), traducir con **Traducir** o restaurar el texto original con **Original**.
- **Traducir automáticamente antes de capturar**: si la página está en otro idioma respecto al idioma destino elegido, la traduce automáticamente antes de medir la altura y tomar la captura completa.
- **Auto-traducir páginas al cargar**: detecta automáticamente el idioma de cada página que abres y traduce contenido estático y dinámico que aparezca en pantalla.

### Viñetas, pestañas y acordeones

En el panel **Viñetas, pestañas y acordeones** del popup:

- **Desplegar viñetas ahora / Contraer**: abre bloques `<details>`, acordeones ARIA/Radix/Bootstrap/React (como `Specifications ⌄`), viñetas clicables con flecha y pestañas de contenido de producto (como `Description | Characteristics`, revelando las pestañas inactivas debajo con su título), evitando menús de navegación, enlaces externos y botones de compra/sesión.
- **Desplegar automáticamente antes de capturar** *(activado por defecto)*: expande automáticamente viñetas, acordeones y pestañas de contenido antes de traducir y antes de medir/capturar toda la página.
- **Auto-desplegar al abrir páginas**: despliega automáticamente las viñetas y pestañas al terminar de cargar cualquier sitio web.

---

## Vista previa interactiva y exportación

Al finalizar, se abrirá automáticamente la pestaña de vista previa con controles en vivo (sin volver a capturar):

- **Capas visibles**: activa o desactiva **Hudbar (Pestañas + URL)**, **Barra de tareas / Dock** y **Recortar al ancho de la ventana**.
- **Ajuste fino de uniones (`±30 px`)**: afina al píxel la línea de unión superior o inferior si tu tema del navegador tiene bordes personalizados.
- **Zoom**: `Ajustar`, `100%`, `-` y `+`.
- **Exportación**: **Descargar PNG**, **Descargar JPG**, **Descargar WebP**, **Descargar PDF** (documento PDF continuo) y **Copiar al portapapeles**.

---

### Comentarios Project Spark (`Alt+Shift+C`)

Panel flotante aislado en Shadow DOM (`notranslate`) para generar y pegar directamente en formularios (incluyendo React/Cosmo):

- Flujos **Normal**, **SparkCV**, **NEM** y **Cosmo** con plantillas estandarizadas (`Exact Match`, `Incorrect Match`, `Not found`, `Not Sure`, `Comp 404` / `WM 404`, variantes/escalas y `Out of stock: WM / OC`).
- Generación automática simultánea de **Comment**, **Note** (palabras clave separadas con `|`) y **Explanation / supporting comments** en **SparkCV** y **Cosmo**, además de criterios en vivo de **NEW CV** (`Availability`, `Price Point`, `Brand Check`, `Seller/Publisher`).

---

## Solución de problemas

- **Aviso de "monitor no coincidente"**: ocurre si tienes varios monitores y en el selector del navegador elegiste una pantalla distinta a la que contiene la ventana activa. Vuelve a capturar eligiendo el monitor donde se encuentra la pestaña.
- **Páginas internas (`chrome://`, `edge://`, Chrome Web Store)**: por seguridad del navegador, ninguna extensión puede inyectar scripts ni desplazar páginas internas del sistema; en esas pestañas la extensión captura automáticamente la **pantalla visible** completa (hudbar + contenido visible + barra de tareas).
- **Páginas `http://` sin HTTPS o archivos `file://`**: la extensión abre automáticamente una pequeña ventana auxiliar segura (*Modo Puente*) para obtener la captura de pantalla y enfoca de nuevo tu ventana original antes de tomar el fotograma, cerrando la ventana auxiliar al instante.

---

## Autor

**Jesus Faustino Hernandez Conde**
GitHub: [https://github.com/jesusfhdzcnd-ML](https://github.com/jesusfhdzcnd-ML)

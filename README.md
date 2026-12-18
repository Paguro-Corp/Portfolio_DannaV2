# Danna — AI Creator & Creative Production Portfolio

Publicado en **https://paguro-corp.github.io/Portfolio_DannaV2/**

Sitio web estático (HTML, CSS y JavaScript sin frameworks) en el que **el portafolio es la página web**.
Cada una de las 21 páginas del portafolio (01 Cover … 20 Let's Talk On Upwork, con 11A y 11B) está
reconstruida como una sección propia, a sangre completa, con su fondo, su tipografía, su composición y su
espacio negativo originales. Las secciones se suceden con scroll vertical, sin marcos, numeración de
diapositivas ni interfaz de visor.

- **Texto real y seleccionable**, con las mismas tipografías del master (Source Serif 4, Inter Tight,
  Courier Prime y WindSong).
- **Imágenes independientes**, sin recortar ni deformar: cada foto se sirve aparte, en WebP y en varios
  tamaños.
- **Videos integrados en su lugar dentro del diseño**: portada, 11A, 11B y 13.
- **Animaciones distintas por sección**: máscaras, revelados de texto, parallax suave y trazos que se
  dibujan. Respetan la preferencia de movimiento reducido.
- **En móvil la composición se reorganiza**: el texto vuelve a fluir a un tamaño legible, las fotos
  forman cuadrículas o carruseles horizontales y los bloques cambian de orden. No es la diapositiva
  reducida.

## Ver el sitio en tu computadora

Necesitas Node.js 18 o superior.

```powershell
node tools/serve.js 8080
```

Abre http://localhost:8080. Conviene usar el servidor en lugar de abrir `index.html` con doble clic:
los navegadores bloquean algunas fuentes y videos cuando la página se abre como archivo local.

## Botón de contacto

El botón final de la sección de contacto dice **«Write me at: danna.28.olarte@gmail.com»** y abre un
correo nuevo a esa dirección. Conserva el contorno, las esquinas redondeadas y la tipografía del botón
original, y se ensancha alrededor del mismo centro para que quepa el texto. En móvil el texto se parte
en dos líneas.

El texto y el destino están en `tools/site.json`, en el bloque `"cls": "cta"` de la sección de
contacto (`"text"` y `"href"`). Después de cambiarlos, ejecuta `npm run html`.

`site.config.js` conserva el campo `upworkUrl` por si más adelante algún enlace vuelve a apuntar a
Upwork (`"href": "@upwork"`). Ahora mismo ningún enlace lo usa.

## Estructura

```
index.html            página generada (no se edita a mano)
site.config.js        configuración editable (URL de Upwork, hoy sin uso)
404.html              página de error
css/site.css          diseño: escritorio, móvil, tableta, videos, navegación y animaciones
css/fonts.css         generado: las tipografías del master
js/main.js            navegación, animaciones al hacer scroll, parallax y videos
assets/img/           fotos en WebP (480–2800 px), generadas desde el master
assets/media/         videos optimizados (MP4 H.264 y el WebM original del 13)
assets/fonts/         tipografías en WOFF2
assets/meta/          favicon, iconos e imagen para redes sociales (og-image.jpg)
tools/                herramientas de construcción (no se publican)
  site.json           definición de cada sección: bloques, animaciones, enlaces y videos
  build.js            genera index.html, las imágenes y las fuentes
  videos.js           genera las versiones web de los videos
  serve.js            servidor local
  lib/svg.js          lector de los SVG editables
```

## De dónde sale el contenido

La fuente es el master editable, que nunca se modifica:

```
Portfolio_Upwork_V3/04_Master_Editable/
  svg/        una página por archivo (P01_portada_VIDEO.svg … P14_contacto.svg)
  fonts/      tipografías
  recursos/   imágenes
Portfolio_Upwork_V3/03_Video_Source_Files/   videos originales
```

`tools/build.js` lee cada SVG: textos, posiciones, tamaños, rotaciones, recortes, sombras y vectores.
Con eso escribe la sección en HTML. En escritorio cada elemento conserva la posición exacta del diseño
original, escalada al ancho de la pantalla. En móvil, las reglas de `tools/site.json` deciden qué
textos vuelven a fluir, qué grupos se convierten en cuadrícula o carrusel y qué detalles decorativos se
ocultan.

## Actualizar el contenido

Prepara las herramientas una sola vez:

```powershell
cd tools; npm install
```

| Quiero… | Hago… |
|---|---|
| Corregir un texto | Edítalo en el SVG del master y ejecuta `npm run html` |
| Cambiar una foto | Reemplaza el archivo en `recursos/` (mismo nombre) y ejecuta `npm run build` |
| Mover o redimensionar algo | Cámbialo en el SVG del master y ejecuta `npm run build` |
| Cambiar una animación, un enlace o el orden en móvil | Edita la sección en `tools/site.json` y ejecuta `npm run html` |
| Rehacer los videos | `npm run videos` (necesita ffmpeg con libx264: `node videos.js --ffmpeg C:\ruta\ffmpeg.exe`) |
| Comprobar que no falta ningún archivo ni enlace | `npm run verify` |

Comandos (desde `tools/`):

- `npm run build`: secciones, imágenes WebP y fuentes. Solo recodifica lo que cambió; con
  `npm run build:force` lo rehace todo.
- `npm run html`: solo `index.html`, en unos 2 segundos.
- `npm run verify`: revisa cada `src`, `href`, `poster`, `srcset` y ancla interna.
- `npm run serve`: servidor local en el puerto 8080.

### Campos de `tools/site.json`

Cada sección tiene:

- `id`: el ancla de la sección, por ejemplo `#about-me`.
- `svg`: la página del master.
- `title`: el nombre accesible de la sección.
- `blocks`: los bloques.

Campos de cada bloque:

- `k`: tipo de bloque (`text`, `unit`, `group` o `link`).
- `r`: los elementos del SVG que lo forman, por orden de pintado o por id.
- `a`: la animación (`title`, `mask-up`, `split-left`, `stagger`, `draw`, `float`, …).
- `par`: intensidad de parallax.
- `cls`: el comportamiento en móvil (`mgrid2`, `mgrid3`, `masonry`, `mscroll`, `toolkit`, `pills`, …).
- `m`: ajustes de móvil (`bleed`, `band`, `w`, `align`, `pan`).
- `video`: los datos del video del bloque.
- `href`: el enlace del bloque. `"@upwork"` usa la URL de `site.config.js`.
- `text`: en un enlace, reemplaza el texto del master (así se hizo el botón del correo).

## Videos

| Sección | Video | Archivos |
|---|---|---|
| 01 Cover | extracto de 19 s del film automotriz | `cover-1942.mp4` (escritorio), `cover-1280.mp4` (móvil) |
| 11A | Cinematic Automotive Storytelling (1:15) | `automotive-1942.mp4`, `automotive-1280.mp4` |
| 11B | From Concept to Campaign (0:43, vertical) | `campaign.mp4` (original, optimizado para streaming) |
| 13 | Consumer Product Advertising (0:15, 1:1) | `product.webm` (original) y `product-640.mp4` (Safari) |

Comportamiento:

- Cada video se reproduce **en silencio y en bucle** cuando ocupa la mayor parte de la pantalla, y se
  pausa al salir de ella.
- **Solo suena un video a la vez**: si empieza otro, el anterior se pausa.
- La marca **PLAY · duración** del diseño original es el botón para reproducir **con sonido**. Después
  aparece una barra discreta con reproducir/pausa, sonido, progreso y pantalla completa.
- Si el navegador bloquea la reproducción automática, o si el usuario pidió menos movimiento o activó
  el ahorro de datos, los videos esperan a que se pulse PLAY.
- Los videos de escritorio solo se descargan en pantallas de 900 px o más. Los que no son de portada
  no se descargan hasta que se reproducen.

## Publicar

El sitio es estático: se publica la carpeta tal cual, sin paso de compilación. Pesa unos 113 MB, de
los cuales 102 MB son videos; el archivo más grande ocupa 42 MB.

`site.url` en `tools/site.json` es la dirección pública (hoy la de GitHub Pages). Con ella se
escriben la URL canónica y la imagen para redes sociales. Si cambias de dominio, actualízala y ejecuta
`npm run html`.

Todas las rutas del sitio son relativas, así que funciona igual en la raíz de un dominio o en una
subcarpeta como `/Portfolio_DannaV2/`. La página 404 detecta la subcarpeta por su cuenta.

### GitHub Pages (publicación actual)

- Repositorio: https://github.com/Paguro-Corp/Portfolio_DannaV2, rama `main`, carpeta raíz.
- Para actualizar, haz commit en `main` y súbelo; GitHub Pages vuelve a publicar en uno o dos minutos.
- `.nojekyll` evita que GitHub procese el sitio con Jekyll. `.gitignore` excluye
  `tools/node_modules`, archivos de entorno, credenciales y temporales.
- No se usa Git LFS: GitHub Pages no sirve archivos de LFS. Todos los archivos pesan menos de 50 MB.
- La carpeta `tools/` también se publica. No contiene datos privados, solo el código de construcción.

### Otras opciones

- **Netlify**: arrastra la carpeta en app.netlify.com/drop, o conecta el repositorio. `netlify.toml` ya
  define la caché y bloquea `/tools`.
- **Vercel**: `vercel deploy` desde esta carpeta. `vercel.json` define la caché y `.vercelignore`
  excluye `tools/`.

## Control de calidad realizado

- **Escritorio a 1400 px**: cada sección se comparó píxel a píxel con la página original exportada.
  Las 21 secciones coinciden, con una diferencia media de 1,9 a 4,4 sobre 255. Las diferencias son
  intencionales: la navegación tiene enlaces reales, se quitó el folio de página y los videos se
  reproducen.
- **Móvil (390 px)**: revisión visual de las 21 secciones. **Tableta (768 px)**: revisión de una muestra
  de secciones (portada, What I do, personajes, campañas, How we work y contacto).
- Pruebas hechas en Chrome, también en modo móvil. Falta probar en un iPhone o iPad reales con Safari.
- **Navegador real**: probadas la reproducción automática, que suene un solo video a la vez, la pausa
  al salir de pantalla, el sonido, el botón PLAY, el menú móvil, los enlaces internos y el cambio de
  color de la navegación según el fondo.
- `npm run verify`: 236 referencias y todas las anclas, sin faltantes. Las mayúsculas y minúsculas de
  cada ruta coinciden con los nombres de archivo.

# Git Bubbles

Fondo de escritorio animado para Windows que convierte **tus proyectos** en una galaxia de burbujas luminosas. Puede leer tus repositorios locales, mostrar tu perfil completo de GitHub (incluidos los privados con un token) o consultar un repositorio concreto. Cada proyecto tiene su color, cada commit es una burbuja que late y cada nodo abre su página real de GitHub con un clic. En el modo local, el clic del proyecto abre además su carpeta en Visual Studio Code.

![Vista previa de Git Bubbles](docs/preview.jpg)

## Qué incluye

- **Modo local**: lee la carpeta donde tienes tus repositorios y muestra cada proyecto como una burbuja con su cadena de commits.
- **Modo perfil**: lista los repositorios de tu cuenta de GitHub. Con un token se incluyen los privados; sin token solo se ven los públicos.
- **Modo repositorio**: consulta un repositorio concreto con la API REST.
- **Proyectos añadidos**: botón en Ajustes para sumar cualquier repositorio de GitHub al modo local o al perfil, con su actividad real. También se pueden indicar desde **Personalizar** de Lively.
- **Modo limpio**: casillas para ocultar el HUD, la leyenda y las etiquetas y dejar solo las burbujas.
- **Gestión del token**: se puede mostrar, borrar y decidir si se guarda en el equipo o solo en memoria.
- **Calidad adaptativa**: si los fotogramas caen de forma sostenida, baja la resolución interna; cuando sobra rendimiento, la recupera.
- Caché local con ETag, actualización incremental y estrellas separadas cuando el perfil supera el límite de proyectos por estrella.
- Simulación de fuerzas continua: gravedad suave, repulsión, muelles, deriva orgánica y sectores en espiral por proyecto.
- Estética espacial con halos tenues, núcleos luminosos, campo de estrellas, enlaces que ondulan y etiquetas legibles. El halo fuerte se enciende solo al pasar el cursor por una burbuja.
- Tooltip con mensaje, autor y fecha del commit; clic para abrir GitHub y, en proyectos locales, también VS Code.
- Panel de ajustes integrado, parámetros de URL y soporte de propiedades de Lively.
- Diseño adaptable a 1080p, 1440p, 4K y pantallas verticales.
- Rendimiento cuidado: resolución de render ajustable (1×–3×, 2× por defecto), calidad adaptativa, opción de 30 fps, pausa al ocultar la ventana y respeto por `prefers-reduced-motion`.
- Fuente Sora incluida en local; no se necesita conexión para cargar la tipografía.

## Requisitos

- Node.js 20.19 o superior (o 22.12 y superiores) y npm.
- Git instalado y disponible en el `PATH` para generar el snapshot local.
- Windows para usar el fondo con [Lively Wallpaper](https://github.com/rocksdanister/lively). También se puede abrir en cualquier navegador moderno.

## Desarrollo

```bash
cd git-bubbles
npm install
npm run dev
```

Abre la dirección que muestra Vite (normalmente `http://localhost:5173`). `npm run dev` ejecuta antes `npm run snapshot`, así que la lista de proyectos locales se actualiza al arrancar.

## Tus proyectos locales

El modo local es el que se usa por defecto. La app parte de una instantánea que se genera escaneando las carpetas de tus repositorios:

```bash
npm run snapshot
```

El comando busca subcarpetas con `.git`, lee el remoto `origin`, la rama actual y los últimos commits, y guarda el resultado en `public/projects.json` y en `src/data/projects-snapshot.json`. `npm run build` incrusta esa segunda copia dentro del propio `index.html`, de modo que el fondo funciona desde `file://` sin peticiones locales que el navegador pueda bloquear.

Por defecto se escanea la carpeta que está dos niveles por encima del proyecto. En esta instalación es:

```text
C:\Users\Jorge Martinez\Documents\GitHub
```

Si tus proyectos están en otra ruta, indícala antes de generar el snapshot:

```powershell
$env:GIT_BUBBLES_PROJECTS = "D:\Mis Proyectos"
npm run snapshot
```

También puedes limitar cuántos commits guarda el generador:

```powershell
$env:GIT_BUBBLES_COMMITS = "30"
npm run snapshot
```

Para actualizar la lista después de crear, borrar o mover proyectos:

```bash
npm run snapshot
npm run build
```

> `public/projects.json` y `src/data/projects-snapshot.json` contienen nombres de repositorios, mensajes y autores de commits. Por eso están en `.gitignore`: no se suben al repositorio del proyecto. La copia de `src/data/` se incrusta en `dist/index.html` para que Lively no dependa de archivos externos.

### Cómo se representa

- La burbuja central es tu perfil de GitHub, deducido del propietario de los remotos.
- Cada burbuja de proyecto abre su repositorio y, si es local, su carpeta en VS Code.
- Cada burbuja de commit abre el commit concreto.
- En el modo local no se hace ninguna petición a la API de GitHub; todo sale del snapshot. La excepción son los proyectos añadidos a mano, que sí se consultan en GitHub.

## Perfil de GitHub (público y privado)

En **Ajustes → Fuente de datos → Perfil de GitHub** se consulta `https://api.github.com/users/TU_USUARIO/repos` y se muestran los repositorios como proyectos. El modo local sigue siendo el predeterminado.

Por defecto:

- Se excluyen los **forks** y los repositorios **archivados**. Los forks se pueden incluir con la casilla correspondiente.
- Se excluye el repositorio especial `usuario/usuario` (el README del perfil). La burbuja central ya abre ese perfil.
- Se muestran como máximo **40 proyectos**, ordenados por actividad reciente. El límite se puede subir hasta 60.
- Los proyectos se reparten en **estrellas** de **20 en 20** por defecto. Al superar los 20 aparece una segunda estrella; si preferís grupos de 10, cambiá **Proyectos por estrella** a 10.

### Crear el token para ver repos privados

1. Abre [github.com/settings/tokens](https://github.com/settings/tokens) y crea un **token clásico** (Generate new token → Generate new token (classic)).
2. Marca el alcance **`repo`**. Es el permiso de lectura que permite listar repositorios privados y sus commits.
3. Genera el token y cópialo en el momento: GitHub no lo vuelve a mostrar.
4. En Git Bubbles abre **Ajustes**, elige **Perfil de GitHub**, pega el usuario y el token, y guarda.
5. En Lively, pega el token en **Personalizar → Token de GitHub**.

> El token se guarda solo en `localStorage` de este equipo y se envía únicamente a `api.github.com` mediante la cabecera `Authorization`. No se escribe en `projects.json`, no se muestra en pantalla y no se incluye en las URLs que genera la app. No compartas una URL con `?token=...`.

Sin token, GitHub solo devuelve repositorios públicos. Si tu cuenta no tiene ninguno visible (aparte del README del perfil), la app muestra un aviso para que añadas el token.

### Caché y cuota del perfil

La primera carga del perfil consume una petición para la ficha del usuario, otra para la lista de repositorios y una por cada repositorio para pedir sus commits. En las siguientes actualizaciones:

- La lista usa `If-None-Match`; un `304` no vuelve a descargar los datos.
- Si `pushed_at` de un repositorio no cambió, se reutilizan sus commits sin pedirlos de nuevo.
- Se conserva la última copia buena si falla la red o la cuota.

Con 40 proyectos y 14 commits cada uno, la primera carga ronda las 42 peticiones. Un token con permiso `repo` permite 5.000 peticiones por hora; sin token el límite es de 60 por hora, así que el modo perfil sin token está pensado para cuentas con pocos repositorios públicos.

## Añadir proyectos de GitHub

En **Ajustes → Añadir proyecto de GitHub** puedes sumar repositorios que no estén en la carpeta local ni en tu perfil. Acepta `usuario/proyecto` o una URL completa.

1. Escribe el repositorio y pulsa **Añadir**. Se añade a la lista de pendientes.
2. Si el repositorio es privado, pega también el token en el mismo panel.
3. Pulsa **Guardar**. Git Bubbles consulta la API de GitHub (metadatos y últimos commits) y dibuja una burbuja nueva con su cadena de actividad.
4. Para quitarlo, pulsa la **×** de su fila y guarda los ajustes.

Los proyectos añadidos:

- Se guardan en `localStorage`, junto al resto de ajustes, y aparecen tanto en el modo local como en el de perfil.
- Se consultan con la misma caché por ETag y `pushed_at` que el perfil, así que las actualizaciones no repiten peticiones que no cambiaron.
- Se deduplican: si el repositorio ya está en la lista local o en el perfil, no se dibuja dos veces.
- En el modo perfil se agrupan en una estrella extra llamada **Añadidos**.
- Conservan su última copia en el equipo si GitHub falla o no hay conexión, y muestran un aviso si el repositorio no existe o el token no tiene acceso.

> El botón vive en el panel de Ajustes del propio fondo (el engranaje) y también hay un campo equivalente en **Personalizar → Proyectos añadidos**. El panel permite añadir y quitar con botones; el campo de Lively acepta una lista separada por comas (`usuario/repo, usuario/repo`). Si el campo de Lively está vacío, se conserva la lista guardada desde el panel.

## Modo limpio y gestión del token

En **Ajustes → Interfaz** puedes ocultar el HUD, la leyenda y las etiquetas de las burbujas. El engranaje sigue apareciendo al mover el ratón, así que siempre puedes recuperar la interfaz. Estas opciones también están en **Personalizar** de Lively.

El token de GitHub se puede:

- **Mostrar u ocultar** mientras está en el campo, con el botón del propio campo.
- **Borrar** con el botón **Borrar token**, sin tocar el resto de ajustes.
- **Guardar o no** con la casilla **Guardar el token en este equipo**. Si la desactivas, el token vive solo en memoria: se usa durante la sesión actual y desaparece al cerrar el fondo. En Lively equivale a desactivar **Guardar el token en este equipo**.

> Aunque el token no se guarde, sigue enviándose únicamente a `api.github.com` mediante la cabecera `Authorization`. No aparece en la URL, en los registros ni en los datos del proyecto. Si sospechas que se ha expuesto, revócalo en [github.com/settings/tokens](https://github.com/settings/tokens).

## Compilar

```bash
npm run build
npm run preview
```

`npm run build` ejecuta `npm run snapshot` antes de compilar, de modo que `dist/` incluye la lista más reciente de proyectos.

El resultado queda en `dist/` como un `index.html` autocontenido: JavaScript, CSS, fuente Sora y la lista de proyectos van incrustados. También se genera `dist/Git-Bubbles.zip`, el paquete que conviene importar en Lively.

`npm run preview` sirve una vista previa por HTTP. Además, `dist/index.html` ya se puede abrir directamente con doble clic: no quedan módulos, hojas de estilo ni fuentes externas que Chrome bloquee desde `file://`.

## Pruebas

```bash
npm test
npm run test:smoke
```

`npm test` ejecuta las pruebas de la lógica pura con el runner integrado de Node: fusión de proyectos añadidos, estrellas del perfil, snapshot local, normalización de commits, ajustes (incluido el token y la lista de proyectos) y el contrato de arranque de Lively.

`npm run test:smoke` abre `dist/index.html` desde `file://` con Playwright y comprueba que el canvas se dibuja al menos a 2×, que los controles nuevos existen, que el modo limpio se guarda, que el token se puede borrar tanto en el perfil como en modo local y que se puede añadir y quitar un proyecto. Requiere haber compilado antes y tener Playwright instalado (`npm i -D playwright`). Si no está disponible, la prueba se omite sin fallar. También puedes indicar una copia concreta con la variable `PLAYWRIGHT_MODULE`.

`npm run test:all` encadena ambas.

## Instalar en Lively Wallpaper

### 1. Instalar Lively

Lively Wallpaper es gratuito y open source. Hay dos formas:

**Microsoft Store (recomendada):**

1. Abre la app **Microsoft Store**.
2. Busca **Lively Wallpaper** (editor: rocksdanister).
3. Pulsa **Obtener** e instálala.
4. Ábrela desde el menú Inicio.

**Instalador directo:**

1. Entra en [rocksdanister.com/lively](https://www.rocksdanister.com/lively/) o en [github.com/rocksdanister/lively/releases](https://github.com/rocksdanister/lively/releases).
2. Descarga el instalador más reciente (`.exe`).
3. Ejecútalo y completa la instalación.

También se puede instalar desde PowerShell con `winget`:

```powershell
winget install --id rocksdanister.LivelyWallpaper -e --accept-source-agreements --accept-package-agreements
```

> Lively necesita Windows 10 u 11. En algunas versiones pide instalar WebView2; acepta si lo solicita. Git Bubbles es un fondo **web**, así que no necesita plugins adicionales.

### 2. Cargar Git Bubbles

1. Compila el proyecto con `npm run build`.
2. **Forma recomendada:** ejecuta `npm run install:lively`. El script extrae `dist/Git-Bubbles.zip` en la biblioteca de Lively, elimina entradas viejas del ZIP usado como URL y aplica la tarjeta correcta automáticamente. Funciona con Lively abierto o cerrado.
3. **Forma manual:** abre Lively Wallpaper, pulsa **Añadir fondo** → **Seleccionar un archivo** y elige `dist/Git-Bubbles.zip`. No uses el campo de URL ni la opción **Avanzado**. Lively importa el paquete pero no lo aplica solo: haz doble clic en la tarjeta **Git Bubbles** o usa **Aplicar**.
4. Haz clic derecho en la miniatura y abre **Personalizar** para elegir la fuente, el usuario o repositorio, el token, los proyectos añadidos, la interfaz, la calidad adaptativa, los proyectos por estrella, los commits, la velocidad o el brillo.

> Importa el **ZIP**, no `index.html` suelto. Un HTML aislado se añade como página web y Lively no encuentra `LivelyInfo.json` ni `LivelyProperties.json`, por lo que **Personalizar** aparece desactivado. Si ya añadiste `dist/index.html`, elimina esa entrada de la biblioteca antes de importar el ZIP.

> Si la pantalla queda **negra/oscura**, seguramente Lively añadió el ZIP como URL o como fondo de tipo aplicación. En su log aparece `Setting wallpaper: Git-Bubbles.zip.`, `Opening address: ...Git-Bubbles.zip` y `WebView navigation failed`. Un ZIP no se puede cargar como página web. Ejecuta `npm run install:lively` para restaurar la entrada correcta; el script también limpia la URL mala que Lively guarda para el diálogo **Añadir fondo**.

El ZIP contiene `LivelyInfo.json`, `LivelyProperties.json`, `index.html`, `thumbnail.jpg` y `favicon.svg`. `LivelyInfo.json` presenta la ficha y `LivelyProperties.json` define los controles de **Personalizar**. El paquete se genera automáticamente al final de `npm run build`.

> Git Bubbles es un fondo web (`Type: 1`) autocontenido. Después de recompilar, ejecuta `npm run install:lively` para actualizar la copia que usa Lively; volver a importar el ZIP a mano también funciona, pero el instalador evita duplicados y entradas negras.

### Propiedades de Lively

`public/LivelyProperties.json` define los controles que aparecen en **Personalizar**:

| Propiedad | Tipo | Efecto |
| --- | --- | --- |
| `source` | desplegable | `Mis proyectos locales`, `Perfil de GitHub` o `Repositorio de GitHub`. |
| `profileUser` | texto | Usuario de GitHub para el modo perfil. |
| `repo` | texto | Repositorio en formato `usuario/proyecto` (solo modo repositorio). |
| `token` | texto | Token de GitHub. Necesario para repos privados y para ampliar la cuota. |
| `persistToken` | casilla | Guarda el token en el equipo. Si se desactiva, solo vive en memoria. |
| `customRepos` | texto | Proyectos añadidos separados por comas. Vacío conserva la lista del panel. |
| `includeForks` | casilla | Incluye forks en el perfil (desactivado por defecto). |
| `maxRepos` | deslizador | Máximo total de proyectos del perfil (1–60, por defecto 40). |
| `perStar` | deslizador | Proyectos por estrella (5–30, por defecto 20). |
| `branches` | deslizador | Máximo de proyectos (modo local) o de ramas (modo repositorio), 1–12. |
| `commits` | deslizador | Commits por proyecto o por rama, 1–40. |
| `refresh` | deslizador | Minutos entre actualizaciones (1–120). |
| `renderScale` | deslizador | Mínimo de píxeles por píxel CSS: 1–3, por defecto 2. |
| `adaptiveQuality` | casilla | Baja la resolución interna si el rendimiento cae y la recupera cuando hay margen. |
| `showHud` | casilla | Muestra el estado del perfil y de la última actualización. |
| `showLegend` | casilla | Muestra la leyenda de proyectos. |
| `showLabels` | casilla | Dibuja los nombres sobre las burbujas. |
| `speed` | deslizador | Velocidad de la deriva y del pulso (0,25–2). |
| `glow` | deslizador | Intensidad del halo (0,4–2). |

Lively llama a `window.livelyPropertyListener(nombre, valor)` cada vez que mueves un control. Git Bubbles escucha esa función desde el arranque, incluso si Lively envía los valores antes de que Vue monte la aplicación.

## Configuración

El orden de prioridad es:

1. Parámetros de la URL.
2. Valores enviados por Lively en la sesión actual.
3. Ajustes guardados en `localStorage`.
4. Valores por defecto.

Los parámetros de la URL vuelven a mandar al recargar. Si quieres que los ajustes guardados sean los que manden, elimina esos parámetros de la dirección.

### Parámetros de URL

| Parámetro | Ejemplo | Valor por defecto |
| --- | --- | --- |
| `source` | `source=local`, `source=profile` o `source=github` | `local` |
| `profile` | `profile=jorgemartinez23` | `jorgemartinez23` |
| `repo` | `repo=jorgemartinez23/jorgemartinez23` | `jorgemartinez23/jorgemartinez23` |
| `token` | `token=ghp_...` | vacío |
| `maxRepos` | `maxRepos=40` | `40` |
| `perStar` | `perStar=20` | `20` |
| `forks` | `forks=1` | `0` |
| `branches` | `branches=12` | `12` |
| `commits` | `commits=10` | `14` |
| `refresh` | `refresh=15` | `10` |
| `fps` | `fps=30` | `60` |
| `scale` | `scale=2` | `2` |
| `adaptive` | `adaptive=1` | `1` |
| `hud` | `hud=0` | `1` |
| `legend` | `legend=0` | `1` |
| `labels` | `labels=0` | `1` |
| `rememberToken` | `rememberToken=0` | `1` |
| `glow` | `glow=1.3` | `1` |
| `speed` | `speed=0.8` | `1` |

Ejemplos:

```text
http://localhost:5173/?source=local&branches=12&commits=14&fps=30
http://localhost:5173/?source=profile&profile=jorgemartinez23&perStar=10
http://localhost:5173/?source=github&repo=jorgemartinez23/jorgemartinez23
```

> Evita poner el token en una URL que puedas compartir o guardar en el historial. Para el uso diario, guárdalo desde Ajustes o desde Lively.

El panel de ajustes se abre con el botón de engranaje que aparece al mover el ratón. Los cambios del panel se guardan en este equipo; el token nunca se envía a otro sitio que no sea `api.github.com`. En ese mismo panel está el botón para añadir repositorios de GitHub a la vista actual.

## Datos de GitHub y cuota

El modo local no consume cuota: lee `projects.json` del propio fondo. Los proyectos añadidos a mano sí consultan GitHub y consumen las mismas dos peticiones por repositorio que el modo perfil (ficha del repositorio y commits).

En los modos de GitHub (perfil y repositorio):

- Sin token, GitHub permite 60 peticiones por hora y por IP.
- Con un token personal, el límite sube a 5.000 peticiones por hora.
- El modo repositorio consume una petición para listar ramas y una por cada rama para pedir sus commits.
- El modo perfil consume una petición para la ficha, una para la lista de repositorios y una por cada repositorio para pedir sus commits. La caché evita repetir las que no cambiaron.
- Los tokens con permiso de lectura sobre repositorios privados deben tener el alcance `repo`. Para repositorios públicos basta con un token sin alcances especiales.
- No compartas una URL que incluya el token. Para uso normal, guárdalo desde el panel de ajustes o desde Lively.

Git Bubbles guarda una copia de los datos en `localStorage`, usa `If-None-Match` con el ETag de GitHub y conserva la última copia buena si una petición falla. Cuando se agota la cuota, el mensaje indica la hora de renovación y sugiere añadir un token.

### Modo demo

Si el modo local no encuentra `projects.json`, se muestra el aviso correspondiente y un grafo vacío. En el modo perfil, un error deja la vista vacía con el mensaje de GitHub; no se inventan repositorios. En el modo repositorio, si no hay red, el repositorio no existe o GitHub devuelve un error, se muestra una vista de ejemplo con ramas y commits ficticios; los enlaces de la demo llevan al historial real de cada rama. Cuando vuelve la conexión o se corrige la configuración, la siguiente actualización sustituye la demo por los datos reales.

## Clics: GitHub y Visual Studio Code

Al hacer clic en una burbuja se abre su URL con `window.open(url, '_blank')`. Si el navegador bloquea la ventana emergente, se usa un enlace temporal como alternativa. En Lively, el enlace se abre con el manejador de Windows correspondiente.

- La burbuja central abre tu perfil o el repositorio consultado.
- En modo local, las burbujas de proyecto abren el repositorio y la carpeta del proyecto en VS Code mediante `vscode://file/.../`. La ruta se guarda en el snapshot local al ejecutar `npm run snapshot`.
- En modo perfil, las burbujas de proyecto solo abren GitHub: GitHub no indica dónde está clonado el repositorio. Si el proyecto también está en el snapshot local, podés usar el modo local para tener el doble clic.
- En modo repositorio, las burbujas de rama abren el árbol de la rama.
- Las burbujas de commit abren el commit concreto.
- En el modo demo, los commits abren el historial de su rama.

Para que se abra VS Code, el equipo debe tener instalado Visual Studio Code con el manejador `vscode://` registrado (el instalador oficial lo registra). Si VS Code no está instalado, el clic en GitHub sigue funcionando.

## Rendimiento y accesibilidad

- Sin calidad adaptativa, el canvas usa como mínimo `renderScale` (2× por defecto, ajustable de 1× a 3×) y nunca baja de la densidad real de la pantalla, con un máximo de DPR 3. Con calidad adaptativa puede reducirse hasta 1 píxel de canvas por píxel CSS cuando el equipo va lento.
- La **calidad adaptativa** mide los fotogramas dibujados. Si el equipo no llega al objetivo durante dos ventanas seguidas, reduce la resolución interna en pasos de 0,25× (hasta 0,5× de la escala base) y la recupera cuando sobra margen. El mínimo absoluto es 1 píxel de canvas por píxel CSS. Se puede desactivar en Ajustes o con `adaptive=0`.
- El tamaño del canvas se limita al máximo de textura que acepta la GPU y a unos 36 millones de píxeles. Así una pantalla 4K a 3× no reserva una textura desproporcionada. Con `?debug=1` puedes ver `scale`, `dpr` y `maxTexture` en `window.__gitBubbles.quality`.
- Los sprites de las burbujas se rasterizan a 512 px para que la raíz y las ramas grandes no se vean borrosas.
- `fps=30` reduce el trabajo de dibujo a la mitad; el valor predeterminado es 60. Si 3× va lento, deja actuar a la calidad adaptativa o baja la resolución de render a 1,5× o 2×.
- La animación se detiene cuando la pestaña o la ventana quedan ocultas.
- Con `prefers-reduced-motion: reduce`, la deriva y el pulso se atenúan, y la interfaz evita transiciones largas.
- Las etiquetas de proyecto o rama se ocultan cuando la cámara se aleja demasiado para no tapar el grafo; además se pueden desactivar por completo con **Interfaz → Etiquetas**.
- El HUD y la leyenda se pueden ocultar por separado para dejar solo las burbujas.
- El panel de ajustes tiene roles ARIA, foco atrapado, cierre con `Escape` y validación del repositorio.

## Estructura del proyecto

```text
git-bubbles/
├─ docs/preview.jpg
├─ public/
│  ├─ favicon.svg
│  ├─ LivelyInfo.json
│  ├─ LivelyProperties.json
│  ├─ projects.json          # generado por npm run snapshot (ignorado por git)
│  └─ thumbnail.jpg
├─ scripts/
│  ├─ package-wallpaper.mjs  # crea dist/Git-Bubbles.zip
│  ├─ smoke-test.mjs         # prueba el build desde file:// con Playwright
│  └─ snapshot-projects.mjs
├─ src/
│  ├─ assets/fonts/sora-latin-300-600.woff2
│  ├─ components/
│  │  ├─ BubbleCanvas.vue
│  │  ├─ Hud.vue
│  │  ├─ Legend.vue
│  │  ├─ SettingsPanel.vue
│  │  └─ Tooltip.vue
│  ├─ composables/
│  │  ├─ useAddedProjects.js
│  │  ├─ useGitHub.js
│  │  ├─ useSettings.js
│  │  └─ useSimulation.js
│  ├─ data/projects-snapshot.json  # copia incrustada en el build (ignorada por git)
│  ├─ lib/
│  │  ├─ addedProjects.js
│  │  ├─ bubbleSprites.js
│  │  ├─ colors.js
│  │  ├─ demoData.js
│  │  ├─ externalLinks.js
│  │  ├─ profileData.js
│  │  └─ projectsData.js
│  ├─ styles/main.css
│  ├─ App.vue
│  └─ main.js
├─ test/
│  ├─ addedProjects.test.js
│  ├─ externalLinks.test.js
│  ├─ settings.test.js
│  └─ snapshot.test.js
├─ index.html
├─ LICENSE
├─ package.json
├─ README.md
└─ vite.config.js
```

## Solución de problemas

**No aparecen mis proyectos.**
Comprueba que `public/projects.json` y `src/data/projects-snapshot.json` existen y contienen datos. Ejecuta `npm run snapshot` desde la carpeta del proyecto y vuelve a compilar para incrustar la lista. Si tus repositorios están en otra ruta, define `GIT_BUBBLES_PROJECTS` antes de generarlo. En Ajustes, la fuente debe ser **Mis proyectos locales**.

**He añadido o borrado un proyecto y no cambia.**
El snapshot no se actualiza solo: ejecuta `npm run snapshot` y vuelve a compilar, o reinicia `npm run dev`. El fondo en Lively usa la copia de `dist/`, así que hay que volver a importar o recargar el fondo después de compilar.

**La página se queda en blanco o negro en Lively.**
Comprueba que importaste `dist/Git-Bubbles.zip` y no `dist/index.html` suelto. El HTML compilado es autocontenido y también funciona con doble clic en Chrome o Edge, pero Lively solo reconoce los controles de **Personalizar** cuando carga el paquete con `LivelyInfo.json` y `LivelyProperties.json`.

**GitHub no responde o se agota la cuota.**
Comprueba la conexión, espera a la hora de renovación que indica el mensaje o añade un token en el panel. Sin token, el límite es de 60 peticiones por hora. La API REST de GitHub permite CORS desde el navegador; si una extensión, un proxy o un bloqueador corta `api.github.com`, desactívalo para este sitio.

**En el perfil no aparecen mis repositorios privados.**
GitHub no devuelve repositorios privados sin autenticación. Crea un token clásico con el alcance `repo`, pégalo en Ajustes o en Lively y vuelve a cargar. Comprueba que el usuario escrito sea exactamente el de la cuenta dueña del token.

**Aparecen menos proyectos de los que tengo.**
El perfil muestra como máximo `maxRepos` proyectos (40 por defecto) ordenados por actividad reciente. Súbelo hasta 60 en Ajustes. También se excluyen forks, archivados y el repositorio `usuario/usuario`; podés incluir los forks con la casilla correspondiente.

**Solo veo una estrella aunque tengo muchos proyectos.**
Las estrellas se crean al superar **Proyectos por estrella** (20 por defecto). Si querés grupos de 10, bajá ese valor a 10. El límite total sigue siendo **Máximo de proyectos**.

**El repositorio no aparece.**
Usa el formato `usuario/proyecto` o la URL completa. Si es privado, el token debe tener permiso de lectura. El mensaje `No existe github.com/...` también aparece cuando GitHub devuelve 404 para un repositorio privado sin autorización.

**El token no funciona.**
Asegúrate de que no tenga espacios ni el prefijo `Bearer`; Git Bubbles lo limpia, pero conviene pegarlo tal cual. Un token caducado o sin permisos muestra un aviso específico.

**Los clics no abren el navegador o VS Code en Lively.**
Algunos modos de Lively bloquean ventanas emergentes. Actualiza Lively a una versión reciente y comprueba que el fondo se haya importado como fondo web. En el navegador, permite las ventanas emergentes para el sitio si es necesario. Si GitHub se abre pero VS Code no, comprueba que `vscode://` esté registrado ejecutando `code --version` en una terminal o reinstalando VS Code; el modo perfil y los proyectos añadidos no tienen carpeta local y solo abren GitHub. Después de mover un repositorio de carpeta, ejecuta `npm run snapshot` y vuelve a compilar para actualizar la ruta.

**Va lento en 4K.**
Deja activada la **calidad adaptativa**: bajará la resolución interna si el equipo no mantiene los fotogramas y la recuperará cuando pueda. También puedes probar `fps=30`, reducir el número de proyectos o ramas, bajar el brillo o fijar la resolución de render en 2×. El canvas ya está limitado por el tamaño máximo de textura de la GPU y a unos 36 millones de píxeles.

**La fuente se ve distinta.**
Sora va incrustada en `dist/index.html` como data URI. Si abres un HTML antiguo o modificado a mano, vuelve a compilar para recuperar la fuente.

## Créditos

- Datos locales: `git log` de tus repositorios.
- Datos remotos: [GitHub REST API](https://docs.github.com/es/rest).
- Tipografía: [Sora](https://fonts.google.com/specimen/Sora), licencia SIL Open Font License.
- Inspiración visual: galaxias, burbujas de jabón y constelaciones de commits.

## Licencia

MIT.

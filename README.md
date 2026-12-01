# Mateo Escape Room · Visualización

**Visualización 3D interactiva de un escape room** — una puerta, dos habitaciones, un misterio por resolver.

Prueba de concepto 3D, jugable desde el navegador (pensada primero para móvil), que permite recorrer y ajustar un escape room antes de construirlo físicamente.

- **Concepto original:** Mateo

## Jugar

Abre `https://javierguioc.github.io/mateos-forest/` en el teléfono (mejor en horizontal y con audífonos).

| | Móvil | Escritorio |
|---|---|---|
| Caminar | Arrastrar en la mitad izquierda (joystick) | `W A S D` / flechas (`Shift` para correr) |
| Mirar | Arrastrar en la mitad derecha | Arrastrar con el ratón |
| Interactuar | Botón contextual | `E` / `Espacio` / botón |
| Pista / Pausa | Botones superiores | `H` / `Esc` |

**Modo jugador:** la experiencia completa (puerta → bosque → santuario → salida).
**Modo tester / diseñador:** añade un panel plegable con mapa superior en vivo, recorrido, estado de acertijos, teletransporte, apertura de puertas, reinicio de acertijos, niebla, iluminación, color de luces, tormenta, volumen, vista superior y registro de eventos.

## Ejecutar en local

No hay build ni dependencias que instalar. Solo se necesita un servidor estático (los módulos ES no cargan desde `file://`):

```bash
node serve.mjs          # http://localhost:4173
# o cualquier otro: npx serve, python -m http.server, etc.
```

## Arquitectura

Sitio 100 % estático: HTML + CSS + módulos ES. Sin backend, sin base de datos, sin claves. Todas las rutas son relativas, así que funciona tal cual en GitHub Pages.

```
index.html          Pantallas (carga, bienvenida, pausa, victoria) y HUD
css/style.css       Estilos, safe areas de iOS, responsive
js/config.js        ★ Configuración central: habitaciones, puertas, acertijos, pistas, ambiente, calidad
js/main.js          Bucle de juego, estado de la partida, lógica de acertijos, colisiones, calidad adaptable
js/world.js         Luces, vestíbulo, santuario, puertas, actualización del ambiente
js/forest.js        Terreno, árboles, vegetación y objetos del bosque
js/fx.js            Cielo y nubes (shader), partículas, niebla, haces de luz, tormenta
js/textures.js      Texturas procedurales en canvas (corteza, piedra, hojas, símbolos, mural…)
js/audio.js         Sonido sintetizado con Web Audio (viento, grillos, truenos, puertas…)
js/controls.js      Joystick táctil, arrastre de cámara, teclado y ratón
js/tester.js        Panel del modo tester / diseñador
vendor/             Three.js r187 (copiado, sin CDN)
serve.mjs           Servidor estático de desarrollo
```

Todo es procedural: no hay imágenes, modelos ni audios que descargar.

## Modificar habitaciones y acertijos

Casi todo se cambia en [`js/config.js`](js/config.js) (unidades en metros; el jugador avanza hacia `-Z`):

- **Tamaño de las salas:** `rooms.<sala>.bounds` (interior caminable), `height`, `spawn`.
- **Puertas:** `doors.<puerta>` (posición, ancho, alto).
- **Acertijo 1 (símbolos):** `puzzles.runes.symbols` — posición del escondite (`hostPos`), hacia dónde mira el símbolo (`face`), altura y el texto de pista (`where`). También la posición del monolito, la piedra grabada y los faroles.
- **Acertijo 2 (llamas):** `puzzles.sequence.order` define el orden correcto; el mural, las velas de cada pedestal y la validación se generan a partir de ahí. `pedestals` fija posición y color.
- **Pistas:** `hints` (lista progresiva por etapa).
- **Ambiente por defecto:** `environment` (niebla, colores, luna, exposición) y `storm` (frecuencia de relámpagos).
- **Calidad:** `quality` (resolución máxima, sombras, partículas por nivel).

Para añadir un objeto interactivo nuevo: créalo en `world.js` o `forest.js`, regístralo con `addInteractable({ id, kind, name, pos, label })` y maneja su `kind` en `Game.interact()` (`main.js`). Aparecerá automáticamente en el mapa del modo tester.

## Accesibilidad y rendimiento

- Los relámpagos son un único pulso lento (sin estrobos) y se pueden desactivar con **Efectos reducidos**; se respeta `prefers-reduced-motion`.
- Calidad automática: baja la resolución interna y luego el nivel de detalle si los FPS caen.
- El audio solo arranca tras el primer toque del usuario.
- Si no hay WebGL se muestra un mensaje claro.

## Estado de las pruebas

- **Emulación (navegador de escritorio, viewport 812×375 y 375×812):** flujo completo de ambas habitaciones, joystick y cámara con eventos táctiles sintéticos, modo tester (mapa, teletransporte, puertas, reinicios, ambiente, vista superior), pantalla de victoria.
- **Dispositivos físicos:** pendiente. Falta validar en iPhone (Safari) y Android (Chrome) reales: rendimiento, audio y safe areas.

## Despliegue (GitHub Pages)

Se publica directamente desde la raíz de la rama `main` (Settings → Pages → *Deploy from a branch* → `main` / `/`). El archivo `.nojekyll` evita el procesamiento de Jekyll.

## Licencias

Three.js © autores de three.js, licencia MIT (ver `vendor/THREE-LICENSE`).

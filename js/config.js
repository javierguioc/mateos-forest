// ─────────────────────────────────────────────────────────────────────────────
// MATEO ESCAPE ROOM · Configuración central
// Todo lo que define las habitaciones, puertas, acertijos y ambiente vive aquí.
// Unidades: metros. Eje X = ancho, eje Z = profundidad (el jugador avanza hacia -Z).
// ─────────────────────────────────────────────────────────────────────────────

export const CONFIG = {
  meta: {
    title: 'MATEO ESCAPE ROOM',
    subtitle: 'Una puerta. Dos habitaciones. Un misterio por resolver.',
    concept: 'Mateo',
    tagline: 'Visualización 3D interactiva',
  },

  player: {
    eyeHeight: 1.62,
    radius: 0.35,
    walkSpeed: 2.7, // m/s
    runSpeed: 4.2, // m/s (Shift en escritorio)
    touchLook: 0.0046, // rad por píxel
    mouseLook: 0.0023,
    interactRange: 2.4,
  },

  wallThickness: 0.6,

  // Habitaciones: "bounds" es el interior caminable.
  rooms: {
    vestibule: {
      name: 'El Umbral',
      subtitle: 'Toda historia empieza con una puerta',
      bounds: { minX: -2.2, maxX: 2.2, minZ: 12.6, maxZ: 19 },
      height: 3.6,
      spawn: { x: 0, z: 17.6, yaw: 0 },
    },
    forest: {
      name: 'El Bosque',
      subtitle: 'Habitación I',
      bounds: { minX: -9, maxX: 9, minZ: -8, maxZ: 12 },
      wallHeight: 3.4,
      spawn: { x: 0, z: 10.4, yaw: 0 },
      innerTrees: 17,
      outerTrees: 54,
      ferns: 230,
      grass: 420,
      rocks: 22,
      fireflies: 110,
    },
    sanctuary: {
      name: 'El Santuario Oculto',
      subtitle: 'Habitación II',
      bounds: { minX: -5, maxX: 5, minZ: -20, maxZ: -8.6 },
      height: 5,
      spawn: { x: 0, z: -10, yaw: 0 },
    },
  },

  // Puertas: z = centro del muro que atraviesan.
  doors: {
    entrance: { name: 'Puerta de entrada', x: 0, z: 12.3, width: 1.8, height: 2.8 },
    secret: { name: 'Puerta secreta', x: 0, z: -8.3, width: 2.0, height: 2.8 },
    exit: { name: 'Puerta de salida', x: 0, z: -20.3, width: 2.0, height: 2.8 },
  },

  puzzles: {
    // ── Acertijo 1: tres símbolos ocultos + monolito ──────────────────────────
    runes: {
      name: 'Los tres símbolos',
      mechanism: { x: 0, z: -4.8 },
      tablet: { x: 1.9, z: 9.1 },
      symbols: [
        {
          id: 'espiral', name: 'Espiral', glyph: 'spiral', host: 'greatTree',
          hostPos: { x: -5.6, z: 2.0 }, face: { x: -1, z: -0.35 }, height: 1.5,
          where: 'en la corteza del árbol más viejo, por el lado que no mira al claro',
        },
        {
          id: 'ojo', name: 'Ojo', glyph: 'eye', host: 'log',
          hostPos: { x: 4.9, z: -1.4 }, angle: 0.39, length: 3.6,
          where: 'en el extremo del tronco caído, mirando hacia el muro',
        },
        {
          id: 'rama', name: 'Rama', glyph: 'branch', host: 'menhir',
          hostPos: { x: -6.5, z: -5.3 }, face: { x: -0.6, z: -1 }, height: 1.25,
          where: 'detrás de la piedra erguida del rincón',
        },
      ],
      lanterns: [{ x: -2.5, z: 6.4 }, { x: 2.9, z: -1.6 }],
    },

    // ── Acertijo 2: encender los pedestales en orden ──────────────────────────
    sequence: {
      name: 'El orden de las llamas',
      altar: { x: 0, z: -14.4 },
      order: ['luna', 'hoja', 'llama', 'estrella'],
      pedestals: [
        { id: 'luna', name: 'Luna', glyph: 'moon', x: 3.1, z: -17.3, color: '#8fb4ff' },
        { id: 'hoja', name: 'Hoja', glyph: 'leaf', x: -3.1, z: -11.5, color: '#7dffa0' },
        { id: 'llama', name: 'Llama', glyph: 'flame', x: 3.1, z: -11.5, color: '#ffb061' },
        { id: 'estrella', name: 'Estrella', glyph: 'star', x: -3.1, z: -17.3, color: '#f4e6ff' },
      ],
      chest: { x: -4.25, z: -14.4 },
      decoyChest: { x: 4.25, z: -13.6 },
      scroll:
        'Primero la Luna, que vela el sueño del bosque. Después la Hoja, que bebe su luz. ' +
        'Luego la Llama, que nace de la hoja seca. Y al final la Estrella, que guía a quien se marcha.',
    },
  },

  // Pistas progresivas por etapa (el botón «Pista» va revelando una a una).
  hints: {
    door: ['Acércate a la puerta antigua y toca «Abrir».'],
    runes: [
      'Lee la piedra grabada junto a la entrada. Luego sigue a las luciérnagas: se reúnen donde algo brilla oculto.',
      'Tres escondites: la corteza del árbol más viejo, el extremo de un tronco caído y la piedra erguida del rincón.',
    ],
    mechanism: ['Ya tienes los tres símbolos. Llévalos al monolito que vigila el muro del fondo.'],
    sequence: [
      'El mural sobre la puerta de salida se lee de izquierda a derecha.',
      'Cuenta las velas al pie de cada pedestal. Y revisa el cofre junto al muro.',
      'Luna → Hoja → Llama → Estrella.',
    ],
    exit: ['La salida está abierta. Camina hacia la luz.'],
  },

  // Ambiente por defecto (el modo tester modifica estos valores en vivo).
  environment: {
    fogDensity: 0.04,
    fogColorForest: '#0d2228',
    fogColorSanctuary: '#170f09',
    fogColorVestibule: '#07080a',
    moonColor: '#9cb9ff',
    warmColor: '#ffad5c',
    moonIntensity: 2.3,
    ambientIntensity: 0.62,
    moonDirection: { x: -0.5, y: 0.75, z: -0.45 },
    exposure: 1.18,
  },

  storm: {
    enabled: true,
    minInterval: 17, // segundos entre relámpagos
    maxInterval: 36,
    firstDelay: 9,
  },

  // Calidad gráfica adaptable.
  quality: {
    low: { label: 'Baja', dpr: 1.0, shadows: false, shadowSize: 0, particles: 0.45, puffs: 5, canopy: 0.7 },
    medium: { label: 'Media', dpr: 1.5, shadows: true, shadowSize: 1024, particles: 0.75, puffs: 9, canopy: 1 },
    high: { label: 'Alta', dpr: 2.0, shadows: true, shadowSize: 2048, particles: 1, puffs: 14, canopy: 1 },
  },
};

// Devuelve el id de la habitación que contiene el punto (x, z).
export function roomAt(x, z) {
  if (z > CONFIG.doors.entrance.z) return 'vestibule';
  if (z < CONFIG.doors.secret.z) return 'sanctuary';
  return 'forest';
}

import fs from 'fs';
import path from 'path';
import { CONFIG } from '../config.js';
import { DocuMood, DocumentaryTopic, TopicCategory } from '../types.js';

const ROTATION_ORDER: TopicCategory[] = [
  'cuerpo_limite',
  'fisica_supervivencia',
  'escalada_niveles',
  'casos_imposibles',
];

export interface PublishedHistory {
  usedIds: string[];
  usedWikiTitles: string[];
  usedTitles: string[];
  lastCategory: TopicCategory | null;
  historyLog: Array<{
    id: string;
    category: TopicCategory;
    wikiTitleEs?: string;
    titleSeed: string;
    usedAt: string;
  }>;
}

const SEED_TOPICS: DocumentaryTopic[] = [
  // ============================================================================
  // PILAR 1: CUERPO AL LÍMITE (Simulación Biológica y Médica Minuto a Minuto)
  // ============================================================================
  {
    id: 'ameba-comecerebros-naegleria',
    category: 'cuerpo_limite',
    titleSeed: '¿Qué le pasa a tu cuerpo minuto a minuto si una gota con la ameba comecerebros entra por tu nariz?',
    angle: 'Simulación biológica en segunda persona hora por hora desde el nervio olfatorio hasta el cerebro y por qué el agua tibia dulce es su hábitat oculto',
    mood: 'tension',
    visualTheme: 'microscopic bioluminescent neural pathways, warm freshwater lake surface, dark medical CT scan monitor, intense clinical emergency lighting',
    wikiTitleEs: 'Naegleria_fowleri',
    wikiTitleEn: 'Naegleria_fowleri',
  },
  {
    id: 'descompresion-byford-dolphin',
    category: 'cuerpo_limite',
    titleSeed: '¿Qué le ocurre al cuerpo humano en 0.1 segundos si la presión cae de 9 atmósferas a 1?',
    angle: 'Física biológica de la descompresión explosiva a través del caso real de la cámara hiperbárica de la plataforma Byford Dolphin en 1983',
    mood: 'tension',
    visualTheme: 'deep North Sea saturation diving bell, pressurized steel hatch, extreme hyperbaric gauges, dark clinical underwater engineering',
    wikiTitleEs: 'Accidente_del_Byford_Dolphin',
    wikiTitleEn: 'Byford_Dolphin',
  },
  {
    id: 'privacion-sueno-11-dias',
    category: 'cuerpo_limite',
    titleSeed: '¿Qué pasa dentro de tu cerebro hora por hora si pasas 11 días sin dormir ni un segundo?',
    angle: 'Cronología neurológica desde las 24 hasta las 264 horas sin dormir basada en el récord real de Randy Gardner y el Insomnio Familiar Fatal',
    mood: 'mystery',
    visualTheme: 'glowing brain synapses firing in dark MRI scan, wide awake exhausted eyes reflecting monitor light at 3 AM, clinical sleep laboratory sensors',
    wikiTitleEs: 'Privación_del_sueño',
    wikiTitleEn: 'Randy_Gardner_sleep_deprivation_experiment',
  },
  {
    id: 'virus-rabia-protocolo-milwaukee',
    category: 'cuerpo_limite',
    titleSeed: 'El virus con 99.9% de letalidad: qué hace la rabia en tu sistema nervioso día por día',
    angle: 'Por qué el virus viaja oculto por los nervios sin síntomas, provoca hidrofobia y cómo Jeanna Giese sobrevivió con un coma inducido',
    mood: 'tension',
    visualTheme: 'microscopic neural axon highway, dark intensive care hospital monitor, glass of water on bedside table, high-contrast medical cinema',
    wikiTitleEs: 'Rabia',
    wikiTitleEn: 'Jeanna_Giese',
  },
  {
    id: 'medusa-irukandji-veneno',
    category: 'cuerpo_limite',
    titleSeed: 'Mide 1 centímetro pero su roce provoca una tormenta de adrenalina mortal en 20 minutos: Irukandji',
    angle: 'Qué ocurre en tu corazón y cerebro minuto a minuto tras la picadura casi invisible de la medusa Carukia barnesi en Australia',
    mood: 'tension',
    visualTheme: 'tiny translucent glowing jellyfish in dark turquoise ocean water, racing ECG heart monitor hitting 190 BPM, emergency coastal ambulance',
    wikiTitleEs: 'Síndrome_de_Irukandji',
    wikiTitleEn: 'Irukandji_syndrome',
  },
  {
    id: 'agua-radiactiva-eben-byers',
    category: 'cuerpo_limite',
    titleSeed: 'Bebió 1,400 botellas de agua radiactiva creyendo que era medicina: qué le pasó a su cuerpo',
    angle: 'Cómo el radio-226 del tónico Radithor reemplazó el calcio de los huesos de Eben Byers día por día hasta obligar a enterrarlo en un ataúd de plomo',
    mood: 'mystery',
    visualTheme: '1920s glass medicine vial glowing faintly in dark room, X-ray skeletal scan, Geiger counter needle spiking into red zone',
    wikiTitleEs: 'Eben_Byers',
    wikiTitleEn: 'Eben_Byers',
  },
  {
    id: 'hipotermia-desnudamiento-paradojico',
    category: 'cuerpo_limite',
    titleSeed: 'A -40°C tu cerebro te engaña haciéndote sentir fuego: qué pasa en tu cuerpo antes de congelarse',
    angle: 'Las 4 fases fisiológicas de la hipotermia severa, la vasoconstricción falla y por qué ocurre el misterioso desnudamiento paradójico',
    mood: 'survival',
    visualTheme: 'blizzard snowstorm at night, thermal camera view of human body losing core heat, frozen breath crystals in extreme subzero cold',
    wikiTitleEs: 'Hipotermia',
    wikiTitleEn: 'Hypothermia',
  },
  {
    id: 'dimetilmercurio-dos-gotas',
    category: 'cuerpo_limite',
    titleSeed: 'Dos gotas atravesaron su guante de látex en 1 segundo: la sustancia que tardó 5 meses en atacar',
    angle: 'La cronología biológica real de la química Karen Wetterhahn con el dimetilmercurio y cómo cambió las reglas de seguridad de todos los laboratorios del mundo',
    mood: 'tension',
    visualTheme: 'two tiny silver liquid drops on blue latex laboratory glove under fume hood, brain scan telemetry, tense scientific laboratory lighting',
    wikiTitleEs: 'Karen_Wetterhahn',
    wikiTitleEn: 'Karen_Wetterhahn',
  },

  // ============================================================================
  // PILAR 2: FÍSICA DE SUPERVIVENCIA ("El Error que Mata al 99%")
  // ============================================================================
  {
    id: 'corriente-resaca-error-mortal',
    category: 'fisica_supervivencia',
    titleSeed: 'El error en los primeros 30 segundos que ahoga al 95% en la playa: cómo escapar de una corriente de resaca',
    angle: 'Física real de las corrientes de retorno: por qué nadar hacia la arena agota tus músculos en 2 minutos y la maniobra paralela que te salva',
    mood: 'survival',
    visualTheme: 'aerial view of dark rip current channel cutting through white ocean surf, swimmer struggling against current, tactical vector arrows over waves',
    wikiTitleEs: 'Corriente_de_resaca',
    wikiTitleEn: 'Rip_current',
  },
  {
    id: 'elevador-caida-libre-fisica',
    category: 'fisica_supervivencia',
    titleSeed: 'Por qué saltar en un elevador que cae es mortal y la única postura física que salva tu vida',
    angle: 'Qué ocurre realmente si fallan los cables y frenos de un ascensor, el colchón de aire inferior y cómo distribuir las fuerzas G en el suelo',
    mood: 'tension',
    visualTheme: 'dark elevator shaft with steel cables sparking, red floor numbers dropping fast, high-contrast engineering cutaway simulation',
    wikiTitleEs: 'Ascensor',
    wikiTitleEn: 'Elevator',
  },
  {
    id: 'auto-hundiendo-45-segundos',
    category: 'fisica_supervivencia',
    titleSeed: 'Tienes exactamente 45 segundos si tu auto cae al agua: por qué esperar a que se llene es un error fatal',
    angle: 'La presión hidrostática sobre las puertas minuto a minuto y el protocolo real de 4 pasos (Cinturón, Ventana, Niños, Fuera) probado por físicos',
    mood: 'survival',
    visualTheme: 'car interior submerging in dark murky water, water rising past side window glass, dramatic underwater rescue lighting',
    wikiTitleEs: 'Ahogamiento',
    wikiTitleEn: 'Vehicle_submersion',
  },
  {
    id: 'estampida-humana-fisica-fluidos',
    category: 'fisica_supervivencia',
    titleSeed: 'A 7 personas por metro cuadrado una multitud se vuelve líquida: cómo sobrevivir a una avalancha humana',
    angle: 'Por qué la asfixia compresiva de pie (y no el pisoteo) causa el 90% de las muertes y la guardia de boxeador que protege tus pulmones',
    mood: 'tension',
    visualTheme: 'thermal crowd density simulation map turning bright red, ribcage breathing space diagram, tense stadium corridor lights',
    wikiTitleEs: 'Estampida_humana',
    wikiTitleEn: 'Crowd_collapses_and_crushes',
  },
  {
    id: 'descompresion-avion-10000-metros',
    category: 'fisica_supervivencia',
    titleSeed: 'A 10,000 metros tienes solo 15 segundos de conciencia útil si se abre la cabina de un avión',
    angle: 'Qué le pasa a tus pulmones y cerebro cuando cae la presión parcial de oxígeno en altitud de crucero y por qué el vuelo Helios 522 se convirtió en un avión fantasma',
    mood: 'tension',
    visualTheme: 'oxygen masks dropping in dark airplane cabin, cockpit altimeter at 34,000 feet, frost forming on fuselage window',
    wikiTitleEs: 'Vuelo_522_de_Helios_Airways',
    wikiTitleEn: 'Helios_Airways_Flight_522',
  },
  {
    id: 'shock-agua-helada-regla-1-10-1',
    category: 'fisica_supervivencia',
    titleSeed: 'Si caes en agua helada no mueres de frío al principio: la regla 1-10-1 que decide si vives',
    angle: 'El reflejo involuntario de jadeo en los primeros 60 segundos, los 10 minutos de movimiento muscular útil antes de la parálisis periférica y cómo flotar',
    mood: 'survival',
    visualTheme: 'person breaking through thin frozen lake ice into dark freezing water, heart rate spike telemetry, icy blue underwater light',
    wikiTitleEs: 'Respuesta_al_shock_por_frío',
    wikiTitleEn: 'Cold_shock_response',
  },
  {
    id: 'arenas-movedizas-vacio-succion',
    category: 'fisica_supervivencia',
    titleSeed: 'Sacar una pierna de arenas movedizas requiere la fuerza para levantar un auto: cómo salir en 60 segundos',
    angle: 'La física de los fluidos no newtonianos, por qué la densidad humana impide que te hundas por completo pero la marea entrante es el verdadero peligro',
    mood: 'survival',
    visualTheme: 'coastal tidal mudflat quicksand, incoming ocean tide water, physics density diagram showing buoyancy equilibrium',
    wikiTitleEs: 'Arena_movediza',
    wikiTitleEn: 'Quicksand',
  },
  {
    id: 'tormenta-electrica-corriente-tierra',
    category: 'fisica_supervivencia',
    titleSeed: 'Acostarte en el suelo durante una tormenta eléctrica puede matarte: la física del voltaje de paso',
    angle: 'Cómo un rayo que cae a 20 metros viaja por el suelo y por qué juntar los talones en cuclillas evita que la corriente atraviese tu corazón',
    mood: 'tension',
    visualTheme: 'lightning bolt striking wet ground in dark storm, electric voltage gradient rings spreading across soil, dramatic high-speed photography',
    wikiTitleEs: 'Rayo',
    wikiTitleEn: 'Lightning_injury',
  },

  // ============================================================================
  // PILAR 3: ESCALADA DE NIVELES (Del Nivel 1 al Nivel 6)
  // ============================================================================
  {
    id: 'niveles-profundidad-oceano-cuerpo',
    category: 'escalada_niveles',
    titleSeed: '¿Qué le pasa a tu cuerpo en cada nivel del océano? De 10 metros hasta los 11,000 metros',
    angle: 'Simulación nivel por nivel: colapso pulmonar a 100 m, narcosis de nitrógeno, récord humano a 332 m, implosión a 3,800 m y el Abismo Challenger',
    mood: 'awe',
    visualTheme: 'vertical ocean depth gauge descending from sunlit surface into pitch black bioluminescent abyss, pressure meter hitting 1,100 atmospheres',
    wikiTitleEs: 'Zona_hadal',
    wikiTitleEn: 'Deep_sea',
  },
  {
    id: 'niveles-fuerza-g-john-stapp',
    category: 'escalada_niveles',
    titleSeed: '¿Cuántas Fuerzas G puede soportar tu cuerpo antes de apagarse? Del Nivel 1G hasta los 46.2G',
    angle: 'Visión de túnel a 5G, pérdida de conocimiento G-LOC a 9G y cómo el coronel John Stapp sobrevivió a 46.2G en un trineo cohete a 1,017 km/h',
    mood: 'tension',
    visualTheme: 'rocket sled firing across desert track with massive flame, G-force accelerometer needle hitting 46G, fighter pilot centrifuge test',
    wikiTitleEs: 'John_Stapp',
    wikiTitleEn: 'John_Stapp',
  },
  {
    id: 'niveles-altitud-zona-muerte',
    category: 'escalada_niveles',
    titleSeed: '¿Qué le pasa a tu cuerpo al subir desde el nivel del mar hasta los 8,848 metros de la Zona de la Muerte?',
    angle: 'Escalada por 6 niveles de altitud: edema pulmonar a 4,000 m, sangre espesa a 6,000 m y por qué arriba de 8,000 m tu cuerpo se consume a sí mismo',
    mood: 'survival',
    visualTheme: 'Mount Everest summit ridge in dark twilight wind, blood oxygen SpO2 monitor dropping to 54%, frozen climbing mask',
    wikiTitleEs: 'Mal_de_montaña',
    wikiTitleEn: 'Effects_of_high_altitude_on_humans',
  },
  {
    id: 'niveles-radiacion-pie-elefante',
    category: 'escalada_niveles',
    titleSeed: 'Los 6 Niveles de Radiación en el Cuerpo Humano: de un plátano hasta el Pie de Elefante de Chernóbil',
    angle: 'Qué ocurre en tus células a 0.1 Sieverts, 1 Sievert, 5 Sieverts y a los 100 Sieverts/hora frente al corium fundido bajo el Reactor 4',
    mood: 'tension',
    visualTheme: 'grainy radioactive radiation distortion around melted corium mass in dark basement, digital dosimeter flashing 100 Sv/h',
    wikiTitleEs: 'Enfermedad_por_radiación',
    wikiTitleEn: 'Acute_radiation_syndrome',
  },
  {
    id: 'niveles-sonido-onda-choque',
    category: 'escalada_niveles',
    titleSeed: '¿ A cuántos decibelios un sonido deja de oírse y destruye tus órganos? De 85 dB a 310 dB',
    angle: 'Del umbral del dolor a 130 dB, el despegue del Saturno V a 204 dB hasta la erupción de Krakatoa de 310 dB cuya onda dio 4 vueltas a la Tierra',
    mood: 'awe',
    visualTheme: 'visible supersonic shockwave ring expanding through clouds, decibel meter hitting 310 dB red overload, rocket launch acoustic blast',
    wikiTitleEs: 'Presión_sonora',
    wikiTitleEn: 'Sound_pressure',
  },
  {
    id: 'niveles-lugares-mas-letales-tierra',
    category: 'escalada_niveles',
    titleSeed: '¿Cuánto tiempo sobrevivirías sin equipo en los 6 lugares más extremos de la Tierra?',
    angle: 'De la Cueva de los Cristales de Naica (58°C y 99% humedad donde tus pulmones condensan agua) a la Depresión de Danakil y el Lago Natrón',
    mood: 'awe',
    visualTheme: 'giant selenite gypsum crystals in steaming subterranean cave of Naica, explorer in orange ice-cooled suit, thermal sensor reading 58C',
    wikiTitleEs: 'Cueva_de_los_Cristales',
    wikiTitleEn: 'Cave_of_the_Crystals',
  },
  {
    id: 'niveles-temperatura-humana-limites',
    category: 'escalada_niveles',
    titleSeed: 'El límite térmico humano: por qué sobrevives a un sauna a 100°C pero mueres en agua a 46°C',
    angle: 'La física de la transferencia térmica del aire vs el agua y qué le pasa a las proteínas de tu cerebro cuando tu temperatura interna cruza los 42.5°C',
    mood: 'tension',
    visualTheme: 'split thermal imaging camera showing red heat core and blue ice water, cellular protein denaturation monitor, extreme climate chamber',
    wikiTitleEs: 'Termorregulación',
    wikiTitleEn: 'Thermoregulation',
  },
  {
    id: 'niveles-regla-de-tres-supervivencia',
    category: 'escalada_niveles',
    titleSeed: '3 Minutos sin Aire, 3 Días sin Agua, 3 Semanas sin Comida: qué pasa dentro de tu cuerpo en cada límite',
    angle: 'La fisiología exacta de los récords humanos verificados: cómo Bajau aguanta 13 minutos bajo el agua, qué apaga los riñones al día 4 sin agua y la autofagia',
    mood: 'survival',
    visualTheme: 'biological countdown timer with heart, lungs and kidney vitals telemetry, free diver suspended in deep blue water beam',
    wikiTitleEs: 'Inanición',
    wikiTitleEn: 'Rule_of_threes_(survival)',
  },

  // ============================================================================
  // PILAR 4: CASOS IMPOSIBLES (1 en 100 Millones — Humanos que Rompieron la Ciencia)
  // ============================================================================
  {
    id: 'anatoli-bugorski-acelerador-particulas',
    category: 'casos_imposibles',
    titleSeed: 'Metió la cabeza dentro de un acelerador de partículas encendido y un rayo de protones atravesó su cerebro',
    angle: 'El caso médico real de Anatoli Bugorski en 1978: recibió 200,000 rads (400 veces la dosis mortal), vio un destello más brillante que mil soles y sobrevivió',
    mood: 'mystery',
    visualTheme: 'Soviet U-70 particle accelerator tunnel, glowing blue proton beam piercing through dark chamber, neurological X-ray trajectory diagram',
    wikiTitleEs: 'Anatoli_Bugorski',
    wikiTitleEn: 'Anatoli_Bugorski',
  },
  {
    id: 'harrison-okene-60-horas-bajo-mar',
    category: 'casos_imposibles',
    titleSeed: 'Sobrevivió 60 horas a 30 metros bajo el mar dentro de un barco hundido en oscuridad total',
    angle: 'Cómo el cocinero Harrison Okene respiró durante casi 3 días en una burbuja de aire de 1.2 metros mientras el dióxido de carbono subía al límite mortal',
    mood: 'survival',
    visualTheme: 'capsized tugboat resting on dark ocean floor at 30 meters, tiny pocket of trapped air inside flooded cabin, saturation diver flashlight beam',
    wikiTitleEs: 'Harrison_Okene',
    wikiTitleEn: 'Harrison_Okene',
  },
  {
    id: 'vesna-vulovic-caida-10160-metros',
    category: 'casos_imposibles',
    titleSeed: 'Cayó 10,160 metros sin paracaídas cuando su avión explotó en el aire y sobrevivió al impacto',
    angle: 'La física forense detrás del récord Guinness de Vesna Vulović en 1972: cómo el fuselaje trasero, la nieve en ángulo y su presión arterial baja le salvaron la vida',
    mood: 'survival',
    visualTheme: 'airliner tail section falling through dense winter clouds toward snow-covered pine mountainside, altimeter dropping from 33,330 feet',
    wikiTitleEs: 'Vesna_Vulović',
    wikiTitleEn: 'Vesna_Vulović',
  },
  {
    id: 'anna-bagenholm-13-grados-bajo-hielo',
    category: 'casos_imposibles',
    titleSeed: 'Su corazón estuvo detenido 3 horas y su cuerpo bajó a 13.7°C bajo un río congelado: y despertó sin daño cerebral',
    angle: 'Cómo el frío extremo ralentizó el metabolismo cerebral de la médica Anna Bågenholm en Noruega hasta permitir el rescate médico más asombroso de la historia',
    mood: 'survival',
    visualTheme: 'frozen waterfall river gorge in Norway, emergency heart-lung bypass machine warming blood, digital thermometer reading 13.7 C',
    wikiTitleEs: 'Anna_Bågenholm',
    wikiTitleEn: 'Anna_Bågenholm',
  },
  {
    id: 'phineas-gage-barra-hierro-cerebro',
    category: 'casos_imposibles',
    titleSeed: 'Una explosión disparó una barra de hierro de 6 kilos a través de su cráneo y salió caminando y hablando',
    angle: 'El caso de 1848 de Phineas Gage que fundó la neurociencia moderna al demostrar cómo los lóbulos frontales controlan la personalidad humana',
    mood: 'mystery',
    visualTheme: '1848 railroad rock blasting site, 3D anatomical skull reconstruction showing iron rod trajectory through left frontal lobe, vintage medical archive',
    wikiTitleEs: 'Phineas_Gage',
    wikiTitleEn: 'Phineas_Gage',
  },
  {
    id: 'aron-ralston-127-horas-canon',
    category: 'casos_imposibles',
    titleSeed: '127 horas atrapado en una grieta del desierto sin agua con el brazo aplastado por una roca de 360 kilos',
    angle: 'La cronología fisiológica real de Aron Ralston en Blue John Canyon: deshidratación severa, alucinaciones y la mecánica exacta con la que rompió sus propios huesos para liberarse',
    mood: 'survival',
    visualTheme: 'narrow red sandstone slot canyon in Utah, wedged boulder trapping climbing rope in deep shadow, harsh beam of desert sunlight above',
    wikiTitleEs: 'Aron_Ralston',
    wikiTitleEn: 'Aron_Ralston',
  },
  {
    id: 'mauro-prosperi-9-dias-sahara',
    category: 'casos_imposibles',
    titleSeed: 'Perdido 9 días en el Sahara a 48°C sin agua: perdió 18 kilos y caminó 290 kilómetros hasta Argelia',
    angle: 'Qué le ocurre a la sangre y a los órganos cuando un humano pierde el 25% de su peso corporal por deshidratación extrema en el desierto',
    mood: 'survival',
    visualTheme: 'blinding Sahara sandstorm swallowing lone runner silhouette, cracked dry desert compass, extreme dehydration vitals monitor',
    wikiTitleEs: 'Mauro_Prosperi',
    wikiTitleEn: 'Mauro_Prosperi',
  },
  {
    id: 'lincoln-hall-abandonado-everest-8700m',
    category: 'casos_imposibles',
    titleSeed: 'Lo declararon muerto a 8,700 metros en el Everest y a la mañana siguiente lo encontraron sentado vivo al borde del abismo',
    angle: 'Cómo el alpinista Lincoln Hall sobrevivió una noche entera en la Zona de la Muerte a -30°C sin oxígeno suplementario, sin gorro y con edema cerebral',
    mood: 'survival',
    visualTheme: 'knife-edge snowy ridge of Mount Everest at dawn above sea of clouds, lone climber sitting on precipice in freezing wind',
    wikiTitleEs: 'Lincoln_Hall',
    wikiTitleEn: 'Lincoln_Hall_(climber)',
  },
];

function getHistoryPath(): string {
  return path.join(CONFIG.DATA_DIR, 'published_topics.json');
}

function getDiscoveredPath(): string {
  return path.join(CONFIG.DATA_DIR, 'discovered_topics.json');
}

function normalizeKey(str: string): string {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function loadHistory(): PublishedHistory {
  const p = getHistoryPath();
  if (!fs.existsSync(p)) {
    return { usedIds: [], usedWikiTitles: [], usedTitles: [], lastCategory: null, historyLog: [] };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(p, 'utf-8'));
    return {
      usedIds: Array.isArray(raw.usedIds) ? raw.usedIds : [],
      usedWikiTitles: Array.isArray(raw.usedWikiTitles) ? raw.usedWikiTitles : [],
      usedTitles: Array.isArray(raw.usedTitles) ? raw.usedTitles : [],
      lastCategory: raw.lastCategory || null,
      historyLog: Array.isArray(raw.historyLog) ? raw.historyLog : [],
    };
  } catch {
    return { usedIds: [], usedWikiTitles: [], usedTitles: [], lastCategory: null, historyLog: [] };
  }
}

export function loadDiscoveredTopics(): DocumentaryTopic[] {
  const p = getDiscoveredPath();
  if (!fs.existsSync(p)) return [];
  try {
    const arr = JSON.parse(fs.readFileSync(p, 'utf-8'));
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function getAllKnownTopics(): DocumentaryTopic[] {
  const discovered = loadDiscoveredTopics();
  const seen = new Set<string>();
  const combined: DocumentaryTopic[] = [];
  for (const t of [...SEED_TOPICS, ...discovered]) {
    if (!seen.has(t.id)) {
      seen.add(t.id);
      combined.push(t);
    }
  }
  return combined;
}

export function isTopicAlreadyUsed(topic: DocumentaryTopic, history: PublishedHistory): boolean {
  if (history.usedIds.includes(topic.id)) return true;
  if (topic.wikiTitleEs && history.usedWikiTitles.includes(normalizeKey(topic.wikiTitleEs))) return true;
  if (topic.wikiTitleEn && history.usedWikiTitles.includes(normalizeKey(topic.wikiTitleEn))) return true;
  if (history.usedTitles.includes(normalizeKey(topic.titleSeed))) return true;
  return false;
}

export function markTopicUsed(topic: DocumentaryTopic): void {
  const history = loadHistory();
  if (!history.usedIds.includes(topic.id)) history.usedIds.push(topic.id);
  if (topic.wikiTitleEs) {
    const k = normalizeKey(topic.wikiTitleEs);
    if (!history.usedWikiTitles.includes(k)) history.usedWikiTitles.push(k);
  }
  if (topic.wikiTitleEn) {
    const k = normalizeKey(topic.wikiTitleEn);
    if (!history.usedWikiTitles.includes(k)) history.usedWikiTitles.push(k);
  }
  const tk = normalizeKey(topic.titleSeed);
  if (!history.usedTitles.includes(tk)) history.usedTitles.push(tk);

  history.lastCategory = topic.category;
  history.historyLog.push({
    id: topic.id,
    category: topic.category,
    wikiTitleEs: topic.wikiTitleEs,
    titleSeed: topic.titleSeed,
    usedAt: new Date().toISOString(),
  });

  fs.mkdirSync(CONFIG.DATA_DIR, { recursive: true });
  fs.writeFileSync(getHistoryPath(), JSON.stringify(history, null, 2), 'utf-8');
}

async function fetchWikipediaExtract(lang: 'es' | 'en', wikiTitle: string): Promise<string | null> {
  const clean = wikiTitle.trim().replace(/\s+/g, '_');
  const url = `https://${lang}.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&titles=${encodeURIComponent(clean)}&format=json&redirects=1`;
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'ViralSurvivalEngine/3.0 (scientific simulation verification)' },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    const json: any = await res.json();
    const pages = json?.query?.pages || {};
    const page: any = Object.values(pages)[0];
    if (!page || page.missing !== undefined || !page.extract) return null;
    const text = String(page.extract).trim();
    return text.length > 250 ? text.slice(0, 4800) : null;
  } catch {
    return null;
  }
}

function pickBalancedNextCategory(history: PublishedHistory): TopicCategory {
  if (!history.lastCategory) return ROTATION_ORDER[0];
  const counts: Record<TopicCategory, number> = {
    cuerpo_limite: 0,
    fisica_supervivencia: 0,
    escalada_niveles: 0,
    casos_imposibles: 0,
  };
  for (const h of history.historyLog) {
    if (counts[h.category] !== undefined) counts[h.category]++;
  }
  const lastIdx = ROTATION_ORDER.indexOf(history.lastCategory);
  const candidates = ROTATION_ORDER.filter(c => c !== history.lastCategory);
  candidates.sort((a, b) => {
    if (counts[a] !== counts[b]) return counts[a] - counts[b];
    const distA = (ROTATION_ORDER.indexOf(a) - lastIdx + ROTATION_ORDER.length) % ROTATION_ORDER.length;
    const distB = (ROTATION_ORDER.indexOf(b) - lastIdx + ROTATION_ORDER.length) % ROTATION_ORDER.length;
    return distA - distB;
  });
  return candidates[0];
}

async function discoverNewVerifiedTopicsForCategory(
  category: TopicCategory,
  history: PublishedHistory,
  learningBriefEs?: string
): Promise<DocumentaryTopic[]> {
  if (!CONFIG.GEMINI_API_KEY) return [];

  const categoryPrompts: Record<TopicCategory, string> = {
    cuerpo_limite:
      'Casos biológicos, médicos o toxicológicos extremos verificados ("¿Qué le pasa a tu cuerpo minuto a minuto si...?" como venenos reales, toxinas, parásitos, condiciones atmosféricas límite o síndromes médicos raros con artículo en Wikipedia)',
    fisica_supervivencia:
      'Escenarios físicos de supervivencia real en segunda persona ("¿Cómo sobrevivirías a... y el error que mata al 99%?" como corrientes oceánicas, despresurización, incendios, avalanchas de nieve, hipotermia, gases o fenómenos físicos con artículo en Wikipedia)',
    escalada_niveles:
      'Comparativas progresivas por niveles del Nivel 1 al Nivel 6 (profundidades, fuerzas G, presiones, decibelios, radiación, altitudes o lugares más hostiles de la Tierra con artículo en Wikipedia)',
    casos_imposibles:
      'Casos reales documentados de personas con nombre y apellido que sobrevivieron a accidentes médicos o físicos considerados 100% mortales por la ciencia (con artículo propio en Wikipedia)',
  };

  const forbidden = [...history.usedIds, ...history.usedWikiTitles].slice(-80).join(', ');
  const prompt = `Propón 5 temas 100% REALES y verificables en Wikipedia para un canal de simulación científica y supervivencia en segunda persona (estilo Zack D. Films / Brew / How To Beat).
Categoría: ${category} (${categoryPrompts[category]}).
PROHIBIDO repetir cualquiera de estos temas ya usados: ${forbidden}.
${learningBriefEs ? `${learningBriefEs}\n` : ''}Devuelve EXCLUSIVAMENTE un JSON con formato:
{
  "topics": [
    {
      "id": "slug-corto-unico",
      "titleSeed": "Título ultra magnético en segunda persona o pregunta de supervivencia límite",
      "angle": "Explicación física/biológica minuto a minuto y el giro científico real",
      "mood": "survival | tension | mystery | awe",
      "visualTheme": "Descripción visual en inglés para cine 70mm y simulación biomédica",
      "wikiTitleEs": "Título_exacto_en_Wikipedia_Español",
      "wikiTitleEn": "Exact_Wikipedia_Title_English"
    }
  ]
}`;

  try {
    const models = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.5-flash', 'gemini-3.8-flash'];
    let parsed: any = null;
    for (const model of models) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(CONFIG.GEMINI_API_KEY)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.7, responseMimeType: 'application/json' },
        }),
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) continue;
      const data: any = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      if (!text) continue;
      try {
        parsed = JSON.parse(text);
        if (Array.isArray(parsed?.topics) && parsed.topics.length > 0) break;
      } catch {
        // try next model
      }
    }
    if (!parsed) return [];
    const list: any[] = Array.isArray(parsed?.topics) ? parsed.topics : [];

    const verified: DocumentaryTopic[] = [];
    for (const item of list) {
      const candidate: DocumentaryTopic = {
        id: String(item.id || '').trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
        category,
        titleSeed: String(item.titleSeed || '').trim(),
        angle: String(item.angle || '').trim(),
        mood: (['survival', 'tension', 'mystery', 'awe'].includes(item.mood) ? item.mood : 'tension') as DocuMood,
        visualTheme: String(item.visualTheme || 'dramatic biomedical and physics survival cinema').trim(),
        wikiTitleEs: item.wikiTitleEs ? String(item.wikiTitleEs).trim() : undefined,
        wikiTitleEn: item.wikiTitleEn ? String(item.wikiTitleEn).trim() : undefined,
      };
      if (!candidate.id || !candidate.titleSeed || isTopicAlreadyUsed(candidate, history)) continue;

      const extract =
        (candidate.wikiTitleEs && (await fetchWikipediaExtract('es', candidate.wikiTitleEs))) ||
        (candidate.wikiTitleEn && (await fetchWikipediaExtract('en', candidate.wikiTitleEn)));
      if (extract) {
        candidate.verifiedFacts = extract;
        verified.push(candidate);
      }
    }

    if (verified.length > 0) {
      const existing = loadDiscoveredTopics();
      const merged = [...existing, ...verified];
      fs.mkdirSync(CONFIG.DATA_DIR, { recursive: true });
      fs.writeFileSync(getDiscoveredPath(), JSON.stringify(merged, null, 2), 'utf-8');
      console.log(`[TopicRadar] 🧬 ${verified.length} nuevos casos verificados en Wikipedia para [${category}].`);
    }
    return verified;
  } catch {
    return [];
  }
}

export async function selectNextDocumentaryTopic(options?: {
  category?: TopicCategory;
  recommendedCategory?: TopicCategory;
  learningBriefEs?: string;
  topicId?: string;
  customTopic?: string;
  forceDiscover?: boolean;
}): Promise<DocumentaryTopic> {
  const history = loadHistory();
  const allTopics = getAllKnownTopics();

  if (options?.customTopic) {
    return {
      id: `custom-${Date.now()}`,
      category: options.category || 'cuerpo_limite',
      titleSeed: options.customTopic,
      angle: `Simulación biológica y física minuto a minuto sobre: ${options.customTopic}`,
      mood: 'tension',
      visualTheme: 'dramatic biomedical simulation, realistic 70mm cinema lighting, high contrast telemetry',
    };
  }

  if (options?.topicId) {
    const exact = allTopics.find(t => t.id === options.topicId);
    if (!exact) throw new Error(`No existe el topicId "${options.topicId}"`);
    const extract =
      (exact.wikiTitleEs && (await fetchWikipediaExtract('es', exact.wikiTitleEs))) ||
      (exact.wikiTitleEn && (await fetchWikipediaExtract('en', exact.wikiTitleEn)));
    if (extract) exact.verifiedFacts = extract;
    return exact;
  }

  const targetCategory =
    options?.category ||
    (options?.recommendedCategory && options.recommendedCategory !== history.lastCategory
      ? options.recommendedCategory
      : pickBalancedNextCategory(history));

  if (options?.forceDiscover) {
    await discoverNewVerifiedTopicsForCategory(targetCategory, history, options?.learningBriefEs);
  }

  let pool = getAllKnownTopics().filter(t => t.category === targetCategory && !isTopicAlreadyUsed(t, history));
  if (pool.length === 0) {
    const discovered = await discoverNewVerifiedTopicsForCategory(targetCategory, history, options?.learningBriefEs);
    pool = discovered.filter(t => !isTopicAlreadyUsed(t, history));
  }
  if (pool.length === 0) {
    pool = getAllKnownTopics().filter(t => !isTopicAlreadyUsed(t, history));
  }
  if (pool.length === 0) {
    throw new Error('Todos los temas locales fueron usados y no se pudo descubrir uno nuevo.');
  }

  const chosen = pool[0];
  if (!chosen.verifiedFacts) {
    const extract =
      (chosen.wikiTitleEs && (await fetchWikipediaExtract('es', chosen.wikiTitleEs))) ||
      (chosen.wikiTitleEn && (await fetchWikipediaExtract('en', chosen.wikiTitleEn)));
    if (extract) chosen.verifiedFacts = extract;
  }

  return chosen;
}

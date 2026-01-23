/**
 * ============================================================================
 * HEATING-CALC.JS - Модуль расчёта теплопотерь и подбора радиаторов Prado
 * ============================================================================
 */

// ============================================================================
// КОНСТАНТЫ И КОЭФФИЦИЕНТЫ
// ============================================================================

const U_VALUES = {
    facade: 0.25,
    pvc: 1.3,
    curtain: 1.4,
    roofMain: 0.20,
    roofSuper: 0.20,
    vents: 1.5
};

const HEAT_TRANSFER_U = {
    pvc: U_VALUES.pvc,
    curtain: U_VALUES.curtain,
    facade: U_VALUES.facade,
    roof: U_VALUES.roofMain
};

const RESERVE_FACTOR = 1.15;
const K_RESERVE = RESERVE_FACTOR;
const NOMINAL_DELTA_T = 50;
const EXPONENT_N = 1.3;

const RADIATOR_CONSTRAINTS = {
    minLength: 400,
    maxLength: 3000,
    warnLength: 2500,
    stepLength: 100
};

const RADIATORS_PER_FLAT = 3;
const Q_PER_RADIATOR_MAX = 1300; // Максимальная мощность одного радиатора, Вт
const L_PER_RADIATOR_MAX = 1800; // Максимальная длина одного радиатора, мм
const KQ_CALIBRATION = 2.2;
const POWER_STEP = 50;

// Ограничения для tender-режима
const MAX_RADIATORS_PER_FLAT_TENDER = 4;      // Максимум приборов на квартиру
const MAX_POWER_RESERVE_FACTOR_TENDER = 1.2;  // Максимальный запас мощности (120%)

// ============================================================================
// РАСЧЁТ МОЩНОСТИ РАДИАТОРОВ
// ============================================================================
//
// Мощность радиатора берётся из каталога (при ΔT = 50K) и пересчитывается
// на фактический температурный напор системы отопления.
//
// Q_проект = Q_каталог * f(ΔT)
// где f(ΔT) = (ΔT / 50)^n, n ≈ 1.3

/**
 * Вычисляет мощность радиатора по типоразмеру из каталога с учётом ΔT.
 *
 * Q_проект = Q_каталог * (ΔT / 50)^n
 *
 * @param {number} type - Тип радиатора (21, 22, 33)
 * @param {number} height - Высота, мм
 * @param {number} length - Длина, мм
 * @param {number} deltaT - Температурный напор, K
 * @returns {number|null} Мощность с учётом ΔT, Вт
 */
function getProjectPower(type, height, length, deltaT) {
    // Находим радиатор в каталоге
    const catalogItem = RADIATOR_CATALOG.find(r =>
        r.type === type && r.height === height && r.length === length
    );

    if (!catalogItem) {
        console.warn(`[Radiator] Типоразмер ${type}×${height}×${length} не найден в каталоге`);
        return null;
    }

    // Каталожная мощность при ΔT=50K
    const Q_nominal = catalogItem.power;

    // Температурная коррекция
    const tempFactor = calculatePowerCorrectionFactor(deltaT);
    const Q_corrected = Q_nominal * tempFactor;

    return Math.round(Q_corrected);
}

// ============================================================================
// РЕЖИМЫ ПОДБОРА РАДИАТОРОВ
// ============================================================================

// Разрешённые типоразмеры для tender-режима (из стадии «Р»)
// Только эти типоразмеры будут использоваться при подборе в tender-режиме
const TENDER_ALLOWED_RADIATORS = [
    // Тип 11 (1 панель, 1 конвектор)
    { type: 11, height: 300, length: 1700 },
    { type: 11, height: 300, length: 1800 },
    // Тип 20 (2 панели, 0 конвекторов)
    { type: 20, height: 300, length: 1200 },
    { type: 20, height: 300, length: 1300 },
    { type: 20, height: 300, length: 1700 },
    { type: 20, height: 300, length: 1800 },
    { type: 20, height: 300, length: 1900 },
    // Тип 21 (2 панели, 1 конвектор)
    { type: 21, height: 300, length: 1200 },
    { type: 21, height: 300, length: 1500 },
    { type: 21, height: 300, length: 1800 },
    { type: 21, height: 300, length: 1900 },
    { type: 21, height: 300, length: 2200 },
    // Тип 22 (2 панели, 2 конвектора)
    { type: 22, height: 300, length: 700 },
    { type: 22, height: 300, length: 800 },
    { type: 22, height: 300, length: 1100 },
    { type: 22, height: 300, length: 1300 },
    { type: 22, height: 300, length: 1400 },
    { type: 22, height: 300, length: 1500 },
    { type: 22, height: 300, length: 1600 },
    { type: 22, height: 300, length: 1700 },
    { type: 22, height: 300, length: 1800 },
    // Тип 33 (3 панели, 3 конвектора)
    { type: 33, height: 300, length: 500 },
    { type: 33, height: 300, length: 600 },
    { type: 33, height: 300, length: 700 },
    { type: 33, height: 300, length: 800 },
    { type: 33, height: 300, length: 900 },
    { type: 33, height: 300, length: 1000 },
    { type: 33, height: 300, length: 1100 },
    { type: 33, height: 300, length: 1200 },
    { type: 33, height: 300, length: 1300 },
    { type: 33, height: 300, length: 1400 },
    { type: 33, height: 300, length: 1600 },
    { type: 33, height: 300, length: 2200 }
];

const SELECTION_MODES = {
    normal: {
        name: 'Обычный',
        allowedTypes: [10, 11, 20, 21, 22, 33],
        allowedHeights: [300, 500, 600],
        maxLengthMM: 2500,
        description: 'Все типы радиаторов, минимизация длины'
    },
    tender: {
        name: 'Тендер (стадия Р)',
        allowedTypes: [11, 20, 21, 22, 33],   // Типы из стадии Р
        fallbackTypes: [],
        allowedHeights: [300],                 // Только высота 300 мм
        maxLengthMM: 2200,                     // Длина до 2200 мм
        useTenderPool: true,                   // Использовать TENDER_ALLOWED_RADIATORS
        description: 'Типоразмеры из стадии Р, высота 300 мм'
    }
};

// Текущий режим подбора (можно менять через UI)
let currentSelectionMode = 'normal';

// ============================================================================
// СТУПЕНЧАТОЕ ПРАВИЛО: КОЛИЧЕСТВО ПРИБОРОВ НА КВАРТИРУ ПО Q_flat
// ============================================================================
//
// Это правило определяет БАЗОВОЕ количество радиаторов на квартиру
// в зависимости от теплопотерь квартиры Q_flat.
//
// Логика: чем больше теплопотери квартиры, тем больше приборов нужно,
// чтобы каждый прибор был разумного размера (не слишком длинный).
//
// После применения этого правила количество может быть УВЕЛИЧЕНО
// (но не уменьшено) ограничениями по Q_PER_RADIATOR_MAX и L_PER_RADIATOR_MAX.

const RADIATOR_COUNT_THRESHOLDS = [
    { maxQ: 500,   count: 1 },  // Q_flat <= 500 Вт → 1 прибор
    { maxQ: 700,   count: 2 },  // 500 < Q_flat <= 700 Вт → 2 прибора
    { maxQ: 2800,  count: 3 },  // 700 < Q_flat <= 2800 Вт → 3 прибора
    { maxQ: Infinity, count: 4 } // Q_flat > 2800 Вт → 4 прибора
];

/**
 * Определяет БАЗОВОЕ количество радиаторов для квартиры по ступенчатому правилу.
 *
 * Это количество вычисляется ДО применения ограничений по мощности и длине.
 * После этого оно может быть увеличено (но не уменьшено) функцией
 * calculateSectionRadiatorsByFlats при проверке Q_PER_RADIATOR_MAX и L_PER_RADIATOR_MAX.
 *
 * @param {number} Q_flat - Теплопотери квартиры, Вт (уже с учётом KQ_CALIBRATION)
 * @returns {number} - Базовое количество радиаторов (1, 2, 3 или 4)
 *
 * @example
 * getBaseRadiatorCountForFlat(400);   // → 1 (Q <= 500)
 * getBaseRadiatorCountForFlat(600);   // → 2 (500 < Q <= 700)
 * getBaseRadiatorCountForFlat(1500);  // → 3 (700 < Q <= 2800)
 * getBaseRadiatorCountForFlat(3500);  // → 4 (Q > 2800)
 */
function getBaseRadiatorCountForFlat(Q_flat) {
    for (const threshold of RADIATOR_COUNT_THRESHOLDS) {
        if (Q_flat <= threshold.maxQ) {
            return threshold.count;
        }
    }
    return 4; // Fallback на максимум
}

// ============================================================================
// ЕДИНЫЙ КАТАЛОГ РАДИАТОРОВ PRADO UNIVERSAL
// ============================================================================
// СТРОГО ИЗ КАТАЛОГА ПРОИЗВОДИТЕЛЯ! Запрещено генерировать размеры формулами!

const RADIATOR_CATALOG = [
    // ===== ТИП 22 (2 панели, 2 конвектора) - ОСНОВНОЙ =====
    // Высота 500
    { manufacturer: 'Prado', type: 22, height: 500, length: 400,  power: 540,  price: 5200 },
    { manufacturer: 'Prado', type: 22, height: 500, length: 500,  power: 675,  price: 6000 },
    { manufacturer: 'Prado', type: 22, height: 500, length: 600,  power: 810,  price: 6800 },
    { manufacturer: 'Prado', type: 22, height: 500, length: 700,  power: 945,  price: 7600 },
    { manufacturer: 'Prado', type: 22, height: 500, length: 800,  power: 1080, price: 8400 },
    { manufacturer: 'Prado', type: 22, height: 500, length: 900,  power: 1215, price: 9200 },
    { manufacturer: 'Prado', type: 22, height: 500, length: 1000, power: 1350, price: 10000 },
    { manufacturer: 'Prado', type: 22, height: 500, length: 1100, power: 1485, price: 10800 },
    { manufacturer: 'Prado', type: 22, height: 500, length: 1200, power: 1620, price: 11600 },
    { manufacturer: 'Prado', type: 22, height: 500, length: 1400, power: 1890, price: 13200 },
    { manufacturer: 'Prado', type: 22, height: 500, length: 1600, power: 2160, price: 14800 },
    { manufacturer: 'Prado', type: 22, height: 500, length: 1800, power: 2430, price: 16400 },
    { manufacturer: 'Prado', type: 22, height: 500, length: 2000, power: 2700, price: 18000 },
    { manufacturer: 'Prado', type: 22, height: 500, length: 2200, power: 2970, price: 19600 },
    { manufacturer: 'Prado', type: 22, height: 500, length: 2600, power: 3510, price: 22800 },
    { manufacturer: 'Prado', type: 22, height: 500, length: 3000, power: 4050, price: 26000 },
    // Высота 600
    { manufacturer: 'Prado', type: 22, height: 600, length: 400,  power: 628,  price: 5900 },
    { manufacturer: 'Prado', type: 22, height: 600, length: 500,  power: 785,  price: 6800 },
    { manufacturer: 'Prado', type: 22, height: 600, length: 600,  power: 942,  price: 7700 },
    { manufacturer: 'Prado', type: 22, height: 600, length: 700,  power: 1099, price: 8600 },
    { manufacturer: 'Prado', type: 22, height: 600, length: 800,  power: 1256, price: 9500 },
    { manufacturer: 'Prado', type: 22, height: 600, length: 900,  power: 1413, price: 10400 },
    { manufacturer: 'Prado', type: 22, height: 600, length: 1000, power: 1570, price: 11300 },
    { manufacturer: 'Prado', type: 22, height: 600, length: 1100, power: 1727, price: 12200 },
    { manufacturer: 'Prado', type: 22, height: 600, length: 1200, power: 1884, price: 13100 },
    { manufacturer: 'Prado', type: 22, height: 600, length: 1400, power: 2198, price: 14900 },
    { manufacturer: 'Prado', type: 22, height: 600, length: 1600, power: 2512, price: 16700 },
    { manufacturer: 'Prado', type: 22, height: 600, length: 1800, power: 2826, price: 18500 },
    { manufacturer: 'Prado', type: 22, height: 600, length: 2000, power: 3140, price: 20300 },
    { manufacturer: 'Prado', type: 22, height: 600, length: 2200, power: 3454, price: 22100 },
    { manufacturer: 'Prado', type: 22, height: 600, length: 2600, power: 4082, price: 25700 },
    { manufacturer: 'Prado', type: 22, height: 600, length: 3000, power: 4710, price: 29300 },
    // Высота 300
    { manufacturer: 'Prado', type: 22, height: 300, length: 400,  power: 300,  price: 4200 },
    { manufacturer: 'Prado', type: 22, height: 300, length: 500,  power: 375,  price: 4800 },
    { manufacturer: 'Prado', type: 22, height: 300, length: 600,  power: 450,  price: 5400 },
    { manufacturer: 'Prado', type: 22, height: 300, length: 700,  power: 525,  price: 6000 },
    { manufacturer: 'Prado', type: 22, height: 300, length: 800,  power: 600,  price: 6600 },
    { manufacturer: 'Prado', type: 22, height: 300, length: 900,  power: 675,  price: 7200 },
    { manufacturer: 'Prado', type: 22, height: 300, length: 1000, power: 750,  price: 7800 },
    { manufacturer: 'Prado', type: 22, height: 300, length: 1100, power: 825,  price: 8400 },
    { manufacturer: 'Prado', type: 22, height: 300, length: 1200, power: 900,  price: 9000 },
    { manufacturer: 'Prado', type: 22, height: 300, length: 1300, power: 975,  price: 9600 },
    { manufacturer: 'Prado', type: 22, height: 300, length: 1400, power: 1050, price: 10200 },
    { manufacturer: 'Prado', type: 22, height: 300, length: 1500, power: 1125, price: 10800 },
    { manufacturer: 'Prado', type: 22, height: 300, length: 1600, power: 1200, price: 11400 },
    { manufacturer: 'Prado', type: 22, height: 300, length: 1700, power: 1275, price: 12000 },
    { manufacturer: 'Prado', type: 22, height: 300, length: 1800, power: 1350, price: 12600 },
    { manufacturer: 'Prado', type: 22, height: 300, length: 2000, power: 1500, price: 13800 },
    { manufacturer: 'Prado', type: 22, height: 300, length: 2200, power: 1650, price: 15000 },

    // ===== ТИП 11 (1 панель, 1 конвектор) - ВЫСОТА 300 =====
    // Удельная мощность ≈ 460 Вт/м, цена ≈ 4300 руб/м
    { manufacturer: 'Prado', type: 11, height: 300, length: 400,  power: 184,  price: 1720 },
    { manufacturer: 'Prado', type: 11, height: 300, length: 500,  power: 230,  price: 2150 },
    { manufacturer: 'Prado', type: 11, height: 300, length: 600,  power: 276,  price: 2580 },
    { manufacturer: 'Prado', type: 11, height: 300, length: 700,  power: 322,  price: 3010 },
    { manufacturer: 'Prado', type: 11, height: 300, length: 800,  power: 368,  price: 3440 },
    { manufacturer: 'Prado', type: 11, height: 300, length: 900,  power: 414,  price: 3870 },
    { manufacturer: 'Prado', type: 11, height: 300, length: 1000, power: 460,  price: 4300 },
    { manufacturer: 'Prado', type: 11, height: 300, length: 1100, power: 506,  price: 4730 },
    { manufacturer: 'Prado', type: 11, height: 300, length: 1200, power: 552,  price: 5160 },
    { manufacturer: 'Prado', type: 11, height: 300, length: 1300, power: 598,  price: 5590 },
    { manufacturer: 'Prado', type: 11, height: 300, length: 1400, power: 644,  price: 6020 },
    { manufacturer: 'Prado', type: 11, height: 300, length: 1500, power: 690,  price: 6450 },
    { manufacturer: 'Prado', type: 11, height: 300, length: 1600, power: 736,  price: 6880 },
    { manufacturer: 'Prado', type: 11, height: 300, length: 1700, power: 782,  price: 7310 },
    { manufacturer: 'Prado', type: 11, height: 300, length: 1800, power: 828,  price: 7740 },
    { manufacturer: 'Prado', type: 11, height: 300, length: 1900, power: 874,  price: 8170 },
    { manufacturer: 'Prado', type: 11, height: 300, length: 2000, power: 920,  price: 8600 },
    { manufacturer: 'Prado', type: 11, height: 300, length: 2200, power: 1012, price: 9460 },
    { manufacturer: 'Prado', type: 11, height: 300, length: 2500, power: 1150, price: 10750 },

    // ===== ТИП 20 (2 панели, 0 конвекторов) - ВЫСОТА 300 =====
    // Удельная мощность ≈ 400 Вт/м, цена ≈ 4900 руб/м
    { manufacturer: 'Prado', type: 20, height: 300, length: 400,  power: 160,  price: 1960 },
    { manufacturer: 'Prado', type: 20, height: 300, length: 500,  power: 200,  price: 2450 },
    { manufacturer: 'Prado', type: 20, height: 300, length: 600,  power: 240,  price: 2940 },
    { manufacturer: 'Prado', type: 20, height: 300, length: 700,  power: 280,  price: 3430 },
    { manufacturer: 'Prado', type: 20, height: 300, length: 800,  power: 320,  price: 3920 },
    { manufacturer: 'Prado', type: 20, height: 300, length: 900,  power: 360,  price: 4410 },
    { manufacturer: 'Prado', type: 20, height: 300, length: 1000, power: 400,  price: 4900 },
    { manufacturer: 'Prado', type: 20, height: 300, length: 1100, power: 440,  price: 5390 },
    { manufacturer: 'Prado', type: 20, height: 300, length: 1200, power: 480,  price: 5880 },
    { manufacturer: 'Prado', type: 20, height: 300, length: 1300, power: 520,  price: 6370 },
    { manufacturer: 'Prado', type: 20, height: 300, length: 1400, power: 560,  price: 6860 },
    { manufacturer: 'Prado', type: 20, height: 300, length: 1500, power: 600,  price: 7350 },
    { manufacturer: 'Prado', type: 20, height: 300, length: 1600, power: 640,  price: 7840 },
    { manufacturer: 'Prado', type: 20, height: 300, length: 1700, power: 680,  price: 8330 },
    { manufacturer: 'Prado', type: 20, height: 300, length: 1800, power: 720,  price: 8820 },
    { manufacturer: 'Prado', type: 20, height: 300, length: 1900, power: 760,  price: 9310 },
    { manufacturer: 'Prado', type: 20, height: 300, length: 2000, power: 800,  price: 9800 },
    { manufacturer: 'Prado', type: 20, height: 300, length: 2200, power: 880,  price: 10780 },

    // ===== ТИП 21 (2 панели, 1 конвектор) - ВЫСОТА 300 =====
    // Удельная мощность ≈ 590 Вт/м, цена ≈ 5500 руб/м
    { manufacturer: 'Prado', type: 21, height: 300, length: 400,  power: 236,  price: 2200 },
    { manufacturer: 'Prado', type: 21, height: 300, length: 500,  power: 295,  price: 2750 },
    { manufacturer: 'Prado', type: 21, height: 300, length: 600,  power: 354,  price: 3300 },
    { manufacturer: 'Prado', type: 21, height: 300, length: 700,  power: 413,  price: 3850 },
    { manufacturer: 'Prado', type: 21, height: 300, length: 800,  power: 472,  price: 4400 },
    { manufacturer: 'Prado', type: 21, height: 300, length: 900,  power: 531,  price: 4950 },
    { manufacturer: 'Prado', type: 21, height: 300, length: 1000, power: 590,  price: 5500 },
    { manufacturer: 'Prado', type: 21, height: 300, length: 1100, power: 649,  price: 6050 },
    { manufacturer: 'Prado', type: 21, height: 300, length: 1200, power: 708,  price: 6600 },
    { manufacturer: 'Prado', type: 21, height: 300, length: 1300, power: 767,  price: 7150 },
    { manufacturer: 'Prado', type: 21, height: 300, length: 1400, power: 826,  price: 7700 },
    { manufacturer: 'Prado', type: 21, height: 300, length: 1500, power: 885,  price: 8250 },
    { manufacturer: 'Prado', type: 21, height: 300, length: 1600, power: 944,  price: 8800 },
    { manufacturer: 'Prado', type: 21, height: 300, length: 1700, power: 1003, price: 9350 },
    { manufacturer: 'Prado', type: 21, height: 300, length: 1800, power: 1062, price: 9900 },
    { manufacturer: 'Prado', type: 21, height: 300, length: 1900, power: 1121, price: 10450 },
    { manufacturer: 'Prado', type: 21, height: 300, length: 2000, power: 1180, price: 11000 },
    { manufacturer: 'Prado', type: 21, height: 300, length: 2200, power: 1298, price: 12100 },

    // ===== ТИП 10 (1 панель, 0 конвекторов) - ВЫСОТА 300 =====
    // Удельная мощность ≈ 320 Вт/м, цена ≈ 3500 руб/м
    { manufacturer: 'Prado', type: 10, height: 300, length: 400,  power: 128,  price: 1400 },
    { manufacturer: 'Prado', type: 10, height: 300, length: 500,  power: 160,  price: 1750 },
    { manufacturer: 'Prado', type: 10, height: 300, length: 600,  power: 192,  price: 2100 },
    { manufacturer: 'Prado', type: 10, height: 300, length: 700,  power: 224,  price: 2450 },
    { manufacturer: 'Prado', type: 10, height: 300, length: 800,  power: 256,  price: 2800 },
    { manufacturer: 'Prado', type: 10, height: 300, length: 900,  power: 288,  price: 3150 },
    { manufacturer: 'Prado', type: 10, height: 300, length: 1000, power: 320,  price: 3500 },
    { manufacturer: 'Prado', type: 10, height: 300, length: 1100, power: 352,  price: 3850 },
    { manufacturer: 'Prado', type: 10, height: 300, length: 1200, power: 384,  price: 4200 },
    { manufacturer: 'Prado', type: 10, height: 300, length: 1300, power: 416,  price: 4550 },
    { manufacturer: 'Prado', type: 10, height: 300, length: 1400, power: 448,  price: 4900 },
    { manufacturer: 'Prado', type: 10, height: 300, length: 1500, power: 480,  price: 5250 },
    { manufacturer: 'Prado', type: 10, height: 300, length: 1600, power: 512,  price: 5600 },
    { manufacturer: 'Prado', type: 10, height: 300, length: 1700, power: 544,  price: 5950 },
    { manufacturer: 'Prado', type: 10, height: 300, length: 1800, power: 576,  price: 6300 },
    { manufacturer: 'Prado', type: 10, height: 300, length: 1900, power: 608,  price: 6650 },
    { manufacturer: 'Prado', type: 10, height: 300, length: 2000, power: 640,  price: 7000 },
    { manufacturer: 'Prado', type: 10, height: 300, length: 2200, power: 704,  price: 7700 },

    // ===== ТИП 33 (3 панели, 3 конвектора) - ВЫСОТА 300 =====
    // Удельная мощность ≈ 1020 Вт/м, цена ≈ 9200 руб/м
    { manufacturer: 'Prado', type: 33, height: 300, length: 400,  power: 408,  price: 3680 },
    { manufacturer: 'Prado', type: 33, height: 300, length: 500,  power: 510,  price: 4600 },
    { manufacturer: 'Prado', type: 33, height: 300, length: 600,  power: 612,  price: 5520 },
    { manufacturer: 'Prado', type: 33, height: 300, length: 700,  power: 714,  price: 6440 },
    { manufacturer: 'Prado', type: 33, height: 300, length: 800,  power: 816,  price: 7360 },
    { manufacturer: 'Prado', type: 33, height: 300, length: 900,  power: 918,  price: 8280 },
    { manufacturer: 'Prado', type: 33, height: 300, length: 1000, power: 1020, price: 9200 },
    { manufacturer: 'Prado', type: 33, height: 300, length: 1100, power: 1122, price: 10120 },
    { manufacturer: 'Prado', type: 33, height: 300, length: 1200, power: 1224, price: 11040 },
    { manufacturer: 'Prado', type: 33, height: 300, length: 1300, power: 1326, price: 11960 },
    { manufacturer: 'Prado', type: 33, height: 300, length: 1400, power: 1428, price: 12880 },
    { manufacturer: 'Prado', type: 33, height: 300, length: 1500, power: 1530, price: 13800 },
    { manufacturer: 'Prado', type: 33, height: 300, length: 1600, power: 1632, price: 14720 },
    { manufacturer: 'Prado', type: 33, height: 300, length: 1700, power: 1734, price: 15640 },
    { manufacturer: 'Prado', type: 33, height: 300, length: 1800, power: 1836, price: 16560 },
    { manufacturer: 'Prado', type: 33, height: 300, length: 1900, power: 1938, price: 17480 },
    { manufacturer: 'Prado', type: 33, height: 300, length: 2000, power: 2040, price: 18400 },
    { manufacturer: 'Prado', type: 33, height: 300, length: 2200, power: 2244, price: 20240 },

    // ===== ТИП 33 (3 панели, 3 конвектора) - МОЩНЫЙ =====
    // Высота 500
    { manufacturer: 'Prado', type: 33, height: 500, length: 400,  power: 740,  price: 7200 },
    { manufacturer: 'Prado', type: 33, height: 500, length: 500,  power: 925,  price: 8300 },
    { manufacturer: 'Prado', type: 33, height: 500, length: 600,  power: 1110, price: 9400 },
    { manufacturer: 'Prado', type: 33, height: 500, length: 700,  power: 1295, price: 10500 },
    { manufacturer: 'Prado', type: 33, height: 500, length: 800,  power: 1480, price: 11600 },
    { manufacturer: 'Prado', type: 33, height: 500, length: 900,  power: 1665, price: 12700 },
    { manufacturer: 'Prado', type: 33, height: 500, length: 1000, power: 1850, price: 13800 },
    { manufacturer: 'Prado', type: 33, height: 500, length: 1100, power: 2035, price: 14900 },
    { manufacturer: 'Prado', type: 33, height: 500, length: 1200, power: 2220, price: 16000 },
    { manufacturer: 'Prado', type: 33, height: 500, length: 1400, power: 2590, price: 18200 },
    { manufacturer: 'Prado', type: 33, height: 500, length: 1600, power: 2960, price: 20400 },
    { manufacturer: 'Prado', type: 33, height: 500, length: 1800, power: 3330, price: 22600 },
    { manufacturer: 'Prado', type: 33, height: 500, length: 2000, power: 3700, price: 24800 },
    // Высота 600
    { manufacturer: 'Prado', type: 33, height: 600, length: 400,  power: 860,  price: 8200 },
    { manufacturer: 'Prado', type: 33, height: 600, length: 500,  power: 1075, price: 9500 },
    { manufacturer: 'Prado', type: 33, height: 600, length: 600,  power: 1290, price: 10800 },
    { manufacturer: 'Prado', type: 33, height: 600, length: 700,  power: 1505, price: 12100 },
    { manufacturer: 'Prado', type: 33, height: 600, length: 800,  power: 1720, price: 13400 },
    { manufacturer: 'Prado', type: 33, height: 600, length: 900,  power: 1935, price: 14700 },
    { manufacturer: 'Prado', type: 33, height: 600, length: 1000, power: 2150, price: 16000 },
    { manufacturer: 'Prado', type: 33, height: 600, length: 1100, power: 2365, price: 17300 },
    { manufacturer: 'Prado', type: 33, height: 600, length: 1200, power: 2580, price: 18600 },
    { manufacturer: 'Prado', type: 33, height: 600, length: 1400, power: 3010, price: 21200 },
    { manufacturer: 'Prado', type: 33, height: 600, length: 1600, power: 3440, price: 23800 },
    { manufacturer: 'Prado', type: 33, height: 600, length: 1800, power: 3870, price: 26400 },
    { manufacturer: 'Prado', type: 33, height: 600, length: 2000, power: 4300, price: 29000 },

    // ===== ТИП 21 (2 панели, 1 конвектор) =====
    // Высота 500
    { manufacturer: 'Prado', type: 21, height: 500, length: 400,  power: 420,  price: 4400 },
    { manufacturer: 'Prado', type: 21, height: 500, length: 500,  power: 525,  price: 5100 },
    { manufacturer: 'Prado', type: 21, height: 500, length: 600,  power: 630,  price: 5800 },
    { manufacturer: 'Prado', type: 21, height: 500, length: 700,  power: 735,  price: 6500 },
    { manufacturer: 'Prado', type: 21, height: 500, length: 800,  power: 840,  price: 7200 },
    { manufacturer: 'Prado', type: 21, height: 500, length: 900,  power: 945,  price: 7900 },
    { manufacturer: 'Prado', type: 21, height: 500, length: 1000, power: 1050, price: 8600 },
    { manufacturer: 'Prado', type: 21, height: 500, length: 1100, power: 1155, price: 9300 },
    { manufacturer: 'Prado', type: 21, height: 500, length: 1200, power: 1260, price: 10000 },
    { manufacturer: 'Prado', type: 21, height: 500, length: 1400, power: 1470, price: 11400 },
    { manufacturer: 'Prado', type: 21, height: 500, length: 1600, power: 1680, price: 12800 },
    { manufacturer: 'Prado', type: 21, height: 500, length: 1800, power: 1890, price: 14200 },
    { manufacturer: 'Prado', type: 21, height: 500, length: 2000, power: 2100, price: 15600 },
    // Высота 600
    { manufacturer: 'Prado', type: 21, height: 600, length: 400,  power: 488,  price: 5100 },
    { manufacturer: 'Prado', type: 21, height: 600, length: 500,  power: 610,  price: 5900 },
    { manufacturer: 'Prado', type: 21, height: 600, length: 600,  power: 732,  price: 6700 },
    { manufacturer: 'Prado', type: 21, height: 600, length: 700,  power: 854,  price: 7500 },
    { manufacturer: 'Prado', type: 21, height: 600, length: 800,  power: 976,  price: 8300 },
    { manufacturer: 'Prado', type: 21, height: 600, length: 900,  power: 1098, price: 9100 },
    { manufacturer: 'Prado', type: 21, height: 600, length: 1000, power: 1220, price: 9900 },
    { manufacturer: 'Prado', type: 21, height: 600, length: 1100, power: 1342, price: 10700 },
    { manufacturer: 'Prado', type: 21, height: 600, length: 1200, power: 1464, price: 11500 },
    { manufacturer: 'Prado', type: 21, height: 600, length: 1400, power: 1708, price: 13100 },
    { manufacturer: 'Prado', type: 21, height: 600, length: 1600, power: 1952, price: 14700 },
    { manufacturer: 'Prado', type: 21, height: 600, length: 1800, power: 2196, price: 16300 },
    { manufacturer: 'Prado', type: 21, height: 600, length: 2000, power: 2440, price: 17900 },

    // ===== ТИП 11 (1 панель, 1 конвектор) =====
    // Высота 500
    { manufacturer: 'Prado', type: 11, height: 500, length: 400,  power: 328,  price: 3400 },
    { manufacturer: 'Prado', type: 11, height: 500, length: 500,  power: 410,  price: 3900 },
    { manufacturer: 'Prado', type: 11, height: 500, length: 600,  power: 492,  price: 4400 },
    { manufacturer: 'Prado', type: 11, height: 500, length: 700,  power: 574,  price: 4900 },
    { manufacturer: 'Prado', type: 11, height: 500, length: 800,  power: 656,  price: 5400 },
    { manufacturer: 'Prado', type: 11, height: 500, length: 900,  power: 738,  price: 5900 },
    { manufacturer: 'Prado', type: 11, height: 500, length: 1000, power: 820,  price: 6400 },
    { manufacturer: 'Prado', type: 11, height: 500, length: 1100, power: 902,  price: 6900 },
    { manufacturer: 'Prado', type: 11, height: 500, length: 1200, power: 984,  price: 7400 },
    { manufacturer: 'Prado', type: 11, height: 500, length: 1400, power: 1148, price: 8400 },
    { manufacturer: 'Prado', type: 11, height: 500, length: 1600, power: 1312, price: 9400 },
    { manufacturer: 'Prado', type: 11, height: 500, length: 1800, power: 1476, price: 10400 },
    { manufacturer: 'Prado', type: 11, height: 500, length: 2000, power: 1640, price: 11400 },
    // Высота 600
    { manufacturer: 'Prado', type: 11, height: 600, length: 400,  power: 380,  price: 3900 },
    { manufacturer: 'Prado', type: 11, height: 600, length: 500,  power: 475,  price: 4500 },
    { manufacturer: 'Prado', type: 11, height: 600, length: 600,  power: 570,  price: 5100 },
    { manufacturer: 'Prado', type: 11, height: 600, length: 700,  power: 665,  price: 5700 },
    { manufacturer: 'Prado', type: 11, height: 600, length: 800,  power: 760,  price: 6300 },
    { manufacturer: 'Prado', type: 11, height: 600, length: 900,  power: 855,  price: 6900 },
    { manufacturer: 'Prado', type: 11, height: 600, length: 1000, power: 950,  price: 7500 },
    { manufacturer: 'Prado', type: 11, height: 600, length: 1100, power: 1045, price: 8100 },
    { manufacturer: 'Prado', type: 11, height: 600, length: 1200, power: 1140, price: 8700 },
    { manufacturer: 'Prado', type: 11, height: 600, length: 1400, power: 1330, price: 9900 },
    { manufacturer: 'Prado', type: 11, height: 600, length: 1600, power: 1520, price: 11100 },
    { manufacturer: 'Prado', type: 11, height: 600, length: 1800, power: 1710, price: 12300 },
    { manufacturer: 'Prado', type: 11, height: 600, length: 2000, power: 1900, price: 13500 },

    // ===== ТИП 10 (1 панель, 0 конвекторов) =====
    // Высота 500
    { manufacturer: 'Prado', type: 10, height: 500, length: 400,  power: 204,  price: 2500 },
    { manufacturer: 'Prado', type: 10, height: 500, length: 500,  power: 255,  price: 2900 },
    { manufacturer: 'Prado', type: 10, height: 500, length: 600,  power: 306,  price: 3300 },
    { manufacturer: 'Prado', type: 10, height: 500, length: 700,  power: 357,  price: 3700 },
    { manufacturer: 'Prado', type: 10, height: 500, length: 800,  power: 408,  price: 4100 },
    { manufacturer: 'Prado', type: 10, height: 500, length: 900,  power: 459,  price: 4500 },
    { manufacturer: 'Prado', type: 10, height: 500, length: 1000, power: 510,  price: 4900 },
    { manufacturer: 'Prado', type: 10, height: 500, length: 1100, power: 561,  price: 5300 },
    { manufacturer: 'Prado', type: 10, height: 500, length: 1200, power: 612,  price: 5700 },
    // Высота 600
    { manufacturer: 'Prado', type: 10, height: 600, length: 400,  power: 236,  price: 2800 },
    { manufacturer: 'Prado', type: 10, height: 600, length: 500,  power: 295,  price: 3300 },
    { manufacturer: 'Prado', type: 10, height: 600, length: 600,  power: 354,  price: 3800 },
    { manufacturer: 'Prado', type: 10, height: 600, length: 700,  power: 413,  price: 4300 },
    { manufacturer: 'Prado', type: 10, height: 600, length: 800,  power: 472,  price: 4800 },
    { manufacturer: 'Prado', type: 10, height: 600, length: 900,  power: 531,  price: 5300 },
    { manufacturer: 'Prado', type: 10, height: 600, length: 1000, power: 590,  price: 5800 },
    { manufacturer: 'Prado', type: 10, height: 600, length: 1100, power: 649,  price: 6300 },
    { manufacturer: 'Prado', type: 10, height: 600, length: 1200, power: 708,  price: 6800 }
];

// Алиас для обратной совместимости
const PRADO_CATALOG = RADIATOR_CATALOG;

// Удельная мощность (Вт/м при ΔT=50K) - для обратной совместимости
const RADIATOR_SPECIFIC_POWER = {
    10: { 300: 320,  500: 510,  600: 590  },
    11: { 300: 460,  500: 820,  600: 950  },
    20: { 300: 400,  500: 720,  600: 840  },  // 2 панели, 0 конвекторов
    21: { 300: 590,  500: 1050, 600: 1220 },
    22: { 300: 750,  500: 1350, 600: 1570 },
    33: { 300: 1020, 500: 1850, 600: 2150 }
};

// Цены (руб/м) - для обратной совместимости
const RADIATOR_PRICES_PER_METER = {
    10: { 300: 3250,  500: 4100,  600: 4800  },
    11: { 300: 4300,  500: 5700,  600: 6500  },
    20: { 300: 4900,  500: 6500,  600: 7400  },  // 2 панели, 0 конвекторов
    21: { 300: 5500,  500: 7300,  600: 8300  },
    22: { 300: 6600,  500: 8700,  600: 9800  },
    33: { 300: 9200,  500: 12400, 600: 14500 }
};

// ============================================================================
// УНИВЕРСАЛЬНЫЕ КРИТЕРИИ КАЧЕСТВА ПОДБОРА
// ============================================================================
// Эти параметры НЕ привязаны к конкретному объекту, а являются общими
// инженерными рекомендациями для жилых зданий.

const SELECTION_QUALITY_CRITERIA = {
    // === ЦЕЛЕВОЕ ЗНАЧЕНИЕ: 3 радиатора на квартиру ===
    // Это основной якорь качества для тендерного расчёта
    targetRadiatorsPerFlat: 3,   // Целевое значение (идеал)
    radiatorsPerFlatMin: 2.5,    // Нижняя граница допустимого коридора
    radiatorsPerFlatMax: 3.5,    // Верхняя граница допустимого коридора

    // Допустимое отклонение мощности от расчётной (100% = точное покрытие)
    // Для тендер-режима: коридор 100%...120% (запас 0...+20%)
    powerReserveMin: 0,          // Минимальный запас мощности, % (0 = покрытие 100%)
    powerReserveMax: 20,         // Максимальный запас мощности, % (+20% допустимо для тендера)
    powerReserveOptimal: 10,     // Оптимальный запас мощности, % (+10%)

    // Флаг режима строгой проверки (для тендера)
    strictMode: false
};

// ============================================================================
// ТЕПЛОВОЙ ЭТАЛОН ДЛЯ РЕЖИМА "РАЗБИЕНИЕ ЭТАЛОНА"
// ============================================================================
// Эталонные значения из ручного расчёта (Prado Universal 11×300×2500).
// Используются ТОЛЬКО в алгоритме подбора, не выводятся в UI.

const THERMAL_ETALON = {
    // === Эталонные значения из ручного расчёта ===
    Q_etalon: 424350,             // Требуемая мощность секции, Вт
    Q_fact: 425225,               // Фактическая мощность ручного варианта, Вт
    N_etalon: 365,                // Количество радиаторов в ручном варианте
    flats_etalon: 348,            // Количество квартир в секции

    // Ручной типоразмер (для справки)
    manual_type: 11,
    manual_height: 300,
    manual_length: 2500,
    manual_power_per_device: 1165, // Средняя мощность одного прибора, Вт

    // === Параметры режима "разбиение эталона" ===
    // Целевое количество радиаторов на квартиру для тендерного вида
    targetRadPerFlat: 2.75,       // Целевое значение (середина коридора)
    radPerFlatMin: 2.5,           // Минимум радиаторов на квартиру
    radPerFlatMax: 3.0,           // Максимум радиаторов на квартиру

    // Допустимый диапазон мощности (относительно Q_etalon)
    powerReserveMin: 0,           // Минимальный запас, % (100% покрытие)
    powerReserveMax: 20,          // Максимальный запас, % (+20%)

    // Требования к структуре подбора
    minTypesRequired: 10,         // Минимум разных типоразмеров

    // Вычисляемые параметры (для секции из 348 квартир)
    // targetN = 348 * 2.75 = 957 радиаторов
    // Q_per_device_target = 424350 / 957 ≈ 443 Вт (менее мощные приборы)

    // Флаг активации режима
    enabled: true
};

// ============================================================================
// ЭТАЛОННАЯ СТРУКТУРА СТАДИИ «Р» (PRADO Universal)
// ============================================================================
// Используется ТОЛЬКО для внутренней настройки алгоритма подбора.
// Не выводится в UI напрямую.

/**
 * Эталонный набор радиаторов по стадии «Р».
 * Содержит распределение по типам для расчёта structurePenalty.
 */
const STAGE_R_REFERENCE = {
    // Детальный список радиаторов (тип×высота×длина → количество)
    items: [
        { type: '10', height: 300, length: 2200, count: 35 },
        { type: '11', height: 300, length: 1500, count: 70 },
        { type: '11', height: 300, length: 1700, count: 36 },
        { type: '11', height: 300, length: 1800, count: 95 },
        { type: '20', height: 300, length: 1200, count: 2 },
        { type: '20', height: 300, length: 1300, count: 3 },
        { type: '20', height: 300, length: 1700, count: 1 },
        { type: '20', height: 300, length: 1800, count: 41 },
        { type: '20', height: 300, length: 1900, count: 44 },
        { type: '21', height: 300, length: 1200, count: 2 },
        { type: '21', height: 300, length: 1500, count: 2 },
        { type: '21', height: 300, length: 1800, count: 2 },
        { type: '21', height: 300, length: 1900, count: 25 },
        { type: '21', height: 300, length: 2200, count: 21 },
        { type: '22', height: 300, length: 700, count: 24 },
        { type: '22', height: 300, length: 800, count: 42 },
        { type: '22', height: 300, length: 1100, count: 28 },
        { type: '22', height: 300, length: 1300, count: 12 },
        { type: '22', height: 300, length: 1400, count: 29 },
        { type: '22', height: 300, length: 1500, count: 25 },
        { type: '22', height: 300, length: 1600, count: 88 },
        { type: '22', height: 300, length: 1700, count: 18 },
        { type: '22', height: 300, length: 1800, count: 3 },
        { type: '33', height: 300, length: 500, count: 26 },
        { type: '33', height: 300, length: 600, count: 28 },
        { type: '33', height: 300, length: 700, count: 6 },
        { type: '33', height: 300, length: 800, count: 18 },
        { type: '33', height: 300, length: 900, count: 14 },
        { type: '33', height: 300, length: 1000, count: 48 },
        { type: '33', height: 300, length: 1100, count: 19 },
        { type: '33', height: 300, length: 1200, count: 15 },
        { type: '33', height: 300, length: 1300, count: 10 },
        { type: '33', height: 300, length: 1400, count: 4 },
        { type: '33', height: 300, length: 1600, count: 2 },
        { type: '33', height: 300, length: 2200, count: 88 }
    ],

    // Агрегированные данные (вычисляются ниже)
    totalCount: 0,
    totalCost: 0,
    avgPricePerDevice: 0,

    // Доли по категориям типов (10, 11, 20, 21, 22, 33)
    typeShares: {},

    // Количество уникальных типоразмеров
    uniqueTypesCount: 0
};

// Вычисляем агрегированные данные для STAGE_R_REFERENCE
(function initStageRReference() {
    const ref = STAGE_R_REFERENCE;
    const typeCountMap = {};

    ref.totalCount = 0;
    ref.uniqueTypesCount = ref.items.length;

    for (const item of ref.items) {
        ref.totalCount += item.count;
        typeCountMap[item.type] = (typeCountMap[item.type] || 0) + item.count;
    }

    // Вычисляем доли по категориям типов
    for (const [type, count] of Object.entries(typeCountMap)) {
        ref.typeShares[type] = count / ref.totalCount;
    }

    // Средняя цена будет вычислена при загрузке каталога
    // (пока используем приблизительную оценку)
    ref.avgPricePerDevice = 14000;  // Примерная средняя цена радиатора, руб.
    ref.totalCost = ref.totalCount * ref.avgPricePerDevice;

    console.log(`[STAGE_R] Эталон: ${ref.totalCount} шт, ${ref.uniqueTypesCount} типоразмеров`);
    console.log(`[STAGE_R] Доли по типам:`, ref.typeShares);
})();

/**
 * Вычисляет штраф за использование малого количества типов радиаторов.
 *
 * УНИВЕРСАЛЬНАЯ функция — НЕ привязана к конкретному объекту/эталону.
 * Штрафует монотипные решения, поощряет разнообразие типоразмеров.
 *
 * @param {Array} radiators - Массив подобранных радиаторов [{type, count, ...}, ...]
 * @param {number} totalCount - Общее количество радиаторов
 * @returns {object} - { penalty, details }
 */
function calculateStructurePenalty(radiators, totalCount) {
    if (!radiators || radiators.length === 0 || totalCount <= 0) {
        return { penalty: 100, details: { reason: 'empty' } };
    }

    const numTypes = radiators.length;

    // === МИНИМАЛЬНОЕ ТРЕБОВАНИЕ: 10 ТИПОРАЗМЕРОВ ДЛЯ ТЕНДЕР-РЕЖИМА ===
    const MIN_TYPES_REQUIRED = 10;

    // === КРИТИЧЕСКИЙ БАРЬЕР: < 10 ТИПОВ НЕДОПУСТИМО ===
    // Варианты с менее чем 10 типоразмерами получают ОГРОМНЫЙ штраф (+1000),
    // который гарантирует, что они НИКОГДА не будут выбраны как лучшие.
    let typeDiversityPenalty;

    if (numTypes < MIN_TYPES_REQUIRED) {
        // ЖЁСТКОЕ УСЛОВИЕ: < 10 типов = недопустимый вариант для тендера
        typeDiversityPenalty = 1000;  // КРИТИЧЕСКИЙ БАРЬЕР — гарантированный проигрыш
    } else {
        typeDiversityPenalty = 0;     // 10+ типов — без штрафа
    }

    // === БОНУС ЗА БОЛЬШОЕ КОЛИЧЕСТВО ТИПОРАЗМЕРОВ (ТОЛЬКО ДЛЯ ≥10 ТИПОВ) ===
    // Чем больше разных типоразмеров используется, тем лучше для тендера.
    // Бонусы применяются ТОЛЬКО к вариантам, прошедшим минимальный порог.
    let diversityBonus = 0;
    if (numTypes >= 20) {
        diversityBonus = -100; // Максимальный бонус за 20+ типов
    } else if (numTypes >= 18) {
        diversityBonus = -80;  // Отличный бонус за 18-19 типов
    } else if (numTypes >= 15) {
        diversityBonus = -60;  // Очень хороший бонус за 15-17 типов
    } else if (numTypes >= 12) {
        diversityBonus = -45;  // Хороший бонус за 12-14 типов
    } else if (numTypes >= 10) {
        diversityBonus = -35;  // Базовый бонус за 10-11 типов (МИНИМАЛЬНЫЙ ПОРОГ)
    }
    // Варианты < 10 типов не получают бонусов (они уже заблокированы штрафом +1000)

    // === БОНУС ЗА РАЗНООБРАЗИЕ КАТЕГОРИЙ ТИПОВ ===
    // Подсчитываем количество разных категорий (10, 11, 20, 21, 22, 33)
    const typeCategories = new Set(radiators.map(r => r.type));
    const numCategories = typeCategories.size;

    // УСИЛЕННЫЙ бонус за использование разных категорий типов
    // Смесь 10/11/20/21/22/33 значительно лучше, чем много вариантов одного типа
    let categoryBonus = 0;
    if (numCategories >= 6) {
        categoryBonus = -25;  // Максимальный бонус за все 6 категорий
    } else if (numCategories >= 5) {
        categoryBonus = -20;  // Отличный бонус за 5 категорий
    } else if (numCategories >= 4) {
        categoryBonus = -15;  // Хороший бонус за 4 категории
    } else if (numCategories >= 3) {
        categoryBonus = -10;  // Умеренный бонус за 3 категории
    } else if (numCategories === 2) {
        categoryBonus = -5;   // Небольшой бонус за 2 категории
    }

    // Итоговый penalty может быть отрицательным — это нормально,
    // означает что решение с большим разнообразием получает преимущество
    const totalPenalty = typeDiversityPenalty + diversityBonus + categoryBonus;

    return {
        penalty: totalPenalty,
        details: {
            numTypes,
            numCategories,
            typeCategories: Array.from(typeCategories),
            typeDiversityPenalty,
            diversityBonus,
            categoryBonus
        }
    };
}

/**
 * Вычисляет штраф за слишком дешёвое решение относительно средней цены каталога.
 *
 * УНИВЕРСАЛЬНАЯ функция — НЕ привязана к конкретному объекту/эталону.
 * Штрафует только подозрительно дешёвые решения (типично — монотип лёгкого типа).
 *
 * @param {number} totalCost - Фактическая стоимость подбора, руб.
 * @param {number} totalCount - Фактическое количество радиаторов
 * @param {number} catalogAvgPrice - Средняя цена радиатора в текущем каталоге (опционально)
 * @returns {object} - { penalty, details }
 */
function calculateCostPenalty(totalCost, totalCount, catalogAvgPrice = 0) {
    if (totalCost <= 0 || totalCount <= 0) {
        return { penalty: 0, details: { reason: 'no cost data' } };
    }

    // Средняя цена за прибор в фактическом подборе
    const avgPriceFact = totalCost / totalCount;

    // Если средняя цена каталога не передана, не штрафуем
    if (!catalogAvgPrice || catalogAvgPrice <= 0) {
        return {
            penalty: 0,
            details: {
                avgPriceFact: Math.round(avgPriceFact),
                catalogAvgPrice: 0,
                reason: 'no catalog avg price'
            }
        };
    }

    // Отклонение средней цены от средней по каталогу (в %)
    const priceDeviation = (avgPriceFact - catalogAvgPrice) / catalogAvgPrice;

    // Мягкий штраф только за СЛИШКОМ ДЕШЁВЫЕ решения
    // (подозрительно дешёвое = выбраны только лёгкие/короткие типы)
    let pricePenalty = 0;

    if (priceDeviation < -0.25) {
        // Более чем на 25% дешевле средней по каталогу
        pricePenalty = Math.abs(priceDeviation) * 8;
    } else if (priceDeviation < -0.15) {
        // На 15-25% дешевле — небольшой штраф
        pricePenalty = Math.abs(priceDeviation) * 4;
    }
    // Дорогие решения НЕ штрафуем — это нормально для смеси мощных типов

    return {
        penalty: pricePenalty,
        details: {
            avgPriceFact: Math.round(avgPriceFact),
            catalogAvgPrice: Math.round(catalogAvgPrice),
            priceDeviationPercent: Math.round(priceDeviation * 100),
            pricePenalty
        }
    };
}

/**
 * Комплексная оценка качества подбора с учётом структуры и стоимости.
 *
 * УНИВЕРСАЛЬНАЯ функция — НЕ привязана к конкретному объекту/эталону.
 *
 * Объединяет:
 * - validateSelectionQuality (радиаторы/кв., мощность)
 * - calculateStructurePenalty (разнообразие типов — СИЛЬНЫЙ ВЕС)
 * - calculateCostPenalty (защита от «подозрительно дешёвых» решений)
 *
 * @param {number} totalDevices - Общее количество радиаторов
 * @param {number} totalPowerW - Суммарная мощность, Вт
 * @param {number} flats - Количество квартир
 * @param {number} Q_required - Требуемая мощность, Вт
 * @param {Array} radiators - Массив типов радиаторов [{type, count, price, ...}]
 * @param {number} totalCost - Общая стоимость, руб.
 * @param {number} catalogAvgPrice - Средняя цена радиатора в каталоге (опционально)
 * @returns {object} - Расширенная оценка качества
 */
function evaluateSelectionQualityExtended(totalDevices, totalPowerW, flats, Q_required, radiators, totalCost, catalogAvgPrice = 0, customCriteria = null) {
    // Определяем критерии оценки
    // Если включён режим эталона, используем параметры из THERMAL_ETALON
    const useEtalonMode = THERMAL_ETALON.enabled && !customCriteria;
    const criteria = customCriteria || (useEtalonMode ? {
        targetRadiatorsPerFlat: THERMAL_ETALON.targetRadPerFlat,
        radiatorsPerFlatMin: THERMAL_ETALON.radPerFlatMin,
        radiatorsPerFlatMax: THERMAL_ETALON.radPerFlatMax,
        powerReserveMin: THERMAL_ETALON.powerReserveMin,
        powerReserveMax: THERMAL_ETALON.powerReserveMax,
        powerReserveOptimal: (THERMAL_ETALON.powerReserveMin + THERMAL_ETALON.powerReserveMax) / 2
    } : SELECTION_QUALITY_CRITERIA);

    // Базовая оценка (радиаторы/кв. и мощность)
    const baseQuality = validateSelectionQuality(totalDevices, totalPowerW, flats, Q_required, criteria);

    // Структурный штраф (разнообразие типов)
    const structureResult = calculateStructurePenalty(radiators, totalDevices);

    // Стоимостной штраф (защита от слишком дешёвых решений)
    const costResult = calculateCostPenalty(totalCost, totalDevices, catalogAvgPrice);

    // === КОМБИНИРОВАННЫЙ SCORE ===
    // Веса подобраны так, чтобы:
    // 1. Монотип (structurePenalty=50) ВСЕГДА проигрывал комбинациям 2-3 типов
    //    при одинаковых базовых показателях (rad/кв., мощность)
    // 2. Базовые критерии (rad/кв., мощность) остаются приоритетными
    // 3. Стоимость — только мягкий фактор
    //
    // Пример сравнения:
    // - Монотип 20×300×1200: baseScore=2, structurePenalty=50 → score = 2 + 50*1.0 = 52
    // - 3 типа 22+33+11:     baseScore=3, structurePenalty=0  → score = 3 + 0 = 3
    // Вывод: 3 типа выигрывают с большим запасом.

    const combinedScore =
        baseQuality.score +
        structureResult.penalty * 1.0 +  // Полный вес — монотип должен проигрывать
        costResult.penalty * 0.2;         // Мягкий фактор

    return {
        ...baseQuality,
        score: combinedScore,  // Перезаписываем score комбинированным
        baseScore: baseQuality.score,
        structurePenalty: structureResult.penalty,
        structureDetails: structureResult.details,
        costPenalty: costResult.penalty,
        costDetails: costResult.details
    };
}

/**
 * Вычисляет допустимые границы количества радиаторов на основе количества квартир.
 * Универсальная функция, не привязанная к конкретному объекту.
 *
 * @param {number} flats - Количество квартир
 * @param {object} criteria - Критерии качества (опционально)
 * @returns {object} - { minRads, maxRads, optimalRads }
 */
function calculateRadiatorCountLimits(flats, criteria = SELECTION_QUALITY_CRITERIA) {
    const minRads = Math.ceil(flats * criteria.radiatorsPerFlatMin);
    const maxRads = Math.floor(flats * criteria.radiatorsPerFlatMax);
    const optimalRads = Math.round(flats * 3); // Оптимум: 3 радиатора на квартиру

    return { minRads, maxRads, optimalRads };
}

/**
 * Вычисляет допустимые границы мощности на основе расчётных теплопотерь.
 * Универсальная функция, не привязанная к конкретному объекту.
 *
 * @param {number} Q_required - Требуемая мощность, Вт
 * @param {object} criteria - Критерии качества (опционально)
 * @returns {object} - { minPower, maxPower, optimalPower }
 */
function calculatePowerLimits(Q_required, criteria = SELECTION_QUALITY_CRITERIA) {
    const minPower = Q_required * (1 + criteria.powerReserveMin / 100);
    const maxPower = Q_required * (1 + criteria.powerReserveMax / 100);
    const optimalPower = Q_required * (1 + criteria.powerReserveOptimal / 100);

    return {
        minPower: Math.round(minPower),
        maxPower: Math.round(maxPower),
        optimalPower: Math.round(optimalPower)
    };
}

/**
 * Проверяет и оценивает качество подбора радиаторов.
 *
 * НЕ отбрасывает решения, а оценивает их по шкале качества.
 * Основной якорь: целевые 3 радиатора на квартиру.
 *
 * @param {number} totalDevices - Общее количество радиаторов
 * @param {number} totalPowerW - Суммарная мощность, Вт
 * @param {number} flats - Количество квартир
 * @param {number} Q_required - Требуемая мощность, Вт
 * @param {object} criteria - Критерии качества (опционально)
 * @returns {object} - { isValid, isOptimal, issues[], warnings[], score, metrics }
 */
function validateSelectionQuality(totalDevices, totalPowerW, flats, Q_required, criteria = SELECTION_QUALITY_CRITERIA) {
    const issues = [];      // Критические проблемы
    const warnings = [];    // Предупреждения (мягкие отклонения)

    const radiatorsPerFlat = flats > 0 ? totalDevices / flats : 0;
    const powerReservePercent = Q_required > 0 ? ((totalPowerW / Q_required) - 1) * 100 : 0;

    // === ОЦЕНКА БЛИЗОСТИ К ЦЕЛЕВЫМ 3 РАДИАТОРАМ/КВ. ===
    const target = criteria.targetRadiatorsPerFlat;
    const deviationFromTarget = Math.abs(radiatorsPerFlat - target);
    const isInCorridor = radiatorsPerFlat >= criteria.radiatorsPerFlatMin &&
                         radiatorsPerFlat <= criteria.radiatorsPerFlatMax;
    const isOptimalCount = deviationFromTarget <= 0.1; // Почти идеально (2.9–3.1)

    // Расчёт штрафа за отклонение от целевых 3 (0 = идеально, больше = хуже)
    // Штраф растёт квадратично для большего отклонения
    const countPenalty = deviationFromTarget * deviationFromTarget * 10;

    // === ОЦЕНКА МОЩНОСТИ ===
    const isGoodPower = powerReservePercent >= criteria.powerReserveMin &&
                        powerReservePercent <= criteria.powerReserveMax;
    const powerPenalty = isGoodPower ? 0 : Math.abs(powerReservePercent - criteria.powerReserveOptimal) * 0.5;

    // === ФОРМИРОВАНИЕ ПРЕДУПРЕЖДЕНИЙ И ПРОБЛЕМ ===

    // Радиаторы на квартиру
    if (!isInCorridor) {
        if (radiatorsPerFlat < criteria.radiatorsPerFlatMin) {
            warnings.push(`Мало радиаторов: ${radiatorsPerFlat.toFixed(2)} шт/кв. (цель: ${target}, коридор: ${criteria.radiatorsPerFlatMin}–${criteria.radiatorsPerFlatMax})`);
        } else {
            warnings.push(`Много радиаторов: ${radiatorsPerFlat.toFixed(2)} шт/кв. (цель: ${target}, коридор: ${criteria.radiatorsPerFlatMin}–${criteria.radiatorsPerFlatMax})`);
        }
    } else if (!isOptimalCount) {
        // В коридоре, но не идеально
        const direction = radiatorsPerFlat < target ? 'меньше' : 'больше';
        warnings.push(`Радиаторов ${radiatorsPerFlat.toFixed(2)} шт/кв. (${direction} целевых ${target})`);
    }

    // Мощность
    if (powerReservePercent < criteria.powerReserveMin) {
        issues.push(`Недостаточная мощность: ${powerReservePercent.toFixed(1)}% (нужно ≥${criteria.powerReserveMin}%)`);
    } else if (powerReservePercent > criteria.powerReserveMax) {
        warnings.push(`Избыточная мощность: +${powerReservePercent.toFixed(1)}% (рекомендуется ≤+${criteria.powerReserveMax}%)`);
    }

    // === ОБЩАЯ ОЦЕНКА (SCORE) ===
    // Чем меньше score, тем лучше. 0 = идеальный вариант.
    // Используется для ранжирования вариантов.
    const score = countPenalty + powerPenalty + (issues.length * 100);

    // Качество: "отлично" / "хорошо" / "допустимо" / "плохо"
    let quality;
    if (isOptimalCount && isGoodPower && issues.length === 0) {
        quality = 'excellent';  // Идеально: ~3 рад/кв, мощность в норме
    } else if (isInCorridor && isGoodPower && issues.length === 0) {
        quality = 'good';       // Хорошо: в коридоре, мощность в норме
    } else if (issues.length === 0) {
        quality = 'acceptable'; // Допустимо: есть предупреждения, но нет критических проблем
    } else {
        quality = 'poor';       // Плохо: есть критические проблемы
    }

    return {
        isValid: issues.length === 0,           // Нет критических проблем
        isOptimal: isOptimalCount && isGoodPower, // Идеальный вариант
        isInCorridor,                           // В допустимом коридоре
        quality,                                // Категория качества
        score,                                  // Числовая оценка для ранжирования (меньше = лучше)
        issues,                                 // Критические проблемы
        warnings,                               // Предупреждения
        metrics: {
            radiatorsPerFlat: Math.round(radiatorsPerFlat * 100) / 100,
            targetRadiatorsPerFlat: target,
            deviationFromTarget: Math.round(deviationFromTarget * 100) / 100,
            powerReservePercent: Math.round(powerReservePercent * 10) / 10,
            totalDevices,
            totalPowerW,
            flats,
            Q_required
        }
    };
}

/**
 * Вычисляет процент отклонения с защитой от undefined/NaN.
 *
 * @param {number} Q_required - Требуемая мощность, Вт
 * @param {number} Q_fact - Фактическая мощность, Вт
 * @returns {number} - Процент отклонения (положительный = запас)
 */
function calculateDeltaPercent(Q_required, Q_fact) {
    if (!Q_required || !Q_fact || isNaN(Q_required) || isNaN(Q_fact) || Q_required === 0) {
        return 0;
    }
    return Math.round(((Q_fact / Q_required) - 1) * 100 * 10) / 10;
}

/**
 * Вычисляет статистику по массиву радиаторов.
 * Универсальная функция для получения итогов.
 *
 * @param {Array} radiators - Массив радиаторов (devices)
 * @param {number} flats - Количество квартир (опционально, для расчёта N_per_flat)
 * @returns {object} - { totalPowerW, totalDevices, avgPowerW, radiatorsPerFlat }
 */
function calculateRadiatorsStats(radiators, flats = null) {
    if (!radiators || !Array.isArray(radiators) || radiators.length === 0) {
        return {
            totalPowerW: 0,
            totalDevices: 0,
            avgPowerW: 0,
            radiatorsPerFlat: 0
        };
    }

    let totalPowerW = 0;
    let totalDevices = 0;

    for (const rad of radiators) {
        // Получаем количество (с учётом разных полей)
        const count = rad.count || rad.splitCount || 1;
        // Получаем мощность (с учётом разных полей)
        const power = rad.power || rad.totalPower || rad.actualPowerW || 0;

        totalDevices += count;
        totalPowerW += power * count;
    }

    const avgPowerW = totalDevices > 0 ? Math.round(totalPowerW / totalDevices) : 0;
    const radiatorsPerFlat = flats && flats > 0 ? Math.round((totalDevices / flats) * 10) / 10 : 0;

    return {
        totalPowerW: Math.round(totalPowerW),
        totalDevices,
        avgPowerW,
        radiatorsPerFlat,
        totalPowerKW: Math.round(totalPowerW) / 1000
    };
}

// Устаревшие константы - оставлены для обратной совместимости
// ВАЖНО: НЕ используйте эти константы в новом коде!
// Используйте calculateRadiatorCountLimits() и calculatePowerLimits()
const N_MIN_RADS = 90;   // @deprecated - используйте calculateRadiatorCountLimits()
const N_MAX_RADS = 200;  // @deprecated - используйте calculateRadiatorCountLimits()
const Q_TARGET_MIN = 161399; // @deprecated - используйте calculatePowerLimits()

// ============================================================================
// ФУНКЦИЯ ВЫБОРКИ РАДИАТОРОВ ДЛЯ ОПТИМИЗАЦИИ (БЕЗ ГЕНЕРАЦИИ!)
// ============================================================================

/**
 * Получение радиаторов для оптимизации СТРОГО из каталога
 *
 * НЕТ ГЕНЕРАЦИИ размеров! Только фильтрация каталога.
 *
 * @param {number} deltaT - Температурный напор, K
 * @param {object} filter - Параметры фильтрации
 * @returns {Array} - Отфильтрованные каталожные радиаторы
 */
function getOptimizationRadiators(deltaT, filter = {}) {
    // Значения фильтра по умолчанию
    const {
        manufacturer = 'Prado',        // Только Prado
        types = [22, 33],              // Только мощные типы
        heights = [500, 600],          // Стандартные высоты
        minLength = 800,               // Минимальная длина
        maxLength = 2000               // Максимальная длина
    } = filter;

    const correctionFactor = calculatePowerCorrectionFactor(deltaT);

    // ТОЛЬКО ФИЛЬТРАЦИЯ КАТАЛОГА, БЕЗ ГЕНЕРАЦИИ!
    const result = RADIATOR_CATALOG
        .filter(r => {
            // Фильтр по производителю
            if (r.manufacturer !== manufacturer) return false;
            // Фильтр по типу
            if (!types.includes(r.type)) return false;
            // Фильтр по высоте
            if (!heights.includes(r.height)) return false;
            // Фильтр по длине
            if (r.length < minLength || r.length > maxLength) return false;
            return true;
        })
        .map(r => {
            // Пересчёт мощности для фактического ΔT
            const tempCorrectedPower = Math.round(r.power * correctionFactor);

            return {
                // Копируем ВСЕ данные из каталога без изменений
                manufacturer: r.manufacturer,
                type: r.type,
                height: r.height,
                lengthMM: r.length,  // Каталожная длина!
                powerNominal: r.power,  // Каталожная мощность при ΔT=50K
                powerTempCorrected: tempCorrectedPower,  // Мощность с учётом ΔT
                power: tempCorrectedPower,  // Мощность с учётом ΔT
                price: r.price,  // Каталожная цена!
                label: `Тип ${r.type} ${r.height}×${r.length}`,
                key: `${r.type}_${r.height}_${r.length}`
            };
        });

    console.log(`[Каталог] Выбрано ${result.length} позиций из каталога ${manufacturer}`);
    console.log(`[Каталог] Фильтр: типы=${types}, высоты=${heights}, длина ${minLength}-${maxLength}`);

    return result;
}

/**
 * Проверяет, существует ли типоразмер в каталоге PRADO
 * @param {number} type - Тип радиатора (22, 33)
 * @param {number} height - Высота в мм
 * @param {number} length - Длина в мм
 * @param {string} manufacturer - Производитель (по умолчанию 'Prado')
 * @returns {boolean} true если существует в каталоге
 */
function isValidCatalogSize(type, height, length, manufacturer = 'Prado') {
    return RADIATOR_CATALOG.some(r =>
        r.manufacturer === manufacturer &&
        r.type === type &&
        r.height === height &&
        r.length === length
    );
}

/**
 * Валидирует массив радиаторов против каталога PRADO
 * Фильтрует только существующие типоразмеры, логирует ошибки для фантомных
 * @param {Array} radiators - Массив радиаторов для валидации
 * @returns {Array} Только валидные радиаторы из каталога
 */
function validateRadiatorsAgainstCatalog(radiators) {
    if (!radiators || !Array.isArray(radiators)) return [];

    const validRadiators = [];
    const phantomSizes = [];

    for (const rad of radiators) {
        const type = rad.type;
        const height = rad.height;
        const length = rad.lengthMM || rad.length;
        const manufacturer = rad.manufacturer || 'Prado';

        if (isValidCatalogSize(type, height, length, manufacturer)) {
            validRadiators.push(rad);
        } else {
            phantomSizes.push({
                type,
                height,
                length,
                manufacturer,
                label: `Тип ${type} ${height}×${length}`
            });
        }
    }

    // Логируем все найденные фантомные размеры
    if (phantomSizes.length > 0) {
        console.error('[ОШИБКА КАТАЛОГА] Обнаружены фантомные типоразмеры, отсутствующие в PRADO:');
        phantomSizes.forEach(p => {
            console.error(`  ❌ ${p.label} (производитель: ${p.manufacturer})`);
        });
        console.error('[ОШИБКА КАТАЛОГА] Эти размеры НЕ будут отображены. Проверьте логику оптимизации!');
    }

    return validRadiators;
}

// ============================================================================
// ФУНКЦИИ РАСЧЁТА
// ============================================================================

function calculateDeltaT(t_supply, t_return, t_room) {
    return ((t_supply + t_return) / 2) - t_room;
}

function calculatePowerCorrectionFactor(deltaT) {
    if (deltaT <= 0) return 0;
    return Math.pow(deltaT / NOMINAL_DELTA_T, EXPONENT_N);
}

function calculateEnvelopeDeltaT(tInside, tOutside) {
    return tInside - tOutside;
}

function calculateHeatLoss(area, U, deltaT) {
    return area * U * deltaT;
}

function calculateTotalEnvelopeHeatLoss(envelopeAreas, uValues, deltaT, reserveFactor) {
    const S = {
        facade: parseFloat(envelopeAreas.facade) || 0,
        pvc: parseFloat(envelopeAreas.pvc) || 0,
        curtain: parseFloat(envelopeAreas.curtain) || 0,
        roofMain: parseFloat(envelopeAreas.roofMain) || 0,
        roofSuper: parseFloat(envelopeAreas.roofSuper) || 0,
        vents: parseFloat(envelopeAreas.vents) || 0
    };

    const U = uValues || U_VALUES;
    const k = reserveFactor || RESERVE_FACTOR;

    const Q_facade = calculateHeatLoss(S.facade, U.facade, deltaT);
    const Q_pvc = calculateHeatLoss(S.pvc, U.pvc, deltaT);
    const Q_curtain = calculateHeatLoss(S.curtain, U.curtain, deltaT);
    const Q_roofMain = calculateHeatLoss(S.roofMain, U.roofMain, deltaT);
    const Q_roofSuper = calculateHeatLoss(S.roofSuper, U.roofSuper, deltaT);
    const Q_vents = calculateHeatLoss(S.vents, U.vents, deltaT);

    const Q_roof = Q_roofMain + Q_roofSuper;
    const Q_total_raw = Q_facade + Q_pvc + Q_curtain + Q_roof + Q_vents;
    const Q_total = Q_total_raw * k;
    const Q_total_rounded = Math.ceil(Q_total / POWER_STEP) * POWER_STEP;
    const S_total = S.facade + S.pvc + S.curtain + S.roofMain + S.roofSuper;

    return {
        areas: {
            facade: S.facade, pvc: S.pvc, curtain: S.curtain,
            roofMain: S.roofMain, roofSuper: S.roofSuper,
            roofTotal: S.roofMain + S.roofSuper,
            vents: S.vents, total: S_total
        },
        heatLoss: {
            Q_facade: Math.round(Q_facade),
            Q_pvc: Math.round(Q_pvc),
            Q_curtain: Math.round(Q_curtain),
            Q_roof: Math.round(Q_roof),
            Q_vents: Math.round(Q_vents)
        },
        Q_total_raw: Math.round(Q_total_raw),
        Q_total: Math.round(Q_total),
        Q_total_rounded,
        Q_total_kW: Q_total_rounded / 1000,
        specific: {
            q_per_m2_envelope: S_total > 0 ? Math.round(Q_total_rounded / S_total) : 0
        },
        params: { deltaT, reserveFactor: k, uValues: { ...U } }
    };
}

function distributeHeatLossBySections(Qtotal, sections, envelopeDetails = null) {
    if (!sections || sections.length === 0) return [];

    const weights = sections.map(section => {
        const weight = Number(section.flatsTotal) ||
                       (Number(section.floors) || 0) * (Number(section.apartmentsPerFloor) || 4);
        return { section, weight };
    });

    const sumWeight = weights.reduce((acc, w) => acc + w.weight, 0);

    if (sumWeight === 0) {
        return weights.map(w => ({
            sectionId: w.section.id, name: w.section.name,
            floors: w.section.floors, apartmentsPerFloor: w.section.apartmentsPerFloor || 4,
            apartments: 0, heatLoss: { Q_facade: 0, Q_pvc: 0, Q_curtain: 0, Q_roof: 0, Q_vents: 0 },
            heatLossTotal: 0, heatLossRounded: 0, Q_total_rounded: 0, heatLossKW: 0, ratio: 0
        }));
    }

    return weights.map(({ section, weight }) => {
        const ratio = weight / sumWeight;
        const heatLossTotal = Qtotal * ratio;
        const heatLossRounded = Math.ceil(heatLossTotal / POWER_STEP) * POWER_STEP;

        let heatLossDetails = { Q_facade: 0, Q_pvc: 0, Q_curtain: 0, Q_roof: 0, Q_vents: 0 };
        if (envelopeDetails) {
            heatLossDetails = {
                Q_facade: Math.round((envelopeDetails.Q_facade || 0) * ratio),
                Q_pvc: Math.round((envelopeDetails.Q_pvc || 0) * ratio),
                Q_curtain: Math.round((envelopeDetails.Q_curtain || 0) * ratio),
                Q_roof: Math.round((envelopeDetails.Q_roof || 0) * ratio),
                Q_vents: Math.round((envelopeDetails.Q_vents || 0) * ratio)
            };
        }

        return {
            sectionId: section.id, name: section.name,
            floors: section.floors, apartmentsPerFloor: section.apartmentsPerFloor || 4,
            apartments: weight, heatLoss: heatLossDetails,
            heatLossTotal: Math.round(heatLossTotal),
            heatLossRounded, Q_total_rounded: heatLossRounded,
            heatLossKW: heatLossRounded / 1000,
            ratio: Math.round(ratio * 1000) / 10
        };
    });
}

// ============================================================================
// ПОДБОР РАДИАТОРОВ
// ============================================================================

function getSpecificPower(type, height) {
    const typeData = RADIATOR_SPECIFIC_POWER[type];
    if (!typeData) return null;
    return typeData[height] || null;
}

function getCorrectedSpecificPower(type, height, deltaT) {
    const nominalPower = getSpecificPower(type, height);
    if (!nominalPower) return null;
    const factor = calculatePowerCorrectionFactor(deltaT);
    return nominalPower * factor;
}

// ============================================================================
// РАСЧЁТ ДЛИНЫ РАДИАТОРА ПО МОЩНОСТИ (для ручного режима)
// ============================================================================

/**
 * Расчёт длины радиатора для заданной мощности.
 * Используется в быстром калькуляторе и ручном режиме подбора.
 *
 * @param {number} powerW - Требуемая мощность, Вт
 * @param {number} type - Тип радиатора (10, 11, 20, 21, 22, 33)
 * @param {number} height - Высота радиатора, мм
 * @param {number} deltaT - Температурный напор, K
 * @returns {object} - Результат расчёта
 */
function calculateRadiatorLength(powerW, type, height, deltaT) {
    if (powerW <= 0 || deltaT <= 0) {
        return { success: false, error: 'Некорректные параметры' };
    }

    // Получаем скорректированную удельную мощность (Вт/м)
    const correctedSpecificPower = getCorrectedSpecificPower(type, height, deltaT);
    if (!correctedSpecificPower) {
        return { success: false, error: `Тип ${type} с высотой ${height} мм не найден` };
    }

    // Расчётная длина в мм
    const calculatedLengthMM = (powerW / correctedSpecificPower) * 1000;

    // Округление до 100 мм вверх
    let lengthMM = Math.ceil(calculatedLengthMM / RADIATOR_CONSTRAINTS.stepLength) * RADIATOR_CONSTRAINTS.stepLength;

    // Ограничение минимальной длины
    lengthMM = Math.max(lengthMM, RADIATOR_CONSTRAINTS.minLength);

    // Проверка на необходимость разделения
    let needsSplit = false;
    let splitCount = 1;
    let warning = null;
    let originalLengthMM = lengthMM;

    if (lengthMM > RADIATOR_CONSTRAINTS.warnLength) {
        needsSplit = true;
        splitCount = Math.ceil(lengthMM / RADIATOR_CONSTRAINTS.warnLength);
        lengthMM = Math.ceil(lengthMM / splitCount / RADIATOR_CONSTRAINTS.stepLength) * RADIATOR_CONSTRAINTS.stepLength;
        warning = `Разделено на ${splitCount} прибора: ${splitCount}×${lengthMM} мм`;
    }

    // Фактическая мощность одного радиатора
    const actualPowerW = Math.round((lengthMM / 1000) * correctedSpecificPower);
    const totalPowerW = actualPowerW * splitCount;
    const powerReserve = Math.round((totalPowerW / powerW - 1) * 100);

    // Формируем label
    const label = `Prado Universal тип ${type}, H=${height}, L=${lengthMM} мм`;
    const fullLabel = needsSplit
        ? `Prado Universal ${type}-${height}-${lengthMM} (${splitCount} шт.)`
        : `Prado Universal ${type}-${height}-${lengthMM}`;

    return {
        success: true,
        type,
        height,
        lengthMM,
        lengthM: lengthMM / 1000,
        originalLengthMM,
        splitCount,
        needsSplit,
        warning,
        requiredPowerW: powerW,
        actualPowerW: totalPowerW,
        powerReserve,
        correctedSpecificPower: Math.round(correctedSpecificPower),
        label,
        fullLabel
    };
}

/**
 * Подбор радиаторов для секции в РУЧНОМ режиме.
 * Использует заданный пользователем тип и высоту радиатора.
 *
 * ВАЖНО: Количество радиаторов ограничивается коридором 2.5–3.0 рад/кв.,
 * чтобы обеспечить реалистичный тендерный вид.
 *
 * @param {object} sectionHeatLoss - Объект с теплопотерями секции { Q_total_rounded }
 * @param {number} radiatorType - Тип радиатора (10, 11, 20, 21, 22, 33)
 * @param {number} radiatorHeight - Высота радиатора, мм
 * @param {number} deltaT - Температурный напор, K
 * @param {string|number} radiatorLength - Длина радиатора (мм) или 'auto'
 * @param {number} flats - Количество квартир в секции (для ограничения 2.5–3 рад/кв.)
 * @returns {object} - Результат подбора с массивом devices
 */
function calculateRadiatorsForSection(sectionHeatLoss, radiatorType, radiatorHeight, deltaT, radiatorLength = 'auto', flats = 0) {
    const Q_section = sectionHeatLoss.Q_total_rounded || 0;

    if (Q_section <= 0) {
        return {
            success: false,
            error: 'Теплопотери секции равны нулю',
            devices: [],
            summary: { totalDevices: 0, totalPowerW: 0 }
        };
    }

    // Получаем скорректированную удельную мощность (Вт/м)
    const correctedSpecificPower = getCorrectedSpecificPower(radiatorType, radiatorHeight, deltaT);
    if (!correctedSpecificPower) {
        return {
            success: false,
            error: `Тип ${radiatorType} с высотой ${radiatorHeight} мм не поддерживается`,
            devices: [],
            summary: { totalDevices: 0, totalPowerW: 0 }
        };
    }

    // =========================================================================
    // ЖЁСТКИЙ МИНИМУМ: не менее 3.0 радиаторов на квартиру
    // =========================================================================
    // В ручном режиме всегда N / flats >= 3.0
    // Если по мощности нужно больше — берём большее значение (не урезаем Q)
    const minRadPerFlat = 3.0;  // Жёсткий минимум
    const minN = flats > 0 ? Math.ceil(flats * minRadPerFlat) : 1;

    let devicesCount;
    let lengthPerDevice;
    let isFixedLength = false;
    let constrainedByFlats = false;  // Флаг: было ли ограничение по квартирам

    // Проверяем, указана ли фиксированная длина
    if (radiatorLength !== 'auto' && typeof radiatorLength === 'number' && radiatorLength > 0) {
        // Фиксированная длина: рассчитываем количество радиаторов
        isFixedLength = true;
        lengthPerDevice = radiatorLength;

        // Мощность одного радиатора с фиксированной длиной
        const powerPerDevice = (lengthPerDevice / 1000) * correctedSpecificPower;

        // "Идеальное" количество радиаторов для покрытия теплопотерь
        const idealN = Math.ceil(Q_section / powerPerDevice);

        // =========================================================================
        // N = max(idealN, minN) — берём большее из двух
        // =========================================================================
        if (flats > 0) {
            devicesCount = Math.max(idealN, minN);
            if (devicesCount > idealN) {
                constrainedByFlats = true;
                console.log(`[Ручной режим] Количество увеличено с ${idealN} до ${devicesCount} (минимум ${minRadPerFlat} рад/кв. для ${flats} квартир)`);
            }
        } else {
            devicesCount = idealN;
        }
        devicesCount = Math.max(devicesCount, 1);
    } else {
        // Авто-режим длины: расчёт длины по мощности
        const totalLengthMM = (Q_section / correctedSpecificPower) * 1000;

        // Определяем количество радиаторов
        // Если длина больше максимальной, разделяем на несколько
        let idealN = 1;
        lengthPerDevice = totalLengthMM;

        if (lengthPerDevice > RADIATOR_CONSTRAINTS.warnLength) {
            idealN = Math.ceil(totalLengthMM / RADIATOR_CONSTRAINTS.warnLength);
            lengthPerDevice = totalLengthMM / idealN;
        }

        // =========================================================================
        // N = max(idealN, minN) — берём большее из двух
        // =========================================================================
        if (flats > 0) {
            devicesCount = Math.max(idealN, minN);
            if (devicesCount > idealN) {
                lengthPerDevice = totalLengthMM / devicesCount;
                constrainedByFlats = true;
                console.log(`[Ручной режим] Количество увеличено с ${idealN} до ${devicesCount} (минимум ${minRadPerFlat} рад/кв. для ${flats} квартир)`);
            }
        } else {
            devicesCount = idealN;
        }

        // Округляем длину каждого радиатора до шага
        lengthPerDevice = Math.ceil(lengthPerDevice / RADIATOR_CONSTRAINTS.stepLength) * RADIATOR_CONSTRAINTS.stepLength;
        lengthPerDevice = Math.max(lengthPerDevice, RADIATOR_CONSTRAINTS.minLength);
    }

    // Фактическая мощность одного радиатора
    const powerPerDevice = Math.round((lengthPerDevice / 1000) * correctedSpecificPower);
    const totalPowerW = powerPerDevice * devicesCount;
    const powerReserve = Math.round((totalPowerW / Q_section - 1) * 100);

    // Расчётная длина (для информации) - сколько бы нужно было в авто-режиме
    const calculatedTotalLengthMM = (Q_section / correctedSpecificPower) * 1000;

    // Формируем label
    const label = `Prado Universal тип ${radiatorType}, H=${radiatorHeight}, L=${lengthPerDevice} мм`;
    const fullLabel = `Prado Universal ${radiatorType}-${radiatorHeight}-${lengthPerDevice}`;

    // Создаём массив devices
    const devices = [];
    for (let i = 0; i < devicesCount; i++) {
        devices.push({
            success: true,
            type: radiatorType,
            height: radiatorHeight,
            lengthMM: lengthPerDevice,
            lengthM: lengthPerDevice / 1000,
            originalLengthMM: isFixedLength ? lengthPerDevice : Math.round(calculatedTotalLengthMM / devicesCount),
            splitCount: 1,
            needsSplit: devicesCount > 1,
            warning: devicesCount > 1 ? `Разделено на ${devicesCount} приборов` : null,
            requiredPowerW: Math.round(Q_section / devicesCount),
            actualPowerW: powerPerDevice,
            power: powerPerDevice,
            totalPower: powerPerDevice,
            powerReserve,
            correctedSpecificPower: Math.round(correctedSpecificPower),
            label,
            fullLabel,
            index: i + 1,
            count: 1,
            isFixedLength
        });
    }

    // Радиаторов на квартиру
    const radiatorsPerFlat = flats > 0 ? Math.round((devicesCount / flats) * 100) / 100 : 0;

    return {
        success: true,
        Q_required: Q_section,
        Q_fact_total: totalPowerW,
        powerReserve,
        devices,
        radiatorConfig: {
            type: radiatorType,
            height: radiatorHeight,
            length: lengthPerDevice,
            power: powerPerDevice,
            label,
            fullLabel,
            isFixedLength
        },
        summary: {
            totalDevices: devicesCount,
            totalPowerW,
            totalPowerKW: totalPowerW / 1000,
            radiatorInfo: label,
            radiatorsPerFlat
        },
        autoMode: false,
        isFixedLength,
        // Информация о минимуме 3.0 рад/кв.
        flatsConstraint: {
            flats,
            minN,
            radiatorsPerFlat,
            constrainedByFlats,
            minRadPerFlat
        }
    };
}

// ============================================================================
// ДВУХФАЗНЫЙ ПОДБОР РАДИАТОРОВ ДЛЯ РЕЖИМА TENDER
// ============================================================================
//
// Проблема: раньше тип 33 сразу попадал в candidates и участвовал в общем
// отборе, побеждая типы 21/22 за счёт большей мощности при меньшей длине.
//
// Решение: двухфазный подбор
// - Фаза 1: только типы 21/22 (без 33)
// - Фаза 2 (fallback): если в фазе 1 не нашли кандидатов — добавляем тип 33
//
// Это гарантирует, что тип 33 появится ТОЛЬКО там, где 21/22 физически
// не могут обеспечить требуемую мощность при заданных ограничениях.

/**
 * Строит список кандидатов из каталога для заданной мощности.
 *
 * @param {number} heatLoadQ - Требуемая мощность, Вт
 * @param {number} correctionFactor - Коэффициент пересчёта мощности для ΔT
 * @param {object} modeConfig - Конфигурация режима подбора
 * @param {string} mode - Режим подбора: 'normal' или 'tender'
 * @param {boolean} fallbackPhase - true = включить fallback-типы (33)
 * @returns {Array} - Массив кандидатов
 */
function buildCandidates(heatLoadQ, correctionFactor, modeConfig, mode, fallbackPhase = false) {
    const candidates = [];

    const allowedHeights = modeConfig.allowedHeights;
    const maxLengthForMode = modeConfig.maxLengthMM;

    // Определяем допустимые типы для этой фазы
    // В tender БЕЗ fallbackPhase: только allowedTypes (21, 22)
    // В tender С fallbackPhase: allowedTypes + fallbackTypes (21, 22, 33)
    let allowedTypes = [...modeConfig.allowedTypes];
    if (fallbackPhase && modeConfig.fallbackTypes) {
        allowedTypes = [...allowedTypes, ...modeConfig.fallbackTypes];
    }

    for (const catalogItem of RADIATOR_CATALOG) {
        const { type, height, length, power, price } = catalogItem;

        // Фильтрация по разрешённым типам для ЭТОЙ ФАЗЫ
        if (!allowedTypes.includes(type)) continue;

        // В режиме tender БЕЗ fallbackPhase — жёстко исключаем fallback-типы
        // Это КЛЮЧЕВОЕ отличие: тип 33 НЕ попадает в candidates на первой фазе
        if (mode === 'tender' && !fallbackPhase && modeConfig.fallbackTypes?.includes(type)) {
            continue;
        }

        // Фильтрация по разрешённым высотам
        if (!allowedHeights.includes(height)) continue;

        // Фильтрация по максимальной длине для режима
        if (length > maxLengthForMode) continue;

        // Пересчёт мощности для фактического ΔT
        const tempCorrectedPower = Math.round(power * correctionFactor);
        const actualPower = tempCorrectedPower;

        // Радиатор должен обеспечивать требуемую мощность
        if (actualPower < heatLoadQ) continue;

        // Приоритет типов:
        // - tender: 22 (0) > 21 (1) > 20 (2) > 33 (3) > 11 (4) > 10 (5)
        // - normal: минимизация длины, тип вторичен
        const typePriorityTender = [22, 21, 20, 33, 11, 10].indexOf(type);
        const typePriorityNormal = [10, 11, 20, 21, 22, 33].indexOf(type);

        // isFallbackType = true ТОЛЬКО если это fallback-фаза И тип в списке fallbackTypes
        const isFallbackType = fallbackPhase && modeConfig.fallbackTypes?.includes(type);

        candidates.push({
            type,
            height,
            lengthMain: length,
            lengthExtra: null,
            splitCount: 1,
            totalLength: length,
            totalPower: actualPower,
            powerNominal: power,
            price,
            powerReserve: Math.round((actualPower / heatLoadQ - 1) * 100),
            correctedSpecificPower: Math.round((power / length) * 1000 * correctionFactor),
            typePriority: mode === 'tender' ? typePriorityTender : typePriorityNormal,
            isFallbackType
        });
    }

    return candidates;
}

/**
 * Подбор оптимальной конфигурации радиатора с учётом режима.
 *
 * ЛОГИКА ДЛЯ РЕЖИМА TENDER (двухфазный подбор):
 * 1. ФАЗА 1: Ищем ТОЛЬКО среди типов 21/22 (тип 33 жёстко исключён)
 * 2. ФАЗА 2 (fallback): Если в фазе 1 нет кандидатов — добавляем тип 33
 * 3. Приоритет: тип 22 > тип 21 > тип 33
 * 4. При равных типах выбираем минимальную длину
 *
 * Это гарантирует, что тип 33 будет использоваться ТОЛЬКО когда
 * типы 21/22 физически не могут обеспечить требуемую мощность.
 *
 * @param {number} heatLoadQ - Требуемая мощность, Вт
 * @param {number} deltaT - Температурный напор, K
 * @param {string} mode - Режим подбора: 'normal' или 'tender'
 * @returns {object|null} - Конфигурация радиатора или null
 */
function findBestRadiatorConfig(heatLoadQ, deltaT, mode = currentSelectionMode) {
    if (heatLoadQ <= 0 || deltaT <= 0) return null;

    const modeConfig = SELECTION_MODES[mode] || SELECTION_MODES.normal;
    const correctionFactor = calculatePowerCorrectionFactor(deltaT);

    let candidates;
    let usedFallback = false;

    // =========================================================================
    // ДВУХФАЗНЫЙ ПОДБОР ДЛЯ РЕЖИМА TENDER
    // =========================================================================
    if (mode === 'tender') {
        // ФАЗА 1: Только типы 21/22 (fallbackTypes исключены)
        candidates = buildCandidates(heatLoadQ, correctionFactor, modeConfig, mode, false);

        console.log(`[Подбор Tender] Фаза 1 (типы 21/22): Q=${Math.round(heatLoadQ)} Вт, найдено ${candidates.length} кандидатов`);

        // ФАЗА 2: Если кандидатов нет — fallback с типом 33
        if (candidates.length === 0 && modeConfig.fallbackTypes) {
            console.log(`[Подбор Tender] Фаза 1 не дала результатов, переход к Фазе 2 (fallback с типом 33)`);
            candidates = buildCandidates(heatLoadQ, correctionFactor, modeConfig, mode, true);
            usedFallback = true;
            console.log(`[Подбор Tender] Фаза 2 (fallback): найдено ${candidates.length} кандидатов`);
        }
    } else {
        // =========================================================================
        // ОБЫЧНЫЙ РЕЖИМ (normal) — без двухфазного подбора
        // =========================================================================
        candidates = buildCandidates(heatLoadQ, correctionFactor, modeConfig, mode, false);
    }

    // Если кандидатов нет — подбор невозможен
    if (candidates.length === 0) {
        console.warn(`[Подбор] Не найдено подходящих радиаторов для Q=${Math.round(heatLoadQ)} Вт`);
        return null;
    }

    // =========================================================================
    // СОРТИРОВКА КАНДИДАТОВ
    // =========================================================================
    if (mode === 'tender') {
        // В режиме tender:
        // 1. Приоритет типа (22=0 > 21=1 > 33=2)
        // 2. Минимальная длина
        // 3. Большая высота (больше мощность при той же длине)
        candidates.sort((a, b) => {
            // Меньший typePriority = лучше (22 побеждает 21 побеждает 33)
            if (a.typePriority !== b.typePriority) return a.typePriority - b.typePriority;
            // Минимальная длина
            if (a.totalLength !== b.totalLength) return a.totalLength - b.totalLength;
            // Большая высота = больше мощность
            return b.height - a.height;
        });
    } else {
        // В обычном режиме: минимизация длины, потом по типу
        candidates.sort((a, b) => {
            if (a.totalLength !== b.totalLength) return a.totalLength - b.totalLength;
            if (a.typePriority !== b.typePriority) return a.typePriority - b.typePriority;
            return b.height - a.height;
        });
    }

    const best = candidates[0];

    // Логируем выбор в режиме tender
    if (mode === 'tender') {
        const type22Count = candidates.filter(c => c.type === 22).length;
        const type21Count = candidates.filter(c => c.type === 21).length;
        const type33Count = candidates.filter(c => c.type === 33).length;
        console.log(`[Подбор Tender] Кандидаты: тип22=${type22Count}, тип21=${type21Count}, тип33=${type33Count}`);
        console.log(`[Подбор Tender] ВЫБРАН: Тип ${best.type} ${best.height}×${best.lengthMain} (${best.totalPower} Вт, ${best.isFallbackType ? 'FALLBACK' : 'основной'})`);
    }

    return {
        type: best.type,
        height: best.height,
        lengthMain: best.lengthMain,
        lengthExtra: best.lengthExtra,
        splitCount: best.splitCount,
        totalLength: best.totalLength,
        totalPower: best.totalPower,
        price: best.price,
        powerReserve: best.powerReserve,
        correctedSpecificPower: best.correctedSpecificPower,
        needsSplit: best.splitCount > 1,
        isFallbackType: best.isFallbackType || false,
        label: `Тип ${best.type} ${best.height}×${best.lengthMain}`,
        fullLabel: `Радиатор Prado Universal тип ${best.type}, ${best.height}×${best.lengthMain} мм`
    };
}

/**
 * Установка режима подбора радиаторов
 * @param {string} mode - 'normal' или 'tender'
 */
function setSelectionMode(mode) {
    if (SELECTION_MODES[mode]) {
        currentSelectionMode = mode;
        console.log(`[Режим] Установлен режим подбора: ${SELECTION_MODES[mode].name}`);
        return true;
    }
    console.warn(`[Режим] Неизвестный режим: ${mode}`);
    return false;
}

/**
 * Получение текущего режима подбора
 * @returns {string} - Текущий режим
 */
function getSelectionMode() {
    return currentSelectionMode;
}

/**
 * ============================================================================
 * ГЛАВНАЯ ФУНКЦИЯ ПОДБОРА РАДИАТОРОВ ДЛЯ СЕКЦИИ
 * ============================================================================
 *
 * Алгоритм подбора (в порядке применения):
 *
 * 1. СТУПЕНЧАТОЕ ПРАВИЛО (getBaseRadiatorCountForFlat):
 *    Определяет БАЗОВОЕ количество радиаторов по Q_flat:
 *    - Q_flat <= 1200 Вт → 1 прибор
 *    - 1200 < Q_flat <= 2000 Вт → 2 прибора
 *    - 2000 < Q_flat <= 2800 Вт → 3 прибора
 *    - Q_flat > 2800 Вт → 4 прибора
 *
 * 2. ОГРАНИЧЕНИЕ ПО МОЩНОСТИ (Q_PER_RADIATOR_MAX = 1300 Вт):
 *    Если Q_per_rad > 1300 Вт, увеличиваем количество радиаторов.
 *
 * 3. ОГРАНИЧЕНИЕ ПО ДЛИНЕ (L_PER_RADIATOR_MAX = 1800 мм):
 *    Если расчётная длина > лимита режима, увеличиваем количество радиаторов.
 *
 * 4. ИТЕРАТИВНЫЙ ПОДБОР:
 *    Если findBestRadiatorConfig не находит вариант, увеличиваем количество.
 *
 * ВАЖНО: Количество радиаторов может только УВЕЛИЧИВАТЬСЯ на каждом шаге,
 * никогда не уменьшается. Это гарантирует, что итоговое количество приборов
 * будет >= базового количества по ступенчатому правилу.
 *
 * В режиме 'tender' функция делегирует работу calculateSectionRadiatorsTender,
 * которая использует новую логику подбора с приоритетом типа 22.
 *
 * @param {number} Q_section - Теплопотери секции (без KQ_CALIBRATION), Вт
 * @param {number} flatsTotal - Количество квартир в секции
 * @param {number} deltaT - Температурный напор, K
 * @param {number} radiatorsPerFlat - Переопределение базового количества (опционально)
 * @returns {object} - Результат подбора с массивом devices
 */
function calculateSectionRadiatorsByFlats(Q_section, flatsTotal, deltaT, radiatorsPerFlat = null) {
    // В режиме tender используем новую логику подбора
    if (currentSelectionMode === 'tender') {
        console.log('[Подбор] Используется tender-режим с новой логикой');
        return calculateSectionRadiatorsTender(Q_section, flatsTotal, deltaT);
    }
    const flats = Math.max(1, Math.floor(flatsTotal) || 1);
    const mode = currentSelectionMode;
    const modeConfig = SELECTION_MODES[mode] || SELECTION_MODES.normal;

    // ═══════════════════════════════════════════════════════════════════════
    // РАСЧЁТ Q_flat — теплопотери одной квартиры
    // ═══════════════════════════════════════════════════════════════════════
    // Q_section_raw — исходные теплопотери секции (из расчёта ограждений)
    // Q_section_for_selection — с учётом калибровочного коэффициента KQ_CALIBRATION
    // Q_per_flat — теплопотери на одну квартиру (для подбора радиаторов)

    const Q_section_raw = Q_section;
    const Q_section_for_selection = Q_section_raw * KQ_CALIBRATION;
    const Q_per_flat = Q_section_for_selection / flats;

    // ═══════════════════════════════════════════════════════════════════════
    // ШАГ 1: СТУПЕНЧАТОЕ ПРАВИЛО — базовое количество радиаторов по Q_flat
    // ═══════════════════════════════════════════════════════════════════════
    // Это ПЕРВИЧНОЕ определение количества радиаторов.
    // Вызывается ДО проверки ограничений по мощности и длине.
    //
    // Если передан параметр radiatorsPerFlat (например, из UI), используем его.
    // Иначе вычисляем по ступенчатому правилу.

    let radsPerFlat = radiatorsPerFlat !== null
        ? Math.max(1, radiatorsPerFlat)
        : getBaseRadiatorCountForFlat(Q_per_flat);

    const baseRadsPerFlat = radsPerFlat; // Запоминаем базовое значение для логов

    let Q_per_rad = Q_per_flat / radsPerFlat;

    console.log(`[Подбор] Q_per_flat=${Math.round(Q_per_flat)} Вт → базовое кол-во по ступенчатому правилу: ${baseRadsPerFlat} рад/кв`);

    // ═══════════════════════════════════════════════════════════════════════
    // ШАГ 2: ОГРАНИЧЕНИЕ ПО МОЩНОСТИ — Q_PER_RADIATOR_MAX
    // ═══════════════════════════════════════════════════════════════════════
    // Если мощность на один радиатор превышает Q_PER_RADIATOR_MAX (1300 Вт),
    // увеличиваем количество радиаторов, чтобы снизить нагрузку на каждый.
    //
    // Это место, где количество радиаторов УВЕЛИЧИВАЕТСЯ при больших Q_flat.

    while (Q_per_rad > Q_PER_RADIATOR_MAX && radsPerFlat < 6) {
        radsPerFlat++;
        Q_per_rad = Q_per_flat / radsPerFlat;
    }

    // ═══════════════════════════════════════════════════════════════════════
    // ШАГ 3: ОГРАНИЧЕНИЕ ПО ДЛИНЕ — L_PER_RADIATOR_MAX и лимит режима
    // ═══════════════════════════════════════════════════════════════════════
    // Оцениваем длину радиатора на основе самого мощного разрешённого типа.
    // Если длина превышает лимит, увеличиваем количество радиаторов.
    //
    // В режиме 'tender' лимит жёстче (1600 мм), что приводит к ещё
    // большему увеличению количества приборов.

    const maxAllowedType = Math.max(...modeConfig.allowedTypes);
    const maxHeight = Math.max(...modeConfig.allowedHeights);
    const specificPower = RADIATOR_SPECIFIC_POWER[maxAllowedType]?.[maxHeight] || 1570;
    const correctionFactor = calculatePowerCorrectionFactor(deltaT);
    const correctedSpecificPower = specificPower * correctionFactor;

    // Максимальная длина = минимум из глобального лимита и лимита режима
    const maxLengthLimit = Math.min(L_PER_RADIATOR_MAX, modeConfig.maxLengthMM);

    // Расчётная длина при текущем количестве радиаторов
    let estimatedLengthMM = (Q_per_rad / correctedSpecificPower) * 1000;

    while (estimatedLengthMM > maxLengthLimit && radsPerFlat < 6) {
        radsPerFlat++;
        Q_per_rad = Q_per_flat / radsPerFlat;
        estimatedLengthMM = (Q_per_rad / correctedSpecificPower) * 1000;
    }

    // ═══════════════════════════════════════════════════════════════════════
    // ЛОГИРОВАНИЕ ИЗМЕНЕНИЙ
    // ═══════════════════════════════════════════════════════════════════════
    if (radsPerFlat !== baseRadsPerFlat) {
        console.log(`[Подбор] Режим: ${modeConfig.name}`);
        console.log(`[Подбор] Увеличено кол-во радиаторов: ${baseRadsPerFlat} → ${radsPerFlat} рад/кв`);
        console.log(`[Подбор] Ограничения: Q_max=${Q_PER_RADIATOR_MAX} Вт, L_max=${maxLengthLimit} мм`);
        console.log(`[Подбор] Q_per_rad=${Math.round(Q_per_rad)} Вт, L_est=${Math.round(estimatedLengthMM)} мм`);
    }

    let nRads = Math.max(1, Math.round(flats * radsPerFlat));

    // ═══════════════════════════════════════════════════════════════════════
    // ШАГ 4: ИТЕРАТИВНЫЙ ПОДБОР — fallback если findBestRadiatorConfig не находит
    // ═══════════════════════════════════════════════════════════════════════
    // Если даже после всех ограничений findBestRadiatorConfig не может найти
    // подходящий типоразмер, увеличиваем количество радиаторов и пробуем снова.

    let best = null;
    let attempts = 0;
    const maxAttempts = 4;

    while (!best && attempts < maxAttempts && radsPerFlat < 8) {
        best = findBestRadiatorConfig(Q_per_rad, deltaT, mode);

        if (!best) {
            attempts++;
            radsPerFlat++;
            Q_per_rad = Q_per_flat / radsPerFlat;
            nRads = Math.max(1, Math.round(flats * radsPerFlat));
            console.log(`[Подбор] Попытка ${attempts}: увеличиваем до ${radsPerFlat} рад/кв, Q_per_rad=${Math.round(Q_per_rad)} Вт`);
        }
    }

    if (!best) {
        return {
            success: false, error: 'Не удалось подобрать радиатор',
            Q_required_raw: Q_section_raw, Q_required: Q_section_for_selection,
            KQ_CALIBRATION, Q_per_flat: Math.round(Q_per_flat),
            Q_per_radiator: Math.round(Q_per_rad), radiatorsCount: nRads,
            radiatorsPerFlat: radsPerFlat, baseRadsPerFlat, flatsTotal: flats,
            radiatorConfig: null, Q_fact_total: 0, mode
        };
    }

    const powerPerRad = best.totalPower;
    const Q_fact_total = powerPerRad * nRads;
    const powerReserveVsSelection = Math.round((Q_fact_total / Q_section_for_selection - 1) * 100);
    const powerReserveVsRaw = Math.round((Q_fact_total / Q_section_raw - 1) * 100);

    const devices = [];
    for (let i = 0; i < nRads; i++) {
        devices.push({
            success: true, type: best.type, height: best.height,
            lengthMM: best.lengthMain, lengthM: best.lengthMain / 1000,
            originalLengthMM: best.lengthMain, splitCount: 1,
            needsSplit: false, warning: null, requiredPowerW: Q_per_rad,
            actualPowerW: powerPerRad, powerReserve: best.powerReserve,
            correctedSpecificPower: best.correctedSpecificPower,
            label: best.label, fullLabel: best.fullLabel, index: i + 1
        });
    }

    // ═══════════════════════════════════════════════════════════════════════
    // ФОРМИРОВАНИЕ РЕЗУЛЬТАТА
    // ═══════════════════════════════════════════════════════════════════════
    // Результат содержит:
    // - radiatorsCount: итоговое количество радиаторов для секции
    // - radiatorsPerFlat: итоговое количество радиаторов на квартиру (после всех ограничений)
    // - baseRadsPerFlat: базовое количество по ступенчатому правилу (до ограничений)
    // - devices: массив радиаторов с типом, высотой, длиной и мощностью каждого

    return {
        success: true, Q_required_raw: Q_section_raw,
        Q_required: Q_section_for_selection, KQ_CALIBRATION,
        Q_per_flat: Math.round(Q_per_flat), Q_per_radiator: Math.round(Q_per_rad),
        radiatorsCount: nRads,
        radiatorsPerFlat: radsPerFlat,      // Итоговое (после ограничений)
        baseRadsPerFlat,                     // Базовое (по ступенчатому правилу)
        flatsTotal: flats,
        radiatorConfig: {
            type: best.type, height: best.height, length: best.lengthMain,
            power: powerPerRad, label: best.label, fullLabel: best.fullLabel,
            isFallbackType: best.isFallbackType || false
        },
        Q_fact_total, powerReserve: powerReserveVsSelection,
        powerReserveVsRaw, devices,
        summary: {
            totalDevices: nRads, totalPowerW: Q_fact_total,
            totalPowerKW: Q_fact_total / 1000, radiatorInfo: best.label
        },
        autoMode: true, autoByFlats: true,
        mode, modeName: modeConfig.name
    };
}

// ============================================================================
// ОПТИМИЗАЦИЯ СТОИМОСТИ (только из каталога!)
// ============================================================================

/**
 * Поиск оптимальной комбинации из 2-3 типоразмеров
 * ИСПОЛЬЗУЕТ ТОЛЬКО КАТАЛОГ! Без генерации размеров.
 */
function findOptimalMultiTypeConfig(totalQ_required, deltaT) {
    // СТРОГО ИЗ КАТАЛОГА!
    const sizes = getOptimizationRadiators(deltaT);

    if (sizes.length === 0) {
        console.log('[Оптимизация] Нет подходящих типоразмеров в каталоге');
        return null;
    }

    const results = [];

    // Перебор пар
    for (let i = 0; i < sizes.length; i++) {
        for (let j = i + 1; j < sizes.length; j++) {
            const combos = findBestCountsForCombination([sizes[i], sizes[j]], totalQ_required);
            results.push(...combos);
        }
    }

    // Перебор троек
    for (let i = 0; i < sizes.length; i++) {
        for (let j = i + 1; j < sizes.length; j++) {
            for (let k = j + 1; k < sizes.length; k++) {
                const combos = findBestCountsForCombination([sizes[i], sizes[j], sizes[k]], totalQ_required);
                results.push(...combos);
            }
        }
    }

    const valid = results.filter(r =>
        r.totalPower >= Q_TARGET_MIN &&
        r.totalCount >= N_MIN_RADS &&
        r.totalCount <= N_MAX_RADS
    );

    if (valid.length === 0) {
        console.log('[Оптимизация] Не найдено комбинаций в допустимом диапазоне');
        return null;
    }

    valid.sort((a, b) => a.totalCost - b.totalCost);
    const best = valid[0];

    console.log(`[Оптимизация] Найдено ${valid.length} допустимых комбинаций`);
    console.log(`[Оптимизация] Лучшая: ${best.radiators.map(r => r.label + ' × ' + r.count).join(', ')}`);

    return {
        success: true, approach: 'multi-type',
        description: `Комбинация из ${best.radiators.length} типоразмеров`,
        radiators: best.radiators, totalDevices: best.totalCount,
        totalPowerW: best.totalPower, totalCost: best.totalCost,
        powerReserve: Math.round((best.totalPower / totalQ_required - 1) * 100)
    };
}

function findBestCountsForCombination(radiatorTypes, totalQ_required) {
    const results = [];
    const n = radiatorTypes.length;
    const sorted = [...radiatorTypes].sort((a, b) => b.power - a.power);

    for (let mainRatio = 0.4; mainRatio <= 0.8; mainRatio += 0.1) {
        for (let secondRatio = 0.1; secondRatio <= 0.5; secondRatio += 0.1) {
            if (mainRatio + secondRatio > 1) continue;

            const thirdRatio = n === 3 ? 1 - mainRatio - secondRatio : 0;
            if (n === 3 && thirdRatio < 0.05) continue;

            const count1 = Math.ceil(totalQ_required * mainRatio / sorted[0].power);
            const count2 = Math.ceil(totalQ_required * secondRatio / sorted[1].power);
            const count3 = n === 3 ? Math.ceil(totalQ_required * thirdRatio / sorted[2].power) : 0;

            const totalCount = count1 + count2 + count3;
            if (totalCount < N_MIN_RADS || totalCount > N_MAX_RADS) continue;
            if (count1 < 1 || count2 < 1) continue;
            if (n === 3 && count3 < 1) continue;

            const totalPower = count1 * sorted[0].power + count2 * sorted[1].power +
                              (n === 3 ? count3 * sorted[2].power : 0);
            if (totalPower < Q_TARGET_MIN) continue;

            const totalCost = count1 * sorted[0].price + count2 * sorted[1].price +
                             (n === 3 ? count3 * sorted[2].price : 0);

            const radiators = [
                { ...sorted[0], count: count1, totalPower: count1 * sorted[0].power, totalCost: count1 * sorted[0].price },
                { ...sorted[1], count: count2, totalPower: count2 * sorted[1].power, totalCost: count2 * sorted[1].price }
            ];

            if (n === 3) {
                radiators.push({
                    ...sorted[2], count: count3,
                    totalPower: count3 * sorted[2].power, totalCost: count3 * sorted[2].price
                });
            }

            results.push({ radiators, totalCount, totalPower, totalCost });
        }
    }

    return results;
}

function calculateRadiatorPrice(type, height, lengthMM) {
    const pricePerMeter = RADIATOR_PRICES_PER_METER[type]?.[height];
    if (!pricePerMeter) return 0;
    return Math.round(pricePerMeter * (lengthMM / 1000));
}

function calculateCurrentSelectionCost(results) {
    if (!results || !results.sections) return { totalCost: 0, details: [] };

    let totalCost = 0;
    const details = [];

    results.sections.forEach(section => {
        if (!section.radiators || !section.radiators.success) return;

        const rad = section.radiators;
        const config = rad.radiatorConfig || rad.devices[0];
        const type = config.type;
        const height = config.height;
        const lengthMM = config.length || config.lengthMM;
        const count = rad.radiatorsCount || rad.summary.totalDevices;

        const pricePerUnit = calculateRadiatorPrice(type, height, lengthMM);
        const sectionCost = pricePerUnit * count;

        details.push({
            sectionName: section.name, type, height, lengthMM,
            count, pricePerUnit, totalCost: sectionCost
        });

        totalCost += sectionCost;
    });

    return { totalCost, details };
}

function calculateCostOptimizedRadiators(results, deltaT) {
    if (!results || !results.sections || results.sections.length === 0) {
        return { success: false, error: 'Нет данных для оптимизации' };
    }

    const currentCost = calculateCurrentSelectionCost(results);

    let totalQ_required = 0;
    let totalFlats = 0;

    results.sections.forEach(section => {
        if (section.radiators && section.radiators.Q_required) {
            totalQ_required += section.radiators.Q_required;
        } else if (section.Q_total_rounded) {
            totalQ_required += section.Q_total_rounded * KQ_CALIBRATION;
        }
        totalFlats += section.apartments || 0;
    });

    console.log(`[Оптимизация] Требуемая мощность: ${totalQ_required} Вт, квартир: ${totalFlats}`);

    const multiTypeOption = findOptimalMultiTypeConfig(totalQ_required, deltaT);

    if (!multiTypeOption || !multiTypeOption.success) {
        return {
            success: false,
            error: `Не удалось найти вариант в диапазоне ${N_MIN_RADS}-${N_MAX_RADS} приборов`,
            currentCost: currentCost.totalCost, currentDetails: currentCost.details
        };
    }

    const best = multiTypeOption;
    const savings = currentCost.totalCost - best.totalCost;
    const savingsPercent = currentCost.totalCost > 0 ? Math.round((savings / currentCost.totalCost) * 100) : 0;

    return {
        success: true,
        current: {
            totalCost: currentCost.totalCost, totalDevices: results.totalDevices,
            totalPowerW: results.totalPowerW, details: currentCost.details
        },
        alternative: { ...best, savings, savingsPercent },
        comparison: {
            currentCost: currentCost.totalCost, alternativeCost: best.totalCost,
            savings, savingsPercent, currentDevices: results.totalDevices,
            alternativeDevices: best.totalDevices,
            devicesDiff: results.totalDevices - best.totalDevices
        }
    };
}

// ============================================================================
// ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ
// ============================================================================

function groupRadiatorsBySize(allDevices) {
    const groups = {};
    const warnings = [];
    let splitCount = 0;

    allDevices.forEach(device => {
        if (!device.success) return;

        const key = `${device.type}_${device.height}_${device.lengthMM}`;

        if (!groups[key]) {
            groups[key] = {
                type: device.type, height: device.height, lengthMM: device.lengthMM,
                label: device.label, fullLabel: device.fullLabel,
                count: 0, totalPowerW: 0, fromSplit: false
            };
        }

        groups[key].count++;
        groups[key].totalPowerW += device.actualPowerW / device.splitCount;

        if (device.needsSplit) {
            groups[key].fromSplit = true;
            splitCount++;
        }

        if (device.warning && !warnings.includes(device.warning)) {
            warnings.push(device.warning);
        }
    });

    const sorted = Object.values(groups).sort((a, b) => {
        if (a.type !== b.type) return a.type - b.type;
        if (a.height !== b.height) return a.height - b.height;
        return a.lengthMM - b.lengthMM;
    });

    return { groups: sorted, warnings, splitDevicesCount: splitCount };
}

function buildSpecification(sections) {
    const allDevices = [];
    let totalPowerW = 0;
    let totalDevices = 0;

    sections.forEach(section => {
        if (section.radiators && section.radiators.devices) {
            section.radiators.devices.forEach(device => {
                allDevices.push(device);
                totalDevices++;
                totalPowerW += device.actualPowerW / device.splitCount;
            });
        }
    });

    const grouped = groupRadiatorsBySize(allDevices);

    return {
        sections, grouped, totalDevices,
        totalPowerW: Math.round(totalPowerW),
        totalPowerKW: Math.round(totalPowerW) / 1000
    };
}

/**
 * Формирует данные для экспорта спецификации в Excel.
 *
 * @param {object} specification - Результат buildSpecification
 * @param {object} params - Параметры расчёта
 * @param {string} projectName - Название проекта
 * @returns {object} - Объект с данными для двух листов Excel
 */
function exportSpecificationToExcel(specification, params, projectName) {
    // Лист 1: Ведомость радиаторов
    const sheet1Data = [
        ['Ведомость приборов отопления'],
        [`Объект: ${projectName}`],
        [`Температурный режим: ${params.t_supply}/${params.t_return}/${params.t_room} °C`],
        [`Расчётная наружная температура: ${params.t_outside} °C`],
        [],
        ['№ п/п', 'Наименование', 'Ед. изм.', 'Количество', 'Примечание']
    ];

    if (specification.grouped && specification.grouped.groups) {
        specification.grouped.groups.forEach((group, idx) => {
            sheet1Data.push([
                idx + 1,
                group.fullLabel,
                'шт.',
                group.count,
                group.fromSplit ? 'Результат разделения' : ''
            ]);
        });
    }

    sheet1Data.push([]);
    sheet1Data.push(['', 'Итого радиаторов', 'шт.', specification.totalDevices, '']);
    sheet1Data.push(['', 'Суммарная тепловая мощность', 'кВт', specification.totalPowerKW.toFixed(2), '']);

    // Лист 2: Детализация по секциям
    const sheet2Data = [
        ['Детализация по секциям'],
        [`Объект: ${projectName}`],
        [],
        ['Секция', 'Этажей', 'Квартир', 'Q секции, Вт', 'Радиатор', 'Кол-во, шт.', 'Q факт., Вт']
    ];

    if (specification.sections) {
        specification.sections.forEach(section => {
            const radiatorInfo = section.radiators?.radiatorConfig?.label || '—';
            const devicesCount = section.radiators?.summary?.totalDevices || 0;
            const factPower = section.radiators?.summary?.totalPowerW || 0;

            sheet2Data.push([
                section.name,
                section.floors,
                section.apartments,
                section.Q_total_rounded || section.heatLossRounded,
                radiatorInfo,
                devicesCount,
                factPower
            ]);
        });
    }

    return {
        sheet1: { name: 'Ведомость', data: sheet1Data },
        sheet2: { name: 'Детализация', data: sheet2Data }
    };
}

function roundPowerUp(powerW, step = POWER_STEP) {
    return Math.ceil(powerW / step) * step;
}

/**
 * Парсинг данных из Excel файла.
 * Ожидает формат: Секция | Этажей | Квартир/этаж (или Всего квартир)
 *
 * @param {Array<Array>} jsonData - Данные из Excel (массив строк)
 * @returns {Array} - Массив секций
 */
function parseExcelFile(jsonData) {
    const sections = [];

    // Пропускаем заголовок (первую строку)
    for (let i = 1; i < jsonData.length; i++) {
        const row = jsonData[i];
        if (!row || row.length < 2) continue;

        // Определяем название секции
        let name = row[0];
        if (name === undefined || name === null || name === '') {
            name = `Секция ${sections.length + 1}`;
        } else {
            name = String(name).trim();
        }

        // Количество этажей
        const floors = parseInt(row[1]) || 0;
        if (floors <= 0) continue;

        // Количество квартир (может быть квартир/этаж или общее)
        let flatsTotal = 0;
        let apartmentsPerFloor = 4; // По умолчанию

        if (row.length >= 3 && row[2]) {
            const val = parseInt(row[2]);
            if (val > floors) {
                // Скорее всего это общее количество квартир
                flatsTotal = val;
                apartmentsPerFloor = Math.round(flatsTotal / floors);
            } else {
                // Это квартир на этаж
                apartmentsPerFloor = val;
                flatsTotal = floors * apartmentsPerFloor;
            }
        } else {
            flatsTotal = floors * apartmentsPerFloor;
        }

        sections.push({
            id: `section_${Date.now()}_${i}`,
            name,
            floors,
            apartmentsPerFloor,
            flatsTotal
        });
    }

    return sections;
}

function createEmptySection(index) {
    return {
        id: `section_${Date.now()}`, name: `Секция ${index}`,
        floors: 17, apartmentsPerFloor: 4
    };
}

function validateSection(section) {
    const errors = [];
    if (!section.name) errors.push('Не указано название секции');
    if (!section.floors || section.floors <= 0) errors.push('Некорректное количество этажей');
    const flats = section.flatsTotal || (section.floors * (section.apartmentsPerFloor || 0));
    if (!flats || flats <= 0) errors.push('Некорректное количество квартир');
    return { isValid: errors.length === 0, errors };
}

function validateEnvelopeAreas(envelopeAreas) {
    const errors = [];
    const warnings = [];
    const totalArea = (envelopeAreas.facade || 0) + (envelopeAreas.pvc || 0) +
                      (envelopeAreas.curtain || 0) + (envelopeAreas.roofMain || 0) +
                      (envelopeAreas.roofSuper || 0);

    if (totalArea <= 0) errors.push('Не указаны площади ограждающих конструкций');
    if (envelopeAreas.facade <= 0 && totalArea > 0) warnings.push('Площадь фасада не указана');
    if (envelopeAreas.roofMain <= 0 && envelopeAreas.roofSuper <= 0 && totalArea > 0) {
        warnings.push('Площадь кровли не указана');
    }

    return { isValid: errors.length === 0, errors, warnings };
}

// Deprecated функция для обратной совместимости
function generateAllowedRadiatorSizes(deltaT) {
    console.warn('generateAllowedRadiatorSizes deprecated, use getOptimizationRadiators');
    return getOptimizationRadiators(deltaT);
}

// ============================================================================
// НОВАЯ ЛОГИКА ПОДБОРА РАДИАТОРОВ (TENDER-РЕЖИМ)
// ============================================================================
//
// Цель: преимущественно использовать тип 22, минимизировать тип 33,
// увеличить количество приборов и приблизить стоимость к Р-стадии.
//
// Принцип: тип 22 имеет меньшую удельную мощность (Вт/м), чем тип 33,
// поэтому для той же Q_flat нужны либо более длинные радиаторы,
// либо большее количество приборов. Это увеличивает суммарную стоимость.

// ============================================================================
// ЭТАЛОННЫЕ ДАННЫЕ Р-СТАДИИ ДЛЯ КОРПУСОВ
// ============================================================================

const R_STAGE_REFERENCE = {
    // Корпус 5
    'korpus_5': {
        Q_R: 165000,      // Суммарная мощность по Р-стадии, Вт
        N_R: 120,         // Количество приборов по Р-стадии
        C_R: 1450000,     // Стоимость приборов по Р-стадии, руб
        description: 'Корпус 5 — эталон Р-стадии'
    },
    // Корпус 6
    'korpus_6': {
        Q_R: 161400,
        N_R: 115,
        C_R: 1380000,
        description: 'Корпус 6 — эталон Р-стадии'
    },
    // Значения по умолчанию (можно задать для любого корпуса)
    'default': {
        Q_R: 0,
        N_R: 0,
        C_R: 0,
        description: 'Эталон не задан'
    }
};

/**
 * Получение эталонных данных Р-стадии для корпуса
 * @param {string} korpusId - Идентификатор корпуса
 * @returns {object} - Эталонные данные { Q_R, N_R, C_R }
 */
function getRStageReference(korpusId) {
    return R_STAGE_REFERENCE[korpusId] || R_STAGE_REFERENCE['default'];
}

/**
 * Установка эталонных данных Р-стадии для корпуса
 * @param {string} korpusId - Идентификатор корпуса
 * @param {number} Q_R - Суммарная мощность, Вт
 * @param {number} N_R - Количество приборов
 * @param {number} C_R - Стоимость, руб
 */
function setRStageReference(korpusId, Q_R, N_R, C_R) {
    R_STAGE_REFERENCE[korpusId] = { Q_R, N_R, C_R, description: `Корпус ${korpusId} — эталон Р-стадии` };
    console.log(`[Р-стадия] Установлен эталон для ${korpusId}: Q=${Q_R} Вт, N=${N_R} шт, C=${C_R} руб`);
}

// ============================================================================
// ФУНКЦИЯ ФИЛЬТРАЦИИ КАТАЛОГА ПО РЕЖИМУ
// ============================================================================

/**
 * Фильтрует каталог радиаторов в зависимости от режима подбора.
 * Возвращает список допустимых комбинаций (тип, высота, длина, мощность, цена).
 *
 * В режиме 'tender':
 * - Основные типы: 21, 22
 * - Тип 33 только по флагу includeFallback
 * - Высоты: 500, 600 мм
 * - Максимальная длина: 1600 мм (жёстче, чем в normal)
 *
 * @param {string} mode - Режим подбора: 'normal' или 'tender'
 * @param {number} deltaT - Температурный напор для пересчёта мощности
 * @param {boolean} includeFallback - Включать fallback-типы (33) в tender-режиме
 * @returns {Array} - Массив допустимых радиаторов из каталога
 */
function getFilteredCatalogByMode(mode = 'normal', deltaT = 50, includeFallback = false) {
    const modeConfig = SELECTION_MODES[mode] || SELECTION_MODES.normal;
    const correctionFactor = calculatePowerCorrectionFactor(deltaT);

    // Для tender-режима используем только типоразмеры из TENDER_ALLOWED_RADIATORS
    if (mode === 'tender' && modeConfig.useTenderPool) {
        const filtered = RADIATOR_CATALOG
            .filter(r => {
                // Проверяем, есть ли этот типоразмер в разрешённом пуле
                return TENDER_ALLOWED_RADIATORS.some(
                    allowed => allowed.type === r.type &&
                               allowed.height === r.height &&
                               allowed.length === r.length
                );
            })
            .map(r => ({
                type: r.type,
                height: r.height,
                length: r.length,
                powerNominal: r.power,
                power: Math.round(r.power * correctionFactor),
                price: r.price,
                isFallbackType: false,
                label: `Тип ${r.type} ${r.height}×${r.length}`,
                key: `${r.type}_${r.height}_${r.length}`
            }))
            .sort((a, b) => {
                // Сортировка по мощности (от меньшей к большей)
                return a.power - b.power;
            });

        console.log(`[Каталог] Режим: ${modeConfig.name}, пул стадии Р, позиций: ${filtered.length}`);
        return filtered;
    }

    // Стандартная логика для других режимов
    let allowedTypes = [...modeConfig.allowedTypes];

    if (includeFallback && modeConfig.fallbackTypes && modeConfig.fallbackTypes.length > 0) {
        allowedTypes = [...allowedTypes, ...modeConfig.fallbackTypes];
    }

    const allowedHeights = modeConfig.allowedHeights;
    const maxLength = modeConfig.maxLengthMM;

    const filtered = RADIATOR_CATALOG
        .filter(r => {
            if (!allowedTypes.includes(r.type)) return false;
            if (!allowedHeights.includes(r.height)) return false;
            if (r.length > maxLength) return false;
            return true;
        })
        .map(r => ({
            type: r.type,
            height: r.height,
            length: r.length,
            powerNominal: r.power,
            power: Math.round(r.power * correctionFactor),
            price: r.price,
            isFallbackType: modeConfig.fallbackTypes?.includes(r.type) || false,
            label: `Тип ${r.type} ${r.height}×${r.length}`,
            key: `${r.type}_${r.height}_${r.length}`
        }))
        .sort((a, b) => {
            if (a.isFallbackType !== b.isFallbackType) return a.isFallbackType ? 1 : -1;
            if (a.type !== b.type) return a.type - b.type;
            if (a.height !== b.height) return b.height - a.height;
            return a.power - b.power;
        });

    console.log(`[Каталог] Режим: ${modeConfig.name}, типы: ${allowedTypes.join(',')}, позиций: ${filtered.length}`);
    return filtered;
}

// ============================================================================
// НОВАЯ ФУНКЦИЯ ПОДБОРА РАДИАТОРОВ ДЛЯ КВАРТИРЫ
// ============================================================================

/**
 * Подбирает радиаторы для одной квартиры с учётом режима подбора.
 *
 * Логика для режима 'tender':
 * - Используется весь каталог Prado Universal высотой 300 мм, длиной до 2200 мм
 * - Все типы радиаторов равноправны (нет fallback)
 * - Выбор по минимальной длине (цена не учитывается)
 *
 * Логика для режима 'normal':
 * - Используются все типы и высоты, минимизация длины
 *
 * @param {number} Q_flat - Теплопотери квартиры, Вт
 * @param {number} deltaT - Температурный напор, K
 * @param {string} mode - Режим подбора: 'normal' или 'tender'
 * @returns {object} - Результат подбора { success, radiators, totalPower, totalCost, ... }
 */
function selectRadiatorsForFlat(Q_flat, deltaT, mode = currentSelectionMode) {
    if (Q_flat <= 0 || deltaT <= 0) {
        return { success: false, error: 'Некорректные входные данные', Q_flat, deltaT };
    }

    const modeConfig = SELECTION_MODES[mode] || SELECTION_MODES.normal;

    // Шаг 1: Определяем базовое количество радиаторов по ступенчатому правилу
    const baseCount = getBaseRadiatorCountForFlat(Q_flat);

    // Шаг 2: Получаем каталог без fallback-типов
    let catalog = getFilteredCatalogByMode(mode, deltaT, false);

    // Логирование для tender-режима
    if (mode === 'tender') {
        console.log(`[Подбор Tender] Q_flat=${Math.round(Q_flat)} Вт, базовое кол-во приборов: ${baseCount}, каталог: высота 300 мм`);
    }

    // Шаг 3: Пробуем подобрать с разным количеством радиаторов
    let bestVariant = null;
    const isTender = (mode === 'tender');

    // Для tender-режима ограничиваем максимальное количество радиаторов на квартиру
    const maxN = isTender ? MAX_RADIATORS_PER_FLAT_TENDER : Math.max(baseCount + 2, 4);

    for (let n = baseCount; n <= maxN; n++) {
        const Q_per_rad = Q_flat / n;

        // Проверяем ограничение по мощности на один радиатор
        if (Q_per_rad > Q_PER_RADIATOR_MAX && n < 6) {
            continue;  // Нужно больше радиаторов
        }

        // Ищем подходящий радиатор в каталоге
        const variant = findBestRadiatorFromCatalog(catalog, Q_per_rad, n, mode);

        if (variant) {
            // Для tender-режима проверяем ограничение по запасу мощности
            if (isTender) {
                const powerReserveFactor = variant.totalPower / Q_flat;
                if (powerReserveFactor > MAX_POWER_RESERVE_FACTOR_TENDER) {
                    console.log(`[Подбор Tender] Отклонён вариант n=${n}: запас мощности ${Math.round(powerReserveFactor * 100)}% > ${MAX_POWER_RESERVE_FACTOR_TENDER * 100}%`);
                    continue;  // Слишком большой запас мощности
                }
            }

            // Проверяем, лучше ли этот вариант предыдущего
            if (!bestVariant || isBetterVariant(variant, bestVariant, mode)) {
                bestVariant = variant;
            }
        }
    }

    // Шаг 4: Если не нашли — пробуем с fallback-типами (только для режимов с fallback)
    // Для tender-режима все типы уже включены, поэтому этот шаг не добавит новых вариантов
    if (!bestVariant && mode !== 'tender' && SELECTION_MODES[mode]?.fallbackTypes?.length > 0) {
        console.log(`[Подбор] Фаза 2 (fallback): Фаза 1 не дала результатов для Q_flat=${Math.round(Q_flat)} Вт`);

        catalog = getFilteredCatalogByMode(mode, deltaT, true);

        for (let n = baseCount; n <= Math.max(baseCount + 2, 4); n++) {
            const Q_per_rad = Q_flat / n;

            if (Q_per_rad > Q_PER_RADIATOR_MAX && n < 6) {
                continue;
            }

            const variant = findBestRadiatorFromCatalog(catalog, Q_per_rad, n, mode);

            if (variant) {
                if (!bestVariant || isBetterVariant(variant, bestVariant, mode)) {
                    bestVariant = variant;
                }
            }
        }
    }

    if (!bestVariant) {
        return {
            success: false,
            error: 'Не удалось подобрать радиаторы',
            Q_flat: Math.round(Q_flat),
            baseCount,
            mode
        };
    }

    // Логирование итогового выбора для tender-режима
    if (mode === 'tender') {
        const rad = bestVariant.radiators[0];
        console.log(`[Подбор Tender] ВЫБРАН: Тип ${rad.type} ${rad.height}×${rad.length} мм, ${bestVariant.count} шт., мощность ${rad.power} Вт`);
    }

    return {
        success: true,
        Q_required: Math.round(Q_flat),
        radiators: bestVariant.radiators,
        count: bestVariant.count,
        totalPower: bestVariant.totalPower,
        totalCost: bestVariant.totalCost,
        powerReserve: Math.round((bestVariant.totalPower / Q_flat - 1) * 100),
        usedFallback: bestVariant.usedFallback,
        mode,
        modeName: modeConfig.name
    };
}

/**
 * Ищет лучший радиатор из каталога для заданной мощности на один прибор.
 *
 * @param {Array} catalog - Отфильтрованный каталог радиаторов
 * @param {number} Q_per_rad - Требуемая мощность на один радиатор, Вт
 * @param {number} count - Количество радиаторов
 * @param {string} mode - Режим подбора
 * @returns {object|null} - Вариант подбора или null
 */
function findBestRadiatorFromCatalog(catalog, Q_per_rad, count, mode) {
    // Находим радиаторы, которые обеспечивают требуемую мощность
    const suitable = catalog.filter(r => r.power >= Q_per_rad);

    if (suitable.length === 0) {
        return null;
    }

    // В режиме tender сортируем по габаритам (без учёта цены)
    if (mode === 'tender') {
        suitable.sort((a, b) => {
            // Сначала меньшая длина, при равной длине — меньшая высота, потом меньшая мощность
            if (a.length !== b.length) return a.length - b.length;
            if (a.height !== b.height) return a.height - b.height;
            return a.power - b.power;
        });
    } else {
        // В normal-режиме — минимальная длина
        suitable.sort((a, b) => a.length - b.length);
    }

    const best = suitable[0];

    return {
        radiators: [{
            type: best.type,
            height: best.height,
            length: best.length,
            power: best.power,
            price: best.price,
            label: best.label
        }],
        count,
        totalPower: best.power * count,
        totalCost: best.price * count,
        usedFallback: best.isFallbackType,
        radiatorInfo: best
    };
}

/**
 * Сравнивает два варианта подбора и определяет, какой лучше.
 *
 * В режиме 'tender':
 * 1. Меньшая суммарная длина лучше (цена и fallback не учитываются)
 *
 * В режиме 'normal':
 * 1. Меньшая длина лучше
 *
 * @param {object} a - Первый вариант
 * @param {object} b - Второй вариант (текущий лучший)
 * @param {string} mode - Режим подбора
 * @returns {boolean} - true если a лучше b
 */
function isBetterVariant(a, b, mode) {
    const aLength = a.radiators.reduce((sum, r) => sum + r.length, 0) * a.count;
    const bLength = b.radiators.reduce((sum, r) => sum + r.length, 0) * b.count;

    if (mode === 'tender') {
        // Для tender-режима:
        // 1. Меньшее количество радиаторов лучше
        if (a.count !== b.count) return a.count < b.count;
        // 2. При равном количестве — меньший запас мощности лучше
        if (a.totalPower !== b.totalPower) return a.totalPower < b.totalPower;
        // 3. При равной мощности — меньшая длина лучше
        return aLength < bLength;
    }

    // Для других режимов: минимальная суммарная длина
    return aLength < bLength;
}

// ============================================================================
// ЖАДНЫЙ ПОДБОР С МАКСИМАЛЬНЫМ РАЗНООБРАЗИЕМ (10+ ТИПОВ)
// ============================================================================

/**
 * Жадный алгоритм подбора с максимальным разнообразием типоразмеров.
 *
 * Стратегия:
 * 1. Использовать как можно больше разных типоразмеров из каталога
 * 2. Распределить целевое количество радиаторов между всеми типами
 * 3. Скорректировать для попадания в коридор по мощности
 *
 * @returns {object|null} - Результат подбора или null если не удалось
 */
function buildGreedyMultiTypeSelection(catalog, Q_required, apartments, targetN, minN, maxN, minPower, maxPower, catalogAvgPrice) {
    if (!catalog || catalog.length === 0) return null;

    // Целевая мощность на один радиатор (с небольшим запасом 5%)
    const targetTotalPower = Q_required * 1.05;
    const targetPowerPerRad = targetTotalPower / targetN;

    // Минимальное количество типоразмеров, которое хотим использовать
    // Цель: 10+ типоразмеров для реального проекта
    const MIN_TYPES_TARGET = Math.min(12, catalog.length);

    // Шаг 1: Выбираем типы, которые будем использовать
    // РАСШИРЕННЫЙ ФИЛЬТР: берём все типы с мощностью от 10% до 500% от целевой
    // Это позволяет включить и маломощные (тип 10) и мощные (тип 33) радиаторы
    const suitableTypes = catalog.filter(r =>
        r.power >= targetPowerPerRad * 0.1 && r.power <= targetPowerPerRad * 5.0
    );

    // Если фильтр слишком строгий — берём весь каталог
    const typesToUse = suitableTypes.length >= MIN_TYPES_TARGET ? suitableTypes : [...catalog];

    if (typesToUse.length === 0) {
        return null;
    }

    // Сортируем по близости к целевой мощности на радиатор
    typesToUse.sort((a, b) =>
        Math.abs(a.power - targetPowerPerRad) - Math.abs(b.power - targetPowerPerRad)
    );

    // Берём минимум MIN_TYPES_TARGET типов или все доступные (до 20)
    const selectedTypes = typesToUse.slice(0, Math.max(MIN_TYPES_TARGET, Math.min(20, typesToUse.length)));

    // Шаг 2: Распределяем количество между типами
    // Стратегия: базовое количество + корректировка по мощности
    const baseCountPerType = Math.floor(targetN / selectedTypes.length);
    const remainder = targetN - baseCountPerType * selectedTypes.length;

    const radiators = [];
    let totalPower = 0;
    let totalCount = 0;
    let totalCost = 0;

    for (let i = 0; i < selectedTypes.length; i++) {
        const rad = selectedTypes[i];
        // Базовое количество + 1 для первых `remainder` типов
        let count = baseCountPerType + (i < remainder ? 1 : 0);

        // Минимум 1 радиатор каждого типа
        count = Math.max(1, count);

        radiators.push({
            type: rad.type,
            height: rad.height,
            length: rad.length,
            power: rad.power,
            price: rad.price,
            label: rad.label,
            count: count
        });

        totalPower += rad.power * count;
        totalCount += count;
        totalCost += rad.price * count;
    }

    // Шаг 3: Корректировка для попадания в коридор по мощности
    // Если мощность слишком низкая — увеличиваем количество мощных типов
    // Если слишком высокая — уменьшаем количество мощных типов

    let iterations = 0;
    // Увеличенное количество итераций для больших объектов (348+ квартир)
    const maxIterations = Math.max(500, targetN * 2);

    while (iterations < maxIterations) {
        iterations++;

        if (totalPower >= minPower && totalPower <= maxPower &&
            totalCount >= minN && totalCount <= maxN) {
            // Попали в коридор — готово
            break;
        }

        if (totalPower < minPower) {
            // Мощность слишком низкая — добавляем радиатор самого мощного типа
            const mostPowerful = radiators.reduce((max, r) => r.power > max.power ? r : max, radiators[0]);
            mostPowerful.count++;
            totalPower += mostPowerful.power;
            totalCount++;
            totalCost += mostPowerful.price;
        } else if (totalPower > maxPower && totalCount > minN) {
            // Мощность слишком высокая — убираем радиатор самого мощного типа
            const mostPowerful = radiators.reduce((max, r) =>
                r.power > max.power && r.count > 1 ? r : max, radiators[0]);
            if (mostPowerful.count > 1) {
                mostPowerful.count--;
                totalPower -= mostPowerful.power;
                totalCount--;
                totalCost -= mostPowerful.price;
            } else {
                break; // Не можем уменьшить
            }
        } else if (totalCount < minN) {
            // Количество слишком маленькое — добавляем радиатор среднего типа
            const midIndex = Math.floor(radiators.length / 2);
            radiators[midIndex].count++;
            totalPower += radiators[midIndex].power;
            totalCount++;
            totalCost += radiators[midIndex].price;
        } else if (totalCount > maxN) {
            // Количество слишком большое — убираем радиатор
            const toReduce = radiators.find(r => r.count > 1);
            if (toReduce) {
                toReduce.count--;
                totalPower -= toReduce.power;
                totalCount--;
                totalCost -= toReduce.price;
            } else {
                break;
            }
        } else {
            break;
        }
    }

    // Убираем типы с нулевым количеством
    const finalRadiators = radiators.filter(r => r.count > 0);

    // Финальная проверка — ослабленная для мульти-типового подбора
    // Допускаем небольшое отклонение от коридора (±5%), т.к. приоритет — разнообразие типов
    const powerOk = totalPower >= minPower * 0.95 && totalPower <= maxPower * 1.05;
    const countOk = totalCount >= minN * 0.9 && totalCount <= maxN * 1.1;

    if (!powerOk || !countOk) {
        console.log(`[Greedy] Не попали в коридор: power=${totalPower} [${minPower}..${maxPower}], count=${totalCount} [${minN}..${maxN}], types=${finalRadiators.length}`);
        return null;
    }

    // Оцениваем качество
    const quality = evaluateSelectionQualityExtended(
        totalCount, totalPower, apartments, Q_required, finalRadiators, totalCost, catalogAvgPrice
    );

    // Для мульти-типового подбора НЕ отбрасываем по isValid —
    // приоритет разнообразия выше строгого попадания в коридор
    // Штрафы за отклонения уже учтены в score

    console.log(`[Greedy] Успех: ${finalRadiators.length} типов, ${totalCount} шт, power=${totalPower} Вт, score=${quality.score.toFixed(1)}`);

    return {
        success: true,
        radiators: finalRadiators,
        totalCount,
        totalPower,
        totalCost,
        powerReserve: Math.round((totalPower / Q_required - 1) * 100),
        qualityScore: quality.score,
        qualityDetails: quality
    };
}

/**
 * Равномерное распределение по всем типам каталога.
 *
 * Стратегия: взять ВСЕ типы из каталога и распределить между ними
 * целевое количество радиаторов равномерно.
 */
function buildUniformDistribution(catalog, Q_required, apartments, targetN, minN, maxN, minPower, maxPower, catalogAvgPrice) {
    if (!catalog || catalog.length === 0) return null;

    console.log(`[Uniform] Начинаем с ${catalog.length} типами, targetN=${targetN}`);

    // Сортируем каталог по мощности (от большей к меньшей)
    const sortedCatalog = [...catalog].sort((a, b) => b.power - a.power);

    // Используем все типы из каталога (или максимум 20)
    const typesToUse = sortedCatalog.slice(0, Math.min(20, sortedCatalog.length));

    // Вычисляем веса для каждого типа на основе мощности
    // Более мощные типы получают меньше штук, менее мощные — больше
    const totalInversePower = typesToUse.reduce((sum, r) => sum + 1 / r.power, 0);

    const radiators = [];
    let totalPower = 0;
    let totalCount = 0;
    let totalCost = 0;

    for (const rad of typesToUse) {
        // Количество пропорционально 1/power (чтобы уравнять вклад в мощность)
        const weight = (1 / rad.power) / totalInversePower;
        let count = Math.round(targetN * weight);

        // Минимум 1 радиатор каждого типа
        count = Math.max(1, count);

        radiators.push({
            type: rad.type,
            height: rad.height,
            length: rad.length,
            power: rad.power,
            price: rad.price,
            label: rad.label,
            count: count
        });

        totalPower += rad.power * count;
        totalCount += count;
        totalCost += rad.price * count;
    }

    // Корректировка для попадания в коридор
    let iterations = 0;
    const maxIterations = 100;

    while (iterations < maxIterations) {
        iterations++;

        if (totalPower >= minPower && totalPower <= maxPower &&
            totalCount >= minN && totalCount <= maxN) {
            break;
        }

        if (totalPower < minPower || totalCount < minN) {
            // Добавляем радиатор типа со средней мощностью
            const midIndex = Math.floor(radiators.length / 2);
            radiators[midIndex].count++;
            totalPower += radiators[midIndex].power;
            totalCount++;
            totalCost += radiators[midIndex].price;
        } else if ((totalPower > maxPower || totalCount > maxN) && totalCount > minN) {
            // Убираем радиатор самого мощного типа (если можно)
            const toReduce = radiators.find(r => r.count > 1);
            if (toReduce) {
                toReduce.count--;
                totalPower -= toReduce.power;
                totalCount--;
                totalCost -= toReduce.price;
            } else {
                break;
            }
        } else {
            break;
        }
    }

    // Убираем типы с нулевым количеством
    const finalRadiators = radiators.filter(r => r.count > 0);

    // Финальная проверка — ослабленная для мульти-типового подбора
    // Допускаем небольшое отклонение от коридора (±5%), т.к. приоритет — разнообразие
    const powerOk = totalPower >= minPower * 0.95 && totalPower <= maxPower * 1.05;
    const countOk = totalCount >= minN * 0.9 && totalCount <= maxN * 1.1;

    if (!powerOk || !countOk) {
        console.log(`[Uniform] Не попали в коридор: power=${totalPower} [${minPower}..${maxPower}], count=${totalCount} [${minN}..${maxN}]`);
        return null;
    }

    // Оцениваем качество
    const quality = evaluateSelectionQualityExtended(
        totalCount, totalPower, apartments, Q_required, finalRadiators, totalCost, catalogAvgPrice
    );

    // Для мульти-типового подбора НЕ отбрасываем по isValid —
    // приоритет разнообразия выше строгого попадания в коридор
    // Штрафы за отклонения уже учтены в score

    console.log(`[Uniform] Успех: ${finalRadiators.length} типов, ${totalCount} шт, power=${totalPower} Вт, score=${quality.score.toFixed(1)}`);

    return {
        success: true,
        radiators: finalRadiators,
        totalCount,
        totalPower,
        totalCost,
        powerReserve: Math.round((totalPower / Q_required - 1) * 100),
        qualityScore: quality.score,
        qualityDetails: quality
    };
}

/**
 * НОВАЯ СТРАТЕГИЯ: Пропорциональное распределение по мощности.
 *
 * Алгоритм:
 * 1. Использовать ВСЕ типы из каталога
 * 2. Распределить радиаторы пропорционально мощности типа
 *    (мощные типы — меньше штук, слабые — больше)
 * 3. Точная подгонка под целевую мощность
 *
 * Гарантирует использование 10+ типоразмеров при наличии в каталоге.
 */
function buildProportionalDistribution(catalog, Q_required, apartments, targetN, minN, maxN, minPower, maxPower, catalogAvgPrice) {
    if (!catalog || catalog.length === 0) return null;

    // Используем ВСЕ типы из каталога (минимум 10, максимум 25)
    const typesToUse = catalog.slice(0, Math.min(25, catalog.length));

    if (typesToUse.length < 2) {
        return null;
    }

    console.log(`[Proportional] Начинаем с ${typesToUse.length} типами, targetN=${targetN}, minPower=${minPower}, maxPower=${maxPower}`);

    // Целевая мощность (середина коридора для надёжности)
    const targetPower = (minPower + maxPower) / 2;

    // Сортируем по мощности (от меньшей к большей для удобства распределения)
    const sortedTypes = [...typesToUse].sort((a, b) => a.power - b.power);

    // Вычисляем «вес» каждого типа — обратно пропорционален мощности
    // Это обеспечивает больше штук маломощных и меньше мощных
    const totalInversePower = sortedTypes.reduce((sum, r) => sum + 1 / r.power, 0);

    // Первичное распределение: каждому типу — количество пропорционально весу
    const radiators = [];
    let totalPower = 0;
    let totalCount = 0;
    let totalCost = 0;

    for (const rad of sortedTypes) {
        const weight = (1 / rad.power) / totalInversePower;
        let count = Math.max(1, Math.round(targetN * weight));

        radiators.push({
            type: rad.type,
            height: rad.height,
            length: rad.length,
            power: rad.power,
            price: rad.price,
            label: rad.label,
            count: count
        });

        totalPower += rad.power * count;
        totalCount += count;
        totalCost += rad.price * count;
    }

    console.log(`[Proportional] После первичного распределения: ${totalCount} шт, ${totalPower} Вт`);

    // Корректировка для точного попадания в коридор
    // Используем двухфазную корректировку: сначала мощность, потом количество
    let iterations = 0;
    const maxIterations = targetN * 3;

    while (iterations < maxIterations) {
        iterations++;

        // Проверяем попадание в коридор
        const powerOk = totalPower >= minPower && totalPower <= maxPower;
        const countOk = totalCount >= minN && totalCount <= maxN;

        if (powerOk && countOk) {
            break; // Успех!
        }

        // Фаза 1: Корректировка мощности
        if (totalPower < minPower) {
            // Не хватает мощности — добавляем радиатор
            // Выбираем тип, добавление которого максимально приблизит к цели
            const deficit = minPower - totalPower;
            let bestRad = radiators[0];
            let bestDiff = Infinity;

            for (const r of radiators) {
                const diff = Math.abs(r.power - deficit);
                if (diff < bestDiff) {
                    bestDiff = diff;
                    bestRad = r;
                }
            }

            bestRad.count++;
            totalPower += bestRad.power;
            totalCount++;
            totalCost += bestRad.price;
        } else if (totalPower > maxPower) {
            // Слишком много мощности — убираем радиатор мощного типа
            const excess = totalPower - maxPower;
            let bestRad = null;
            let bestDiff = Infinity;

            for (const r of radiators) {
                if (r.count > 1) {
                    const diff = Math.abs(r.power - excess);
                    if (diff < bestDiff) {
                        bestDiff = diff;
                        bestRad = r;
                    }
                }
            }

            if (bestRad) {
                bestRad.count--;
                totalPower -= bestRad.power;
                totalCount--;
                totalCost -= bestRad.price;
            } else {
                break; // Не можем уменьшить
            }
        }

        // Фаза 2: Корректировка количества (если мощность в норме)
        if (totalPower >= minPower && totalPower <= maxPower) {
            if (totalCount < minN) {
                // Мало радиаторов — добавляем маломощный тип
                const leastPowerful = radiators.reduce((min, r) => r.power < min.power ? r : min, radiators[0]);
                leastPowerful.count++;
                totalPower += leastPowerful.power;
                totalCount++;
                totalCost += leastPowerful.price;
            } else if (totalCount > maxN) {
                // Много радиаторов — убираем маломощный тип
                const leastPowerful = radiators.reduce((min, r) =>
                    r.power < min.power && r.count > 1 ? r : min, radiators[0]);
                if (leastPowerful.count > 1) {
                    leastPowerful.count--;
                    totalPower -= leastPowerful.power;
                    totalCount--;
                    totalCost -= leastPowerful.price;
                } else {
                    break;
                }
            }
        }
    }

    // Убираем типы с нулевым количеством
    const finalRadiators = radiators.filter(r => r.count > 0);

    console.log(`[Proportional] После корректировки: ${finalRadiators.length} типов, ${totalCount} шт, ${totalPower} Вт`);

    // Ослабленная проверка для мульти-типового подбора
    const powerOk = totalPower >= minPower * 0.95 && totalPower <= maxPower * 1.05;
    const countOk = totalCount >= minN * 0.9 && totalCount <= maxN * 1.1;

    if (!powerOk || !countOk) {
        console.log(`[Proportional] Не попали в коридор: power=${totalPower} [${minPower}..${maxPower}], count=${totalCount} [${minN}..${maxN}]`);
        return null;
    }

    // Оцениваем качество
    const quality = evaluateSelectionQualityExtended(
        totalCount, totalPower, apartments, Q_required, finalRadiators, totalCost, catalogAvgPrice
    );

    console.log(`[Proportional] Успех: ${finalRadiators.length} типов, score=${quality.score.toFixed(1)}`);

    return {
        success: true,
        radiators: finalRadiators,
        totalCount,
        totalPower,
        totalCost,
        powerReserve: Math.round((totalPower / Q_required - 1) * 100),
        qualityScore: quality.score,
        qualityDetails: quality
    };
}

// ============================================================================
// МНОГОТИПОВЫЙ ПОДБОР РАДИАТОРОВ ДЛЯ TENDER-РЕЖИМА
// ============================================================================

/**
 * Многотиповый подбор радиаторов для tender-режима.
 * Использует несколько типоразмеров из пула стадии «Р» для лучшего
 * попадания в требуемую мощность секции.
 *
 * @param {Array} catalog - Отфильтрованный каталог (только пул стадии Р)
 * @param {number} Q_required - Требуемая мощность секции, Вт
 * @param {number} apartments - Количество квартир в секции
 * @param {number} baseCount - Базовое количество радиаторов на квартиру (3)
 * @returns {object} - Результат подбора с несколькими типами
 */
function findMultiTypeRadiatorsForTender(catalog, Q_required, apartments, baseCount) {
    if (!catalog || catalog.length === 0 || Q_required <= 0 || apartments <= 0) {
        return { success: false, error: 'Некорректные входные данные' };
    }

    // =========================================================================
    // РЕЖИМ "РАЗБИЕНИЕ ЭТАЛОНА": используем параметры из THERMAL_ETALON
    // =========================================================================
    // Ключевое отличие: целимся в 2.5-3.0 радиатора/кв (а не 2.5-3.5),
    // чтобы получить "тендерный вид" с большим количеством приборов меньшей мощности.

    const useEtalonMode = THERMAL_ETALON.enabled;
    const etalon = THERMAL_ETALON;

    // Целевое количество радиаторов на квартиру
    const targetRadPerFlat = useEtalonMode
        ? etalon.targetRadPerFlat    // = 2.75 (для тендерного вида)
        : SELECTION_QUALITY_CRITERIA.targetRadiatorsPerFlat;  // = 3

    const targetN = Math.round(apartments * targetRadPerFlat);

    // Допустимые границы по количеству
    const radPerFlatMin = useEtalonMode ? etalon.radPerFlatMin : SELECTION_QUALITY_CRITERIA.radiatorsPerFlatMin;
    const radPerFlatMax = useEtalonMode ? etalon.radPerFlatMax : SELECTION_QUALITY_CRITERIA.radiatorsPerFlatMax;
    const minN = Math.max(1, Math.ceil(apartments * radPerFlatMin));
    const maxN = Math.floor(apartments * radPerFlatMax);

    // Допустимый диапазон мощности (100% + [0%, +20%])
    const powerReserveMin = useEtalonMode ? etalon.powerReserveMin : SELECTION_QUALITY_CRITERIA.powerReserveMin;
    const powerReserveMax = useEtalonMode ? etalon.powerReserveMax : SELECTION_QUALITY_CRITERIA.powerReserveMax;
    const minPower = Q_required * (1 + powerReserveMin / 100);
    const maxPower = Q_required * (1 + powerReserveMax / 100);

    // Минимум типоразмеров для тендера
    const minTypesRequired = useEtalonMode ? etalon.minTypesRequired : 10;

    // Сортируем каталог по мощности (от большей к меньшей)
    const sortedCatalog = [...catalog].sort((a, b) => b.power - a.power);

    // =========================================================================
    // ВЫЧИСЛЯЕМ СРЕДНЮЮ ЦЕНУ КАТАЛОГА (для costPenalty)
    // =========================================================================
    const catalogAvgPrice = catalog.length > 0
        ? catalog.reduce((sum, r) => sum + r.price, 0) / catalog.length
        : 0;

    console.log(`[MultiType] Режим: ${useEtalonMode ? 'РАЗБИЕНИЕ ЭТАЛОНА' : 'стандартный'}`);
    console.log(`[MultiType] Q_required=${Q_required} Вт, apartments=${apartments}, targetN=${targetN} (${targetRadPerFlat} рад/кв.), допустимо N=[${minN}..${maxN}], мощность=[${Math.round(minPower)}..${Math.round(maxPower)}] Вт`);
    console.log(`[MultiType] Каталог: ${catalog.length} типоразмеров, минимум типов: ${minTypesRequired}, средняя цена: ${Math.round(catalogAvgPrice)} руб.`);

    // =========================================================================
    // НОВАЯ СТРАТЕГИЯ: ЖАДНЫЙ ПОДБОР С МАКСИМАЛЬНЫМ РАЗНООБРАЗИЕМ (10+ ТИПОВ)
    // =========================================================================

    const allCandidates = [];

    // === СТРАТЕГИЯ 1: Жадный подбор с максимальным разнообразием ===
    const greedyResult = buildGreedyMultiTypeSelection(
        sortedCatalog, Q_required, apartments, targetN, minN, maxN, minPower, maxPower, catalogAvgPrice
    );
    if (greedyResult) {
        allCandidates.push(greedyResult);
        console.log(`[MultiType] Жадный подбор: ${greedyResult.radiators.length} типов, score=${greedyResult.qualityScore.toFixed(1)}`);
    }

    // === СТРАТЕГИЯ 2: Равномерное распределение по всем типам ===
    const uniformResult = buildUniformDistribution(
        sortedCatalog, Q_required, apartments, targetN, minN, maxN, minPower, maxPower, catalogAvgPrice
    );
    if (uniformResult) {
        allCandidates.push(uniformResult);
        console.log(`[MultiType] Равномерное: ${uniformResult.radiators.length} типов, score=${uniformResult.qualityScore.toFixed(1)}`);
    }

    // === СТРАТЕГИЯ 3: Пропорциональное распределение (НОВАЯ) ===
    const proportionalResult = buildProportionalDistribution(
        sortedCatalog, Q_required, apartments, targetN, minN, maxN, minPower, maxPower, catalogAvgPrice
    );
    if (proportionalResult) {
        allCandidates.push(proportionalResult);
        console.log(`[MultiType] Пропорциональное: ${proportionalResult.radiators.length} типов, score=${proportionalResult.qualityScore.toFixed(1)}`);
    }

    // === СТРАТЕГИЯ 4: Старый перебор 1-3 типов (fallback) ===
    for (let numTypes = 1; numTypes <= 3; numTypes++) {
        const candidates = tryMultiTypeSelectionWithQuality(
            sortedCatalog, Q_required, apartments, minN, maxN, minPower, maxPower, numTypes, catalogAvgPrice
        );
        allCandidates.push(...candidates);
    }

    if (allCandidates.length === 0) {
        console.log(`[MultiType] Не найдено ни одного валидного варианта в коридоре`);
        return { success: false, error: 'Не удалось подобрать комбинацию типов' };
    }

    // =========================================================================
    // ФИЛЬТРАЦИЯ: Убираем варианты с < minTypesRequired типоразмеров (ЖЁСТКОЕ ТРЕБОВАНИЕ)
    // =========================================================================
    const validCandidates = allCandidates.filter(c => c.radiators.length >= minTypesRequired);
    const rejectedCount = allCandidates.length - validCandidates.length;

    if (rejectedCount > 0) {
        console.log(`[MultiType] Отфильтровано ${rejectedCount} вариантов с < ${minTypesRequired} типоразмеров`);
    }

    // Если после фильтрации нет вариантов с ≥minTypesRequired типами — используем все, но с огромным штрафом
    // (штраф +1000 уже применён в calculateStructurePenalty)
    const candidatesToSort = validCandidates.length > 0 ? validCandidates : allCandidates;

    if (validCandidates.length === 0) {
        console.log(`[MultiType] ПРЕДУПРЕЖДЕНИЕ: Нет вариантов с ≥${minTypesRequired} типоразмеров! Используем лучший из доступных.`);
    }

    // Сортируем кандидатов по score (меньше = лучше), выбираем лучший
    candidatesToSort.sort((a, b) => a.qualityScore - b.qualityScore);
    const bestResult = candidatesToSort[0];

    // Подробное логирование лучшего варианта
    const qd = bestResult.qualityDetails || {};
    const typesUsed = bestResult.radiators.map(r => `${r.type}×${r.length}`).join(', ');
    const radPerFlat = (bestResult.totalCount / apartments).toFixed(2);
    console.log(`[MultiType] ========================================`);
    console.log(`[MultiType] РЕЖИМ: ${useEtalonMode ? 'РАЗБИЕНИЕ ЭТАЛОНА' : 'стандартный'}`);
    console.log(`[MultiType] Всего вариантов: ${allCandidates.length}, с ≥${minTypesRequired} типами: ${validCandidates.length}`);
    console.log(`[MultiType] ЛУЧШИЙ: ${bestResult.radiators.length} типоразмеров`);
    console.log(`[MultiType]   Типы: ${typesUsed}`);
    console.log(`[MultiType]   Всего: ${bestResult.totalCount} шт (${radPerFlat} рад/кв.) [цель: ${targetRadPerFlat}]`);
    console.log(`[MultiType]   Мощность: ${bestResult.totalPower} Вт, запас ${bestResult.powerReserve}%`);
    console.log(`[MultiType]   Score: ${bestResult.qualityScore.toFixed(1)} (base=${(qd.baseScore || 0).toFixed(1)}, struct=${(qd.structurePenalty || 0).toFixed(1)}, cost=${(qd.costPenalty || 0).toFixed(1)})`);
    console.log(`[MultiType] ========================================`);

    // Добавляем информацию о режиме эталона в результат
    bestResult.etalonMode = useEtalonMode;
    bestResult.targetRadPerFlat = targetRadPerFlat;

    return bestResult;
}

/**
 * Собирает все валидные варианты подбора с оценкой качества через validateSelectionQuality.
 *
 * @param {Array} catalog - Каталог радиаторов (отсортированный по мощности)
 * @param {number} Q_required - Требуемая мощность, Вт
 * @param {number} apartments - Количество квартир
 * @param {number} minN - Минимальное количество радиаторов
 * @param {number} maxN - Максимальное количество радиаторов
 * @param {number} minPower - Минимальная мощность (100%)
 * @param {number} maxPower - Максимальная мощность (115%)
 * @param {number} numTypes - Количество типов радиаторов (1, 2 или 3)
 * @param {number} catalogAvgPrice - Средняя цена радиатора в каталоге (для costPenalty)
 * @returns {Array} - Массив валидных вариантов с qualityScore
 */
function tryMultiTypeSelectionWithQuality(catalog, Q_required, apartments, minN, maxN, minPower, maxPower, numTypes, catalogAvgPrice = 0) {
    const candidates = [];

    if (numTypes === 1) {
        // === ПОДБОР ОДНИМ ТИПОМ ===
        for (const rad of catalog) {
            // Диапазон количества для этого радиатора
            const nMin = Math.max(minN, Math.ceil(minPower / rad.power));
            const nMax = Math.min(maxN, Math.floor(maxPower / rad.power));

            for (let n = nMin; n <= nMax; n++) {
                const totalPower = rad.power * n;

                if (totalPower >= minPower && totalPower <= maxPower) {
                    const totalCost = rad.price * n;
                    const radiators = [{
                        type: rad.type,
                        height: rad.height,
                        length: rad.length,
                        power: rad.power,
                        price: rad.price,
                        label: rad.label,
                        count: n
                    }];

                    // Используем расширенную оценку с учётом структуры и стоимости
                    const quality = evaluateSelectionQualityExtended(
                        n, totalPower, apartments, Q_required, radiators, totalCost, catalogAvgPrice
                    );

                    if (quality.isValid) {
                        candidates.push({
                            success: true,
                            radiators,
                            totalCount: n,
                            totalPower: totalPower,
                            totalCost,
                            powerReserve: Math.round((totalPower / Q_required - 1) * 100),
                            qualityScore: quality.score,
                            qualityDetails: quality
                        });
                    }
                }
            }
        }
    } else if (numTypes === 2) {
        // === ПОДБОР ДВУМЯ ТИПАМИ ===
        for (let i = 0; i < catalog.length; i++) {
            const rad1 = catalog[i];

            for (let j = i + 1; j < catalog.length; j++) {
                const rad2 = catalog[j];

                // Ограничиваем перебор: от 1 до половины maxN для первого типа
                const maxN1 = Math.min(maxN - 1, Math.ceil(maxPower / rad1.power));

                for (let n1 = 1; n1 <= maxN1; n1++) {
                    // Сколько нужно второго типа для покрытия остатка
                    const remainingPower = Q_required - rad1.power * n1;
                    if (remainingPower <= 0) continue;

                    const n2Ideal = Math.round(remainingPower / rad2.power);

                    // Пробуем ±3 от идеального
                    for (let n2 = Math.max(1, n2Ideal - 3); n2 <= n2Ideal + 3; n2++) {
                        const totalCount = n1 + n2;
                        if (totalCount < minN || totalCount > maxN) continue;

                        const totalPower = rad1.power * n1 + rad2.power * n2;
                        if (totalPower < minPower || totalPower > maxPower) continue;

                        const totalCost = rad1.price * n1 + rad2.price * n2;
                        const radiators = [
                            { type: rad1.type, height: rad1.height, length: rad1.length, power: rad1.power, price: rad1.price, label: rad1.label, count: n1 },
                            { type: rad2.type, height: rad2.height, length: rad2.length, power: rad2.power, price: rad2.price, label: rad2.label, count: n2 }
                        ];

                        // Используем расширенную оценку с учётом структуры и стоимости
                        const quality = evaluateSelectionQualityExtended(
                            totalCount, totalPower, apartments, Q_required, radiators, totalCost, catalogAvgPrice
                        );

                        if (quality.isValid) {
                            candidates.push({
                                success: true,
                                radiators,
                                totalCount: totalCount,
                                totalPower: totalPower,
                                totalCost,
                                powerReserve: Math.round((totalPower / Q_required - 1) * 100),
                                qualityScore: quality.score,
                                qualityDetails: quality
                            });
                        }
                    }
                }
            }
        }
    } else {
        // === ПОДБОР ТРЕМЯ ТИПАМИ ===
        // Берём топ-12 по мощности для большего разнообразия
        const topCatalog = catalog.slice(0, Math.min(12, catalog.length));

        for (let i = 0; i < topCatalog.length; i++) {
            const rad1 = topCatalog[i];

            for (let j = i + 1; j < topCatalog.length; j++) {
                const rad2 = topCatalog[j];

                for (let k = j + 1; k < topCatalog.length; k++) {
                    const rad3 = topCatalog[k];

                    // Сортируем по мощности для жадного распределения
                    const rads = [rad1, rad2, rad3].sort((a, b) => b.power - a.power);

                    // Пробуем разные комбинации
                    const step = Math.max(1, Math.floor(maxN / 50));
                    for (let n1 = 1; n1 <= Math.min(maxN / 2, maxN - 2); n1 += step) {
                        const remaining1 = Q_required - rads[0].power * n1;
                        if (remaining1 <= 0) continue;

                        const n2Ideal = Math.round(remaining1 / rads[1].power / 2);

                        for (let n2 = Math.max(1, n2Ideal - 3); n2 <= n2Ideal + 3; n2++) {
                            const remaining2 = remaining1 - rads[1].power * n2;
                            if (remaining2 <= 0) continue;

                            const n3 = Math.round(remaining2 / rads[2].power);
                            if (n3 <= 0) continue;

                            const totalCount = n1 + n2 + n3;
                            if (totalCount < minN || totalCount > maxN) continue;

                            const totalPower = rads[0].power * n1 + rads[1].power * n2 + rads[2].power * n3;
                            if (totalPower < minPower || totalPower > maxPower) continue;

                            const totalCost = rads[0].price * n1 + rads[1].price * n2 + rads[2].price * n3;
                            const radiators = [
                                { type: rads[0].type, height: rads[0].height, length: rads[0].length, power: rads[0].power, price: rads[0].price, label: rads[0].label, count: n1 },
                                { type: rads[1].type, height: rads[1].height, length: rads[1].length, power: rads[1].power, price: rads[1].price, label: rads[1].label, count: n2 },
                                { type: rads[2].type, height: rads[2].height, length: rads[2].length, power: rads[2].power, price: rads[2].price, label: rads[2].label, count: n3 }
                            ];

                            // Используем расширенную оценку с учётом структуры и стоимости
                            const quality = evaluateSelectionQualityExtended(
                                totalCount, totalPower, apartments, Q_required, radiators, totalCost, catalogAvgPrice
                            );

                            if (quality.isValid) {
                                candidates.push({
                                    success: true,
                                    radiators,
                                    totalCount: totalCount,
                                    totalPower: totalPower,
                                    totalCost,
                                    powerReserve: Math.round((totalPower / Q_required - 1) * 100),
                                    qualityScore: quality.score,
                                    qualityDetails: quality
                                });
                            }
                        }
                    }
                }
            }
        }
    }

    return candidates;
}

/**
 * @deprecated Используйте tryMultiTypeSelectionWithQuality
 * Пробует подобрать комбинацию из заданного количества типов.
 */
function tryMultiTypeSelection(catalog, Q_required, targetN, maxN, minPower, maxPower, numTypes) {
    if (numTypes === 1) {
        return trySingleType(catalog, Q_required, targetN, maxN, minPower, maxPower);
    } else if (numTypes === 2) {
        return tryTwoTypes(catalog, Q_required, targetN, maxN, minPower, maxPower);
    } else {
        return tryThreeTypes(catalog, Q_required, targetN, maxN, minPower, maxPower);
    }
}

/**
 * Подбор одним типом (оптимизированный).
 */
function trySingleType(catalog, Q_required, targetN, maxN, minPower, maxPower) {
    let bestResult = null;
    let bestDeviation = Infinity;

    for (const rad of catalog) {
        // Пробуем разное количество этого радиатора
        const minCount = Math.max(1, Math.floor(Q_required / rad.power));
        const maxCount = Math.min(maxN, Math.ceil(maxPower / rad.power));

        for (let n = minCount; n <= maxCount; n++) {
            const totalPower = rad.power * n;

            if (totalPower >= minPower && totalPower <= maxPower) {
                const deviation = Math.abs(totalPower - Q_required);

                if (deviation < bestDeviation) {
                    bestDeviation = deviation;
                    bestResult = {
                        success: true,
                        radiators: [{
                            type: rad.type,
                            height: rad.height,
                            length: rad.length,
                            power: rad.power,
                            price: rad.price,
                            label: rad.label,
                            count: n
                        }],
                        totalCount: n,
                        totalPower: totalPower,
                        totalCost: rad.price * n,
                        powerReserve: Math.round((totalPower / Q_required - 1) * 100)
                    };
                }
            }
        }
    }

    return bestResult;
}

/**
 * Подбор двумя типами.
 */
function tryTwoTypes(catalog, Q_required, targetN, maxN, minPower, maxPower) {
    let bestResult = null;
    let bestDeviation = Infinity;

    // Перебираем пары типов
    for (let i = 0; i < catalog.length; i++) {
        const rad1 = catalog[i];

        for (let j = i + 1; j < catalog.length; j++) {
            const rad2 = catalog[j];

            // Пробуем разные комбинации количества
            // Ограничиваем перебор для производительности
            const maxN1 = Math.min(maxN, Math.ceil(maxPower / rad1.power));

            for (let n1 = 1; n1 <= maxN1; n1++) {
                const remainingPower = Q_required - rad1.power * n1;

                if (remainingPower <= 0) {
                    // Первый тип уже покрывает всю мощность
                    continue;
                }

                // Сколько нужно второго типа
                const n2Ideal = Math.round(remainingPower / rad2.power);

                // Пробуем ±2 от идеального
                for (let n2 = Math.max(1, n2Ideal - 2); n2 <= n2Ideal + 2; n2++) {
                    const totalCount = n1 + n2;

                    if (totalCount > maxN) continue;

                    const totalPower = rad1.power * n1 + rad2.power * n2;

                    if (totalPower >= minPower && totalPower <= maxPower) {
                        const deviation = Math.abs(totalPower - Q_required);

                        // Предпочитаем решения ближе к targetN
                        const countPenalty = Math.abs(totalCount - targetN) * 10;
                        const score = deviation + countPenalty;

                        if (score < bestDeviation) {
                            bestDeviation = score;
                            bestResult = {
                                success: true,
                                radiators: [
                                    {
                                        type: rad1.type,
                                        height: rad1.height,
                                        length: rad1.length,
                                        power: rad1.power,
                                        price: rad1.price,
                                        label: rad1.label,
                                        count: n1
                                    },
                                    {
                                        type: rad2.type,
                                        height: rad2.height,
                                        length: rad2.length,
                                        power: rad2.power,
                                        price: rad2.price,
                                        label: rad2.label,
                                        count: n2
                                    }
                                ],
                                totalCount: totalCount,
                                totalPower: totalPower,
                                totalCost: rad1.price * n1 + rad2.price * n2,
                                powerReserve: Math.round((totalPower / Q_required - 1) * 100)
                            };
                        }
                    }
                }
            }
        }
    }

    return bestResult;
}

/**
 * Подбор тремя типами (упрощённый жадный алгоритм).
 */
function tryThreeTypes(catalog, Q_required, targetN, maxN, minPower, maxPower) {
    let bestResult = null;
    let bestDeviation = Infinity;

    // Берём топ-6 по мощности для ограничения перебора
    const topCatalog = catalog.slice(0, Math.min(6, catalog.length));

    for (let i = 0; i < topCatalog.length; i++) {
        const rad1 = topCatalog[i];

        for (let j = i + 1; j < topCatalog.length; j++) {
            const rad2 = topCatalog[j];

            for (let k = j + 1; k < topCatalog.length; k++) {
                const rad3 = topCatalog[k];

                // Жадный подбор: сначала самые мощные
                const rads = [rad1, rad2, rad3].sort((a, b) => b.power - a.power);

                // Пробуем несколько вариантов распределения
                for (let n1 = 1; n1 <= Math.min(maxN / 2, 500); n1 += Math.max(1, Math.floor(maxN / 100))) {
                    const remaining1 = Q_required - rads[0].power * n1;
                    if (remaining1 <= 0) continue;

                    const n2Ideal = Math.round(remaining1 / rads[1].power / 2);

                    for (let n2 = Math.max(1, n2Ideal - 5); n2 <= n2Ideal + 5; n2++) {
                        const remaining2 = remaining1 - rads[1].power * n2;
                        if (remaining2 <= 0) continue;

                        const n3 = Math.round(remaining2 / rads[2].power);
                        if (n3 <= 0) continue;

                        const totalCount = n1 + n2 + n3;
                        if (totalCount > maxN) continue;

                        const totalPower = rads[0].power * n1 + rads[1].power * n2 + rads[2].power * n3;

                        if (totalPower >= minPower && totalPower <= maxPower) {
                            const deviation = Math.abs(totalPower - Q_required);
                            const countPenalty = Math.abs(totalCount - targetN) * 10;
                            const score = deviation + countPenalty;

                            if (score < bestDeviation) {
                                bestDeviation = score;
                                bestResult = {
                                    success: true,
                                    radiators: [
                                        { ...rads[0], count: n1 },
                                        { ...rads[1], count: n2 },
                                        { ...rads[2], count: n3 }
                                    ].map(r => ({
                                        type: r.type,
                                        height: r.height,
                                        length: r.length,
                                        power: r.power,
                                        price: r.price,
                                        label: r.label,
                                        count: r.count
                                    })),
                                    totalCount: totalCount,
                                    totalPower: totalPower,
                                    totalCost: rads[0].price * n1 + rads[1].price * n2 + rads[2].price * n3,
                                    powerReserve: Math.round((totalPower / Q_required - 1) * 100)
                                };
                            }
                        }
                    }
                }
            }
        }
    }

    return bestResult;
}

// ============================================================================
// ФУНКЦИЯ ПОДБОРА РАДИАТОРОВ ДЛЯ СЕКЦИИ (НОВАЯ ВЕРСИЯ)
// ============================================================================

/**
 * Новая версия функции подбора радиаторов для секции.
 * Для tender-режима использует многотиповый подбор.
 *
 * @param {number} Q_section - Теплопотери секции (без KQ_CALIBRATION), Вт
 * @param {number} flatsTotal - Количество квартир в секции
 * @param {number} deltaT - Температурный напор, K
 * @returns {object} - Результат подбора
 */
function calculateSectionRadiatorsTender(Q_section, flatsTotal, deltaT) {
    const flats = Math.max(1, Math.floor(flatsTotal) || 1);
    const mode = 'tender';
    const modeConfig = SELECTION_MODES[mode];

    // =========================================================================
    // ВАЖНО: Для tender-режима используем Q_section БЕЗ калибровки (KQ_CALIBRATION)
    // Это обеспечивает Q_fact в диапазоне 100-120% от исходной нагрузки
    // =========================================================================
    const Q_required = Q_section;  // Без калибровки!
    const Q_per_flat = Q_required / flats;

    // Получаем каталог (только пул стадии Р)
    const catalog = getFilteredCatalogByMode(mode, deltaT, false);

    // Базовое количество радиаторов на квартиру
    const baseCount = getBaseRadiatorCountForFlat(Q_per_flat);

    console.log(`[Tender] Секция: ${flats} квартир, Q_required=${Math.round(Q_required)} Вт (без калибровки), baseCount=${baseCount}`);

    // =========================================================================
    // ШАГ 1: Пробуем многотиповый подбор
    // =========================================================================
    const multiResult = findMultiTypeRadiatorsForTender(
        catalog,
        Q_required,
        flats,
        baseCount
    );

    if (multiResult.success) {
        // Многотиповый подбор успешен
        console.log(`[Tender] Многотиповый подбор: ${multiResult.radiators.length} типов, ${multiResult.totalCount} шт`);

        // Формируем массив устройств для всей секции
        const devices = [];
        let deviceIndex = 1;

        for (const radType of multiResult.radiators) {
            for (let i = 0; i < radType.count; i++) {
                devices.push({
                    success: true,
                    type: radType.type,
                    height: radType.height,
                    lengthMM: radType.length,
                    lengthM: radType.length / 1000,
                    actualPowerW: radType.power,
                    power: radType.power,           // Для совместимости со статистикой
                    totalPower: radType.power,     // Для совместимости со статистикой
                    requiredPowerW: Q_required / multiResult.totalCount,
                    powerReserve: multiResult.powerReserve,  // Запас мощности
                    price: radType.price,
                    label: radType.label,
                    fullLabel: radType.label,
                    isFallbackType: false,
                    count: 1,                       // Для совместимости
                    splitCount: 1,                  // Для совместимости
                    index: deviceIndex++
                });
            }
        }

        // Формируем описание радиаторов
        const radiatorInfoLabels = multiResult.radiators
            .map(r => `${r.label} (${r.count} шт)`)
            .join(', ');

        return {
            success: true,
            Q_required_raw: Q_section,
            Q_required: Q_required,
            KQ_CALIBRATION: 1,
            Q_per_flat: Math.round(Q_per_flat),
            Q_per_radiator: Math.round(Q_required / multiResult.totalCount),
            radiatorsCount: multiResult.totalCount,
            radiatorsPerFlat: Math.round(multiResult.totalCount / flats * 10) / 10,
            flatsTotal: flats,
            // Для многотипового подбора — массив конфигураций
            radiatorConfigs: multiResult.radiators,
            // Для обратной совместимости — первый тип как основной
            radiatorConfig: {
                type: multiResult.radiators[0].type,
                height: multiResult.radiators[0].height,
                length: multiResult.radiators[0].length,
                power: multiResult.radiators[0].power,
                price: multiResult.radiators[0].price,
                label: multiResult.radiators[0].label,
                isFallbackType: false
            },
            Q_fact_total: multiResult.totalPower,
            totalCost: multiResult.totalCost,
            powerReserve: multiResult.powerReserve,
            devices,
            summary: {
                totalDevices: multiResult.totalCount,
                totalPowerW: multiResult.totalPower,
                totalPowerKW: multiResult.totalPower / 1000,
                totalCost: multiResult.totalCost,
                radiatorInfo: radiatorInfoLabels,
                usedFallback: false,
                isMultiType: true,
                typesCount: multiResult.radiators.length
            },
            mode,
            modeName: modeConfig.name,
            isMultiType: true
        };
    }

    // =========================================================================
    // ШАГ 2: Fallback — однотиповый подбор (старая логика)
    // =========================================================================
    console.log(`[Tender] Многотиповый подбор не удался, используем однотиповый`);

    const flatResult = selectRadiatorsForFlat(Q_per_flat, deltaT, mode);

    if (!flatResult.success) {
        return {
            success: false,
            error: flatResult.error || 'Не удалось подобрать радиаторы',
            Q_required_raw: Q_section,
            Q_required: Q_required,
            mode
        };
    }

    // Формируем массив устройств для всей секции (однотиповый)
    const devices = [];
    const radInfo = flatResult.radiators[0];
    const radsPerFlat = flatResult.count;
    const totalRads = radsPerFlat * flats;

    for (let i = 0; i < totalRads; i++) {
        devices.push({
            success: true,
            type: radInfo.type,
            height: radInfo.height,
            lengthMM: radInfo.length,
            lengthM: radInfo.length / 1000,
            actualPowerW: radInfo.power,
            power: radInfo.power,           // Для совместимости со статистикой
            totalPower: radInfo.power,     // Для совместимости со статистикой
            requiredPowerW: Q_per_flat / radsPerFlat,
            powerReserve: flatResult.powerReserve,  // Запас мощности
            price: radInfo.price,
            label: radInfo.label,
            fullLabel: radInfo.label,
            isFallbackType: flatResult.usedFallback,
            count: 1,                       // Для совместимости
            splitCount: 1,                  // Для совместимости
            index: i + 1
        });
    }

    const totalPower = radInfo.power * totalRads;
    const totalCost = radInfo.price * totalRads;

    return {
        success: true,
        Q_required_raw: Q_section,
        Q_required: Q_required,
        KQ_CALIBRATION: 1,
        Q_per_flat: Math.round(Q_per_flat),
        Q_per_radiator: Math.round(Q_per_flat / radsPerFlat),
        radiatorsCount: totalRads,
        radiatorsPerFlat: radsPerFlat,
        flatsTotal: flats,
        radiatorConfig: {
            type: radInfo.type,
            height: radInfo.height,
            length: radInfo.length,
            power: radInfo.power,
            price: radInfo.price,
            label: radInfo.label,
            isFallbackType: flatResult.usedFallback
        },
        Q_fact_total: totalPower,
        totalCost,
        powerReserve: flatResult.powerReserve,
        devices,
        summary: {
            totalDevices: totalRads,
            totalPowerW: totalPower,
            totalPowerKW: totalPower / 1000,
            totalCost,
            radiatorInfo: radInfo.label,
            usedFallback: flatResult.usedFallback,
            isMultiType: false
        },
        mode,
        modeName: modeConfig.name,
        isMultiType: false
    };
}

// ============================================================================
// ОТЧЁТ СРАВНЕНИЯ С Р-СТАДИЕЙ
// ============================================================================

/**
 * Формирует отчёт сравнения результатов расчёта с эталоном Р-стадии.
 *
 * @param {object} calcResults - Результаты расчёта по секциям
 * @param {string} korpusId - Идентификатор корпуса для получения эталона
 * @returns {object} - Отчёт сравнения
 */
function compareWithRStage(calcResults, korpusId = 'default') {
    const reference = getRStageReference(korpusId);

    // Собираем агрегированные данные по расчёту
    let Q_calc = 0;
    let N_calc = 0;
    let C_calc = 0;
    const sectionDetails = [];

    if (calcResults.sections) {
        calcResults.sections.forEach(section => {
            if (section.radiators && section.radiators.success) {
                const rad = section.radiators;
                const sectionQ = rad.Q_fact_total || 0;
                const sectionN = rad.radiatorsCount || 0;
                const sectionC = rad.totalCost || calculateSectionCost(rad);

                Q_calc += sectionQ;
                N_calc += sectionN;
                C_calc += sectionC;

                sectionDetails.push({
                    name: section.name,
                    Q: sectionQ,
                    N: sectionN,
                    C: sectionC,
                    config: rad.radiatorConfig
                });
            }
        });
    }

    // Вычисляем отклонения
    const Q_R = reference.Q_R || Q_calc;  // Если эталон не задан, используем расчёт
    const N_R = reference.N_R || N_calc;
    const C_R = reference.C_R || C_calc;

    const ratioQ = Q_R > 0 ? Q_calc / Q_R : 1;
    const ratioN = N_R > 0 ? N_calc / N_R : 1;
    const ratioC = C_R > 0 ? C_calc / C_R : 1;

    const deviationQ = Math.round((ratioQ - 1) * 100);
    const deviationN = Math.round((ratioN - 1) * 100);
    const deviationC = Math.round((ratioC - 1) * 100);

    const report = {
        korpusId,
        referenceDescription: reference.description,

        // Расчётные значения
        calculated: {
            Q: Math.round(Q_calc),
            N: N_calc,
            C: Math.round(C_calc)
        },

        // Эталонные значения Р-стадии
        reference: {
            Q: Q_R,
            N: N_R,
            C: C_R
        },

        // Соотношения
        ratios: {
            Q_calc_to_Q_R: Math.round(ratioQ * 100) / 100,
            N_calc_to_N_R: Math.round(ratioN * 100) / 100,
            C_calc_to_C_R: Math.round(ratioC * 100) / 100
        },

        // Отклонения в процентах
        deviations: {
            Q_percent: deviationQ,
            N_percent: deviationN,
            C_percent: deviationC
        },

        // Оценка результата
        assessment: {
            costWithinTarget: Math.abs(deviationC) <= 15,
            powerWithinTarget: Math.abs(deviationQ) <= 10,
            message: getAssessmentMessage(deviationQ, deviationC)
        },

        // Детализация по секциям
        sectionDetails
    };

    console.log(`[Р-стадия] Сравнение для ${korpusId}:`);
    console.log(`  Q: ${Q_calc} / ${Q_R} = ${ratioQ.toFixed(2)} (${deviationQ > 0 ? '+' : ''}${deviationQ}%)`);
    console.log(`  N: ${N_calc} / ${N_R} = ${ratioN.toFixed(2)} (${deviationN > 0 ? '+' : ''}${deviationN}%)`);
    console.log(`  C: ${C_calc} / ${C_R} = ${ratioC.toFixed(2)} (${deviationC > 0 ? '+' : ''}${deviationC}%)`);

    return report;
}

/**
 * Вычисляет стоимость радиаторов секции по каталожным ценам
 */
function calculateSectionCost(sectionRadiators) {
    if (!sectionRadiators || !sectionRadiators.devices) return 0;

    let totalCost = 0;
    sectionRadiators.devices.forEach(device => {
        // Ищем цену в каталоге
        const catalogItem = RADIATOR_CATALOG.find(r =>
            r.type === device.type &&
            r.height === device.height &&
            r.length === device.lengthMM
        );
        if (catalogItem) {
            totalCost += catalogItem.price;
        }
    });
    return totalCost;
}

/**
 * Формирует текстовое сообщение оценки результата
 */
function getAssessmentMessage(deviationQ, deviationC) {
    const messages = [];

    if (Math.abs(deviationC) <= 10) {
        messages.push('✓ Стоимость в пределах 10% от Р-стадии');
    } else if (Math.abs(deviationC) <= 15) {
        messages.push('✓ Стоимость в пределах 15% от Р-стадии');
    } else if (deviationC < -15) {
        messages.push(`⚠ Стоимость ниже Р-стадии на ${Math.abs(deviationC)}% — возможно, недостаточно приборов`);
    } else {
        messages.push(`⚠ Стоимость выше Р-стадии на ${deviationC}%`);
    }

    if (Math.abs(deviationQ) <= 5) {
        messages.push('✓ Мощность близка к Р-стадии');
    } else if (deviationQ > 0) {
        messages.push(`ℹ Мощность выше Р-стадии на ${deviationQ}% (запас)`);
    } else {
        messages.push(`⚠ Мощность ниже Р-стадии на ${Math.abs(deviationQ)}%`);
    }

    return messages.join('\n');
}

// ============================================================================
// ПОЛНЫЙ РАСЧЁТ ПО КОРПУСУ С TENDER-РЕЖИМОМ
// ============================================================================

/**
 * Выполняет полный расчёт по корпусу с использованием tender-режима
 * и формирует отчёт сравнения с Р-стадией.
 *
 * @param {object} buildingData - Данные корпуса (секции, площади, температуры)
 * @param {string} korpusId - Идентификатор корпуса для сравнения с Р-стадией
 * @returns {object} - Полный результат расчёта с отчётом
 */
function calculateBuildingTender(buildingData, korpusId = 'default') {
    const {
        sections,
        envelopeAreas,
        temperatures = { inside: 20, outside: -28, supply: 80, return: 60 }
    } = buildingData;

    // Расчёт ΔT для радиаторов
    const deltaT = calculateDeltaT(temperatures.supply, temperatures.return, temperatures.inside);

    // Расчёт теплопотерь по ограждениям
    const envelopeDeltaT = calculateEnvelopeDeltaT(temperatures.inside, temperatures.outside);
    const envelopeResult = calculateTotalEnvelopeHeatLoss(envelopeAreas, U_VALUES, envelopeDeltaT, RESERVE_FACTOR);

    // Распределение по секциям
    const sectionHeatLoss = distributeHeatLossBySections(
        envelopeResult.Q_total_rounded,
        sections,
        envelopeResult.heatLoss
    );

    // Подбор радиаторов для каждой секции в режиме tender
    const sectionsWithRadiators = sectionHeatLoss.map(section => {
        const radiators = calculateSectionRadiatorsTender(
            section.Q_total_rounded,
            section.apartments,
            deltaT
        );

        return {
            ...section,
            radiators
        };
    });

    // Агрегация результатов
    let totalDevices = 0;
    let totalPowerW = 0;
    let totalCost = 0;

    sectionsWithRadiators.forEach(section => {
        if (section.radiators && section.radiators.success) {
            totalDevices += section.radiators.radiatorsCount;
            totalPowerW += section.radiators.Q_fact_total;
            totalCost += section.radiators.totalCost || 0;
        }
    });

    const results = {
        envelope: envelopeResult,
        sections: sectionsWithRadiators,
        totalDevices,
        totalPowerW,
        totalPowerKW: totalPowerW / 1000,
        totalCost,
        temperatures,
        deltaT,
        mode: 'tender'
    };

    // Сравнение с Р-стадией
    const comparison = compareWithRStage(results, korpusId);

    return {
        ...results,
        rStageComparison: comparison
    };
}

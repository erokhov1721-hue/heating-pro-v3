// Тест валидации типоразмеров против каталога PRADO
const fs = require('fs');
const code = fs.readFileSync('heating-calc.js', 'utf8');
eval(code);

console.log('=== ТЕСТ ВАЛИДАЦИИ ТИПОРАЗМЕРОВ ===\n');

// Тест 1: Проверка реальных размеров из каталога
console.log('1. Проверка реальных размеров PRADO:');
const validSizes = [
    { type: 22, height: 500, length: 1600 },
    { type: 22, height: 600, length: 900 },
    { type: 33, height: 500, length: 1200 },
    { type: 22, height: 300, length: 1000 }
];
validSizes.forEach(s => {
    const ok = isValidCatalogSize(s.type, s.height, s.length);
    console.log(`   ${s.type}-${s.height}-${s.length}: ${ok ? '✓ OK' : '✗ FAIL'}`);
});

// Тест 2: Проверка фантомных размеров (НЕ должны пройти)
console.log('\n2. Проверка фантомных размеров (должны быть отклонены):');
const phantomSizes = [
    { type: 22, height: 900, length: 1000 },  // Высоты 900 НЕТ в каталоге!
    { type: 22, height: 500, length: 1500 },  // Длина 1500 не существует
    { type: 33, height: 600, length: 2000 },  // Такого размера нет
    { type: 11, height: 500, length: 1000 }   // Типа 11 вообще нет
];
phantomSizes.forEach(s => {
    const ok = isValidCatalogSize(s.type, s.height, s.length);
    console.log(`   ${s.type}-${s.height}-${s.length}: ${ok ? '✗ ОШИБКА (принял фантом!)' : '✓ Отклонён'}`);
});

// Тест 3: Проверка функции validateRadiatorsAgainstCatalog
console.log('\n3. Тест функции validateRadiatorsAgainstCatalog:');
const testRadiators = [
    { type: 22, height: 500, lengthMM: 1600, count: 50, price: 14800, power: 2160, totalCost: 740000 },  // Реальный
    { type: 22, height: 900, lengthMM: 1000, count: 35, price: 10000, power: 1500, totalCost: 350000 }, // Фантом!
    { type: 33, height: 500, lengthMM: 1400, count: 40, price: 18200, power: 2590, totalCost: 728000 }  // Реальный
];
console.log('   Входных позиций: ' + testRadiators.length);
const validated = validateRadiatorsAgainstCatalog(testRadiators);
console.log('   После валидации: ' + validated.length);
console.log('   Ожидалось: 2 (фантом 22-900-1000 должен быть отфильтрован)');

// Тест 4: Проверка выборки getOptimizationRadiators
console.log('\n4. Тест getOptimizationRadiators (только каталог PRADO):');
const candidates = getOptimizationRadiators(45);
console.log('   Всего кандидатов для оптимизации: ' + candidates.length);
console.log('   Примеры выбранных позиций:');
candidates.slice(0, 5).forEach(r => {
    console.log(`      ${r.manufacturer} ${r.type}-${r.height}-${r.lengthMM}, Q=${r.power}Вт, Цена=${r.price}₽`);
});

// Проверка что нет высоты 900
const has900 = candidates.some(r => r.height === 900);
console.log('\n   Есть ли H=900 в кандидатах? ' + (has900 ? '✗ ОШИБКА!' : '✓ НЕТ (правильно)'));

// Тест 5: Вывод всех уникальных типоразмеров в кандидатах
console.log('\n5. Все типоразмеры в кандидатах для оптимизации:');
candidates.forEach(r => {
    console.log(`   ${r.manufacturer} ${r.type}-${r.height}-${r.lengthMM}`);
});

console.log('\n=== ТЕСТЫ ЗАВЕРШЕНЫ ===');

/**
 * ============================================================================
 * MAIN.JS - Главный модуль приложения
 * ============================================================================
 *
 * Структура:
 * - Store: управление состоянием и localStorage
 * - UI: все манипуляции с DOM
 * - App: инициализация и связывание модулей
 */

// ============================================================================
// МОДУЛЬ: Store — Управление состоянием и localStorage
// ============================================================================
const Store = {
    STORAGE_KEY: 'heating_calc_v3_projects',

    state: {
        projects: [],
        currentProjectId: null,
        sections: [],
        calculationResults: null,
        heatingParams: {
            t_supply: 85,
            t_return: 60,
            t_room: 20,
            radiatorType: 22,
            radiatorHeight: 500,
            radiatorLength: 'auto'  // 'auto' или конкретная длина в мм
        },
        climateParams: {
            t_outside: -26,
            t_inside: 20,
            h1: 3.3,
            hn: 2.8
        },
        // Общие площади ограждающих конструкций (на весь проект)
        envelopeAreas: {
            facade: 0,
            pvc: 0,
            curtain: 0,
            roofMain: 0,
            roofSuper: 0,
            vents: 0
        }
    },

    // Загрузка из localStorage
    load() {
        try {
            const stored = localStorage.getItem(this.STORAGE_KEY);
            if (stored) {
                this.state.projects = JSON.parse(stored);
                console.log('[Store] Загружено проектов из localStorage:', this.state.projects.length);
            }
        } catch (e) {
            console.error('Ошибка загрузки:', e);
            this.state.projects = [];
        }
    },

    // Сохранение в localStorage
    save() {
        try {
            localStorage.setItem(this.STORAGE_KEY, JSON.stringify(this.state.projects));
        } catch (e) {
            console.error('Ошибка сохранения:', e);
        }
    },

    // Создание проекта
    createProject(name) {
        const project = {
            id: Date.now().toString(),
            name: name || 'Новый проект',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            sections: [],
            heatingParams: { ...this.state.heatingParams },
            climateParams: { ...this.state.climateParams },
            envelopeAreas: { ...this.state.envelopeAreas },
            results: null
        };
        this.state.projects.unshift(project);
        this.save();
        return project;
    },

    // Удаление проекта
    deleteProject(id) {
        this.state.projects = this.state.projects.filter(p => p.id !== id);
        this.save();
    },

    // Переименование проекта
    renameProject(id, newName) {
        const project = this.state.projects.find(p => p.id === id);
        if (project) {
            project.name = newName;
            project.updatedAt = new Date().toISOString();
            this.save();
        }
    },

    // Выбор проекта
    selectProject(id) {
        const project = this.state.projects.find(p => p.id === id);
        if (!project) return null;

        console.log('[Store] Выбор проекта:', project.name);

        this.state.currentProjectId = id;
        this.state.sections = project.sections || [];
        this.state.heatingParams = { ...this.state.heatingParams, ...project.heatingParams };
        this.state.climateParams = { ...this.state.climateParams, ...project.climateParams };
        this.state.envelopeAreas = { ...this.state.envelopeAreas, ...project.envelopeAreas };
        this.state.calculationResults = project.results;

        return project;
    },

    // Сохранение текущего проекта
    saveCurrentProject() {
        if (!this.state.currentProjectId) return;

        const project = this.state.projects.find(p => p.id === this.state.currentProjectId);
        if (!project) return;

        project.sections = this.state.sections;
        project.heatingParams = { ...this.state.heatingParams };
        project.climateParams = { ...this.state.climateParams };
        project.envelopeAreas = { ...this.state.envelopeAreas };
        project.results = this.state.calculationResults;
        project.updatedAt = new Date().toISOString();

        this.save();
    },

    // Получение текущего проекта
    getCurrentProject() {
        return this.state.projects.find(p => p.id === this.state.currentProjectId);
    },

    // Добавление секции
    addSection(section) {
        this.state.sections.push(section);
        this.saveCurrentProject();
    },

    // Удаление секции
    removeSection(id) {
        this.state.sections = this.state.sections.filter(s => s.id !== id);
        this.saveCurrentProject();
    },

    // Обновление секции
    updateSection(id, data) {
        const section = this.state.sections.find(s => s.id === id);
        if (section) {
            Object.assign(section, data);
            this.saveCurrentProject();
        }
    }
};


// ============================================================================
// МОДУЛЬ: UI — Все манипуляции с DOM
// ============================================================================
const UI = {
    elements: {},

    init() {
        this.elements = {
            // Сайдбар
            projectsList: document.getElementById('projectsList'),
            newProjectName: document.getElementById('newProjectName'),
            btnCreateProject: document.getElementById('btnCreateProject'),
            currentProjectName: document.getElementById('currentProjectName'),

            // Импорт
            excelFileInput: document.getElementById('excelFileInput'),
            btnImportExcel: document.getElementById('btnImportExcel'),
            fileName: document.getElementById('fileName'),
            importStatus: document.getElementById('importStatus'),

            // Секции
            sectionsContainer: document.getElementById('sectionsContainer'),
            btnAddSection: document.getElementById('btnAddSection'),

            // Кнопки расчета
            btnCalculate: document.getElementById('btnCalculate'),
            btnExport: document.getElementById('btnExport'),
            btnExportSpec: document.getElementById('btnExportSpec'),
            btnPrintSpec: document.getElementById('btnPrintSpec'),

            // Результаты
            heatLossResults: document.getElementById('heatLossResults'),
            radiatorsResults: document.getElementById('radiatorsResults'),
            costOptimizationResults: document.getElementById('costOptimizationResults'),
            specificationContent: document.getElementById('specificationContent'),
            specificationWarnings: document.getElementById('specificationWarnings'),

            // Вкладки
            tabBtns: document.querySelectorAll('.tab-btn'),
            residentialContainer: document.getElementById('residentialContainer'),
            devicesContainer: document.getElementById('devicesContainer'),
            specificationContainer: document.getElementById('specificationContainer'),

            // Параметры
            t_outside: document.getElementById('t_outside'),
            t_inside: document.getElementById('t_inside'),
            h1: document.getElementById('h1'),
            hn: document.getElementById('hn'),
            t_supply: document.getElementById('t_supply'),
            t_return: document.getElementById('t_return'),
            t_room: document.getElementById('t_room'),
            radiatorType: document.getElementById('radiatorType'),
            radiatorHeight: document.getElementById('radiatorHeight'),
            radiatorLength: document.getElementById('radiatorLength'),

            // Площади ограждающих конструкций (общий блок)
            S_facade_total: document.getElementById('S_facade_total'),
            S_pvc_total: document.getElementById('S_pvc_total'),
            S_curtain_total: document.getElementById('S_curtain_total'),
            S_roof_main_total: document.getElementById('S_roof_main_total'),
            S_roof_super_total: document.getElementById('S_roof_super_total'),
            S_vents_total: document.getElementById('S_vents_total'),

            // Отображение расчетных значений
            calculatedDeltaT: document.getElementById('calculatedDeltaT'),
            powerCorrectionFactor: document.getElementById('powerCorrectionFactor'),
            nominalSpecificPower: document.getElementById('nominalSpecificPower'),
            correctedSpecificPower: document.getElementById('correctedSpecificPower'),

            // Быстрый калькулятор
            quickPowerInput: document.getElementById('quickPowerInput'),
            quickCalcResult: document.getElementById('quickCalcResult'),

            // Режим подбора радиатора
            radiatorModeManual: document.getElementById('radiatorModeManual'),
            radiatorModeAuto: document.getElementById('radiatorModeAuto'),
            autoModeInfo: document.getElementById('autoModeInfo'),
            manualRadiatorSelects: document.getElementById('manualRadiatorSelects'),

            // Модальное окно
            renameModal: document.getElementById('renameModal'),
            renameInput: document.getElementById('renameInput'),
            btnRenameCancel: document.getElementById('btnRenameCancel'),
            btnRenameConfirm: document.getElementById('btnRenameConfirm')
        };
    },

    // === Рендеринг списка проектов ===
    renderProjectsList(projects, currentId) {
        const container = this.elements.projectsList;

        if (projects.length === 0) {
            container.innerHTML = `
                <div class="empty-state">
                    <p>Нет проектов</p>
                    <p>Создайте новый проект</p>
                </div>
            `;
            return;
        }

        container.innerHTML = `
            <div class="projects-list-title">Мои проекты</div>
            ${projects.map(p => `
                <div class="project-card ${p.id === currentId ? 'active' : ''}" data-id="${p.id}">
                    <div class="project-card-header">
                        <span class="project-name">${this.escapeHtml(p.name)}</span>
                        <button class="project-menu-btn" data-id="${p.id}">...</button>
                    </div>
                    <div class="project-stats">${p.sections?.length || 0} секций</div>
                    <div class="project-dates">Изменен: ${new Date(p.updatedAt).toLocaleDateString('ru-RU')}</div>
                    <div class="project-menu" id="menu-${p.id}">
                        <button data-action="rename" data-id="${p.id}">Переименовать</button>
                        <button data-action="duplicate" data-id="${p.id}">Дублировать</button>
                        <button class="danger" data-action="delete" data-id="${p.id}">Удалить</button>
                    </div>
                </div>
            `).join('')}
        `;
    },

    // === Рендеринг секций с площадями ограждающих конструкций ===
    renderSections(sections) {
        const container = this.elements.sectionsContainer;

        if (sections.length === 0) {
            container.innerHTML = `
                <div class="placeholder-block">
                    <p class="placeholder-text">Секции не загружены</p>
                    <p class="note">Загрузите файл Excel или добавьте секцию вручную</p>
                </div>
            `;
            return;
        }

        container.innerHTML = sections.map((section, idx) => `
            <details class="accordion accordion-input" ${idx === 0 ? 'open' : ''}>
                <summary class="accordion-header">
                    <span class="accordion-icon"></span>
                    ${this.escapeHtml(section.name)} (${section.floors} эт.)
                </summary>
                <div class="accordion-content" data-section-id="${section.id}">
                    <div class="row">
                        <div class="input-group">
                            <label>Название секции:</label>
                            <input type="text" class="section-input" data-field="name"
                                   value="${this.escapeHtml(section.name)}">
                        </div>
                        <div class="input-group">
                            <label>Количество этажей:</label>
                            <input type="number" class="section-input" data-field="floors"
                                   value="${section.floors}" min="1" max="50">
                        </div>
                        <div class="input-group">
                            <label>Квартир в секции:</label>
                            <input type="number" class="section-input" data-field="flatsTotal"
                                   value="${section.flatsTotal || section.floors * (section.apartmentsPerFloor || 4)}" min="1" max="1000">
                        </div>
                    </div>

                    <div class="btn-row" style="margin-top: 16px; margin-bottom: 0;">
                        <button class="btn-danger btn-remove-section" data-section-id="${section.id}">
                            Удалить секцию
                        </button>
                    </div>
                </div>
            </details>
        `).join('');
    },

    // === Рендеринг результатов теплопотерь ===
    /**
     * Отображение результатов расчёта теплопотерь
     *
     * @param {object} results - Результаты из performCalculation:
     *   - envelopeAreas: площади ограждений
     *   - sections: массив секций с распределёнными теплопотерями
     *   - totals: итоговые теплопотери по элементам
     *   - totalPowerW/KW: общая нагрузка корпуса
     *   - params: параметры расчёта (deltaTEnvelope, deltaTRadiator, uValues, reserveFactor)
     *   - specific: удельные показатели
     */
    renderHeatLossResults(results) {
        if (!results || !results.sections || results.sections.length === 0) {
            this.elements.heatLossResults.innerHTML = `
                <div class="placeholder-block">
                    <p class="note">Нет данных для отображения</p>
                </div>
            `;
            return;
        }

        const params = results.params;
        let html = '';

        // === Блок 1: Сводка по общим площадям ограждений ===
        if (results.envelopeAreas) {
            const areas = results.envelopeAreas;
            const totalArea = areas.total || (areas.facade + areas.pvc + areas.curtain + areas.roofTotal);
            html += `
                <div class="mop-results" style="margin-bottom: 16px;">
                    <div class="mop-info"><strong>Площади ограждающих конструкций корпуса</strong></div>
                    <div class="mop-result-row">
                        <span class="mop-label">Фасад (U = ${params.uValues?.facade || 0.25} Вт/м²·K):</span>
                        <span class="mop-value">${areas.facade.toFixed(1)} м²</span>
                    </div>
                    <div class="mop-result-row">
                        <span class="mop-label">ПВХ-окна (U = ${params.uValues?.pvc || 1.3} Вт/м²·K):</span>
                        <span class="mop-value">${areas.pvc.toFixed(1)} м²</span>
                    </div>
                    <div class="mop-result-row">
                        <span class="mop-label">Витражи (U = ${params.uValues?.curtain || 1.4} Вт/м²·K):</span>
                        <span class="mop-value">${areas.curtain.toFixed(1)} м²</span>
                    </div>
                    <div class="mop-result-row">
                        <span class="mop-label">Кровля (U = ${params.uValues?.roofMain || 0.2} Вт/м²·K):</span>
                        <span class="mop-value">${areas.roofTotal.toFixed(1)} м²</span>
                    </div>
                    <div class="mop-result-row" style="border-top: 1px solid #e0e0e0; padding-top: 8px; margin-top: 8px;">
                        <span class="mop-label"><strong>Всего ограждений:</strong></span>
                        <span class="mop-value"><strong>${totalArea.toFixed(1)} м²</strong></span>
                    </div>
                </div>
            `;
        }

        // === Блок 2: Таблица распределения Q по секциям ===
        html += `
            <table class="results-table">
                <thead>
                    <tr>
                        <th>Секция</th>
                        <th class="qty-col">Доля</th>
                        <th class="qty-col">Q фасад</th>
                        <th class="qty-col">Q окна</th>
                        <th class="qty-col">Q витраж</th>
                        <th class="qty-col">Q кровля</th>
                        <th class="qty-col">Q секции</th>
                    </tr>
                </thead>
                <tbody>
                    ${results.sections.map(s => `
                        <tr>
                            <td>
                                <strong>${this.escapeHtml(s.name)}</strong><br>
                                <small>${s.floors} эт., ${s.apartments} кв.</small>
                            </td>
                            <td class="qty-col">${s.ratio}%</td>
                            <td class="qty-col">${(s.heatLoss.Q_facade || 0).toLocaleString()} Вт</td>
                            <td class="qty-col">${(s.heatLoss.Q_pvc || 0).toLocaleString()} Вт</td>
                            <td class="qty-col">${(s.heatLoss.Q_curtain || 0).toLocaleString()} Вт</td>
                            <td class="qty-col">${(s.heatLoss.Q_roof || 0).toLocaleString()} Вт</td>
                            <td class="qty-col"><strong>${s.Q_total_rounded.toLocaleString()} Вт</strong></td>
                        </tr>
                    `).join('')}
                </tbody>
                <tfoot>
                    <tr class="total-row">
                        <td><strong>ИТОГО по корпусу</strong></td>
                        <td class="qty-col">100%</td>
                        <td class="qty-col">${results.totals.Q_facade.toLocaleString()} Вт</td>
                        <td class="qty-col">${results.totals.Q_pvc.toLocaleString()} Вт</td>
                        <td class="qty-col">${results.totals.Q_curtain.toLocaleString()} Вт</td>
                        <td class="qty-col">${results.totals.Q_roof.toLocaleString()} Вт</td>
                        <td class="qty-col">
                            <strong>${results.totalPowerW.toLocaleString()} Вт</strong><br>
                            <small>(${results.totalPowerKW.toFixed(2)} кВт)</small>
                        </td>
                    </tr>
                </tfoot>
            </table>
        `;

        // === Блок 3: Параметры и формула расчёта ===
        const deltaTEnvelope = params.deltaTEnvelope || (params.t_inside - params.t_outside);
        const reserveFactor = params.reserveFactor || 1.15;
        const specificQ = results.specific?.q_per_m2_envelope || 0;

        html += `
            <div class="mop-results" style="margin-top: 16px;">
                <div class="mop-info">
                    <span class="mop-label"><strong>Формула:</strong> Q = Σ(S<sub>i</sub> × U<sub>i</sub>) × ΔT<sub>огр</sub> × k<sub>запас</sub></span>
                </div>
                <div class="mop-result-row">
                    <span class="mop-label">ΔT<sub>огр</sub> = t<sub>внутр</sub> − t<sub>наруж</sub> (для ограждений):</span>
                    <span class="mop-value">${params.t_inside}°C − (${params.t_outside}°C) = <strong>${deltaTEnvelope} K</strong></span>
                </div>
                <div class="mop-result-row">
                    <span class="mop-label">Коэффициент запаса k:</span>
                    <span class="mop-value">${reserveFactor}</span>
                </div>
                ${specificQ > 0 ? `
                <div class="mop-result-row">
                    <span class="mop-label">Удельные теплопотери (контроль):</span>
                    <span class="mop-value">${specificQ} Вт/м² ограждений</span>
                </div>
                ` : ''}
            </div>

            <div class="note" style="margin-top: 16px; padding: 12px; background: #f5f5f5; border-radius: 6px;">
                <strong>Метод расчёта:</strong> укрупнённая теплотехника по ограждениям.<br>
                Учитываются только трансмиссионные потери через фасад, окна, витражи и кровлю.<br>
                Теплопотери распределены по секциям пропорционально количеству квартир.<br>
                <small style="color: #666;">Без учёта вентиляции и покомнатной детализации.</small>
            </div>
        `;

        this.elements.heatLossResults.innerHTML = html;
    },

    // === Рендеринг подобранных радиаторов ===
    renderRadiatorsResults(results) {
        if (!results || !results.sections || results.sections.length === 0) {
            this.elements.radiatorsResults.innerHTML = `
                <div class="placeholder-block">
                    <p class="note">Нет данных для отображения</p>
                </div>
            `;
            return;
        }

        // Проверяем, есть ли секции с автоподбором по квартирам
        const hasAutoByFlats = results.sections.some(s => s.radiators && s.radiators.autoByFlats);
        const hasAutoMode = results.sections.some(s => s.radiators && s.radiators.autoMode);
        const modeLabel = hasAutoMode
            ? '<span class="auto-badge">АВТО</span>'
            : '';

        // Для режима по квартирам добавляем дополнительные столбцы
        const headerExtra = hasAutoByFlats
            ? '<th class="qty-col">На кв.</th><th class="qty-col">Q/прибор</th>'
            : '';

        let html = `
            <table class="results-table">
                <thead>
                    <tr>
                        <th>Секция</th>
                        <th class="qty-col">Q требуемая</th>
                        <th>Радиаторы${modeLabel}</th>
                        ${headerExtra}
                        <th class="qty-col">Всего шт.</th>
                        <th class="qty-col">Q факт.</th>
                    </tr>
                </thead>
                <tbody>
                    ${results.sections.map(s => {
                        if (!s.radiators || !s.radiators.success) {
                            const colSpan = hasAutoByFlats ? 6 : 4;
                            return `
                                <tr>
                                    <td>${this.escapeHtml(s.name)}</td>
                                    <td class="qty-col">${s.Q_total_rounded.toLocaleString()} Вт</td>
                                    <td colspan="${colSpan}"><em>Ошибка подбора</em></td>
                                </tr>
                            `;
                        }

                        const rad = s.radiators.devices[0];
                        const isAutoByFlats = s.radiators.autoByFlats;
                        const isMultiType = s.radiators.isMultiType;
                        const warning = rad.needsSplit ? `<br><small class="split-badge">🔀 ${rad.warning}</small>` : '';

                        // Формируем описание радиатора
                        let radiatorLabel;
                        let multiTypeDetails = '';

                        if (isMultiType && s.radiators.radiatorConfigs) {
                            // Мульти-типовый подбор — показываем сводку и детализацию
                            const configs = s.radiators.radiatorConfigs;
                            const typesCount = configs.length;
                            const totalCount = s.radiators.summary.totalDevices;

                            // Сводка в основной ячейке
                            const radPerFlat = (totalCount / s.apartments).toFixed(2);
                            radiatorLabel = `<strong>${typesCount} типоразмеров</strong><br><small>Всего ${totalCount} шт. (${radPerFlat} рад/кв.) | Разбиение эталона</small>`;

                            // Детализация по типам — таблица
                            const sortedConfigs = configs.sort((a, b) => b.count - a.count);
                            const detailsRows = sortedConfigs
                                .map(c => {
                                    const totalPower = c.power * c.count;
                                    return `<tr>
                                        <td style="padding:2px 6px;"><strong>${c.type}</strong></td>
                                        <td style="padding:2px 6px;">${c.height}×${c.length}</td>
                                        <td style="padding:2px 6px;text-align:right;">${c.count}</td>
                                        <td style="padding:2px 6px;text-align:right;">${c.power}</td>
                                        <td style="padding:2px 6px;text-align:right;">${totalPower.toLocaleString()}</td>
                                    </tr>`;
                                }).join('');

                            // Итоговая строка
                            const totalPowerSum = s.radiators.summary.totalPowerW;
                            const footerRow = `<tr style="background:#d0e8d0;font-weight:bold;">
                                <td colspan="2" style="padding:4px 6px;">ИТОГО</td>
                                <td style="padding:4px 6px;text-align:right;">${totalCount}</td>
                                <td style="padding:4px 6px;text-align:right;">—</td>
                                <td style="padding:4px 6px;text-align:right;">${totalPowerSum.toLocaleString()}</td>
                            </tr>`;

                            multiTypeDetails = `
                                <tr class="multi-type-details" style="background:#f5f5f5;">
                                    <td colspan="${hasAutoByFlats ? 7 : 5}" style="padding:8px;">
                                        <details>
                                            <summary style="cursor:pointer;font-weight:500;">📋 Состав подобранных радиаторов (${typesCount} типов, ${radPerFlat} рад/кв.)</summary>
                                            <table style="margin-top:8px;font-size:12px;border-collapse:collapse;width:100%;max-width:500px;">
                                                <thead>
                                                    <tr style="background:#e0e0e0;">
                                                        <th style="padding:4px 6px;text-align:left;">Тип</th>
                                                        <th style="padding:4px 6px;text-align:left;">Размер</th>
                                                        <th style="padding:4px 6px;text-align:right;">Кол-во</th>
                                                        <th style="padding:4px 6px;text-align:right;">Q, Вт</th>
                                                        <th style="padding:4px 6px;text-align:right;">Q сумм.</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    ${detailsRows}
                                                </tbody>
                                                <tfoot>
                                                    ${footerRow}
                                                </tfoot>
                                            </table>
                                        </details>
                                    </td>
                                </tr>
                            `;
                        } else if (isAutoByFlats) {
                            radiatorLabel = `<strong>Тип ${rad.type}</strong>, H=${rad.height}, L=${rad.lengthMM} мм<br><small>P≈${rad.actualPowerW} Вт</small>`;
                        } else if (s.radiators.autoMode) {
                            radiatorLabel = `<strong>Тип ${rad.type}</strong>, H=${rad.height}, L=${rad.lengthMM} мм`;
                        } else {
                            // Ручной режим: показываем label, индикатор фиксированной длины и рад/кв.
                            const fixedBadge = rad.isFixedLength ? ' <span style="color: #28a745; font-size: 10px; font-weight: bold;">[фикс.]</span>' : '';
                            const radPerFlat = s.radiators.flatsConstraint?.radiatorsPerFlat || (s.radiators.summary.totalDevices / s.apartments);
                            const radPerFlatFormatted = radPerFlat.toFixed(2);
                            const constrainedBadge = s.radiators.flatsConstraint?.constrainedByFlats
                                ? ' <span style="color: #ff9800; font-size: 10px;" title="Количество увеличено для соблюдения минимума 3.0 рад/кв.">⚠️</span>'
                                : '';
                            radiatorLabel = rad.label + fixedBadge + `<br><small>${radPerFlatFormatted} рад/кв.${constrainedBadge}</small>`;
                        }

                        // Дополнительные колонки для режима по квартирам
                        let extraCols = '';
                        if (hasAutoByFlats) {
                            if (isAutoByFlats) {
                                extraCols = `
                                    <td class="qty-col">${s.radiators.Q_per_flat.toLocaleString()} Вт</td>
                                    <td class="qty-col">${s.radiators.Q_per_radiator.toLocaleString()} Вт</td>
                                `;
                            } else {
                                extraCols = `<td class="qty-col">—</td><td class="qty-col">—</td>`;
                            }
                        }

                        // Расчёт запаса мощности
                        const powerReserve = isMultiType || isAutoByFlats
                            ? s.radiators.powerReserve
                            : rad.powerReserve;

                        return `
                            <tr>
                                <td>
                                    ${this.escapeHtml(s.name)}<br>
                                    <small>${s.apartments} кв.</small>
                                </td>
                                <td class="qty-col">${s.Q_total_rounded.toLocaleString()} Вт</td>
                                <td>${radiatorLabel}${warning}</td>
                                ${extraCols}
                                <td class="qty-col"><strong>${s.radiators.summary.totalDevices}</strong> шт.</td>
                                <td class="qty-col">${s.radiators.summary.totalPowerW.toLocaleString()} Вт<br><small>(+${powerReserve}%)</small></td>
                            </tr>
                            ${multiTypeDetails}
                        `;
                    }).join('')}
                </tbody>
                <tfoot>
                    <tr class="total-row">
                        <td colspan="${hasAutoByFlats ? 5 : 3}"><strong>ИТОГО по корпусу</strong></td>
                        <td class="qty-col"><strong>${results.totalDevices} шт.</strong></td>
                        <td class="qty-col"><strong>${results.totalPowerW.toLocaleString()} Вт</strong></td>
                    </tr>
                </tfoot>
            </table>
        `;

        // Информация об авто-подборе
        // Проверяем, есть ли мульти-типовый подбор
        const hasMultiType = results.sections.some(s => s.radiators?.isMultiType);

        if (hasAutoByFlats || hasMultiType) {
            const multiTypeInfo = hasMultiType
                ? `<strong>Режим "Разбиение эталона":</strong> мощность секции распределена на 2.5–3.0 радиатора/кв. с использованием 10+ типоразмеров Prado Universal. Это обеспечивает реалистичный тендерный вид при сохранении суммарной мощности. Нажмите "📋 Состав подобранных радиаторов" для детализации.`
                : `Мощность секции разделена на <strong>${RADIATORS_PER_FLAT} прибора на квартиру</strong>. Для каждой секции подобран типовой радиатор нормального размера.`;

            html += `
                <div class="auto-mode-info" style="margin-top: 16px; padding: 12px; background: #e8f5e9; border-radius: 6px; border-left: 4px solid #4caf50;">
                    <p style="margin: 0;">${multiTypeInfo}</p>
                </div>
            `;
        } else if (hasAutoMode) {
            html += `
                <div class="auto-mode-info" style="margin-top: 16px;">
                    <p><strong>Автоматический подбор:</strong> для каждой секции выбрана конфигурация с минимальной суммарной длиной радиатора при обеспечении требуемой мощности.</p>
                </div>
            `;
        }

        // Предупреждения о разделении
        if (results.grouped && results.grouped.warnings.length > 0) {
            html += `
                <div class="warnings" style="margin-top: 16px;">
                    <strong>Примечания:</strong>
                    <ul style="margin: 8px 0 0 20px;">
                        ${results.grouped.warnings.map(w => `<li>${w}</li>`).join('')}
                    </ul>
                </div>
            `;
        }

        // Статистика по радиаторам и коэффициенты
        html += this.renderRadiatorStatsSummary(results);

        this.elements.radiatorsResults.innerHTML = html;
    },

    // Рендеринг статистики по радиаторам
    renderRadiatorStatsSummary(results) {
        if (!results || !results.sections) return '';

        // Собираем все радиаторы из секций
        const allRadiators = [];
        for (const section of results.sections) {
            if (section.radiators && section.radiators.devices) {
                allRadiators.push(...section.radiators.devices);
            }
        }

        // Считаем количество квартир
        const totalFlats = results.sections.reduce((sum, s) => sum + (s.apartments || 0), 0);

        // Используем универсальную функцию статистики
        const stats = calculateRadiatorsStats(allRadiators, totalFlats);
        const { totalPowerW: totalPower, totalDevices: totalCount, avgPowerW: avgPower, radiatorsPerFlat } = stats;

        // Расчётные теплопотери
        const Q_required = results.Q_total_rounded || results.totalPowerW || 0;
        const powerReserve = calculateDeltaPercent(Q_required, totalPower);

        // Цвета для индикации качества (целевые 3 рад/кв., коридор 2.5–3.5)
        const powerColor = Math.abs(powerReserve) <= 15 ? '#4caf50' : '#ff9800';
        const TARGET_RADS = 3;
        const deviationFromTarget = Math.abs(radiatorsPerFlat - TARGET_RADS);
        // Зелёный: близко к 3, жёлтый: в коридоре 2.5–3.5, оранжевый: за пределами
        const radsPerFlatColor = deviationFromTarget <= 0.1 ? '#4caf50' :
                                 (radiatorsPerFlat >= 2.5 && radiatorsPerFlat <= 3.5) ? '#8bc34a' : '#ff9800';

        let html = `
            <div class="radiator-stats-summary" style="margin-top: 20px; padding: 16px; background: #f5f5f5; border-radius: 8px;">
                <h4 style="margin: 0 0 12px 0; font-size: 14px; color: #333;">Статистика по радиаторам</h4>
                <div class="stats-grid" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px;">
                    <div class="stat-item">
                        <span class="stat-label" style="font-size: 12px; color: #666;">Суммарная мощность Q<sub>total</sub>:</span>
                        <span class="stat-value" style="font-weight: 600; font-size: 14px;">${totalPower.toLocaleString()} Вт</span>
                    </div>
                    <div class="stat-item">
                        <span class="stat-label" style="font-size: 12px; color: #666;">Количество приборов N:</span>
                        <span class="stat-value" style="font-weight: 600; font-size: 14px;">${totalCount} шт.</span>
                    </div>
                    <div class="stat-item">
                        <span class="stat-label" style="font-size: 12px; color: #666;">Средняя мощность Q<sub>avg</sub>:</span>
                        <span class="stat-value" style="font-weight: 600; font-size: 14px;">${avgPower.toLocaleString()} Вт/прибор</span>
                    </div>
                    <div class="stat-item">
                        <span class="stat-label" style="font-size: 12px; color: #666;">Запас мощности:</span>
                        <span class="stat-value" style="font-weight: 600; font-size: 14px; color: ${powerColor};">${powerReserve >= 0 ? '+' : ''}${powerReserve}%</span>
                    </div>
                    ${totalFlats > 0 ? `
                    <div class="stat-item">
                        <span class="stat-label" style="font-size: 12px; color: #666;">Радиаторов на кв. (цель: 3):</span>
                        <span class="stat-value" style="font-weight: 600; font-size: 14px; color: ${radsPerFlatColor};">${radiatorsPerFlat} шт./кв.</span>
                    </div>
                    ` : ''}
                </div>
            </div>
        `;

        return html;
    },

    // === Рендеринг оптимизации стоимости ===
    renderCostOptimizationResults(results, deltaT) {
        const container = this.elements.costOptimizationResults;
        if (!container) return;

        // === ДИНАМИЧЕСКИЕ ДАННЫЕ ИЗ ТЕКУЩЕГО РАСЧЁТА ===
        // Вместо жёстких констант используем данные из results
        const Q_required = results.Q_total_rounded || results.totalPowerW || 0;
        const totalFlats = results.sections?.reduce((sum, s) => sum + (s.apartments || 0), 0) || 1;

        // Текущий подбор (из results) - это и есть "Подбор П"
        const CURRENT_SELECTION = {
            devices: results.totalDevices || 0,
            powerW: results.totalPowerW || 0,
            cost: results.totalCost || 0,
            label: 'Текущий подбор'
        };

        // Референс стадии Р (если есть в проекте, иначе null)
        // Можно задать через Store.getCurrentProject().stageR
        const projectStageR = Store.getCurrentProject()?.stageR || null;
        const STAGE_R = projectStageR ? {
            devices: projectStageR.devices,
            powerW: projectStageR.powerW,
            cost: projectStageR.cost,
            label: 'Стадия Р (эталон)'
        } : null;

        if (!results || !results.sections || results.sections.length === 0) {
            container.innerHTML = `
                <div class="placeholder-block">
                    <p class="note">Нет данных для оптимизации</p>
                </div>
            `;
            return;
        }

        // Вызываем функцию оптимизации
        const optimization = calculateCostOptimizedRadiators(results, deltaT);

        if (!optimization.success) {
            container.innerHTML = `
                <div class="placeholder-block">
                    <p class="note">${optimization.error || 'Не удалось выполнить оптимизацию'}</p>
                </div>
            `;
            return;
        }

        const { alternative } = optimization;

        // === ВАЛИДАЦИЯ ТИПОРАЗМЕРОВ ПРОТИВ КАТАЛОГА PRADO ===
        // Фильтруем только существующие типоразмеры, логируем фантомные
        console.log('[Оптимизация UI] Проверка типоразмеров перед выводом...');
        const validatedRadiators = validateRadiatorsAgainstCatalog(alternative.radiators);

        // Если есть расхождения - пересчитываем итоги
        if (validatedRadiators.length !== alternative.radiators.length) {
            const phantomCount = alternative.radiators.length - validatedRadiators.length;
            console.error(`[Оптимизация UI] ВНИМАНИЕ: Отфильтровано ${phantomCount} фантомных типоразмеров!`);
            console.error('[Оптимизация UI] Фантомные размеры НЕ будут отображены в таблице.');
            // Пересчитываем итоги только по валидным радиаторам
            alternative.radiators = validatedRadiators;
            alternative.totalDevices = validatedRadiators.reduce((sum, r) => sum + r.count, 0);
            alternative.totalPowerW = validatedRadiators.reduce((sum, r) => sum + r.power * r.count, 0);
            alternative.totalCost = validatedRadiators.reduce((sum, r) => sum + r.totalCost, 0);
        } else {
            console.log(`[Оптимизация UI] Все ${validatedRadiators.length} типоразмеров присутствуют в каталоге PRADO ✓`);
        }

        // Форматирование чисел
        const formatCurrency = (num) => num.toLocaleString('ru-RU') + ' ₽';
        const formatPower = (num) => num.toLocaleString('ru-RU') + ' Вт';
        const formatPercent = (num) => (num >= 0 ? '+' : '') + num.toFixed(1) + '%';

        // === РАСЧЁТ УНИВЕРСАЛЬНЫХ ПОКАЗАТЕЛЕЙ ===
        // Используем динамические данные, а не жёсткие константы

        // Запас мощности относительно расчётных теплопотерь
        const currentPowerReserve = calculateDeltaPercent(Q_required, CURRENT_SELECTION.powerW);
        const altPowerReserve = calculateDeltaPercent(Q_required, alternative.totalPowerW);

        // Радиаторы на квартиру
        const currentRadsPerFlat = CURRENT_SELECTION.devices / totalFlats;
        const altRadsPerFlat = alternative.totalDevices / totalFlats;

        // Валидация качества подбора
        const currentQuality = validateSelectionQuality(
            CURRENT_SELECTION.devices, CURRENT_SELECTION.powerW, totalFlats, Q_required
        );
        const altQuality = validateSelectionQuality(
            alternative.totalDevices, alternative.totalPowerW, totalFlats, Q_required
        );

        // Экономия (альтернатива vs текущий)
        const savingRub = CURRENT_SELECTION.cost - alternative.totalCost;
        const savingPercent = CURRENT_SELECTION.cost > 0 ? (savingRub / CURRENT_SELECTION.cost) * 100 : 0;

        // Определяем статус оптимизации по универсальным критериям
        // Целевые 3 радиатора/кв., коридор 2.5–3.5
        const isGoodPower = Math.abs(altPowerReserve) <= 15;
        const TARGET_RADS = 3;
        const isInCorridor = altRadsPerFlat >= 2.5 && altRadsPerFlat <= 3.5;
        const isOptimalCount = Math.abs(altRadsPerFlat - TARGET_RADS) <= 0.1;
        const isGoodCount = isInCorridor;

        let html = `
            <div class="cost-optimization-comparison">
                <h4 style="margin-bottom: 12px; font-size: 14px; color: #333;">Сравнение вариантов подбора</h4>

                <!-- Универсальные метрики качества -->
                <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; margin-bottom: 16px; padding: 12px; background: #f5f5f5; border-radius: 8px;">
                    <div>
                        <div style="font-size: 11px; color: #666;">Расчётные теплопотери:</div>
                        <div style="font-size: 14px; font-weight: 600;">${formatPower(Q_required)}</div>
                    </div>
                    <div>
                        <div style="font-size: 11px; color: #666;">Квартир в здании:</div>
                        <div style="font-size: 14px; font-weight: 600;">${totalFlats} кв.</div>
                    </div>
                    <div>
                        <div style="font-size: 11px; color: #666;">Цель: радиаторов/кв.:</div>
                        <div style="font-size: 14px; font-weight: 600;">3 шт. <small style="color: #888;">(±0.5)</small></div>
                    </div>
                    <div>
                        <div style="font-size: 11px; color: #666;">Норма: запас мощности:</div>
                        <div style="font-size: 14px; font-weight: 600;">0–15%</div>
                    </div>
                </div>

                <table class="results-table">
                    <thead>
                        <tr>
                            <th>Сценарий</th>
                            <th class="qty-col">Кол-во</th>
                            <th class="qty-col">Рад./кв.</th>
                            <th class="qty-col">Q факт.</th>
                            <th class="qty-col">Запас Q</th>
                            <th class="qty-col">Стоимость</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${STAGE_R ? `
                        <tr style="background: #e3f2fd;">
                            <td><strong>${STAGE_R.label}</strong></td>
                            <td class="qty-col">${STAGE_R.devices} шт.</td>
                            <td class="qty-col">${(STAGE_R.devices / totalFlats).toFixed(1)}</td>
                            <td class="qty-col">${formatPower(STAGE_R.powerW)}</td>
                            <td class="qty-col">${formatPercent(calculateDeltaPercent(Q_required, STAGE_R.powerW))}</td>
                            <td class="qty-col" style="color: #1976d2;">${formatCurrency(STAGE_R.cost)}</td>
                        </tr>
                        ` : ''}
                        <tr style="background: #fff3e0;">
                            <td><strong>${CURRENT_SELECTION.label}</strong></td>
                            <td class="qty-col">${CURRENT_SELECTION.devices} шт.</td>
                            <td class="qty-col" style="color: ${currentRadsPerFlat >= 2 && currentRadsPerFlat <= 4 ? '#4caf50' : '#ff9800'};">${currentRadsPerFlat.toFixed(1)}</td>
                            <td class="qty-col">${formatPower(CURRENT_SELECTION.powerW)}</td>
                            <td class="qty-col" style="color: ${Math.abs(currentPowerReserve) <= 15 ? '#4caf50' : '#ff9800'};">${formatPercent(currentPowerReserve)}</td>
                            <td class="qty-col">${CURRENT_SELECTION.cost > 0 ? formatCurrency(CURRENT_SELECTION.cost) : '—'}</td>
                        </tr>
                        <tr style="background: #e8f5e9;">
                            <td>
                                <strong>Альтернативный</strong><br>
                                <small style="color: #666;">${alternative.radiators.length} типоразмера</small>
                            </td>
                            <td class="qty-col"><strong>${alternative.totalDevices} шт.</strong></td>
                            <td class="qty-col" style="color: ${isGoodCount ? '#4caf50' : '#ff9800'}; font-weight: 600;">${altRadsPerFlat.toFixed(1)}</td>
                            <td class="qty-col"><strong>${formatPower(alternative.totalPowerW)}</strong></td>
                            <td class="qty-col" style="color: ${isGoodPower ? '#4caf50' : '#ff9800'}; font-weight: 600;">${formatPercent(altPowerReserve)}</td>
                            <td class="qty-col" style="color: #2e7d32; font-weight: 700;">${formatCurrency(alternative.totalCost)}</td>
                        </tr>
                    </tbody>
                </table>

                <!-- Проблемы качества (если есть) -->
                ${!altQuality.isValid ? `
                <div style="margin-top: 12px; padding: 10px; background: #fff3e0; border-radius: 6px; border-left: 3px solid #ff9800;">
                    <div style="font-size: 12px; color: #e65100; font-weight: 600;">Замечания к альтернативному варианту:</div>
                    <ul style="margin: 4px 0 0 16px; padding: 0; font-size: 12px; color: #666;">
                        ${altQuality.issues.map(issue => `<li>${issue}</li>`).join('')}
                    </ul>
                </div>
                ` : ''}
            </div>
        `;

        // === ДЕТАЛИЗАЦИЯ АЛЬТЕРНАТИВНОГО ВАРИАНТА ===
        if (alternative.radiators && alternative.radiators.length > 0) {
            // Генерируем строки таблицы с дополнительной проверкой каждого типоразмера
            const tableRows = alternative.radiators.map(rad => {
                // Извлекаем значения строго из полей объекта (те же, что в RADIATOR_CATALOG)
                const type = rad.type;
                const height = rad.height;
                const length = rad.lengthMM;  // В каталоге это r.length, в оптимизации - lengthMM

                // Дополнительная проверка: существует ли этот типоразмер в каталоге?
                if (!isValidCatalogSize(type, height, length, 'Prado')) {
                    console.error(`[Оптимизация UI] ФАНТОМ при рендеринге: Тип ${type}, H=${height}, L=${length} - НЕ существует в каталоге PRADO!`);
                    return ''; // Пропускаем этот радиатор
                }

                // Формат как в каталоге PRADO: "22-500-1600"
                const catalogCode = `${type}-${height}-${length}`;

                return `
                <tr>
                    <td>
                        <strong>Prado ${catalogCode}</strong><br>
                        <small style="color: #666;">Тип ${type}, H=${height}, L=${length}</small>
                    </td>
                    <td class="qty-col">${formatPower(rad.power)}</td>
                    <td class="qty-col">${formatCurrency(rad.price)}</td>
                    <td class="qty-col"><strong>${rad.count} шт.</strong></td>
                    <td class="qty-col">${formatCurrency(rad.totalCost)}</td>
                </tr>
            `}).filter(row => row !== '').join('');

            html += `
                <div class="alt-radiators-details" style="margin-top: 20px;">
                    <h4 style="margin-bottom: 10px; font-size: 14px; color: #333;">
                        Типоразмеры альтернативного варианта (${alternative.radiators.length} позиций из каталога PRADO):
                    </h4>
                    <table class="results-table">
                        <thead>
                            <tr>
                                <th>Типоразмер (каталог)</th>
                                <th class="qty-col">Q/шт.</th>
                                <th class="qty-col">Цена/шт.</th>
                                <th class="qty-col">Кол-во</th>
                                <th class="qty-col">Стоимость</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${tableRows}
                        </tbody>
                        <tfoot>
                            <tr style="background: #f5f5f5; font-weight: 600;">
                                <td colspan="3">ИТОГО (только из каталога PRADO)</td>
                                <td class="qty-col">${alternative.totalDevices} шт.</td>
                                <td class="qty-col">${formatCurrency(alternative.totalCost)}</td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            `;
        }

        // === БЛОК ЭКОНОМИИ ===
        if (savingRub !== 0) {
            html += `
                <div class="optimization-summary" style="margin-top: 20px; padding: 16px; background: linear-gradient(135deg, #e8f5e9 0%, #c8e6c9 100%); border-radius: 8px; border-left: 4px solid #4caf50;">
                    <h4 style="margin: 0 0 12px 0; color: #2e7d32;">Результаты оптимизации</h4>
                    <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px;">
                        <div>
                            <div style="font-size: 12px; color: #666;">Экономия относительно текущего подбора:</div>
                            <div style="font-size: 18px; font-weight: 700; color: ${savingRub > 0 ? '#2e7d32' : '#c62828'};">
                                ${savingRub > 0 ? '−' : '+'}${formatCurrency(Math.abs(savingRub))}
                                <span style="font-size: 14px; font-weight: 500;">(${Math.abs(savingPercent).toFixed(1)}%)</span>
                            </div>
                        </div>
                        <div>
                            <div style="font-size: 12px; color: #666;">Запас мощности (альтернатива):</div>
                            <div style="font-size: 18px; font-weight: 700; color: ${isGoodPower ? '#4caf50' : '#ff9800'};">
                                ${formatPercent(altPowerReserve)}
                                <span style="font-size: 12px; font-weight: 400;">${isGoodPower ? '✓ в норме' : '⚠ вне 0–15%'}</span>
                            </div>
                        </div>
                    </div>
                </div>
            `;
        }

        // === СТАТУС ПРОВЕРКИ (универсальные критерии) ===
        const deviationFromTarget = Math.abs(altRadsPerFlat - TARGET_RADS);
        const checks = [
            { ok: isGoodPower, label: `Запас мощности 0–15%`, value: formatPercent(altPowerReserve) },
            {
                ok: isOptimalCount,
                warn: isInCorridor && !isOptimalCount,
                label: `Радиаторов ≈3 шт./кв. (цель)`,
                value: `${altRadsPerFlat.toFixed(2)} шт./кв.`,
                hint: isOptimalCount ? '✓ идеально' : isInCorridor ? `в коридоре (±${deviationFromTarget.toFixed(2)})` : `вне коридора`
            },
            { ok: alternative.totalPowerW >= Q_required, label: `Покрытие теплопотерь ≥100%`, value: formatPower(alternative.totalPowerW) }
        ];

        html += `
            <div class="optimization-checks" style="margin-top: 16px; padding: 12px; background: #fafafa; border-radius: 6px;">
                <h5 style="margin: 0 0 8px 0; font-size: 13px; color: #666;">Проверка универсальных критериев качества:</h5>
                ${checks.map(c => {
                    // Цвет: зелёный (ok), жёлтый (warn), красный (плохо)
                    const iconColor = c.ok ? '#4caf50' : (c.warn ? '#ff9800' : '#f44336');
                    const icon = c.ok ? '✓' : (c.warn ? '◐' : '✗');
                    const valueColor = c.ok ? '#2e7d32' : (c.warn ? '#e65100' : '#c62828');
                    return `
                    <div style="display: flex; align-items: center; gap: 8px; margin: 4px 0; font-size: 13px;">
                        <span style="color: ${iconColor};">${icon}</span>
                        <span>${c.label}:</span>
                        <strong style="color: ${valueColor};">${c.value}</strong>
                        ${c.hint ? `<small style="color: #888; margin-left: 4px;">${c.hint}</small>` : ''}
                    </div>
                `}).join('')}
            </div>
        `;

        container.innerHTML = html;
    },

    // === Рендеринг спецификации ===
    renderSpecification(results) {
        const container = this.elements.specificationContent;
        const warningsContainer = this.elements.specificationWarnings;

        if (!results || !results.grouped || results.grouped.groups.length === 0) {
            container.innerHTML = `
                <div class="placeholder-block">
                    <p class="note">Выполните расчёт на вкладке «Жилая часть»</p>
                </div>
            `;
            warningsContainer.style.display = 'none';
            return;
        }

        const projectName = Store.getCurrentProject()?.name || 'Проект';
        const params = results.params;
        const deltaT_system = calculateDeltaT(params.t_supply, params.t_return, params.t_room);
        const isAutoMode = params.autoMode;
        const hasAutoByFlats = results.sections.some(s => s.radiators && s.radiators.autoByFlats);

        // Информация о радиаторе в зависимости от режима
        let radiatorInfo;
        if (hasAutoByFlats) {
            // Получаем типовой радиатор из первой секции с autoByFlats
            const sectionWithAuto = results.sections.find(s => s.radiators && s.radiators.autoByFlats);
            const typicalRad = sectionWithAuto?.radiators?.radiatorConfig;
            if (typicalRad) {
                radiatorInfo = `<span class="auto-badge" style="margin-right: 8px;">АВТО</span>Типовой: ${typicalRad.label} (${RADIATORS_PER_FLAT} шт./кв.)`;
            } else {
                radiatorInfo = `<span class="auto-badge" style="margin-right: 8px;">АВТО</span>Тендерный подбор (${RADIATORS_PER_FLAT} шт./кв.)`;
            }
        } else if (isAutoMode) {
            radiatorInfo = `<span class="auto-badge" style="margin-right: 8px;">АВТО</span>Автоподбор для каждой секции`;
        } else {
            // Ручной режим: показываем тип, высоту и длину (если фиксированная)
            const lengthInfo = params.radiatorLength && params.radiatorLength !== 'auto'
                ? `, L=${params.radiatorLength} мм <span style="color: #28a745; font-size: 11px;">(фикс.)</span>`
                : '';
            radiatorInfo = `Prado Universal тип ${params.radiatorType}, H=${params.radiatorHeight} мм${lengthInfo}`;
        }

        let html = `
            <div class="estimate-section print-section">
                <h4 class="estimate-section-title">Параметры расчёта</h4>
                <div class="accordion-content">
                    <div class="mop-results">
                        <div class="mop-result-row">
                            <span class="mop-label">Объект:</span>
                            <span class="mop-value">${this.escapeHtml(projectName)}</span>
                        </div>
                        <div class="mop-result-row">
                            <span class="mop-label">Температурный режим системы:</span>
                            <span class="mop-value">${params.t_supply}/${params.t_return}/${params.t_room} °C</span>
                        </div>
                        <div class="mop-result-row">
                            <span class="mop-label">Расчётный ΔT системы:</span>
                            <span class="mop-value">${deltaT_system.toFixed(1)} K</span>
                        </div>
                        <div class="mop-result-row">
                            <span class="mop-label">Расчётная наружная температура:</span>
                            <span class="mop-value">${params.t_outside} °C</span>
                        </div>
                        <div class="mop-result-row">
                            <span class="mop-label">Радиатор:</span>
                            <span class="mop-value">${radiatorInfo}</span>
                        </div>
                    </div>
                </div>
            </div>

            <div class="estimate-section print-section">
                <h4 class="estimate-section-title">Спецификация радиаторов</h4>
                <div class="accordion-content">
                    <table class="estimate-table estimate-table-unified" id="specTable">
                        <thead>
                            <tr>
                                <th class="col-num">№</th>
                                <th class="col-name">Наименование</th>
                                <th class="col-unit">Ед.изм.</th>
                                <th class="col-qty">Кол-во</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${results.grouped.groups.map((g, idx) => `
                                <tr${g.fromSplit ? ' class="split-row"' : ''}>
                                    <td class="col-num">${idx + 1}</td>
                                    <td class="col-name">
                                        ${g.fromSplit ? '<span class="split-icon" title="Результат разделения">🔀</span> ' : ''}
                                        ${g.fullLabel}
                                    </td>
                                    <td class="col-unit">шт.</td>
                                    <td class="col-qty">${g.count}</td>
                                </tr>
                            `).join('')}
                        </tbody>
                        <tfoot>
                            <tr class="total-row">
                                <td class="col-num"></td>
                                <td class="col-name"><strong>Итого радиаторов</strong></td>
                                <td class="col-unit">шт.</td>
                                <td class="col-qty"><strong>${results.totalDevices}</strong></td>
                            </tr>
                            <tr class="total-row">
                                <td class="col-num"></td>
                                <td class="col-name"><strong>Суммарная тепловая мощность</strong></td>
                                <td class="col-unit">кВт</td>
                                <td class="col-qty"><strong>${results.totalPowerKW.toFixed(2)}</strong></td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </div>
        `;

        // Информация о разделённых позициях
        if (results.grouped.splitDevicesCount > 0) {
            html += `
                <div class="estimate-section">
                    <div class="split-info">
                        <span class="split-icon">🔀</span>
                        <strong>Разделённые позиции:</strong>
                        Радиаторы с расчётной длиной более 2500 мм автоматически разделены на несколько приборов меньшей длины.
                    </div>
                </div>
            `;
        }

        container.innerHTML = html;

        // Предупреждения
        if (results.grouped.warnings.length > 0) {
            warningsContainer.innerHTML = `
                <div class="warnings">
                    <strong>Примечания:</strong>
                    <ul style="margin: 8px 0 0 20px;">
                        ${results.grouped.warnings.map(w => `<li>${w}</li>`).join('')}
                    </ul>
                </div>
            `;
            warningsContainer.style.display = 'block';
        } else {
            warningsContainer.style.display = 'none';
        }
    },

    // === Обновление отображения ΔT и радиатора ===
    updateDeltaTDisplay(t_supply, t_return, t_room) {
        const deltaT = calculateDeltaT(t_supply, t_return, t_room);
        const factor = calculatePowerCorrectionFactor(deltaT);

        this.elements.calculatedDeltaT.textContent = `${deltaT.toFixed(1)} K`;
        this.elements.powerCorrectionFactor.textContent = factor.toFixed(3);
    },

    updateRadiatorInfo(type, height, deltaT) {
        const nominalPower = getSpecificPower(type, height);
        const correctedPower = getCorrectedSpecificPower(type, height, deltaT);

        this.elements.nominalSpecificPower.textContent = nominalPower ? `${nominalPower} Вт/м` : '—';
        this.elements.correctedSpecificPower.textContent = correctedPower ? `${Math.round(correctedPower)} Вт/м` : '—';
    },

    // === Быстрый калькулятор ===
    renderQuickCalcResult(result) {
        const container = this.elements.quickCalcResult;
        if (!container) return;

        if (!result || !result.success) {
            container.innerHTML = `<p class="note">Введите мощность для расчёта</p>`;
            return;
        }

        const splitInfo = result.needsSplit
            ? `<div class="mop-result-row">
                 <span class="mop-label">После разделения:</span>
                 <span class="mop-value">🔀 ${result.splitCount}×${result.lengthMM} мм</span>
               </div>`
            : '';

        // Показываем бейдж авто-режима если применимо
        const autoBadge = result.autoMode
            ? '<span class="auto-badge" style="margin-left: 8px;">АВТО</span>'
            : '';

        container.innerHTML = `
            <div class="quick-calc-output">
                <div class="quick-result-main">
                    <strong>${result.label}</strong>${autoBadge}
                </div>
                <div class="quick-result-details">
                    <div class="mop-result-row">
                        <span class="mop-label">Расчётная длина:</span>
                        <span class="mop-value">${result.originalLengthMM || result.lengthMM} мм</span>
                    </div>
                    ${splitInfo}
                    <div class="mop-result-row">
                        <span class="mop-label">Фактическая мощность:</span>
                        <span class="mop-value">${result.actualPowerW} Вт (+${result.powerReserve}%)</span>
                    </div>
                </div>
            </div>
        `;
    },

    // === Переключение вкладок ===
    switchTab(tabId) {
        this.elements.tabBtns.forEach(btn => {
            btn.classList.toggle('active', btn.dataset.tab === tabId);
        });

        this.elements.residentialContainer.style.display = tabId === 'residential' ? 'block' : 'none';
        this.elements.devicesContainer.style.display = tabId === 'devices' ? 'block' : 'none';
        this.elements.specificationContainer.style.display = tabId === 'specification' ? 'block' : 'none';
    },

    // === Статус импорта ===
    showImportStatus(type, message) {
        const el = this.elements.importStatus;
        el.textContent = message;
        el.className = `import-status ${type}`;
        el.style.display = 'block';
        setTimeout(() => { el.style.display = 'none'; }, 5000);
    },

    // === Меню проекта ===
    toggleProjectMenu(projectId) {
        this.hideAllMenus();
        const menu = document.getElementById(`menu-${projectId}`);
        if (menu) menu.classList.add('show');
    },

    hideAllMenus() {
        document.querySelectorAll('.project-menu').forEach(m => m.classList.remove('show'));
    },

    // === Модальное окно ===
    showRenameModal(projectId, currentName) {
        this.elements.renameInput.value = currentName;
        this.elements.renameInput.dataset.projectId = projectId;
        this.elements.renameModal.style.display = 'flex';
        this.elements.renameInput.focus();
    },

    hideRenameModal() {
        this.elements.renameModal.style.display = 'none';
    },

    // === Вспомогательные ===
    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    },

    readClimateParams() {
        return {
            t_outside: parseFloat(this.elements.t_outside.value) || -26,
            t_inside: parseFloat(this.elements.t_inside.value) || 20,
            h1: parseFloat(this.elements.h1.value) || 3.3,
            hn: parseFloat(this.elements.hn.value) || 2.8
        };
    },

    readHeatingParams() {
        const lengthValue = this.elements.radiatorLength?.value;
        return {
            t_supply: parseFloat(this.elements.t_supply.value) || 85,
            t_return: parseFloat(this.elements.t_return.value) || 60,
            t_room: parseFloat(this.elements.t_room.value) || 20,
            radiatorType: parseInt(this.elements.radiatorType.value) || 22,
            radiatorHeight: parseInt(this.elements.radiatorHeight.value) || 500,
            radiatorLength: lengthValue === 'auto' ? 'auto' : (parseInt(lengthValue) || 'auto')
        };
    },

    setClimateParams(params) {
        this.elements.t_outside.value = params.t_outside;
        this.elements.t_inside.value = params.t_inside;
        this.elements.h1.value = params.h1;
        this.elements.hn.value = params.hn;
    },

    setHeatingParams(params) {
        this.elements.t_supply.value = params.t_supply;
        this.elements.t_return.value = params.t_return;
        this.elements.t_room.value = params.t_room;
        this.elements.radiatorType.value = params.radiatorType;
        this.elements.radiatorHeight.value = params.radiatorHeight;
        if (this.elements.radiatorLength && params.radiatorLength !== undefined) {
            this.elements.radiatorLength.value = params.radiatorLength;
        }
    },

    // === Чтение/запись площадей ограждающих конструкций ===
    readEnvelopeAreas() {
        return {
            facade: parseFloat(this.elements.S_facade_total?.value) || 0,
            pvc: parseFloat(this.elements.S_pvc_total?.value) || 0,
            curtain: parseFloat(this.elements.S_curtain_total?.value) || 0,
            roofMain: parseFloat(this.elements.S_roof_main_total?.value) || 0,
            roofSuper: parseFloat(this.elements.S_roof_super_total?.value) || 0,
            vents: parseFloat(this.elements.S_vents_total?.value) || 0
        };
    },

    setEnvelopeAreas(areas) {
        if (this.elements.S_facade_total) this.elements.S_facade_total.value = areas.facade || 0;
        if (this.elements.S_pvc_total) this.elements.S_pvc_total.value = areas.pvc || 0;
        if (this.elements.S_curtain_total) this.elements.S_curtain_total.value = areas.curtain || 0;
        if (this.elements.S_roof_main_total) this.elements.S_roof_main_total.value = areas.roofMain || 0;
        if (this.elements.S_roof_super_total) this.elements.S_roof_super_total.value = areas.roofSuper || 0;
        if (this.elements.S_vents_total) this.elements.S_vents_total.value = areas.vents || 0;
    },

    // === Печать ===
    printSpecification() {
        document.body.classList.add('print-mode');
        this.switchTab('specification');
        setTimeout(() => {
            window.print();
            setTimeout(() => {
                document.body.classList.remove('print-mode');
            }, 500);
        }, 100);
    },

    // === Отчёт по коэффициенту проекта (заглушка) ===
    renderKprojReport() {
        // Функция-заглушка для инициализации
        // Можно добавить логику отображения отчёта по k_proj здесь
    },

    // === Обновление списка длин радиатора из каталога ===
    updateRadiatorLengthOptions() {
        const lengthSelect = this.elements.radiatorLength;
        if (!lengthSelect) return;

        // Получаем текущие выбранные тип и высоту
        const selectedType = parseInt(this.elements.radiatorType?.value) || 22;
        const selectedHeight = parseInt(this.elements.radiatorHeight?.value) || 500;

        // Сохраняем текущее выбранное значение
        const currentValue = lengthSelect.value;

        // Очищаем текущие опции
        lengthSelect.innerHTML = '';

        // Добавляем опцию "Авто"
        const autoOption = document.createElement('option');
        autoOption.value = 'auto';
        autoOption.textContent = 'Авто (по мощности)';
        lengthSelect.appendChild(autoOption);

        // Получаем уникальные длины из каталога для выбранного типа и высоты
        const lengths = RADIATOR_CATALOG
            .filter(r => r.type === selectedType && r.height === selectedHeight)
            .map(r => r.length)
            .filter((v, i, a) => a.indexOf(v) === i)
            .sort((a, b) => a - b);

        // Добавляем опции длин
        lengths.forEach(length => {
            const option = document.createElement('option');
            option.value = length;
            option.textContent = `${length} мм`;
            lengthSelect.appendChild(option);
        });

        // Восстанавливаем выбранное значение если оно существует в новом списке
        if (currentValue === 'auto' || lengths.includes(parseInt(currentValue))) {
            lengthSelect.value = currentValue;
        } else {
            lengthSelect.value = 'auto';
        }
    }
};


// ============================================================================
// МОДУЛЬ: App — Инициализация и связывание
// ============================================================================
const App = {
    init() {
        UI.init();
        Store.load();

        this.bindEvents();
        this.renderProjects();

        // Инициализируем список длин радиаторов
        UI.updateRadiatorLengthOptions();

        // Инициализируем отображение k_proj отчёта
        UI.renderKprojReport();

        // Выбрать первый проект если есть
        if (Store.state.projects.length > 0) {
            this.selectProject(Store.state.projects[0].id);
        }

        this.updateDisplays();
    },

    // === Привязка событий ===
    bindEvents() {
        // Создание проекта
        UI.elements.btnCreateProject.addEventListener('click', () => this.createProject());
        UI.elements.newProjectName.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') this.createProject();
        });

        // Клики по списку проектов
        UI.elements.projectsList.addEventListener('click', (e) => this.handleProjectsClick(e));

        // Закрытие меню при клике вне
        document.addEventListener('click', (e) => {
            if (!e.target.closest('.project-menu') && !e.target.closest('.project-menu-btn')) {
                UI.hideAllMenus();
            }
        });

        // Импорт Excel
        UI.elements.btnImportExcel.addEventListener('click', () => {
            UI.elements.excelFileInput.click();
        });
        UI.elements.excelFileInput.addEventListener('change', (e) => this.handleExcelImport(e));

        // Добавление секции
        UI.elements.btnAddSection.addEventListener('click', () => this.addSection());

        // Клики по секциям
        UI.elements.sectionsContainer.addEventListener('click', (e) => this.handleSectionClick(e));
        UI.elements.sectionsContainer.addEventListener('change', (e) => this.handleSectionChange(e));

        // Расчёт
        UI.elements.btnCalculate.addEventListener('click', () => this.performCalculation());

        // Экспорт
        UI.elements.btnExport.addEventListener('click', () => this.exportToExcel());
        if (UI.elements.btnExportSpec) {
            UI.elements.btnExportSpec.addEventListener('click', () => this.exportToExcel());
        }

        // Печать
        if (UI.elements.btnPrintSpec) {
            UI.elements.btnPrintSpec.addEventListener('click', () => UI.printSpecification());
        }

        // Вкладки
        UI.elements.tabBtns.forEach(btn => {
            btn.addEventListener('click', () => UI.switchTab(btn.dataset.tab));
        });

        // Изменение параметров системы
        ['t_supply', 't_return', 't_room'].forEach(id => {
            UI.elements[id].addEventListener('change', () => this.updateDisplays());
        });

        ['radiatorType', 'radiatorHeight'].forEach(id => {
            UI.elements[id].addEventListener('change', () => {
                UI.updateRadiatorLengthOptions();
                this.updateDisplays();
            });
        });

        // Обработчик изменения длины радиатора
        if (UI.elements.radiatorLength) {
            UI.elements.radiatorLength.addEventListener('change', () => this.updateDisplays());
        }

        // Климатические параметры
        ['t_outside', 't_inside', 'h1', 'hn'].forEach(id => {
            UI.elements[id].addEventListener('change', () => this.saveParams());
        });

        // Площади ограждающих конструкций
        ['S_facade_total', 'S_pvc_total', 'S_curtain_total', 'S_roof_main_total', 'S_roof_super_total', 'S_vents_total'].forEach(id => {
            if (UI.elements[id]) {
                UI.elements[id].addEventListener('change', () => this.saveEnvelopeAreas());
            }
        });

        // Модальное окно
        UI.elements.btnRenameCancel.addEventListener('click', () => UI.hideRenameModal());
        UI.elements.btnRenameConfirm.addEventListener('click', () => this.confirmRename());

        // Быстрый калькулятор
        if (UI.elements.quickPowerInput) {
            UI.elements.quickPowerInput.addEventListener('input', () => this.quickCalculate());
        }

        // Переключение режима подбора радиатора
        if (UI.elements.radiatorModeManual && UI.elements.radiatorModeAuto) {
            UI.elements.radiatorModeManual.addEventListener('change', () => this.handleRadiatorModeChange());
            UI.elements.radiatorModeAuto.addEventListener('change', () => this.handleRadiatorModeChange());
        }
    },

    // === Переключение режима подбора радиатора ===
    handleRadiatorModeChange() {
        const isAutoMode = UI.elements.radiatorModeAuto?.checked === true;

        // Показываем/скрываем пояснение для авто-режима
        if (UI.elements.autoModeInfo) {
            UI.elements.autoModeInfo.style.display = isAutoMode ? 'block' : 'none';
        }

        // Деактивируем/активируем селекты
        if (UI.elements.manualRadiatorSelects) {
            UI.elements.manualRadiatorSelects.classList.toggle('disabled-mode', isAutoMode);
        }

        // Обновляем состояние селектов
        if (UI.elements.radiatorType) {
            UI.elements.radiatorType.disabled = isAutoMode;
        }
        if (UI.elements.radiatorHeight) {
            UI.elements.radiatorHeight.disabled = isAutoMode;
        }
        if (UI.elements.radiatorLength) {
            UI.elements.radiatorLength.disabled = isAutoMode;
            // В авто-режиме сбрасываем на "auto"
            if (isAutoMode) {
                UI.elements.radiatorLength.value = 'auto';
            }
        }

        // Обновляем отображение информации о радиаторе
        this.updateDisplays();
    },

    // === Проверка режима подбора радиатора ===
    isAutoRadiatorMode() {
        return UI.elements.radiatorModeAuto?.checked === true;
    },

    // === Проекты ===
    createProject() {
        const name = UI.elements.newProjectName.value.trim() || 'Новый проект';
        const project = Store.createProject(name);
        UI.elements.newProjectName.value = '';
        this.renderProjects();
        this.selectProject(project.id);
    },

    selectProject(id) {
        const project = Store.selectProject(id);
        if (!project) return;

        UI.elements.currentProjectName.textContent = project.name;
        UI.setClimateParams(Store.state.climateParams);
        UI.setHeatingParams(Store.state.heatingParams);
        UI.setEnvelopeAreas(Store.state.envelopeAreas);

        this.renderProjects();
        UI.renderSections(Store.state.sections);
        this.updateDisplays();

        if (Store.state.calculationResults) {
            this.renderResults(Store.state.calculationResults);
        } else {
            this.clearResults();
        }
    },

    renderProjects() {
        UI.renderProjectsList(Store.state.projects, Store.state.currentProjectId);
    },

    handleProjectsClick(e) {
        const menuBtn = e.target.closest('.project-menu-btn');
        const menuAction = e.target.closest('.project-menu button');
        const card = e.target.closest('.project-card');

        if (menuBtn) {
            e.stopPropagation();
            UI.toggleProjectMenu(menuBtn.dataset.id);
            return;
        }

        if (menuAction) {
            e.stopPropagation();
            const action = menuAction.dataset.action;
            const id = menuAction.dataset.id;
            UI.hideAllMenus();

            if (action === 'delete') {
                if (confirm('Удалить проект?')) {
                    Store.deleteProject(id);
                    this.renderProjects();
                    if (Store.state.currentProjectId === id) {
                        Store.state.currentProjectId = null;
                        if (Store.state.projects.length > 0) {
                            this.selectProject(Store.state.projects[0].id);
                        }
                    }
                }
            } else if (action === 'rename') {
                const project = Store.state.projects.find(p => p.id === id);
                if (project) UI.showRenameModal(id, project.name);
            } else if (action === 'duplicate') {
                this.duplicateProject(id);
            }
            return;
        }

        if (card) {
            this.selectProject(card.dataset.id);
        }
    },

    confirmRename() {
        const id = UI.elements.renameInput.dataset.projectId;
        const newName = UI.elements.renameInput.value.trim();
        if (newName && id) {
            Store.renameProject(id, newName);
            this.renderProjects();
            if (Store.state.currentProjectId === id) {
                UI.elements.currentProjectName.textContent = newName;
            }
        }
        UI.hideRenameModal();
    },

    duplicateProject(id) {
        const original = Store.state.projects.find(p => p.id === id);
        if (!original) return;

        const copy = JSON.parse(JSON.stringify(original));
        copy.id = Date.now().toString();
        copy.name = original.name + ' (копия)';
        copy.createdAt = new Date().toISOString();
        copy.updatedAt = new Date().toISOString();

        Store.state.projects.unshift(copy);
        Store.save();
        this.renderProjects();
        this.selectProject(copy.id);
    },

    // === Импорт Excel ===
    handleExcelImport(e) {
        const file = e.target.files[0];
        if (!file) return;

        UI.elements.fileName.textContent = file.name;

        const reader = new FileReader();
        reader.onload = (evt) => {
            try {
                const data = new Uint8Array(evt.target.result);
                const workbook = XLSX.read(data, { type: 'array' });
                const sheet = workbook.Sheets[workbook.SheetNames[0]];
                const jsonData = XLSX.utils.sheet_to_json(sheet, { header: 1 });

                const sections = parseExcelFile(jsonData);

                if (sections.length > 0) {
                    Store.state.sections = sections;
                    Store.saveCurrentProject();
                    UI.renderSections(sections);
                    UI.showImportStatus('success', `Загружено ${sections.length} секций`);
                } else {
                    UI.showImportStatus('error', 'Не удалось распознать данные');
                }
            } catch (err) {
                console.error('Ошибка импорта:', err);
                UI.showImportStatus('error', 'Ошибка: ' + err.message);
            }
        };
        reader.readAsArrayBuffer(file);

        // Сброс input для повторной загрузки того же файла
        e.target.value = '';
    },

    // === Секции ===
    addSection() {
        const index = Store.state.sections.length + 1;
        const section = createEmptySection(index);
        Store.addSection(section);
        UI.renderSections(Store.state.sections);
    },

    handleSectionClick(e) {
        const removeBtn = e.target.closest('.btn-remove-section');
        if (removeBtn) {
            const id = removeBtn.dataset.sectionId;
            if (confirm('Удалить секцию?')) {
                Store.removeSection(id);
                UI.renderSections(Store.state.sections);
            }
        }
    },

    handleSectionChange(e) {
        const input = e.target.closest('.section-input');
        if (!input) return;

        const content = input.closest('.accordion-content');
        const sectionId = content.dataset.sectionId;
        const field = input.dataset.field;
        const value = input.type === 'number' ? parseFloat(input.value) : input.value;

        const section = Store.state.sections.find(s => s.id === sectionId);
        if (!section) return;

        section[field] = value;
        Store.saveCurrentProject();

        // Обновляем заголовок аккордеона если изменилось название или этажность
        if (field === 'name' || field === 'floors') {
            const header = content.closest('.accordion').querySelector('.accordion-header');
            header.innerHTML = `
                <span class="accordion-icon"></span>
                ${UI.escapeHtml(section.name)} (${section.floors} эт.)
            `;
        }
    },

    // === Расчёт ===
    /**
     * Основная функция расчёта теплопотерь и подбора радиаторов
     *
     * Цепочка расчёта:
     * 1. Климат → ΔT_envelope для ограждений (t_inside - t_outside)
     * 2. Общие площади ограждений → Q_total корпуса через calculateTotalEnvelopeHeatLoss
     * 3. Распределение Q_total по секциям пропорционально количеству квартир
     * 4. Для каждой секции: Q_секции → подбор радиаторов через ΔT_radiator
     *
     * ВАЖНО: ΔT_envelope ≠ ΔT_radiator
     * - ΔT_envelope = t_inside - t_outside (для теплопотерь)
     * - ΔT_radiator = (t_supply + t_return)/2 - t_room (для подбора радиаторов)
     */
    performCalculation() {
        // === Проверка входных данных ===
        if (Store.state.sections.length === 0) {
            alert('Добавьте хотя бы одну секцию');
            return;
        }

        // === 1. Сбор входных данных ===

        // 1.1. Климатические параметры (для расчёта теплопотерь)
        const climateParams = UI.readClimateParams();
        const tInside = climateParams.t_inside;   // Температура внутри, °C
        const tOutside = climateParams.t_outside; // Расчётная наружная, °C

        // 1.2. Параметры системы отопления (для подбора радиаторов)
        const heatingParams = UI.readHeatingParams();
        const tSupply = heatingParams.t_supply;   // Подача, °C
        const tReturn = heatingParams.t_return;   // Обратка, °C
        const tRoom = heatingParams.t_room;       // В помещении, °C
        const autoMode = this.isAutoRadiatorMode();

        // 1.2.1. Установка режима подбора радиаторов
        // Auto → tender (высота 300 мм, длина до 2200 мм, все типы Universal)
        if (autoMode) {
            setSelectionMode('tender');
        }

        // 1.3. Площади ограждающих конструкций
        const envelopeAreas = UI.readEnvelopeAreas();

        // 1.4. Секции здания
        const sections = Store.state.sections;

        // === 2. Сохраняем параметры в Store ===
        Store.state.heatingParams = heatingParams;
        Store.state.climateParams = climateParams;
        Store.state.envelopeAreas = envelopeAreas;

        // === 3. Расчёт температурных напоров ===

        // ΔT для ограждений (климатический перепад)
        const deltaTEnvelope = calculateEnvelopeDeltaT(tInside, tOutside);

        // ΔT для радиаторов (системный напор)
        const deltaTRadiator = calculateDeltaT(tSupply, tReturn, tRoom);

        // === 4. Расчёт теплопотерь по ограждениям ===
        // Q = Σ(Ui × Si) × ΔT × k_reserve
        const envelopeHeatLoss = calculateTotalEnvelopeHeatLoss(
            envelopeAreas,
            U_VALUES,           // Константы U из heating-calc.js
            deltaTEnvelope,
            RESERVE_FACTOR      // Коэффициент запаса (1.15)
        );

        const QtotalEnvelope = envelopeHeatLoss.Q_total_rounded;

        // === 5. Распределение нагрузки по секциям ===
        // Пропорционально количеству квартир (flatsTotal)
        // Передаём детализацию теплопотерь по элементам для распределения
        const sectionHeatLosses = distributeHeatLossBySections(
            QtotalEnvelope,
            sections,
            envelopeHeatLoss.heatLoss  // { Q_facade, Q_pvc, Q_curtain, Q_roof, Q_vents }
        );

        // Создаём маппер sectionId -> Q для быстрого доступа
        const heatLossById = new Map(
            sectionHeatLosses.map(s => [s.sectionId, s.heatLossRounded])
        );

        // === 6. Формируем структуру результатов ===
        const results = {
            // Секции с теплопотерями и радиаторами
            sections: [],

            // Итоги по радиаторам
            totalDevices: 0,
            allDevices: [],

            // Итоги по теплопотерям
            totalPowerW: QtotalEnvelope,
            totalPowerKW: QtotalEnvelope / 1000,
            totals: {
                Q_facade: envelopeHeatLoss.heatLoss.Q_facade,
                Q_pvc: envelopeHeatLoss.heatLoss.Q_pvc,
                Q_curtain: envelopeHeatLoss.heatLoss.Q_curtain,
                Q_roof: envelopeHeatLoss.heatLoss.Q_roof,
                Q_vents: envelopeHeatLoss.heatLoss.Q_vents || 0
            },

            // Площади ограждений
            envelopeAreas: envelopeHeatLoss.areas,

            // Удельные показатели
            specific: envelopeHeatLoss.specific,

            // Параметры расчёта (для отчёта)
            params: {
                // Климат
                t_inside: tInside,
                t_outside: tOutside,
                deltaTEnvelope,
                // Система
                t_supply: tSupply,
                t_return: tReturn,
                t_room: tRoom,
                deltaTRadiator,
                // U-значения и запас
                uValues: U_VALUES,
                reserveFactor: RESERVE_FACTOR,
                // Режим подбора
                autoMode,
                // Параметры радиатора (для ручного режима)
                radiatorType: heatingParams.radiatorType,
                radiatorHeight: heatingParams.radiatorHeight,
                radiatorLength: heatingParams.radiatorLength
            }
        };

        // === 7. Подбор радиаторов для каждой секции ===
        sectionHeatLosses.forEach(sectionData => {
            // Q секции из распределения (или из heatLossById)
            const sectionQ = heatLossById.get(sectionData.sectionId) || sectionData.heatLossRounded;

            // Формируем объект для совместимости с функциями подбора радиаторов
            const sectionHeatLoss = {
                Q_total_rounded: sectionQ,
                Q_total_kW: sectionQ / 1000
            };

            // Количество квартир в секции (из flatsTotal или вычисленное)
            const flatsTotal = sectionData.apartments;

            // Подбор радиаторов (авто или ручной режим)
            let radiators;
            if (autoMode) {
                // Новая логика: подбор типового радиатора на квартиру
                radiators = calculateSectionRadiatorsByFlats(
                    sectionQ,
                    flatsTotal,
                    deltaTRadiator,
                    RADIATORS_PER_FLAT
                );
            } else {
                // Ручной режим: передаём flatsTotal для ограничения 2.5–3.0 рад/кв.
                radiators = calculateRadiatorsForSection(
                    sectionHeatLoss,
                    heatingParams.radiatorType,
                    heatingParams.radiatorHeight,
                    deltaTRadiator,
                    heatingParams.radiatorLength,
                    flatsTotal  // Количество квартир для ограничения по коридору
                );
            }

            // Сохраняем результаты секции
            results.sections.push({
                sectionId: sectionData.sectionId,
                name: sectionData.name,
                floors: sectionData.floors,
                apartmentsPerFloor: sectionData.apartmentsPerFloor,
                apartments: sectionData.apartments,
                ratio: sectionData.ratio,
                heatLoss: sectionData.heatLoss,             // Объект { Q_facade, Q_pvc, Q_curtain, Q_roof, Q_vents }
                heatLossTotal: sectionData.heatLossTotal,   // Вт (точное)
                heatLossRounded: sectionData.heatLossRounded, // Вт (округлённое)
                Q_total_rounded: sectionData.Q_total_rounded, // Для совместимости с UI
                radiators
            });

            // Суммируем радиаторы
            if (radiators && radiators.success) {
                results.totalDevices += radiators.summary.totalDevices;
                results.allDevices.push(...radiators.devices);
            }
        });

        // === 8. Группировка для спецификации ===
        results.grouped = groupRadiatorsBySize(results.allDevices);

        // === 9. Проверка: сумма Q по секциям ≈ QtotalEnvelope ===
        const sumSectionQ = results.sections.reduce((sum, s) => sum + s.heatLossRounded, 0);
        if (Math.abs(sumSectionQ - QtotalEnvelope) > 100) {
            console.warn(`Проверка: сумма Q секций (${sumSectionQ}) отличается от Q корпуса (${QtotalEnvelope})`);
        }

        // === 10. Сохраняем и отображаем ===
        Store.state.calculationResults = results;
        Store.saveCurrentProject();

        this.renderResults(results);
    },

    renderResults(results) {
        UI.renderHeatLossResults(results);
        UI.renderRadiatorsResults(results);
        UI.renderSpecification(results);

        // Оптимизация стоимости
        if (results && results.params) {
            const deltaT = calculateDeltaT(
                results.params.t_supply,
                results.params.t_return,
                results.params.t_room
            );
            UI.renderCostOptimizationResults(results, deltaT);
        }
    },

    clearResults() {
        UI.elements.heatLossResults.innerHTML = `
            <div class="placeholder-block">
                <p class="note">Нажмите «Произвести расчёт» для отображения результатов</p>
            </div>
        `;
        UI.elements.radiatorsResults.innerHTML = `
            <div class="placeholder-block">
                <p class="note">Нажмите «Произвести расчёт» для отображения подобранных радиаторов</p>
            </div>
        `;
        if (UI.elements.costOptimizationResults) {
            UI.elements.costOptimizationResults.innerHTML = `
                <div class="placeholder-block">
                    <p class="note">Нажмите «Произвести расчёт» для отображения альтернативного подбора</p>
                </div>
            `;
        }
        UI.elements.specificationContent.innerHTML = `
            <div class="placeholder-block">
                <p class="note">Выполните расчёт на вкладке «Жилая часть»</p>
            </div>
        `;
    },

    // === Обновление отображений ===
    updateDisplays() {
        const hp = UI.readHeatingParams();
        const deltaT = calculateDeltaT(hp.t_supply, hp.t_return, hp.t_room);
        const isAutoMode = this.isAutoRadiatorMode();

        UI.updateDeltaTDisplay(hp.t_supply, hp.t_return, hp.t_room);

        // В авто-режиме показываем "—", т.к. тип и высота определяются для каждой секции
        if (isAutoMode) {
            UI.elements.nominalSpecificPower.textContent = '(авто)';
            UI.elements.correctedSpecificPower.textContent = '(авто)';
        } else {
            UI.updateRadiatorInfo(hp.radiatorType, hp.radiatorHeight, deltaT);
        }

        Store.state.heatingParams = hp;
    },

    saveParams() {
        Store.state.climateParams = UI.readClimateParams();
        Store.state.heatingParams = UI.readHeatingParams();
        Store.saveCurrentProject();
    },

    saveEnvelopeAreas() {
        Store.state.envelopeAreas = UI.readEnvelopeAreas();
        Store.saveCurrentProject();
    },

    // === Быстрый калькулятор ===
    quickCalculate() {
        const powerW = parseFloat(UI.elements.quickPowerInput.value);
        if (!powerW || powerW <= 0) {
            UI.renderQuickCalcResult(null);
            return;
        }

        const hp = UI.readHeatingParams();
        const deltaT = calculateDeltaT(hp.t_supply, hp.t_return, hp.t_room);
        const isAutoMode = this.isAutoRadiatorMode();

        let result;
        if (isAutoMode) {
            // В авто-режиме используем автоподбор
            const config = findBestRadiatorConfig(powerW, deltaT);
            if (config) {
                result = {
                    success: true,
                    type: config.type,
                    height: config.height,
                    lengthMM: config.lengthMain,
                    lengthM: config.lengthMain / 1000,
                    originalLengthMM: config.totalLength,
                    splitCount: config.splitCount,
                    needsSplit: config.needsSplit,
                    warning: config.needsSplit ? `Разделено на ${config.splitCount} прибора: ${config.splitCount}×${config.lengthMain} мм` : null,
                    requiredPowerW: powerW,
                    actualPowerW: config.totalPower,
                    powerReserve: config.powerReserve,
                    correctedSpecificPower: config.correctedSpecificPower,
                    label: config.label,
                    fullLabel: config.fullLabel,
                    autoMode: true
                };
            } else {
                result = { success: false };
            }
        } else {
            // В ручном режиме используем выбранный тип/высоту
            result = calculateRadiatorLength(
                powerW,
                hp.radiatorType,
                hp.radiatorHeight,
                deltaT
            );
        }

        UI.renderQuickCalcResult(result);
    },

    // === Экспорт в Excel ===
    exportToExcel() {
        const results = Store.state.calculationResults;
        if (!results) {
            alert('Сначала выполните расчёт');
            return;
        }

        const projectName = Store.getCurrentProject()?.name || 'Проект';
        const params = results.params;

        // Получаем данные для экспорта
        const exportData = exportSpecificationToExcel(
            buildSpecification(results.sections),
            params,
            projectName
        );

        // Создаём книгу
        const wb = XLSX.utils.book_new();

        // Лист 1: Ведомость
        const ws1 = XLSX.utils.aoa_to_sheet(exportData.sheet1.data);
        ws1['!cols'] = [
            { wch: 8 },   // № п/п
            { wch: 55 },  // Наименование
            { wch: 10 },  // Ед. изм.
            { wch: 12 },  // Количество
            { wch: 20 }   // Примечание
        ];
        XLSX.utils.book_append_sheet(wb, ws1, exportData.sheet1.name);

        // Лист 2: Детализация
        const ws2 = XLSX.utils.aoa_to_sheet(exportData.sheet2.data);
        ws2['!cols'] = [
            { wch: 20 },  // Секция
            { wch: 8 },   // Этажей
            { wch: 12 },  // S фасад
            { wch: 12 },  // S ПВХ
            { wch: 12 },  // S витраж
            { wch: 12 },  // S кровля
            { wch: 12 },  // Q фасад
            { wch: 12 },  // Q ПВХ
            { wch: 12 },  // Q витраж
            { wch: 12 },  // Q кровля
            { wch: 12 },  // Q итого
            { wch: 20 }   // Радиаторы
        ];
        XLSX.utils.book_append_sheet(wb, ws2, exportData.sheet2.name);

        // Сохраняем файл
        XLSX.writeFile(wb, `${projectName}_ведомость_отопления.xlsx`);
    }
};

// === Запуск приложения ===
document.addEventListener('DOMContentLoaded', () => App.init());

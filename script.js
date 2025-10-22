// Cable Size Calculator AS/NZS 3008 - Rules Engine
class CableCalculator {
    constructor() {
        this.database = null;
        this.currentCalculation = null;
        this.initializeEventListeners();
        this.loadDatabase();
    }

    async loadDatabase() {
        try {
            const response = await fetch('as_nzs_3008_scaffold_v2.json');
            this.database = await response.json();
            console.log('Database loaded successfully');
        } catch (error) {
            console.error('Error loading database:', error);
            this.showError('Failed to load calculation database');
        }
    }

    initializeEventListeners() {
        // Calculate button
        document.getElementById('calculate').addEventListener('click', () => {
            this.performCalculation();
        });

        // Reset button
        document.getElementById('reset').addEventListener('click', () => {
            this.resetForm();
        });

        // Installation type change
        document.getElementById('installation').addEventListener('change', (e) => {
            this.updateInstallationIcon(e.target.value);
        });

        // Cable selection table rows
        document.addEventListener('click', (e) => {
            if (e.target.closest('.cable-selection-table tbody tr')) {
                this.selectCableSize(e.target.closest('tr'));
            }
        });

        // Conduit size radio buttons
        document.addEventListener('change', (e) => {
            if (e.target.name === 'conduit-size') {
                this.updateConduitSelection(e.target.value);
            }
        });

        // PDF Export button
        document.getElementById('list-pdf').addEventListener('click', () => {
            this.exportToPDF();
        });
    }

    updateInstallationIcon(installation) {
        const iconMap = {
            'UNENCLOSED_IN_AIR': 'fas fa-wind',
            'ENCLOSED_IN_AIR': 'fas fa-building',
            'IN_THERMAL_INSULATION': 'fas fa-thermometer-half',
            'BURIED_DIRECT': 'fas fa-mountain',
            'UNDERGROUND_DUCT': 'fas fa-road'
        };
        
        const icon = document.querySelector('#installation-icon i');
        icon.className = iconMap[installation] || 'fas fa-building';
    }

    async performCalculation() {
        if (!this.database) {
            this.showError('Database not loaded yet. Please wait...');
            return;
        }

        try {
            this.showLoading();
            
            // Step 1: Inputs → design state
            const designState = this.createDesignState();
            
            // Step 2: Base current rating lookup
            const baseRating = this.lookupBaseCurrentRating(designState);
            
            // Step 3: Apply derating factors
            const deratedRating = this.applyDeratingFactors(baseRating, designState);
            
            // Step 4: Cable R, X, Z versus temperature
            const cableImpedance = this.calculateCableImpedance(designState);
            
            // Step 5: Voltage drop check
            const voltageDrop = this.calculateVoltageDrop(designState, cableImpedance);
            
            // Step 6: Loop impedance and max distance
            const loopImpedance = this.calculateLoopImpedance(designState, cableImpedance);
            
            // Step 7: Short circuit thermal withstand
            const shortCircuitCheck = this.checkShortCircuitRating(designState);
            
            // Step 8: Protection device logic
            const protectionDevice = this.calculateProtectionDevice(designState);
            
            // Step 9: Earth conductor sizing
            const earthConductor = this.calculateEarthConductor(designState);
            
            // Step 10: Auto size search
            const selectedSize = this.performAutoSizeSearch(designState);
            
            // Step 11: Generate outputs
            this.displayResults({
                designState,
                baseRating,
                deratedRating,
                cableImpedance,
                voltageDrop,
                loopImpedance,
                shortCircuitCheck,
                protectionDevice,
                earthConductor,
                selectedSize
            });

        } catch (error) {
            console.error('Calculation error:', error);
            this.showError('Calculation failed: ' + error.message);
        }
    }

    createDesignState() {
        return {
            standard: document.getElementById('standard').value,
            insulation: document.getElementById('insulation').value,
            installation: document.getElementById('installation').value,
            phase: document.getElementById('phase').value,
            voltage: parseFloat(document.getElementById('voltage').value),
            rating: parseFloat(document.getElementById('rating').value),
            cableType: document.getElementById('cable-type').value,
            conductor: document.getElementById('conductor').value,
            maxVoltageDrop: parseFloat(document.getElementById('max-voltage-drop').value),
            activeSize: document.getElementById('active-size').value,
            distance: parseFloat(document.getElementById('distance').value),
            earthSize: document.getElementById('earth-size').value,
            flexibleCable: document.getElementById('flexible-cable').checked,
            useParallel: document.getElementById('use-parallel').checked,
            calculateConduit: document.getElementById('calculate-conduit').checked,
            conduitType: document.getElementById('conduit-type').value,
            checkShortCircuit: document.getElementById('check-short-circuit').checked,
            checkLoopImpedance: document.getElementById('check-loop-impedance').checked,
            showDerating: document.getElementById('show-derating').checked,
            advancedOptions: document.getElementById('advanced-options').checked
        };
    }

    lookupBaseCurrentRating(designState) {
        // Find appropriate current rating table
        const table = this.findCurrentRatingTable(designState);
        if (!table) {
            throw new Error('No suitable current rating table found');
        }

        // Find the appropriate column based on installation method and conductor
        const column = this.findCurrentRatingColumn(table, designState);
        if (!column) {
            throw new Error('No suitable column found in current rating table');
        }

        // Get current rating for the selected cable size
        const cableSize = designState.activeSize === 'AUTO' ? this.findMinimumSuitableSize(table, column, designState.rating) : parseFloat(designState.activeSize);
        const currentRating = this.getCurrentRatingForSize(table, column, cableSize);

        return {
            table: table,
            column: column,
            cableSize: cableSize,
            currentRating: currentRating,
            reference: `${table.table_id}, ${column}`
        };
    }

    findCurrentRatingTable(designState) {
        // This is a simplified lookup - in reality, you'd need complex logic
        // to match insulation type, cable type, and installation method
        const tables = this.database.current_rating_tables;
        
        // Find table matching the design state
        for (const table of tables) {
            if (this.tableMatchesDesignState(table, designState)) {
                return table;
            }
        }
        
        // Fallback to first available table
        return tables[0];
    }

    tableMatchesDesignState(table, designState) {
        // Simplified matching logic
        const insulationMatch = table.insulation_type && 
            designState.insulation.includes(table.insulation_type.toLowerCase());
        
        return insulationMatch;
    }

    findCurrentRatingColumn(table, designState) {
        const columns = table.columns;
        
        // Find column matching installation arrangement and conductor material
        for (const [colId, colData] of Object.entries(columns)) {
            if (this.columnMatchesDesignState(colData, designState)) {
                return colId;
            }
        }
        
        // Fallback to first available column
        return Object.keys(columns)[0];
    }

    columnMatchesDesignState(colData, designState) {
        // Match conductor material
        const materialMatch = colData.material === designState.conductor;
        
        // Match installation arrangement (simplified)
        const arrangementMatch = this.mapInstallationToArrangement(designState.installation, colData.arrangement);
        
        return materialMatch && arrangementMatch;
    }

    mapInstallationToArrangement(installation, arrangement) {
        const mapping = {
            'UNENCLOSED_IN_AIR': ['UNENCLOSED_SPACED', 'UNENCLOSED_TOUCHING', 'UNENCLOSED_EXPOSED_TO_SUN'],
            'ENCLOSED_IN_AIR': ['ENCLOSED_IN_AIR'],
            'IN_THERMAL_INSULATION': ['THERMAL_INSULATION_PARTIAL', 'THERMAL_INSULATION_COMPLETE'],
            'BURIED_DIRECT': ['BURIED_DIRECT'],
            'UNDERGROUND_DUCT': ['UNDERGROUND_DUCT_SAME', 'UNDERGROUND_DUCT_SEPARATE']
        };
        
        return mapping[installation]?.includes(arrangement) || false;
    }

    getCurrentRatingForSize(table, column, cableSize) {
        const row = table.rows.find(r => r.size === cableSize);
        return row ? row.values[column] : null;
    }

    findMinimumSuitableSize(table, column, requiredRating) {
        // Find the smallest cable size that meets the required rating
        const suitableRows = table.rows
            .filter(row => row.values[column] && row.values[column] >= requiredRating)
            .sort((a, b) => a.size - b.size);
        
        return suitableRows.length > 0 ? suitableRows[0].size : table.rows[table.rows.length - 1].size;
    }

    applyDeratingFactors(baseRating, designState) {
        // Apply standard derating factors per AS/NZS 3008
        let deratingFactor = 1.0;
        
        // Grouping/bunching factor
        deratingFactor *= this.getGroupingFactor(designState);
        
        // Ambient temperature factor
        deratingFactor *= this.getTemperatureFactor(designState);
        
        // Soil thermal resistivity factor (for buried cables)
        if (designState.installation === 'BURIED_DIRECT' || designState.installation === 'UNDERGROUND_DUCT') {
            deratingFactor *= this.getSoilThermalFactor(designState);
        }
        
        const deratedRating = Math.floor(baseRating.currentRating * deratingFactor);
        
        return {
            baseRating: baseRating.currentRating,
            deratingFactor: deratingFactor,
            deratedRating: deratedRating,
            operatingTemp: this.calculateOperatingTemperature(designState, deratingFactor)
        };
    }

    getGroupingFactor(designState) {
        // Simplified grouping factor - in reality, this would depend on number of cables
        return 0.95; // 5% derating for grouping
    }

    getTemperatureFactor(designState) {
        // Simplified temperature factor
        const ambientTemp = 40; // Default ambient temperature
        const maxTemp = this.getMaxTemperature(designState.insulation);
        
        if (ambientTemp <= 40) return 1.0;
        return Math.sqrt((maxTemp - ambientTemp) / (maxTemp - 40));
    }

    getSoilThermalFactor(designState) {
        // Simplified soil thermal resistivity factor
        return 0.9; // 10% derating for soil conditions
    }

    getMaxTemperature(insulation) {
        const tempMap = {
            'PVC_V75': 75,
            'PVC_V90': 90,
            'XLPE_90': 90,
            'XLPE_110': 110,
            'ELASTOMERIC_90': 90,
            'ELASTOMERIC_110': 110,
            'MIMS_250': 250
        };
        return tempMap[insulation] || 90;
    }

    calculateOperatingTemperature(designState, deratingFactor) {
        const ambientTemp = 40;
        const maxTemp = this.getMaxTemperature(designState.insulation);
        
        // Simplified calculation
        return ambientTemp + (maxTemp - ambientTemp) * (1 - deratingFactor);
    }

    calculateCableImpedance(designState) {
        const cableSize = designState.activeSize === 'AUTO' ? 16 : parseFloat(designState.activeSize);
        
        // Get resistance and reactance from tables
        const resistance = this.getResistance(cableSize, designState);
        const reactance = this.getReactance(cableSize, designState);
        const impedance = Math.sqrt(resistance * resistance + reactance * reactance);
        
        return {
            resistance: resistance,
            reactance: reactance,
            impedance: impedance,
            cableSize: cableSize
        };
    }

    getResistance(cableSize, designState) {
        // Simplified resistance lookup - in reality, this would use proper tables
        const resistanceMap = {
            1: 18.1,
            1.5: 12.1,
            2.5: 7.41,
            4: 4.61,
            6: 3.08,
            10: 1.83,
            16: 1.15,
            25: 0.727,
            35: 0.524,
            50: 0.387,
            70: 0.268,
            95: 0.193,
            120: 0.153
        };
        
        return resistanceMap[cableSize] || 1.15; // Default to 16mm²
    }

    getReactance(cableSize, designState) {
        // Simplified reactance lookup
        const reactanceMap = {
            1: 0.114,
            1.5: 0.111,
            2.5: 0.102,
            4: 0.102,
            6: 0.0967,
            10: 0.0906,
            16: 0.0861,
            25: 0.0805,
            35: 0.0742,
            50: 0.0681,
            70: 0.0620,
            95: 0.0559,
            120: 0.0498
        };
        
        return reactanceMap[cableSize] || 0.0861; // Default to 16mm²
    }

    calculateVoltageDrop(designState, cableImpedance) {
        const current = designState.rating;
        const distance = designState.distance;
        const voltage = designState.voltage;
        
        let voltageDrop;
        
        if (designState.phase === '3P_AC') {
            // 3-phase: ΔV = (I × L × √3 × Zc) / 1000
            voltageDrop = (current * distance * Math.sqrt(3) * cableImpedance.impedance) / 1000;
        } else {
            // Single-phase: ΔV = (I × L × 2 × Zc) / 1000
            voltageDrop = (current * distance * 2 * cableImpedance.impedance) / 1000;
        }
        
        const voltageDropPercent = (voltageDrop / voltage) * 100;
        const voltageAtLoad = voltage - voltageDrop;
        
        return {
            voltageDrop: voltageDrop,
            voltageDropPercent: voltageDropPercent,
            voltageAtLoad: voltageAtLoad,
            maxDistance: this.calculateMaxDistance(designState, cableImpedance)
        };
    }

    calculateMaxDistance(designState, cableImpedance) {
        const maxVoltageDrop = designState.maxVoltageDrop;
        const maxVoltageDropVolts = (designState.voltage * maxVoltageDrop) / 100;
        const current = designState.rating;
        
        let maxDistance;
        
        if (designState.phase === '3P_AC') {
            maxDistance = (maxVoltageDropVolts * 1000) / (current * Math.sqrt(3) * cableImpedance.impedance);
        } else {
            maxDistance = (maxVoltageDropVolts * 1000) / (current * 2 * cableImpedance.impedance);
        }
        
        return maxDistance;
    }

    calculateLoopImpedance(designState, cableImpedance) {
        // Simplified loop impedance calculation
        const phaseImpedance = cableImpedance.impedance;
        const earthImpedance = this.calculateEarthImpedance(designState);
        
        return {
            phaseImpedance: phaseImpedance,
            earthImpedance: earthImpedance,
            totalImpedance: phaseImpedance + earthImpedance
        };
    }

    calculateEarthImpedance(designState) {
        // Simplified earth impedance calculation
        const earthSize = designState.earthSize === 'AUTO' ? this.calculateEarthSize(designState) : parseFloat(designState.earthSize);
        
        // Earth conductor typically has higher resistance
        const earthResistance = this.getResistance(earthSize, designState) * 1.5; // Simplified factor
        const earthReactance = this.getReactance(earthSize, designState);
        
        return Math.sqrt(earthResistance * earthResistance + earthReactance * earthReactance);
    }

    calculateEarthSize(designState) {
        // Simplified earth sizing per AS/NZS 3000 Table 5.1
        const activeSize = designState.activeSize === 'AUTO' ? 16 : parseFloat(designState.activeSize);
        
        const earthSizeMap = {
            1: 1,
            1.5: 1.5,
            2.5: 2.5,
            4: 2.5,
            6: 2.5,
            10: 4,
            16: 6,
            25: 6,
            35: 10,
            50: 10,
            70: 16,
            95: 16,
            120: 16
        };
        
        return earthSizeMap[activeSize] || 6;
    }

    checkShortCircuitRating(designState) {
        // Simplified short circuit check: I²t ≤ K²S²
        const cableSize = designState.activeSize === 'AUTO' ? 16 : parseFloat(designState.activeSize);
        const K = this.getKFactor(designState.insulation);
        const S = cableSize;
        
        // Assume a typical fault current
        const faultCurrent = 1000; // Amperes
        const faultTime = 0.1; // seconds
        
        const I2t = faultCurrent * faultCurrent * faultTime;
        const K2S2 = K * K * S * S;
        
        return {
            passes: I2t <= K2S2,
            I2t: I2t,
            K2S2: K2S2,
            K: K,
            S: S
        };
    }

    getKFactor(insulation) {
        const KMap = {
            'PVC_V75': 115,
            'PVC_V90': 115,
            'XLPE_90': 143,
            'XLPE_110': 143,
            'ELASTOMERIC_90': 143,
            'ELASTOMERIC_110': 143,
            'MIMS_250': 115
        };
        return KMap[insulation] || 115;
    }

    calculateProtectionDevice(designState) {
        // Simplified protection device calculation
        const rating = designState.rating;
        
        // Auto-select MCB rating
        const mcbRating = this.selectMCBRating(rating);
        
        return {
            type: 'MCB',
            rating: mcbRating,
            tripMultiple: this.getTripMultiple('B'), // Type B curve
            minTripCurrent: mcbRating * this.getTripMultiple('B')
        };
    }

    selectMCBRating(loadCurrent) {
        // Standard MCB ratings
        const ratings = [6, 10, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125];
        
        for (const rating of ratings) {
            if (rating >= loadCurrent) {
                return rating;
            }
        }
        
        return 125; // Maximum standard rating
    }

    getTripMultiple(type) {
        const multiples = {
            'B': 4,
            'C': 7.5,
            'D': 12.5
        };
        return multiples[type] || 4;
    }

    calculateEarthConductor(designState) {
        const earthSize = this.calculateEarthSize(designState);
        
        return {
            size: earthSize,
            resistance: this.getResistance(earthSize, designState) * 1.5,
            reactance: this.getReactance(earthSize, designState),
            impedance: this.calculateEarthImpedance(designState)
        };
    }

    performAutoSizeSearch(designState) {
        // Find the smallest cable size that satisfies all criteria
        const candidateSizes = [1, 1.5, 2.5, 4, 6, 10, 16, 25, 35, 50, 70, 95, 120];
        
        for (const size of candidateSizes) {
            const testDesignState = { ...designState, activeSize: size.toString() };
            
            try {
                const baseRating = this.lookupBaseCurrentRating(testDesignState);
                const deratedRating = this.applyDeratingFactors(baseRating, testDesignState);
                const cableImpedance = this.calculateCableImpedance(testDesignState);
                const voltageDrop = this.calculateVoltageDrop(testDesignState, cableImpedance);
                
                // Check if this size meets all criteria
                if (deratedRating.deratedRating >= testDesignState.rating &&
                    voltageDrop.voltageDropPercent <= testDesignState.maxVoltageDrop) {
                    return size;
                }
            } catch (error) {
                continue; // Try next size
            }
        }
        
        return 120; // Fallback to largest size
    }

    displayResults(results) {
        // Store current calculation for PDF export
        this.currentCalculation = results;
        
        const resultsSection = document.getElementById('results-section');
        resultsSection.style.display = 'block';
        
        // Update load information
        document.getElementById('load-current').textContent = `${results.designState.rating} A`;
        
        // Update cable information
        const selectedSize = results.selectedSize;
        document.getElementById('phase1-core').textContent = `${selectedSize} mm²`;
        document.getElementById('phase2-core').textContent = `${selectedSize} mm²`;
        document.getElementById('phase3-core').textContent = `${selectedSize} mm²`;
        document.getElementById('neutral-core').textContent = `${selectedSize} mm²`;
        document.getElementById('earth-core').textContent = `${results.earthConductor.size} mm²`;
        document.getElementById('conductors').textContent = results.designState.conductor === 'CU' ? 'Copper' : 'Aluminium';
        
        // Update conduit information
        document.getElementById('conduit-type-result').textContent = results.designState.conduitType;
        document.getElementById('required-cables').textContent = `1 x ${selectedSize} mm²`;
        
        // Update current rating
        document.getElementById('rated-current').textContent = `${results.deratedRating.deratedRating} A`;
        document.getElementById('rated-current-ref').textContent = results.baseRating.reference;
        document.getElementById('operating-temp').textContent = `${Math.round(results.deratedRating.operatingTemp)}°C`;
        document.getElementById('max-operating-temp').textContent = `${this.getMaxTemperature(results.designState.insulation)}°C`;
        
        // Update impedance
        document.getElementById('resistance-per-core').textContent = `${results.cableImpedance.resistance} Ω/km`;
        document.getElementById('reactance-per-core').textContent = `${results.cableImpedance.reactance} Ω/km`;
        document.getElementById('impedance-per-core').textContent = `${results.cableImpedance.impedance.toFixed(4)} Ω/km`;
        
        // Update voltage drop
        document.getElementById('voltage-drop-result').textContent = 
            `${results.voltageDrop.voltageDropPercent.toFixed(1)}%, ${results.voltageDrop.voltageDrop.toFixed(1)} V`;
        document.getElementById('voltage-at-load').textContent = `${results.voltageDrop.voltageAtLoad.toFixed(1)} V`;
        document.getElementById('max-distance').textContent = `${Math.round(results.voltageDrop.maxDistance)} m for ${results.designState.maxVoltageDrop}%`;
        
        // Update earth impedance
        document.getElementById('earth-resistance').textContent = `${results.earthConductor.resistance.toFixed(2)} Ω/km`;
        document.getElementById('earth-reactance').textContent = `${results.earthConductor.reactance} Ω/km`;
        document.getElementById('earth-impedance').textContent = `${results.earthConductor.impedance.toFixed(4)} Ω/km`;
        
        // Generate cable selection table
        this.generateCableSelectionTable(results);
        
        // Generate conduit size options
        this.generateConduitSizeOptions(selectedSize);
        
        // Scroll to results
        resultsSection.scrollIntoView({ behavior: 'smooth' });
    }

    generateCableSelectionTable(results) {
        const tbody = document.getElementById('cable-selection-tbody');
        tbody.innerHTML = '';
        
        const sizes = [1, 1.5, 2.5, 4, 6, 10, 16, 25, 35];
        
        sizes.forEach(size => {
            const row = document.createElement('tr');
            if (size === results.selectedSize) {
                row.classList.add('selected');
            }
            
            const earthSize = this.calculateEarthSize({ ...results.designState, activeSize: size.toString() });
            const currentRating = this.getCurrentRatingForSize(results.baseRating.table, results.baseRating.column, size) || 0;
            const voltageDrop = this.calculateVoltageDrop({ ...results.designState, activeSize: size.toString() }, 
                this.calculateCableImpedance({ ...results.designState, activeSize: size.toString() }));
            
            row.innerHTML = `
                <td><input type="radio" name="cable-size" value="${size}" ${size === results.selectedSize ? 'checked' : ''}></td>
                <td>${size}</td>
                <td>${earthSize}</td>
                <td>${currentRating}</td>
                <td>${voltageDrop.voltageDropPercent.toFixed(1)}</td>
            `;
            
            tbody.appendChild(row);
        });
    }

    generateConduitSizeOptions(cableSize) {
        const container = document.getElementById('conduit-size-options');
        container.innerHTML = '';
        
        const conduitSizes = [
            { size: 40, description: '40 mm' },
            { size: 50, description: '50 mm' }
        ];
        
        conduitSizes.forEach((conduit, index) => {
            const option = document.createElement('div');
            option.className = 'radio-option';
            if (index === 0) option.classList.add('selected');
            
            option.innerHTML = `
                <input type="radio" name="conduit-size" value="${conduit.size}" ${index === 0 ? 'checked' : ''}>
                <span>${conduit.description}: 1 x ${cableSize}mm²</span>
            `;
            
            container.appendChild(option);
        });
    }

    selectCableSize(row) {
        // Remove previous selection
        document.querySelectorAll('.cable-selection-table tbody tr').forEach(r => r.classList.remove('selected'));
        
        // Add selection to clicked row
        row.classList.add('selected');
        
        // Update radio button
        const radio = row.querySelector('input[type="radio"]');
        radio.checked = true;
    }

    updateConduitSelection(size) {
        document.querySelectorAll('.radio-option').forEach(option => option.classList.remove('selected'));
        document.querySelector(`input[value="${size}"]`).closest('.radio-option').classList.add('selected');
    }

    resetForm() {
        // Reset all form fields to default values
        document.getElementById('insulation').value = 'PVC_V90';
        document.getElementById('installation').value = 'UNENCLOSED_IN_AIR';
        document.getElementById('phase').value = '3P_AC';
        document.getElementById('voltage').value = '400';
        document.getElementById('rating').value = '63';
        document.getElementById('cable-type').value = 'MULTICORE_4C';
        document.getElementById('conductor').value = 'CU';
        document.getElementById('max-voltage-drop').value = '3';
        document.getElementById('active-size').value = 'AUTO';
        document.getElementById('distance').value = '40';
        document.getElementById('earth-size').value = 'AUTO';
        document.getElementById('flexible-cable').checked = false;
        document.getElementById('use-parallel').checked = false;
        document.getElementById('calculate-conduit').checked = true;
        document.getElementById('conduit-type').value = 'heavy-duty-rigid';
        document.getElementById('check-short-circuit').checked = false;
        document.getElementById('check-loop-impedance').checked = false;
        document.getElementById('show-derating').checked = false;
        document.getElementById('advanced-options').checked = false;
        
        // Hide results
        document.getElementById('results-section').style.display = 'none';
        
        // Update installation icon
        this.updateInstallationIcon('UNENCLOSED_IN_AIR');
    }

    showLoading() {
        const calculateBtn = document.getElementById('calculate');
        const originalText = calculateBtn.innerHTML;
        calculateBtn.innerHTML = '<div class="loading"></div> Calculating...';
        calculateBtn.disabled = true;
        
        // Re-enable after a short delay
        setTimeout(() => {
            calculateBtn.innerHTML = originalText;
            calculateBtn.disabled = false;
        }, 1000);
    }

    showError(message) {
        alert('Error: ' + message);
    }

    exportToPDF() {
        if (!this.currentCalculation) {
            this.showError('Please perform a calculation first');
            return;
        }

        // Create a new window for PDF content
        const printWindow = window.open('', '_blank');
        
        const pdfContent = `
            <!DOCTYPE html>
            <html>
            <head>
                <title>Cable Size Calculation Report</title>
                <style>
                    body { font-family: Arial, sans-serif; margin: 20px; }
                    .header { text-align: center; margin-bottom: 30px; }
                    .section { margin-bottom: 25px; }
                    .section h3 { color: #2c3e50; border-bottom: 2px solid #3498db; padding-bottom: 5px; }
                    .result-item { display: flex; justify-content: space-between; margin: 5px 0; }
                    .label { font-weight: bold; }
                    table { width: 100%; border-collapse: collapse; margin: 10px 0; }
                    th, td { border: 1px solid #ddd; padding: 8px; text-align: center; }
                    th { background-color: #f2f2f2; }
                    .footer { margin-top: 30px; text-align: center; font-size: 0.8em; color: #666; }
                </style>
            </head>
            <body>
                <div class="header">
                    <h1>Cable Size Calculator AS/NZS 3008</h1>
                    <h2>Calculation Report</h2>
                    <p>Generated on: ${new Date().toLocaleDateString()}</p>
                </div>

                <div class="section">
                    <h3>Input Parameters</h3>
                    <div class="result-item">
                        <span class="label">Standard:</span>
                        <span>Australian conditions</span>
                    </div>
                    <div class="result-item">
                        <span class="label">Insulation:</span>
                        <span>${this.getInsulationName(this.currentCalculation.designState.insulation)}</span>
                    </div>
                    <div class="result-item">
                        <span class="label">Installation:</span>
                        <span>${this.getInstallationName(this.currentCalculation.designState.installation)}</span>
                    </div>
                    <div class="result-item">
                        <span class="label">Phase System:</span>
                        <span>${this.getPhaseName(this.currentCalculation.designState.phase)}</span>
                    </div>
                    <div class="result-item">
                        <span class="label">Voltage:</span>
                        <span>${this.currentCalculation.designState.voltage} V</span>
                    </div>
                    <div class="result-item">
                        <span class="label">Load Current:</span>
                        <span>${this.currentCalculation.designState.rating} A</span>
                    </div>
                    <div class="result-item">
                        <span class="label">Cable Distance:</span>
                        <span>${this.currentCalculation.designState.distance} m</span>
                    </div>
                    <div class="result-item">
                        <span class="label">Max Voltage Drop:</span>
                        <span>${this.currentCalculation.designState.maxVoltageDrop}%</span>
                    </div>
                </div>

                <div class="section">
                    <h3>Selected Cable</h3>
                    <div class="result-item">
                        <span class="label">Active Conductor Size:</span>
                        <span>${this.currentCalculation.selectedSize} mm²</span>
                    </div>
                    <div class="result-item">
                        <span class="label">Earth Conductor Size:</span>
                        <span>${this.currentCalculation.earthConductor.size} mm²</span>
                    </div>
                    <div class="result-item">
                        <span class="label">Conductor Material:</span>
                        <span>${this.currentCalculation.designState.conductor === 'CU' ? 'Copper' : 'Aluminium'}</span>
                    </div>
                </div>

                <div class="section">
                    <h3>Current Rating</h3>
                    <div class="result-item">
                        <span class="label">Rated Current:</span>
                        <span>${this.currentCalculation.deratedRating.deratedRating} A</span>
                    </div>
                    <div class="result-item">
                        <span class="label">Operating Temperature:</span>
                        <span>${Math.round(this.currentCalculation.deratedRating.operatingTemp)}°C</span>
                    </div>
                    <div class="result-item">
                        <span class="label">Max Operating Temperature:</span>
                        <span>${this.getMaxTemperature(this.currentCalculation.designState.insulation)}°C</span>
                    </div>
                </div>

                <div class="section">
                    <h3>Voltage Drop</h3>
                    <div class="result-item">
                        <span class="label">Voltage Drop:</span>
                        <span>${this.currentCalculation.voltageDrop.voltageDropPercent.toFixed(1)}% (${this.currentCalculation.voltageDrop.voltageDrop.toFixed(1)} V)</span>
                    </div>
                    <div class="result-item">
                        <span class="label">Voltage at Load:</span>
                        <span>${this.currentCalculation.voltageDrop.voltageAtLoad.toFixed(1)} V</span>
                    </div>
                    <div class="result-item">
                        <span class="label">Maximum Distance:</span>
                        <span>${Math.round(this.currentCalculation.voltageDrop.maxDistance)} m for ${this.currentCalculation.designState.maxVoltageDrop}%</span>
                    </div>
                </div>

                <div class="section">
                    <h3>Cable Impedance</h3>
                    <div class="result-item">
                        <span class="label">Resistance per Core:</span>
                        <span>${this.currentCalculation.cableImpedance.resistance} Ω/km</span>
                    </div>
                    <div class="result-item">
                        <span class="label">Reactance per Core:</span>
                        <span>${this.currentCalculation.cableImpedance.reactance} Ω/km</span>
                    </div>
                    <div class="result-item">
                        <span class="label">Impedance per Core:</span>
                        <span>${this.currentCalculation.cableImpedance.impedance.toFixed(4)} Ω/km</span>
                    </div>
                </div>

                <div class="section">
                    <h3>Earth Conductor Impedance</h3>
                    <div class="result-item">
                        <span class="label">Resistance per Core:</span>
                        <span>${this.currentCalculation.earthConductor.resistance.toFixed(2)} Ω/km</span>
                    </div>
                    <div class="result-item">
                        <span class="label">Reactance per Core:</span>
                        <span>${this.currentCalculation.earthConductor.reactance} Ω/km</span>
                    </div>
                    <div class="result-item">
                        <span class="label">Impedance per Core:</span>
                        <span>${this.currentCalculation.earthConductor.impedance.toFixed(4)} Ω/km</span>
                    </div>
                </div>

                <div class="footer">
                    <p>This calculation is based on AS/NZS 3008.1.1:2017 Electrical installations—Selection of cables</p>
                    <p>Generated by Cable Size Calculator AS/NZS 3008</p>
                </div>
            </body>
            </html>
        `;

        printWindow.document.write(pdfContent);
        printWindow.document.close();
        
        // Wait for content to load, then print
        setTimeout(() => {
            printWindow.print();
        }, 500);
    }

    getInsulationName(insulation) {
        const names = {
            'PVC_V75': 'PVC V-75 Standard 60°',
            'PVC_V90': 'PVC V-90 Standard 75°',
            'XLPE_90': 'XLPE 90°',
            'XLPE_110': 'XLPE 110°',
            'ELASTOMERIC_90': 'Elastomeric 90°',
            'ELASTOMERIC_110': 'Elastomeric 110°',
            'MIMS_250': 'MIMS 250°'
        };
        return names[insulation] || insulation;
    }

    getInstallationName(installation) {
        const names = {
            'UNENCLOSED_IN_AIR': 'Unenclosed in air',
            'ENCLOSED_IN_AIR': 'Enclosed in air',
            'IN_THERMAL_INSULATION': 'In thermal insulation',
            'BURIED_DIRECT': 'Buried direct',
            'UNDERGROUND_DUCT': 'Underground duct'
        };
        return names[installation] || installation;
    }

    getPhaseName(phase) {
        const names = {
            '1P_AC': '1 Phase AC',
            '3P_AC': '3 Phase AC',
            'DC': 'DC',
            '2P_120deg': '2 Phase 120°',
            '2P_180deg': '2 Phase 180°'
        };
        return names[phase] || phase;
    }
}

// Initialize the calculator when the page loads
document.addEventListener('DOMContentLoaded', () => {
    new CableCalculator();
});

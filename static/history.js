let chart = null; // Pressure
let tempChart = null;
let humidityChart = null;
let atmChart = null;
let lastData = [];
let lastEnvData = [];

/**
 * Updates the clock display in the header
 */
function updateDateTimeDisplay() {
    const now = new Date();
    const dateOptions = { year: 'numeric', month: '2-digit', day: '2-digit' };
    const timeOptions = { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false };

    const formattedDate = now.toLocaleDateString('ja-JP', dateOptions);
    const formattedTime = now.toLocaleTimeString('ja-JP', timeOptions);

    const dateElement = document.getElementById('current-date');
    const timeElement = document.getElementById('current-time');

    if (dateElement) dateElement.textContent = `日付: ${formattedDate}`;
    if (timeElement) timeElement.textContent = `時間: ${formattedTime}`;
}
setInterval(updateDateTimeDisplay, 1000);
updateDateTimeDisplay();

/**
 * Loads data based on the current picker values
 */
function loadHistoryDataFromPickers() {
    const startDate = document.getElementById('start-date-picker').value;
    const endDate = document.getElementById('end-date-picker').value;
    if (startDate && endDate) {
        window.loadHistoryData(startDate, endDate);
    }
}

/**
 * Initial Page Load Setup
 */
document.addEventListener('DOMContentLoaded', function() {
    const now = new Date();
    const yesterday = new Date();
    yesterday.setDate(now.getDate() - 1);

    // Use sv-SE for YYYY-MM-DD format
    const todayStr = now.toLocaleDateString('sv-SE');
    const yesterdayStr = yesterday.toLocaleDateString('sv-SE');

    // Initialize Flatpickr with 24h range (Yesterday to Today)
    flatpickr("#start-date-picker", {
        defaultDate: yesterdayStr,
        dateFormat: "Y-m-d"
    });
    flatpickr("#end-date-picker", {
        defaultDate: todayStr,
        dateFormat: "Y-m-d"
    });

    // wire load button
    document.getElementById('load-range').addEventListener('click', loadHistoryDataFromPickers);

    // Initial fetch (default 24h)
    window.loadHistoryData(yesterdayStr, todayStr);
});

/**
 * Core function to fetch data and render/update the chart
 */
window.loadHistoryData = async function(startDate, endDate) {
    const ctx = document.getElementById('pressure-history-graph').getContext('2d');
    
    // Get the three new contexts
    const tempCtx = document.getElementById('temp-history-graph')?.getContext('2d');
    const humCtx = document.getElementById('humidity-history-graph')?.getContext('2d');
    const atmCtx = document.getElementById('atm-history-graph')?.getContext('2d');

    try {
        const [res, envRes] = await Promise.all([
            fetch(`/api/history?start_date=${startDate}&end_date=${endDate}&_=${Date.now()}`),
            fetch(`/api/history/env?start_date=${startDate}&end_date=${endDate}&_=${Date.now()}`)
        ]);

        if (!res.ok || !envRes.ok) throw new Error('データ取得失敗');
        
        const rawData = await res.json();
        const rawEnvData = await envRes.json();
        
        lastData = rawData;
        lastEnvData = rawEnvData;

        const rangeText = `${new Date(startDate).toLocaleDateString('ja-JP')} ～ ${new Date(endDate).toLocaleDateString('ja-JP')}`;
        const maxPoints = 600;

        // --- 1. PRESSURE CHART LOGIC (Existing) ---
        let displayData = rawData;
        if (displayData.length > maxPoints) {
            const step = Math.ceil(displayData.length / maxPoints);
            displayData = displayData.filter((_, index) => index % step === 0);
        }
        const labels = displayData.map(e => formatTimestamp(e.timestamp, startDate, endDate));
        
        if (chart) chart.destroy();
        chart = new Chart(ctx, {
            type: 'line',
            data: {
                labels: labels,
                datasets: [
                    {
                        label: 'F側圧力 (Front)',
                        data: displayData.map(e => e.front_pressure),
                        borderColor: '#2ecc71',
                        borderWidth: 2,
                        pointRadius: 1,
                        tension: 0.1
                    },
                    {
                        label: 'R側圧力 (Rear)',
                        data: displayData.map(e => e.rear_pressure),
                        borderColor: '#3498db',
                        borderWidth: 2,
                        pointRadius: 1,
                        tension: 0.1
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { title: { display: true, text: `圧力範囲: ${rangeText}` } },
                scales: { y: { beginAtZero: true, min: 0, max: 0.25 } }
            }
        });

        // --- 2. ENVIRONMENTAL CHARTS LOGIC ---
        let displayEnvData = rawEnvData;
        if (displayEnvData.length > maxPoints) {
            const step = Math.ceil(displayEnvData.length / maxPoints);
            displayEnvData = displayEnvData.filter((_, index) => index % step === 0);
        }
        const envLabels = displayEnvData.map(e => formatTimestamp(e.timestamp, startDate, endDate));

        // Define a helper to create the environment charts easily
        // Add minY and maxY as parameters to the function
        const createEnvChart = (oldChart, context, label, data, color, unit, minY, maxY) => {
         if (!context) return null;
         if (oldChart) oldChart.destroy();
         return new Chart(context, {
             type: 'line',
            data: {
             labels: envLabels,
                datasets: [{
                label: `${label} (${unit})`,
                data: data,
                borderColor: color,
                backgroundColor: color + '22',
                tension: 0.3,
                pointRadius: 0
                }]
            },
            options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: true } },
            scales: { 
                x: { ticks: { autoSkip: true, maxRotation: 0 } },
                // Add the y-axis configuration here
                y: {
                    min: minY, // Set the minimum value
                    max: maxY, // Set the maximum value
                    ticks: {
                        beginAtZero: false // Useful for ATM pressure
                    }
                }
            }
            }
        });
        };

        // Initialize the 3 specific charts
        tempChart = createEnvChart(tempChart, tempCtx, '気温', displayEnvData.map(e => e.temperature), '#ff9f40', '°C', -10, 40);
        humidityChart = createEnvChart(humidityChart, humCtx, '湿度', displayEnvData.map(e => e.humidity), '#36a2eb', '%', 0, 100);
        atmChart = createEnvChart(atmChart, atmCtx, '気圧', displayEnvData.map(e => e.pressure_hpa), '#9b59b6', 'hPa', 950, 1050);

    } catch (err) {
        console.error(err);
        alert('履歴データの取得に失敗しました');
    }

    function formatTimestamp(ts, sDate, eDate) {
        const d = new Date(ts);
        const dateStr = (sDate !== eDate) ? d.toLocaleDateString('ja-JP', {month: '2-digit', day: '2-digit'}) + ' ' : '';
        return dateStr + d.toLocaleTimeString('ja-JP', {hour: '2-digit', minute: '2-digit'});
    }
};

// Reset Zoom
document.getElementById('reset-zoom').addEventListener('click', () => {
    if (chart) chart.resetZoom();
});

// CSV Download
document.getElementById('download-csv').addEventListener('click', function() {
    if (!lastData.length && !lastEnvData.length) {
        alert('ダウンロードするデータがありません');
        return;
    }

    const startDate = document.getElementById('start-date-picker').value;
    const endDate = document.getElementById('end-date-picker').value;
    
    // Header for the CSV
    let csv = 'Timestamp,Front Pressure(MPa),Rear Pressure(MPa),Temp(C),Humidity(%),ATM(hPa)\n';
    
    // We use a loop to combine the data points based on index or timestamp
    // Assuming the counts are similar, we can map them like this:
    const maxLength = Math.max(lastData.length, lastEnvData.length);
    
    for (let i = 0; i < maxLength; i++) {
        const p = lastData[i] || {};
        const e = lastEnvData[i] || {};
        
        const ts = p.timestamp || e.timestamp || '';
        const f = p.front_pressure ?? '';
        const r = p.rear_pressure ?? '';
        const t = e.temperature ?? '';
        const h = e.humidity ?? '';
        const a = e.pressure_hpa ?? '';
        
        csv += `${ts},${f},${r},${t},${h},${a}\n`;
    }
    
    const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `history_report_${startDate}_to_${endDate}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
});

// Carousel logic specifically for the history slides
document.querySelectorAll("[data-carousel-button]").forEach(btn => {
    btn.addEventListener("click", () => {
        const offset = btn.dataset.carouselButton === "next" ? 1 : -1;
        const slides = document.querySelector("[data-slides]");
        const activeSlide = slides.querySelector("[data-active]");
        let newIndex = [...slides.children].indexOf(activeSlide) + offset;
        
        if (newIndex < 0) newIndex = slides.children.length - 1;
        if (newIndex >= slides.children.length) newIndex = 0;

        slides.children[newIndex].dataset.active = true;
        delete activeSlide.dataset.active;
        
        // Slide animation
        slides.style.transform = `translateX(-${newIndex * 100}%)`;
    });
});
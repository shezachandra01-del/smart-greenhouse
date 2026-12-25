
const API_BASE = "https://smart-greenhouse-puce.vercel.app/api";

// ==========================================
// 1. ELEMEN DASHBOARD
// ==========================================

const soilValue = document.getElementById("soilValue");
const lightValue = document.getElementById("lightValue");

const soilProgress = document.getElementById("soilProgress");
const lightProgress = document.getElementById("lightProgress");

const soilDescription = document.getElementById("soilDescription");
const lightDescription = document.getElementById("lightDescription");

const lastUpdated = document.getElementById("lastUpdated");

const pumpStatus = document.getElementById("pumpStatus");
const fanStatus = document.getElementById("fanStatus");

const connectionDot = document.getElementById("connectionDot");
const connectionText = document.getElementById("connectionText");

const autoButton = document.getElementById("autoButton");
const manualButton = document.getElementById("manualButton");

const modeTitle = document.getElementById("modeTitle");
const modeDescription = document.getElementById("modeDescription");

const manualControls = document.getElementById("manualControls");
const automaticInfo = document.getElementById("automaticInfo");

const pumpToggle = document.getElementById("pumpToggle");
const fanToggle = document.getElementById("fanToggle");

// Sensor input controls
const soilInputSlider = document.getElementById("soilInputSlider");
const lightInputSlider = document.getElementById("lightInputSlider");

const soilInputValue = document.getElementById("soilInputValue");
const lightInputValue = document.getElementById("lightInputValue");

const sensorSource = document.getElementById("sensorSource");
const sensorInputStatus = document.getElementById("sensorInputStatus");

// ==========================================
// 2. STATE DASHBOARD
// ==========================================

let currentMode = "auto";
let currentPump = false;
let currentFan = false;

let commandBusy = false;

let pendingDeviceStatus = {
    pump: null,
    fan: null
};

let lastSensorUpdatedAt = null;

// ==========================================
// 3. STATE SENSOR INPUT
// ==========================================

let simulationRevision = -1;

let sensorInteractionTimer = null;
let sensorSaveTimer = null;

let isInteractingWithSlider = false;
let isSavingSensor = false;

let sensorSaveQueue = Promise.resolve();
let sensorSaveRequestId = 0;

const SENSOR_DEBOUNCE = 400;
const SENSOR_INTERACTION_TIMEOUT = 1200;

// ==========================================
// 4. STATUS PERANGKAT
// ==========================================

function updateDeviceStatus(element, isOn) {
    if (!element || typeof isOn !== "boolean") return;

    element.className = `device-status ${isOn ? "on" : "off"}`;

    const dot = element.querySelector(".status-dot");
    const label = element.querySelector("span:last-child");

    if (dot) {
        dot.className = "status-dot";
    }

    if (label) {
        label.textContent = isOn ? "ON" : "OFF";
    }
}

// ==========================================
// 5. STATUS KONEKSI API
// ==========================================

function updateConnection(isConnected) {
    if (connectionDot) {
        connectionDot.className = isConnected
            ? "status-dot online"
            : "status-dot offline";
    }

    if (connectionText) {
        connectionText.textContent = isConnected
            ? "Connected"
            : "Disconnected";
    }
}

// ==========================================
// 6. PEMBARUAN DASHBOARD SENSOR
// ==========================================

function updateSensorDashboard(data) {
    if (
        typeof data.soilMoisture !== "number" ||
        typeof data.lightIntensity !== "number"
    ) {
        throw new Error("Format data sensor tidak valid");
    }

    soilValue.textContent = data.soilMoisture;
    lightValue.textContent = data.lightIntensity;

    soilProgress.style.width =
        `${Math.max(0, Math.min(100, data.soilMoisture))}%`;

    lightProgress.style.width =
        `${Math.max(0, Math.min(100, data.lightIntensity))}%`;

    soilDescription.textContent =
        data.soilMoisture < 30
            ? "Soil is dry"
            : "Soil moisture is sufficient";

    lightDescription.textContent =
        data.lightIntensity > 70
            ? "High light intensity"
            : "Normal light intensity";

    if (lastUpdated) {
        if (data.updatedAt) {
            const date = new Date(data.updatedAt);

            if (!Number.isNaN(date.getTime())) {
                lastUpdated.textContent =
                    "Updated: " + date.toLocaleTimeString("id-ID");
            }
        } else {
            lastUpdated.textContent = "Waiting for sensor data...";
        }
    }

    const isNewSensorData =
        data.updatedAt &&
        data.updatedAt !== lastSensorUpdatedAt;

    if (isNewSensorData) {

        if (typeof data.pumpStatus === "boolean") {
            if (pendingDeviceStatus.pump !== null) {
                if (data.pumpStatus === pendingDeviceStatus.pump) {
                    updateDeviceStatus(pumpStatus, data.pumpStatus);
                    pendingDeviceStatus.pump = null;
                }
            } else {
                updateDeviceStatus(pumpStatus, data.pumpStatus);
            }
        }

        if (typeof data.fanStatus === "boolean") {
            if (pendingDeviceStatus.fan !== null) {
                if (data.fanStatus === pendingDeviceStatus.fan) {
                    updateDeviceStatus(fanStatus, data.fanStatus);
                    pendingDeviceStatus.fan = null;
                }
            } else {
                updateDeviceStatus(fanStatus, data.fanStatus);
            }
        }
    }

    if (data.updatedAt) {
        lastSensorUpdatedAt = data.updatedAt;
    }
}

// ==========================================
// 7. MENGAMBIL DATA SENSOR PERANGKAT
// ==========================================

let sensorRequestId = 0;

async function fetchSensorData() {
    const requestId = ++sensorRequestId;

    try {
        const response = await fetch(`${API_BASE}/sensors`, {
            cache: "no-store"
        });

        if (!response.ok) {
            throw new Error("Sensor API error");
        }

        const data = await response.json();

        if (requestId !== sensorRequestId) return;

        updateSensorDashboard(data);
        updateConnection(true);

    } catch (error) {
        console.error("Sensor error:", error);
        updateConnection(false);
    }
}

// ==========================================
// 8. TAMPILAN MODE
// ==========================================

function updateModeInterface(mode) {
    currentMode = mode;

    const isManual = mode === "manual";

    autoButton.classList.toggle("active", !isManual);
    manualButton.classList.toggle("active", isManual);

    modeTitle.textContent = isManual
        ? "Manual Mode"
        : "Automatic Mode";

    modeDescription.textContent = isManual
        ? "You control each device independently."
        : "Devices follow the latest sensor readings.";

    // Gunakan hidden agar sesuai dengan HTML
    manualControls.hidden = !isManual;
    automaticInfo.hidden = isManual;

    pumpToggle.disabled = !isManual || commandBusy;
    fanToggle.disabled = !isManual || commandBusy;

    autoButton.disabled = commandBusy;
    manualButton.disabled = commandBusy;
}

// ==========================================
// 9. MENGAMBIL KONFIGURASI KONTROL
// ==========================================

async function fetchControlData() {
    try {
        const response = await fetch(`${API_BASE}/control`, {
            cache: "no-store"
        });

        if (!response.ok) {
            throw new Error("Control API error");
        }

        const command = await response.json();

        if (
            !["auto", "manual"].includes(command.mode) ||
            typeof command.pump !== "boolean" ||
            typeof command.fan !== "boolean"
        ) {
            throw new Error("Invalid control data");
        }

        currentPump = command.pump;
        currentFan = command.fan;

        pumpToggle.checked = currentPump;
        fanToggle.checked = currentFan;

        updateModeInterface(command.mode);
        updateConnection(true);

    } catch (error) {
        console.error("Control error:", error);
        updateConnection(false);
    }
}

// ==========================================
// 10. MENGIRIM PERINTAH KE API
// ==========================================

async function sendControlCommand(payload) {
    if (commandBusy) return false;

    commandBusy = true;
    updateModeInterface(currentMode);

    try {
        const response = await fetch(`${API_BASE}/control`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(payload)
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(
                result.message || "Control request failed"
            );
        }

        if (payload.mode === "manual") {
            currentPump = payload.pump;
            currentFan = payload.fan;
        }

        currentMode = payload.mode;

        updateModeInterface(currentMode);

        pumpToggle.checked = currentPump;
        fanToggle.checked = currentFan;

        updateConnection(true);

        return true;

    } catch (error) {
        console.error("Command error:", error);

        alert("Gagal mengirim perintah. Periksa koneksi API.");

        await fetchControlData();

        return false;

    } finally {
        commandBusy = false;
        updateModeInterface(currentMode);
    }
}

// ==========================================
// 11. BERPINDAH KE AUTOMATIC
// ==========================================

autoButton.addEventListener("click", async () => {
    if (currentMode === "auto" || commandBusy) return;

    const success = await sendControlCommand({
        mode: "auto"
    });

    if (success) {
        pendingDeviceStatus.pump = null;
        pendingDeviceStatus.fan = null;

        await fetchSensorData();
    }
});

// ==========================================
// 12. BERPINDAH KE MANUAL
// ==========================================

manualButton.addEventListener("click", async () => {
    if (currentMode === "manual" || commandBusy) return;

    const success = await sendControlCommand({
        mode: "manual",
        pump: currentPump,
        fan: currentFan
    });

    if (success) {
        pumpToggle.checked = currentPump;
        fanToggle.checked = currentFan;
    }
});

// ==========================================
// 13. KONTROL POMPA
// ==========================================

pumpToggle.addEventListener("change", async () => {
    if (currentMode !== "manual" || commandBusy) return;

    const previousValue = currentPump;
    const newValue = pumpToggle.checked;

    updateDeviceStatus(pumpStatus, newValue);
    pendingDeviceStatus.pump = newValue;

    const success = await sendControlCommand({
        mode: "manual",
        pump: newValue,
        fan: currentFan
    });

    if (!success) {
        pendingDeviceStatus.pump = null;

        pumpToggle.checked = previousValue;
        updateDeviceStatus(pumpStatus, previousValue);
    }
});

// ==========================================
// 14. KONTROL KIPAS
// ==========================================

fanToggle.addEventListener("change", async () => {
    if (currentMode !== "manual" || commandBusy) return;

    const previousValue = currentFan;
    const newValue = fanToggle.checked;

    updateDeviceStatus(fanStatus, newValue);
    pendingDeviceStatus.fan = newValue;

    const success = await sendControlCommand({
        mode: "manual",
        pump: currentPump,
        fan: newValue
    });

    if (!success) {
        pendingDeviceStatus.fan = null;

        fanToggle.checked = previousValue;
        updateDeviceStatus(fanStatus, previousValue);
    }
});

// ==========================================
// 15. TAMPILAN SENSOR INPUT
// ==========================================

function updateSensorInputValues(soil, light) {
    soilInputSlider.value = soil;
    lightInputSlider.value = light;

    soilInputValue.textContent = soil;
    lightInputValue.textContent = light;
}

function updateSensorSource(source) {
    const sourceNames = {
        website: "Website",
        wokwi: "Wokwi",
        default: "Default"
    };

    sensorSource.textContent =
        sourceNames[source] || "Unknown";
}

function setSensorInputStatus(message) {
    sensorInputStatus.textContent = message;
}

// ==========================================
// 16. MEMBACA DATA SIMULASI SENSOR
// ==========================================

async function fetchSimulationData() {
    try {
        const response = await fetch(`${API_BASE}/simulation`, {
            cache: "no-store"
        });

        if (!response.ok) {
            throw new Error("Simulation API error");
        }

        const data = await response.json();

        if (
            typeof data.soilMoisture !== "number" ||
            typeof data.lightIntensity !== "number"
        ) {
            throw new Error("Invalid simulation data");
        }

        const revision = Number(data.revision ?? 0);

        // Jangan gunakan respons yang lebih lama
        if (revision < simulationRevision) return;

        simulationRevision = revision;

        // Perbarui slider hanya jika pengguna tidak sedang mengubahnya
        if (!isInteractingWithSlider && !isSavingSensor) {
            updateSensorInputValues(
                data.soilMoisture,
                data.lightIntensity
            );
        }

        updateSensorSource(data.source);

        // Status menunggu hanya berlaku jika belum ada penyimpanan aktif
        if (!isSavingSensor && !isInteractingWithSlider) {
            setSensorInputStatus("Synchronized");
        }

    } catch (error) {
        console.error("Simulation error:", error);
        setSensorInputStatus("Failed to retrieve sensor data");
    }
}

// ==========================================
// 17. MENGIRIM INPUT SENSOR WEBSITE
// ==========================================

async function postSensorInput(soil, light, requestId) {
    const response = await fetch(`${API_BASE}/simulation`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            soilMoisture: soil,
            lightIntensity: light
        })
    });

    const result = await response.json();

    if (!response.ok) {
        throw new Error(
            result.message || "Failed to save sensor input"
        );
    }

    // Abaikan respons dari permintaan yang sudah tidak terbaru
    if (requestId !== sensorSaveRequestId) return;

    const savedData = result.data || result;

    if (typeof savedData.revision === "number") {
        simulationRevision = Math.max(
            simulationRevision,
            savedData.revision
        );
    }

    updateSensorSource("website");
    setSensorInputStatus("Saved and synchronized");

    updateConnection(true);
}

// ==========================================
// 18. ANTREAN PENYIMPANAN SENSOR
// ==========================================

function queueSensorInput(soil, light, requestId) {
    sensorSaveQueue = sensorSaveQueue
        .catch(() => {
            // Izinkan antrean berjalan lagi setelah error
        })
        .then(async () => {
            if (requestId !== sensorSaveRequestId) return;

            isSavingSensor = true;
            setSensorInputStatus("Updating sensor values...");

            try {
                await postSensorInput(soil, light, requestId);

            } catch (error) {
                console.error("Sensor input error:", error);

                if (requestId === sensorSaveRequestId) {
                    setSensorInputStatus("Failed to save sensor input");
                    updateConnection(false);
                }

            } finally {
                if (requestId === sensorSaveRequestId) {
                    isSavingSensor = false;

                    if (!isInteractingWithSlider) {
                        fetchSimulationData();
                    }
                }
            }
        });
}

// ==========================================
// 19. PERUBAHAN SLIDER
// ==========================================

function handleSensorSliderInput() {
    const soil = Number(soilInputSlider.value);
    const light = Number(lightInputSlider.value);

    // Perbarui angka secara langsung
    soilInputValue.textContent = soil;
    lightInputValue.textContent = light;

    isInteractingWithSlider = true;

    clearTimeout(sensorInteractionTimer);
    clearTimeout(sensorSaveTimer);

    setSensorInputStatus("Waiting for changes...");

    // Simpan setelah pengguna berhenti menggeser slider
    sensorSaveTimer = setTimeout(() => {
        const requestId = ++sensorSaveRequestId;

        queueSensorInput(soil, light, requestId);

        // Beri waktu agar polling tidak menimpa slider
        sensorInteractionTimer = setTimeout(() => {
            isInteractingWithSlider = false;
            fetchSimulationData();
        }, SENSOR_INTERACTION_TIMEOUT);

    }, SENSOR_DEBOUNCE);
}

soilInputSlider.addEventListener(
    "input",
    handleSensorSliderInput
);

lightInputSlider.addEventListener(
    "input",
    handleSensorSliderInput
);

// ==========================================
// 20. INISIALISASI DASHBOARD
// ==========================================

async function initializeDashboard() {
    await Promise.all([
        fetchSensorData(),
        fetchControlData(),
        fetchSimulationData()
    ]);

    // Monitoring status perangkat
    setInterval(fetchSensorData, 2000);

    // Monitoring konfigurasi kontrol
    setInterval(fetchControlData, 2000);

    // Sinkronisasi input sensor website dan Wokwi
    setInterval(fetchSimulationData, 1000);
}

initializeDashboard();

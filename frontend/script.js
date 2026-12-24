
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

// ==========================================
// 2. STATE DASHBOARD
// ==========================================

let currentMode = "auto";
let currentPump = false;
let currentFan = false;

let commandBusy = false;

// Status optimistis yang sedang menunggu konfirmasi ESP32
let pendingDeviceStatus = {
    pump: null,
    fan: null
};

let lastSensorUpdatedAt = null;

// ==========================================
// 3. STATUS PERANGKAT
// ==========================================

function updateDeviceStatus(element, isOn) {
    if (typeof isOn !== "boolean") return;

    element.textContent = isOn ? "ON" : "OFF";
    element.className = `device-status ${isOn ? "on" : "off"}`;
}

// ==========================================
// 4. STATUS KONEKSI API
// ==========================================

function updateConnection(isConnected) {
    connectionDot.className = isConnected
        ? "status-dot online"
        : "status-dot offline";

    connectionText.textContent = isConnected
        ? "Connected"
        : "Disconnected";
}

// ==========================================
// 5. PEMBARUAN DATA SENSOR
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

    if (data.updatedAt) {
        const date = new Date(data.updatedAt);

        if (!Number.isNaN(date.getTime())) {
            lastUpdated.textContent =
                "Updated: " + date.toLocaleTimeString("id-ID");
        }
    } else {
        lastUpdated.textContent = "Waiting for sensor data...";
    }

    // Periksa apakah data sensor berasal dari pembaruan baru
    const isNewSensorData =
        data.updatedAt &&
        data.updatedAt !== lastSensorUpdatedAt;

    // Status perangkat hanya diperbarui dari data sensor baru
    if (isNewSensorData) {
        // Pompa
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

        // Kipas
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
// 6. MENGAMBIL DATA SENSOR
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

        // Abaikan respons lama jika ada permintaan yang lebih baru
        if (requestId !== sensorRequestId) return;

        updateSensorDashboard(data);
        updateConnection(true);

    } catch (error) {
        console.error("Sensor error:", error);
        updateConnection(false);
    }
}

// ==========================================
// 7. TAMPILAN MODE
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

    manualControls.classList.toggle("hidden", !isManual);

    automaticInfo.style.display = isManual
        ? "none"
        : "flex";

    pumpToggle.disabled = !isManual || commandBusy;
    fanToggle.disabled = !isManual || commandBusy;

    autoButton.disabled = commandBusy;
    manualButton.disabled = commandBusy;
}

// ==========================================
// 8. MENGAMBIL KONFIGURASI KONTROL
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
// 9. MENGIRIM PERINTAH KE API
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

        // Perbarui state dari perintah yang berhasil dikirim
        if (payload.mode === "manual") {
            currentPump = payload.pump;
            currentFan = payload.fan;
        }

        // Jangan mengambil alih status optimistis perangkat
        if (payload.mode === "auto") {
            currentMode = "auto";
        } else {
            currentMode = "manual";
        }

        updateModeInterface(currentMode);

        // Perbarui status konfigurasi, tanpa menunggu pembacaan sensor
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
// 10. BERPINDAH KE AUTOMATIC
// ==========================================

autoButton.addEventListener("click", async () => {
    if (currentMode === "auto" || commandBusy) return;

    const success = await sendControlCommand({
        mode: "auto"
    });

    if (success) {
        // Hapus status optimistis karena mode otomatis
        pendingDeviceStatus.pump = null;
        pendingDeviceStatus.fan = null;

        // Ambil status perangkat terbaru dari sensor
        await fetchSensorData();
    }
});

// ==========================================
// 11. BERPINDAH KE MANUAL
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
// 12. KONTROL POMPA INDEPENDEN
// ==========================================

pumpToggle.addEventListener("change", async () => {
    if (currentMode !== "manual" || commandBusy) return;

    const previousValue = currentPump;
    const newValue = pumpToggle.checked;

    // Tampilkan perubahan langsung
    updateDeviceStatus(pumpStatus, newValue);

    // Tunggu konfirmasi dari ESP32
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
// 13. KONTROL KIPAS INDEPENDEN
// ==========================================

fanToggle.addEventListener("change", async () => {
    if (currentMode !== "manual" || commandBusy) return;

    const previousValue = currentFan;
    const newValue = fanToggle.checked;

    // Tampilkan perubahan langsung
    updateDeviceStatus(fanStatus, newValue);

    // Tunggu konfirmasi dari ESP32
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
// 14. INISIALISASI DASHBOARD
// ==========================================

async function initializeDashboard() {
    await Promise.all([
        fetchSensorData(),
        fetchControlData()
    ]);

    // Monitoring sensor setiap 2 detik
    setInterval(fetchSensorData, 2000);

    // Monitoring konfigurasi kontrol setiap 2 detik
    setInterval(fetchControlData, 2000);
}

initializeDashboard();

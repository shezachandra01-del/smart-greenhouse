
const express = require("express");
const cors = require("cors");

const app = express();
const PORT = 3000;

// Middleware
app.use(cors());
app.use(express.json());

// Penyimpanan sementara data sensor
let sensorData = {
    soilMoisture: 0,
    lightIntensity: 0,
    pumpStatus: false,
    fanStatus: false,
    updatedAt: null
};

// Penyimpanan sementara perintah perangkat
let deviceCommand = {
    pump: false,
    fan: false
};

// Endpoint utama
app.get("/", (req, res) => {
    res.json({
        message: "Smart Greenhouse API is running"
    });
});

// ESP32 mengirim data sensor
app.post("/api/sensors", (req, res) => {
    const {
        soilMoisture,
        lightIntensity,
        pumpStatus,
        fanStatus
    } = req.body;

    sensorData = {
        soilMoisture,
        lightIntensity,
        pumpStatus,
        fanStatus,
        updatedAt: new Date().toISOString()
    };

    res.json({
        message: "Sensor data received successfully",
        data: sensorData
    });
});

// Website mengambil data sensor
app.get("/api/sensors", (req, res) => {
    res.json(sensorData);
});

// Website mengirim perintah kontrol
app.post("/api/control", (req, res) => {
    const { pump, fan } = req.body;

    if (typeof pump !== "boolean" || typeof fan !== "boolean") {
        return res.status(400).json({
            message: "pump and fan must be boolean"
        });
    }

    deviceCommand = { pump, fan };

    res.json({
        message: "Control command updated",
        command: deviceCommand
    });
});

// ESP32 mengambil perintah kontrol
app.get("/api/control", (req, res) => {
    res.json(deviceCommand);
});

// Menjalankan server secara lokal
if (require.main === module) {
    app.listen(PORT, "0.0.0.0", () => {
        console.log(`Smart Greenhouse API running at http://localhost:${PORT}`);
    });
}

// Export aplikasi untuk Vercel
module.exports = app;
